/** The boardable trams on Des Voeux Road West: stopping, boarding, alighting and the timetable. */
import type { Page } from '@playwright/test';

import { expect, type Play, test } from './play';

const DVR = 'DVR';
const STOP = { centreStreet: 389, sheungWan: 459 } as const;
/** Where the game puts the pavement beside a stop: beyond the kerb, a little ahead of the berth. */
const PLATFORM = { hw: 9, kerb: 0.16, beyondKerb: 0.92, ahead: 2.2 } as const;
/** A spot on the cafe forecourt, far from every tram stop. */
const FAR: [number, number, number] = [98, 55.4, -30];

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
  platform: (stop: number) => Platform;
  standAt: (stop: number) => void;
  standFar: () => void;
}
declare global {
  interface Window {
    tramLab: TramLab;
  }
}

async function begin(play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
}

/** Puts an eastbound tram on the rails a little short of a stop, with the player either on its pavement or far away. */
async function fixture(page: Page, stopS: number, fromS: number, speed: number, playerAt: 'platform' | 'far') {
  await page.evaluate(
    ({ stopS: stopAt, fromS: fromAt, speed: pace, playerAt: waitAt, DVR: road, PLATFORM: shape, FAR: away }) => {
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
      const tram = traffic.drivers.findLast((d) => d.tram && d.dir === 1);
      if (!tram) throw new Error('no eastbound tram');
      const place = (s: number, v: number) => {
        tram.s = s;
        tram.v = v;
        const p = streets.onRoad(road, s, tram.lane);
        tram.x = p.x;
        tram.z = p.z;
        tram.heading = Math.atan2(p.tx * tram.dir, p.tz * tram.dir);
        tram.car.place(p.x, p.y, p.z, tram.heading);
      };
      const platform = (s: number) => {
        const p = streets.onRoad(road, s + shape.ahead, -(shape.hw + shape.beyondKerb));
        return { x: p.x, y: p.y + shape.kerb, z: p.z };
      };
      const standAt = (s: number) => {
        const p = platform(s);
        player.teleport(p.x, p.y + 0.22, p.z, Math.PI / 2);
        game.rig.snap(player.position, Math.PI / 2);
      };
      const standFar = () => {
        player.teleport(away[0], away[1], away[2]);
        game.rig.snap(player.position, 0);
      };
      if (waitAt === 'platform') standAt(stopAt);
      else standFar();
      place(fromAt, pace);
      window.tramLab = { keys, tram, place, platform, standAt, standFar };
    },
    { stopS, fromS, speed, playerAt, DVR, PLATFORM, FAR },
  );
}

test('a scheduled tram brakes at its berth, lets you board with E, and carries you on along the rails', async ({
  page,
  play,
}) => {
  await begin(play);
  const stopS = STOP.centreStreet;
  await fixture(page, stopS, stopS - 16, 5, 'platform');

  const waited = await page.evaluate((berth) => {
    const { game, tramLab: lab } = window;
    const { tram } = lab;
    const dt = 1 / 30;
    const atBerth = () => Math.abs(tram.s - berth) < 0.01 && Math.abs(tram.v) < 0.01;
    let fastest = 0;
    let arrival = 0;
    for (; arrival < 30 * 20; arrival++) {
      game.tick(dt);
      fastest = Math.max(fastest, tram.v);
      if (atBerth()) break;
    }
    // stay waiting on the pavement for seven seconds: the tram must hold its doors open for us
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
      onPlatform: Math.hypot(me.x - p.x, me.z - p.z) < 1 && Math.abs(me.y - p.y) < 1,
      onFoot: game.player.vehicle === null,
      grounded: game.player.grounded,
    };
  }, stopS);
  expect(waited.arrived).toBe(true);
  expect(waited.fastest).toBeGreaterThan(5.5);
  expect(waited.arrival).toBeLessThan(30 * 15);
  expect(waited).toMatchObject({ held: 30 * 7, onPlatform: true, onFoot: true, grounded: true });

  await expect(page.getByText('搭電車去上環').first()).toBeVisible();

  const boarded = await page.evaluate(() => {
    const { game, tramLab: lab } = window;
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
    released: 0,
    adopted: 0,
    crimes: [],
    heat: 0,
  });

  // a passenger gets the tram card and the passenger's keys, not a driver's speedometer
  const guide = page.getByLabel('按鍵', { exact: true });
  await expect(guide).toContainText('到站落車');
  await expect(guide).toContainText('響鐘');
  await expect(guide).toContainText('轉台');
  const card = page.getByRole('region', { name: '電車' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('而家喺正街');
  await expect(card).toContainText('下一站：上環');

  const departed = await page.evaluate((berth) => {
    const { game, streets, tramLab: lab } = window;
    const { tram } = lab;
    let ticks = 0;
    for (; ticks < 30 * 15; ticks++) {
      game.tick(1 / 30);
      if (tram.s > berth + 2 && tram.v > 2) break;
    }
    const lane = streets.onRoad('DVR', tram.s, tram.lane);
    const c = tram.car.position;
    return {
      ticks,
      s: tram.s,
      v: tram.v,
      driverSpeed: tram.car.speed,
      // each road sample is two metres
      moved: (tram.s - berth) * 2,
      inTraffic: game.traffic.drivers.includes(tram),
      drivesIt: game.traffic.drivers.find((d) => d.car === tram.car) === tram,
      onRails: !tram.car.simulated,
      kind: tram.car.kind,
      // how far the tram is from the middle of its own rail lane, sideways and in total
      across: Math.abs((c.x - lane.x) * -lane.tz + (c.z - lane.z) * lane.tx),
      gap: Math.hypot(c.x - lane.x, c.z - lane.z),
      facing: tram.car.forward.x * lane.tx + tram.car.forward.z * lane.tz,
      aboard: game.player.vehicle === tram.car,
      withTram: game.player.position.distanceTo(c),
    };
  }, stopS);
  expect(departed.ticks).toBeLessThan(30 * 12);
  expect(departed.moved).toBeGreaterThan(4);
  expect(departed).toMatchObject({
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
});

test('E does not alight from a moving tram, but at the next berth it puts you safely on the pavement', async ({
  page,
  play,
}) => {
  await begin(play);
  const stopS = STOP.centreStreet;
  const nextS = STOP.sheungWan;
  await fixture(page, stopS, stopS - 10, 5, 'platform');

  const seen = await page.evaluate(
    ({ stopS: here, nextS: next }) => {
      const { game, streets, tramLab: lab } = window;
      const { tram, keys, platform } = lab;
      const dt = 1 / 30;
      const at = (s: number) => Math.abs(tram.s - s) < 0.01 && Math.abs(tram.v) < 0.01;
      const until = (done: () => boolean, cap: number) => {
        let n = 0;
        for (; n < cap; n++) {
          game.tick(dt);
          if (done()) break;
        }
        return n;
      };
      const arrivedHere = until(() => at(here), 30 * 20);
      keys.enter = true;
      game.tick(dt);
      const boardedKind = game.player.vehicle?.kind ?? 'foot';
      const depart = until(() => tram.s > here + 1 && tram.v > 1.5, 30 * 15);
      const movingAtPress = { s: tram.s, v: tram.v };
      // E while moving must do nothing
      keys.enter = true;
      game.tick(dt);
      const stillAboard = game.player.vehicle === tram.car;
      const sameDriver = game.traffic.drivers.includes(tram) && !tram.car.simulated;
      const reachNext = until(() => at(next), 30 * 45);
      const stoppedAtNext = at(next);
      const ridingAtNext = game.player.vehicle === tram.car;
      // the doors open at the next berth
      keys.enter = true;
      game.tick(dt);
      const offKind = game.player.vehicle?.kind ?? 'foot';
      // stand still for two seconds
      for (let i = 0; i < 60; i++) game.tick(dt);
      const p = platform(next);
      const me = game.player.position;
      const ground = { x: me.x, y: me.y, z: me.z };
      const lateral = (pos: { x: number; z: number }) => {
        const c = streets.onRoad('DVR', next + 2.2, 0);
        return (pos.x - c.x) * -c.tz + (pos.z - c.z) * c.tx;
      };
      const standing = {
        kind: game.player.vehicle?.kind ?? 'foot',
        grounded: game.player.grounded,
        gap: Math.hypot(me.x - p.x, me.z - p.z),
        height: me.y - p.y,
        offset: lateral(me),
      };
      // walk away from the rails for a second
      const t = streets.onRoad('DVR', next, 0);
      keys.aim = Math.atan2(t.tz, -t.tx);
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
        arrivedHere,
        boardedKind,
        depart,
        movingAtPress,
        stillAboard,
        sameDriver,
        reachNext,
        stoppedAtNext,
        ridingAtNext,
        offKind,
        standing,
        after,
        tramParked: at(next),
      };
    },
    { stopS, nextS },
  );
  expect(seen.arrivedHere).toBeLessThan(30 * 15);
  expect(seen.boardedKind).toBe('tram');
  expect(seen.movingAtPress.v).toBeGreaterThan(1.5);
  expect(seen.movingAtPress.s).toBeGreaterThan(stopS + 1);
  expect(seen.stillAboard).toBe(true);
  expect(seen.sameDriver).toBe(true);
  expect(seen.stoppedAtNext).toBe(true);
  expect(seen.ridingAtNext).toBe(true);
  expect(seen.offKind).toBe('foot');
  expect(seen.standing.kind).toBe('foot');
  expect(seen.standing.grounded).toBe(true);
  expect(seen.standing.gap).toBeLessThan(0.6);
  expect(seen.standing.height).toBeGreaterThan(-0.1);
  expect(seen.standing.height).toBeLessThan(0.6);
  // negative offset is the north pavement, outside the 9 m carriageway
  expect(seen.standing.offset).toBeLessThan(-PLATFORM.hw - 0.5);
  expect(seen.after.kind).toBe('foot');
  expect(seen.after.grounded).toBe(true);
  expect(seen.after.moved).toBeGreaterThan(0.5);
  expect(seen.after.offset).toBeLessThanOrEqual(seen.standing.offset + 0.1);
  expect(seen.after.offset).toBeLessThan(-PLATFORM.hw);
  expect(seen.after.height).toBeGreaterThan(-0.15);
  expect(seen.after.height).toBeLessThan(0.8);
  // still on foot at its platform keeps the tram waiting for the next passenger's sake too
  expect(seen.tramParked).toBe(true);
});

test('a tram with nobody waiting dwells for about five seconds, and stays longer when someone reaches the pavement', async ({
  page,
  play,
}) => {
  await begin(play);
  const stopS = STOP.centreStreet;
  await fixture(page, stopS, stopS - 10, 5, 'far');

  const seen = await page.evaluate((berth) => {
    const { game, tramLab: lab } = window;
    const { tram } = lab;
    const dt = 1 / 30;
    const atBerth = () => Math.abs(tram.s - berth) < 0.01 && Math.abs(tram.v) < 0.001;
    const until = (done: () => boolean, cap: number) => {
      let n = 0;
      for (; n < cap; n++) {
        game.tick(dt);
        if (done()) break;
      }
      return n;
    };
    // nobody is waiting: how long between stopping and starting again?
    const arrive1 = until(atBerth, 30 * 20);
    let ticks = 0;
    for (; ticks < 30 * 12; ticks++) {
      game.tick(dt);
      if (tram.v > 0.25 || tram.s > berth + 0.05) break;
    }
    const dwell = ticks * dt;
    const leftByItself = tram.v > 0.25 || tram.s > berth + 0.05;

    // send it at the berth again; three seconds into the dwell somebody walks up to the pavement
    lab.place(berth - 10, 5);
    const arrive2 = until(atBerth, 30 * 20);
    for (let i = 0; i < 90; i++) game.tick(dt);
    const beforeFoot = atBerth();
    lab.standAt(berth);
    let heldTicks = 0;
    for (; heldTicks < 30 * 4; heldTicks++) {
      game.tick(dt);
      if (!atBerth()) break;
    }
    const parkedForFoot = atBerth();
    const onFoot = game.player.vehicle === null;
    const p = lab.platform(berth);
    const me = game.player.position;
    const onPlatform = Math.hypot(me.x - p.x, me.z - p.z) < 1;
    // they walk off again, and the tram is free to leave
    lab.standFar();
    let after = 0;
    for (; after < 30 * 10; after++) {
      game.tick(dt);
      if (tram.v > 0.25 || tram.s > berth + 0.05) break;
    }
    const leftAfter = tram.v > 0.25 || tram.s > berth + 0.05;
    return {
      arrive1,
      dwell,
      leftByItself,
      arrive2,
      beforeFoot,
      heldTicks,
      parkedForFoot,
      onFoot,
      onPlatform,
      leaveDelay: (after + 1) * dt,
      leftAfter,
    };
  }, stopS);
  expect(seen.arrive1).toBeLessThan(30 * 15);
  expect(seen.dwell).toBeGreaterThan(4.4);
  expect(seen.dwell).toBeLessThan(6.3);
  expect(seen.leftByItself).toBe(true);
  expect(seen.arrive2).toBeLessThan(30 * 15);
  expect(seen.beforeFoot).toBe(true);
  expect(seen.heldTicks).toBe(120);
  expect(seen.parkedForFoot).toBe(true);
  expect(seen.onFoot).toBe(true);
  expect(seen.onPlatform).toBe(true);
  expect(seen.leftAfter).toBe(true);
  expect(seen.leaveDelay).toBeGreaterThan(1.2);
  expect(seen.leaveDelay).toBeLessThan(6.5);
});

test('a tram ride survives a reload for a new graphics setting and picks up on the rails', async ({ page, play }) => {
  await begin(play);
  const stopS = STOP.centreStreet;
  await fixture(page, stopS, stopS - 16, 5, 'platform');

  const before = await page.evaluate((berth) => {
    const { game, streets, tramLab: lab } = window;
    const { tram, keys } = lab;
    const dt = 1 / 30;
    const atBerth = () => Math.abs(tram.s - berth) < 0.01 && Math.abs(tram.v) < 0.01;
    let waited = 0;
    for (; waited < 30 * 20; waited++) {
      game.tick(dt);
      if (atBerth()) break;
    }
    keys.enter = true;
    game.tick(dt);
    const kind = game.player.vehicle?.kind ?? 'foot';
    let departed = 0;
    for (; departed < 30 * 15; departed++) {
      game.tick(dt);
      if (tram.s > berth + 1.5 && tram.v > 2.5) break;
    }
    const lane = streets.onRoad('DVR', tram.s, tram.lane);
    return {
      kind,
      waited,
      departed,
      s: tram.s,
      v: tram.v,
      x: tram.car.position.x,
      y: tram.car.position.y,
      z: tram.car.position.z,
      gap: Math.hypot(tram.car.position.x - lane.x, tram.car.position.z - lane.z),
      onRails: !tram.car.simulated && game.traffic.drivers.includes(tram),
      trams: game.traffic.drivers.filter((d) => d.tram).length,
    };
  }, stopS);
  expect(before.kind).toBe('tram');
  expect(before.waited).toBeLessThan(30 * 15);
  expect(before.departed).toBeLessThan(30 * 12);
  expect(before.s).toBeGreaterThan(stopS + 1.5);
  expect(before.v).toBeGreaterThan(2.5);
  expect(before.gap).toBeLessThan(0.75);
  expect(before.onRails).toBe(true);
  expect(before.trams).toBe(4);

  await page.evaluate(() => window.flow.send({ type: 'PAUSE' }));
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
  await page.getByRole('tab', { name: '設定' }).click();
  const again = page.waitForEvent('load');
  await page.getByRole('radio', { name: '低' }).click();
  await again;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();

  const restored = await page.evaluate(
    ({ x, y, z, s }) => {
      const { game, streets } = window;
      const v = game.player.vehicle;
      if (!v) throw new Error('no vehicle after reload');
      const d = game.traffic.drivers.find((o) => o.tram && o.car === v);
      const lane = d ? streets.onRoad('DVR', d.s, d.lane) : null;
      return {
        phase: game.stats().phase,
        mode: game.player.mode,
        kind: v.kind,
        listed: Boolean(d),
        ambient: Boolean(d && d.tram && !v.simulated),
        simulated: v.simulated,
        dir: d ? d.dir : 0,
        lane: d ? d.lane : 0,
        s: d ? d.s : NaN,
        drift: d ? Math.abs(d.s - s) : NaN,
        gap: Math.hypot(v.position.x - x, v.position.z - z),
        height: Math.abs(v.position.y - y),
        laneGap: lane ? Math.hypot(v.position.x - lane.x, v.position.z - lane.z) : NaN,
        trams: game.traffic.drivers.filter((o) => o.tram).length,
      };
    },
    { x: before.x, y: before.y, z: before.z, s: before.s },
  );
  expect(restored.phase).toBe('paused');
  expect(restored.mode).toBe('vehicle');
  expect(restored.kind).toBe('tram');
  expect(restored.listed).toBe(true);
  expect(restored.ambient).toBe(true);
  expect(restored.simulated).toBe(false);
  expect(restored.dir).toBe(1);
  expect(restored.lane).toBe(-1.5);
  // the tram comes back on the DVR sample nearest where it was saved, on its own lane and heading
  expect(restored.drift).toBeLessThan(1.5);
  expect(restored.gap).toBeLessThan(4);
  expect(restored.height).toBeLessThan(1);
  expect(restored.laneGap).toBeLessThan(0.5);
  expect(restored.trams).toBe(4);

  await page.getByRole('button', { name: '繼續' }).click();
  expect(await play.run(0.3)).toMatchObject({ phase: 'playing', mode: 'vehicle' });
  const riding = await page.evaluate(() => {
    const { game, streets } = window;
    const v = game.player.vehicle;
    if (!v) throw new Error('no vehicle after resuming');
    const d = game.traffic.drivers.find((o) => o.tram && o.car === v);
    const lane = d ? streets.onRoad('DVR', d.s, d.lane) : null;
    return {
      kind: v.kind,
      listed: Boolean(d),
      simulated: v.simulated,
      s: d ? d.s : NaN,
      v: d ? d.v : NaN,
      gap: lane ? Math.hypot(v.position.x - lane.x, v.position.z - lane.z) : NaN,
      withTram: game.player.position.distanceTo(v.position),
    };
  });
  expect(riding.kind).toBe('tram');
  expect(riding.listed).toBe(true);
  expect(riding.simulated).toBe(false);
  expect(riding.s).toBeGreaterThan(restored.s + 0.05);
  expect(riding.v).toBeGreaterThan(0.5);
  expect(riding.gap).toBeLessThan(0.75);
  expect(riding.withTram).toBeLessThan(1);
  await expect(page.getByRole('region', { name: '電車' })).toBeVisible();
});
