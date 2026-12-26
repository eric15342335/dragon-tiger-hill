/** What the camera shows while people talk, and where a chapter picked up from the title leaves you. */
import type { InstancedMesh } from 'three/webgpu';

import { expect, type Play, test } from './play';

const carryOn = async (play: Play, chapter: number) => {
  await play.speak('en-HK', 120, chapter);
  await play.open();
  await play.page.getByRole('button', { name: chapter ? 'Continue' : 'Start' }).click();
  await play.run(0.3);
};

test("chapter three shows Uncle Bing's face, not the inside of a shop", async ({ page, play }) => {
  await carryOn(play, 2);
  const { framed, blocked, inside, away } = await page.evaluate(() => {
    const { game } = window;
    const bing = game.extras.find((e) => e.root.name === 'bing')?.root.position;
    if (!bing) throw new Error('No Bing');
    const solid = game.extras.filter(({ root: { position: p } }) => {
      const hit = game.physics.intersectionsWithPoint.bind(game.physics);
      let found = false;
      hit({ x: p.x, y: p.y + 1.36, z: p.z }, () => {
        found = true;
        return false;
      });
      return found;
    });
    const { camera } = game;
    camera.updateMatrixWorld();
    const head = bing.clone().setY(bing.y + 1.38);
    const towards = head.clone().sub(camera.position);
    const far = towards.length();
    const seen = head.clone().project(camera);
    return {
      framed: Math.abs(seen.x) < 0.9 && Math.abs(seen.y) < 0.9 && seen.z < 1,
      // nothing solid before the face
      blocked: window.cast(game.physics, camera.position, towards.normalize(), far - 0.3),
      inside: solid.map((e) => e.root.name),
      away: Math.hypot(game.camera.position.x - bing.x, game.camera.position.z - bing.z),
    };
  });
  expect(inside, 'story people standing inside something solid').toEqual([]);
  expect(away, 'metres from the camera to Bing').toBeGreaterThan(1.5);
  expect(framed, "Bing's face is in the picture").toBe(true);
  expect(blocked, 'metres to whatever is in the way').toBeNull();
});

test('chapter four opens clear of the goal light, and Kit clear of the bushes', async ({ page, play }) => {
  await carryOn(play, 3);
  const beacon = () =>
    page.evaluate(() => {
      const column = window.game.effects.group.children.find((o) => o.scale.y === 9);
      if (!column || !('material' in column)) return null;
      const { material } = column;
      return typeof material === 'object' && material && 'visible' in material ? material.visible : null;
    });
  expect(await beacon(), 'the column would fill the picture').toBe(false);
  await play.skipScenes();
  expect(await beacon()).toBe(true);
  const plants = await page.evaluate(() => {
    const { player, effects } = window.game;
    const meshes = effects.group.parent
      ?.getObjectsByProperty('isInstancedMesh', true)
      .filter((o): o is InstancedMesh => 'instanceMatrix' in o);
    let found = 0;
    for (const o of meshes ?? []) {
      // the flat squares are the soft shadows under Kit's feet
      if (o.parent === effects.group || o.geometry.getAttribute('position').count <= 4) continue;
      for (let i = 0; i < o.count; i++) {
        const [x, y, z] = o.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15);
        if (Math.hypot(x - player.position.x, z - player.position.z) < 1.2 && Math.abs(y - player.position.y) < 0.5)
          found++;
      }
    }
    return found;
  });
  expect(plants).toBe(0);
});

test('the camera films whoever speaks, and stays on Kit for a phone call', async ({ page, play }) => {
  await carryOn(play, 0);
  await play.skipScenes();
  /** How far from the middle of the picture each head is, as the cosine of the angle. */
  const aim = (scene: string) =>
    page.evaluate((id) => {
      const { game, flow } = window;
      const lin = game.extras.find((e) => e.root.name === 'lin')?.root.position;
      if (!lin) throw new Error('No Lin');
      game.player.teleport(lin.x + 1.6, lin.y, lin.z + 0.4);
      flow.send({ type: 'SCENE', id, lines: 1 });
      game.tick(1 / 30);
      const view = game.camera.getWorldDirection(game.camera.position.clone());
      const at = (p: typeof lin) => {
        const head = p.clone().setY(p.y + 1.38);
        return head.sub(game.camera.position).normalize().dot(view);
      };
      const seen = { kit: at(game.player.position), lin: at(lin) };
      flow.send({ type: 'SKIP' });
      game.tick(1 / 30);
      return seen;
    }, scene);
  // Dot rings Kit while Lin stands beside him
  const call = await aim('m2d');
  expect(call.kit).toBeGreaterThan(0.999);
  expect(call.lin).toBeLessThan(0.999);
  expect((await aim('m1a')).lin, 'Lin speaks').toBeGreaterThan(0.999);
});

test('the lift puts you on the roof facing the farm', async ({ page, play }) => {
  await carryOn(play, 3);
  await play.skipScenes();
  const facing = await page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const i = read(riding);
      i.pressed.enter = true;
      return i;
    };
    game.tick(1 / 30);
    game.input.read = read;
    for (let i = 0; i < 90; i++) game.tick(1 / 30);
    const { x, y, z } = game.player.position;
    // The deck and farm now follow Shaw's east-west axis, not the map's z-axis.
    const towardsPlanters = Math.atan2(-200.56 - x, -8.057 - z);
    return { up: y > 100, ahead: Math.cos(game.player.heading - towardsPlanters) };
  });
  expect(facing.up).toBe(true);
  expect(facing.ahead).toBeGreaterThan(0.9);
});

test('leaving for another app pauses the game', async ({ page, play }) => {
  await carryOn(play, 0);
  await play.skipScenes();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await play.run(0)).toMatchObject({ phase: 'paused' });
});
