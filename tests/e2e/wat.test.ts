/** AP Wat, who comes down to the pier in a storm, and what every boss has: a name over his head and something to leave. */
import type { Page } from '@playwright/test';

import { spoils } from '../../src/logic/economy';
import { expect, test } from './play';

/** Puts a boss five metres in front of you on the open forecourt, who neither moves nor shoots. */
const face = (page: Page, who: 'sung' | 'wat') =>
  page.evaluate((name) => {
    const { game } = window;
    const { gunmen, player, rig } = game;
    gunmen.clear();
    player.teleport(1.5, 55.2, -61, Math.PI / 2);
    rig.snap(player.position, Math.PI / 2);
    gunmen.post({ x: 6.5, y: 55.05, z: -61 }, 1, 0.5, ['pistol'], true, name);
    gunmen['reposition'] = () => undefined;
    gunmen['fire'] = () => undefined;
    for (let i = 0; i < 20; i++) game.tick(1 / 30);
  }, who);

test('AP Wat comes out at the No. 8 signal, talks, fights, and pays once beaten', async ({ page, play }) => {
  await play.speak('yue-HK', 120, 5);
  await play.open();
  await page.getByRole('button', { name: '繼續' }).click();
  await page.evaluate(() => {
    window.game.combat.give('rifle', 200);
    window.game.director['s'].heat(30);
  });
  expect(await play.run(0.2)).toMatchObject({ gunmen: 0 });
  await page.evaluate(() => {
    window.game.director['s'].heat(56);
  });
  expect(await play.run(0.2)).toMatchObject({ gunmen: 6 });
  await expect(page.getByText('AP Wat 一個照開堂', { exact: false }).first()).toBeAttached();

  // close enough to hear him
  await page.evaluate(() => {
    const { game } = window;
    const at = game.wat.boss?.person.root.position;
    const spot = at && game.navigation.wander(at, 12);
    if (!spot) throw new Error('nowhere to stand');
    game.player.teleport(spot.x, spot.y + 0.2, spot.z);
  });
  expect(await play.run(0.2)).toMatchObject({ phase: 'scene' });
  await expect(page.getByText('麥傑，你遲到', { exact: false })).toBeVisible();
  await play.skipScenes();

  // a magazine that would stop anyone else does not stop him, and he shoots back
  const fight = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, wat } = game;
    const { boss } = wat;
    if (!boss) throw new Error('no boss');
    let shots = 0;
    const heard = gunmen.onShot;
    gunmen.onShot = (s) => {
      shots += 1;
      heard(s);
    };
    game['harm'] = () => undefined;
    const cruel = gunmen.wound(boss, 500);
    for (let i = 0; i < 300; i++) game.tick(1 / 30);
    return { cruel, shots, down: gunmen.wound(boss, 100) };
  });
  expect(fight).toMatchObject({ cruel: false, down: true });
  expect(fight.shots).toBeGreaterThan(0);
  await play.run(0.1);
  await expect(page.getByText('AP Wat 肥佬咗').first()).toBeAttached();

  const paid = await page.evaluate(() => {
    const { game } = window;
    const boss = game.gunmen.list.find((g) => g.boss);
    if (!boss) throw new Error('no body');
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
    const { x, y, z } = boss.person.root.position;
    const before = game.stats().phase;
    game.player.teleport(x, y + 0.1, z);
    game.tick(1 / 30);
    return [before, boss.looted, game.wat.stage];
  });
  expect(paid).toEqual(['playing', true, 'gone']);
  expect(await page.evaluate(() => window.game.bundles.get('wat')?.mesh.visible)).toBe(true);
  // and not again before the storm has passed
  expect(await page.evaluate(() => window.game.wat.boss === undefined)).toBe(true);
});

test('nobody hears of AP Wat before the ledger names him', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.director['s'].heat(60);
  });
  expect(await play.run(0.2)).toMatchObject({ gunmen: 0 });
});

test('once the story is over he also comes without a storm, a reload keeps him, and he leaves if left alone', async ({
  page,
  play,
}) => {
  await play.speak('yue-HK', 120, 5);
  await play.open();
  await page.getByRole('button', { name: '繼續' }).click();
  expect(await play.run(1)).toMatchObject({ gunmen: 0, mission: null });
  const wait = await page.evaluate(() => window.game.wat.clock.wait);
  expect(wait).toBeGreaterThan(470);
  expect(wait).toBeLessThan(900);
  await page.evaluate(() => {
    window.game.wat.clock = { wait: 0.5, alone: 0 };
  });
  // looking round, as he only comes where you are not looking
  await page.evaluate(() => {
    const { game } = window;
    for (let i = 0; i < 400 && !game.wat.here; i++) {
      game.rig.snap(game.player.position, i / 20);
      game.tick(1 / 30);
    }
  });
  expect(await play.run(0)).toMatchObject({ gunmen: 6, level: 0 });
  await expect(page.getByText('AP Wat 突擊測驗').first()).toBeAttached();
  const now = () =>
    page.evaluate(() => {
      const { gunmen, wat } = window.game;
      return [wat.stage, wat.place, gunmen.standing.length, gunmen.standing.filter((g) => g.boss === 'wat').length];
    });
  const before = await now();

  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await page.getByRole('tab', { name: '設定' }).click();
  const again = page.waitForEvent('load');
  await page.getByRole('radio', { name: '低' }).click();
  await again;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  await page.getByRole('button', { name: '繼續' }).click();
  await play.run(0.3);
  expect(await now()).toEqual(before);

  const left = await page.evaluate(() => {
    const { game } = window;
    // the far end of the district from all three places
    game.player.teleport(-430, 8.3, -222);
    game.wat.clock = { ...game.wat.clock, alone: 299 };
    for (let i = 0; i < 400 && game.wat.here; i++) {
      game.rig.snap(game.player.position, i / 20);
      game.tick(1 / 30);
    }
    return [game.wat.here, game.gunmen.list.length, game.wat.clock.wait > 470];
  });
  expect(left).toEqual([false, 0, true]);
  await expect(page.getByText('AP Wat 肥佬咗')).toHaveCount(0);
});

test('a boss has his name over his head, until he falls or a wall stands between', async ({ page, play }) => {
  await play.speak('yue-HK', 120, 5);
  await play.open();
  await page.getByRole('button', { name: '繼續' }).click();
  await play.run(0.3);
  // where one tag was last is no obstacle to the next
  await face(page, 'wat');
  await expect(page.locator('[data-boss=wat]')).toHaveCSS('opacity', '1');
  await face(page, 'sung');
  const tag = page.locator('[data-boss=sung]');
  await expect(tag).toHaveText('宋維克');
  await expect(tag).toHaveCSS('opacity', '1');
  await expect(tag).toBeInViewport();
  await expect(page.locator('[data-boss=wat]')).toHaveCSS('opacity', '0');
  // the line of health waits for him to be hurt
  const health = tag.locator('span');
  await expect(health).toBeHidden();
  await page.evaluate(() => {
    const { game } = window;
    game.gunmen.wound(game.gunmen.standing[0], 40);
    game.tick(1 / 30);
  });
  await expect(health).toBeVisible();

  // far off he is named only while the sights are on him
  const stand = (x: number) =>
    page.evaluate((at) => {
      const { game } = window;
      game.player.teleport(at, 55.2, -61, Math.PI / 2);
      game.rig.snap(game.player.position, Math.PI / 2);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
    }, x);
  await stand(-23.5);
  await expect(tag).toHaveCSS('opacity', '0');
  await page.evaluate(() => {
    window.game.combat.give('pistol', 12);
    window.game.combat.draw('pistol');
    window.game.rig.level();
    for (let i = 0; i < 10; i++) window.game.tick(1 / 30);
  });
  await expect(tag).not.toHaveCSS('opacity', '0');
  await stand(1.5);

  await page.evaluate(() => {
    const { game } = window;
    const van = game.vehicleRegistry.spawn('bus', 4.5, 55.3, -61, 0, true);
    van.pinned = true;
    for (let i = 0; i < 10; i++) game.tick(1 / 30);
  });
  await expect(tag).toHaveCSS('opacity', '0');
  await page.evaluate(() => {
    const { game } = window;
    for (const v of game.vehicleRegistry.all.filter(
      (c) => c.kind === 'bus' && c.position.distanceTo(game.player.position) < 9,
    ))
      game.vehicleRegistry.remove(v);
    for (let i = 0; i < 10; i++) game.tick(1 / 30);
  });
  await expect(tag).toHaveCSS('opacity', '1');

  await page.evaluate(() => {
    const { game } = window;
    const [boss] = game.gunmen.standing;
    game.gunmen.wound(boss, 999);
    for (let i = 0; i < 3; i++) game.tick(1 / 30);
  });
  await expect(tag).toHaveCSS('opacity', '0');
});

test('what a boss leaves can be taken once, and pays by the rules', async ({ page, play }) => {
  await play.speak('yue-HK', 120, 5);
  await play.open();
  await page.getByRole('button', { name: '繼續' }).click();
  await play.run(0.3);
  await face(page, 'wat');
  const got = await page.evaluate(() => {
    const { game } = window;
    const { bundles, combat, gunmen, player } = game;
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) game.tick(1 / 30);
    };
    const mesh = bundles.get('wat')?.mesh;
    if (!mesh) throw new Error('no bundle');
    const early = mesh.visible;
    gunmen.wound(gunmen.standing[0], 999);
    run(60);
    const lying = mesh.visible;
    // near it, it lies there however long you take
    for (const b of bundles.values()) b.age = 9999;
    run(5);
    const waits = mesh.visible;
    const before = game.businesses.cash;
    const take = () => {
      player.teleport(mesh.position.x, mesh.position.y + 0.1, mesh.position.z);
      run(5);
      return [game.businesses.cash - before, combat.arms.loaded.sniper, combat.arms.spare.sniper, mesh.visible];
    };
    return { early, lying, waits, first: take(), second: take() };
  });
  expect(got).toMatchObject({ early: false, lying: true, waits: true });
  const [cash, ...rest] = got.first;
  expect(cash).toBeGreaterThanOrEqual(spoils('wat', false, 0).cash);
  // the body beside it may be in reach too
  expect(cash).toBeLessThanOrEqual(spoils('wat', false, 1).cash + 80);
  expect(rest).toEqual([5, 5, false]);
  expect(got.second).toEqual(got.first);
});

test('the umbrella and a kick both hurt AP Wat', async ({ page, play }) => {
  await play.speak('yue-HK', 120, 5);
  await play.open();
  await page.getByRole('button', { name: '繼續' }).click();
  await play.run(0.3);
  await face(page, 'wat');
  const lost = await page.evaluate(() => {
    const { game } = window;
    const { combat, gunmen, player, rig } = game;
    const [boss] = gunmen.standing;
    const read = game.input.read.bind(game.input);
    const hit = (button: 'fire' | 'kick') => {
      const { x, y, z } = boss.person.root.position;
      player.teleport(x - 1.5, y, z, Math.PI / 2);
      rig.snap(player.position, Math.PI / 2);
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
      const before = boss.health;
      let press = true;
      game.input.read = (riding) => {
        const intent = read(riding);
        intent.pressed[button] = press;
        press = false;
        return intent;
      };
      for (let i = 0; i < 18; i++) game.tick(1 / 30);
      game.input.read = read;
      return before - boss.health;
    };
    combat.draw('umbrella');
    return [hit('fire'), hit('kick')];
  });
  expect(lost).toEqual([34, 15]);
});
