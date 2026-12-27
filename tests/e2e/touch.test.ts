import { expect, test } from './play';
import { layOn, range, view } from './sniper';

test('touch controls are thumb-sized and clear of the display', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { vehicleRegistry, player } = window.game;
    const scooter = vehicleRegistry.all.find((c) => c.kind === 'scooter');
    if (scooter) player.board(scooter);
    for (let i = 0; i < 4; i++) window.game.crime('ram');
  });
  // getting on is a step of the story, with a line of its own
  await play.skipScenes();
  await play.run(1);
  await play.draw('riding');
  const keys = page.locator('#ui button');
  const boxes = await Promise.all((await keys.all()).map((k) => k.boundingBox()));
  expect(boxes.length).toBeGreaterThanOrEqual(6);
  const badge = await page.locator('output').boundingBox();
  for (const b of boxes) {
    expect(b?.width).toBeGreaterThanOrEqual(48);
    expect(b?.height).toBeGreaterThanOrEqual(48);
    if (b && badge)
      expect(b.y > badge.y + badge.height || b.x > badge.x + badge.width || b.x + b.width < badge.x).toBe(true);
  }
  await page.getByRole('button', { name: '暫停' }).dispatchEvent('pointerdown');
  await play.run(0.1);
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
});

test('the gun keys fit under one thumb and fire', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.combat.give('pistol', 24);
  });
  await play.run(0.3);
  await play.draw('armed');
  const fire = page.getByRole('button', { name: '開槍' });
  const box = await fire.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(48);
  await fire.dispatchEvent('pointerdown');
  await play.run(0.1);
  await fire.dispatchEvent('pointerup');
  expect((await play.run(0.1)).loaded).toBe(11);
});

test('a tap shorter than a frame fires, and an empty hand can still swap', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.combat.give('pistol', 24);
  });
  await play.run(0.3);
  const fire = page.getByRole('button', { name: '開槍' });
  await fire.dispatchEvent('pointerdown');
  await fire.dispatchEvent('pointerup');
  expect((await play.run(0.1)).loaded).toBe(11);
  const swap = page.getByRole('button', { name: '換武器' });
  await swap.dispatchEvent('pointerdown');
  await swap.dispatchEvent('pointerup');
  await play.run(0.1);
  await expect(page.getByRole('button', { name: '用把遮扑' })).toBeVisible();
  await swap.dispatchEvent('pointerdown');
  await swap.dispatchEvent('pointerup');
  await play.run(0.1);
  await expect(fire).toBeHidden();
  await swap.dispatchEvent('pointerdown');
  await swap.dispatchEvent('pointerup');
  await play.run(0.1);
  await expect(fire).toBeVisible();
});

test('the umbrella knocks a bystander down and kills them by touch, and is put away on a ride', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.getByRole('button', { name: '換武器' }).dispatchEvent('pointerdown');
  await page.getByRole('button', { name: '換武器' }).dispatchEvent('pointerup');
  await play.run(0.3);
  const hit = page.getByRole('button', { name: '用把遮扑' });
  const strike = async () => {
    await page.evaluate(() => {
      const { crowd, player, rig } = window.game;
      const [w] = crowd.walks;
      const { x, y, z } = w.person.root.position;
      player.teleport(x, y, z - 1.5, 0);
      rig.snap(player.position, 0);
    });
    await hit.dispatchEvent('pointerdown');
    await hit.dispatchEvent('pointerup');
    await play.run(0.6);
    return page.evaluate(() => {
      const [w] = window.game.crowd.walks;
      return { dead: w.dead >= 0, down: w.down > 0 };
    });
  };
  expect(await strike()).toEqual({ dead: false, down: true });
  expect(await strike()).toMatchObject({ dead: true });
  await page.evaluate(() => {
    const { vehicleRegistry, player } = window.game;
    const scooter = vehicleRegistry.all.find((c) => c.kind === 'scooter');
    if (scooter) player.board(scooter);
  });
  await play.run(0.2);
  await expect(hit).toBeHidden();
  await expect(page.getByRole('button', { name: '換武器' })).toBeHidden();
});

test('a mouse that slides off the fire key and lets go stops firing', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.combat.give('smg', 90);
  });
  await play.run(0.3);
  await page.getByRole('button', { name: '開槍' }).hover();
  await page.mouse.down();
  await play.run(0.3);
  await page.mouse.move(420, 200);
  await page.mouse.up();
  const { loaded } = await play.run(0.1);
  expect((await play.run(1)).loaded).toBe(loaded);
});

test('the camera on a phone points to its photo button', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.getByRole('button', { name: '相機' }).dispatchEvent('pointerdown');
  await play.run(0.3);
  await expect(page.getByText('對準地標', { exact: true })).toBeVisible();
  await expect(page.getByText('再撳右下角影相')).toBeVisible();
  await expect(page.getByText('Space')).toBeHidden();
  await play.draw('camera');
});

test('one tap puts the sniper rifle to the eye, and another takes it away', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await range(page);
  const scope = page.getByRole('button', { name: '開鏡' });
  await scope.dispatchEvent('pointerdown');
  await play.run(2);
  await expect(page.locator('.scope')).toBeVisible();
  expect(await layOn(page)).toBeGreaterThan(140);
  expect((await view(page)).fov).toBeLessThan(16);
  const fire = page.getByRole('button', { name: '開槍' });
  await fire.dispatchEvent('pointerdown');
  await play.run(0.1);
  await fire.dispatchEvent('pointerup');
  expect((await view(page)).felled).toBe(true);
  // a screen reader clicks without touching the screen
  await scope.dispatchEvent('click');
  await play.run(2);
  await expect(page.locator('.scope')).toBeHidden();
  expect((await view(page)).fov).toBeGreaterThan(50);
});

test('a counter takes the keys off the screen, and leaving it brings them back', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const jump = page.getByRole('button', { name: '跳', exact: true });
  await play.visit('dealer');
  await expect(jump).toBeVisible();
  await play.press('enter');
  await expect(jump).toBeHidden();
  await page.getByRole('button', { name: '走人' }).tap();
  await expect(jump).toBeVisible();
});

test('a finger held on a counter takes the till', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const cash = () => page.evaluate(() => window.game.businesses.cash);
  const before = await cash();
  await play.visit('pawn');
  await page.getByRole('button', { name: /打劫/u }).dispatchEvent('pointerdown');
  await play.run(3.5);
  expect(await cash()).toBeGreaterThan(before);
});
