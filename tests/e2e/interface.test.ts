import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, inOrder, type Play, test } from './play';

const audit = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`);
};

const press = async (page: Page, play: Play, key: string) => {
  await page.keyboard.down(key);
  await play.run(0.1);
  await page.keyboard.up(key);
  await play.run(0.1);
};

test('title, dialogue and pause menu are accessible, in Cantonese', async ({ page, play }) => {
  await play.open();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant-HK');
  await expect(page.getByRole('heading', { name: '龍虎山' })).toBeVisible();
  await play.draw('title');
  expect(await audit(page)).toEqual([]);

  await play.start();
  await expect(page.getByText('叫得一杯凍檸水')).toBeVisible();
  await play.draw('dialogue');
  expect(await audit(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(page.getByText('幫佢畫咗三張通風圖')).toBeVisible();

  await play.skipScenes();
  await press(page, play, 'Escape');
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
  await inOrder(['地圖', '日誌', '紀錄', '設定', '操作', '鳴謝'], async (tab) => {
    await page.getByRole('tab', { name: tab }).click();
    await play.draw(tab);
    expect(await audit(page)).toEqual([]);
  });
  // the last tab drawn is the credits
  const credits = page.getByRole('tabpanel');
  await expect(credits.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute(
    'href',
    'https://github.com/eric15342335/dragon-tiger-hill',
  );
  await expect(credits.getByRole('link', { name: 'Cloudflare Workers' })).toHaveAttribute(
    'href',
    'https://workers.cloudflare.com/',
  );
  await expect(credits.getByRole('link', { name: 'OpenStreetMap 貢獻者' })).toHaveAttribute('rel', 'noreferrer');
  // every link markup was turned into a link, and no address is left bare
  await expect(credits).not.toContainText(/https:|\]\(/u);
});

test('Escape opens and closes the pause menu, and M closes it', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await press(page, play, 'Escape');
  expect(await play.run(0.1)).toMatchObject({ phase: 'paused' });
  await press(page, play, 'Escape');
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
  await press(page, play, 'Escape');
  // the arrow keys belong to the page, not to the game
  await page.getByRole('tab', { name: '操作' }).click();
  // Safari now and then takes no notice of a key that comes right after the click
  await expect(async () => {
    await page.keyboard.press('ArrowDown');
    await expect
      .poll(() => page.getByRole('dialog').evaluate((el) => el.scrollTop), { timeout: 1000 })
      .toBeGreaterThan(0);
  }).toPass();
  await press(page, play, 'KeyM');
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
});

test('one Esc resumes for good, and the mouse comes back as soon as the browser allows', async ({ page, play }) => {
  await play.open();
  // as a real browser does: Esc takes the mouse, refuses it for a second, and takes back one given while Esc is down
  await page.evaluate(() => {
    let holder: Element | null = null;
    let refusing = 0;
    let down = false;
    const change = (to: Element | null) => {
      setTimeout(() => {
        holder = to;
        document.dispatchEvent(new Event('pointerlockchange'));
      });
    };
    Object.defineProperty(document, 'pointerLockElement', { get: () => holder });
    document.exitPointerLock = () => {
      change(null);
    };
    Element.prototype.requestPointerLock = function request() {
      if (performance.now() < refusing) return Promise.reject(new Error('refused'));
      change(this);
      // judged once the event is over, when the page has heard all of it
      setTimeout(() => {
        if (down) change(null);
      });
      return Promise.resolve();
    };
    window.addEventListener('keydown', (e) => (down ||= e.key === 'Escape'), true);
    window.addEventListener('keyup', (e) => (down &&= e.key !== 'Escape'), true);
    window.addEventListener('test-esc', () => {
      refusing = performance.now() + 1000;
      change(null);
    });
  });
  await play.start();
  await play.skipScenes();
  const held = () => page.evaluate(() => document.pointerLockElement !== null);
  const userEsc = () => page.evaluate(() => window.dispatchEvent(new Event('test-esc')));
  const phase = async () => (await play.run(0.1)).phase;
  await expect.poll(held).toBe(true);

  await userEsc();
  await expect.poll(phase).toBe('paused');
  await page.waitForTimeout(1100);
  await page.keyboard.press('Escape', { delay: 100 });
  await expect.poll(held).toBe(true);
  expect(await phase()).toBe('playing');

  // too soon for the browser: the game goes on, and the next key gets the mouse
  await userEsc();
  await expect.poll(phase).toBe('paused');
  await page.keyboard.press('Escape');
  expect(await phase()).toBe('playing');
  expect(await held()).toBe(false);
  await page.waitForTimeout(1100);
  await page.keyboard.press('KeyW');
  await expect.poll(held).toBe(true);
  expect(await phase()).toBe('playing');
});

test('language can be switched mid-game and is remembered', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.getByText("Ride Auntie Lin's delivery scooter", { exact: true })).toBeVisible();
  await play.open();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
});

test('dialogue moves on with a click anywhere or E, and X skips the rest', async ({ page, play }) => {
  await play.open();
  await play.start();
  await expect(page.getByText('叫得一杯凍檸水')).toBeVisible();
  // a key still held from the street presses nothing
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(page.getByText('叫得一杯凍檸水')).toBeVisible();
  await page.mouse.click(300, 200);
  await expect(page.getByText('幫佢畫咗三張通風圖')).toBeVisible();
  await press(page, play, 'KeyE');
  await expect(page.getByText('種生菜使乜裝咁多抽風機')).toBeVisible();
  await press(page, play, 'KeyX');
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
});

test('the mouse is only held while playing, and losing it opens the menu', async ({ page, play }) => {
  const held = () => page.evaluate(() => document.pointerLockElement !== null);
  await play.open();
  await play.start();
  expect(await held()).toBe(false);
  await page.mouse.click(300, 200);
  await press(page, play, 'KeyX');
  await expect.poll(held).toBe(true);
  // opening and closing the menu at once must not leave it open
  await page.evaluate(async () => {
    const again = new Promise<void>((done) => {
      document.addEventListener('pointerlockchange', () => {
        if (document.pointerLockElement) done();
      });
    });
    window.flow.send({ type: 'PAUSE' });
    window.flow.send({ type: 'RESUME' });
    await again;
  });
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
  await expect.poll(held).toBe(true);
  // what a browser does with the first Esc
  await page.evaluate(() => {
    document.exitPointerLock();
  });
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
  expect(await held()).toBe(false);
});

test('keys and frame rate are on screen, and both can be put away', async ({ page, play }) => {
  await play.open();
  await page.getByRole('button', { name: '操作' }).click();
  await expect(page.getByRole('dialog', { name: '操作' })).toContainText('G');
  await page.getByRole('button', { name: '關閉' }).click();
  await play.start();
  await play.skipScenes();
  await expect(page.getByText('選單及設定')).toBeVisible();
  // in a window this low the rest of the keys wait until the name of the chapter has gone
  await play.run(8);
  await expect(page.getByText('上車', { exact: false }).first()).toBeVisible();
  await page.evaluate(() => {
    window.game.loop();
  });
  // a build server draws on the processor, where the few frames that make a reading take far longer than five seconds
  await expect(page.getByText(/\d+ FPS/u)).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => {
    void window.game.gfx.renderer.setAnimationLoop(null);
  });
  await press(page, play, 'KeyG');
  await expect(page.getByText('顯示按鍵')).toBeVisible();
  await expect(page.getByText('選單及設定')).toBeVisible();
  await press(page, play, 'Escape');
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: /幀率/u }).click();
  await expect(page.getByText(/\d+ FPS/u)).toBeHidden();
});

test('the music is loud enough to hear from the start', async ({ page, play }) => {
  await play.open();
  await play.start();
  // the level the fade ends at, as it never moves on a computer with no sound device
  const asked = () =>
    page.evaluate(() => {
      const { volume, context } = window.game.audio['music'];
      return volume.getValueAtTime(context.currentTime + 1);
    });
  await expect.poll(asked).toBeGreaterThan(-30);
});

test('the game starts where the sound never does', async ({ page, play }) => {
  // as Firefox does on a computer with no sound device
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () => new Promise<void>(() => undefined);
  });
  await play.open();
  await play.start();
});

test('the game starts where the sound is refused', async ({ page, play }) => {
  // as Safari does on a computer with no sound device
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () => Promise.reject(new Error('Failed to start the audio device'));
  });
  await play.open();
  await play.start();
});

test('a lost graphics chip is explained instead of leaving an empty screen', async ({ page, play }) => {
  play.faults = [expect.stringContaining('Device Lost')];
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined });
  });
  await play.open();
  await play.start();
  await page.evaluate(() => {
    const { renderer } = window.game.gfx;
    renderer.domElement.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect(page.getByRole('alert')).toContainText('畫面斷咗');
  // with the clipboard refused, the report is there to read
  await page.getByRole('button', { name: '複製錯誤報告' }).click();
  await expect(page.getByRole('textbox')).toHaveValue(/webglcontextlost/u);
  await page.getByRole('button', { name: '重新載入' }).click();
  await expect(page.getByRole('button', { name: '開始' })).toBeVisible({ timeout: 60_000 });
});

test('a graphics chip lost while the game still loads is explained too', async ({ page, play }) => {
  play.faults = [expect.stringContaining('Device Lost')];
  await page.addInitScript(() => {
    // the canvas joins the page as soon as the graphics are ready, long before the game is
    new MutationObserver((_, watch) => {
      const canvas = document.querySelector('canvas[role=img]');
      if (!(canvas instanceof HTMLCanvasElement)) return;
      watch.disconnect();
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('./?webgl&e2e');
  await expect(page.getByRole('alert')).toContainText('畫面斷咗', { timeout: 60_000 });
});

test('the problem report is copied, stays small, and remembers the visit before', async ({
  page,
  play,
  browserName,
}) => {
  // Safari's engine hands a script nothing from the clipboard without a tap, so there it is pasted in, as a player would
  const paste = async () => {
    await page.getByRole('dialog').evaluate((dialog) => {
      const box = document.createElement('textarea');
      box.setAttribute('aria-label', 'pasted');
      dialog.append(box);
      box.focus();
    });
    await page.keyboard.press('ControlOrMeta+V');
    const box = page.getByRole('textbox', { name: 'pasted' });
    await expect(box).not.toHaveValue('');
    const text = await box.inputValue();
    await box.evaluate((el) => {
      el.remove();
    });
    return text;
  };
  // Firefox knows no such permission, and its settings for the tests allow this already
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const copy = async () => {
    await page.getByRole('button', { name: '設定' }).click();
    await page.getByRole('button', { name: '複製錯誤報告' }).click();
    await expect(page.getByText('已經複製咗')).toBeVisible();
    const text = browserName === 'webkit' ? await paste() : await page.evaluate(() => navigator.clipboard.readText());
    // Windows ends lines its own way on the clipboard
    return text.replaceAll('\r\n', '\n');
  };
  await play.open('?webgl&e2e&secret=chan');
  await play.run(1);
  await page.evaluate(() => {
    for (let i = 0; i < 37; i++)
      window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('no picture'), message: 'no picture' }));
  });
  const first = await copy();
  expect(first).toContain('no picture');
  expect(first).toContain('x37');
  expect(first).toMatch(/^picture (?:[\da-f]{6} ){6}calls [1-9]/mu);
  await play.open();
  await play.run(1);
  const second = await copy();
  test.info().annotations.push({ type: 'report', description: second });
  await test.info().attach('report', { body: second, contentType: 'text/plain' });
  expect(second).toMatch(/visit before this[\s\S]*no picture/u);
  for (const text of [first, second]) {
    expect(new TextEncoder().encode(text).length).toBeLessThan(6000);
    expect(text).not.toMatch(/secret|chan|localhost|[^\n -~]/u);
  }
});

test('the problem report can be copied by hand where the browser refuses', async ({ page, play }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined });
    // as on an iPhone before iOS 16.4
    Object.defineProperty(Screen.prototype, 'orientation', { get: () => undefined });
  });
  await play.open();
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: '複製錯誤報告' }).click();
  const box = page.getByRole('textbox', { name: '複製錯誤報告' });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(/^Dragon Tiger Hill \d/u);
});

test('the camera says which key takes the photo and what to aim at', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(3);
  await page.evaluate(() => {
    const { director, player, gunmen } = window.game;
    director.signal({ type: 'use', place: 'lift' });
    window.game.tick(1 / 30);
    for (const g of gunmen.standing) gunmen.wound(g, 999);
    director.signal({ type: 'felled', left: 0 });
    if (director.target) player.teleport(director.target.x + 5, director.target.y + 0.3, director.target.z);
  });
  await play.skipScenes();
  await play.run(1);
  expect(await page.evaluate(() => window.game.director.step?.kind)).toBe('photo');
  await expect(page.getByText('C攞相機出嚟，對準啲大麻')).toBeVisible();
  await page.keyboard.down('c');
  await play.run(0.1);
  await page.keyboard.up('c');
  await play.run(0.3);
  await expect(page.getByText('對準啲大麻', { exact: true })).toBeVisible();
  await expect(page.getByText('Space 影相')).toBeVisible();
  await expect(page.getByText('C 收起相機')).toBeVisible();
  await play.draw('camera');
  // putting it away asks for it again
  await page.keyboard.down('c');
  await play.run(0.1);
  await page.keyboard.up('c');
  await play.run(0.1);
  await expect(page.getByText('C攞相機出嚟，對準啲大麻')).toBeVisible();
});

test('the desktop guide names the weapon keys, and both X and the wheel swap weapons', async ({ page, play }) => {
  const held = () => page.evaluate(() => window.game.stats().gun);
  await play.open();
  await play.start();
  await play.skipScenes();
  const guide = page.getByLabel('按鍵', { exact: true });
  await expect(guide).toContainText('X換武器');
  await press(page, play, 'KeyX');
  expect(await held()).toBe('umbrella');
  await expect(guide).toContainText('滑鼠左掣用把遮扑');
  await expect(guide).not.toContainText('入彈');
  await press(page, play, 'KeyX');
  await page.evaluate(() => {
    window.game.combat.give('pistol', 40);
    window.game.combat.give('smg', 60);
  });
  await play.run(0.3);
  await expect(guide).toContainText('R入彈');
  await expect(guide).toContainText('X換武器');
  await press(page, play, 'KeyX');
  expect(await held()).toBe('smg');
  await page.mouse.click(300, 200);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  await page.mouse.wheel(0, 120);
  await expect
    .poll(async () => {
      await play.run(0.1);
      return held();
    })
    .toBe('umbrella');
  await press(page, play, 'KeyX');
  await press(page, play, 'KeyX');
  expect(await held()).toBe('pistol');
  await page.evaluate(() => {
    window.game.combat.arms = { ...window.game.combat.arms, loaded: { pistol: 2, smg: 30 } };
  });
  await play.run(0.1);
  await expect(page.getByText('入彈')).toHaveCount(2);
  await press(page, play, 'KeyR');
  expect(await page.evaluate(() => window.game.combat.arms.reloading > 0)).toBe(true);
});

test('the loading screen says what it is doing in both languages', async ({ page, play }) => {
  await play.speak('en-HK');
  await page.addInitScript(() => {
    // hold the loading screen: the first thing the game waits for is its fonts
    FontFaceSet.prototype.load = () => new Promise<FontFace[]>(() => undefined);
  });
  await page.goto('./?webgl&e2e');
  // says what the screen does show, should the line be missing
  await expect(page.locator('#ui')).toContainText('載入天氣系統…');
  await expect(page.getByText('載入天氣系統…')).toBeVisible();
  await expect(page.getByText('Loading weather…')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: '載入中 Loading' })).toBeVisible();
  await page.getByRole('button', { name: /語言 Language/u }).click();
  await expect(page.getByRole('button', { name: /語言 Language/u })).toHaveText('English');
});

test('the globe changes the language from the keyboard, on the title screen', async ({ page, play }) => {
  await play.open();
  const globe = page.getByRole('button', { name: /語言 Language/u });
  await globe.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await expect(globe).toBeFocused();
  await expect(globe).toHaveText('廣東話');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '開始' })).toBeVisible();
  expect(await audit(page)).toEqual([]);
});

test('a new graphics setting reloads the page and puts you back where you were', async ({ page, play }) => {
  const look = () =>
    page.evaluate(() => {
      const { game } = window;
      const { x, z } = game.player.position;
      const { mission, step, phase, health, heat, gun, loaded } = game.stats();
      return {
        place: [Math.round(x), Math.round(z), game.player.vehicle?.kind ?? null],
        kept: { mission, step, health: Math.round(health), heat: Math.round(heat), gun, loaded },
        phase,
        minutes: Math.floor(game.world.sky.minutes),
      };
    });
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(0);
  await page.evaluate(() => {
    window.game.director.signal({ type: 'entered', vehicle: 'scooter' });
  });
  await play.skipScenes();
  await page.evaluate(() => {
    const { game, flow } = window;
    const car = game.vehicleRegistry.spawn('taxi', 17, 56, -59, 1, true);
    game.player.teleport(17, 56, -59);
    game.board(car);
    window.game.world.sky.minutes = 1300;
    game.combat.give('pistol', 30);
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
    flow.send({ type: 'PAUSE' });
  });
  const before = await look();
  await page.getByRole('tab', { name: '設定' }).click();
  const again = page.waitForEvent('load');
  await page.getByRole('radio', { name: '低' }).click();
  await again;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  await expect(page.getByRole('dialog', { name: '暫停' })).toBeVisible();
  const after = await look();
  expect(after).toEqual(before);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  await page.getByRole('button', { name: '繼續' }).click();
  expect(await play.run(0.3)).toMatchObject({ phase: 'playing', mode: 'vehicle' });
});

test('the desktop guide has the horn and the weapon keys at the wheel, and grenades only on foot', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const guide = page.getByLabel('按鍵', { exact: true });
  await page.evaluate(() => {
    window.game.combat.give('pistol', 40);
    window.game.combat.give('grenade', 2);
  });
  await play.run(0.1);
  await expect(guide).toContainText('B掟手榴彈');
  await expect(guide).not.toContainText('響咹');
  await page.evaluate(() => {
    const { vehicleRegistry, player } = window.game;
    const { x, y, z } = player.position;
    player.board(vehicleRegistry.spawn('taxi', x, y, z, 0, true));
  });
  await play.run(0.1);
  await expect(guide).toContainText('H響咹');
  await expect(guide).toContainText('開槍');
  await expect(guide).not.toContainText('入彈');
  await expect(guide).not.toContainText('掟手榴彈');
});
