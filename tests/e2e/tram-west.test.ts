/** Westbound trams at the south-pavement stops: waiting beside the shelter, boarding, riding on and stepping off. */
import type { Page } from '@playwright/test';

import { TRAM_DWELL, TRAM_HOLD, TRAM_STOPS } from '../../src/world/streets/tram-stops';
import { expect, type Play, test } from './play';

const DVR = 'DVR';
const stopAt = (id: string) => {
  const stop = TRAM_STOPS.find((o) => o.id === id);
  if (!stop) throw new Error(`Missing tram stop ${id}`);
  return stop.s;
};
const STOP = { westernStreet: stopAt('western-street'), waterStreet: stopAt('water-street') } as const;
/** All five Des Voeux Road West stops, in route order, and any bespoke platform offset. */
const PLATFORM_STOPS = TRAM_STOPS;
const WHITTY_STREET_DEPOT = (() => {
  const stop = TRAM_STOPS.find((o) => o.id === 'whitty-street-depot');
  if (!stop || stop.along === undefined) throw new Error('Missing Whitty Street Depot platform offset');
  return { ...stop, along: stop.along };
})();
/** The real platform beside a berth: outside the 9 m carriageway, beyond the kerb, a little ahead of it. */
const PLATFORM = { hw: 9, kerb: 0.16, beyondKerb: 0.92, ahead: 2.2 } as const;

interface Platform {
  x: number;
  y: number;
  z: number;
}
type TramDriver = Window['game']['traffic']['drivers'][number];
interface TramLab {
  keys: { enter: boolean; aim: number | null };
  tram: TramDriver;
  place: (s: number, speed: number) => void;
  platform: (s: number) => Platform;
}
interface PlatformLab {
  keys: { aim: number | null };
}
declare global {
  interface Window {
    tramWestLab: TramLab;
    platformLab: PlatformLab;
  }
}

async function begin(play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
}

/**
 * Stages a westbound tram on the +1.5 m lane short of a south-pavement berth, with Kit on the pavement beside the
 * stop's rendered shelter. E is pressed through the game's own input reader.
 */
async function fixture(page: Page, stopS: number, fromS: number, speed: number) {
  await page.evaluate(
    ({ stopS: berthS, fromS: startS, speed: pace, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const { player, traffic } = game;
      const read = game.input.read.bind(game.input);
      const keys: TramLab['keys'] = { enter: false, aim: null };
      game.input.read = (riding) => {
        const intent = read(riding);
        intent.pressed.enter = keys.enter;
        if (!riding && keys.aim !== null) {
          // the game turns input through the camera's yaw: choose whichever stick direction reaches our aim
          const turn = keys.aim - game.rig.yaw;
          intent.x = Math.sin(turn);
          intent.y = Math.cos(turn);
        }
        keys.enter = false;
        return intent;
      };
      // The eastmost westbound tram, so the other one on the same track is far ahead of the berth and this ride.
      const tram = traffic.drivers.filter((d) => d.tram && d.dir === -1).toSorted((a, b) => b.s - a.s)[0];
      if (!tram) throw new Error('no westbound tram');
      const place = (s: number, v: number) => {
        tram.s = s;
        tram.v = v;
        tram.dwell = null;
        tram.pass = null;
        tram.waited = 0;
        const p = streets.onRoad(road, s, tram.lane);
        tram.x = p.x;
        tram.z = p.z;
        tram.heading = Math.atan2(-p.tx, -p.tz);
        tram.car.place(p.x, p.y, p.z, tram.heading);
      };
      const platform = (s: number): Platform => {
        const p = streets.onRoad(road, s + shape.ahead, shape.hw + shape.beyondKerb);
        return { x: p.x, y: p.y + shape.kerb, z: p.z };
      };
      const spot = platform(berthS);
      player.teleport(spot.x, spot.y + 0.22, spot.z, Math.PI / 2);
      game.rig.snap(player.position, Math.PI / 2);
      place(startS, pace);
      window.tramWestLab = { keys, tram, place, platform };
    },
    { stopS, fromS, speed, DVR, PLATFORM },
  );
}

/**
 * Freezes ambient traffic and parks every vehicle far off the map, so only the pavement, kerb, railings and street
 * furniture around each platform decide whether Kit can walk down to the road. Aim is injected through game.input.read.
 */
async function emptyStreet(page: Page) {
  await page.evaluate(() => {
    const { game } = window;
    const { traffic, vehicleRegistry } = game;
    traffic.update = () => {};
    let slot = 0;
    for (const v of vehicleRegistry.all) {
      v.place(1000 + slot * 6, 80, 1000, 0);
      slot += 1;
    }
    const read = game.input.read.bind(game.input);
    const keys: PlatformLab['keys'] = { aim: null };
    game.input.read = (riding) => {
      const intent = read(riding);
      if (!riding && keys.aim !== null) {
        // the game turns input through the camera's yaw: choose whichever stick direction reaches our aim
        const turn = keys.aim - game.rig.yaw;
        intent.x = Math.sin(turn);
        intent.y = Math.cos(turn);
      }
      return intent;
    };
    window.platformLab = { keys };
  });
}

test('a westbound tram boards at the south shelter, leaves after the dwell, and sets you down at the next stop', async ({
  page,
  play,
}) => {
  await begin(play);
  const here = STOP.westernStreet;
  const next = STOP.waterStreet;
  await fixture(page, here, here + 16, 5);

  const waited = await page.evaluate((berth) => {
    const { game, tramWestLab: lab } = window;
    const { tram } = lab;
    const dt = 1 / 30;
    const atBerth = () => Math.abs(tram.s - berth) < 0.01 && Math.abs(tram.v) < 0.01;
    let fastest = 0;
    let arrival = 0;
    for (; arrival < 30 * 30; arrival++) {
      game.tick(dt);
      fastest = Math.max(fastest, tram.v);
      if (atBerth()) break;
    }
    // Stay waiting on the south pavement beside the shelter for seven seconds: the tram must hold its doors open.
    let held = 0;
    for (; held < 30 * 7; held++) {
      game.tick(dt);
      if (!atBerth()) break;
    }
    const p = lab.platform(berth);
    const me = game.player.position;
    return {
      arrived: atBerth(),
      arrival,
      fastest,
      held,
      dwellStop: tram.dwell?.stop.id ?? null,
      dwellLeft: tram.dwell?.left ?? null,
      dir: tram.dir,
      lane: tram.lane,
      s: tram.s,
      v: tram.v,
      onPlatform: Math.hypot(me.x - p.x, me.z - p.z) < 1 && Math.abs(me.y - p.y) < 1,
      onFoot: game.player.vehicle === null,
      grounded: game.player.grounded,
    };
  }, here);
  expect(waited.arrived).toBe(true);
  expect(waited.fastest).toBeGreaterThan(5.5);
  expect(waited.arrival).toBeLessThan(30 * 20);
  expect(waited).toMatchObject({
    held: 30 * 7,
    dwellStop: 'western-street',
    dir: -1,
    lane: 1.5,
    s: here,
    v: 0,
    onPlatform: true,
    onFoot: true,
    grounded: true,
  });
  // The tram keeps counting below zero while Kit waits on its platform, so the doors are still open two seconds past
  // the normal dwell.
  expect(waited.dwellLeft).toBeCloseTo(TRAM_DWELL - 7, 5);
  expect(waited.dwellLeft).toBeGreaterThan(-TRAM_HOLD);

  // The prompt names the next westbound stop, Water Street, not the eastern terminus at Western Market.
  await expect(page.getByText('搭電車去水街（$5）').first()).toBeVisible();

  const boarded = await page.evaluate(() => {
    const { game, tramWestLab: lab } = window;
    const { tram, keys } = lab;
    const before = game.stats().heat;
    let released = 0;
    let adopted = 0;
    const crimes: string[] = [];
    const release = tram.car.release.bind(tram.car);
    tram.car.release = () => {
      released += 1;
      release();
    };
    const adopt = game.traffic.adopt.bind(game.traffic);
    game.traffic.adopt = (car) => {
      adopted += 1;
      adopt(car);
    };
    const crime = game.crime.bind(game);
    game.crime = (kind) => {
      crimes.push(kind);
      crime(kind);
    };
    keys.enter = true;
    game.tick(1 / 30);
    return {
      kind: game.player.vehicle?.kind ?? 'foot',
      aboard: game.player.vehicle === tram.car,
      drivers: game.traffic.drivers.includes(tram),
      drivesIt: game.traffic.drivers.find((d) => d.car === tram.car) === tram,
      onRails: !tram.car.simulated && tram.car.kind === 'tram',
      ambient: tram.car.occupied,
      dir: tram.dir,
      lane: tram.lane,
      dwellLeft: tram.dwell?.left ?? null,
      released,
      adopted,
      crimes,
      heat: game.stats().heat - before,
    };
  });
  expect(boarded).toMatchObject({
    kind: 'tram',
    aboard: true,
    drivers: true,
    drivesIt: true,
    onRails: true,
    ambient: true,
    dir: -1,
    lane: 1.5,
    released: 0,
    adopted: 0,
    crimes: [],
    heat: 0,
  });
  // While Kit was waiting the tram had already held its doors past the five-second dwell, so once he is aboard they
  // close on the next tick rather than starting a fresh dwell.
  expect(boarded.dwellLeft).toBeLessThan(0);
  expect(boarded.dwellLeft).toBeCloseTo(TRAM_DWELL - 7 - 1 / 30, 1);
  expect(boarded.dwellLeft).toBeGreaterThan(-TRAM_HOLD);

  // A passenger gets the tram card and the passenger's keys, with the next westbound stop in Cantonese.
  const guide = page.getByLabel('按鍵', { exact: true });
  await expect(guide).toContainText('上車、落車、互動');
  await expect(guide).toContainText('響鐘');
  await expect(guide).toContainText('轉台');
  const card = page.getByRole('region', { name: '電車' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('而家喺西邊街');
  await expect(card).toContainText('下一站：水街');

  const departed = await page.evaluate((berth) => {
    const { game, streets, tramWestLab: lab } = window;
    const { tram } = lab;
    let ticks = 0;
    for (; ticks < 30 * 15; ticks++) {
      game.tick(1 / 30);
      if (tram.s < berth - 2 && tram.v > 2) break;
    }
    const lane = streets.onRoad('DVR', tram.s, tram.lane);
    const c = tram.car.position;
    return {
      ticks,
      s: tram.s,
      v: tram.v,
      driverSpeed: tram.car.speed,
      // each road sample is two metres; westbound trams move towards lower sample numbers
      moved: (berth - tram.s) * 2,
      dwellCleared: tram.dwell === null || tram.dwell === undefined,
      inTraffic: game.traffic.drivers.includes(tram),
      drivesIt: game.traffic.drivers.find((d) => d.car === tram.car) === tram,
      onRails: !tram.car.simulated,
      kind: tram.car.kind,
      // how far the tram is from the middle of its own rail lane, sideways and in total
      across: Math.abs((c.x - lane.x) * -lane.tz + (c.z - lane.z) * lane.tx),
      gap: Math.hypot(c.x - lane.x, c.z - lane.z),
      facing: -(tram.car.forward.x * lane.tx + tram.car.forward.z * lane.tz),
      aboard: game.player.vehicle === tram.car,
      withTram: game.player.position.distanceTo(c),
    };
  }, here);
  // It had already waited more than its five-second dwell on the platform. With Kit aboard the doors close at once,
  // so the tram gets under way westwards in about a second and a half instead of starting another dwell.
  expect(departed.ticks).toBeGreaterThan(30);
  expect(departed.ticks).toBeLessThan(30 * 4);
  expect(departed.moved).toBeGreaterThan(4);
  expect(departed).toMatchObject({
    dwellCleared: true,
    inTraffic: true,
    drivesIt: true,
    onRails: true,
    kind: 'tram',
    aboard: true,
  });
  expect(departed.across).toBeLessThan(0.5);
  expect(departed.gap).toBeLessThan(0.75);
  expect(departed.facing).toBeGreaterThan(0.9);
  expect(departed.v).toBeGreaterThan(2);
  expect(departed.driverSpeed).toBeGreaterThan(2);
  expect(departed.withTram).toBeLessThan(1);

  const arrived = await page.evaluate((nextStop) => {
    const { game, tramWestLab: lab } = window;
    const { tram } = lab;
    const dt = 1 / 30;
    const at = (s: number) => Math.abs(tram.s - s) < 0.01 && Math.abs(tram.v) < 0.01;
    let ticks = 0;
    for (; ticks < 30 * 70; ticks++) {
      game.tick(dt);
      if (at(nextStop)) break;
    }
    return {
      ticks,
      stopped: at(nextStop),
      s: tram.s,
      v: tram.v,
      dwellStop: tram.dwell?.stop.id ?? null,
      dwellLeft: tram.dwell?.left ?? null,
      aboard: game.player.vehicle === tram.car,
      kind: game.player.vehicle?.kind ?? 'foot',
      onRails: !tram.car.simulated && game.traffic.drivers.includes(tram),
      dir: tram.dir,
      lane: tram.lane,
    };
  }, next);
  expect(arrived.stopped).toBe(true);
  expect(arrived.ticks).toBeLessThan(30 * 70);
  expect(arrived).toMatchObject({
    s: next,
    v: 0,
    dwellStop: 'water-street',
    dwellLeft: 5,
    aboard: true,
    kind: 'tram',
    onRails: true,
    dir: -1,
    lane: 1.5,
  });

  // At the next westbound berth the card and prompt offer to put Kit off there, with Whitty Street Depot following.
  await expect(card).toContainText('而家喺水街');
  await expect(card).toContainText('下一站：屈地街電車廠');
  await expect(page.getByText('喺水街落車').first()).toBeVisible();

  const seen = await page.evaluate(
    ({ next: nextStop, hw: halfWidth }) => {
      const { game, streets, tramWestLab: lab } = window;
      const { tram, keys } = lab;
      const dt = 1 / 30;
      keys.enter = true;
      game.tick(dt);
      const offKind = game.player.vehicle?.kind ?? 'foot';
      const offVehicle = game.player.vehicle === null;
      // stand still for two seconds: the capsule must settle on the pavement, not inside the shelter.
      for (let i = 0; i < 60; i++) game.tick(dt);
      const p = lab.platform(nextStop);
      const me = game.player.position;
      const ground = { x: me.x, y: me.y, z: me.z };
      const lateral = (pos: { x: number; z: number }) => {
        const c = streets.onRoad('DVR', nextStop + 2.2, 0);
        return (pos.x - c.x) * -c.tz + (pos.z - c.z) * c.tx;
      };
      const standing = {
        kind: game.player.vehicle?.kind ?? 'foot',
        grounded: game.player.grounded,
        gap: Math.hypot(me.x - p.x, me.z - p.z),
        height: me.y - p.y,
        offset: lateral(me),
      };
      // walk away from the rails, off the shelter side of the pavement, for a second
      const t = streets.onRoad('DVR', nextStop, 0);
      keys.aim = Math.atan2(-t.tz, t.tx);
      for (let i = 0; i < 30; i++) game.tick(dt);
      keys.aim = null;
      const end = game.player.position;
      const after = {
        kind: game.player.vehicle?.kind ?? 'foot',
        grounded: game.player.grounded,
        moved: Math.hypot(end.x - ground.x, end.z - ground.z),
        height: end.y - p.y,
        offset: lateral(end),
      };
      return {
        offKind,
        offVehicle,
        standing,
        after,
        outsideCarriageway: standing.offset > halfWidth + 0.5,
        tramParked: Math.abs(tram.s - nextStop) < 0.01 && Math.abs(tram.v) < 0.01,
        tramDriver: game.traffic.drivers.includes(tram) && !tram.car.simulated,
      };
    },
    { next, hw: PLATFORM.hw },
  );
  expect(seen.offKind).toBe('foot');
  expect(seen.offVehicle).toBe(true);
  expect(seen.standing.kind).toBe('foot');
  expect(seen.standing.grounded).toBe(true);
  expect(seen.standing.gap).toBeLessThan(0.8);
  expect(seen.standing.height).toBeGreaterThan(-0.1);
  expect(seen.standing.height).toBeLessThan(0.6);
  // positive lateral offset is the south pavement, outside the 9 m carriageway
  expect(seen.outsideCarriageway).toBe(true);
  expect(seen.standing.offset).toBeGreaterThan(PLATFORM.hw + 0.5);
  expect(seen.after.kind).toBe('foot');
  expect(seen.after.grounded).toBe(true);
  expect(seen.after.moved).toBeGreaterThan(0.5);
  expect(seen.after.offset).toBeGreaterThanOrEqual(seen.standing.offset - 0.1);
  expect(seen.after.offset).toBeGreaterThan(PLATFORM.hw);
  expect(seen.after.height).toBeGreaterThan(-0.15);
  expect(seen.after.height).toBeLessThan(0.8);
  expect(seen.tramParked).toBe(true);
  expect(seen.tramDriver).toBe(true);
});

test('every tram platform on both sides of the road lets Kit walk straight out to the carriageway', async ({
  page,
  play,
}) => {
  await begin(play);
  await emptyStreet(page);

  const seen = await page.evaluate(
    ({ stops, DVR: road, PLATFORM: shape }) => {
      const { game, streets, platformLab } = window;
      const { keys } = platformLab;
      const { player } = game;
      const dt = 1 / 30;
      const lateral = (pos: { x: number; z: number }, s: number) => {
        const c = streets.onRoad(road, s, 0);
        return (pos.x - c.x) * -c.tz + (pos.z - c.z) * c.tx;
      };
      const results = [];
      for (const stop of stops) {
        for (const dir of [1, -1] as const) {
          const side = dir > 0 ? -1 : 1;
          const s = stop.s + (stop.along ?? shape.ahead);
          const p = streets.onRoad(road, s, side * (shape.hw + shape.beyondKerb));
          const centre = streets.onRoad(road, s, 0);
          const platformY = p.y + shape.kerb;
          keys.aim = null;
          player.teleport(p.x, platformY + 0.22, p.z, 0);
          game.rig.snap(player.position, 0);
          for (let i = 0; i < 30; i++) game.tick(dt);
          const settled = player.position.clone();
          const settledGrounded = player.grounded;
          // Hold toward the road centre for 1.2 seconds. Without an opening in the kerb rail this stops at the rail.
          keys.aim = Math.atan2(centre.x - p.x, centre.z - p.z);
          for (let i = 0; i < 36; i++) game.tick(dt);
          keys.aim = null;
          const end = player.position;
          const endOffset = lateral(end, s);
          results.push({
            id: stop.id,
            dir,
            side,
            s,
            platform: { x: p.x, y: platformY, z: p.z },
            settled: {
              gap: Math.hypot(settled.x - p.x, settled.z - p.z),
              offset: lateral(settled, s),
              grounded: settledGrounded,
            },
            walk: {
              moved: Math.hypot(end.x - settled.x, end.z - settled.z),
              offset: endOffset,
              height: end.y - platformY,
              grounded: player.grounded,
              // The kerb rail used to stand at hw + 0.3; ending inside the carriageway means walking through its opening.
              crossedRail: endOffset * side < shape.hw + 0.3,
              insideCarriageway: endOffset * side < shape.hw,
            },
          });
        }
      }
      return results;
    },
    { stops: PLATFORM_STOPS, DVR, PLATFORM },
  );

  expect(seen).toHaveLength(PLATFORM_STOPS.length * 2);
  expect(seen.map((row) => `${row.id}:${row.dir}`)).toEqual(
    PLATFORM_STOPS.flatMap((stop) => [1, -1].map((dir) => `${stop.id}:${dir}`)),
  );
  for (const row of seen) {
    const label = `${row.id} dir=${row.dir}`;
    expect(row.settled.grounded, `${label} settles on the platform`).toBe(true);
    expect(row.settled.gap, `${label} stays at its platform point`).toBeLessThan(0.2);
    expect(row.settled.offset * row.side, `${label} starts outside the carriageway`).toBeGreaterThan(PLATFORM.hw + 0.5);
    expect(row.walk.grounded, `${label} stays on its feet`).toBe(true);
    expect(row.walk.moved, `${label} walks at least two metres`).toBeGreaterThanOrEqual(2);
    expect(row.walk.crossedRail, `${label} walks through a kerb-rail opening`).toBe(true);
    expect(row.walk.insideCarriageway, `${label} reaches the carriageway side`).toBe(true);
    expect(row.walk.offset * row.side, `${label} ends on the carriageway`).toBeLessThan(PLATFORM.hw);
    expect(row.walk.height, `${label} is standing on the road surface`).toBeGreaterThan(-0.25);
    expect(row.walk.height, `${label} is standing on the road surface`).toBeLessThan(0.5);
  }

  const whittyWest = seen.find((row) => row.id === WHITTY_STREET_DEPOT.id && row.dir === -1);
  if (!whittyWest) throw new Error('Whitty Street Depot westbound was not exercised');
  expect(whittyWest.side).toBe(1);
  expect(whittyWest.s).toBeCloseTo(WHITTY_STREET_DEPOT.s + WHITTY_STREET_DEPOT.along, 5);

  // Whitty Street Depot westbound is the tricky one: its old 2.2 m platform put Kit's 0.3 m capsule into the 0.18 m
  // hydrant. Its own 2.8 m offset keeps the platform clear.
  const plug = await page.evaluate(
    ({ stop, DVR: road, PLATFORM: shape }) => {
      const { game, streets, platformLab } = window;
      const { keys } = platformLab;
      const { player } = game;
      const dt = 1 / 30;
      const side = 1;
      const s = stop.s + (stop.along ?? shape.ahead);
      const p = streets.onRoad(road, s, side * (shape.hw + shape.beyondKerb));
      const centre = streets.onRoad(road, s, 0);
      const platformY = p.y + shape.kerb;
      const lateral = (pos: { x: number; z: number }) =>
        (pos.x - centre.x) * -centre.tz + (pos.z - centre.z) * centre.tx;
      keys.aim = null;
      player.teleport(p.x, platformY + 0.22, p.z, 0);
      game.rig.snap(player.position, 0);
      for (let i = 0; i < 30; i++) game.tick(dt);
      const landed = player.position.clone();
      // The hydrant at s≈81 is the closest post to this platform at s=81.8, just short of it along the pavement.
      // Measure its clearance from the platform point.
      let nearestPost = 99;
      game.physics.forEachCollider((collider) => {
        const form = collider.shape;
        const radius = 'radius' in form ? form.radius : null;
        const halfHeight = 'halfHeight' in form ? form.halfHeight : null;
        if (typeof radius !== 'number' || typeof halfHeight !== 'number') return;
        if (radius < 0.1 || radius > 0.25 || halfHeight <= 0) return;
        const at = collider.translation();
        const gap = Math.hypot(at.x - p.x, at.z - p.z);
        if (gap < nearestPost && gap < 4) nearestPost = gap;
      });
      const landing = {
        gap: Math.hypot(landed.x - p.x, landed.z - p.z),
        grounded: player.grounded,
        offset: lateral(landed),
        height: landed.y - platformY,
        nearestPost,
      };
      // Walk along the pavement, away from the hydrant, for one second: a capsule caught in it would not get free.
      keys.aim = Math.atan2(centre.tx, centre.tz);
      for (let i = 0; i < 30; i++) game.tick(dt);
      keys.aim = null;
      const end = player.position;
      return {
        s,
        side,
        landing,
        alongWalk: {
          moved: Math.hypot(end.x - landed.x, end.z - landed.z),
          grounded: player.grounded,
          offset: lateral(end),
          height: end.y - platformY,
        },
      };
    },
    { stop: WHITTY_STREET_DEPOT, DVR, PLATFORM },
  );
  expect(plug.s).toBeCloseTo(WHITTY_STREET_DEPOT.s + WHITTY_STREET_DEPOT.along, 5);
  expect(plug.side).toBe(1);
  expect(plug.landing.grounded).toBe(true);
  expect(plug.landing.gap).toBeLessThan(0.2);
  expect(plug.landing.height).toBeGreaterThan(-0.1);
  expect(plug.landing.height).toBeLessThan(0.2);
  expect(plug.landing.offset).toBeGreaterThan(PLATFORM.hw + 0.5);
  // Player capsule radius 0.30 + hydrant radius 0.18: anything closer than 0.48 m would be touching.
  expect(plug.landing.nearestPost).toBeGreaterThan(0.48);
  expect(plug.landing.nearestPost).toBeLessThan(4);
  expect(plug.alongWalk.grounded).toBe(true);
  expect(plug.alongWalk.moved).toBeGreaterThan(2);
  expect(plug.alongWalk.offset).toBeGreaterThan(PLATFORM.hw + 0.5);
  expect(plug.alongWalk.height).toBeGreaterThan(-0.1);
  expect(plug.alongWalk.height).toBeLessThan(0.2);
});
