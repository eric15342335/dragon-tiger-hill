/**
 * Paints the pictures behind the title by posing the game itself, so they show nothing it cannot draw.
 *
 *   bun run build && bun run title-art                      writes src/ui/title/*.webp
 *   bun run title-art --draft reports/art [--only roof]     quick JPEGs to compose with
 */
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import { openGame } from './lib/game';

type Point = readonly [number, number, number];
interface Shot {
  name: string;
  minutes: number;
  storm: number;
  eye: Point;
  look: Point;
  fov: number;
  /** He is what the view is drawn around, even where the picture is better without him. */
  hero: { at: Point; heading: number; glide?: boolean; hidden?: boolean };
  /** Up to two extra lamps, to pick the hero out of the dark. */
  lamps?: readonly { at: Point; color: string; power: number }[];
  /** Traffic nearer to the hero than this is taken away. */
  clear?: number;
  cars?: readonly { kind: 'taxi' | 'coupe' | 'patrol' | 'minibus' | 'tram'; at: Point; heading: number }[];
}
const SHOTS: readonly Shot[] = JSON.parse(await Bun.file('scripts/title-art.json').text());

const { values } = parseArgs({ options: { draft: { type: 'string' }, only: { type: 'string' } } });
const out = values.draft ?? 'src/ui/title';
await mkdir(out, { recursive: true });
/** Paints one picture and says how many bytes it weighs. */
async function paint(shot: Shot) {
  // a fresh game for each, so one picture's cars are not left in the next
  const game = await openGame({ tier: 'ultra', size: '1920x1080', dpr: values.draft ? 1 : 2 });
  await game.page.evaluate((s) => {
    const { game: g, flow } = window;
    // nothing is left out or dithered away for being far off
    Object.defineProperty(g.gfx, 'reach', { get: () => 6 });
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 30) {
        if (g.stats().phase === 'scene') flow.send({ type: 'SKIP' });
        g.tick(1 / 30);
      }
    };
    g.director.start(99);
    g.director.forecast = s.storm;
    g.world.sky.storm = s.storm;
    g.world.sky.minutes = s.minutes;
    g.player.teleport(...s.hero.at, s.hero.heading);
    // long enough for the view distance to have crept all the way out, and the streets to have filled
    run(45);
    g.world.sky.minutes = s.minutes;
    g.player.teleport(...s.hero.at, s.hero.heading);
    g.tick(1 / 30);
    for (const v of g.vehicleRegistry.all)
      if (v.position.distanceTo(g.player.position) < (s.clear ?? 0)) v.place(0, -200, 0, 0);
    for (const car of s.cars ?? []) {
      const made = g.vehicleRegistry.spawn(car.kind, ...car.at, car.heading, false);
      made.sync();
    }
    const { player, camera } = g;
    if (s.hero.glide) {
      player.mode = 'glide';
      player['canopy'].visible = true;
    }
    for (let i = 0; i < 30; i++) player.animate(1 / 30, false);
    camera.position.set(...s.eye);
    camera.lookAt(...s.look);
    camera.fov = s.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    g['appear']();
    g.vehicleRegistry.sync(0, camera.position, 6);
    g.world.focus(camera.position);
    g.world.sky.dome.position.copy(camera.position);
    g.world.sky.update(player.position, true);
    player.person.root.visible = !s.hero.hidden;
    // the title draws its own moving rain over the picture; drops and leaves stopped in mid-air look like scratches
    const [drops, , leaves] = g.world.weather.group.children;
    drops.visible = leaves.visible = false;
    for (const [i, lamp] of (s.lamps ?? []).entries()) {
      const light = [g.effects['fill'], g.effects['burst']][i];
      light.position.set(...lamp.at);
      light.color.set(lamp.color);
      light.intensity = lamp.power;
      light.distance = 30;
    }
  }, shot);
  const png = await game.page.evaluate(async () => {
    window.game.gfx.render();
    await new Promise((done) => {
      requestAnimationFrame(done);
    });
    window.game.gfx.render();
    return window.game.gfx.renderer.domElement.toDataURL('image/png');
  });
  // a poster's grade: deeper blacks and richer colour than a game could be played in
  const picture = sharp(Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'))
    .resize(2560, 1440)
    .modulate({ saturation: 1.35, brightness: 1.08 })
    .linear(1.14, -10);
  const file = `${out}/${shot.name}.${values.draft ? 'jpg' : 'webp'}`;
  const info = await (values.draft ? picture.jpeg({ quality: 85 }) : picture.webp({ quality: 78, effort: 6 })).toFile(
    file,
  );
  process.stdout.write(`${file} ${Math.round(info.size / 1024)} kB\n`);
  for (const c of new Set(game.complaints)) if (!/AudioContext|Canvas2D/.test(c)) process.stderr.write(`${c}\n`);
  await game.close();
  return info.size;
}
// one at a time: each game takes the whole graphics chip
const total = await SHOTS.filter((s) => !values.only || values.only.split(',').includes(s.name)).reduce(
  (before, shot) => before.then(async (sum) => sum + (await paint(shot))),
  Promise.resolve(0),
);
if (!values.draft && total > 1.5e6) throw new Error(`The title pictures weigh ${total} bytes, over 1.5 MB`);
