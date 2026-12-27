/**
 * Takes a picture of the running game, so a change to the world can be looked at without a graphics card.
 *
 *   bun run shot --chapter 2 --seconds 4 --size 1280x720 --out reports/shot.jpg
 *   bun run shot --at 98,56,-40,0 --minutes 1100 --storm 0.6
 */
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';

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
  },
});
const [width, height] = values.size.split('x').map(Number);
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
  ({ chapter, seconds, at, minutes, storm, title, scene }) => {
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
    run(seconds);
    game.gfx.render();
    return game.stats();
  },
  {
    chapter: Number(values.chapter),
    seconds: Number(values.seconds),
    at: values.at?.split(',').map(Number) ?? null,
    minutes: values.minutes === undefined ? null : Number(values.minutes),
    storm: values.storm === undefined ? null : Number(values.storm),
    title: values.title,
    scene: values.scene,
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
