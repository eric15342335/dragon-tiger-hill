/** What first-time players tripped over: beams for bullets, shots through walls, aiming, an empty gun and sudden arrests. */
import { GALLERY, MAIN } from '../../src/world/buildings/main-levels';
import { expect, type Play, test } from './play';
import { layOn, range, view } from './sniper';

/** The forecourt: open, level ground with nobody's story in the way. */
const ready = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.page.evaluate(() => {
    window.game.player.teleport(1.5, 55.3, -61, 0);
    window.game.rig.snap(window.game.player.position, 0);
  });
  await play.run(0.5);
};

test('a tracer is a short streak that flies, on some of the shots', async ({ page, play }) => {
  await ready(play);
  const lengths = await page.evaluate(() => {
    const { game } = window;
    const from = game.player.position.clone().setY(57);
    const to = from.clone().setX(from.x + 60);
    /** The longest side of the longest streak on screen. */
    const longest = () => {
      const { array } = game.effects['tracers'].instanceMatrix;
      return Math.max(
        ...Array.from({ length: array.length / 16 }, (_, i) => Math.hypot(...array.slice(i * 16, i * 16 + 3))),
      );
    };
    for (let i = 0; i < 6; i++) game.effects.shot(from, to);
    const list: number[] = [];
    for (let i = 0; i < 24; i++) {
      game.tick(1 / 60);
      list.push(longest());
    }
    return list;
  });
  expect(Math.max(...lengths)).toBeLessThan(4);
  expect(lengths[8]).toBeGreaterThan(2);
  expect(lengths[23]).toBe(0);
});

test('going down while the won fight fades out does not finish the job', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(1);
  const [before, after] = await page.evaluate(() => {
    const { game, flow } = window;
    const { director, gunmen } = game;
    while (director.step?.kind !== 'clear') {
      if (director.step?.kind === 'chase') director.signal({ type: 'hit', amount: 100 });
      else if (director.step?.kind === 'enter') director.signal({ type: 'entered', vehicle: director.step.vehicle });
      else throw new Error(`Unexpected ${director.step?.kind}`);
      flow.send({ type: 'SKIP' });
    }
    game.tick(1 / 30);
    for (const g of gunmen.standing) gunmen.wound(g, 1000);
    while (!game['afterFade']) game.tick(1 / 30);
    const { step } = director.run ?? {};
    game['fall']('wiped');
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    return [step, director.run?.step];
  });
  expect(before).toBeDefined();
  expect(after).toBe(before);
});

test('nobody shoots through a van or a plant room', async ({ page, play }) => {
  await ready(play);
  const shots = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, police, player, vehicleRegistry } = game;
    let fired = 0;
    gunmen.onShot = () => {
      fired += 1;
    };
    police.onShot = gunmen.onShot;
    /** Shots fired in 12 seconds by someone who cannot leave their spot. */
    const watch = (you: readonly [number, number, number], them: readonly [number, number, number]) => {
      gunmen.clear();
      const spot = { x: them[0], y: them[1], z: them[2] };
      gunmen.post(spot, 1, 0.5, ['pistol'], false);
      const g = gunmen.standing.at(0);
      if (!g) throw new Error('no gunman');
      fired = 0;
      for (let i = 0; i < 360; i++) {
        player.teleport(...you);
        g.agent.teleport(spot);
        game.tick(1 / 30);
      }
      return fired;
    };
    const [you, them] = [
      [1.5, 55.05, -61],
      [-12.5, 55.05, -61],
    ] as const;
    const open = watch(you, them);
    const van = vehicleRegistry.spawn('van', -1, 55.3, -61, 0, true);
    van.pinned = true;
    const van1 = watch(you, them);
    vehicleRegistry.remove(van);
    const roof = watch([-205.518, 105.02, -8.731], [-203.969, 105.02, -20.126]);
    return { open, van: van1, roof };
  });
  expect(shots.open).toBeGreaterThan(5);
  expect(shots).toMatchObject({ van: 0, roof: 0 });
});

test('sights just beside someone still find them', async ({ page, play }) => {
  await ready(play);
  const { hurt, foe } = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, player, combat, camera } = game;
    game.input.precise = true;
    const spot = { x: -14.5, y: 55.05, z: -61 };
    gunmen.post(spot, 1, 0.5, ['pistol'], false);
    const g = gunmen.standing.at(0);
    if (!g) throw new Error('no gunman');
    gunmen.onShot = () => undefined;
    combat.give('pistol', 60);
    const read = game.input.read.bind(game.input);
    let trigger = false;
    game.input.read = (riding) => {
      const i = read(riding);
      const { x, z } = g.person.root.position;
      const y = g.person.root.position.y + 1.2;
      // half a metre to the side of them, which is outside the body
      const [dx, dy, dz] = [x - camera.position.x, y - camera.position.y, z + 0.5 - camera.position.z];
      const d = camera.getWorldDirection(player.position.clone());
      const off = Math.atan2(dx, dz) - Math.atan2(d.x, d.z);
      i.lookX = -Math.atan2(Math.sin(off), Math.cos(off)) * 0.5;
      i.lookY = (Math.asin(d.y) - Math.atan2(dy, Math.hypot(dx, dz))) * 0.5;
      i.held.aim = true;
      i.pressed.fire = trigger;
      return i;
    };
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        g.agent.teleport(spot);
        game.tick(1 / 60);
      }
    };
    run(150);
    const health = g.health;
    const seen = combat.sight.foe;
    for (let n = 0; n < 2; n++) {
      trigger = true;
      run(1);
      trigger = false;
      run(40);
    }
    return { hurt: health - g.health, foe: seen };
  });
  expect(foe).toBe(true);
  expect(hurt).toBeGreaterThanOrEqual(68);
});

test('an empty gun says what to do, and a kick gets you more bullets', async ({ page, play }) => {
  await ready(play);
  // The west court is open between the planters. An officer chasing a shot in the forecourt can intercept the kicks.
  await page.evaluate(
    ({ x, y, z }) => {
      const { player, rig } = window.game;
      player.teleport(x, y + 0.3, z, 0);
      rig.snap(player.position, 0);
    },
    { x: MAIN.x - 14, y: GALLERY, z: MAIN.z + 13.1 },
  );
  await play.run(0.5);
  await page.evaluate(() => {
    const { game } = window;
    const { gunmen, player, combat, police } = game;
    gunmen.onShot = () => undefined;
    // an officer in reach would be kicked first
    police['addGuard'] = () => undefined;
    combat.give('pistol', 1);
    const { x, y, z } = player.position;
    gunmen.post({ x: x + 1.5, y, z }, 1, 0.5, ['pistol'], false);
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const i = read(riding);
      i.pressed.fire = true;
      return i;
    };
    game.tick(1 / 30);
    game.input.read = read;
    game.tick(1 / 30);
  });
  await expect(page.getByText('埋身用把遮扑低佢哋')).toBeVisible();
  await expect(page.getByText('Q踢佢')).toBeVisible();
  const after = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, player, combat } = game;
    const kick = () => {
      const read = game.input.read.bind(game.input);
      game.input.read = (riding) => {
        const i = read(riding);
        i.pressed.kick = true;
        return i;
      };
      game.tick(1 / 30);
      game.input.read = read;
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
    };
    const g = gunmen.list[0];
    const p = g.person.root.position;
    const spot = p.clone();
    let kicks = 0;
    while (g.down < 0 && kicks < 10) {
      // or he runs for cover, where a wall may stop a kick
      g.agent.teleport(spot);
      game.tick(1 / 30);
      player.teleport(p.x + 1, p.y, p.z);
      // nobody kicks in mid-air
      do game.tick(1 / 30);
      while (!player.grounded);
      kick();
      kicks += 1;
    }
    player.teleport(p.x + 0.5, p.y, p.z);
    for (let i = 0; i < 40; i++) game.tick(1 / 30);
    return { kicks, loaded: (combat.arms.loaded.pistol ?? 0) + (combat.arms.spare.pistol ?? 0) };
  });
  expect(after).toEqual({ kicks: 7, loaded: 18 });
  await expect(page.getByText('執到 18 發子彈')).toBeVisible();
});

test('an arrest takes a while, says what to press, and one kick ends it', async ({ page, play }) => {
  await ready(play);
  /** Stands still next to an officer until arrested, freed or out of time. @returns the seconds that took */
  const held = (seconds: number, kick: boolean) =>
    page.evaluate(
      ([limit, kicks]) => {
        const { game } = window;
        const { police, player } = game;
        const read = game.input.read.bind(game.input);
        game.input.read = (riding) => {
          const i = read(riding);
          i.pressed.kick = kicks === 1;
          return i;
        };
        let t = 0;
        while (t < limit && game.stats().phase === 'playing') {
          if (game.stats().heat < 9) game.crime('joyride');
          const g = police.guards.find((o) => o.down <= 0);
          const { x, y, z } = player.position;
          if (g) {
            g.agent.teleport({ x: x + 1.2, y, z });
            t += 1 / 30;
          }
          game.tick(1 / 30);
          if (kicks === 1 && police.guards.some((o) => o.down > 0)) break;
        }
        game.input.read = read;
        return { t, phase: game.stats().phase, down: police.guards.filter((g) => g.down > 0).length };
      },
      [seconds, Number(kick)] as const,
    );
  expect(await held(3.5, false)).toMatchObject({ phase: 'playing' });
  await expect(page.getByText('差人捉住你！')).toBeVisible();
  await expect(page.getByText('Q踢開差人')).toBeVisible();
  const free = await held(1, true);
  expect(free.phase).toBe('playing');
  expect(free.down).toBeGreaterThan(0);
  expect(free.t).toBeLessThan(0.2);
  expect(await held(9, false)).toMatchObject({ phase: 'down' });
});

test('a kick on the flyover does not reach the people in the street below', async ({ page, play }) => {
  await ready(play);
  const down = await page.evaluate(() => {
    const { game } = window;
    const { player, crowd } = game;
    const act = player.act.bind(player);
    const read = game.input.read.bind(game.input);
    const kickedAt = (below: number) => {
      player.teleport(-170, 33.2, -140, 0);
      for (let i = 0; i < 60; i++) game.tick(1 / 60);
      const [walk] = crowd.walks;
      const perform = walk.person.play.bind(walk.person);
      let hit = false;
      walk.person.play = (...how) => {
        hit ||= how[0] === 'fallA';
        return perform(...how);
      };
      // the crowd moves by itself, so somebody is put in front of the foot in the very moment of the kick
      player.act = (...how) => {
        const { x, y, z } = player.position;
        walk.down = 0;
        walk.person.root.position.set(x + Math.sin(player.heading), y - below, z + Math.cos(player.heading));
        act(...how);
      };
      game.input.read = (riding) => {
        const i = read(riding);
        i.pressed.kick = true;
        return i;
      };
      game.tick(1 / 60);
      game.input.read = read;
      player.act = act;
      walk.person.play = perform;
      return hit;
    };
    return [kickedAt(0), kickedAt(6)];
  });
  expect(down).toEqual([true, false]);
});

test('the shots you see go round a corner the muzzle cannot see past', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    window.game.combat.give('pistol', 60);
    window.game.combat.draw('pistol');
  });
  await page.keyboard.down('k');
  await play.run(1);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { ballistics } = game.combat['f'];
    const { player, vehicleRegistry } = game;
    const drawn: { from: typeof player.position; to: typeof player.position }[] = [];
    game.effects.shot = (from, to) => {
      drawn.push({ from: from.clone(), to: to.clone() });
    };
    const { x, y, z } = player.position;
    const shoulder = player.position.clone().setY(y + 1.5);
    const van = vehicleRegistry.spawn('van', x, y + 0.2, z + 5, 0, true);
    let hidden = 0;
    let through = 0;
    // slides the corner of the van sideways past the line of fire
    for (let side = -2.4; side <= 2.4; side += 0.01) {
      van.place(x + side, y + 0.1, z + 5, 0);
      van.sync(0, 1);
      const arms = game.combat.arms;
      drawn.length = 0;
      game.combat['trigger']('pistol', shoulder, shoulder.clone().setZ(z + 30), true);
      game.combat.arms = arms;
      const shot = drawn.at(0);
      if (!shot) throw new Error('no shot');
      if (!ballistics.clear(player.person.muzzle(shoulder.clone()), shot.to, 0.25, null)) hidden += 1;
      if (!ballistics.clear(shot.from, shot.to, 0.25, null)) through += 1;
    }
    return { hidden, through };
  });
  // some places have to be hidden from the muzzle, or the test shows nothing
  expect(seen.hidden).toBeGreaterThan(0);
  expect(seen.through).toBe(0);
});

test('the scope narrows the view, and reaches a man far down the street', async ({ page, play }) => {
  await ready(play);
  await range(page);
  await page.mouse.down({ button: 'right' });
  await play.run(2);
  await expect(page.locator('.scope')).toBeVisible();
  expect(await layOn(page)).toBeGreaterThan(140);
  expect((await view(page)).fov).toBeLessThan(16);
  await page.mouse.down();
  await play.run(0.1);
  await page.mouse.up();
  expect((await view(page)).felled).toBe(true);
  await page.mouse.up({ button: 'right' });
  await play.run(2);
  await expect(page.locator('.scope')).toBeHidden();
  expect((await view(page)).fov).toBeGreaterThan(50);
});

test('nobody shoots through a thick wall, on the campus, in the street or under the hall stairs', async ({
  page,
  play,
}) => {
  await ready(play);
  const found = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, navigation, physics, player } = game;
    /** An officer 8 m from you who cannot leave the spot: whether there is a shot, and what 20 seconds cost. */
    const stand = (you: readonly [number, number, number], them: readonly [number, number, number]) => {
      gunmen.clear();
      player.teleport(...you);
      const spot = { x: them[0], y: them[1], z: them[2] };
      gunmen.post(spot, 1, 0.5, ['pistol'], false);
      const g = gunmen.standing.at(0);
      if (!g) throw new Error('no gunman');
      const before = game.stats().health;
      for (let i = 0; i < 600; i++) {
        player.teleport(...you);
        g.agent.teleport(spot);
        game.tick(1 / 30);
      }
      const mark = { position: player.position, speed: 0, vehicle: null };
      const how = { gun: 'pistol', seconds: 1, skill: 1, mates: [] } as const;
      const shot = gunmen['ballistics'].fire(g.person, mark, how, gunmen['r']);
      return { hurt: before - game.stats().health, clear: shot !== null };
    };
    /** Somebody with their back to the front of a house on Queen's Road West, and the far side of the house. */
    const street = () => {
      physics.step();
      for (let x = -120; x < 120; x += 1) {
        const y = navigation.floor({ x, y: 12.2, z: -199 });
        const origin = { x, y: y + 1.1, z: -199 };
        const wall = window.cast(physics, origin, { x: 0, y: 0, z: 1 }, 12);
        if (wall && wall > 2) return stand([x, y, -199 + wall - 0.6], [x, y, -199 + wall + 7.4]);
      }
      throw new Error('no house');
    };
    return {
      campus: stand([-10.66, 60.7, -35.08], [-10.66, 60.7, -29.96]),
      street: street(),
      stairs: stand([-0.932, 55.05, -47.24], [4.188, 55.05, -47.24]),
      open: stand([1.5, 55.05, -61], [-6.5, 55.05, -61]),
    };
  });
  const safe = { hurt: 0, clear: false };
  expect(found).toMatchObject({ campus: safe, street: safe, stairs: safe, open: { clear: true } });
  expect(found.open.hurt).toBeGreaterThan(0);
});
