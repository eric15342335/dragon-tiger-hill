/** Smoke grenades: sold at the dealer, thrown by hand, a screen for a while, and harmless. */
import { SMOKE } from '../../src/logic/smoke';
import { expect, type Play, test } from './play';

/** Starts in English with money in the pocket, past the opening scenes. */
const ready = async (play: Play) => {
  await play.speak('en-HK', 1000);
  await play.open();
  await play.start();
  await play.skipScenes();
};

/** The open forecourt: level ground with a clear line east to west. */
const forecourt = async (play: Play) => {
  await play.page.evaluate(() => {
    const { game } = window;
    game.player.teleport(1.5, 55.3, -61, 0);
    game.rig.snap(game.player.position, 0);
    game.gunmen.onShot = () => undefined;
    game.police.onShot = () => undefined;
  });
  await play.run(0.5);
};

/** One frame with the keyboard shortcut held down. */
const tapSmoke = async (play: Play) => {
  await play.page.keyboard.down('KeyN');
  await play.page.evaluate(() => window.game.tick(1 / 30));
  await play.page.keyboard.up('KeyN');
};

test('the gamepad keeps sprint, the map, the guide and the four throws separate', async ({ page, play }) => {
  await page.addInitScript(() => {
    const pad = {
      id: 'pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
  });
  await ready(play);
  const buttons = await page.evaluate(async () => {
    const pad = navigator.getGamepads()[0];
    if (!pad) throw new Error('no gamepad');
    const press = async (index: number) => {
      Object.assign(pad.buttons[index], { pressed: true, value: 1 });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const { held, pressed } = window.game.input.read(false);
      Object.assign(pad.buttons[index], { pressed: false, value: 0 });
      const { chart, guide, smoke, grenade, flashbang, claypot } = pressed;
      return Object.entries({ sprint: held.sprint, chart, guide, smoke, grenade, flashbang, claypot }).flatMap(
        ([name, on]) => (on ? name : []),
      );
    };
    const plain = [await press(5), await press(10), await press(13), await press(14), await press(15)];
    await press(6);
    Object.assign(pad.buttons[6], { pressed: true, value: 1 });
    return [...plain, await press(13), await press(14), await press(15)];
  });
  expect(buttons).toEqual([
    ['sprint'],
    ['sprint'],
    ['guide'],
    ['chart'],
    ['grenade'],
    ['claypot'],
    ['smoke'],
    ['flashbang'],
  ]);
});

test('the dealer sells one smoke grenade for $300, and the pick-up names it', async ({ page, play }) => {
  await ready(play);
  await play.visit('dealer');
  await play.press('enter');
  await expect(page.getByRole('heading', { name: /Uncle Ha/u })).toBeVisible();

  const listed = await page.evaluate(() => window.game.businesses.list().find((o) => 'gun' in o && o.gun === 'smoke'));
  expect(listed).toMatchObject({ kind: 'rounds', gun: 'smoke', count: 1, price: 300, full: false, ok: true });

  const menu = page.getByRole('region', { name: /Uncle Ha/u });
  const smoke = menu.getByRole('button', { name: /Smoke grenade/u });
  await expect(smoke).toContainText('× 1');
  await smoke.click();

  await expect(page.getByText(/Picked up a smoke grenade/u)).toBeVisible();
  const got = await page.evaluate(() => {
    const { game } = window;
    return {
      cash: game.businesses.cash,
      smoke: (game.combat.arms.loaded.smoke ?? 0) + (game.combat.arms.spare.smoke ?? 0),
    };
  });
  expect(got).toEqual({ cash: 700, smoke: 1 });
});

test('smoke is thrown by hand: one is spent at release, and it bursts into a drawn cloud, not a blast', async ({
  page,
  play,
}) => {
  await ready(play);
  await forecourt(play);
  await page.evaluate(() => window.game.combat.give('smoke', 1));
  await tapSmoke(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { combat } = game;
    const count = () => (combat.arms.loaded.smoke ?? 0) + (combat.arms.spare.smoke ?? 0);
    // the press has started a windup, but the canister is still in the pocket until the hand lets go
    const windup = { count: count(), bombs: combat.fire.bombs.length };
    let frames = 1;
    while (combat.fire.bombs.length === 0 && frames < 30) {
      game.tick(1 / 30);
      frames += 1;
    }
    const [bomb] = combat.fire.bombs;
    const released = {
      frames,
      seconds: frames / 30,
      spent: 1 - count(),
      bombs: combat.fire.bombs.length,
      kind: bomb?.kind ?? null,
    };
    let waited = 0;
    while (combat.fire.smoke.clouds.length === 0 && waited < 120) {
      game.tick(1 / 30);
      waited += 1;
    }
    // one more frame so the screen has drawn the cloud that was just born
    game.tick(1 / 30);
    const { smoke } = combat.fire;
    const cloud = smoke.clouds[0];
    return {
      windup,
      released,
      waited,
      clouds: smoke.clouds.length,
      cloud: cloud
        ? { x: cloud.x, y: cloud.y, z: cloud.z, radius: cloud.radius, height: cloud.height, left: cloud.left }
        : null,
      bombs: combat.fire.bombs.length,
      patches: combat.fire.patches.length,
      drawn: { visible: smoke.mesh.visible, count: smoke.mesh.count },
    };
  });
  expect(got.windup).toEqual({ count: 1, bombs: 0 });
  expect(got.released.frames).toBeGreaterThanOrEqual(2);
  expect(got.released.seconds).toBeGreaterThan(0.19);
  expect(got.released.seconds).toBeLessThan(0.35);
  expect(got.released).toMatchObject({ spent: 1, bombs: 1, kind: 'smoke' });
  expect(got.waited).toBeGreaterThanOrEqual(30);
  expect(got.waited).toBeLessThanOrEqual(42);
  expect(got.clouds).toBe(1);
  expect(got.cloud).not.toBeNull();
  expect(got.cloud?.radius).toBe(5);
  expect(got.cloud?.height).toBe(4.6);
  expect(got.cloud?.left).toBeGreaterThan(SMOKE.seconds - 0.1);
  expect(got.cloud?.left).toBeLessThanOrEqual(SMOKE.seconds);
  expect(got.bombs).toBe(0);
  expect(got.patches).toBe(0);
  expect(got.drawn.visible).toBe(true);
  expect(got.drawn.count).toBeGreaterThan(0);
});

test('a grenade opens a five-second gap in smoke when it explodes and leaves the remaining lifetime intact', async ({
  page,
  play,
}) => {
  await ready(play);
  await forecourt(play);
  const result = await page.evaluate(() => {
    const { game } = window;
    const { fire } = game.combat;
    const { smoke } = fire;
    const at = game.player.position.clone().set(-10, 55.05, -61);
    const eye = at.clone().setY(at.y + 1.5);
    const sight = () => game.combat['f'].ballistics.smoked(eye, game.player.position);
    const tick = () => game.tick(1 / 30);
    smoke.add(at);
    fire.throw(eye, at.clone().set(0, 0, 0));
    for (let i = 0; i < 30; i++) tick();
    const before = smoke.mesh.visible && sight();
    for (let i = 0; i < 30 && fire.bombs.length; i++) tick();
    const left = smoke.clouds[0].left;
    const blast = { fire: fire.patches.length, drawn: smoke.mesh.visible, blocked: sight() };
    for (let i = 0; i < 149; i++) tick();
    const gap = { drawn: smoke.mesh.visible, blocked: sight(), left: smoke.clouds[0].left };
    tick();
    const start = { drawn: smoke.mesh.visible, blocked: sight(), left: smoke.clouds[0].left };
    for (let i = 0; i < 15; i++) tick();
    const wisps = { drawn: smoke.mesh.visible, blocked: sight(), left: smoke.clouds[0].left };
    for (let i = 0; i < 45; i++) tick();
    const back = { drawn: smoke.mesh.visible, blocked: sight(), left: smoke.clouds[0].left };
    return { before, left, blast, gap, start, wisps, back };
  });
  expect(result.before).toBe(true);
  expect(result.blast).toEqual({ fire: 1, drawn: false, blocked: false });
  expect(result.gap).toEqual({ drawn: false, blocked: false, left: result.left });
  expect(result.start).toEqual(result.gap);
  expect(result.wisps).toMatchObject({ drawn: true, blocked: false });
  expect(result.wisps.left).toBeCloseTo(result.left - 0.5);
  expect(result.back).toMatchObject({ drawn: true, blocked: true });
  expect(result.back.left).toBeCloseTo(result.left - 2);
});

test('a cloud is still drawn with a moment left and gone soon after', async ({ play }) => {
  await ready(play);
  await forecourt(play);
  await play.page.evaluate(() => window.game.combat.give('smoke', 1));
  await tapSmoke(play);
  const got = await play.page.evaluate((life) => {
    const { game } = window;
    const { combat } = game;
    const smoke = combat.fire.smoke;
    for (let i = 0; i < 120 && smoke.clouds.length === 0; i++) game.tick(1 / 30);
    const step = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 30); i++) game.tick(1 / 30);
    };
    const first = { clouds: smoke.clouds.length, left: smoke.clouds[0]?.left ?? 0 };
    step(life - 1);
    const late = {
      clouds: smoke.clouds.length,
      left: smoke.clouds[0]?.left ?? 0,
      visible: smoke.mesh.visible,
      drawn: smoke.mesh.count,
    };
    step(2);
    const after = { clouds: smoke.clouds.length, visible: smoke.mesh.visible, drawn: smoke.mesh.count };
    return { first, late, after };
  }, SMOKE.seconds);
  expect(got.first.clouds).toBe(1);
  expect(got.first.left).toBeGreaterThan(SMOKE.seconds - 0.1);
  expect(got.late.clouds).toBe(1);
  expect(got.late.left).toBeGreaterThan(0);
  expect(got.late.left).toBeLessThan(1.1);
  expect(got.late.visible).toBe(true);
  expect(got.late.drawn).toBeGreaterThan(0);
  expect(got.after).toEqual({ clouds: 0, visible: false, drawn: 0 });
});

test('a gunman sees and shoots across open ground, loses you in smoke, and finds you again when it clears', async ({
  page,
  play,
}) => {
  await ready(play);
  await forecourt(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { gunmen, player, combat } = game;
    gunmen.clear();
    const you = { x: 1.5, y: 55.05, z: -61 };
    const spot = { x: -12.5, y: 55.05, z: -61 };
    gunmen.post(spot, 1, 0.5, ['pistol'], false);
    const g = gunmen.standing.at(0);
    if (!g) throw new Error('no gunman');
    // hold his ground while he watches, so the only thing that changes is the smoke between us
    g.plan = 'hold';
    g.think = 1e9;
    g.wait = 0;
    g.glance = 0;
    let shots = 0;
    gunmen.onShot = () => {
      shots += 1;
    };
    const hold = () => {
      player.teleport(you.x, you.y, you.z, 0);
      g.agent.teleport(spot);
    };
    const watch = (seconds: number) => {
      const frames = Math.round(seconds * 30);
      let sighted = 0;
      for (let i = 0; i < frames; i++) {
        hold();
        game.tick(1 / 30);
        if (g.sighted) sighted += 1;
      }
      const firing = shots;
      shots = 0;
      return { frames, firing, sighted };
    };
    const open = watch(4);

    combat.give('smoke', 1);
    const read = game.input.read.bind(game.input);
    let press = true;
    game.input.read = (riding, seconds) => {
      const intent = read(riding, seconds);
      intent.pressed.smoke = press;
      press = false;
      return intent;
    };
    for (let i = 0; i < 150 && combat.fire.smoke.clouds.length === 0; i++) {
      hold();
      game.tick(1 / 30);
    }
    game.input.read = read;
    const cloud = combat.fire.smoke.clouds[0];
    if (!cloud) throw new Error('no smoke cloud');
    // stand the live cloud on the clear, open line between them
    cloud.x = -5.5;
    cloud.y = you.y;
    cloud.z = you.z;
    hold();
    game.tick(1 / 30);

    const ballistics = combat['f'].ballistics;
    const eye = g.person.root.position.clone();
    eye.y += 1.55;
    const mark = { position: player.position, speed: 0, vehicle: null };
    const through = {
      smoked: ballistics.smoked(eye, player.position.clone().setY(player.position.y + 1)),
      clear: ballistics.showing(eye, mark).length,
      seen: ballistics.seen(eye, mark).length,
    };
    // let his glance land on the smoke before counting
    g.glance = 0;
    shots = 0;
    for (let i = 0; i < 6; i++) {
      hold();
      game.tick(1 / 30);
    }
    shots = 0;
    const blocked = watch(4);
    // it hides him for the whole of the cloud's life, not just at first
    let remaining = 0;
    let seenWhileBlocked = 0;
    while (combat.fire.smoke.clouds.length > 0 && remaining < 42 * 30) {
      hold();
      game.tick(1 / 30);
      remaining += 1;
      if (combat.fire.smoke.clouds.length > 0 && g.sighted) seenWhileBlocked += 1;
    }
    const throughLife = { frames: remaining, firing: shots, sighted: seenWhileBlocked };
    shots = 0;
    g.glance = 0;
    const restored = watch(4);
    const after = {
      smoked: ballistics.smoked(eye, player.position.clone().setY(player.position.y + 1)),
      seen: ballistics.seen(eye, mark).length,
    };
    return { open, through, blocked, throughLife, restored, clouds: combat.fire.smoke.clouds.length, after };
  });
  expect(got.open.firing).toBeGreaterThan(0);
  expect(got.open.sighted).toBeGreaterThan(0);
  expect(got.through.smoked).toBe(true);
  expect(got.through.clear).toBeGreaterThan(0);
  expect(got.through.seen).toBe(0);
  expect(got.blocked).toMatchObject({ firing: 0, sighted: 0 });
  expect(got.throughLife.frames).toBeGreaterThan(30 * (SMOKE.seconds - 5));
  expect(got.throughLife.firing).toBe(0);
  expect(got.throughLife.sighted).toBe(0);
  expect(got.clouds).toBe(0);
  expect(got.after.smoked).toBe(false);
  expect(got.after.seen).toBeGreaterThan(0);
  expect(got.restored.firing).toBeGreaterThan(0);
  expect(got.restored.sighted).toBeGreaterThan(0);
});

test('foot officers and patrol cars cannot see you through live smoke, and see you once it clears', async ({
  page,
  play,
}) => {
  await ready(play);
  await forecourt(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { police, player, combat, vehicleRegistry, gunmen } = game;
    gunmen.clear();
    const you = player.position.clone();
    // an officer on foot, as in the cover tests
    for (let i = 0; i < 300 && police.guards.length === 0; i++) {
      game.crime('joyride');
      game.tick(1 / 30);
    }
    const [officer] = police.guards;
    if (!officer) throw new Error('no officer');
    police.guards.length = 1;
    for (const u of police.units.splice(0)) vehicleRegistry.remove(u.car);
    const spot = { x: you.x - 14, y: you.y, z: you.z };
    officer.agent.teleport(spot);
    // nobody new turns up or chases meanwhile: the direct checks below are what is being measured
    game['heat'](0);
    const force = { foot: 1, cars: 0, armed: false, skill: 0, grabs: true, search: 12, tips: Infinity, rest: 0 };
    const foot = () => {
      officer.agent.teleport(spot);
      return police['stepGuard'](officer, 1 / 30, player, force, []);
    };
    const openFoot = foot();
    const car = vehicleRegistry.spawn('patrol', spot.x, spot.y, spot.z, 0, true);
    const sight = () => police['sight'](car.position.x, car.position.y + 1.9, car.position.z, player.position, 75);
    const openCar = sight();

    combat.give('smoke', 1);
    const read = game.input.read.bind(game.input);
    let press = true;
    game.input.read = (riding, seconds) => {
      const intent = read(riding, seconds);
      intent.pressed.smoke = press;
      press = false;
      return intent;
    };
    for (let i = 0; i < 150 && combat.fire.smoke.clouds.length === 0; i++) {
      player.teleport(you.x, you.y, you.z, 0);
      game.tick(1 / 30);
    }
    game.input.read = read;
    const cloud = combat.fire.smoke.clouds[0];
    if (!cloud) throw new Error('no smoke cloud');
    // the live cloud stands between the officer or car, fourteen metres west, and the player
    cloud.x = you.x - 7;
    cloud.y = you.y;
    cloud.z = you.z;
    player.teleport(you.x, you.y, you.z, 0);
    game.tick(1 / 30);
    const hidden = { foot: foot(), car: sight(), clouds: combat.fire.smoke.clouds.length };
    // let the cloud burn out, then look again from the same places
    combat.fire.smoke.clouds[0].left = 0.25;
    for (let i = 0; i < 30; i++) {
      player.teleport(you.x, you.y, you.z, 0);
      game.tick(1 / 30);
    }
    const cleared = { foot: foot(), car: sight(), clouds: combat.fire.smoke.clouds.length };
    return { openFoot, openCar, hidden, cleared };
  });
  expect(got.openFoot).toBe(true);
  expect(got.openCar).toBe(true);
  expect(got.hidden).toEqual({ foot: false, car: false, clouds: 1 });
  expect(got.cleared).toEqual({ foot: true, car: true, clouds: 0 });
});

test('smoke only hides: the canister bursts without a bang, a fire or a scratch', async ({ page, play }) => {
  await ready(play);
  await forecourt(play);
  const got = await page.evaluate(() => {
    const { game } = window;
    const { combat } = game;
    let booms = 0;
    let bursts = 0;
    const boom = combat.fire.onBoom;
    combat.fire.onBoom = (at) => {
      booms += 1;
      boom(at);
    };
    const burst = combat.fire.onSmoke;
    combat.fire.onSmoke = (at) => {
      bursts += 1;
      burst(at);
    };
    const health = game.stats().health;
    combat.give('smoke', 1);
    const read = game.input.read.bind(game.input);
    let press = true;
    game.input.read = (riding, seconds) => {
      const intent = read(riding, seconds);
      intent.pressed.smoke = press;
      press = false;
      return intent;
    };
    for (let i = 0; i < 150 && combat.fire.smoke.clouds.length === 0; i++) game.tick(1 / 30);
    game.input.read = read;
    // time enough for any fire, blast or hurt to show
    for (let i = 0; i < 45; i++) game.tick(1 / 30);
    return {
      booms,
      bursts,
      healthLost: health - game.stats().health,
      clouds: combat.fire.smoke.clouds.length,
      bombs: combat.fire.bombs.length,
      patches: combat.fire.patches.length,
      blastVisible: combat.fire.blast.group.children.filter((mesh) => mesh.visible).length,
      heat: game.stats().heat,
    };
  });
  expect(got).toMatchObject({ booms: 0, bursts: 1, healthLost: 0, clouds: 1, bombs: 0, patches: 0, blastVisible: 0 });
  expect(got.heat).toBe(0);
});

test('the signal falls at half speed while you stand in smoke', async ({ page, play }) => {
  await ready(play);
  const fallen = await page.evaluate(() => {
    const { game } = window;
    const { player, combat, police } = game;
    // nobody ever sees you, so that only the smoke counts
    police['sight'] = () => false;
    police['spots'] = () => false;
    const wait = () => {
      game['heat'](60);
      for (let i = 0; i < 18 * 30; i++) game.tick(1 / 30);
      return 60 - game.stats().heat;
    };
    combat.fire.smoke.add(player.position);
    const inside = wait();
    combat.fire.clear();
    return { inside, outside: wait() };
  });
  expect(fallen.outside).toBeGreaterThan(20);
  expect(fallen.inside / fallen.outside).toBeCloseTo(0.5, 1);
});
