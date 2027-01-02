/** Police and gang fights, where only the running game can show them. */
import { expect, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
};

test('holding the trigger for two seconds fires the same burst at every frame rate', async ({ page, play }) => {
  await ready(play);
  const shots = await page.evaluate(() => {
    const { game } = window;
    const { combat } = game;
    combat.give('smg', 30);
    combat.draw('smg');
    const full = combat.arms;
    const intent = game.input.read(false);
    intent.held.fire = true;
    return [30, 60, 144].map((fps) => {
      combat.arms = full;
      for (let i = 0; i < fps * 2; i++) combat.update(1 / fps, intent, false);
      return 30 - (combat.arms.loaded.smg ?? 0);
    });
  });
  expect(shots).toEqual([24, 24, 24]);
});

test('unarmed officers catch someone jogging, and sprinting gets away', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    // the President's car stands in the way of this run, which is about who is faster
    if (game.presidentCar) game.vehicleRegistry.remove(game.presidentCar);
    /** Runs up and down the forecourt at signal 1, for 25 seconds from when an officer first sees you. @returns whether they made an arrest */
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
      let left = 750;
      for (let i = 0; i < 1500 && left > 0 && game.stats().phase === 'playing'; i++) {
        game['heat'](17);
        game.tick(1 / 30);
        if (left < 750 || game.police.guards.some((g) => g.sees)) left--;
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
  expect(got.eight).toEqual({ officers: 4, shot: true, hit: true, hurt: true });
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

test('at signal 1 officers shoot at nobody, not even the gang', async ({ page, play }) => {
  await ready(play);
  const shots = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, police, player } = game;
    player.teleport(98, 55.3, -38, 0);
    const { x, y, z } = player.position;
    gunmen.post({ x: x + 12, y, z }, 2, 2, ['pistol'], false);
    gunmen.onShot = () => undefined;
    // they come for you too, and an arrest would end it
    game['fall'] = () => undefined;
    /** How often officers fire in twenty seconds. */
    const count = (points: number) => {
      let fired = 0;
      police.onShot = () => {
        fired += 1;
      };
      for (let i = 0; i < 600; i++) {
        game['heat'](points);
        if (i === 200) for (const g of police.guards) g.agent.teleport({ x: x + 4, y, z: z + 1 });
        game.tick(1 / 30);
      }
      return fired;
    };
    return { one: count(12), eight: count(60) };
  });
  expect(shots.one).toBe(0);
  expect(shots.eight).toBeGreaterThan(0);
});

test('armed officers shoot a healthy player up close and arrest a weak one, unless they hate you', async ({
  page,
  play,
}) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player } = game;
    player.teleport(98, 55.3, -38, 0);
    const stand = player.position.clone();
    /** Up to seven seconds beside one officer at signal 8. */
    const beside = (hurt: number, killings: number) => {
      game.respawn();
      for (let i = 0; i < 60; i++) game.tick(1 / 30);
      player.teleport(stand.x, stand.y, stand.z, 0);
      let shots = 0;
      police.onShot = () => {
        shots += 1;
      };
      game['harm'](hurt);
      game.killings = killings;
      game.combat.fired = 99;
      for (let i = 0, near = 0; i < 900 && near < 210 && game.stats().phase === 'playing'; i++) {
        game['heat'](60);
        // shots from anybody else are none of your doing
        game.combat.quiet = 0;
        const g = police.guards.at(0);
        police.guards.length = Math.min(1, police.guards.length);
        if (g) {
          near += 1;
          g.agent.teleport({ x: stand.x + 1.2, y: stand.y, z: stand.z });
        }
        game.tick(1 / 30);
      }
      return { shot: shots > 0, held: game.stats().phase === 'down' };
    };
    return { healthy: beside(0, 0), weak: beside(75, 0), hated: beside(75, 9) };
  });
  expect(got).toEqual({
    healthy: { shot: true, held: false },
    weak: { shot: false, held: true },
    hated: { shot: true, held: false },
  });
});

test('an officer runs round a van to get at you, never through it', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player, vehicleRegistry } = game;
    player.teleport(98, 55.3, -38, 0);
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game['heat'](12);
      game.tick(1 / 30);
    }
    const { x, y, z } = player.position;
    const van = vehicleRegistry.spawn('van', x - 4, y, z, 0, true);
    const [g] = police.guards;
    g.agent.teleport({ x: x - 7, y, z });
    // you have only just gone out of sight
    police['lost'] = 0;
    let [inside, nearest] = [0, Infinity];
    for (let i = 0; i < 300 && nearest > 1.9; i++) {
      game['heat'](12);
      game.tick(1 / 30);
      police.guards.length = 1;
      const { along, across } = van.local(g.person.root.position);
      const [w, , l] = van.model.half;
      if (Math.abs(along) < l && Math.abs(across) < w) inside += 1;
      nearest = Math.min(nearest, g.person.root.position.distanceTo(player.position));
    }
    return { inside, reached: nearest <= 1.9 };
  });
  expect(got).toEqual({ inside: 0, reached: true });
});

test('one bullet in the head kills with any gun, and a boss takes three', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { gunmen, combat } = window.game;
    return (['pistol', 'smg', 'rifle', 'sniper'] as const).map((gun) => {
      gunmen.clear();
      gunmen.post({ x: 98, y: 55.05, z: -36 }, 2, 6, ['pistol'], true);
      return gunmen.standing.map((who) => {
        let shots = 0;
        while (who.down < 0 && shots < 20) {
          combat['land'](gun, { kind: 'gunman', who, distance: 60, head: true }, who.person.root.position.clone());
          shots += 1;
        }
        return shots;
      });
    });
  });
  expect(got).toEqual([
    [3, 1],
    [3, 1],
    [3, 1],
    [3, 1],
  ]);
});

test('hitting a wall is nothing to the police, however hard, unless you hit a patrol car', async ({ page, play }) => {
  await ready(play);
  const heat = await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(98, 55.3, -40, 0);
    const car = game.vehicleRegistry.spawn('taxi', 98, 55.6, -40, 0, true);
    game.board(car);
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    const { x, y, z } = car.position;
    const patrol = game.vehicleRegistry.spawn('patrol', x + 3, y, z, 0, true);
    game.police.enlist(patrol).replan = 99;
    /** With a patrol car so many metres from the side of yours. */
    const hit = (hard: number, away: number) => {
      const { position, model } = car;
      patrol.place(position.x + model.half[0] + patrol.model.half[0] + away, position.y, position.z, car.heading);
      car.bump(hard);
      game.tick(1 / 30);
      return game.stats().heat;
    };
    return { apart: [6, 10, 16].map((hard) => hit(hard, 1)), against: hit(6, 0.1) };
  });
  expect(heat).toEqual({ apart: [0, 0, 0], against: 14 });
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

test('officers on foot stay off an elevated road that has no way up', async ({ play, page }) => {
  await ready(play);
  const came = await page.evaluate(() => {
    const { game } = window;
    const { player, police } = game;
    police.onShot = () => undefined;
    const most = (x: number, y: number, z: number) => {
      police.clear();
      player.teleport(x, y, z, 0);
      game['heat'](20);
      let n = 0;
      for (let i = 0; i < 240; i++) {
        game.tick(1 / 30);
        n = Math.max(n, police.guards.length);
      }
      return { n, y: Math.round(player.position.y) };
    };
    // Connaught Road West, and Route 4 above it
    return [most(0, 3.9, -312), most(0, 15.6, -312)];
  });
  expect(came[0].n).toBeGreaterThan(0);
  expect(came[1]).toEqual({ n: 0, y: 15 });
});

test('another patrol car takes over a while after you have raced away from the others', async ({ play, page }) => {
  await ready(play);
  const seen = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, police } = game;
    police.onShot = () => undefined;
    game['heat'](100);
    const near = () => police.units.filter(({ car }) => car.position.distanceTo(player.position) < 150).length;
    const wait = (seconds: number) => {
      for (let i = 0; i < seconds * 30; i++) game.tick(1 / 30);
    };
    const at = (s: number) => {
      const { x, y, z } = streets.onRoad('CRW', s, 0);
      player.teleport(x, y + 0.3, z, 0);
      game.rig.snap(player.position, 0);
    };
    at(300);
    wait(18);
    const before = near();
    // they have only just lost sight of you
    police['lost'] = 0;
    at(620);
    wait(3);
    const soon = near();
    police['lost'] = 0;
    wait(5);
    return { before, soon, after: near(), all: police.units.length };
  });
  expect(seen.before).toBeGreaterThan(2);
  expect(seen.soon).toBe(0);
  expect(seen.after).toBeGreaterThan(0);
  expect(seen.all).toBeLessThanOrEqual(6);
});

test('officers on foot set out from a pavement, some way off and out of view', async ({ play, page }) => {
  await ready(play);
  const starts = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, police, navigation } = game;
    return ['QRW', 'DVR', 'FIR'].flatMap((road) => {
      police.clear();
      const { x, y, z } = streets.onRoad(road, 120, 0);
      player.teleport(x, y + 0.3, z, 0);
      game.rig.snap(player.position, 0);
      for (let i = 0; i < 12 && police.guards.length < 3; i++) police['addGuard'](player.position);
      return police.guards.map(({ person: { root } }) => {
        const paved = navigation.stand(root.position, true);
        return {
          far: root.position.distanceTo(player.position) > 27,
          paved: paved !== null && Math.hypot(paved.x - root.position.x, paved.z - root.position.z) < 0.3,
          seen: police.watched(root.position),
        };
      });
    });
  });
  expect(starts.length).toBeGreaterThan(5);
  for (const s of starts) expect(s).toEqual({ far: true, paved: true, seen: false });
});

test('being run into costs a little health, once a collision', async ({ play, page }) => {
  await ready(play);
  const lost = await page.evaluate(() => {
    const { game } = window;
    const { player, vehicleRegistry } = game;
    return [3, 10].map((speed) => {
      player.teleport(1.5, 55.3, -62, 0);
      for (let i = 0; i < 60; i++) game.tick(1 / 30);
      const { x, y, z } = player.position;
      const car = vehicleRegistry.spawn('patrol', x - 7, y, z, Math.PI / 2, true);
      const before = game.stats().health;
      for (let i = 0; i < 45; i++) {
        if (car.local(player.position).along > car.model.half[2] + 1)
          car.body.setLinvel({ x: speed, y: car.body.linvel().y, z: 0 }, true);
        game.tick(1 / 30);
      }
      vehicleRegistry.remove(car);
      return before - game.stats().health;
    });
  });
  expect(lost[0]).toBe(0);
  expect(lost[1]).toBeGreaterThan(5);
  expect(lost[1]).toBeLessThan(19);
});

test('men keep coming up to the farm in growing waves, and are gone once you jump', async ({ play, page }) => {
  await ready(play);
  await play.chapter(3);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { director, player, gunmen, police } = game;
    game['harm'] = () => undefined;
    police['addGuard'] = () => undefined;
    player.teleport(-205.5, 105.3, -8.7, 0);
    director.run = { step: 3, elapsed: 0, progress: 0, status: 'active' };
    gunmen.clear();
    director['spoken'] = 3;
    director['enter']();
    const wait = (seconds: number) => {
      for (let i = 0; i < seconds * 30; i++) game.tick(1 / 30);
      return gunmen.standing.length;
    };
    const counts = [wait(3), wait(3), wait(14), wait(14), wait(14), wait(14)];
    const near = gunmen.standing.every((g) => Math.abs(g.person.root.position.y - 105) < 3);
    player.teleport(-205.5, 90, -60, 0);
    game.tick(1 / 30);
    return { counts, near, left: gunmen.list.length };
  });
  expect(got.counts[0]).toBe(0);
  expect(got.counts.slice(1)).toEqual([2, 5, 8, 8, 8]);
  expect(got).toMatchObject({ near: true, left: 0 });
});

/** Runs in the page. Nothing is saved until the first change. */
const cash = (): number => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '{}').state?.save.cash ?? 120;

test('rounds you have no gun or room for are worth half their price', async ({ play, page }) => {
  await ready(play);
  const paid = async (gun: 'pistol' | 'smg') => {
    const before = await page.evaluate(cash);
    const smg = await page.evaluate((carried) => {
      const { gunmen, combat, player } = window.game;
      combat.give('pistol', 999);
      gunmen.clear();
      const { x, y, z } = player.position;
      gunmen.post({ x, y, z }, 1, 0.5, [carried], false);
      for (const g of gunmen.standing) gunmen.wound(g, 999);
      for (const g of gunmen.list) g.person.root.position.copy(player.position);
      for (let i = 0; i < 40; i++) window.game.tick(1 / 30);
      return combat.arms.loaded.smg;
    }, gun);
    return { paid: (await page.evaluate(cash)) - before, smg };
  };
  const got = [await paid('pistol'), await paid('smg')];
  // $80 on each of them, and 18 pistol or 45 submachine gun rounds
  expect(got).toEqual([
    { paid: 118, smg: undefined },
    { paid: 155, smg: undefined },
  ]);
});

test('a rocket takes a car or a gunman at once, but a boss only half way', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, combat, gunmen, vehicleRegistry } = game;
    const at = (s: number) => streets.onRoad('CRW', s, -3);
    const [here, there] = [at(100), at(120)];
    const heading = Math.atan2(here.tx, here.tz);
    player.teleport(here.x, here.y + 0.1, here.z, heading);
    const fire = (p: typeof player.position) => {
      const from = player.position.clone().setY(player.position.y + 1.5);
      const dir = p.clone().sub(from).normalize();
      combat.fire.launch(from.addScaledVector(dir, 1), dir);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
    };
    const car = vehicleRegistry.spawn('sedan', there.x, there.y + 0.3, there.z, heading, true);
    for (let i = 0; i < 10; i++) game.tick(1 / 30);
    fire(car.position.clone().setY(car.position.y + 0.8));
    const { burnt } = car;
    vehicleRegistry.remove(car);
    const left = [true, false].map((boss) => {
      gunmen.post({ x: there.x, y: there.y, z: there.z }, 1, 0.5, ['pistol'], boss, 'sung');
      const [man] = gunmen.standing;
      combat.explode(man.person.root.position.clone(), null, false, 'rpg');
      const share = Math.max(0, man.health / man.most);
      gunmen.wound(man, Infinity);
      return share;
    });
    return { burnt, left };
  });
  expect(got.burnt).toBe(true);
  expect(got.left[0]).toBeGreaterThan(0.2);
  expect(got.left[0]).toBeLessThanOrEqual(0.5);
  expect(got.left[1]).toBe(0);
});

test('running against a parked car does not keep officers from arresting you', async ({ play, page }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { player, police, vehicleRegistry } = game;
    player.teleport(1.5, 55.3, -62, 0);
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
    const { x, y, z } = player.position;
    vehicleRegistry.spawn('van', x + 2, y, z, 0, true);
    game['heat'](17);
    for (let i = 0; i < 60 && !police.guards.length; i++) police['addGuard'](player.position);
    police.guards[0].agent.teleport({ x: x - 1, y, z });
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const i = read(riding);
      [i.x, i.y] = [Math.sin(Math.PI / 2 - game.rig.yaw), Math.cos(Math.PI / 2 - game.rig.yaw)];
      i.held.sprint = true;
      return i;
    };
    let t = 0;
    for (; t < 15 && game.stats().phase === 'playing'; t += 1 / 30) game.tick(1 / 30);
    return { t, phase: game.stats().phase };
  });
  expect(got).toMatchObject({ phase: 'down' });
});
