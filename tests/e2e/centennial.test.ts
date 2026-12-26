import { expect, test } from './play';

test('walk both Centennial levels, cross above the lift and return under the bridge', async ({ play, page }) => {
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
    const lg = 58.07,
      g = 61.3;
    // From Cheng Yu Tung up the west stairs, along G and down the east
    // stairs. Visit all six entrances without jumping or teleporting.
    player.teleport(-262, lg + 0.18, 60.6, 0);
    for (const [x, z, y] of [
      [-262, 61.8, lg],
      [-262, 60.91, lg],
      [-238, 60.91, lg],
      [-238, 57.85, lg],
      [-226.5, 57.85, g],
      [-226.5, 60.91, g],
      [-262, 60.91, g],
      [-262, 61.8, g],
      [-262, 60.91, g],
      [-213, 60.91, g],
      [-213, 61.8, g],
      [-213, 60.91, g],
      [-209.75, 60.91, g],
      [-209.75, 57.85, g],
      [-198.25, 57.85, g],
      [-198.25, 60.91, g],
      [-164, 60.91, g],
      [-164, 61.8, g],
      [-164, 60.91, g],
      [-190.5, 60.91, g],
      [-190.5, 57.85, g],
      [-179, 57.85, lg],
      [-179, 60.91, lg],
      [-164, 60.91, lg],
      [-164, 61.8, lg],
      [-164, 60.91, lg],
      [-198.25, 60.91, lg],
      [-198.25, 57.85, lg],
      [-204, 57.85, lg],
      [-204, 59.2, lg],
      [-204, 57.85, lg],
      [-209.75, 57.85, lg],
      [-209.75, 60.91, lg],
      [-213, 60.91, lg],
      [-213, 61.8, lg],
      [-213, 60.91, lg],
      [-262, 60.91, lg],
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
