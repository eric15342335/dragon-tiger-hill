/** Throwing cash at the officers after you. */
import { expect, type Play, test } from './play';

/** On the forecourt with this much in your pocket. */
const ready = async (play: Play, cash: number) => {
  await play.speak('yue-HK', cash);
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.page.evaluate(() => {
    window.game.player.teleport(1.5, 55.3, -61, 0);
    window.game.rig.snap(window.game.player.position, 0);
  });
  await play.run(0.5);
};
/** What the save says you have. */
const saved = (play: Play) =>
  play.page.evaluate((): number => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '{}').state.save.cash);
/**
 * Raises the signal with fresh officers, stands them around you, watches for `before` seconds, throws, and watches them
 * pick it up. Nobody who sees it is the honest one.
 */
const throwAt = (play: Play, points: number, before: number) =>
  play.page.evaluate(
    ([heat, watch]) => {
      const { game } = window;
      const { police, player } = game;
      police.clear();
      game['heat'](heat);
      // some would otherwise wait for a patrol car, which cannot get up here
      for (let i = 0; i < 300 && police.guards.length < 4; i++) {
        police['addGuard'](player.position);
        game.tick(1 / 30);
      }
      const { x, y, z } = player.position;
      for (const [i, g] of police.guards.entries())
        g.agent.teleport({ x: x + Math.sin(i * 1.5) * 6, y, z: z + Math.cos(i * 1.5) * 6 });
      let shots = 0;
      const answer = police.onShot;
      police.onShot = (s) => {
        shots += 1;
        answer(s);
      };
      for (let i = 0; i < watch * 30; i++) game.tick(1 / 30);
      const armed = shots;
      const was = { level: game.stats().level, officers: police.guards.length };
      const read = game.input.read.bind(game.input);
      game.input.read = (riding) => {
        const i = read(riding);
        i.pressed.bribe = true;
        return i;
      };
      const random = Math.random;
      Math.random = () => 0.5;
      game.tick(1 / 30);
      Math.random = random;
      game.input.read = read;
      shots = 0;
      let held = false;
      for (let i = 0; i < 5.5 * 30; i++) {
        game.tick(1 / 30);
        held ||= police.nearest < Infinity;
      }
      const busy = { shots, held };
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
      police.onShot = answer;
      return { armed, was, busy, level: game.stats().level };
    },
    [points, before] as const,
  );

test('officers who are paid look away, and the signal drops a step', async ({ play }) => {
  await ready(play, 5000);
  expect(await saved(play)).toBe(5000);
  const paid = await throwAt(play, 54, 4);
  expect(paid.armed).toBeGreaterThan(0);
  expect(paid.was).toEqual({ level: 3, officers: 4 });
  expect(paid.busy).toEqual({ shots: 0, held: false });
  expect(paid.level).toBe(2);
  expect(await saved(play)).toBe(4200);
  // a second wad straight after stays in your pocket
  const again = await play.page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const i = read(riding);
      i.pressed.bribe = true;
      return i;
    };
    game.tick(1 / 30);
    game.input.read = read;
    return { cash: game.businesses.cash, wait: game.police.wait };
  });
  expect(again.wait).toBeGreaterThan(0);
  expect(again.cash).toBe(4200);
  // at No. 10 nobody takes it
  const storm = await throwAt(play, 95, 0);
  expect(storm.level).toBe(5);
  expect(await saved(play)).toBe(4200);
});

test('a wad you cannot afford is not thrown', async ({ play }) => {
  await ready(play, 50);
  // the officers get you in the end, and that costs money too
  await play.page.evaluate(() => {
    window.game['fall'] = () => undefined;
  });
  const poor = await throwAt(play, 24, 0);
  expect(poor.level).toBe(1);
  expect(await saved(play)).toBe(50);
});

test('an officer who is gone before getting to the money was not paid', async ({ play }) => {
  await ready(play, 5000);
  const level = await play.page.evaluate(() => {
    const { game } = window;
    const { police, player } = game;
    game['heat'](30);
    for (let i = 0; i < 300 && !police.guards.length; i++) game.tick(1 / 30);
    police.guards.length = 1;
    const { x, y, z } = player.position;
    police.guards[0].agent.teleport({ x: x + 10, y, z });
    game.tick(1 / 30);
    const how = police.bribe(player.position, 0.5);
    police.guards.length = 0;
    police['addGuard'] = () => undefined;
    for (let i = 0; i < 6.5 * 30; i++) game.tick(1 / 30);
    return { how, level: game.stats().level };
  });
  expect(level).toEqual({ how: 'taken', level: 2 });
});
