/** Walls and vans are cover from everything, not only bullets, and the dead stay while you look. */
import { expect, type Play, test } from './play';

/** On the forecourt, with nobody's story in the way. */
const ready = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.page.evaluate(() => {
    window.game.player.teleport(1.5, 55.3, -61, 0);
    window.game.rig.snap(window.game.player.position, 0);
    window.game.gunmen.onShot = () => undefined;
    window.game.police.onShot = () => undefined;
  });
  await play.run(0.5);
};

test('a patrol car that cannot see you cannot arrest you', async ({ page, play }) => {
  await ready(play);
  const near = await page.evaluate(() => {
    const { game } = window;
    const { police, player, vehicleRegistry } = game;
    const { x, y, z } = player.position;
    const car = vehicleRegistry.spawn('patrol', x - 4, y, z, 0, true);
    const unit = { car, path: [], replan: 99, stuck: 0, sees: false, reverse: 0, guess: { x: 0, z: 0 } };
    player.vehicle = car;
    return [false, true].map((seen) => {
      police['sight'] = () => seen;
      police.nearest = Infinity;
      police['stepUnit'](unit, 1 / 30, player, true, new Map());
      return police.nearest < 4;
    });
  });
  expect(near).toEqual([false, true]);
});

test('a wall keeps off a flashbang, a blast and a fire', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, player, combat } = game;
    // Stand on the gallery inside the west courtyard wall. Use the same
    // scaled bay as the corresponding line-of-sight check in gunfight.
    const spot = { x: -10.02, y: 60.7, z: -29.96 };
    gunmen.post(spot, 1, 0.5, ['pistol'], false);
    const [g] = gunmen.list;
    player.teleport(-10.66, spot.y, spot.z);
    g.person.root.position.set(spot.x, spot.y, spot.z);
    /** What a blast and then a fire cost the man and you, going off at `z`. */
    const cost = (z: number) => {
      const [his, yours] = [g.health, game.stats().health];
      const at = g.person.root.position.clone().set(-10.66, spot.y + 0.1, z);
      combat.fire.onFlash(at);
      const stunned = Boolean(g.stunned);
      combat.explode(at);
      combat['scorch']({ p: at, radius: 9, left: 1, mine: false, over: 0 });
      return [stunned, his > g.health, yours > game.stats().health];
    };
    return { behind: cost(-35.08), open: cost(-31.88) };
  });
  expect(got).toEqual({ behind: [false, false, false], open: [true, true, true] });
});

test('a grenade does not jump a thin wall or a ceiling', async ({ page, play }) => {
  await ready(play);
  const most = await page.evaluate(() => {
    const { game } = window;
    const { fire } = game.combat;
    const from = game.player.position.clone().setY(60);
    fire.onBoom = () => undefined;
    /** How far a grenade thrown along an axis gets past a sheet 0.25 m ahead. */
    const past = (axis: 'x' | 'y') => {
      const sheet = from[axis] + 0.25;
      fire['ballistics'].obstacle = (at, dir, range) => {
        const distance = (sheet - at[axis]) / dir[axis];
        return dir[axis] !== 0 && distance >= 0 && distance <= range ? { distance, car: null } : null;
      };
      fire.throw(from, from.clone().set(Number(axis === 'x'), Number(axis === 'y'), 0));
      const [bomb] = fire.bombs;
      let top = -Infinity;
      while (fire.bombs.length) {
        fire['fly'](1 / 30, null);
        top = Math.max(top, bomb.mesh.position[axis] - sheet);
      }
      return top;
    };
    return [past('x'), past('y')];
  });
  expect(most[0]).toBeLessThan(0);
  expect(most[1]).toBeLessThan(0);
});

test('an officer knocked down gets up as hurt as before', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player } = game;
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    const [g] = police.guards;
    g.agent.teleport({ x: player.position.x - 8, y: player.position.y, z: player.position.z });
    police.wound(g, 68);
    police.knock(g);
    for (let i = 0; i < 180; i++) game.tick(1 / 30);
    return { up: g.down <= 0, health: g.health };
  });
  expect(got).toEqual({ up: true, health: 32 });
});

test('a kick does not go through a van', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, police, player, vehicleRegistry } = game;
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    const p = player.position;
    gunmen.post({ x: p.x - 3, y: p.y, z: p.z }, 1, 0.5, ['pistol'], false);
    const [g] = gunmen.list;
    const [officer] = police.guards;
    police.guards.length = 1;
    for (const o of [g, officer]) o.person.root.position.set(p.x - 2.3, p.y, p.z);
    officer.agent.teleport({ x: p.x - 2.3, y: p.y, z: p.z });
    const van = vehicleRegistry.spawn('van', p.x - 1.15, p.y, p.z, 0, true);
    const behind = [police.kick(p) !== null, gunmen.kickable(p) !== undefined];
    vehicleRegistry.remove(van);
    return { behind, open: [police.kick(p) !== null, gunmen.kickable(p) !== undefined] };
  });
  expect(got).toEqual({ behind: [false, false], open: [true, true] });
});

test('a body stays while you are looking at it', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, police, player } = game;
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    gunmen.post({ x: -12.5, y: 55.05, z: -61 }, 1, 0.5, ['pistol'], false);
    const [g] = gunmen.list;
    const [officer] = police.guards;
    police.guards.length = 1;
    gunmen.wound(g, Infinity);
    police.wound(officer, Infinity);
    const at = g.person.root.position;
    officer.person.root.position.copy(at);
    /** Whether the two are still there after a look from 35 m off, towards them or away. */
    const look = (heading: number) => {
      player.teleport(at.x + 35, at.y + 0.2, at.z, heading);
      game.rig.snap(player.position, heading);
      game.tick(1 / 30);
      g.down = officer.dead = 41;
      game.tick(1 / 30);
      return [gunmen.list.includes(g), police.guards.includes(officer)];
    };
    return { facing: look(-Math.PI / 2), away: look(Math.PI / 2) };
  });
  expect(got).toEqual({ facing: [true, true], away: [false, false] });
});

test('an officer cannot see you, or your money, through a van', async ({ page, play }) => {
  await ready(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player, vehicleRegistry } = game;
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    const p = player.position;
    const [officer] = police.guards;
    police.guards.length = 1;
    const look = () => {
      officer.agent.teleport({ x: p.x - 6, y: p.y, z: p.z });
      const sees = police['stepGuard'](
        officer,
        1 / 30,
        player,
        { foot: 1, cars: 0, armed: false, skill: 0, grabs: true, search: 12, tips: Infinity },
        [],
      );
      return [sees, police.bribe(p, 0.99) !== 'nobody'];
    };
    const van = vehicleRegistry.spawn('van', p.x - 3, p.y, p.z, 0, true);
    const behind = look();
    vehicleRegistry.remove(van);
    return { behind, open: look() };
  });
  expect(got).toEqual({ behind: [false, false], open: [true, true] });
});

test('the camera in a conversation stays this side of a van', async ({ page, play }) => {
  await ready(play);
  const gap = await page.evaluate(() => {
    const { game } = window;
    const { player, vehicleRegistry, rig, camera } = game;
    const face = player.position.clone().setY(player.position.y + 1.36);
    const van = vehicleRegistry.spawn('van', face.x - 3, player.position.y, face.z, 0, true);
    rig.film(face.clone().setX(face.x - 6), face, 36);
    return camera.position.x - van.position.x;
  });
  expect(gap).toBeGreaterThan(0.9);
});
