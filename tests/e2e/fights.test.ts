/** Police and gang fights, where only the running game can show them. */
import { expect, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
};

test('unarmed officers catch someone jogging, and sprinting gets away', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    /** Runs up and down the forecourt for 25 seconds at signal 1. @returns whether they made an arrest */
    const caught = (sprint: boolean) => {
      game.police.clear();
      game.player.teleport(1.5, 55.3, -62, 0);
      // a calm moment, so that nobody is still searching from the last time
      game['heat'](0);
      game.tick(1 / 30);
      let to = 25.5;
      game.input.read = (riding) => {
        const i = read(riding);
        const { x, z } = game.player.position;
        if (Math.abs(to - x) < 2) to = to === 25.5 ? -22.5 : 25.5;
        const way = Math.atan2(to - x, -62 - z) - game.rig.yaw;
        i.x = Math.sin(way);
        i.y = Math.cos(way);
        i.held.sprint = sprint;
        return i;
      };
      for (let i = 0; i < 750 && game.stats().phase === 'playing'; i++) {
        game['heat'](17);
        game.tick(1 / 30);
      }
      return game.stats().phase === 'down';
    };
    return { sprinting: caught(true), jogging: caught(false) };
  });
  expect(got).toEqual({ sprinting: false, jogging: true });
});

test('from signal 8 officers come on foot for a driver too, and shoot at the car', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(1.5, 55.3, -65, 0);
    const car = game.vehicleRegistry.spawn('taxi', 1.5, 55.6, -65, 0, true);
    game.board(car);
    // patrol cars would knock the taxi about
    game.police['addUnit'] = () => undefined;
    let shots = 0;
    const answer = game.police.onShot;
    game.police.onShot = (s) => {
      shots += Number(s.mark === game.player);
      answer(s);
    };
    const sit = (points: number) => {
      let officers = 0;
      // a calm moment, so that nobody is still searching from the last time
      game['heat'](0);
      game.tick(1 / 30);
      for (let i = 0; i < 450 && game.stats().phase === 'playing'; i++) {
        game['heat'](points);
        game.tick(1 / 30);
        officers = Math.max(officers, game.police.guards.length);
      }
      return { officers, shot: shots > 0, hit: car.health < 100, hurt: game.stats().health < 100 };
    };
    return { three: sit(37), eight: sit(59) };
  });
  expect(got.three).toEqual({ officers: 0, shot: false, hit: false, hurt: false });
  expect(got.eight).toEqual({ officers: 3, shot: true, hit: true, hurt: true });
});

test('an umbrella does not spoil the aim of a boss, who answers at once', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { gunmen, combat } = window.game;
    gunmen.post({ x: 1.5, y: 55.05, z: -61 }, 2, 6, ['pistol'], true);
    return gunmen.standing.flatMap((who) =>
      (['umbrella', 'kick'] as const).map((blow) => {
        Object.assign(who, { seen: 3, wait: 2 });
        combat.batter({ kind: 'gunman', who }, 1, blow);
        return [who.boss, blow, who.seen, who.wait];
      }),
    );
  });
  expect(got).toEqual([
    ['sung', 'umbrella', 3, 0.4],
    ['sung', 'kick', 0, 1.2],
    [null, 'umbrella', 0, 1.2],
    [null, 'kick', 0, 1.2],
  ]);
});

test('eight men wait at the pier, each on the deck and behind something solid', async ({ page, play }) => {
  await ready(play);
  await play.chapter(4);
  const crew = await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.director.doorstep(4);
    game.player.teleport(x, y, z);
    // in place again, and looked at before anybody has moved
    game.director['posted'] = -1;
    game.tick(1 / 30);
    return game.gunmen.standing.map(({ mark }) => {
      const chest = mark.position.clone().setY(mark.position.y + 1);
      const way = game.player.position.clone().setY(chest.y).sub(chest).normalize();
      const wall = game.combat['f'].ballistics.obstacle(chest, way, 4, null);
      return {
        deck: Math.abs(mark.position.y - 3.24) < 0.1,
        covered: wall !== null && wall.distance > 0.3,
        reached: game.navigation.reaches(mark.position, game.player.position),
      };
    });
  });
  expect(crew).toEqual(Array.from({ length: 8 }, () => ({ deck: true, covered: true, reached: true })));
});

test('officers reach the narrow forecourt from outside the camera view', async ({ page, play }) => {
  await ready(play);
  const approaches = await page.evaluate(() => {
    const { player, police, rig, navigation } = window.game;
    return [-Math.PI / 2, Math.PI / 2].map((yaw) => {
      police.clear();
      player.teleport(1.5, 55.3, -65, yaw);
      rig.snap(player.position, yaw);
      // Ten dispatches fit in the four seconds before the search goes cold.
      for (let i = 0; i < 10 && police.guards.length < 3; i++) police['addGuard'](player.position);
      return police.guards.map(({ person }) => ({
        visible: police.watched(person.root.position),
        reachable: navigation.reaches(person.root.position, player.position),
      }));
    });
  });
  for (const officers of approaches) {
    expect(officers).toHaveLength(3);
    for (const officer of officers) expect(officer).toEqual({ visible: false, reachable: true });
  }
});
