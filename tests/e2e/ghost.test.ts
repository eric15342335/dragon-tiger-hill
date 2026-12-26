import { expect, test } from './play';

test('a shop fascia, a tower ledge and a porch pier stop what is shot at them', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const missed = await page.evaluate(() =>
    [
      // Start 1.9 m from each projection so the wall behind it is beyond the 2 m probe.
      { name: 'fascia', from: { x: 57.04, y: 16.05, z: -198.56 }, way: { x: 0, y: 0, z: -1 } },
      { name: 'ledge', from: { x: -39, y: 30.564, z: -134.207 }, way: { x: 0, y: 0, z: 1 } },
      { name: 'pier', from: { x: 106.49, y: 56.15, z: -28.86 }, way: { x: -0.92, y: 0, z: 0.38 } },
    ].flatMap(({ name, from, way }) => (window.cast(window.game.physics, from, way, 2) === null ? [name] : [])),
  );
  expect(missed).toEqual([]);
});
