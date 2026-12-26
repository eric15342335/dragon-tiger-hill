import { expect, test } from './play';

test('walk from Swire through LG1 and climb to both CYM ground floors', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const obstruction = await page.evaluate(() => {
    const { game } = window;
    game.director.start(99);
    const { player, input, navigation } = game;
    const read = input.read.bind(input);
    input.read = (riding) => ({ ...read(riding), y: -1 });
    const p = player.position;
    const lg = 55.07,
      g = 58.87;
    // Start by the GA gate, climb to the Swire Hall entrance and return,
    // then walk straight to the covered passage below the lab court.
    player.teleport(107.9, 55.32, -14.2, 0);
    for (const [x, z, y] of [
      [108.74, -14.2, lg],
      [106, -14.2, lg],
      [106, -0.3, lg],
      [108.18, -0.3, lg],
      [108.18, -10.95, 58.67],
      [108.74, -10.95, 58.67],
      [108.18, -10.95, 58.67],
      [108.18, -0.3, lg],
      [107.1, -0.3, lg],
      [107.1, 30.1, lg],
      [118.3, 30.1, lg],
      [118.3, 28.31, lg],
      [118.3, 30.1, lg],
      [121.68, 30.1, lg],
      [121.68, 36.15, lg],
      [123.14, 36.15, lg],
      [121.68, 36.15, lg],
      [121.68, 30.1, lg],
      [134.62, 30.1, lg],
      [98.36, 30.1, lg],
      [98.36, 34.5, lg],
      [118.3, 34.5, g],
      [118.3, 28.31, g],
      [118.3, 34.5, g],
      [118.3, 36.15, g],
      [123.14, 36.15, g],
    ]) {
      const target = { x, y, z };
      if (!navigation.reaches(p, target)) return { target, offMesh: p.toArray() };
      const limit = 120 + Math.ceil(15 * Math.hypot(x - p.x, z - p.z));
      for (let i = 0; i < limit && Math.hypot(x - p.x, z - p.z) > 0.12; i++) {
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
      }
      if (Math.abs(p.y - y) > 0.1 || Math.hypot(x - p.x, z - p.z) > 0.18) return { target, stuck: p.toArray() };
    }
    return null;
  });
  expect(obstruction).toBeNull();
});
