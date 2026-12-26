import walkable from '../../src/assets/navigation/stamp.json' with { type: 'json' };
import { expect, test } from './play';

test('chapter one plays from the café to the courtyard', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const facing = await page.evaluate(() => {
    const { director, player } = window.game;
    if (!director.target) return -1;
    const to = Math.atan2(director.target.x - player.position.x, director.target.z - player.position.z);
    return Math.cos(to - player.heading);
  });
  expect(facing, 'Kit should turn from Auntie Lin to the scooter').toBeGreaterThan(0.95);
  await play.draw('scooter');
  await page.evaluate(() => {
    const { director, player } = window.game;
    const scooter = director.props.get('scooter');
    if (!scooter) throw new Error('No scooter outside the café');
    player.board(scooter);
    director.signal({ type: 'entered', vehicle: 'scooter' });
  });
  await play.skipScenes();
  await page.evaluate(() => {
    const { target } = window.game.director;
    if (target) window.game.player.vehicle?.place(target.x, target.y + 0.6, target.z, 0);
  });
  await play.run(0.3);
  await page.evaluate(() => {
    const { director, player } = window.game;
    player.leave(() => false);
    if (director.target) player.teleport(director.target.x, director.target.y + 0.3, director.target.z);
  });
  await play.run(0.4);
  await play.skipScenes();
  const { gunmen, gun } = await play.run(0.1);
  expect({ gunmen, gun }).toEqual({ gunmen: 3, gun: 'pistol' });
  await play.draw('courtyard');
  await page.evaluate(() => {
    for (const g of window.game.gunmen.standing) window.game.gunmen.wound(g, 999);
  });
  expect(await play.run(1), 'the end of the fight is seen').toMatchObject({ mission: 'm1', phase: 'playing' });
  const dark = await page.evaluate(() => {
    const { game } = window;
    for (let i = 0; i < 90 && game.stats().phase === 'playing'; i++) game.tick(1 / 30);
    return game.veil;
  });
  expect(dark, 'the cut to the conversation happens in the dark').toBeGreaterThan(0.9);
  expect(await play.run(0)).toMatchObject({ phase: 'scene' });
  await play.skipScenes();
  expect(await play.run(0.1)).toMatchObject({ mission: 'm2', phase: 'playing' });
});

test('the white van drives away instead of parking itself on the kerb', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(1);
  await page.evaluate(() => {
    const { vehicleRegistry, player, director } = window.game;
    player.board(vehicleRegistry.spawn('taxi', 222, 42, -83, -Math.PI / 2, true));
    director.signal({ type: 'entered', vehicle: 'taxi' });
  });
  await play.skipScenes();
  const where = () => page.evaluate(() => window.game.director.quarry?.car.position.toArray() ?? [0, 0, 0]);
  const from = await where();
  await play.run(8);
  const to = await where();
  expect(Math.hypot(to[0] - from[0], to[2] - from[2])).toBeGreaterThan(45);
  await play.draw('van');
});

test('every vehicle climbs a kerb', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const reached = await page.evaluate(() => {
    const { vehicleRegistry, physics } = window.game;
    // Cross the south kerb of Des Voeux Road West at right angles.
    const p = window.streets.onRoad('DVR', 95, 0);
    const kerb = window.streets.groundY(p.x - 11 * p.tz, p.z + 11 * p.tx) - p.y;
    return (['taxi', 'coupe', 'scooter', 'minibus', 'van'] as const).map((kind) => {
      const car = vehicleRegistry.spawn(kind, p.x, p.y + 0.6, p.z, Math.atan2(-p.tz, p.tx), true);
      for (let i = 0; i < 210; i++) {
        vehicleRegistry.step(1 / 60, 0, new Map([[car, { throttle: 1, steer: 0, handbrake: false }]]));
        physics.step();
        vehicleRegistry.sync(1 / 60, window.game.camera.position);
      }
      const { x, z } = car.position;
      vehicleRegistry.remove(car);
      return { kind, past: kerb > 0.15 && (z - p.z) * p.tx - (x - p.x) * p.tz > 9 + 2.5 };
    });
  });
  expect(reached.filter((r) => !r.past)).toEqual([]);
});

test('the finale offers its choice and reaches an ending', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.reachChoice();
  await page.getByRole('button', { name: '交畀何督察' }).click();
  await play.skipScenes();
  await expect(page.getByRole('heading', { name: '控方證人' })).toBeVisible();
  await play.draw('ending');
  await page.getByRole('button', { name: '繼續玩' }).click();
  expect(await play.run(0.2)).toMatchObject({ phase: 'playing', mission: null });
});

test('a typhoon chase stays inside the drawing budget', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) window.game.crime('ram');
  });
  await play.run(4);
  await play.draw('signal 9');
  const { calls, triangles } = await page.evaluate(() => {
    const { info } = window.game.gfx.renderer;
    info.autoReset = false;
    info.reset();
    window.game.gfx.render();
    return { calls: info.render.drawCalls, triangles: info.render.triangles };
  });
  test.info().annotations.push({ type: 'budget', description: `${calls} draw calls, ${triangles} triangles` });
  expect(calls).toBeGreaterThan(20);
  expect(calls).toBeLessThan(900);
  expect(triangles).toBeLessThan(6_000_000);
});

test('the forecourt is solid where it is paved, and cars can drive onto it', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const { feet, end } = await page.evaluate(() => {
    const { game } = window;
    const stand = (x: number) => {
      game.player.teleport(x, 55.6, -63, 0);
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
      return game.player.position.y;
    };
    const heights = [-23, 1.5, 14, 23].map(stand);
    const car = game.vehicleRegistry.spawn('taxi', 38, 55.4, -61, -Math.PI / 2, true);
    for (let i = 0; i < 240; i++) {
      game.vehicleRegistry.step(1 / 60, 0, new Map([[car, { throttle: 0.7, steer: 0, handbrake: false }]]));
      game.physics.step();
      game.vehicleRegistry.sync(1 / 60, window.game.camera.position);
    }
    return { feet: heights, end: car.position.toArray() };
  });
  for (const y of feet) expect(Math.abs(y - 55.05)).toBeLessThan(0.08);
  expect(end[0]).toBeLessThan(20);
  expect(end[1]).toBeGreaterThan(54.9);
});

test('a gun hits what it is aimed at, runs dry and reloads', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const result = await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = { x: 1.5, y: 55.1, z: -63 };
    game.player.teleport(x, y, z, 0);
    game.combat.give('smg', 90);
    game.gunmen.post({ x: x - 14, y, z }, 1, 1, ['pistol'], false);
    const [foe] = game.gunmen.standing;
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const intent = read(riding);
      game.input.precise = false;
      const to = foe.person.root.position;
      const away = Math.atan2(to.x - game.player.position.x, to.z - game.player.position.z) + Math.PI - game.rig.yaw;
      intent.lookX = Math.atan2(Math.sin(away), Math.cos(away)) * -0.2;
      intent.held.fire = true;
      return intent;
    };
    let reloaded = false;
    for (let i = 0; i < 300; i++) {
      game.tick(1 / 30);
      reloaded ||= game.combat.arms.reloading > 0;
    }
    return { down: foe.down >= 0, reloaded, spent: (game.combat.arms.spare.smg ?? 0) < 60, heat: game.stats().level };
  });
  expect(result).toMatchObject({ down: true, reloaded: true, spent: true });
  expect(result.heat).toBeGreaterThan(0);
});

test('people have an up-to-date map of where they can walk', async ({ page, play }) => {
  await play.open();
  const { stamp } = await page.evaluate(() => window.collision());
  expect(stamp, 'the scenery changed: run `bun run build && bun run navigation && bun run build`').toBe(walkable.stamp);
});

test('every chapter starts on top of the ground', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const ends = await Array.fromAsync([0, 1, 2, 3, 4], async (chapter) => {
    const start = await page.evaluate((n) => {
      const { player, director } = window.game;
      const { x, y, z } = director.doorstep(n);
      player.teleport(x, y, z);
      return y;
    }, chapter);
    await play.run(1);
    return page.evaluate((y) => {
      const { player, navigation } = window.game;
      return { sunk: Math.abs(player.position.y - y) > 0.6, lost: !navigation.stand(player.position) };
    }, start);
  });
  expect(ends).toEqual([0, 1, 2, 3, 4].map(() => ({ sunk: false, lost: false })));
});

test('a few solid rams stop the van, and bring no trouble', async ({ play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(1);
  await play.page.evaluate(() => {
    window.game.director.signal({ type: 'entered', vehicle: 'any' });
  });
  await play.skipScenes();
  const got = await play.page.evaluate(() => {
    const { game } = window;
    const { director, player, vehicleRegistry } = game;
    const { quarry } = director;
    if (!quarry) return null;
    const van = quarry.car;
    // it waits, so that every hit is the same
    quarry.update = (_, inputs) => {
      inputs.set(van, { throttle: 0, steer: 0, handbrake: true });
    };
    const { x, y, z } = van.position;
    const way = van.heading;
    const [fx, fz] = [Math.sin(way), Math.cos(way)];
    let heat = 0;
    for (let ram = 0; ram < 4; ram++) {
      // the last one ends the chase, and the story itself then brings the police
      if (ram === 3) ({ heat } = game.stats());
      van.place(x, y + 0.3, z, way);
      player.leave(() => false);
      const car = vehicleRegistry.spawn('sedan', x - fx * 6, y + 0.3, z - fz * 6, way, true);
      player.teleport(car.position.x, car.position.y, car.position.z);
      player.board(car);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
      car['body'].setLinvel({ x: fx * 6.5, y: 0, z: fz * 6.5 }, true);
      for (let i = 0; i < 45; i++) game.tick(1 / 30);
      player.leave(() => false);
      vehicleRegistry.remove(car);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
    }
    return { stopped: director.quarry === null, heat };
  });
  expect(got).toEqual({ stopped: true, heat: 0 });
});

test('the van can be taken without a scratch, by holding it still', async ({ play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(1);
  await play.page.evaluate(() => {
    window.game.director.signal({ type: 'entered', vehicle: 'any' });
  });
  await play.skipScenes();
  const got = await play.page.evaluate(() => {
    const { game } = window;
    const { director, player } = game;
    const { quarry } = director;
    if (!quarry) return null;
    const van = quarry.car;
    const drive = quarry.update.bind(quarry);
    quarry.update = (dt, inputs, gap) => {
      drive(dt, inputs, gap);
      inputs.set(van, { throttle: 0, steer: 0, handbrake: true });
    };
    const { x, y, z } = van.position;
    player.teleport(x + Math.cos(van.heading) * 2.5, y + 0.3, z - Math.sin(van.heading) * 2.5);
    for (let i = 0; i < 90; i++) game.tick(1 / 30);
    const early = director.quarry !== null;
    for (let i = 0; i < 90; i++) game.tick(1 / 30);
    return { early, stopped: director.quarry === null };
  });
  expect(got).toEqual({ early: true, stopped: true });
});

test('on foot, the minimap shows the way up the hall stairs to the courtyard', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(0);
  await page.evaluate(() => {
    const { director, player, vehicleRegistry } = window.game;
    player.board(vehicleRegistry.spawn('scooter', 1.5, 55.6, -61, 0, true));
    director.signal({ type: 'entered', vehicle: 'scooter' });
  });
  await play.run(0.5);
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.player.leave(() => false);
    // Start at the centre arch, below the stair.
    window.game.player.teleport(1.5, 55.3, -55.36, 0);
  });
  await play.run(2);
  const way = await page.evaluate(() => window.game.walk.map((p) => [p.x, p.z]));
  const levels = await page.evaluate(() => {
    const { game } = window;
    const dot = game.extras.find((p) => p.root.name === 'dot');
    if (!dot || !game.director.target) throw new Error('Missing courtyard conversation');
    const landing = game.navigation.floor({ x: 1.5, y: 61, z: -45.96 });
    const hall = game.navigation.floor({ x: 1.5, y: landing, z: -35.08 });
    const east = game.navigation.floor({ x: 21.98, y: landing, z: -35.72 });
    return [hall, east, dot.root.position.y, game.director.target.y].map((y) => Math.abs(y - landing));
  });
  expect(Math.max(...levels), 'the hall, east entrance and conversation are all on 1/F').toBeLessThan(0.1);
  const above = await page.evaluate(() => {
    const { walk, director } = window.game;
    if (!director.target) throw new Error('Missing courtyard target');
    return Math.max(...walk.map((p) => p.y)) - director.target.y;
  });
  expect(above, 'the way to Dot does not climb the planters').toBeLessThan(0.35);
  expect(way.length, 'the way bends round the walls').toBeGreaterThan(2);
  // and it can be walked: follow it corner by corner
  await page.keyboard.down('KeyW');
  const left = await page.evaluate((corners) => {
    const { game } = window;
    for (const [x, z] of corners.slice(1))
      for (let i = 0; i < 600 && Math.hypot(x - game.player.position.x, z - game.player.position.z) > 0.5; i++) {
        const { position } = game.player;
        game.rig.snap(position, Math.atan2(x - position.x, z - position.z));
        game.tick(1 / 30);
      }
    const end = game.director.target;
    return end ? Math.hypot(end.x - game.player.position.x, end.z - game.player.position.z) : 0;
  }, way);
  await page.keyboard.up('KeyW');
  expect(left).toBeLessThan(5);
});

test('a reader can walk in at G/F, upstairs to 2/F, then out over the west terrace', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => window.game.player.teleport(0, 57.26, -1, 0));
  await play.run(0.5);
  await page.keyboard.down('KeyW');
  const visited = await page.evaluate(() => {
    const { game } = window;
    const at = game.player.position;
    const route = [
      [0, 17.4, 57.07], // Think Tank, past the gates
      [0, 5.12, 57.07],
      [11.2, 5.12, 57.07], // G/F lobby and the foot of the stair
      [11.2, 21.4, 65.07],
      [8, 21.4, 65.07],
      [8, 16.6, 65.07],
      [-13.6, 16.6, 65.07],
      [-24, 16.6, 65.07], // reception, then through the west entrance
      [-24, -1, 57.07], // back to the plaza
    ];
    for (const [x, z, y] of route) {
      for (let i = 0; i < 390 && Math.hypot(x - at.x, z - at.z) > 0.48; i++) {
        game.rig.snap(at, Math.atan2(x - at.x, z - at.z));
        game.tick(1 / 30);
      }
      if (Math.hypot(x - at.x, z - at.z) > 0.5 || Math.abs(y - at.y) > 0.14)
        return { goal: [x, y, z], actual: [at.x, at.y, at.z] };
    }
    return null;
  });
  await page.keyboard.up('KeyW');
  expect(visited, 'both entrances and the two staircases must be passable').toBeNull();
});
