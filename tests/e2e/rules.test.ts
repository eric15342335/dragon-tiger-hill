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
    game.player.teleport(98, 55.3, -40, 0);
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

test('a police bullet hurts, and ramming a car raises the signal', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const { health, points } = await page.evaluate(() => {
    const { game } = window;
    const { police, player, vehicleRegistry } = game;
    const update = police.update.bind(police);
    let shots = 1;
    police.update = (...args) => {
      if (shots > 0)
        police.onShot({ from: player.position.clone(), to: player.position.clone(), hit: true, gun: 'pistol' });
      shots = 0;
      return update(...args);
    };
    game.tick(1 / 60);
    const after = game.stats().health;
    const car = vehicleRegistry.all.find((c) => c.simulated);
    if (!car) throw new Error('no parked vehicle');
    player.board(car);
    const sync = vehicleRegistry.sync.bind(vehicleRegistry);
    vehicleRegistry.sync = (...args) => {
      sync(...args);
      car.impact = 7;
    };
    for (let i = 0; i < 10; i++) game.tick(1 / 60);
    return { health: after, points: game.stats().heat };
  });
  expect(health).toBe(91);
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
    const scooter = vehicleRegistry.spawn('scooter', -36, 9.2, -222.5, Math.PI / 2, true);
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
    scooter.place(-22, 6, -232, 0);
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
  expect(across).toBeGreaterThan(-24);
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
