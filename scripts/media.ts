/**
 * Retakes the pictures in the README from the current build. Put `GPU=fast` in front on a graphics card.
 *
 *   bun run media                     every picture, into docs/media/
 *   bun run media night hku-station   only these
 *   bun run media --draft             small and quick, into reports/media/ with a contact sheet
 */
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import type { Kind } from '../src/actors/vehicles/vehicle-model-factory';
import { groundY } from '../src/world/layout';
import { openGame } from './lib/game';
import { contactSheet } from './lib/sheet';

/** x, metres above the ground there, z. */
type Point = readonly [number, number, number];
interface Shot {
  name: string;
  eye: Point;
  at: Point;
  minutes: number;
  storm?: number;
  fov?: number;
  /** A vehicle put there as part of the picture: kind, x, z and heading. */
  ride?: readonly [Kind, number, number, number];
}

const NOON = 13 * 60;
const SHOTS: readonly Shot[] = [
  // scenery
  { name: 'campus', eye: [34, 22, -96], at: [1, 6, -58], minutes: 1085 },
  { name: 'night', eye: [58, 2.4, -195], at: [30, 3, -191], minutes: 1260, ride: ['minibus', 40, -191, -1.6] },
  { name: 'harbour', eye: [62, 4, -334], at: [-60, 6, -346], minutes: 1090 },
  { name: 'main-building-dusk', eye: [-32, 26, -100], at: [6, 4, -55], minutes: 1112 },
  { name: 'neon-rain', eye: [-300, 2.2, -188], at: [-360, 5, -190], minutes: 1270, storm: 0.6 },
  { name: 'hillside', eye: [-222.912, 108, -29.26], at: [-200.968, 102, -5.085], minutes: 1080 },
  // campus and stations
  { name: 'hung-hing-ying', eye: [20, 3, -57], at: [2, 3, -71], fov: 70, minutes: NOON },
  { name: 'loke-yew-hall', eye: [1.5, 7.6, -28], at: [1.5, 10, -44], minutes: NOON },
  { name: 'fung-ping-shan', eye: [66, 16, -48], at: [77, 7, -20], minutes: NOON },
  { name: 'hku-station', eye: [-88, 3, -50], at: [-52, 6, -72], minutes: NOON },
  { name: 'sai-ying-pun-station', eye: [405, 3, -215], at: [405, 3, -238], minutes: NOON },
  // streets
  { name: 'centre-street', eye: [270, 3, -220], at: [270, 6, -140], minutes: NOON },
  { name: 'water-street', eye: [78, 3, -225], at: [80, 8, -170], minutes: NOON },
  { name: 'third-street', eye: [225, 2.5, -142], at: [150, 6, -143], minutes: NOON },
  { name: 'connaught-road-west', eye: [-120, 3, -312], at: [-60, 3, -312], minutes: NOON },
  { name: 'tram-depot', eye: [-297, 3, -245], at: [-340, 3, -251], minutes: NOON, ride: ['tram', -316, -249, -1.57] },
  // shopfronts
  { name: 'des-voeux-road-west', eye: [30, 2.5, -250], at: [90, 6, -254], minutes: NOON },
  { name: 'queens-road-west', eye: [66, 2.2, -197], at: [20, 5, -191], minutes: 1260, storm: 0.4 },
  { name: 'western-district', eye: [320, 2.2, -221], at: [260, 5, -219], minutes: 1270, storm: 0.6 },
];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { draft: { type: 'boolean', default: false } },
});
const out = values.draft ? 'reports/media' : 'docs/media';
const wanted = (name: string) => positionals.length === 0 || positionals.includes(name);
// twice the pixels, scaled down, is what smooths the edges
const film = { tier: 'ultra', size: '1280x720', dpr: values.draft ? 1 : 3 };
const taken: { image: Buffer; caption: string }[] = [];
const keep = async (name: string, image: Buffer) => {
  const picture = await sharp(image)
    .resize(values.draft ? 640 : 2560)
    .webp({ quality: 82, smartSubsample: true })
    .toBuffer();
  await Bun.write(`${out}/${name}.webp`, picture);
  taken.push({ image: picture, caption: name });
  process.stdout.write(`${out}/${name}.webp ${Math.round(picture.length / 1000)} kB\n`);
};
await mkdir(out, { recursive: true });

if (wanted('title')) {
  const title = await openGame({ ...film, title: true });
  await title.page.evaluate(() => {
    for (let i = 0; i < 60; i++) window.game.tick(1 / 30);
    window.game.gfx.render();
  });
  await keep('title', await title.page.screenshot({ timeout: 120_000 }));
  await title.close();
}

const shots = SHOTS.filter((s) => wanted(s.name));
const game = shots.length > 0 ? await openGame(film) : null;
const lift = ([x, up, z]: Point) => [x, groundY(x, z) + up, z] as const;
// one browser, so one picture after another
await shots.reduce(async (before, shot) => {
  await before;
  if (!game) return;
  const [kind, x, z, heading] = shot.ride ?? [];
  await game.page.evaluate(
    ({ eye, at, minutes, storm, fov, ride }) => {
      const { game: g, flow } = window;
      // the camera is ours from here on, and nobody new may wander in front of it
      g.rig.update = () => {};
      g.effects.markers(false);
      g.effects.markers = () => {};
      g.traffic.update = () => {};
      g.crowd.update = () => {};
      // the hidden collectibles stand in columns of light
      for (const t of Reflect.get(g, 'tigers')) t.mesh.visible = false;
      for (const w of g.crowd.walks.splice(0)) w.person.root.removeFromParent();
      const near = (p: { x: number; z: number }) => Math.hypot(p.x - eye[0], p.z - eye[2]) < 45;
      for (const v of g.vehicleRegistry.all.filter((c) => near(c.position))) g.vehicleRegistry.remove(v);
      if (ride) g.vehicleRegistry.spawn(ride.kind, ride.x, ride.y, ride.z, ride.heading, false);
      g.camera.position.set(eye[0], eye[1], eye[2]);
      g.camera.lookAt(at[0], at[1], at[2]);
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
      g.camera.updateMatrixWorld();
      // the player stands just behind the camera: the sharp shadows are drawn around them
      const away = Math.hypot(at[0] - eye[0], at[2] - eye[2]) || 1;
      g.player.person.root.visible = false;
      for (let i = 0; i < 150; i++) {
        if (g.stats().phase === 'scene') flow.send({ type: 'SKIP' });
        g.player.teleport(eye[0] - ((at[0] - eye[0]) / away) * 3, eye[1], eye[2] - ((at[2] - eye[2]) / away) * 3, 0);
        g.world.sky.minutes = minutes;
        g.world.sky.storm = storm;
        g.tick(1 / 30);
      }
    },
    {
      eye: lift(shot.eye),
      at: lift(shot.at),
      minutes: shot.minutes,
      storm: shot.storm ?? 0,
      fov: shot.fov ?? 60,
      ride: kind && x !== undefined && z !== undefined ? { kind, x, y: groundY(x, z), z, heading: heading ?? 0 } : null,
    },
  );
  await keep(shot.name, await game.picture());
}, Promise.resolve());
for (const c of new Set(game?.complaints)) process.stderr.write(`${c}\n`);
await game?.close();
if (values.draft) await contactSheet(`${out}/sheet.jpg`, taken, [640, 360], 3);
