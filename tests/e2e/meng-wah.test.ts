import { expect, test } from './play';

test('the Meng Wah return stair serves both Old Halls above an open passage', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const blocked = await page.evaluate(() => {
    const { game } = window;
    const { player, input } = game;
    game.director.start(99);
    const read = input.read.bind(input);
    input.read = (riding) => ({ ...read(riding), y: -1 });
    const p = player.position;
    player.teleport(66.34, 57.3, 75.64, Math.PI / 2);
    // Through the open lobby to Eliot, back up the return flight to May,
    // then down the same stairs to cross the ground floor under both walks.
    for (const [x, z, y] of [
      [79.83, 76.18, 60.25],
      [95.6, 77.31, 60.25],
      [96.31, 69.53, 60.25],
      [100.61, 69.71, 60.25],
      [96.31, 69.53, 60.25],
      [95.6, 77.31, 60.25],
      [79.71, 79.18, 60.25],
      [68.42, 78.73, 65.25],
      [68.54, 75.73, 65.25],
      [99.62, 76.97, 65.25],
      [100.2, 87.5, 65.25],
      [106.09, 87.84, 65.25],
      [100.2, 87.5, 65.25],
      [99.62, 76.97, 65.25],
      [68.54, 75.73, 65.25],
      [68.42, 78.73, 65.25],
      [79.71, 79.18, 60.25],
      [79.83, 76.18, 60.25],
      [69.5, 75.77, 57.07],
      [69.4, 78.77, 57.07],
      [90, 79.6, 57.07],
    ]) {
      const target = { x, y, z };
      if (!game.navigation.reaches(p, target)) return { target, offMesh: p.toArray() };
      for (let i = 0; i < 600 && Math.hypot(x - p.x, z - p.z) > 0.16; i++) {
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
      }
      if (Math.abs(y - p.y) > 0.12 || Math.hypot(x - p.x, z - p.z) > 0.2) return { target, stuck: p.toArray() };
    }
    return null;
  });
  expect(blocked).toBeNull();
});
