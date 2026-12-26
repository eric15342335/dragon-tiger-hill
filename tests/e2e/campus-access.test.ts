import { expect, test } from './play';

test('walk from the C1 bus stop over Pok Fu Lam Road and up to the Centennial podium, then the museum passage', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.keyboard.down('KeyW');
  const lost = await page.evaluate(() => {
    const { game } = window;
    const at = game.player.position;
    const c = Math.cos(0.23);
    const s = Math.sin(0.23);
    const c1 = (x: number, z: number, y = 54.35) => ({ x: -195 + x * c - z * s, z: -60 + x * s + z * c, y });
    for (const [start, ...route] of [
      [
        c1(1, 12, 48.62),
        c1(1, 0.5, 48.5),
        c1(1, 12.4, 48.62),
        c1(6, 12.4, 48.62),
        c1(6, -3),
        c1(2, -3),
        c1(2, 1.45),
        c1(-2.8, 1.45),
        c1(-2.8, 41),
        c1(-2.8, 58, 56.05),
        c1(-2.8, 66, 56),
      ],
      [
        { x: 89.7, y: 55, z: -11 },
        { x: 89.7, y: 63.25, z: -27.5 },
        { x: 85.7, y: 63.25, z: -27.5 },
        { x: 85.7, y: 63.25, z: -24.2 },
      ],
    ]) {
      game.player.teleport(start.x, start.y + 0.24, start.z);
      for (const point of route) {
        const { x, y, z } = point;
        for (let i = 0; i < 480 && Math.hypot(x - at.x, z - at.z) > 0.42; i++) {
          game.rig.snap(at, Math.atan2(x - at.x, z - at.z));
          game.tick(1 / 30);
        }
        if (Math.hypot(x - at.x, z - at.z) > 0.5 || Math.abs(y - at.y) > 0.15)
          return { start, point, stopped: [at.x, at.y, at.z] };
        if (!game.navigation.reaches(start, point)) return { start, offMesh: point };
      }
    }
    return null;
  });
  await page.keyboard.up('KeyW');
  expect(lost).toBeNull();
});
