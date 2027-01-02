/** Interactive MTR system map: pick a built station, ignore crossed-off stations, and choose an exit. */
import { KET_EXITS } from '../../src/world/smithfield';
import { expect, test } from './play';

test('opens the MTR system map at HKU, shows unbuilt stations crossed off, and travels to Sai Ying Pun Exit C', async ({
  page,
  play,
}) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(-58, 56.3, -22, 0);
    game.rig.snap(game.player.position, 0);
  });
  await play.run(0.6);
  await play.press('enter');

  const map = page.getByRole('region', { name: 'MTR System Map' });
  await expect(map).toBeVisible();
  await expect(map.locator('[data-station="KET"]')).toBeVisible();
  await expect(map.locator('[data-station="HKU"]')).toBeVisible();
  await expect(map.locator('[data-station="SYP"]')).toBeVisible();
  await expect(map.locator('[data-station="SHW"]')).toBeVisible();
  await expect(map.locator('[data-unbuilt="CEN"]')).toBeVisible();
  await expect(map.locator('[data-unbuilt="ADM"]')).toBeVisible();
  await expect(map.locator('[data-station="CEN"]')).toHaveCount(0);

  await map.locator('[data-station="SYP"]').click();
  const exits = page.getByRole('region', { name: /Sai Ying Pun/u });
  await expect(exits).toBeVisible();
  await expect(exits.getByRole('button', { name: /Exit A.*Queen's Road West/u })).toBeVisible();
  await expect(exits.getByRole('button', { name: /Exit B1.*First Street/u })).toBeVisible();
  await expect(exits.getByRole('button', { name: /Exit B2.*Second Street/u })).toBeVisible();
  await exits.getByRole('button', { name: /Exit C.*Bonham Road/u }).click();

  await play.run(2);
  const dist = await page.evaluate(() => {
    const { x, z } = window.game.player.position;
    return Math.hypot(x - 334.5, z - -75.9);
  });
  expect(dist).toBeLessThan(1.5);
});

test('travels from Sheung Wan Exit D to Kennedy Town Exit B', async ({ page, play }) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(774.93, 3.9, -326.98, 0);
    game.rig.snap(game.player.position, 0);
  });
  await play.run(0.6);
  await play.press('enter');
  const map = page.getByRole('region', { name: 'MTR System Map' });
  await expect(map).toBeVisible();
  await map.locator('[data-station="KET"]').click();
  const exits = page.getByRole('region', { name: /Kennedy Town/u });
  await expect(exits).toBeVisible();
  await exits.locator('[data-exit="B"]').click();
  await play.run(2);
  const dist = await page.evaluate(({ x, z }) => {
    const p = window.game.player.position;
    return Math.hypot(p.x - x, p.z - z);
  }, KET_EXITS.B);
  expect(dist).toBeLessThan(1.5);
});
