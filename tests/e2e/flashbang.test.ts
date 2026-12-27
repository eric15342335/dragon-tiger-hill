import { expect, test } from './play';

test('a $200 flashbang leaves the hand and whites out the screen for one second without a damaging blast', async ({
  page,
  play,
}) => {
  await play.speak('en-HK', 200);
  await play.open();
  await page.evaluate(() => window.game.begin());
  await play.skipScenes();
  await play.visit('dealer');
  await play.press('enter');
  const offer = page.getByRole('button', { name: /Flashbang × 1.*\$200/u });
  await expect(offer).toBeVisible();
  await play.draw('Flashbang at the dealer');
  await offer.click();
  await expect(offer).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Picked up a Flashbang')).toBeVisible();
  await play.press('kick');
  await page.keyboard.down('KeyZ');
  const pocket = await page.evaluate(() => {
    const { game } = window;
    game.tick(1 / 30);
    return { cash: game.businesses.cash, left: game.combat.arms.loaded.flashbang };
  });
  await page.keyboard.up('KeyZ');
  expect(pocket).toEqual({ cash: 0, left: 1 });
  await play.run(0.3);
  const result = await page.evaluate(() => {
    const { game } = window;
    const { fire, arms } = game.combat;
    const kind = fire.bombs[0]?.kind;
    for (let i = 0; i < 90 && fire.bombs.length; i++) game.tick(1 / 30);
    const overlay = document.querySelector('.flashbang');
    if (!overlay) throw new Error('missing flash overlay');
    const sample = (seconds: number) => {
      game.tick(seconds);
      return Number(getComputedStyle(overlay).opacity);
    };
    const fadeIn = sample(0.05);
    const white = sample(0.1);
    for (let i = 0; i < 6; i++) game.tick(0.1);
    const fadeOut = sample(0.05);
    game.tick(0.1);
    const clear = sample(0.1);
    return {
      kind,
      left: arms.loaded.flashbang,
      fire: fire.patches.length,
      smoke: fire.smoke.clouds.length,
      health: game.stats().health,
      colour: getComputedStyle(overlay).backgroundColor,
      fadeIn,
      white,
      fadeOut,
      clear,
    };
  });
  expect(result).toEqual({
    kind: 'flashbang',
    left: 0,
    fire: 0,
    smoke: 0,
    health: 100,
    colour: 'rgb(255, 255, 255)',
    fadeIn: expect.closeTo(0.5),
    white: 1,
    fadeOut: expect.closeTo(0.5),
    clear: expect.closeTo(0),
  });
});

test('a flashbang interrupts pursuit, gunfire and pedestrian movement for five seconds', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { player, rig } = window.game;
    player.teleport(1.5, 55.3, -61, 0);
    rig.snap(player.position, 0);
  });
  await play.run(1);
  const result = await page.evaluate(() => {
    const { game } = window;
    const { player, combat, gunmen, police, crowd, vehicleRegistry } = game;
    const at = player.position.clone();
    const spot = (dx: number) => at.clone().setX(at.x + dx);
    gunmen.clear();
    gunmen.post(spot(-4), 1, 0.5, ['pistol'], false);
    const [gunman] = gunmen.standing;
    for (let i = 0; i < 20 && !police.guards.length; i++) police['addGuard'](at);
    const [guard] = police.guards;
    const [walker, far] = crowd.walks.filter((w) => w.dead < 0);
    const car = vehicleRegistry.spawn('patrol', at.x + 8, at.y + 0.3, at.z, 0, true);
    police.units.push({ car, path: [], replan: 0, stuck: 0, sees: true, reverse: 0, guess: { x: 0, z: 0 } });
    const [unit] = police.units;
    for (const [who, p] of [
      [guard, spot(-1)],
      [walker, spot(3)],
      [far, spot(16)],
    ] as const) {
      who.agent.teleport(p);
      who.person.root.position.copy(p);
    }
    let shots = 0;
    gunmen.onShot = police.onShot = () => {
      shots++;
    };
    guard.sees = gunman.sighted = true;
    guard.seen = gunman.seen = 3;
    guard.wait = gunman.wait = 0;
    const force = { foot: 1, cars: 1, armed: true, skill: 1, grabs: true, search: 12, tips: Infinity };
    const inputs = new Map();
    const frame = () => {
      const dt = 1 / 30;
      combat.fire.update(dt, 0, game.camera.quaternion, at, null);
      gunmen.update(dt, player, game.camera.position);
      crowd.update(dt, at, [], null, 0);
      return police.update(dt, player, force, inputs);
    };
    combat.fire.onFlash(at);
    const people = [guard, gunman, walker];
    const start = people.map((who) => who.person.root.position.clone());
    let seen = false;
    for (let i = 0; i < 149; i++) if (frame()) seen = true;
    const during = {
      stunned: people.every((who) => who.stunned),
      far: !!far.stunned,
      still: people.every((who, i) => who.person.root.position.equals(start[i])),
      health: people.map((who) => who.health),
      aiming: gunman.sighted || guard.sees || unit.sees,
      grabbing: police.nearest < 2,
      brake: inputs.get(car)?.handbrake,
      shots,
      seen,
    };
    frame();
    return {
      during,
      recovered: [...people, unit].every((who) => !who.stunned),
      looking: guard.sees && gunman.sighted,
      walking: walker.agent.maxSpeed > 1,
    };
  });
  expect(result).toEqual({
    during: {
      stunned: true,
      far: false,
      still: true,
      health: [100, 100, 60],
      aiming: false,
      grabbing: false,
      brake: true,
      shots: 0,
      seen: false,
    },
    recovered: true,
    looking: true,
    walking: true,
  });
});
