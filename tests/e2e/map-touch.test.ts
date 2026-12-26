import { AxeBuilder } from '@axe-core/playwright';

import { expect, test } from './play';

test('a tap on the minimap opens the large map, and the world waits under it', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const clock = () => page.evaluate(() => [window.game.world.sky.minutes, window.game.player.position.x]);
  await page.getByRole('button', { name: '開大地圖' }).tap();
  const map = page.getByRole('dialog', { name: '地圖' });
  await expect(map).toBeVisible();
  await expect(map).toContainText('暫停咗');
  await expect(map.getByRole('listitem')).toHaveCount(11);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
  await play.run(0.2);
  const [, x] = await clock();
  await page.evaluate(() => {
    window.game.player.velocity.x = 5;
  });
  await play.run(1);
  expect((await clock())[1]).toBe(x);
  await map.getByRole('button', { name: '關閉' }).tap();
  await expect(map).toBeHidden();
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
});
