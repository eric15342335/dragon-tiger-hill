/** Everyone can be hurt: bystanders die, officers stay down, and it is paid for in trouble. */
import { roadsNear, ROADS } from '../../src/world/layout';
import { expect, inOrder, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.page.evaluate(() => {
    window.game.player.teleport(1.5, 55.3, -61, 0);
    window.game.rig.snap(window.game.player.position, 0);
  });
  await play.run(3);
};

test('a bystander can be shot dead, and it brings trouble', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { crowd, combat } = game;
    // somebody with open ground to the west, where the player and the camera are about to stand
    const w = crowd.walks.find(({ person }) => {
      const chest = person.root.position.clone().setY(person.root.position.y + 1.2);
      return combat['f'].ballistics.clear(chest, chest.clone().setX(chest.x - 7), 0, null);
    });
    if (!w) throw new Error('Nobody stands in the open');
    const spot = w.person.root.position;
    // nobody is picked out for you here, so the view is laid on them and the trigger pulled, as a player would
    game.player.teleport(spot.x - 3, spot.y, spot.z, Math.PI / 2);
    game.rig.snap(game.player.position, Math.PI / 2);
    const stroll = crowd.update.bind(crowd);
    crowd.update = () => undefined;
    combat.give('pistol', 12);
    combat.draw('pistol');
    const aim = () => {
      const d = spot
        .clone()
        .setY(spot.y + 1.2)
        .sub(game.camera.position);
      void game.rig['controls'].rotateTo(Math.atan2(-d.x, -d.z), Math.acos(-d.y / d.length()), false);
      game.tick(1 / 30);
    };
    for (let i = 0; i < 60; i++) aim();
    const before = game.stats().heat;
    const read = game.input.read.bind(game.input);
    let pull = false;
    game.input.read = (riding) => {
      const intent = read(riding);
      intent.pressed.fire = pull;
      pull = false;
      return intent;
    };
    for (let i = 0; i < 120 && w.health > 0; i++) {
      pull = i % 15 === 0;
      aim();
    }
    game.input.read = read;
    crowd.update = stroll;
    for (let i = 0; i < 90; i++) game.tick(1 / 30);
    return { dead: w.dead > 0, still: crowd.walks.includes(w), heat: game.stats().heat - before };
  });
  expect(got.dead).toBe(true);
  expect(got.still).toBe(true);
  expect(got.heat).toBeGreaterThan(30);
});

test('a bystander you killed has a little cash on them, once, and one you did not kill has none', async ({
  page,
  play,
}) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { crowd, combat, player } = game;
    const earned = (mine: boolean) => {
      const w = crowd.walks.find((o) => o.dead < 0);
      if (!w) throw new Error('Nobody is about');
      const at = w.person.root.position;
      if (mine) combat['land']('sniper', { kind: 'bystander', who: w, distance: 3, head: false }, at.clone());
      else crowd.wound(w, 999);
      const before = game.businesses.cash;
      return [0, 1].map(() => {
        player.teleport(at.x, at.y + 0.3, at.z, 0);
        for (let i = 0; i < 40; i++) game.tick(1 / 30);
        return game.businesses.cash - before;
      });
    };
    return { theirs: earned(false), yours: earned(true) };
  });
  expect(got.theirs).toEqual([0, 0]);
  expect(got.yours[0]).toBeGreaterThanOrEqual(20);
  expect(got.yours[0]).toBeLessThanOrEqual(100);
  expect(got.yours[1]).toBe(got.yours[0]);
});

test('kicks knock a bystander down first, and kill in the end like anything else', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { crowd, player } = game;
    const [w] = crowd.walks;
    const spot = w.person.root.position;
    const before = game.stats().heat;
    let screams = 0;
    // others nearby may cry out as well
    game.audio.scream = (who) => {
      if (who === w.person) screams += 1;
    };
    const read = game.input.read.bind(game.input);
    let press = false;
    game.input.read = (riding) => {
      const intent = read(riding);
      intent.pressed.kick = press;
      press = false;
      return intent;
    };
    const kick = () => {
      player.teleport(spot.x, spot.y, spot.z - 1, 0);
      // on a slope that is a little above the ground, and nobody kicks in mid-air
      do game.tick(1 / 30);
      while (!player.grounded);
      press = true;
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
    };
    kick();
    const first = { alive: w.dead < 0, down: w.down > 0 };
    let kicks = 1;
    for (; kicks < 10 && w.dead < 0; kicks++) kick();
    return { first, kicks, purse: w.purse, screams, heat: game.stats().heat - before };
  });
  expect(got).toMatchObject({ first: { alive: true, down: true }, kicks: 4, screams: 4 });
  expect(got.heat).toBeGreaterThan(30);
});

test('only your own vehicle about to run them over, or a knock, makes people scream, from where they are', async ({
  page,
  play,
}) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const [w] = game.crowd.walks;
    const asked: boolean[] = [];
    game.audio.scream = (who, _female, _near, hurt) => {
      if (who === w.person) asked.push(hurt);
    };
    const car = game.vehicleRegistry.all.values().next().value;
    if (!car) throw new Error('No vehicle');
    // a simulated car coming at them, first from a few metres off and then already upon them
    const meet = (away: number, speed: number, yours: boolean) => {
      const p = w.agent.position();
      const { x, z } = car.forward;
      const threat: typeof car = Object.create(car, {
        position: { value: { x: p.x - x * away, y: p.y, z: p.z - z * away } },
        forward: { value: car.forward },
        speed: { value: speed },
        simulated: { value: true },
      });
      w.scared = 0;
      w.down = 0;
      game.crowd['step'](w, 1 / 30, p, [threat], yours ? threat : null, 0, 0);
    };
    const ahead = car.model.half[2] + 2;
    meet(ahead, 12, false);
    meet(ahead, 7, true);
    const calm = asked.length;
    meet(ahead, 12, true);
    meet(0, 7, false);
    const pans: number[] = [];
    game.audio.scream = (_who, _female, _near, _hurt, pan = 0) => pans.push(pan);
    const { matrixWorld, position } = game.camera;
    for (const way of [-10, 10]) {
      w.person.root.position.setFromMatrixColumn(matrixWorld, 0).multiplyScalar(way).add(position);
      game.crowd.onCry(w, true);
    }
    return { calm, asked, pans };
  });
  expect(got).toMatchObject({ calm: 0, asked: [false, true] });
  expect(got.pans[0]).toBeCloseTo(-1);
  expect(got.pans[1]).toBeCloseTo(1);
});

test('the umbrella beats a gunman without a shot, and leaves a story character alone', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { combat, gunmen, player } = game;
    gunmen.onShot = () => undefined;
    combat.draw('umbrella');
    const read = game.input.read.bind(game.input);
    const swing = () => {
      let press = true;
      game.input.read = (riding) => {
        const intent = read(riding);
        intent.pressed.fire = press;
        press = false;
        return intent;
      };
      for (let i = 0; i < 18; i++) game.tick(1 / 30);
      game.input.read = read;
    };
    const { x, y, z } = player.position;
    gunmen.post({ x, y, z: z + 2 }, 1, 0.5, ['pistol'], false);
    const [g] = gunmen.list;
    const before = game.stats().heat;
    let blows = 0;
    for (; blows < 9 && g.down < 0; blows++) {
      const p = g.person.root.position;
      player.teleport(p.x, p.y, p.z - 1.6, 0);
      game.rig.snap(player.position, 0);
      swing();
    }
    const quiet = game.stats().heat <= before;
    gunmen.clear();
    const [friend] = game['extras'];
    const p = friend.root.position;
    player.teleport(p.x, p.y, p.z - 1.3, 0);
    game.rig.snap(player.position, 0);
    for (let i = 0; i < 5; i++) swing();
    return { blows, quiet, friend: friend['current'] };
  });
  expect(got).toMatchObject({ blows: 3, quiet: true });
  expect(got.friend).not.toMatch(/fall/u);
});

test('an officer you keep kicking dies, and stays knocked down until then', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player } = game;
    police.onShot = () => undefined;
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    const [g] = police.guards;
    const read = game.input.read.bind(game.input);
    let kicks = 0;
    for (; kicks < 12 && g.dead < 0; kicks++) {
      const { x, y, z } = g.person.root.position;
      player.teleport(x, y, z - 1, 0);
      // onto the ground first, and whoever came along since would take the kick
      for (let i = 0; i < 6; i++) game.tick(1 / 30);
      police.guards.length = 1;
      game.input.read = (riding) => {
        const intent = read(riding);
        intent.pressed.kick = true;
        return intent;
      };
      game.tick(1 / 30);
      game.input.read = read;
      if (g.down <= 0) throw new Error('still standing');
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
    }
    return { kicks, dead: g.dead >= 0, down: g.down > 100 };
  });
  expect(got).toEqual({ kicks: 7, dead: true, down: true });
});

test('an officer who dies stays down', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police } = game;
    police.onShot = () => undefined;
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    const [g] = police.guards;
    const killed = police.wound(g, 100);
    for (let i = 0; i < 600; i++) game.tick(1 / 30);
    const before = game.businesses.cash;
    const { x, y, z } = g.person.root.position;
    game.player.teleport(x, y + 0.3, z, 0);
    for (let i = 0; i < 40; i++) game.tick(1 / 30);
    const paid = game.businesses.cash - before;
    return { killed, down: g.down > 100, there: police.guards.includes(g), again: police.wound(g, 100), paid };
  });
  expect(got).toMatchObject({ killed: true, down: true, there: true, again: false });
  // $20 to $100, and up to $25 for rounds of no use to you
  expect(got.paid).toBeGreaterThanOrEqual(20);
  expect(got.paid).toBeLessThanOrEqual(125);
});

test('blood lies on the ground, and rain washes it away', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { gore } = game;
    const at = game.player.position.clone();
    at.x += 2;
    gore.stain(at, 1);
    /** Seconds until the stain has gone, stepping only the blood. */
    const lasts = (storm: number) => {
      gore.stain(at, 1);
      let t = 0;
      while (t < 200) {
        gore.update(0.5, storm);
        t += 0.5;
        if (gore.lying.every((s) => s.left <= 0)) break;
      }
      return t;
    };
    gore.update(0.5, 0);
    const shown = gore.group.children.some((m) => m.visible);
    return { shown, dry: lasts(0), wet: lasts(1) };
  });
  expect(got.shown).toBe(true);
  expect(got.dry).toBeGreaterThan(60);
  expect(got.wet).toBeLessThan(15);
});

test('a limb that comes off leaves the body and flies on its own', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { crowd, gore } = game;
    const [w] = crowd.walks;
    crowd.wound(w, 999);
    gore.sever(w.person, game.camera.getWorldDirection(game.player.position.clone()), 0);
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    return { scale: w.person.bones.get('armL')?.scale.x, pieces: gore.group.children.filter((m) => m.visible).length };
  });
  expect(got.scale).toBeLessThan(0.01);
  expect(got.pieces).toBeGreaterThanOrEqual(2);
});

/** Presses a button for one frame of `dt` seconds. */
const tap = (play: Play, button: 'grenade' | 'fire' | 'swap', dt = 1 / 30) =>
  play.page.evaluate(
    ([name, step]) => {
      const { game } = window;
      const read = game.input.read.bind(game.input);
      game.input.read = (riding, seconds) => {
        const i = read(riding, seconds);
        i.pressed[name] = true;
        return i;
      };
      game.tick(step);
      game.input.read = read;
    },
    [button, dt] as const,
  );

for (const way of ['grenade', 'fire'] as const)
  test(`a grenade leaves the hand that throws it, by the ${way} button`, async ({ page, play }) => {
    await ready(play);
    await page.evaluate((fire) => {
      const { combat } = window.game;
      combat.give('grenade', 8);
      combat.give('rifle', 24);
      combat.draw(fire ? 'grenade' : 'rifle');
    }, way === 'fire');
    /** One throw at a frame rate: when it lets go, how far from the hand, and what is left in the pocket. */
    const thrown = async (rate: number) => {
      await play.run(2.5);
      await tap(play, way, 1 / rate);
      return page.evaluate((dt) => {
        const { game } = window;
        const { combat, player } = game;
        const count = () => (combat.arms.loaded.grenade ?? 0) + (combat.arms.spare.grenade ?? 0);
        const before = count();
        const early = combat.fire.bombs.length;
        const hand = player.position.clone();
        let seconds = dt;
        while (!combat.fire.bombs.length && seconds < 1) {
          player.person.grasp('R', hand);
          game.tick(dt);
          seconds += dt;
        }
        const [{ mesh, v }] = combat.fire.bombs;
        // back to where it was let go
        const gap = mesh.position.clone().addScaledVector(v, -dt).distanceTo(hand);
        const up = hand.y - player.position.y;
        return { early, seconds, gap, up, spent: before - count() };
      }, 1 / rate);
    };
    await inOrder([30, 60, 144], async (rate) => {
      const got = await thrown(rate);
      expect(got.early).toBe(0);
      expect(got.gap).toBeLessThan(0.02);
      expect(got.up).toBeGreaterThan(1.55);
      expect(got.seconds).toBeGreaterThan(0.21);
      expect(got.seconds).toBeLessThan(0.28);
      expect(got.spent).toBe(1);
    });
  });

test('a throw that is cut short keeps the grenade, and any other spends one', async ({ page, play }) => {
  await ready(play);
  const got: Record<string, { left: number; thrown: number }> = {};
  const cuts = ['nothing', 'pause', 'swap', 'car', 'knock', 'umbrella', 'scene', 'down'] as const;
  await inOrder(cuts, async (how) => {
    await page.evaluate(() => {
      const { game } = window;
      game.player.leave(() => false);
      game.player.teleport(98, 55.3, -36, 0);
      game.player.busy = 0;
      game.combat.arms = { held: null, loaded: {}, spare: {}, wait: 0, reloading: 0, kick: 0 };
      game.combat.give('grenade', 3);
      game.combat.fire.onBoom = () => undefined;
    });
    await play.run(2.5);
    await tap(play, 'grenade');
    await play.run(0.1);
    if (how === 'swap') await tap(play, 'swap');
    got[how] = await page.evaluate((cut) => {
      const { game, flow } = window;
      const { combat, player } = game;
      const { x, y, z } = player.position;
      const run = (frames: number) => {
        for (let i = 0; i < frames; i++) game.tick(1 / 30);
      };
      if (cut === 'pause') flow.send({ type: 'PAUSE' });
      if (cut === 'car') game.board(game.vehicleRegistry.spawn('sedan', x + 5, y + 0.3, z, 0, true));
      if (cut === 'knock') Object.assign(player, { thrown: true, busy: 1 });
      if (cut === 'umbrella') {
        player.teleport(x, y + 9, z);
        Object.assign(player, { mode: 'glide', grounded: false });
      }
      if (cut === 'scene') flow.send({ type: 'SCENE', id: 'intro', lines: 1 });
      if (cut === 'down') flow.send({ type: 'DOWN', how: 'nicked' });
      run(2);
      if (cut === 'pause') flow.send({ type: 'RESUME' });
      if (cut === 'scene') flow.send({ type: 'SKIP' });
      if (cut === 'down') game.respawn();
      let thrown = 0;
      for (let i = 0; i < 20; i++) {
        run(1);
        thrown = Math.max(thrown, combat.fire.bombs.length);
      }
      return { left: (combat.arms.loaded.grenade ?? 0) + (combat.arms.spare.grenade ?? 0), thrown };
    }, how);
  });
  const [spent, kept] = [
    { left: 2, thrown: 1 },
    { left: 3, thrown: 0 },
  ];
  expect(got).toEqual({
    nothing: spent,
    pause: spent,
    swap: spent,
    car: kept,
    knock: kept,
    umbrella: kept,
    scene: kept,
    down: kept,
  });
});

test('a grenade is not thrown through a wall that the hand reaches through', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    game.combat.give('grenade', 2);
    game.rig.snap(game.player.position, 0);
  });
  await tap(play, 'grenade');
  const past = await page.evaluate(() => {
    const { game } = window;
    const { combat, player } = game;
    const { ballistics } = combat['f'];
    // a sheet between the shoulder and where the hand lets go
    const sheet = player.position.z + 0.25;
    ballistics.obstacle = (from, dir, range) => {
      const distance = (sheet - from.z) / dir.z;
      return dir.z !== 0 && distance >= 0 && distance <= range ? { distance, car: null } : null;
    };
    let [most, reach] = [-Infinity, -Infinity];
    for (let i = 0; i < 20; i++) {
      game.tick(1 / 30);
      reach = Math.max(reach, player.person.grasp('R', player.position.clone()).z - sheet);
      for (const { mesh } of combat.fire.bombs) most = Math.max(most, mesh.position.z - sheet);
    }
    return { most, reach };
  });
  expect(past.reach).toBeGreaterThan(0);
  expect(past.most).toBeGreaterThan(-Infinity);
  expect(past.most).toBeLessThan(0);
});

test('a grenade blows up where it lands, and the fire it leaves burns people', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { combat, gunmen, player } = game;
    gunmen.onShot = () => undefined;
    combat.give('grenade', 1);
    const { x, y, z } = player.position;
    gunmen.post({ x: x + 9, y, z }, 1, 0.5, ['pistol'], false);
    const g = gunmen.standing.at(0);
    if (!g) throw new Error('no gunman');
    const at = g.person.root.position.clone();
    combat.fire.throw(at.clone().setY(at.y + 1), at.clone().set(0, 0, 0));
    for (let i = 0; i < 75; i++) game.tick(1 / 30);
    const killed = g.down >= 0;
    const fire = combat.fire.patches.length;
    const before = game.stats().health;
    const [patch] = combat.fire.patches;
    player.teleport(patch.p.x, patch.p.y + 0.1, patch.p.z);
    for (let i = 0; i < 45; i++) game.tick(1 / 30);
    const burnt = before - game.stats().health;
    // out of the fire: no rain comes in time to save anybody who stays in it
    player.teleport(x, y + 0.3, z);
    for (let i = 0; i < 300; i++) game.tick(1 / 30);
    // a car that burnt in it may have gone up since, with a fire of its own
    return { killed, fire, burnt, out: !combat.fire.patches.includes(patch) };
  });
  expect(got.killed).toBe(true);
  expect(got.fire).toBe(1);
  expect(got.burnt).toBeGreaterThan(10);
  expect(got.out).toBe(true);
});

test('a car that goes up is left charred, short of a wheel, on a burnt patch of ground', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    const car = game.vehicleRegistry.spawn('sedan', x + 11, y + 0.3, z, 0, true);
    const paint = car.mesh.material;
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
    car.health = 0;
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    const fire = game.combat['fire'];
    const drawn = fire.blast.group.children.filter((mesh) => mesh.visible).length;
    return {
      charred: car.mesh.material !== paint,
      lost: car.lost,
      // flames stand on the bodywork, not inside it
      over: fire.patches.some((p) => p.over > 1),
      drawn,
    };
  });
  expect(got.charred).toBe(true);
  expect(got.lost).toBeGreaterThanOrEqual(0);
  expect(got.over).toBe(true);
  expect(got.drawn).toBeGreaterThanOrEqual(3);
});

test('you do a quarter more to a vehicle than others do, but not to your own', async ({ page, play }) => {
  await ready(play);
  const lost = await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    const [theirs, yours] = [11, 30].map((off) => game.vehicleRegistry.spawn('sedan', x + off, y + 0.3, z, 0, true));
    game.player.board(yours);
    return [theirs, yours].map((car) => {
      game.combat['land']('pistol', { kind: 'car', who: car, distance: 1 }, car.position.clone());
      return 100 - car.health;
    });
  });
  expect(lost[1]).toBeGreaterThan(0);
  expect(lost[0]).toBeCloseTo(lost[1] * 1.25);
});

test('whoever dies when the car you are in goes up was killed by you', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    const car = game.vehicleRegistry.spawn('sedan', x + 11, y + 0.3, z, 0, true);
    for (let i = 0; i < 20; i++) game.tick(1 / 30);
    const [w] = game.crowd.walks;
    const beside = { x: car.position.x + 2.5, y, z: car.position.z };
    w.agent.teleport(beside);
    w.person.root.position.copy(beside);
    game.player.board(car);
    const before = game.stats().heat;
    car.health = 0;
    game.tick(1 / 30);
    return { dead: w.dead >= 0, heat: game.stats().heat - before };
  });
  expect(got.dead).toBe(true);
  expect(got.heat).toBeGreaterThanOrEqual(29);
});

test('once the search is over an officer walks off the road, and a patrol car does not stop dead', async ({
  page,
  play,
}) => {
  await ready(play);
  // a stretch of road with a pavement beside it
  const road = ROADS.find((r) => r.walk > 1.8 && !r.elevated && r.n > 60);
  if (!road) throw new Error('No road with a pavement');
  const at = { x: road.x[30], y: road.y[30], z: road.z[30], side: road.hw + 2 };
  const aside = { x: at.x - road.tz[30] * at.side, z: at.z + road.tx[30] * at.side };
  const got = await page.evaluate(
    ([start, stand]) => {
      const { game } = window;
      const { police, player } = game;
      player.teleport(stand.x, start.y + 0.3, stand.z, 0);
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
      for (let i = 0; i < 200 && !police.guards.length; i++) police['addGuard'](player.position);
      const [g] = police.guards;
      g.agent.teleport(start);
      // 12 s: at 1.4 m/s on a slant to the nearest pavement, 8 s can end short of the kerb
      for (let i = 0; i < 360; i++) {
        // stay close enough that nobody is taken off the map
        if (police.guards.includes(g)) {
          const q = g.agent.position();
          player.teleport(q.x + 8, q.y + 0.3, q.z, 0);
        }
        game.tick(1 / 30);
      }
      const q = g.agent.position();
      return { x: q.x, y: q.y, z: q.z, heat: game.stats().heat };
    },
    [at, aside] as const,
  );
  const driven = await page.evaluate(
    ([start, heading]) => {
      const { game } = window;
      const { police, player } = game;
      for (let i = 0; i < 400 && !police.units.length; i++) police['addUnit'](player.position);
      const [{ car }] = police.units;
      car.place(start.x, start.y + 0.3, start.z, heading);
      player.teleport(start.x - Math.sin(heading) * 12, start.y + 0.3, start.z - Math.cos(heading) * 12, 0);
      for (let i = 0; i < 150; i++) game.tick(1 / 30);
      return Math.hypot(car.position.x - start.x, car.position.z - start.z);
    },
    [at, Math.atan2(road.tx[30], road.tz[30])] as const,
  );
  expect(driven).toBeGreaterThan(8);
  expect(got.heat).toBe(0);
  expect(Math.hypot(got.x - at.x, got.z - at.z)).toBeGreaterThan(3);
  expect(roadsNear(got.x, got.z, 12).filter((n) => n.d < n.road.hw - 0.3 && Math.abs(n.y - got.y) < 4)).toEqual([]);
});

test('the police take a while to turn up after a train ride', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(-58, 56.3, -22, 0);
    game['heat'](60);
  });
  const force = () => page.evaluate(() => window.game.police.guards.length + window.game.police.units.length);
  // three seconds until anybody comes
  await play.run(6);
  expect(await force()).toBeGreaterThan(0);
  await play.press('enter');
  await page.locator('[data-station="SYP"]').click();
  await page.locator('[data-exit="A"]').click();
  await play.run(6);
  expect(await force()).toBe(0);
  await play.run(6);
  expect(await force()).toBeGreaterThan(0);
});

test('whoever is on the ground can still be shot and run over', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, crowd, combat, player, vehicleRegistry } = game;
    police.onShot = () => undefined;
    const fresh = () => {
      police.clear();
      for (let i = 0; i < 600 && !(police.guards.length && crowd.walks.some((o) => o.dead < 0)); i++) {
        game['heat'](12);
        game.tick(1 / 30);
      }
      const [g] = police.guards;
      const w = crowd.walks.find((o) => o.dead < 0);
      if (!w) throw new Error('nobody about');
      police.guards.length = 1;
      const { x, y, z } = player.position;
      g.agent.teleport({ x: x + 5, y, z });
      w.agent.teleport({ x: x + 5, y, z: z + 2.5 });
      game.tick(1 / 30);
      police.knock(g);
      w.down = 4.6;
      w.person.play('fallA', 1.2, 0.05);
      return { g, w };
    };
    const { g, w } = fresh();
    for (let i = 0; i < 84; i++) game.tick(1 / 30);
    /** Whether a shot this far above the ground meets them. */
    const shot = (who: typeof g | typeof w, height: number) => {
      const from = who.person.root.position.clone();
      from.x -= 3;
      from.y += height;
      const met = combat['meet'](from, from.clone().set(1, 0, 0), 20);
      return met !== null && 'who' in met && met.who === who;
    };
    const shots = [g, w].map((who) => [shot(who, 0.3), shot(who, 1.5)]);
    const next = fresh();
    const car = vehicleRegistry.spawn(
      'sedan',
      player.position.x + 5,
      player.position.y + 0.2,
      player.position.z,
      0,
      true,
    );
    game.board(car);
    const over = [next.g, next.w].map((who) => {
      const at = who.person.root.position;
      car.place(at.x, at.y + 0.2, at.z - 1, 0);
      car.body.setLinvel({ x: 0, y: 0, z: 14 }, true);
      game.tick(1 / 60);
      return who.dead >= 0;
    });
    return { shots, over };
  });
  expect(got).toEqual({
    shots: [
      [true, false],
      [true, false],
    ],
    over: [true, true],
  });
});

test('a fire does nothing more to somebody who has been taken away', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, combat, navigation } = game;
    police.onShot = () => undefined;
    for (let i = 0; i < 300 && !police.guards.length; i++) {
      game['heat'](12);
      game.tick(1 / 30);
    }
    police.guards.length = 1;
    const [g] = police.guards;
    g.health = 8;
    const at = g.person.root.position.clone();
    combat['scorch']({ p: at, radius: 2, left: 1, mine: true, over: 0 });
    const left: unknown[] = [];
    const leave = navigation.leave.bind(navigation);
    navigation.leave = (agent) => {
      left.push(agent);
      leave(agent);
    };
    const burning = g.health;
    police.clear();
    game['heat'](0);
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    return { burning, health: g.health, times: left.filter((a) => a === g.agent).length, heat: game.stats().heat };
  });
  expect(got).toEqual({ burning: 2, health: 2, times: 1, heat: 0 });
});
