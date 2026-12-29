import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './play';

const audit = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`);
};

test('the pause map explains every mark, each with a shape of its own', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  const key = page.getByRole('region', { name: '圖例' });
  await expect(key.getByRole('listitem')).toHaveCount(12);
  await expect(key).toContainText('黑市槍檔');
  await expect(key).toContainText('通宵診所');
  await expect(key).toContainText('煲仔飯檔');
  await expect(key).toContainText('有收銀機嘅舖');
  const shapes = await key.locator('[data-mark] path').evaluateAll((paths) => paths.map((p) => p.getAttribute('d')));
  expect(new Set(shapes).size).toBe(12);
  expect(await audit(page)).toEqual([]);
});

test('M opens a large map over the running game, and M or Escape puts it away', async ({ page, play }) => {
  const press = async (key: string) => {
    await page.keyboard.down(key);
    await play.run(0.1);
    await page.keyboard.up(key);
    await play.run(0.1);
  };
  const map = page.getByRole('dialog', { name: '地圖' });
  const at = () => page.evaluate(() => [window.game.player.position.x, window.game.player.position.z]);
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.mouse.click(300, 200);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  await press('KeyM');
  await expect(map).toBeVisible();
  await expect(map.getByRole('listitem')).toHaveCount(12);
  await expect(page.getByLabel('按鍵', { exact: true })).toBeHidden();
  expect(await audit(page)).toEqual([]);
  // the world carries on, keys and all, and the mouse is free for the close button
  await expect.poll(() => page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  const before = await at();
  await page.keyboard.down('KeyW');
  await play.run(1);
  await page.keyboard.up('KeyW');
  expect(await at()).not.toEqual(before);
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
  await map.getByRole('button', { name: '關閉' }).click();
  await expect(map).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  await press('KeyM');
  await press('Escape');
  await expect(map).toBeHidden();
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
  await press('KeyM');
  await press('KeyM');
  await expect(map).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  // nothing is left held down, which would be metres
  await play.run(1);
  const stopped = await at();
  await play.run(1);
  const [x, z] = await at();
  expect(Math.hypot(x - stopped[0], z - stopped[1])).toBeLessThan(1);
});
