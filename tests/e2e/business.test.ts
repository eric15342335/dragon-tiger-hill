/** The invented counters: buying rounds, being patched up, and taking a till. */
import { expect, inOrder, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.speak('en-HK', 1000);
  await play.open();
  await play.start();
  await play.skipScenes();
};
const purse = (page: Play['page']) =>
  page.evaluate(() => ({ cash: window.game.businesses.cash, ...window.game.stats() }));

test('every counter stands on a pavement that can be walked to', async ({ play }) => {
  await ready(play);
  await inOrder(['dealer', 'clinic', 'claypot', 'exchange', 'mahjong', 'pawn'], async (id) => {
    expect(await play.visit(id), id).toBe(true);
  });
});

test('the dealer sells rounds from a menu', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    window.game.combat.give('pistol', 12);
  });
  await play.visit('dealer');
  await play.press('enter');
  await expect(page.getByRole('heading', { name: /Uncle Ha/u })).toBeVisible();
  await play.press('enter');
  const after = await purse(page);
  expect(after.cash).toBe(950);
  await page.getByRole('button', { name: 'Pistol rounds' }).click();
  expect((await purse(page)).cash).toBe(900);
  await expect(page.getByText(/Picked up \d+ rounds/u)).toBeVisible();
  await play.press('kick');
  await expect(page.getByRole('heading', { name: /Uncle Ha/u })).toBeHidden();
});

test('the Tec-9 takes pistol rounds and shoots once per press', async ({ page, play }) => {
  await ready(play);
  await play.visit('dealer');
  await play.press('enter');
  const menu = page.getByRole('region', { name: /Uncle Ha/u });
  await menu.getByRole('button', { name: /Tec-9.*\$450/u }).click();
  expect((await purse(page)).cash).toBe(550);
  await menu.getByRole('button', { name: /Tec-9 rounds.*12.*\$50/u }).click();
  await play.press('kick');
  expect(await purse(page)).toMatchObject({ cash: 500, gun: 'tec9', loaded: 18 });
  await expect(page.getByText('Tec-9', { exact: true })).toBeVisible();
  await page.keyboard.down('KeyJ');
  expect((await play.run(0.6)).loaded).toBe(17);
  await page.keyboard.up('KeyJ');
  await play.run(0.1);
  await page.keyboard.down('KeyJ');
  expect((await play.run(0.2)).loaded).toBe(16);
  await page.keyboard.up('KeyJ');
  await page.keyboard.down('KeyR');
  await play.run(0.1);
  await page.keyboard.up('KeyR');
  expect((await play.run(1.8)).loaded).toBe(16);
  expect((await play.run(0.2)).loaded).toBe(18);
  const arms = await page.evaluate(() => window.game.combat.arms);
  expect(arms.loaded).toEqual({ tec9: 18 });
  expect(arms.spare).toEqual({ pistol: 28 });
});

test('a menu frees the mouse to click with, and leaving takes it back', async ({ page, play }) => {
  const held = () => page.evaluate(() => document.pointerLockElement !== null);
  await ready(play);
  await expect.poll(held).toBe(true);
  await play.visit('dealer');
  await play.press('enter');
  await expect.poll(held).toBe(false);
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('heading', { name: /Uncle Ha/u })).toBeHidden();
  await expect.poll(held).toBe(true);
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
});

test('a late report about the mouse does not pause the game', async ({ page, play }) => {
  await ready(play);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  await page.evaluate(() => {
    const { input } = window.game;
    input.release();
    input.capture();
    // the report of the mouse being taken turns up only now, while the browser still says it is held
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.body });
    document.dispatchEvent(new Event('pointerlockchange'));
    Reflect.deleteProperty(document, 'pointerLockElement');
  });
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)));
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
});

test('the clinic heals for money', async ({ page, play }) => {
  await ready(play);
  await play.visit('clinic');
  await page.evaluate(() => {
    window.game['harm'](60);
  });
  await play.press('enter');
  await play.press('enter');
  expect(await purse(page)).toMatchObject({ cash: 880, health: 100 });
});

test('clinic pills extend the same effect, pause with play, and cost health once at the end', async ({
  page,
  play,
}) => {
  const picture = () =>
    page.locator('#stage canvas').evaluate((el) => {
      const { animationName, animationDelay, transform, filter } = getComputedStyle(el);
      return { animationName, animationDelay, transform, filter, trip: el.style.getPropertyValue('--trip') };
    });
  await ready(play);
  const sober = await picture();
  expect(sober).toMatchObject({ animationName: 'none', transform: 'none', filter: 'none', trip: '' });
  await play.visit('clinic');
  await play.press('enter');
  await page.keyboard.down('KeyS');
  await play.run(0.1);
  await page.keyboard.up('KeyS');
  await page.keyboard.press('KeyE');
  await play.run(10);
  expect((await purse(page)).cash).toBe(700);
  const swimming = await picture();
  expect(swimming).toMatchObject({ animationName: 'swim', trip: '1' });
  expect(swimming.transform).not.toBe('none');
  expect(swimming.filter).toContain('hue-rotate');

  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await play.run(40);
  expect(await picture()).toEqual(sober);
  await page.evaluate(() => {
    window.flow.send({ type: 'RESUME' });
  });
  await play.run(0.1);
  expect((await picture()).trip).toBe('1');

  const pill = page.getByRole('button', { name: 'Ecstasy pill' });
  const left = () => page.evaluate(() => window.game.trip);
  const remaining = await left();
  await expect(pill).toBeEnabled();
  await pill.click();
  expect(await left()).toBeCloseTo(remaining + 30);
  await pill.click();
  expect(await left()).toBeCloseTo(remaining + 60);
  await expect(pill).toBeDisabled();
  await pill.click({ force: true });
  expect((await purse(page)).cash).toBe(100);
  expect(await left()).toBeCloseTo(remaining + 60);
  await play.press('kick');
  expect(await picture()).toMatchObject({ animationName: 'swim', trip: '1' });
  expect((await play.run(60)).health).toBe(100);
  expect((await picture()).trip).toBe('1');
  expect((await play.run(18)).health).toBe(100);
  expect((await play.run(2.5)).health).toBe(80);
  await expect(page.getByText('The pill has worn off')).toBeVisible();
  expect(await picture()).toEqual(sober);
  expect((await play.run(40)).health).toBe(80);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test('without camera shake, or with reduced motion, a pill only tints the picture', async ({ page, play }) => {
    await ready(play);
    await play.visit('clinic');
    await play.press('enter');
    const pill = page.getByRole('button', { name: 'Ecstasy pill' });
    await pill.tap();
    await pill.tap();
    expect((await purse(page)).cash).toBe(400);
    await page.getByRole('button', { name: 'Leave' }).tap();
    await play.run(1);
    const canvas = page.locator('#stage canvas');
    const tinted = async () => {
      await expect(canvas).toHaveCSS('animation-name', 'none');
      await expect(canvas).toHaveCSS('transform', 'none');
      await expect(canvas).toHaveCSS('filter', 'sepia(0.4)');
    };
    await expect(canvas).toHaveCSS('animation-name', 'swim');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await tinted();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(canvas).toHaveCSS('animation-name', 'swim');
    await page.evaluate(() => {
      window.flow.send({ type: 'PAUSE' });
    });
    await page.getByRole('tab', { name: 'Options' }).tap();
    await page.getByRole('switch', { name: 'Shake the camera on impact' }).tap();
    await page.evaluate(() => {
      window.flow.send({ type: 'RESUME' });
    });
    await play.run(0.1);
    await tinted();
  });
});

test('rest mends you only so far, and the clinic or a new chapter does the rest', async ({ page, play }) => {
  await ready(play);
  await play.visit('clinic');
  await page.evaluate(() => {
    window.game['harm'](60);
  });
  expect((await play.run(70)).health).toBe(80);
  await play.press('enter');
  await play.press('enter');
  expect(await purse(page)).toMatchObject({ cash: 880, health: 100 });
  await play.press('kick');
  await page.evaluate(() => {
    window.game['harm'](5);
  });
  expect((await play.run(20)).health, 'nothing above the limit is taken away').toBe(95);
  await play.chapter(1);
  expect((await play.run(0.1)).health).toBe(100);
});

test("Esc closes a counter's menu, and a paused game shows none", async ({ page, play }) => {
  await ready(play);
  await play.visit('clinic');
  await play.press('enter');
  const menu = page.getByRole('region', { name: /Ping On/u });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await play.run(0.1)).toMatchObject({ phase: 'playing' });
  await expect(menu).toBeHidden();
  await play.press('enter');
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await expect(menu).toBeHidden();
});

test('each counter lists its own goods, and greys out what you can no longer pay for', async ({ page, play }) => {
  await ready(play);
  await play.visit('clinic');
  await play.press('enter');
  await expect(page.getByRole('heading', { name: /Ping On/u })).toBeVisible();
  await play.press('kick');
  await play.visit('dealer');
  await play.press('enter');
  const goods = page.getByRole('region', { name: /Uncle Ha/u }).getByRole('listitem');
  await expect(goods).toHaveCount(11);
  const pistol = goods.first().getByRole('button');
  await pistol.click();
  await expect(pistol).toHaveText(/rounds/u);
  await goods.nth(1).getByRole('button').click();
  await expect(goods.last().getByRole('button')).toHaveAttribute('aria-disabled', 'true');
});

test('armour from the dealer takes most of a bullet, but not a fall', async ({ page, play }) => {
  await ready(play);
  await play.visit('dealer');
  await play.press('enter');
  const vest = page.getByRole('button', { name: /Body armour/u });
  await vest.click();
  await expect(vest).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Body armour 100%')).toBeAttached();
  expect((await purse(page)).cash).toBe(500);
  await play.press('kick');
  const hurt = (amount: number, worn?: number) =>
    page.evaluate(
      ([n, w]) => {
        window.game['harm'](n, w);
      },
      [amount, worn] as const,
    );
  await hurt(30);
  expect((await purse(page)).health).toBe(94);
  await expect(page.getByText('Body armour 76%')).toBeAttached();
  await hurt(7, 0);
  expect((await purse(page)).health).toBe(87);
  const kept = await page.evaluate(() => localStorage.getItem('dragon-tiger-hill'));
  expect(kept, 'what is left goes into the save').toContain('"armour":76');
  await hurt(100);
  expect((await purse(page)).health).toBe(63);
  await expect(page.getByText(/Body armour \d/u)).toHaveCount(0);
});

test('holding the use key at a counter takes the till, once', async ({ page, play }) => {
  await ready(play);
  await play.visit('pawn');
  // a car within reach is not what the key is for here, until the shop has been robbed
  await page.evaluate(() => {
    const { player, vehicleRegistry } = window.game;
    const { x, y, z } = player.position;
    vehicleRegistry.spawn('sedan', x, y + 0.2, z - 2.4, Math.PI / 2, true);
  });
  await play.run(0.5);
  await play.press('enter');
  expect((await play.run(0)).mode).toBe('foot');
  const rob = () =>
    page.evaluate(() => {
      const { game } = window;
      const read = game.input.read.bind(game.input);
      game.input.read = (riding) => {
        const i = read(riding);
        i.held.enter = true;
        return i;
      };
      for (let i = 0; i < 120; i++) game.tick(1 / 30);
      game.input.read = read;
    });
  await rob();
  const first = await purse(page);
  expect(first.cash).toBeGreaterThanOrEqual(1860);
  expect(first.heat).toBeGreaterThanOrEqual(30);
  await rob();
  expect((await purse(page)).cash).toBe(first.cash);
  await play.press('enter');
  expect((await play.run(0)).mode).toBe('vehicle');
});

test('each 7-Eleven and Circle K has a till of its own, and one that has been robbed stays empty', async ({
  page,
  play,
}) => {
  await ready(play);
  const branches = await page.evaluate(() =>
    window.game.businesses.places.filter((b) => b.en === '7-Eleven' || b.en === 'Circle K').map((b) => b.id),
  );
  expect(branches.length).toBeGreaterThanOrEqual(4);
  await inOrder(branches, async (id) => {
    expect(await play.visit(id), id).toBe(true);
    await expect(page.getByText(/Hold to rob/u)).toBeVisible();
  });
  const hold = async () => {
    await page.keyboard.down('KeyE');
    await play.run(3.2);
    await page.keyboard.up('KeyE');
    return (await purse(page)).cash;
  };
  const before = (await purse(page)).cash;
  await play.visit(branches[0]);
  const once = await hold();
  expect(once).toBeGreaterThan(before);
  await expect(page.getByText(/Till's empty/u)).toBeVisible();
  expect(await hold()).toBe(once);
  await play.visit(branches[1]);
  expect(await hold()).toBeGreaterThan(once);
});

test('on a short screen the key guide makes way for the use prompt', async ({ page, play }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await ready(play);
  const guide = page.getByLabel('Keys', { exact: true });
  await expect(guide).toBeVisible();
  await play.visit('pawn');
  await expect(page.getByText(/Hold to rob/u)).toBeVisible();
  await expect(guide).toBeHidden();
});

test('the chosen row of the dealer stays in view on a short screen', async ({ page, play }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await ready(play);
  await play.visit('dealer');
  await play.press('enter');
  const last = page.getByRole('listitem').last().getByRole('button');
  await inOrder([...Array(await page.getByRole('listitem').count()).keys()].slice(1), async () => {
    await page.keyboard.down('ArrowDown');
    await play.run(1 / 30);
    await page.keyboard.up('ArrowDown');
    await play.run(1 / 30);
  });
  await expect(last).toHaveAttribute('aria-current', 'true');
  await expect(last).toBeInViewport({ ratio: 0.9 });
});
