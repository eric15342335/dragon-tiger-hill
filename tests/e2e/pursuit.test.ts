import type { Page } from '@playwright/test';

import { expect, type Play, test } from './play';

/** Stands somewhere at signal 10 until it is over. @returns seconds until they first see you, and until they give up */
async function wait(page: Page, play: Play, at: [number, number, number], most: number) {
  await play.open();
  await play.start();
  await play.skipScenes();
  return page.evaluate(
    ([[x, y, z], limit]) => {
      const { game } = window;
      const { police, player } = game;
      player.teleport(x, y, z);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
      for (let i = 0; i < 9; i++) {
        game.risen = 99;
        game.crime('vault');
      }
      const { heat } = game.stats();
      for (let t = 0; t < limit; t += 1 / 30) {
        game.tick(1 / 30);
        const seen = police.guards.some((g) => g.sees) || police.units.some((u) => u.sees);
        if (seen || game.stats().heat < 8) return { heat, seen, t };
      }
      return { heat, seen: false, t: Infinity };
    },
    [at, most] as const,
  );
}

test('the courtyard of King’s College is a safe place to hide, even at signal 10', async ({ page, play }) => {
  const got = await wait(page, play, [147, 37.8, -80], 120);
  expect(got.heat).toBeGreaterThanOrEqual(95);
  expect(got.seen).toBe(false);
  // but you have to stay there for a while
  expect(got.t).toBeGreaterThan(30);
  expect(got.t).toBeLessThan(110);
  // officers on foot keep to the walking map, which has no way in
  const nearest = await page.evaluate(() => {
    const map = window.game.navigation;
    const yard = map.stand({ x: 147, y: 37.8, z: -80 });
    const street = map.stand({ x: 169, y: 38, z: -65 });
    if (!yard || !street) return null;
    const end = map.path(street, yard).at(-1);
    return end ? Math.hypot(end.x - yard.x, end.z - yard.z) : Infinity;
  });
  expect(nearest).toBeGreaterThan(8);
});

for (const [name, at] of [
  ['top', [-193, 40.2, -102]],
  ['middle', [-150, 25.2, -191]],
  ['foot', [-145, 17.2, -231]],
] as const)
  test(`the police find you on the flyover, at the ${name}`, async ({ page, play }) => {
    const got = await wait(page, play, [...at], 70);
    expect(got.seen).toBe(true);
  });

test('one kick gets you free, and a second one makes the officers draw their guns again', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player, combat } = game;
    for (let i = 0; i < 600 && police.guards.length === 0; i++) {
      game.risen = 99;
      game.crime('vault');
      game.tick(1 / 30);
    }
    const [officer] = police.guards;
    const p = player.position;
    officer.person.root.position.set(p.x + 1, p.y, p.z);
    officer.agent.teleport({ x: p.x + 1, y: p.y, z: p.z });
    combat.fired = 99;
    return combat.fired;
  });
  expect(got).toBe(99);
  const quiet = () => page.evaluate(() => window.game.combat.fired);
  await play.press('kick');
  expect(await quiet()).toBeGreaterThan(90);
  await play.run(1);
  await play.press('kick');
  expect(await quiet()).toBeLessThan(3);
});
