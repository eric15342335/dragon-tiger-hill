import { KET_EXITS } from '../../src/world/smithfield';
import { expect, inOrder, test } from './play';

test('Kennedy Town accepts all three entrances and the pier shuttle arrives outside A', async ({ page, play }) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  const place = async (from: { x: number; y: number; z: number }) => {
    await page.evaluate(({ x, y, z }) => {
      const { game } = window;
      game.player.teleport(x, y + 0.2, z);
      game.rig.snap(game.player.position, 0);
    }, from);
    await play.run(0.7);
  };
  const arrive = async (to: { x: number; z: number }) => {
    await play.run(2);
    const distance = await page.evaluate(({ x, z }) => {
      const { position } = window.game.player;
      return Math.hypot(position.x - x, position.z - z);
    }, to);
    expect(distance).toBeLessThan(1.5);
  };
  await place({ x: 12, y: 3.8, z: -324 });
  await play.press('enter');
  await arrive(KET_EXITS.A);
  await inOrder(Object.values(KET_EXITS), async (entrance) => {
    await place(entrance);
    await play.press('enter');
    await page.locator('[data-station="HKU"]').click();
    await page.locator('[data-exit="A2"]').click();
    await arrive({ x: -59, z: -33.28 });
  });
});
