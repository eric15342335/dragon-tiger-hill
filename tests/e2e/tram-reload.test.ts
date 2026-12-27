/** Reloading in the middle of a tram ride: the passenger comes back aboard, on the right rails and the right way round. */
import type { Page } from '@playwright/test';

import { TRAM_STOPS } from '../../src/world/streets/tram-stops';
import { expect, type Play, test } from './play';

const DVR = 'DVR';
const stopAt = (id: string) => {
  const stop = TRAM_STOPS.find((o) => o.id === id);
  if (!stop) throw new Error(`Missing tram stop ${id}`);
  return stop.s;
};
const WESTERN_STREET = stopAt('western-street');
const WESTERN_MARKET = stopAt('western-market');
/** Where the game puts the pavement beside a stop: beyond the kerb, a little ahead of the berth. */
const PLATFORM = { hw: 9, kerb: 0.16, beyondKerb: 0.92, ahead: 2.2 } as const;
/** How long the ride keeps going after it has clearly left Western Street, before the page is reloaded. */
const RIDE_SECONDS = 2.5;

type TramDriver = Window['game']['traffic']['drivers'][number];
interface ReloadLab {
  keys: { enter: boolean };
  tram: TramDriver;
  platform: (s: number) => { x: number; y: number; z: number };
  place: (s: number, speed: number) => void;
}
declare global {
  interface Window {
    reloadLab: ReloadLab;
  }
}

async function begin(play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
}

/** Puts an eastbound tram on the rails a little short of Western Street and the player on its pavement. */
async function stage(page: Page, fromS: number) {
  await page.evaluate(
    ({ from, stop, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const { player, traffic } = game;
      const native = game.input.read.bind(game.input);
      const keys: ReloadLab['keys'] = { enter: false };
      game.input.read = (riding, dt) => {
        const intent = native(riding, dt);
        intent.pressed.enter = keys.enter;
        keys.enter = false;
        return intent;
      };
      const tram = traffic.drivers.findLast((d) => d.tram && d.dir === 1);
      if (!tram) throw new Error('no eastbound tram');
      const place = (s: number, speed: number) => {
        tram.s = s;
        tram.v = speed;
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
      window.reloadLab = { keys, tram, platform, place };
      const p = platform(stop);
      player.teleport(p.x, p.y + 0.22, p.z, Math.PI / 2);
      game.rig.snap(player.position, Math.PI / 2);
      place(from, 5);
    },
    { from: fromS, stop: WESTERN_STREET, DVR, PLATFORM },
  );
}

/** Lets the tram brake at its berth and waits a moment on the pavement. */
function arrive(page: Page, stop: number) {
  return page.evaluate((berth) => {
    const { game } = window;
    const { tram } = window.reloadLab;
    const dt = 1 / 30;
    const atBerth = () => Math.abs(tram.s - berth) < 0.01 && Math.abs(tram.v) < 0.01;
    let ticks = 0;
    for (; ticks < 30 * 20; ticks++) {
      game.tick(dt);
      if (atBerth()) break;
    }
    for (let i = 0; i < 15; i++) game.tick(dt);
    return { ticks, atBerth: atBerth(), dwell: tram.dwell?.left ?? -1 };
  }, stop);
}

/** Presses E once through the injected input. */
function pressE(page: Page) {
  return page.evaluate(() => {
    const { game } = window;
    const { tram, keys } = window.reloadLab;
    keys.enter = true;
    game.tick(1 / 30);
    return {
      kind: game.player.vehicle?.kind ?? 'foot',
      aboard: game.player.vehicle === tram.car,
      mode: game.player.mode,
      phase: game.stats().phase,
    };
  });
}

/** Pauses through the flow, changes the Graphics radio in the pause dialog and waits out the reload. */
async function changeGraphics(page: Page) {
  await page.evaluate(() => window.flow.send({ type: 'PAUSE' }));
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
  await page.getByRole('tab', { name: '設定' }).click();
  const loaded = page.waitForEvent('load');
  await page.getByRole('radio', { name: '低' }).click();
  await loaded;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
}

/**
 * Everything the reloaded page knows about the ride, against the spot the last page saved. Every field is a finite
 * number or a plain flag, so a dropped session shows up as `kind: 'foot'` rather than as a thrown evaluation.
 */
function look(page: Page, saved: { x: number; y: number; z: number; s: number }) {
  return page.evaluate((at) => {
    const { game, streets } = window;
    const stats = game.stats();
    const v = game.player.vehicle;
    const drivers = game.traffic.drivers;
    const d = v ? drivers.find((o) => o.car === v) : undefined;
    const lane = d ? streets.onRoad('DVR', d.s, d.lane) : null;
    const expected = lane && d ? Math.atan2(lane.tx * d.dir, lane.tz * d.dir) : 0;
    const status = v ? game.traffic.tramStatus(v) : null;
    const headingError =
      v && d ? Math.abs(Math.atan2(Math.sin(v.heading - expected), Math.cos(v.heading - expected))) : -1;
    return {
      phase: stats.phase,
      mode: stats.mode,
      playerMode: game.player.mode,
      kind: v?.kind ?? 'foot',
      health: v?.health ?? -1,
      listed: Boolean(d),
      tramDriver: d?.tram === true,
      simulated: v?.simulated ?? true,
      kinematic: v?.body.isKinematic() ?? false,
      driverDir: d?.dir ?? 0,
      driverLane: d?.lane ?? 0,
      driverS: d?.s ?? -1,
      driverV: d?.v ?? -1,
      carSpeed: v?.speed ?? -1,
      carX: v?.position.x ?? 0,
      carY: v?.position.y ?? 0,
      carZ: v?.position.z ?? 0,
      driftSamples: d ? Math.abs(d.s - at.s) : -1,
      driftMetres: d ? Math.abs(d.s - at.s) * 2 : -1,
      gapSaved: v ? Math.hypot(v.position.x - at.x, v.position.z - at.z) : -1,
      heightSaved: v ? Math.abs(v.position.y - at.y) : -1,
      laneGap: v && lane ? Math.hypot(v.position.x - lane.x, v.position.z - lane.z) : -1,
      facing: v && lane && d ? (v.forward.x * lane.tx + v.forward.z * lane.tz) * d.dir : -1,
      headingError,
      withTram: v ? game.player.position.distanceTo(v.position) : -1,
      tramAt: status?.at?.id ?? null,
      tramNext: status?.next?.id ?? null,
      tramTerminus: status?.terminus ?? false,
      dwellLeft: d?.dwell?.left ?? -1,
      trams: drivers.filter((o) => o.tram).length,
      tramCars: game.vehicleRegistry.all.filter((o) => o.kind === 'tram').length,
      mission: stats.mission,
      step: stats.step,
      runStatus: game.director.run?.status ?? 'none',
      sessionKeys: sessionStorage.length,
    };
  }, saved);
}

type Reading = Awaited<ReturnType<typeof look>>;

/** What has to be true of a passenger who has just been put back on an ambient tram, paused or playing. */
function expectAboard(reading: Reading) {
  expect(reading.kind).toBe('tram');
  expect(reading.mode).toBe('vehicle');
  expect(reading.playerMode).toBe('vehicle');
  expect(reading.listed).toBe(true);
  expect(reading.tramDriver).toBe(true);
  // ambient trams stay kinematic on their rails; a simulated one has been knocked off them
  expect(reading.simulated).toBe(false);
  expect(reading.kinematic).toBe(true);
  expect(reading.driverDir).toBe(1);
  expect(reading.driverLane).toBe(-1.5);
  expect(reading.trams).toBe(4);
  expect(reading.tramCars).toBe(4);
  expect(reading.sessionKeys).toBe(0);
  // the mission that was being played before the reload is still the one on screen
  expect(reading.mission).toBe('m1');
  expect(reading.step).toBe(0);
  expect(reading.runStatus).toBe('active');
}

/** The passenger's tram is where it was saved, on its own lane and heading, to within a fraction of a road sample. */
function expectInPlace(reading: Reading) {
  expect(reading.driftSamples).toBeLessThan(1);
  expect(reading.driftMetres).toBeLessThan(2);
  expect(reading.gapSaved).toBeLessThan(3);
  expect(reading.heightSaved).toBeLessThan(1);
  expect(reading.laneGap).toBeLessThan(0.5);
  expect(reading.facing).toBeGreaterThan(0.99);
  expect(reading.headingError).toBeLessThan(0.1);
  expect(reading.withTram).toBeLessThan(2);
}

test('a tram ride already under way comes back aboard the same service after a graphics reload, and carries on', async ({
  page,
  play,
}) => {
  await begin(play);
  await stage(page, WESTERN_STREET - 16);
  const arrived = await arrive(page, WESTERN_STREET);
  expect(arrived.atBerth).toBe(true);
  expect(arrived.ticks).toBeLessThan(30 * 15);
  expect(arrived.dwell).toBeGreaterThan(0);

  const boarded = await pressE(page);
  expect(boarded).toMatchObject({ kind: 'tram', aboard: true, mode: 'vehicle', phase: 'playing' });
  await expect(page.getByRole('region', { name: '電車' })).toBeVisible();
  await expect(page.getByRole('region', { name: '電車' })).toContainText('下一站：西港城');
  await expect(page.getByLabel('按鍵', { exact: true })).toContainText('上車、落車、互動');

  const before = await page.evaluate(
    ({ berth, seconds }) => {
      const { game, streets } = window;
      const { tram } = window.reloadLab;
      const dt = 1 / 30;
      tram.car.health = 57;
      const lane = () => streets.onRoad('DVR', tram.s, tram.lane);
      let departed = 0;
      for (; departed < 30 * 15; departed++) {
        game.tick(dt);
        if (tram.s > berth + 1.5 && tram.v > 2.5) break;
      }
      // keep riding for a few more seconds, clear of the stop and into the stretch where a fresh westbound tram starts.
      // Another road user can hold the tram up; wait for it to clear rather than reloading mid-queue with no speed on.
      const atLeast = Math.round(seconds / dt);
      let riding = 0;
      for (; riding < 30 * 10; riding++) {
        game.tick(dt);
        if (riding + 1 >= atLeast && tram.s > berth + 6 && tram.v > 5) break;
      }
      const road = lane();
      const c = tram.car.position;
      const stats = game.stats();
      return {
        departed,
        seconds: (riding + 1) * dt,
        phase: stats.phase,
        mission: stats.mission,
        step: stats.step,
        kind: tram.car.kind,
        health: tram.car.health,
        aboard: game.player.vehicle === tram.car,
        listed: game.traffic.drivers.includes(tram),
        onRails: !tram.car.simulated,
        dir: tram.dir,
        lane: tram.lane,
        s: tram.s,
        v: tram.v,
        x: c.x,
        y: c.y,
        z: c.z,
        gap: Math.hypot(c.x - road.x, c.z - road.z),
        withTram: game.player.position.distanceTo(c),
        dwellLeft: tram.dwell?.left ?? -1,
      };
    },
    { berth: WESTERN_STREET, seconds: RIDE_SECONDS },
  );
  await test.info().attach('before-reload', { body: JSON.stringify(before, null, 2), contentType: 'application/json' });
  expect(before.departed).toBeLessThan(30 * 12);
  expect(before.phase).toBe('playing');
  expect(before.mission).toBe('m1');
  expect(before.step).toBe(0);
  expect(before.aboard).toBe(true);
  expect(before.listed).toBe(true);
  expect(before.onRails).toBe(true);
  expect(before.kind).toBe('tram');
  expect(before.health).toBe(57);
  expect(before.dir).toBe(1);
  expect(before.lane).toBe(-1.5);
  expect(before.v).toBeGreaterThan(5);
  expect(before.seconds).toBeGreaterThanOrEqual(RIDE_SECONDS);
  // far enough from the berth that nobody could mistake this for the stopped case, and still short of Western Market
  expect(before.s).toBeGreaterThan(WESTERN_STREET + 6);
  expect(before.s).toBeLessThan(WESTERN_MARKET - 5);
  expect(before.gap).toBeLessThan(0.75);
  expect(before.withTram).toBeLessThan(1);
  await expect(page.getByRole('region', { name: '電車' })).toBeVisible();
  await expect(page.getByLabel('按鍵', { exact: true })).toContainText('響鐘');
  await expect(page.getByText('揸蓮姐架外賣綿羊仔').first()).toBeVisible();

  await changeGraphics(page);

  const restored = await look(page, before);
  await test
    .info()
    .attach('restored-paused', { body: JSON.stringify(restored, null, 2), contentType: 'application/json' });
  expect(restored.phase).toBe('paused');
  expectAboard(restored);
  expectInPlace(restored);
  expect(restored.health).toBe(57);
  expect(restored.driverS).toBeGreaterThan(WESTERN_STREET + 4);
  expect(restored.carSpeed).toBe(0);
  // the saved tram is still ahead of Western Street and short of Western Market
  expect(restored.tramAt).toBeNull();
  expect(restored.tramNext).toBe('western-market');

  await page.getByRole('button', { name: '繼續' }).click();
  expect(await play.run(0.3)).toMatchObject({ phase: 'playing', mode: 'vehicle' });

  // a few seconds more on the rails: give another road user time to clear if it holds the tram up for a moment
  await page.evaluate((from) => {
    const { game } = window;
    const car = game.player.vehicle;
    const d = car ? game.traffic.drivers.find((o) => o.car === car) : undefined;
    if (!d) throw new Error('tram is not driven by traffic after resuming');
    for (let i = 0; i < 30 * 10; i++) {
      game.tick(1 / 30);
      if (d.s > from + 2 && d.v > 1) break;
    }
  }, restored.driverS);
  const riding = await look(page, before);
  await test
    .info()
    .attach('riding-after-resume', { body: JSON.stringify(riding, null, 2), contentType: 'application/json' });
  expect(riding.phase).toBe('playing');
  expectAboard(riding);
  // it carried on east along its own lane, facing the way it travels and with the passenger still on it
  expect(riding.driverS).toBeGreaterThan(restored.driverS + 2);
  expect(riding.driverV).toBeGreaterThan(1);
  expect(riding.carSpeed).toBeGreaterThan(1);
  expect(riding.laneGap).toBeLessThan(0.75);
  expect(riding.facing).toBeGreaterThan(0.95);
  expect(riding.withTram).toBeLessThan(0.5);
  expect(riding.carX).not.toBe(restored.carX);
  // the passenger's card and keys come back with them, and still know the next stop
  const card = page.getByRole('region', { name: '電車' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('下一站：西港城');
  const guide = page.getByLabel('按鍵', { exact: true });
  await expect(guide).toContainText('上車、落車、互動');
  await expect(guide).toContainText('響鐘');
  await expect(guide).toContainText('轉台');
  await expect(page.getByText('揸蓮姐架外賣綿羊仔').first()).toBeVisible();
});

test('reloading while aboard at a berth returns you aboard, and you can still step off on its pavement', async ({
  page,
  play,
}) => {
  await begin(play);
  await stage(page, WESTERN_STREET - 16);
  const arrived = await arrive(page, WESTERN_STREET);
  expect(arrived.atBerth).toBe(true);
  expect(arrived.dwell).toBeGreaterThan(0);

  const boarded = await pressE(page);
  expect(boarded).toMatchObject({ kind: 'tram', aboard: true, mode: 'vehicle', phase: 'playing' });

  // a moment aboard with the doors open: the tram still stands square on its berth and the clock in its dwell is running
  const waiting = await page.evaluate(() => {
    const { game } = window;
    const { tram } = window.reloadLab;
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
    const c = tram.car.position;
    return {
      s: tram.s,
      v: tram.v,
      x: c.x,
      y: c.y,
      z: c.z,
      aboard: game.player.vehicle === tram.car,
      dwell: tram.dwell?.left ?? -1,
      at: tram.dwell?.stop.id ?? null,
      phase: game.stats().phase,
    };
  });
  expect(waiting).toMatchObject({ s: WESTERN_STREET, v: 0, aboard: true, at: 'western-street', phase: 'playing' });
  expect(waiting.dwell).toBeGreaterThan(2);
  await expect(page.getByRole('region', { name: '電車' })).toContainText('而家喺西邊街');

  await changeGraphics(page);

  const restored = await look(page, waiting);
  await test
    .info()
    .attach('berth-restored-paused', { body: JSON.stringify(restored, null, 2), contentType: 'application/json' });
  expect(restored.phase).toBe('paused');
  expectAboard(restored);
  expectInPlace(restored);
  expect(Math.abs(restored.driverS - WESTERN_STREET)).toBeLessThan(0.6);
  expect(restored.carSpeed).toBe(0);

  await page.getByRole('button', { name: '繼續' }).click();
  expect(await play.run(0.3)).toMatchObject({ phase: 'playing', mode: 'vehicle' });

  // what the game offers and what E does when the passenger tries to get off at the berth they reloaded at
  const attempt = await page.evaluate(
    ({ berth, next: nextStop, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const car = game.player.vehicle;
      if (!car) throw new Error('not aboard after resuming');
      const tram = game.traffic.drivers.find((o) => o.car === car);
      if (!tram) throw new Error('not driven by traffic after resuming');
      // the last page's input hook went with the reload: put the one key back for this page
      const native = game.input.read.bind(game.input);
      let press = false;
      game.input.read = (riding, dt) => {
        const intent = native(riding, dt);
        if (press) intent.pressed.enter = true;
        press = false;
        return intent;
      };
      const status = game.traffic.tramStatus(car);
      const before = { s: tram.s, v: tram.v, at: status?.at?.id ?? null, next: status?.next?.id ?? null };
      press = true;
      game.tick(1 / 30);
      const kindAfterE = game.player.vehicle?.kind ?? 'foot';
      const firstDwell = tram.dwell?.stop.id ?? null;
      // if E was ignored at the berth, stay with the tram until the next stop and try again there
      if (game.player.vehicle === tram.car) {
        for (let i = 0; i < 30 * 40; i++) {
          game.tick(1 / 30);
          if (game.player.vehicle !== tram.car || tram.dwell) break;
        }
        press = true;
        game.tick(1 / 30);
      }
      for (let i = 0; i < 60; i++) game.tick(1 / 30);
      const me = game.player.position;
      const p = streets.onRoad(road, berth + shape.ahead, -(shape.hw + shape.beyondKerb));
      const ground = p.y + shape.kerb;
      const far = streets.onRoad(road, nextStop + shape.ahead, -(shape.hw + shape.beyondKerb));
      const farGround = far.y + shape.kerb;
      return {
        before,
        kindAfterE,
        firstDwell,
        atAfterE: tram.dwell?.stop.id ?? null,
        kind: game.player.vehicle?.kind ?? 'foot',
        mode: game.player.mode,
        grounded: game.player.grounded,
        phase: game.stats().phase,
        atCentre: Math.hypot(me.x - p.x, me.z - p.z),
        heightAtCentre: me.y - ground,
        atSheungWan: Math.hypot(me.x - far.x, me.z - far.z),
        heightAtSheungWan: me.y - farGround,
        speed: game.player.speed,
      };
    },
    { berth: WESTERN_STREET, next: WESTERN_MARKET, DVR, PLATFORM },
  );
  await test
    .info()
    .attach('berth-after-resume', { body: JSON.stringify(attempt, null, 2), contentType: 'application/json' });
  // the tram must still be standing at the berth it was saved at, with its doors open and E offered
  expect(attempt.before, JSON.stringify(attempt)).toMatchObject({ at: 'western-street', v: 0 });
  // at a berth E puts you on that stop's pavement, as it did before the reload
  expect(attempt.kindAfterE).toBe('foot');
  expect(attempt.firstDwell).toBe('western-street');
  expect(attempt).toMatchObject({ kind: 'foot', mode: 'foot', grounded: true, phase: 'playing' });
  expect(attempt.atCentre).toBeLessThan(0.6);
  expect(attempt.heightAtCentre).toBeGreaterThan(-0.1);
  expect(attempt.heightAtCentre).toBeLessThan(0.6);
});
