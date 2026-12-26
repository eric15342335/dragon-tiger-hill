/** Shoes were inside the ground wherever the floor was drawn higher than it was solid. */
import type { SkinnedMesh } from 'three/webgpu';

import { expect, test } from './play';

const PLACES = [
  ['the lift on University Street', -204, 56.07, 9.2],
  ['the grass roof the lift goes to', -216.639, 105.02, -1.16],
  ['the launch deck', -221.372, 105.14, -10.886],
  ['a tiled corridor of the Main Building', -15.78, 60.67, -45.192],
  ['the stone stairs in its hall', 1.5, 57.87, -50.376],
  ['the stairs to the Lily Pond', -39, 58, 70.5],
  ['the roof garden of the learning commons', -230, 62.65, 18],
  ['the sloping forecourt', 32.3, 54.9, -61],
  ['the paving below the Lily Pond', -16, 60.07, 82],
  ['the parquet inside Loke Yew Hall', 1.5, 60.67, -35.08],
  ['the East Wing stairs', 32.493, 57.87, -35.72],
] as const;

test('shoes rest on the floor that is drawn', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const gaps = await page.evaluate((places) => {
    const { game } = window;
    const { player, scene, navigation } = game;
    const meshes = game.survey().filter((m) => !['leaf', 'decal', 'neon', 'sign'].includes(m.name));
    /** The highest drawn floor at a place, looking down from knee height above `y`. */
    const drawn = (x: number, y: number, z: number) => {
      let best = -Infinity;
      for (const { position: p, index } of meshes)
        for (let t = 0; t < index.length; t += 3) {
          const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
          const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
          if (Math.abs(d) < 1e-9) continue;
          const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d;
          const v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const h = u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1];
          if (h < y + 0.6 && h > best) best = h;
        }
      return best;
    };
    const skinned = (o: object): o is SkinnedMesh => o.constructor === player.person.mesh.constructor;
    /** How far the lowest point of someone's shoes is above the floor drawn under it. */
    const gap = (who: typeof player.person.root) => {
      who.updateMatrixWorld(true);
      const sole = who.position.clone().setY(Infinity);
      who.traverse((o) => {
        if (!skinned(o)) return;
        const at = o.position.clone();
        for (let i = 0; i < o.geometry.attributes['position'].count; i++) {
          o.getVertexPosition(i, at).applyMatrix4(o.matrixWorld);
          if (at.y < sole.y) sole.copy(at);
        }
      });
      return sole.y - drawn(sole.x, sole.y, sole.z);
    };
    const walker = scene.getObjectByName('lin');
    if (!walker) throw new Error('nobody to stand there');
    return places.map(([place, x, y, z]) => {
      player.teleport(x, y + 0.1, z, 0);
      for (let i = 0; i < 45; i++) game.tick(1 / 30);
      const kit = gap(player.person.root);
      walker.position.set(x, navigation.floor({ x, y, z }), z);
      return { place, kit, walker: gap(walker) };
    });
  }, PLACES);
  for (const { place, kit, walker } of gaps) {
    // a flight of stairs is walked as a ramp, half a riser either side of its treads
    const limit = place.includes('stairs') ? 0.1 : 0.03;
    expect.soft(Math.abs(kit), `Kit on ${place}: ${kit.toFixed(3)} m`).toBeLessThan(limit);
    expect.soft(Math.abs(walker), `a walker on ${place}: ${walker.toFixed(3)} m`).toBeLessThan(limit);
  }
});

test('the crates on the roof stand clear of the grass', async ({ play, page }) => {
  await play.open();
  const tops = await page.evaluate(() =>
    // a crate is solid from the roof to its lid, so a ray from above meets the lid
    [
      [-207.5, -9],
      [-206.987, -10.545],
      [-198.636, -7.391],
    ].map(([x, z]) => window.game.navigation.floor({ x, y: 106.5, z }) - 105.02),
  );
  for (const top of tops) expect(top).toBeGreaterThan(0.5);
});

test('people keep their feet on the ground when they run up a steep street', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const worst = await page.evaluate(() => {
    const { game } = window;
    const { crowd, navigation, player } = game;
    player.teleport(-10, 21, -160, 0);
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
    // someone out for a stroll: the odd ones and the smokers have a place of their own to stay at
    const w = crowd.walks.find((o) => o.dead < 0 && !o.odd && o.smoke === undefined);
    // the pavement of Water Street, from the foot of its steepest part to the top
    const [from, to] = [
      { x: 86.3, y: 14.5, z: -176 },
      { x: 79.1, y: 23.5, z: -153 },
    ].map((p) => navigation.stand(p));
    if (!w || !from || !to) throw new Error('nobody to run, or nowhere');
    w.agent.teleport(from);
    // no stopping for a chat on the way
    w.still = 0;
    w.scared = 9;
    let off = 0;
    for (let i = 0; i < 120; i++) {
      w.agent.requestMoveTarget(to);
      game.tick(1 / 30);
      const at = w.person.root.position;
      if (i > 15) off = Math.max(off, Math.abs(at.y - navigation.floor(w.agent.position())));
    }
    return { off, climbed: w.person.root.position.y - from.y };
  });
  expect(worst.climbed).toBeGreaterThan(5);
  expect(worst.off).toBeLessThan(0.05);
});

test('people of the story stand on the ground, not at the height somebody wrote down', async ({ play, page }) => {
  await play.open();
  const off = await page.evaluate(() => {
    const { extras, navigation } = window.game;
    return extras.map(({ root }) => [root.name, Math.abs(root.position.y - navigation.floor(root.position))] as const);
  });
  expect(off.length).toBeGreaterThan(3);
  for (const [who, gap] of off) expect.soft(gap, who).toBeLessThan(0.02);
});
