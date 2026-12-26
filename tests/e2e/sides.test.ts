/** People who shoot at each other, and whoever else is standing there. None of it is the player's doing. */
import type { Page } from '@playwright/test';

import { expect, type Play, test } from './play';

/** The player out of everybody's sight, with nothing on the record, and the forecourt free for others. */
async function ready(page: Page, play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.player.teleport(-205.518, 105.02, -8.731);
  });
  await play.run(0.5);
}
/** Officers on their round at one end of the forecourt, put there without any crime. */
const officers = (page: Page, count: number) =>
  page.evaluate((n) => {
    const { police, player } = window.game;
    const at = player.position.clone().set(-12.5, 55.05, -61);
    for (let i = 0; i < 200 && police.guards.length < n; i++) police['addGuard'](at);
    police['cull'] = () => undefined;
    for (const [i, g] of police.guards.entries()) g.agent.teleport({ x: -12.5, y: 55.05, z: -63 + i * 2 });
    return police.guards.length;
  }, count);

test('officers and the men of AP Wat shoot at each other, and you are not wanted for it', async ({ page, play }) => {
  await ready(page, play);
  expect(await officers(page, 3)).toBe(3);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, police } = game;
    gunmen.post({ x: 7.5, y: 55.05, z: -61 }, 3, 3, ['smg', 'pistol'], true, 'wat');
    const [crew, guards] = [[...gunmen.list], [...police.guards]];
    let drawn = false;
    for (let i = 0; i < 30 * 40; i++) {
      game.tick(1 / 30);
      drawn ||= guards.some((g) => g.person.aim > 0.9);
    }
    return {
      drawn,
      crew: crew.some((g) => g.health < g.most),
      guards: guards.some((g) => g.health < 100),
      wanted: game.stats().heat,
      nearest: police.nearest,
      sighted: gunmen.standing.some((g) => g.sighted),
      health: game.stats().health,
    };
  });
  expect(seen).toMatchObject({ drawn: true, crew: true, guards: true, wanted: 0, sighted: false, health: 100 });
});

test('a bystander in the way of a stray bullet dies of it, and that is no crime of yours', async ({ page, play }) => {
  await ready(page, play);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { crowd, gunmen, navigation } = game;
    const post = { x: 7.5, y: 55.05, z: -61 };
    gunmen.post(post, 1, 0.5, ['pistol'], false);
    const [g] = gunmen.standing;
    game.player.teleport(1.5, 59.3, -48.03);
    for (let i = 0; i < 300 && !crowd.walks.length; i++) game.tick(1 / 30);
    game.player.teleport(-205.518, 105.02, -8.731);
    const [walk] = crowd.walks;
    const at = navigation.stand({ x: -2.5, y: 55.05, z: -61 });
    if (!at) throw new Error('nowhere to stand');
    walk.person.root.position.set(at.x, at.y, at.z);
    const from = walk.person.root.position.clone().set(post.x, at.y + 1.3, at.z);
    const mark = { position: from.clone().setX(-16.5), speed: 0, vehicle: null };
    let shots = 0;
    while (walk.dead < 0 && shots < 9) {
      shots += 1;
      const to = from.clone().setX(-26.5);
      gunmen.onShot({ from: from.clone(), to, hit: false, gun: 'pistol', by: g.person, mark });
    }
    return { shots, dead: walk.dead >= 0, purse: walk.purse ?? false, heat: game.stats().heat };
  });
  expect(seen).toEqual({ shots: 2, dead: true, purse: false, heat: 0 });
});

test('nobody shoots through the back of their own man', async ({ page, play }) => {
  await ready(page, play);
  const clear = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, player } = game;
    player.teleport(-12.5, 55.05, -61);
    gunmen.post({ x: 7.5, y: 55.05, z: -61 }, 2, 0.5, ['pistol'], false);
    const [back, front] = gunmen.standing;
    const fire = (z: number) => {
      const p = player.position;
      back.person.root.position.set(p.x + 20, p.y, p.z);
      front.person.root.position.set(p.x + 10, p.y, p.z + z);
      const how = { gun: 'pistol', seconds: 9, skill: 1, mates: gunmen.standing } as const;
      back.person.root.updateMatrixWorld(true);
      return gunmen['ballistics'].fire(back.person, player, how, gunmen['r']) !== null;
    };
    return { beside: fire(3), between: fire(0) };
  });
  expect(clear).toEqual({ beside: true, between: false });
});
