/**
 * Photographs the player in every animation that matters, holding every weapon, on one contact sheet. It also measures each
 * armed pose, and fails when a hand is not on the gun, the gun is in the face, or the barrel points the wrong way. The
 * umbrella takes one hand and points anywhere.
 *
 *   bun run poses
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

import type { Person } from '../src/actors/people/person';
import { openGame, SPOTS } from './lib/game';
import { contactSheet } from './lib/sheet';

const GUNS = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper'] as const;
const ARMED = [
  ...GUNS.map((gun) => ({ clip: 'idle', seconds: 1, gun, pitch: 0 }) as const),
  ...GUNS.map((gun) => ({ clip: 'crouch', seconds: 1, gun, pitch: 0 }) as const),
  { clip: 'left', seconds: 0.4, gun: 'smg', pitch: 0.4 },
  { clip: 'back', seconds: 0.4, gun: 'rifle', pitch: -0.4 },
  { clip: 'jog', seconds: 0.3, gun: 'shotgun', pitch: 0 },
  { clip: 'right', seconds: 0.4, gun: 'pistol', pitch: 0.4 },
] as const;
const POSES = [
  ...ARMED,
  { clip: 'idle', seconds: 1, gun: 'umbrella', pitch: 0 },
  { clip: 'jog', seconds: 0.3, gun: 'umbrella', pitch: 0 },
  ...[0.05, 0.1, 0.16, 0.22, 0.3, 0.42].map(
    (swung) => ({ clip: 'idle', seconds: 1, gun: 'umbrella', pitch: 0, swung }) as const,
  ),
  { clip: 'fallA', seconds: 4.4, gun: null, pitch: 0 },
  { clip: 'rise', seconds: 0.8, gun: null, pitch: 0 },
  { clip: 'kick', seconds: 0.5, gun: null, pitch: 0 },
  { clip: 'hang', seconds: 1, gun: null, pitch: 0 },
] as const;
/** How far a palm may be from the gun, and how close the gun may come to the head, in metres. */
const TOUCH = 0.012;
const CLEAR = 0.015;

const game = await openGame({ size: '480x360' });
await game.stand(SPOTS['campus'], 720);
const faults: string[] = [];
/** Measures one armed pose and notes what is wrong with it. */
function judge(caption: string, expected: string | null, { hands, head, gun, aim }: ReturnType<Person['survey']>) {
  const umbrella = expected === 'umbrella';
  if (!gun) {
    if (expected) faults.push(`${caption}: no prop was drawn`);
    return;
  }
  if (!head.length || !hands.R.length || (!hands.L.length && !umbrella))
    faults.push(`${caption}: the drawn body has no head or hand samples`);
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(gun.position), 3));
  const bvh = new MeshBVH(shape.setIndex(gun.index));
  const nearest = (points: number[]) => {
    let best = Infinity;
    for (let i = 0; i < points.length; i += 3)
      best = Math.min(best, bvh.closestPointToPoint(new Vector3().fromArray(points, i))?.distance ?? Infinity);
    return best;
  };
  const [left, right, face] = [nearest(hands.L), nearest(hands.R), nearest(head)];
  const off = new Vector3(...aim.barrel).angleTo(new Vector3(...aim.wanted));
  process.stdout.write(
    `${caption.padEnd(16)} left ${(left * 100).toFixed(1)} cm, right ${(right * 100).toFixed(1)} cm, head ${(face * 100).toFixed(1)} cm, barrel ${((off * 180) / Math.PI).toFixed(1)}° off\n`,
  );
  if (left > TOUCH && !umbrella) faults.push(`${caption}: the left hand is ${(left * 100).toFixed(1)} cm from the gun`);
  if (right > TOUCH) faults.push(`${caption}: the right hand is ${(right * 100).toFixed(1)} cm from the gun`);
  if (face < CLEAR) faults.push(`${caption}: the gun is ${(face * 100).toFixed(1)} cm from the head`);
  if (off > 0.05 && !umbrella) faults.push(`${caption}: the barrel points the wrong way`);
}
const shots = await Array.fromAsync(POSES, async (pose) => {
  const swung = 'swung' in pose ? pose.swung : 0;
  const survey = await game.page.evaluate(
    ({ clip, seconds, gun: name, pitch, swung: swing }) => {
      const { game: g } = window;
      const { person } = g.player;
      person.hold(name ? (g.combat.shape(name) ?? null) : null, g.world.mats['body']);
      person.play(clip, 1, 0);
      person.aim = name && name !== 'umbrella' ? 1 : 0;
      person.pitch = pitch;
      for (let t = 0; t < seconds; t += 1 / 60) person.update(1 / 60);
      if (swing) person.swing = 0.5;
      for (let t = 0; t < swing; t += 1 / 100) person.update(1 / 100);
      person.root.updateMatrixWorld(true);
      const { x, y, z } = person.root.position;
      const turn = person.root.rotation.y + 1.2;
      g.camera.position.set(x + Math.sin(turn) * 1.6, y + 1.5, z + Math.cos(turn) * 1.6);
      g.camera.lookAt(x, y + (name ? 1.25 : 0.7), z);
      g.camera.updateMatrixWorld();
      return person.survey();
    },
    { ...pose, swung },
  );
  const caption = `${pose.clip} ${pose.gun ?? ''}${swung ? ` ${swung} s` : ''}`;
  judge(caption, pose.gun, survey);
  return { image: await game.picture(), caption };
});
// the other bodies are taller, wider or narrower than the player
const crew = await game.page.evaluate(() => {
  const { game: g } = window;
  const { x, y, z } = g.player.position;
  g.gunmen.post({ x, y, z }, 6, 12, ['pistol', 'smg', 'shotgun'], true);
  return g.gunmen.standing.map(({ person, gun }) => {
    person.aim = 1;
    person.play('idle', 1, 0);
    person.update(0.5);
    return { gun, survey: person.survey() };
  });
});
if (crew.length < 6) faults.push(`only ${crew.length} of 6 gunmen found a place to stand`);
for (const [i, { gun, survey }] of crew.entries()) judge(`gunman ${i + 1} ${gun}`, gun, survey);
await contactSheet('reports/poses.jpg', shots, [480, 360], 4);
await game.close();
if (faults.length) {
  process.stdout.write(`${faults.join('\n')}\n`);
  process.exitCode = 1;
}
