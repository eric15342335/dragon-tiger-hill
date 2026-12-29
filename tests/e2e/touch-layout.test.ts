/** Nothing on a phone's screen may cover anything else, least of all the map, however short the screen is. */
import type { Page } from '@playwright/test';

import { expect, test } from './play';
import { faults, look, notch, TOUCH } from './screens';

/** Every gun is empty, which brings up the longest announcement there is. */
const spend = (page: Page) =>
  page.evaluate(() => {
    const { combat } = window.game;
    combat.arms = { ...combat.arms, loaded: { ...combat.arms.loaded, smg: 0 }, spare: {} };
  });

for (const locale of ['yue-HK', 'en-HK'] as const) {
  const say = (yue: string, en: string) => (locale === 'yue-HK' ? yue : en);

  test(`no key, text or map covers another, ${locale}`, async ({ page, play }) => {
    await play.speak(locale, 12_345);
    await play.open();
    await page.evaluate(() => window.game.begin());
    await play.run(0.3);
    await look(page, play, 'dialogue', TOUCH, [say('下一句', 'Next')]);
    await play.skipScenes();
    await play.run(1);
    // the kerb where the scooter stands, close enough to get on
    await page.evaluate(() => {
      const { vehicleRegistry, player } = window.game;
      const scooter = vehicleRegistry.all.find((c) => c.kind === 'scooter');
      if (scooter) player.teleport(scooter.position.x + 1.1, scooter.position.y + 0.3, scooter.position.z, 0);
      Object.assign(window.game.gfx.pace, { fps: 60, ms: 16.7, worst: 34 });
    });
    await play.run(0.6);
    await look(page, play, 'on foot', TOUCH, [
      say('開大地圖', 'Open the large map'),
      /60 FPS/u,
      say('踢', 'Kick'),
      say('跳', 'Jump'),
      say('揸', 'Scooter'),
    ]);

    await page.evaluate(() => {
      window.game.combat.draw('umbrella');
    });
    await play.run(0.3);
    await look(page, play, 'umbrella in hand', TOUCH, [say('用把遮扑', 'Hit with umbrella'), say('踢', 'Kick')]);

    await page.evaluate(() => {
      window.game.combat.give('smg', 40);
      window.game.combat.draw('smg');
    });
    await play.run(0.3);
    const fire = page.getByRole('button', { name: say('開槍', 'Shoot') });
    await fire.dispatchEvent('pointerdown');
    await play.run(0.5);
    await look(page, play, 'aiming', TOUCH, [say('開槍', 'Shoot'), say('入彈', 'Reload')]);
    await fire.dispatchEvent('pointerup');

    await page.evaluate(() => {
      window.game['heat'](100);
    });
    await spend(page);
    await play.run(0.2);
    await fire.dispatchEvent('pointerdown');
    await play.run(0.1);
    await fire.dispatchEvent('pointerup');
    await look(page, play, 'wanted, armed and out of bullets', TOUCH, [/^10$/u, say('冇晒子彈', 'Out of')]);

    // as many keys along the top as there can be
    await page.evaluate(() => {
      const { combat } = window.game;
      combat.give('grenade', 4);
      combat.give('smoke', 1);
      combat.give('flashbang', 1);
      combat.give('claypot', 1);
      combat.give('sniper', 10);
      combat.draw('sniper');
    });
    await play.run(0.2);
    const keys = [
      say('開鏡', 'Scope'),
      say('掟錢', 'Bribe'),
      say('掟手榴彈', 'Throw grenade'),
      say('掟煙霧彈', 'Throw smoke grenade'),
      say('掟閃光彈', 'Throw flashbang'),
      say('掟煲仔飯', 'Throw clay pot rice'),
    ];
    await look(page, play, 'every key at once', TOUCH, keys);

    await page.evaluate(() => {
      const { vehicleRegistry, player } = window.game;
      const scooter = vehicleRegistry.all.find((c) => c.kind === 'scooter');
      if (scooter) player.board(scooter);
    });
    // getting on is a step of the story, with a line of its own
    await play.skipScenes();
    await play.run(0.2);
    await look(page, play, 'riding, armed and wanted', TOUCH, [
      say('手煞', 'Handbrake'),
      say('響咹', 'Horn'),
      /km\/h/u,
    ]);

    // the throttle held with the wheels going nowhere
    const way = say('將架車放返上路', 'Put vehicle back on road');
    await expect(page.getByText(way)).toBeHidden();
    await page.keyboard.down('KeyW');
    await page.evaluate(() => {
      const v = window.game.player.vehicle;
      if (!v) throw new Error('not riding');
      const [at, heading] = [v.position.clone(), v.heading];
      for (let i = 0; i < 60; i++) {
        v.place(at.x, at.y, at.z, heading);
        window.game.tick(1 / 30);
      }
    });
    await look(page, play, 'stuck', TOUCH, [way]);
    await page.keyboard.up('KeyW');
  });

  test(`the camera leaves only its own keys, ${locale}`, async ({ page, play }) => {
    await play.speak(locale);
    await play.open();
    await page.evaluate(() => window.game.begin());
    await play.run(0.3);
    await play.skipScenes();
    await play.run(0.3);
    await page.getByRole('button', { name: say('相機', 'Camera') }).dispatchEvent('pointerdown');
    await play.run(0.3);
    await look(page, play, 'camera', TOUCH, [say('影相', 'Take photo')]);
    await expect(page.getByRole('button')).toHaveCount(3);
    await page.getByRole('button', { name: say('收起相機', 'Put camera away') }).dispatchEvent('pointerdown');
    await play.run(0.3);
    await expect(page.getByRole('button', { name: say('跳', 'Jump') })).toBeVisible();
  });
}

test('a flashbang can be bought and thrown by touch', async ({ page, play }) => {
  await play.speak('en-HK', 200);
  await play.open();
  await page.evaluate(() => window.game.begin());
  await play.skipScenes();
  await play.visit('dealer');
  await play.press('enter');
  const offer = page.getByRole('button', { name: /Flashbang × 1.*\$200/u });
  await expect(offer).toBeInViewport();
  await play.draw('Flashbang at the dealer on a phone');
  await offer.tap();
  await play.press('kick');
  const button = page.getByRole('button', { name: 'Throw flashbang' });
  await button.tap();
  await play.run(0.4);
  expect(await page.evaluate(() => window.game.combat.fire.bombs[0]?.kind)).toBe('flashbang');
  await expect(button).toBeHidden();
  // follow it, as only somebody near sees white
  await page.evaluate(() => {
    const { game } = window;
    const { bombs } = game.combat.fire;
    for (let i = 0; i < 90 && bombs.length; i++) {
      const { x, y, z } = bombs[0].mesh.position;
      game.player.teleport(x, y, z, 0);
      game.tick(1 / 30);
    }
  });
  await play.run(0.2);
  const flash = page.locator('.flashbang');
  await expect(flash).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: 'Open the large map' }).tap();
  await expect(flash).toBeHidden();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
  await play.run(0.05);
  await expect(flash).toHaveCSS('opacity', '1');
  await play.run(1);
  await expect(flash).toHaveCSS('opacity', '0');
});

test('an officer with hold of you leaves room for the way out', async ({ page, play }) => {
  await play.open();
  await page.evaluate(() => window.game.begin());
  await play.run(0.3);
  await play.skipScenes();
  await page.evaluate(() => {
    const { game } = window;
    game.combat.give('pistol', 40);
    game.crime('officer');
    // an officer who stands beside you has you after a while, so stop half way
    for (let t = 0, held = 0; t < 30 && held < 1.5; t += 1 / 30) {
      const beside = game.player.position.clone().setX(game.player.position.x + 0.8);
      game.police.guards.at(0)?.person.root.position.copy(beside);
      game.tick(1 / 30);
      if (game.police.nearest < 1.5) held += 1 / 30;
    }
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await look(page, play, 'held', TOUCH, [/捉住/u, '踢開差人']);
});

test('nothing sits under the notch or the home bar', async ({ page, play, browserName }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const insets = { top: 0, left: 59, right: 59, bottom: 21 };
  await notch(page, browserName, insets);
  await page.evaluate(() => {
    window.game.combat.give('pistol', 40);
  });
  await play.run(0.3);
  await play.draw('notch');
  expect((await faults(page, { left: 59, right: 59, bottom: 21 })).wrong).toEqual([]);
});

/** Safari's engine without a window does not fill the screen. This does what the game would see of one that does. */
function pretendFullscreen() {
  let full: Element | null = null;
  const change = (to: Element | null) => {
    full = to;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  };
  Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => true });
  Object.defineProperty(Document.prototype, 'fullscreenElement', { get: () => full });
  Element.prototype.requestFullscreen = function request() {
    return change(this);
  };
  Document.prototype.exitFullscreen = () => change(null);
}

test('starting fills the screen, and the key to do so is there only when it does not', async ({
  page,
  play,
  browserName,
}) => {
  if (browserName === 'webkit') await page.addInitScript(pretendFullscreen);
  const full = () => page.evaluate(() => document.fullscreenElement !== null);
  await play.open();
  await play.start();
  await play.skipScenes();
  await expect.poll(full).toBe(true);
  const key = page.getByRole('button', { name: '全螢幕' });
  await expect(key).toBeHidden();
  await page.getByRole('button', { name: '暫停' }).dispatchEvent('pointerdown');
  await play.run(0.1);
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '全螢幕' }).click();
  await expect.poll(full).toBe(false);
  await page.getByRole('button', { name: '繼續' }).click();
  await play.run(0.1);
  await key.click();
  await expect.poll(full).toBe(true);
});

test('an iPhone is told about the home screen, once', async ({ page, play }) => {
  // Safari there has no full screen for pages, and says whether it was opened from the home screen
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => undefined });
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => false });
  });
  await play.open();
  await expect(page.getByText('加至主畫面')).toBeVisible();
  await look(page, play, 'home screen', TOUCH);
  // the tip must not lie on top of what opens from the title
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '知道喇' }).click();
  await play.open();
  await expect(page.getByRole('button', { name: '開始' })).toBeVisible();
  await expect(page.getByText('加至主畫面')).toBeHidden();
  await play.start();
  await play.skipScenes();
  await expect(page.getByRole('button', { name: '全螢幕' })).toBeHidden();
});
