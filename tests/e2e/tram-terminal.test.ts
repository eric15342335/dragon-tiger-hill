/** The end of the tram line: the passenger is told to get off, put down safely, and the tram turns round only when nobody is looking. */
import type { Page } from '@playwright/test';

import { TRAM_STOPS, tramTerminalS } from '../../src/world/streets/tram-stops';
import { expect, type Play, test } from './play';

const DVR = 'DVR';
const stopSample = (id: string): number => {
  const stop = TRAM_STOPS.find((o) => o.id === id);
  if (!stop) throw new Error(`Missing tram stop ${id}`);
  return stop.s;
};
const EAST_BERTH = stopSample('sheung-wan');
const WEST_BERTH = stopSample('kennedy-town');
/** Where the game puts the pavement beside a stop: beyond the kerb, a little ahead of the berth. */
const PLATFORM = { hw: 9, kerb: 0.16, beyondKerb: 0.92, ahead: 2.2 } as const;
/** The playable map ends here; a passenger set down beyond it would be outside the game. */
const EDGE = { minX: -464, maxX: 464, minZ: -380, maxZ: 444 } as const;
/** Each direction's last berth, the terminal sample beyond it, and the stop the game calls that berth. */
const LINES = {
  east: {
    dir: 1,
    berthS: EAST_BERTH,
    fromS: EAST_BERTH - 2,
    speed: 4,
    terminalS: tramTerminalS(1),
    id: 'sheung-wan',
    name: '上環',
  },
  west: {
    dir: -1,
    berthS: WEST_BERTH,
    fromS: WEST_BERTH + 2,
    speed: 4,
    terminalS: tramTerminalS(-1),
    id: 'kennedy-town',
    name: '堅尼地城',
  },
} as const;
type Line = (typeof LINES)[keyof typeof LINES];
/** Where to stage a tram for a test: its line, and how far short of the berth and how fast it starts. */
interface Stage {
  dir: 1 | -1;
  berthS: number;
  fromS: number;
  speed: number;
  terminalS: number;
  id: string;
  name: string;
}

interface Platform {
  x: number;
  y: number;
  z: number;
}
type TramDriver = Window['game']['traffic']['drivers'][number];
interface TerminalLab {
  keys: { enter: boolean; aim: number | null };
  tram: TramDriver;
  /** A second tram of the same direction, for the queue at the terminus. */
  front: TramDriver;
  place: (s: number, speed: number) => void;
  platform: (stop: number) => Platform;
  standAt: (stop: number) => void;
}
declare global {
  interface Window {
    terminalLab: TerminalLab;
  }
}

async function begin(play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
}

/**
 * Puts a tram of the chosen direction on its rails a little short of its last berth, with the player waiting on that
 * berth's pavement. `place` moves the tram along its own track, so the fixture never puts it on the wrong side.
 */
async function fixture(page: Page, line: Stage) {
  await page.evaluate(
    ({ stopS, fromS, speed, dir, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const { player, traffic } = game;
      const read = game.input.read.bind(game.input);
      const keys: TerminalLab['keys'] = { enter: false, aim: null };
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
      const tram = traffic.drivers.findLast((d) => d.tram && d.dir === dir);
      if (!tram) throw new Error(`no tram heading ${dir}`);
      const place = (s: number, v: number) => {
        tram.s = s;
        tram.v = v;
        const p = streets.onRoad(road, s, tram.lane);
        tram.x = p.x;
        tram.z = p.z;
        tram.heading = Math.atan2(p.tx * tram.dir, p.tz * tram.dir);
        tram.car.place(p.x, p.y, p.z, tram.heading);
      };
      const platform = (stop: number) => {
        // eastbound trams call at the north pavement, westbound ones at the south pavement
        const p = streets.onRoad(road, stop + shape.ahead, -dir * (shape.hw + shape.beyondKerb));
        return { x: p.x, y: p.y + shape.kerb, z: p.z };
      };
      const standAt = (stop: number) => {
        const p = platform(stop);
        player.teleport(p.x, p.y + 0.22, p.z, Math.PI / 2);
        game.rig.snap(player.position, Math.PI / 2);
      };
      standAt(stopS);
      place(fromS, speed);
      window.terminalLab = { keys, tram, front: tram, place, platform, standAt };
    },
    { stopS: line.berthS, fromS: line.fromS, speed: line.speed, dir: line.dir, DVR, PLATFORM },
  );
}

/** Boards at the last berth, rides to the end of the line, and checks the HUD, the alighting and the unseen turn-round. */
async function lastBerthToTerminus(page: Page, play: Play, line: Line) {
  const { dir, berthS, terminalS, id, name: berthName } = line;
  const travelLane = -dir * 1.5;
  const turnedLane = dir * 1.5;
  await begin(play);
  await fixture(page, line);

  // 1. The tram arrives at its last berth and holds its doors for the passenger waiting on its pavement.
  const waited = await page.evaluate((berth) => {
    const { game, terminalLab: lab } = window;
    const { tram } = lab;
    const dt = 1 / 30;
    const atBerth = () => Math.abs(tram.s - berth) < 0.01 && Math.abs(tram.v) < 0.01;
    let arrival = 0;
    for (; arrival < 30 * 20; arrival++) {
      game.tick(dt);
      if (atBerth()) break;
    }
    let held = 0;
    for (; held < 60; held++) {
      game.tick(dt);
      if (!atBerth()) break;
    }
    const p = lab.platform(berth);
    const me = game.player.position;
    return {
      arrival,
      arrived: atBerth(),
      held,
      dwell: tram.dwell?.stop.id ?? null,
      dir: tram.dir,
      lane: tram.lane,
      onPlatform: Math.hypot(me.x - p.x, me.z - p.z) < 1 && Math.abs(me.y - p.y) < 1,
      onFoot: game.player.vehicle === null,
      grounded: game.player.grounded,
      trams: game.traffic.drivers.filter((d) => d.tram).length,
    };
  }, berthS);
  expect(waited.arrived).toBe(true);
  expect(waited.arrival).toBeLessThan(30 * 8);
  expect(waited.held).toBe(60);
  expect(waited).toMatchObject({
    dwell: id,
    dir,
    lane: travelLane,
    onPlatform: true,
    onFoot: true,
    grounded: true,
    trams: 4,
  });
  // the last berth has no next stop to name, so the boarding prompt is the generic one
  await expect(page.getByText('上電車').first()).toBeVisible();

  // 2. E boards as a passenger: no crime, no heat, no release, the tram keeps its rails and its driver.
  const boarded = await page.evaluate(() => {
    const { game, terminalLab: lab } = window;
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
    // the HUD catches up on the next ticks: the prompt from the boarding tick is still the one on foot
    game.tick(1 / 30);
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
      dwellLeft: tram.dwell?.left ?? 0,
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
  expect(boarded.dwellLeft).toBeGreaterThan(4);

  // the passenger gets the tram card and the passenger's keys, not a driver's speedometer
  const guide = page.getByLabel('按鍵', { exact: true });
  await expect(guide).toContainText('到站落車');
  await expect(guide).toContainText('響鐘');
  await expect(guide).toContainText('轉台');
  const card = page.getByRole('region', { name: '電車' });
  const prompt = page.locator('p.plate:has(kbd)');
  await expect(card).toBeVisible();
  await expect(card).toContainText(`而家喺${berthName}`);
  await expect(prompt).toContainText(`喺${berthName}落車`);

  // 3. The berth dwell runs out while the passenger is aboard; the tram runs on towards the end of the line.
  const underway = await page.evaluate(
    ({ berth, dir: way }) => {
      const { game, terminalLab: lab } = window;
      const { tram } = lab;
      const dt = 1 / 30;
      const status = () => game.traffic.tramStatus(tram.car);
      let dwellTicks = 0;
      for (; dwellTicks < 30 * 10; dwellTicks++) {
        game.tick(dt);
        if (!tram.dwell) break;
      }
      let ticks = 0;
      let fastest = 0;
      let reversed = false;
      let leftAboard = false;
      // get well under way, but stop short of the terminal, where the exit prompt takes over
      for (; ticks < 30 * 30; ticks++) {
        game.tick(dt);
        fastest = Math.max(fastest, tram.v);
        if (tram.dir !== way || tram.lane !== -way * 1.5) reversed = true;
        if (game.player.vehicle !== tram.car) leftAboard = true;
        if ((tram.s - berth) * way >= 1.5 && tram.v > 1.5) break;
      }
      const now = status();
      return {
        dwellTicks,
        ticks,
        fastest,
        reversed,
        leftAboard,
        s: tram.s,
        v: tram.v,
        at: now?.at?.id ?? null,
        next: now?.next?.id ?? null,
        terminus: now?.terminus === true,
        destination: now?.destination?.id ?? null,
        aboard: game.player.vehicle === tram.car,
        onRails: !tram.car.simulated && tram.car.kind === 'tram',
        ambient: game.traffic.drivers.includes(tram),
        trams: game.traffic.drivers.filter((d) => d.tram).length,
      };
    },
    { berth: berthS, dir },
  );
  expect(underway.dwellTicks).toBeGreaterThan(30 * 4.6);
  expect(underway.dwellTicks).toBeLessThan(30 * 5.4);
  expect(underway.ticks).toBeGreaterThan(0);
  expect(underway.ticks).toBeLessThan(30 * 20);
  expect(underway.fastest).toBeGreaterThan(2);
  expect((underway.s - berthS) * dir).toBeGreaterThan(1.4);
  expect(underway.v).toBeGreaterThan(1.5);
  expect(underway.terminus).toBe(false);
  expect(underway.reversed).toBe(false);
  expect(underway.leftAboard).toBe(false);
  expect(underway).toMatchObject({
    at: null,
    next: null,
    destination: id,
    aboard: true,
    onRails: true,
    ambient: true,
    trams: 4,
  });

  // past the last berth there is no next stop: the card gives the end-of-line instruction, never
  // a fallback such as the tram's own model name
  await expect(card).toBeVisible();
  await expect(card).toContainText('總站到喇，落車');
  await expect(card).not.toContainText('下一站：');
  const underWay = (await card.innerText())
    .split('\n')
    .map((text) => text.trim())
    .filter(Boolean);
  expect(underWay).toEqual(['電車', '總站到喇，落車']);
  await expect(prompt).toBeHidden();

  // 4. It runs on to the end of the line and stops; the prompt then joins the card's end-of-line instruction.
  const ridden = await page.evaluate(
    ({ berth, dir: way }) => {
      const { game, streets, terminalLab: lab } = window;
      const { tram } = lab;
      const dt = 1 / 30;
      const status = () => game.traffic.tramStatus(tram.car);
      let reversed = false;
      let leftAboard = false;
      let runTicks = 0;
      let travelled = (tram.s - berth) * way;
      for (; runTicks < 30 * 40; runTicks++) {
        game.tick(dt);
        // samples covered beyond the last berth, in the tram's own direction
        travelled = Math.max(travelled, (tram.s - berth) * way);
        if (tram.dir !== way || tram.lane !== -way * 1.5) reversed = true;
        if (game.player.vehicle !== tram.car) leftAboard = true;
        if (status()?.terminus) break;
      }
      const atTerminus = status()?.terminus === true;
      const stop = { s: tram.s, v: tram.v, travelled };
      // stay aboard for three seconds: the tram fills the view and must not turn round under the passenger's nose
      for (let i = 0; i < 90; i++) {
        game.tick(dt);
        if (tram.dir !== way || tram.lane !== -way * 1.5) reversed = true;
        if (game.player.vehicle !== tram.car) leftAboard = true;
      }
      const held = status();
      const rail = streets.onRoad('DVR', tram.s, tram.lane);
      const c = tram.car.position;
      return {
        runTicks,
        stop,
        atTerminus,
        reversed,
        leftAboard,
        held: {
          dir: tram.dir,
          lane: tram.lane,
          s: tram.s,
          v: tram.v,
          terminus: held?.terminus === true,
          at: held?.at?.id ?? null,
          next: held?.next?.id ?? null,
          destination: held?.destination?.id ?? null,
        },
        gap: Math.hypot(c.x - rail.x, c.z - rail.z),
        onRails: !tram.car.simulated && tram.car.kind === 'tram',
        ambient: game.traffic.drivers.includes(tram),
        trams: game.traffic.drivers.filter((d) => d.tram).length,
        aboard: game.player.vehicle === tram.car,
      };
    },
    { berth: berthS, dir },
  );
  expect(ridden.runTicks).toBeGreaterThan(0);
  expect(ridden.runTicks).toBeLessThan(30 * 30);
  expect(ridden.atTerminus).toBe(true);
  // the tram pulls up a fraction of a sample short of the terminal and never runs past it
  const toTerminal = Math.abs(terminalS - berthS);
  expect(ridden.stop.travelled).toBeGreaterThan(toTerminal - 0.2);
  expect(ridden.stop.travelled).toBeLessThanOrEqual(toTerminal);
  expect(ridden.stop.v).toBeLessThan(0.2);
  expect(Math.abs(ridden.stop.s - terminalS)).toBeLessThan(0.5);
  expect(ridden.reversed).toBe(false);
  expect(ridden.leftAboard).toBe(false);
  expect(ridden.held).toMatchObject({
    dir,
    lane: travelLane,
    terminus: true,
    at: null,
    next: null,
    destination: id,
  });
  expect(Math.abs(ridden.held.s - terminalS)).toBeLessThan(0.5);
  expect(Math.abs(ridden.held.v)).toBeLessThan(0.2);
  expect(ridden.gap).toBeLessThan(0.75);
  expect(ridden).toMatchObject({ onRails: true, ambient: true, trams: 4, aboard: true });

  // the HUD now says end of the line, and the card carries the end-of-line instruction rather than a next stop
  await expect(prompt).toContainText('總站到喇，落車');
  await expect(prompt).toContainText('E');
  await expect(card).toBeVisible();
  await expect(card).toContainText('總站到喇，落車');
  await expect(card).not.toContainText('下一站');
  const lines = (await card.innerText())
    .split('\n')
    .map((text) => text.trim())
    .filter(Boolean);
  expect(lines).toEqual(['電車', '總站到喇，落車']);

  // 5. E at the end of the line puts the passenger down beside the tram, grounded, on foot and inside the map.
  const alighted = await page.evaluate(
    ({ dir: way, edge }) => {
      const { game, terminalLab: lab } = window;
      const { tram, keys } = lab;
      const dt = 1 / 30;
      const status = () => game.traffic.tramStatus(tram.car);
      keys.enter = true;
      game.tick(dt);
      const off = {
        kind: game.player.vehicle?.kind ?? 'foot',
        onFoot: game.player.vehicle === null,
        mode: game.player.mode,
        aboard: game.player.vehicle === tram.car,
      };
      // stand still for two seconds while the player lands and the tram waits right beside them
      let reversed = false;
      for (let i = 0; i < 60; i++) {
        game.tick(dt);
        if (tram.dir !== way || tram.lane !== -way * 1.5) reversed = true;
      }
      const me = game.player.position;
      const c = tram.car.position;
      const f = tram.car.forward;
      const [dx, dz] = [me.x - c.x, me.z - c.z];
      const along = dx * f.x + dz * f.z;
      const sideways = dx * f.z - dz * f.x;
      const half = tram.car.model.half;
      const at = status();
      return {
        off,
        reversed,
        settled: {
          kind: game.player.vehicle?.kind ?? 'foot',
          onFoot: game.player.vehicle === null,
          mode: game.player.mode,
          grounded: game.player.grounded,
          halfWidth: half[0],
          // beside the tram, not under or inside its body
          sideways,
          along,
          inside: Math.abs(along) < half[2] && Math.abs(sideways) < half[0],
          gap: Math.hypot(dx, dz),
          height: me.y - c.y,
          // negative anywhere inside the playable map, positive beyond its edge
          beyond: Math.max(edge.minX - me.x, me.x - edge.maxX, edge.minZ - me.z, me.z - edge.maxZ),
        },
        tram: {
          dir: tram.dir,
          lane: tram.lane,
          s: tram.s,
          terminus: at?.terminus === true,
          ambient: game.traffic.drivers.includes(tram),
          onRails: !tram.car.simulated && tram.car.kind === 'tram',
        },
      };
    },
    { dir, edge: EDGE },
  );
  expect(alighted.off).toMatchObject({ kind: 'foot', onFoot: true, mode: 'foot', aboard: false });
  expect(alighted.reversed).toBe(false);
  expect(alighted.settled).toMatchObject({ kind: 'foot', onFoot: true, mode: 'foot', grounded: true, inside: false });
  // stepped out on the kerb side of its own lane, clear of the body by the player's own standing room
  expect(alighted.settled.sideways).toBeGreaterThan(alighted.settled.halfWidth + 0.3);
  expect(alighted.settled.sideways).toBeLessThan(3);
  expect(alighted.settled.along).toBeLessThan(4.2);
  expect(alighted.settled.gap).toBeLessThan(3);
  expect(alighted.settled.height).toBeGreaterThan(-0.25);
  expect(alighted.settled.height).toBeLessThan(0.8);
  expect(alighted.settled.beyond).toBeLessThan(0);
  expect(alighted.tram).toMatchObject({ dir, lane: travelLane, terminus: true, ambient: true, onRails: true });
  expect(Math.abs(alighted.tram.s - terminalS)).toBeLessThan(0.5);
  // the passenger card is gone and the prompt is no longer the end-of-line instruction
  await expect(card).toBeHidden();
  await expect(prompt).not.toContainText('總站到喇，落車');
  // standing beside the stopped tram, the prompt is the generic boarding instruction again
  await expect(prompt).toContainText('上電車');

  // 6. The tram holds at the end of the line while the player is beside it and while they are still within sight,
  //    then turns round on the other track once they have walked well away and the camera no longer sees it.
  const turned = await page.evaluate(
    ({ dir: way, terminal, edge }) => {
      const { game, streets, terminalLab: lab } = window;
      const { tram, keys } = lab;
      const dt = 1 / 30;
      const me = game.player.position;
      const car = tram.car.position;
      const apart = () => Math.hypot(me.x - car.x, me.z - car.z);
      /** What the traffic counts as seeing the tram: close, or in front of the camera within the tram's reach. */
      const seen = () => {
        const cam = game.camera.position;
        const [dx, dy, dz] = [car.x - cam.x, car.y + 1 - cam.y, car.z - cam.z];
        const d = Math.hypot(dx, dy, dz);
        if (d < 40) return true;
        const gaze = cam.clone();
        game.camera.getWorldDirection(gaze);
        return d < 420 && (dx * gaze.x + dy * gaze.y + dz * gaze.z) / d > 0.55;
      };
      // face down the road, away from the tram, and walk straight back alongside its track, clear of its body
      const rail = streets.onRoad('DVR', tram.s, tram.lane);
      const aim = Math.atan2(-way * rail.tx, -way * rail.tz);
      game.rig.snap(me, aim);

      let flipped = false;
      let flippedWhileSeen = true;
      let flippedAt = { tick: 0, apart: 0, s: 0, lane: 0 };
      /** The tram pulling away from the terminus on the other track, once it has covered five metres. */
      let running: {
        v: number;
        s: number;
        dir: number;
        lane: number;
        moved: number;
        gap: number;
        across: number;
        facing: number;
        ambient: boolean;
        onRails: boolean;
        inRegistry: boolean;
        onFoot: boolean;
      } | null = null;
      const snapshot = () => {
        const on = streets.onRoad('DVR', tram.s, tram.lane);
        const c = tram.car.position;
        const f = tram.car.forward;
        return {
          v: tram.v,
          s: tram.s,
          dir: tram.dir,
          lane: tram.lane,
          moved: (tram.s - terminal) * tram.dir,
          gap: Math.hypot(c.x - on.x, c.z - on.z),
          across: Math.abs((c.x - on.x) * -on.tz + (c.z - on.z) * on.tx),
          facing: (f.x * on.tx + f.z * on.tz) * tram.dir,
          ambient: game.traffic.drivers.includes(tram),
          onRails: !tram.car.simulated && tram.car.kind === 'tram',
          inRegistry: game.vehicleRegistry.has(tram.car),
          onFoot: game.player.vehicle === null,
        };
      };
      let ticks = 0;
      const walk = (until: number) => {
        keys.aim = aim;
        for (; ticks < 30 * 25; ticks++) {
          const wasSeen = seen();
          const wasDir = tram.dir;
          game.tick(dt);
          if (!flipped && tram.dir !== wasDir) {
            flipped = true;
            flippedWhileSeen = wasSeen;
            flippedAt = { tick: ticks, apart: apart(), s: tram.s, lane: tram.lane };
          }
          if (!running && tram.dir === -way && (tram.s - terminal) * tram.dir >= 2.5) running = snapshot();
          if (apart() >= until) break;
        }
      };

      walk(30);
      keys.aim = null;
      // thirty metres away the tram is still in plain sight: it must wait while the player stands and watches
      let watchedReversed = false;
      let watchedSeen = true;
      for (let i = 0; i < 90; i++) {
        if (!seen()) watchedSeen = false;
        game.tick(dt);
        if (tram.dir !== way) watchedReversed = true;
      }
      const watched = {
        apart: apart(),
        seen: watchedSeen,
        reversed: watchedReversed,
        dir: tram.dir,
        lane: tram.lane,
        s: tram.s,
      };

      // walk well past 45 m: out of sight behind the player, the tram turns and pulls away on the other track
      walk(52);
      keys.aim = null;
      const walked = {
        ticks,
        apart: apart(),
        dir: tram.dir,
        lane: tram.lane,
        s: tram.s,
        seen: seen(),
        grounded: game.player.grounded,
        onFoot: game.player.vehicle === null,
        beyond: Math.max(edge.minX - me.x, me.x - edge.maxX, edge.minZ - me.z, me.z - edge.maxZ),
      };

      // if it has not already turned once out of sight, wait for it to do so now
      let linger = 0;
      for (; linger < 30 * 10 && tram.dir === way; linger++) {
        const wasSeen = seen();
        game.tick(dt);
        if (tram.dir !== way && !flipped) {
          flipped = true;
          flippedWhileSeen = wasSeen;
          flippedAt = { tick: ticks + linger, apart: apart(), s: tram.s, lane: tram.lane };
        }
        if (!running && tram.dir === -way && (tram.s - terminal) * tram.dir >= 2.5) running = snapshot();
      }
      const reversed = tram.dir === -way;

      // if it has not yet covered five metres on the other track, wait until it does
      for (let i = 0; i < 30 * 8 && !running; i++) {
        game.tick(dt);
        if (tram.dir === -way && (tram.s - terminal) * tram.dir >= 2.5) running = snapshot();
        if (tram.dwell) break;
      }

      // and it carries on to the next stop on its new track, back in service
      let home = 0;
      for (; home < 30 * 25; home++) {
        game.tick(dt);
        if (tram.dwell) break;
      }
      const spot = tram.dwell?.stop ?? null;
      const homeLane = streets.onRoad('DVR', tram.s, tram.lane);
      const hc = tram.car.position;
      return {
        walked,
        watched,
        flipped,
        flippedWhileSeen,
        flippedAt,
        linger,
        reversed,
        running,
        home: {
          ticks: home,
          at: spot?.id ?? null,
          s: tram.s,
          dir: tram.dir,
          lane: tram.lane,
          gap: Math.hypot(hc.x - homeLane.x, hc.z - homeLane.z),
          ambient: game.traffic.drivers.includes(tram),
          onRails: !tram.car.simulated && tram.car.kind === 'tram',
          aboard: game.player.vehicle === tram.car,
          onFoot: game.player.vehicle === null,
        },
      };
    },
    { dir, terminal: terminalS, edge: EDGE },
  );
  // the player really walked away, still on foot and inside the map, and was still at 30 m when the tram held steady
  expect(turned.walked.apart).toBeGreaterThan(50);
  expect(turned.walked.onFoot).toBe(true);
  expect(turned.walked.grounded).toBe(true);
  expect(turned.walked.beyond).toBeLessThan(0);
  expect(turned.watched.apart).toBeGreaterThan(29);
  expect(turned.watched.seen).toBe(true);
  expect(turned.watched.reversed).toBe(false);
  expect(turned.watched.dir).toBe(dir);
  expect(turned.watched.lane).toBe(travelLane);
  expect(Math.abs(turned.watched.s - terminalS)).toBeLessThan(0.5);
  // once unseen, the tram turns round: opposite direction, opposite track, still a tram on its rails
  expect(turned.flipped).toBe(true);
  expect(turned.flippedWhileSeen).toBe(false);
  expect(turned.flippedAt.apart).toBeGreaterThan(44);
  expect(turned.flippedAt.lane).toBe(turnedLane);
  expect(Math.abs(turned.flippedAt.s - terminalS)).toBeLessThan(0.5);
  expect(turned.reversed).toBe(true);
  expect(turned.running).not.toBeNull();
  if (!turned.running) throw new Error('the tram never pulled away from the terminus after turning round');
  expect(turned.running.dir).toBe(-dir);
  expect(turned.running.lane).toBe(turnedLane);
  expect(turned.running.v).toBeGreaterThan(1);
  expect(turned.running.moved).toBeGreaterThan(2.4);
  expect(turned.running.ambient).toBe(true);
  expect(turned.running.onRails).toBe(true);
  expect(turned.running.inRegistry).toBe(true);
  expect(turned.running.onFoot).toBe(true);
  expect(turned.running.gap).toBeLessThan(1.5);
  expect(turned.running.facing).toBeGreaterThan(0.5);
  // it comes back to the berth it left, on the other track, with its doors open again
  expect(turned.home).toMatchObject({
    at: id,
    dir: -dir,
    lane: turnedLane,
    ambient: true,
    onRails: true,
    aboard: false,
    onFoot: true,
  });
  expect(turned.home.gap).toBeLessThan(0.5);
  expect(turned.home.ticks).toBeLessThan(30 * 20);
  expect(Math.abs(turned.home.s - berthS)).toBeLessThan(0.01);
}

test('at Sheung Wan the passenger is told the line has ended, steps off safely, and the tram turns only once out of sight', async ({
  page,
  play,
}) => {
  await lastBerthToTerminus(page, play, LINES.east);
});

test('the same end-of-line handover works westbound at Kennedy Town on the other track', async ({ page, play }) => {
  await lastBerthToTerminus(page, play, LINES.west);
});

test('a tram resting at Sheung Wan terminus holds the next one at its last berth until the line clears', async ({
  page,
  play,
}) => {
  const { berthS, terminalS } = LINES.east;
  await begin(play);
  await fixture(page, { ...LINES.east, fromS: 449, speed: 4.5 });

  // a first eastbound tram is already resting at the eastern terminal, in plain sight of the platform
  const staged = await page.evaluate((terminal) => {
    const { game, streets, terminalLab: lab } = window;
    const front = game.traffic.drivers.find((d) => d.tram && d.dir === 1 && d !== lab.tram);
    if (!front) throw new Error('no second eastbound tram');
    const p = streets.onRoad('DVR', terminal, front.lane);
    front.dwell = null;
    front.pass = null;
    front.waited = 0;
    front.s = terminal;
    front.v = 0;
    front.x = p.x;
    front.z = p.z;
    front.heading = Math.atan2(p.tx * front.dir, p.tz * front.dir);
    front.car.place(p.x, p.y, p.z, front.heading);
    lab.front = front;
    return { s: front.s, v: front.v, dir: front.dir, lane: front.lane };
  }, terminalS);
  expect(staged).toMatchObject({ s: terminalS, v: 0, dir: 1, lane: -1.5 });

  // the follower runs up to its last berth, Sheung Wan, and waits there with the terminal tram still ahead of it
  const queued = await page.evaluate(
    ({ at, terminal }) => {
      const { game, streets, terminalLab: lab } = window;
      const { tram, front } = lab;
      const dt = 1 / 30;
      const berth = () => Math.abs(tram.s - at) < 0.01 && Math.abs(tram.v) < 0.01;
      let waited = 0;
      for (; waited < 30 * 25; waited++) {
        game.tick(dt);
        if (berth() && tram.dwell?.stop.id === 'sheung-wan') break;
      }
      const rail = streets.onRoad('DVR', terminal, front.lane);
      const fp = front.car.position;
      return {
        arrived: { waited, stop: tram.dwell?.stop.id ?? null, s: tram.s, v: tram.v },
        front: {
          s: front.s,
          v: front.v,
          dir: front.dir,
          lane: front.lane,
          gap: Math.hypot(fp.x - rail.x, fp.z - rail.z),
          kind: front.car.kind,
          ambient: game.traffic.drivers.includes(front),
          onRails: !front.car.simulated && front.car.kind === 'tram',
          terminus: game.traffic.tramStatus(front.car)?.terminus === true,
        },
      };
    },
    { at: berthS, terminal: terminalS },
  );
  expect(queued.arrived).toMatchObject({ stop: 'sheung-wan', v: 0 });
  expect(Math.abs(queued.arrived.s - berthS)).toBeLessThan(0.01);
  expect(queued.arrived.waited).toBeLessThan(30 * 20);
  expect(queued.front).toMatchObject({
    dir: 1,
    lane: -1.5,
    v: 0,
    kind: 'tram',
    ambient: true,
    onRails: true,
    terminus: true,
  });
  expect(queued.front.gap).toBeLessThan(0.5);
  expect(Math.abs(queued.front.s - terminalS)).toBeLessThan(0.05);

  // board the follower with E, then sit aboard for thirty seconds: it must stay at Sheung Wan, doors open
  const held = await page.evaluate(
    ({ at }) => {
      const { game, terminalLab: lab } = window;
      const { tram, front, keys } = lab;
      const dt = 1 / 30;
      keys.enter = true;
      game.tick(dt);
      const boarded = {
        kind: game.player.vehicle?.kind ?? 'foot',
        aboard: game.player.vehicle === tram.car,
        onRails: !tram.car.simulated && tram.car.kind === 'tram',
      };
      // let the HUD pick up the passenger state before holding
      game.tick(dt);
      game.tick(dt);
      const start = { s: tram.s, v: tram.v, stop: tram.dwell?.stop.id ?? null, dwell: tram.dwell?.left ?? 0 };
      let earliest = tram.dwell?.left ?? 0;
      let fastest = 0;
      let turned = false;
      let leftAboard = false;
      let stopped = 0;
      for (let i = 0; i < 30 * 30; i++) {
        game.tick(dt);
        if (tram.dwell) earliest = Math.min(earliest, tram.dwell.left);
        fastest = Math.max(fastest, Math.abs(tram.v));
        if (tram.dir !== 1 || tram.lane !== -1.5) turned = true;
        if (game.player.vehicle !== tram.car) leftAboard = true;
        if (Math.abs(tram.s - at) < 0.001 && Math.abs(tram.v) < 0.001 && tram.dwell?.stop.id === 'sheung-wan')
          stopped += 1;
      }
      return {
        boarded,
        start,
        held: {
          ticks: 30 * 30,
          stop: tram.dwell?.stop.id ?? null,
          earliest,
          s: tram.s,
          v: tram.v,
          fastest,
          stopped,
          turned,
          leftAboard,
          aboard: game.player.vehicle === tram.car,
          ambient: game.traffic.drivers.includes(tram),
          onRails: !tram.car.simulated && tram.car.kind === 'tram',
        },
        front: {
          s: front.s,
          dir: front.dir,
          lane: front.lane,
          ambient: game.traffic.drivers.includes(front),
          onRails: !front.car.simulated && front.car.kind === 'tram',
        },
      };
    },
    { at: berthS },
  );
  expect(held.boarded).toMatchObject({ kind: 'tram', aboard: true, onRails: true });
  expect(held.start).toMatchObject({ stop: 'sheung-wan', v: 0 });
  expect(held.held).toMatchObject({
    stop: 'sheung-wan',
    stopped: 30 * 30,
    fastest: 0,
    turned: false,
    leftAboard: false,
    aboard: true,
    ambient: true,
    onRails: true,
  });
  // the thirty seconds aboard neither moved it nor used up a moment of its dwell
  expect(held.held.v).toBe(0);
  expect(held.held.earliest).toBe(held.start.dwell);
  expect(held.held.earliest).toBeGreaterThan(4.9);
  expect(Math.abs(held.held.s - berthS)).toBeLessThan(0.001);
  expect(held.front).toMatchObject({ dir: 1, lane: -1.5, ambient: true, onRails: true });
  expect(Math.abs(held.front.s - terminalS)).toBeLessThan(0.05);

  // the card says where the passenger is and that this is the end of the line; E offers the stop's own exit
  const card = page.getByRole('region', { name: '電車' });
  const prompt = page.locator('p.plate:has(kbd)');
  await expect(card).toBeVisible();
  await expect(card).toContainText('而家喺上環');
  await expect(card).toContainText('總站到喇，落車');
  await expect(card).not.toContainText('下一站：');
  const stranded = (await card.innerText())
    .split('\n')
    .map((text) => text.trim())
    .filter(Boolean);
  expect(stranded).toEqual(['電車', '而家喺上環', '總站到喇，落車']);
  await expect(prompt).toContainText('E');
  await expect(prompt).toContainText('喺上環落車');

  // E at the held berth puts the passenger safely back on the north platform; both trams stay ambient on their rails
  const off = await page.evaluate(
    ({ at, edge }) => {
      const { game, terminalLab: lab } = window;
      const { tram, front, keys, platform } = lab;
      const dt = 1 / 30;
      keys.enter = true;
      game.tick(dt);
      const first = {
        kind: game.player.vehicle?.kind ?? 'foot',
        onFoot: game.player.vehicle === null,
        mode: game.player.mode,
        aboard: game.player.vehicle === tram.car,
      };
      let reversed = false;
      for (let i = 0; i < 60; i++) {
        game.tick(dt);
        if (tram.dir !== 1 || tram.lane !== -1.5) reversed = true;
      }
      const me = game.player.position;
      const p = platform(at);
      return {
        first,
        reversed,
        settled: {
          kind: game.player.vehicle?.kind ?? 'foot',
          onFoot: game.player.vehicle === null,
          mode: game.player.mode,
          grounded: game.player.grounded,
          gap: Math.hypot(me.x - p.x, me.z - p.z),
          height: me.y - p.y,
          beyond: Math.max(edge.minX - me.x, me.x - edge.maxX, edge.minZ - me.z, me.z - edge.maxZ),
        },
        tram: {
          s: tram.s,
          v: tram.v,
          stop: tram.dwell?.stop.id ?? null,
          dir: tram.dir,
          ambient: game.traffic.drivers.includes(tram),
          onRails: !tram.car.simulated && tram.car.kind === 'tram',
        },
        front: {
          s: front.s,
          dir: front.dir,
          lane: front.lane,
          ambient: game.traffic.drivers.includes(front),
          onRails: !front.car.simulated && front.car.kind === 'tram',
        },
      };
    },
    { at: berthS, edge: EDGE },
  );
  expect(off.first).toMatchObject({ kind: 'foot', onFoot: true, mode: 'foot', aboard: false });
  expect(off.reversed).toBe(false);
  expect(off.settled).toMatchObject({ kind: 'foot', onFoot: true, mode: 'foot', grounded: true });
  expect(off.settled.gap).toBeLessThan(0.6);
  expect(off.settled.height).toBeGreaterThan(-0.1);
  expect(off.settled.height).toBeLessThan(0.6);
  expect(off.settled.beyond).toBeLessThan(0);
  expect(off.tram).toMatchObject({ stop: 'sheung-wan', dir: 1, ambient: true, onRails: true });
  expect(Math.abs(off.tram.s - berthS)).toBeLessThan(0.01);
  expect(off.tram.v).toBe(0);
  expect(off.front).toMatchObject({ dir: 1, lane: -1.5, ambient: true, onRails: true });
  expect(Math.abs(off.front.s - terminalS)).toBeLessThan(0.05);
  await expect(card).toBeHidden();
  await expect(prompt).toContainText('上電車');
});
