/** On a touch screen: wait at the platform, tap to board, ring the bell, ride to the next stop and tap to get off. */
import type { Locator, Page } from '@playwright/test';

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
/** An eastbound tram a short run from the berth at Western Street. */
const FROM = WESTERN_STREET - 12;
/** The north pavement beside the eastbound rails: ahead of the berth, beyond the kerb. */
const PLATFORM = { ahead: 2.2, north: 9.92, kerb: 0.16, lift: 0.22 } as const;

declare global {
  interface Window {
    tramTouchAudio?: { rings: () => number; loud: () => number };
  }
}

interface Box {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Puts an eastbound tram just short of a stop, on the eastbound rail, with the player on foot on its north pavement. */
async function stage(page: Page, fromS: number, stopS: number) {
  await page.evaluate(
    ({ from, berth, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const { player, traffic } = game;
      const tram = traffic.drivers.findLast((d) => d.tram && d.dir === 1);
      if (!tram) throw new Error('no eastbound tram');
      tram.s = from;
      tram.dir = 1;
      tram.lane = -1.5;
      tram.v = 5;
      tram.want = 7.5;
      tram.dwell = null;
      tram.pass = null;
      tram.waited = 0;
      tram.bell = 30;
      const at = streets.onRoad(road, from, tram.lane);
      tram.x = at.x;
      tram.z = at.z;
      tram.heading = Math.atan2(at.tx * tram.dir, at.tz * tram.dir);
      tram.car.steer = 0;
      tram.car.place(at.x, at.y, at.z, tram.heading);
      const p = streets.onRoad(road, berth + shape.ahead, -shape.north);
      player.teleport(p.x, p.y + shape.kerb + shape.lift, p.z, Math.PI / 2);
      game.rig.snap(player.position, Math.PI / 2);
    },
    { from: fromS, berth: stopS, DVR, PLATFORM },
  );
}

/** Draws and attaches a frame, and leaves a copy in reports/ for somebody inspecting the run afterwards. */
async function shot(page: Page, play: Play, name: string, file: string) {
  await play.draw(name);
  // the attached frame keeps the phone's pixel density; the copy in reports/ is at the CSS 844 x 390 size
  await page.screenshot({ path: `reports/${file}`, type: 'jpeg', quality: 80, scale: 'css', timeout: 90_000 });
}

/** Every part is on the 844 x 390 screen and no two parts cover one another. */
async function boxes(page: Page, state: string, parts: readonly (readonly [string, Locator])[]) {
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const found = await Promise.all(
    parts.map(async ([name, locator]): Promise<Box> => {
      await expect(locator, `${state}: ${name} is visible`).toBeVisible();
      const rect = await locator.boundingBox();
      if (!rect) throw new Error(`${state}: ${name} has no bounding box`);
      return { name, ...rect };
    }),
  );
  for (const b of found) {
    expect(b.x, `${state}: ${b.name} past the left edge`).toBeGreaterThanOrEqual(0);
    expect(b.y, `${state}: ${b.name} past the top edge`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `${state}: ${b.name} past the right edge`).toBeLessThanOrEqual(view.width);
    expect(b.y + b.height, `${state}: ${b.name} past the bottom edge`).toBeLessThanOrEqual(view.height);
  }
  for (let i = 0; i < found.length; i++)
    for (let j = i + 1; j < found.length; j++) {
      const a = found[i];
      const b = found[j];
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(across > 0.5 && down > 0.5, `${state}: ${a.name} covers ${b.name} by ${across} x ${down}`).toBe(false);
    }
  return found;
}

test('on a phone a passenger taps to board, rings the bell, rides and taps to get off', async ({ page, play }) => {
  await play.open();
  expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: 844, height: 390 });
  await play.start();
  await play.skipScenes();
  await stage(page, FROM, WESTERN_STREET);

  // wait on the north platform on foot until the eastbound tram settles square on its berth
  const waited = await page.evaluate(
    ({ berth, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const tram = game.traffic.drivers.findLast((d) => d.tram && d.dir === 1);
      if (!tram) throw new Error('no eastbound tram');
      const dt = 1 / 30;
      const stopped = () => tram.dwell?.stop.s === berth && Math.abs(tram.v) < 0.001;
      let ticks = 0;
      for (; ticks < 30 * 20; ticks++) {
        game.tick(dt);
        if (stopped()) break;
      }
      const me = game.player.position;
      const p = streets.onRoad(road, berth + shape.ahead, -shape.north);
      return {
        stopped: stopped(),
        ticks,
        onFoot: game.player.vehicle === null,
        mode: game.player.mode,
        grounded: game.player.grounded,
        onPlatform: Math.hypot(me.x - p.x, me.z - p.z) < 1 && Math.abs(me.y - (p.y + shape.kerb)) < 1,
        dir: tram.dir,
        lane: tram.lane,
        s: tram.s,
        dwellLeft: tram.dwell?.left ?? 0,
      };
    },
    { berth: WESTERN_STREET, DVR, PLATFORM },
  );
  expect(waited.stopped).toBe(true);
  expect(waited.ticks).toBeLessThan(30 * 15);
  expect(waited).toMatchObject({
    onFoot: true,
    mode: 'foot',
    grounded: true,
    onPlatform: true,
    dir: 1,
    lane: -1.5,
    s: WESTERN_STREET,
  });
  expect(waited.dwellLeft).toBeGreaterThan(4.5);

  // the on-screen action plate offers the tram, with the next stop in its label
  const pause = page.getByRole('button', { name: '暫停' });
  const board = page.locator('#ui button.arrow').filter({ hasText: /搭電車/ });
  await expect(board).toBeVisible();
  await expect(board).toHaveText('搭電車去西港城（$5）');
  await shot(page, play, 'tram touch: waiting on the north platform', 'tram-touch-wait.jpg');
  await boxes(page, 'waiting on foot', [
    ['ActionPlate', board],
    ['pause', pause],
  ]);

  // tap the real button; the game is stepped by hand, so the tap is read on the next tick
  await board.tap();
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing', mode: 'vehicle' });
  const aboard = await page.evaluate(() => {
    const { game } = window;
    const tram = game.traffic.drivers.findLast((d) => d.tram && d.dir === 1);
    if (!tram) throw new Error('tram vanished');
    const v = game.player.vehicle;
    return {
      kind: v?.kind ?? 'foot',
      inTram: v === tram.car,
      mode: game.player.mode,
      onRails: !tram.car.simulated && game.traffic.drivers.includes(tram),
      s: tram.s,
      dwellAt: tram.dwell?.stop.s ?? null,
    };
  });
  expect(aboard).toMatchObject({
    kind: 'tram',
    inTram: true,
    mode: 'vehicle',
    onRails: true,
    s: WESTERN_STREET,
    dwellAt: WESTERN_STREET,
  });

  // a passenger gets the tram card and the passenger controls, not a driver's dials
  const card = page.getByRole('region', { name: '電車' });
  const bell = page.getByRole('button', { name: '響鐘' });
  const radio = page.getByRole('button', { name: '轉台' });
  const exit = page.getByRole('button', { name: '落車', exact: true });
  const recover = page.getByRole('button', { name: '將架車放返上路' });
  const condition = page.locator('#ui progress[aria-label="車身耐久度"]');
  const speed = page.locator('#ui').getByText('km/h', { exact: false });
  await expect(card).toBeVisible();
  await expect(card).toContainText('而家喺西邊街');
  await expect(card).toContainText('下一站：西港城');
  await expect(bell).toBeVisible();
  // the bell key says what it does on screen, not only to a screen reader
  await expect(bell.getByText('響鐘', { exact: true })).toBeVisible();
  await expect(radio).toBeVisible();
  await expect(radio).toContainText('轉台');
  // A passenger always has the exit key on a phone, whether the doors are open or not.
  await expect(exit).toBeVisible();
  await expect(exit).toHaveText('落車');
  await expect(recover).toHaveCount(0);
  await expect(condition).toHaveCount(0);
  await expect(speed).toHaveCount(0);
  const keyBoxes = await Promise.all([bell, radio, exit].map((key) => key.boundingBox()));
  for (const rect of keyBoxes) {
    expect(rect?.width, 'touch key width').toBeGreaterThanOrEqual(44);
    expect(rect?.height, 'touch key height').toBeGreaterThanOrEqual(44);
  }

  const getOffHere = page.locator('#ui button.arrow').filter({ hasText: /落車/ });
  await expect(getOffHere).toBeVisible();
  await expect(getOffHere).toHaveText('喺西邊街落車');
  await boxes(page, 'aboard at Western Street', [
    ['TramCard', card],
    ['ActionPlate', getOffHere],
    ['exit', exit],
    ['bell', bell],
    ['radio', radio],
    ['pause', pause],
  ]);
  await shot(page, play, 'tram touch: aboard at Western Street', 'tram-touch-aboard.jpg');

  // tap the bell key: it must ring the tram bell through the audio system, without a fault
  await page.evaluate(() => {
    const { audio } = window.game;
    const ring = audio.dingDing.bind(audio);
    let rings = 0;
    let loud = 0;
    audio.dingDing = (near) => {
      rings += 1;
      if (near === 1) loud += 1;
      ring(near);
    };
    window.tramTouchAudio = { rings: () => rings, loud: () => loud };
  });
  await bell.tap();
  await play.run(0.1);
  const heard = await page.evaluate(() => {
    const { audio, player } = window.game;
    return {
      rings: window.tramTouchAudio?.rings() ?? 0,
      loud: window.tramTouchAudio?.loud() ?? 0,
      state: audio.state,
      ready: Reflect.get(audio, 'ready') === true,
      aboard: player.vehicle?.kind === 'tram',
    };
  });
  expect(heard.loud).toBeGreaterThanOrEqual(1);
  expect(heard.rings).toBeGreaterThanOrEqual(heard.loud);
  expect(heard.state).toBe('running');
  expect(heard.ready).toBe(true);
  expect(heard.aboard).toBe(true);

  // wait out the doors-open pause: the tram leaves, and the passenger is still aboard
  const departed = await page.evaluate((berth) => {
    const { game } = window;
    const tram = game.traffic.drivers.findLast((d) => d.tram && d.dir === 1);
    if (!tram) throw new Error('tram vanished');
    const dt = 1 / 30;
    let ticks = 0;
    let aboardAll = true;
    for (; ticks < 30 * 15; ticks++) {
      game.tick(dt);
      if (game.player.vehicle !== tram.car) aboardAll = false;
      if (tram.s > berth + 1 && tram.v > 1.5) break;
    }
    return {
      ticks,
      aboardAll,
      kind: game.player.vehicle?.kind ?? 'foot',
      inTram: game.player.vehicle === tram.car,
      s: tram.s,
      v: tram.v,
      driver: game.traffic.drivers.includes(tram),
      onRails: !tram.car.simulated,
      dwellOpen: tram.dwell !== null,
    };
  }, WESTERN_STREET);
  expect(departed.ticks).toBeLessThan(30 * 12);
  expect(departed).toMatchObject({
    aboardAll: true,
    kind: 'tram',
    inTram: true,
    driver: true,
    onRails: true,
    dwellOpen: false,
  });
  expect(departed.s).toBeGreaterThan(WESTERN_STREET + 1);
  expect(departed.v).toBeGreaterThan(1.5);
  await expect(card).toBeVisible();
  await expect(card).toContainText('下一站：西港城');
  await expect(card).not.toContainText('而家喺西邊街');
  // The way off stays under the right thumb while the tram is moving, even though tapping it now would jump off in
  // the middle of the road.
  await expect(exit).toBeVisible();
  await shot(page, play, 'tram touch: riding to Western Market', 'tram-touch-riding.jpg');

  // ride to the next berth at Western Market, still aboard throughout
  const reached = await page.evaluate((next) => {
    const { game } = window;
    const tram = game.traffic.drivers.findLast((d) => d.tram && d.dir === 1);
    if (!tram) throw new Error('tram vanished');
    const dt = 1 / 30;
    const atBerth = () => tram.dwell?.stop.s === next && Math.abs(tram.v) < 0.001;
    let ticks = 0;
    let aboardAll = true;
    for (; ticks < 30 * 60; ticks++) {
      game.tick(dt);
      if (game.player.vehicle !== tram.car) aboardAll = false;
      if (atBerth()) break;
    }
    return {
      ticks,
      reached: atBerth(),
      aboardAll,
      kind: game.player.vehicle?.kind ?? 'foot',
      inTram: game.player.vehicle === tram.car,
      s: tram.s,
      v: tram.v,
      driver: game.traffic.drivers.includes(tram),
      onRails: !tram.car.simulated,
      dwellLeft: tram.dwell?.left ?? 0,
    };
  }, WESTERN_MARKET);
  expect(reached.reached).toBe(true);
  expect(reached.ticks).toBeLessThan(30 * 50);
  expect(reached).toMatchObject({
    aboardAll: true,
    kind: 'tram',
    inTram: true,
    driver: true,
    onRails: true,
    s: WESTERN_MARKET,
  });
  expect(reached.dwellLeft).toBeGreaterThan(4.5);

  // the doors open at Western Market, the eastern terminus: the card says where we are and that this is the end of
  // the line, and the plate offers the way off
  await expect(card).toContainText('而家喺西港城');
  await expect(card).toContainText('到總站喇，落車');
  const getOff = page.locator('#ui button.arrow').filter({ hasText: /落車/ });
  await expect(getOff).toBeVisible();
  await expect(getOff).toHaveText('喺西港城落車');
  await boxes(page, 'aboard at Western Market', [
    ['TramCard', card],
    ['ActionPlate', getOff],
    ['exit', exit],
    ['bell', bell],
    ['radio', radio],
    ['pause', pause],
  ]);
  await getOff.tap();
  expect(await play.run(1)).toMatchObject({ phase: 'playing', mode: 'foot' });

  const out = await page.evaluate(
    ({ next, DVR: road, PLATFORM: shape }) => {
      const { game, streets } = window;
      const tram = game.traffic.drivers.findLast((d) => d.tram && d.dir === 1);
      if (!tram) throw new Error('tram vanished');
      const me = game.player.position;
      const p = streets.onRoad(road, next + shape.ahead, -shape.north);
      const c = streets.onRoad(road, next + shape.ahead, 0);
      return {
        kind: game.player.vehicle?.kind ?? 'foot',
        onFoot: game.player.vehicle === null,
        mode: game.player.mode,
        grounded: game.player.grounded,
        gap: Math.hypot(me.x - p.x, me.z - p.z),
        height: me.y - (p.y + shape.kerb),
        // negative offset is the north pavement, outside the carriageway
        offset: (me.x - c.x) * -c.tz + (me.z - c.z) * c.tx,
        parked: tram.dwell?.stop.s === next,
        s: tram.s,
      };
    },
    { next: WESTERN_MARKET, DVR, PLATFORM },
  );
  expect(out.kind).toBe('foot');
  expect(out.onFoot).toBe(true);
  expect(out.mode).toBe('foot');
  expect(out.grounded).toBe(true);
  expect(out.gap).toBeLessThan(0.6);
  expect(out.height).toBeGreaterThan(-0.1);
  expect(out.height).toBeLessThan(0.6);
  expect(out.offset).toBeLessThan(-9.5);
  expect(out.parked).toBe(true);
  expect(out.s).toBe(WESTERN_MARKET);

  // on the pavement the passenger display and keys are gone
  await expect(card).toBeHidden();
  await expect(bell).toHaveCount(0);
  await expect(radio).toHaveCount(0);
  await expect(exit).toHaveCount(0);
  await expect(condition).toHaveCount(0);
  await expect(speed).toHaveCount(0);
  // At the end of the eastbound line there is nowhere further to go, so the plate offers the tram itself.
  const again = page.locator('#ui button.arrow').filter({ hasText: /上電車/ });
  await expect(again).toBeVisible();
  await expect(again).toContainText('上電車');
  await boxes(page, 'alighted on foot', [
    ['ActionPlate', again],
    ['pause', pause],
  ]);
  await shot(page, play, 'tram touch: alighted at Western Market', 'tram-touch-alight.jpg');
});
