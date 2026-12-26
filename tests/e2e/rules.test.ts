/** Rules that once broke without anyone noticing, mostly because tests ran at a gentler frame rate than people do. */
import { expect, test } from './play';

test('moves smoothly and hears every key at 144 frames a second', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const { still, jumps } = await page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    const keys = { walk: false, jump: false };
    game.input.read = (riding) => {
      const intent = read(riding);
      if (keys.walk) intent.y = -1;
      if (keys.jump) intent.pressed.jump = true;
      keys.jump = false;
      return intent;
    };
    const frame = () => {
      game.tick(1 / 144);
    };
    game.player.teleport(1.5, 55.3, -65, 0);
    for (let i = 0; i < 144; i++) frame();
    // six presses, each at a different moment between two physics steps
    let count = 0;
    for (let n = 0; n < 6; n++) {
      for (let i = 0; i < 200 + n; i++) frame();
      const { y } = game.player.position;
      keys.jump = true;
      let top = y;
      for (let i = 0; i < 40; i++) {
        frame();
        top = Math.max(top, game.player.position.y);
      }
      if (top > y + 0.5) count += 1;
    }
    for (let i = 0; i < 200; i++) frame();
    keys.walk = true;
    for (let i = 0; i < 100; i++) frame();
    let stuck = 0;
    for (let i = 0; i < 90; i++) {
      const at = game.player.person.root.position.clone();
      frame();
      if (at.distanceTo(game.player.person.root.position) < 0.002) stuck += 1;
    }
    return { still: stuck, jumps: count };
  });
  expect(jumps).toBe(6);
  expect(still).toBe(0);
});

test('an officer who is after you shoots, and the bullet hurts', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player } = game;
    player.teleport(1.5, 55.3, -61, 0);
    const shots = { hit: 0 };
    const deliver = police.onShot;
    police.onShot = (shot) => {
      if (shot.hit) shots.hit += 1;
      deliver(shot);
    };
    for (let i = 0; i < 6; i++) game.crime('gunfire');
    for (let i = 0; i < 3600 && shots.hit === 0; i++) {
      game.tick(1 / 30);
      // near enough to shoot, too far to take hold of you
      const officer = police.guards.find((g) => g.dead < 0);
      if (officer && i % 90 === 0) {
        const { x, y, z } = officer.person.root.position;
        player.teleport(x + 8, y, z, 0);
      }
    }
    return { hits: shots.hit, health: game.stats().health };
  });
  expect(got.hits).toBeGreaterThan(0);
  expect(got.health).toBeLessThan(100);
});

test('ramming a car raises the signal', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const points = await page.evaluate(() => {
    const { game } = window;
    const { player, vehicleRegistry } = game;
    const car = vehicleRegistry.all.find((c) => c.simulated);
    if (!car) throw new Error('no parked vehicle');
    const { x, y, z } = car.beside({ along: 0, across: 2.5 }, car.position.y);
    vehicleRegistry.spawn('sedan', x, y, z, car.heading, true);
    player.board(car);
    const sync = vehicleRegistry.sync.bind(vehicleRegistry);
    vehicleRegistry.sync = (...args) => {
      sync(...args);
      car.impact = 7;
    };
    for (let i = 0; i < 10; i++) game.tick(1 / 60);
    return game.stats().heat;
  });
  expect(points).toBeGreaterThan(8);
});

test('nothing can interrupt the fade back to a checkpoint', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(2);
  const status = await page.evaluate(() => {
    const { game } = window;
    const { director, player } = game;
    const read = game.input.read.bind(game.input);
    const at = director.doorstep(3);
    player.teleport(at.x, at.y + 0.2, at.z);
    for (let i = 0; i < 10; i++) game.tick(1 / 30);
    director.signal({ type: 'fail', reason: 'time' });
    game.input.read = (riding) => {
      const intent = read(riding);
      intent.pressed.enter = true;
      return intent;
    };
    game.tick(1 / 30);
    game.input.read = read;
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    return director.run?.status;
  });
  expect(status).toBe('active');
});

test('a scooter gets back onto a pavement, and keeps both tyres on a hill', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const { across, worst } = await page.evaluate(() => {
    const { game } = window;
    const { vehicleRegistry, navigation, player } = game;
    const scooter = vehicleRegistry.spawn('scooter', 56, 9.2, -222.5, Math.PI / 2, true);
    player.board(scooter);
    const step = vehicleRegistry.step.bind(vehicleRegistry);
    const hands = { throttle: 0, steer: 0, handbrake: true };
    vehicleRegistry.step = (dt, wet) => {
      step(dt, wet, new Map([[scooter, hands]]));
    };
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) game.tick(1 / 60);
    };
    // out of the gap north of the new Water Street frontage
    run(40);
    Object.assign(hands, { throttle: 0.5, handbrake: false });
    run(180);
    const { x } = scooter.position;
    // and slowly up the steep part of the street itself
    scooter.place(67, 6, -232, 0.34);
    Object.assign(hands, { throttle: 0.4 });
    run(60);
    let most = 0;
    for (let i = 0; i < 60; i++) {
      run(1);
      for (const w of scooter.model.wheels) {
        const sole = scooter.position.clone().set(w.x, scooter.sole, w.z);
        sole.applyQuaternion(scooter.rotation).add(scooter.position);
        most = Math.max(most, Math.abs(sole.y - navigation.floor(sole)));
      }
    }
    return { across: x, worst: most };
  });
  expect(across).toBeGreaterThan(68);
  expect(worst).toBeLessThan(0.05);
});

test('settings from an old or broken version are put right', async ({ page, play }) => {
  await page.addInitScript(() => {
    const settings = { tier: 'epic', music: 'loud', effects: 9, locale: 'fr', shake: false };
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { settings }, version: 0 }));
  });
  await play.open();
  await play.start();
  expect(await play.run(0.2)).toMatchObject({ phase: 'scene' });
  await play.skipScenes();
  // any change writes all of them back, as the game holds them
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: /幀率/u }).click();
  const settings = await page.evaluate(() => {
    const kept: unknown = JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? 'null');
    return kept;
  });
  // what was broken is back at its default, and the one good choice is kept
  expect(settings).toMatchObject({
    state: { settings: { tier: 'auto', music: 0.6, effects: 0.8, locale: 'yue-HK', shake: false, stats: false } },
  });
});

test('a car that is cleared away leaves no shape behind in the physics', async ({ page, play }) => {
  await play.open();
  await play.start();
  const left = await page.evaluate(() => {
    const { game } = window;
    const { colliders } = game.physics;
    const car = game.vehicleRegistry.spawn('taxi', 17, 56, -59, 1, true);
    const parked = colliders.len();
    game.vehicleRegistry.remove(car);
    game.physics.step();
    return { gone: parked - colliders.len(), stale: colliders.len() - colliders.raw.len() };
  });
  expect(left.gone).toBeGreaterThan(0);
  expect(left.stale).toBe(0);
});

test('the right button aims while the left one shoots', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.combat.give('smg', 60);
    window.game.input.capture();
  });
  await page.waitForFunction(() => document.pointerLockElement !== null);
  const held = () =>
    page.evaluate(() => {
      const { fire, aim } = window.game.input.read(false).held;
      return { fire, aim };
    });
  await page.mouse.down({ button: 'right' });
  expect(await held()).toEqual({ fire: false, aim: true });
  await page.mouse.down({ button: 'left' });
  expect(await held()).toEqual({ fire: true, aim: true });
  await page.mouse.up({ button: 'left' });
  expect(await held()).toEqual({ fire: false, aim: true });
  await page.mouse.up({ button: 'right' });
  expect(await held()).toEqual({ fire: false, aim: false });
});

test('a crew that finds no room is not counted as beaten', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const { before, after } = await page.evaluate(() => {
    const { game, flow } = window;
    const enter = game.navigation.enter.bind(game.navigation);
    game.navigation.enter = () => null;
    game.director.start(4);
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        if (game.stats().phase === 'scene') flow.send({ type: 'SKIP' });
        game.tick(1 / 30);
      }
      return { step: game.director.run?.step, crew: game.gunmen.standing.length };
    };
    const none = run(30);
    game.navigation.enter = enter;
    return { before: none, after: run(10) };
  });
  expect(before).toEqual({ step: 0, crew: 0 });
  expect(after.step).toBe(0);
  expect(after.crew).toBeGreaterThan(0);
});

test('the high tier runs, and nobody has a pale or jagged outline', async ({ page, play }) => {
  await page.addInitScript(() => {
    const settings = { tier: 'high' };
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { settings }, version: 0 }));
  });
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.run(1);
  await play.draw('high tier');
  const people = await page.evaluate(() =>
    [...window.game.cast.values()].map(({ material }) => ({
      smooth: material.alphaToCoverage,
      // a full reflection at a grazing angle is what draws the line
      shine: 'specularIntensity' in material ? material.specularIntensity : 1,
    })),
  );
  expect(people.length).toBeGreaterThan(10);
  for (const p of people) expect(p).toEqual({ smooth: true, shine: 0.3 });
});

test('the hand that holds up the umbrella is on its pole', async ({ play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const apart = await play.page.evaluate(() => {
    const { game } = window;
    const { player, input } = game;
    const read = input.read.bind(input);
    let press = false;
    input.read = (riding) => {
      const intent = read(riding);
      intent.pressed.jump = press;
      press = false;
      return intent;
    };
    const run = (n: number) => {
      for (let i = 0; i < n; i++) game.tick(1 / 30);
    };
    player.teleport(1.5, 100, -55, 0);
    run(10);
    press = true;
    run(30);
    const [, canopy] = player.group.children;
    player.group.updateMatrixWorld(true);
    // the pole runs from the handle at its foot to the ribs, a metre above
    const foot = canopy.localToWorld(canopy.position.clone().set(0, -0.16, 0));
    const along = canopy.localToWorld(canopy.position.clone().set(0, 1.07, 0)).sub(foot);
    const fists = (['L', 'R'] as const).map((side) => {
      const fist = player.person.grasp(side, canopy.position.clone());
      const share = Math.min(1, Math.max(0, fist.clone().sub(foot).dot(along) / along.lengthSq()));
      return fist.distanceTo(along.clone().multiplyScalar(share).add(foot));
    });
    return Math.min(...fists);
  });
  expect(apart).toBeLessThan(0.04);
});
