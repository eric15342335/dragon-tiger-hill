/**
 * Takes a picture of the running game, so a change to the world can be looked at without a graphics card.
 *
 *   bun run shot --chapter 2 --seconds 4 --size 1280x720 --out reports/shot.jpg
 *   bun run shot --at 98,56,-40,0 --minutes 1100 --storm 0.6
 *   bun run shot --tram --chapter 5 --out reports/tram-desktop.jpg
 *
 * `--tram` stages an eastbound tram just west of Western Street and Kit on its north platform, then boards it with E and
 * takes the picture after the tram pulls away.
 */
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';

import { TRAM_PLATFORM_AHEAD, TRAM_STOPS } from '../src/world/streets/tram-stops';
import { launch, leaveMouse } from './lib/game';
import { serveBuild } from './lib/site';

const { values } = parseArgs({
  options: {
    chapter: { type: 'string', default: '0' },
    seconds: { type: 'string', default: '1' },
    size: { type: 'string', default: '1280x720' },
    out: { type: 'string', default: 'reports/shot.jpg' },
    at: { type: 'string' },
    minutes: { type: 'string' },
    storm: { type: 'string' },
    title: { type: 'boolean', default: false },
    scene: { type: 'boolean', default: false },
    tram: { type: 'boolean', default: false },
  },
});
const [width, height] = values.size.split('x').map(Number);
const westernStreet = TRAM_STOPS.find((stop) => stop.id === 'western-street');
if (!westernStreet) throw new Error('Missing Western Street tram stop');
const site = serveBuild();
const browser = await launch();
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (e) => {
  process.stderr.write(`${e.message}\n`);
});
await page.addInitScript(leaveMouse);
await page.goto(`${site.url.href}?webgl&e2e`);
await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
if (!values.title) {
  await page.getByRole('button').first().click();
  await page.waitForFunction(() => window.game.stats().phase !== 'title');
}
const stats = await page.evaluate(
  ({ chapter, seconds, at, minutes, storm, title, scene, tram, stop, platformAhead }) => {
    const { game, flow } = window;
    const run = (s: number) => {
      for (let t = 0; t < s; t += 1 / 30) game.tick(1 / 30);
    };
    const talk = () => {
      for (let i = 0; i < 8; i++) {
        if (!scene && game.stats().phase === 'scene') flow.send({ type: 'SKIP' });
        run(0.05);
      }
    };
    if (!title) {
      talk();
      if (chapter > 0) game.director.start(chapter);
      talk();
    }
    if (at) {
      const [x, y, z, heading = 0] = at;
      game.player.teleport(x, y, z, heading);
      game.rig.snap(game.player.position, heading);
    }
    if (minutes !== null) game.world.sky.minutes = minutes;
    if (storm !== null) game.director.forecast = storm;
    if (tram) {
      // Centrally stage the ride so the berth, boarding and HUD are visible in every chapter.
      const STOP = stop;
      const ride = game.traffic.drivers.find((d) => d.tram && d.dir === 1);
      if (!ride) throw new Error('no eastbound tram to stage');
      ride.dir = 1;
      ride.lane = -1.5;
      ride.s = STOP - 19;
      ride.v = 5;
      ride.want = 7.5;
      ride.pass = null;
      ride.waited = 0;
      ride.dwell = null;
      ride.bell = 9;
      const start = window.streets.onRoad('DVR', ride.s, ride.lane);
      ride.x = start.x;
      ride.z = start.z;
      ride.heading = Math.atan2(start.tx * ride.dir, start.tz * ride.dir);
      ride.car.place(start.x, start.y, start.z, ride.heading);

      const platform = window.streets.onRoad('DVR', STOP + platformAhead, -(9 + 0.92));
      game.player.teleport(platform.x, platform.y + 0.16, platform.z, 0);
      game.rig.snap(game.player.position, 0);

      let waited = 0;
      while (!ride.dwell && waited < 12) {
        game.tick(1 / 30);
        waited += 1 / 30;
      }
      if (!ride.dwell) throw new Error('the tram did not berth within 12s');

      // Press E for exactly one tick, as the keyboard adapter would.
      const pressed = game.input.read.bind(game.input);
      let tap = true;
      game.input.read = (riding) => {
        const intent = pressed(riding);
        if (tap) {
          intent.pressed.enter = true;
          tap = false;
        }
        return intent;
      };
      game.tick(1 / 30);
      game.input.read = pressed;
      if (game.player.vehicle !== ride.car) throw new Error('E did not board the tram');

      // Let the passenger pause run out, pull clear of the berth, then leave `seconds` more for the HUD to settle.
      let leaving = 0;
      while (ride.dwell && leaving < 6) {
        game.tick(1 / 30);
        leaving += 1 / 30;
      }
      if (ride.dwell) throw new Error('the tram did not leave after boarding');
      run(1);
    }
    run(seconds);
    game.gfx.render();
    const state = game.stats();
    if (!tram) return state;
    const ride = game.traffic.drivers.find((d) => d.tram && d.car === game.player.vehicle);
    return {
      ...state,
      tram: ride
        ? {
            atStop: ride.dwell?.stop.id ?? null,
            s: ride.s,
            speed: ride.v,
            boarded: game.player.vehicle?.kind ?? null,
            x: ride.car.position.x,
            z: ride.car.position.z,
          }
        : { atStop: null, boarded: game.player.vehicle?.kind ?? null },
    };
  },
  {
    chapter: Number(values.chapter),
    seconds: Number(values.seconds),
    at: values.at?.split(',').map(Number) ?? null,
    minutes: values.minutes === undefined ? null : Number(values.minutes),
    storm: values.storm === undefined ? null : Number(values.storm),
    title: values.title,
    scene: values.scene,
    tram: values.tram,
    stop: westernStreet.s,
    platformAhead: TRAM_PLATFORM_AHEAD,
  },
);
// the interface mounts between frames, so give it one more to draw into
await page.evaluate(() => {
  window.game.tick(1 / 60);
  window.game.gfx.render();
});
await mkdir(dirname(values.out), { recursive: true });
await page.screenshot({ path: values.out, type: 'jpeg', quality: 84, timeout: 120_000 });
await browser.close();
await site.stop(true);
process.stdout.write(`${values.out}\n${JSON.stringify(stats)}\n`);
