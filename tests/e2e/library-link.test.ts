import { expect, test } from './play';

test('Upper University Street reaches the Library 2/F entrance without stairs in either direction', async ({
  play,
  page,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const blocked = await page.evaluate(() => {
    const { game } = window;
    game.director.start(99);
    const { player, input } = game;
    const read = input.read.bind(input);
    input.read = (riding) => ({ ...read(riding), y: -1 });
    player.teleport(-60, 59.6, 20, 0);
    const p = player.position;
    const route = [
      [-60, 20, 59.6], // A2 junction
      [-60, 22.38, 59.6],
      [-54.7, 22.38, 59.6],
      [-54.7, 46.8, 61.24], // start of the covered bridge
      [-25.6, 46.8, 63.28], // turn at Hui Oi Chow
      [-25.6, 16.6, 65.07],
      [-13.6, 16.6, 65.07], // through the west doors
    ];
    for (const [x, z, y] of [...route.slice(1), ...route.slice(0, -1).toReversed()]) {
      const target = { x, y, z };
      if (!game.navigation.reaches(p, target)) return { target, offMesh: p.toArray() };
      for (let i = 0; i < 560 && Math.hypot(x - p.x, z - p.z) > 0.16; i++) {
        const before = p.y;
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
        if (Math.abs(before - p.y) > 0.06) return { target, step: p.toArray(), before };
      }
      if (Math.abs(p.y - y) > 0.12 || Math.hypot(x - p.x, z - p.z) > 0.2) return { target, stuck: p.toArray() };
    }
    return null;
  });
  expect(blocked).toBeNull();
});
