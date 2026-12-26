/** The invented counters: buying rounds, being patched up, and taking a till. */
import { expect, inOrder, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.speak('en-HK', 1000);
  await play.open();
  await play.page.getByRole('button', { name: 'Start' }).click();
  await play.run(0.3);
  await play.skipScenes();
};
const purse = (page: Play['page']) =>
  page.evaluate(() => ({ cash: window.game.businesses.cash, ...window.game.stats() }));

test('every counter stands on a pavement that can be walked to', async ({ play }) => {
  await ready(play);
  await inOrder(['dealer', 'clinic', 'exchange', 'mahjong', 'pawn'], async (id) => {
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
  expect(after.cash).toBe(920);
  await page.getByRole('button', { name: 'Pistol rounds' }).click();
  expect((await purse(page)).cash).toBe(840);
  await expect(page.getByText(/Picked up \d+ rounds/u)).toBeVisible();
  await play.press('kick');
  await expect(page.getByRole('heading', { name: /Uncle Ha/u })).toBeHidden();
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
  expect(await purse(page)).toMatchObject({ cash: 800, health: 100 });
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
  expect(await purse(page)).toMatchObject({ cash: 800, health: 100 });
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
  await expect(goods).toHaveCount(7);
  const pistol = goods.first().getByRole('button');
  await pistol.click();
  await expect(pistol).toHaveText(/rounds/u);
  await expect(goods.nth(1).getByRole('button')).toHaveAttribute('aria-disabled', 'true');
});

test('armour from the dealer takes most of a bullet, but not a fall', async ({ page, play }) => {
  await ready(play);
  await play.visit('dealer');
  await play.press('enter');
  const vest = page.getByRole('button', { name: /Body armour/u });
  await vest.click();
  await expect(vest).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Body armour 100%')).toBeAttached();
  expect((await purse(page)).cash).toBe(200);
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
  await expect(page.getByText('Body armour 68%')).toBeAttached();
  await hurt(7, 0);
  expect((await purse(page)).health).toBe(87);
  const kept = await page.evaluate(() => localStorage.getItem('dragon-tiger-hill'));
  expect(kept, 'what is left goes into the save').toContain('"armour":51');
  await hurt(70);
  expect((await purse(page)).health).toBe(68);
  await expect(page.getByText(/Body armour \d/u)).toHaveCount(0);
});

test('holding the use key at a counter takes the till, once', async ({ page, play }) => {
  await ready(play);
  await play.visit('pawn');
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
