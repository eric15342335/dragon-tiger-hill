import { expect, test } from './play';

test('Star Seafood gets one ambulance when the last smoke clears, with sirens even at rest', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { game } = window;
    // Across the kerb, looking straight at the restaurant sign.
    game.player.teleport(181.4, 4.75, -283.5, -2.6);
    game.rig.snap(game.player.position, -2.6);
    game.combat.give('smoke', 1);
  });
  await play.run(0.5);
  await page.keyboard.down('KeyN');
  await play.run(1 / 30);
  await page.keyboard.up('KeyN');
  await play.run(2);
  const result = await page.evaluate(() => {
    const { game } = window;
    const { smoke } = game.combat.fire;
    const [first] = smoke.clouds;
    if (!first || Math.hypot(first.x - 175.56, first.z + 292.9) > 5) throw new Error('Missed the restaurant');
    const ambulances = () => game.vehicleRegistry.all.filter((v) => v.kind === 'ambulance');
    const tick = () => game.tick(1 / 30);
    // A second cloud on the pavement delays the call. Smoke up the street has no say.
    first.left = 0.05;
    smoke.add(game.player.position.clone().set(177, 4.56, -290));
    smoke.clouds[1].left = 0.15;
    smoke.add(game.player.position.clone().set(160, 4.4, -266));
    tick();
    tick();
    const early = ambulances().length;
    let quiet = 0;
    const update = game.audio.update.bind(game.audio);
    game.audio.update = (s) => {
      if (ambulances().length && s.siren <= 0) quiet++;
      update(s);
    };
    for (let i = 0; i < 4; i++) tick();
    const [car] = ambulances();
    const called = ambulances().length;
    const away = () => (car ? Math.hypot(car.position.x - 175.56, car.position.z + 292.9) : null);
    const start = away();
    for (let i = 0; i < 10 * 30; i++) tick();
    const stop = away();
    const speed = car?.speed;
    const heat = game.stats().heat;
    if (car) {
      game.board(car);
      tick();
    }
    game.audio.update = update;
    return { early, called, start, stop, speed, heat, quiet, count: ambulances().length };
  });
  expect(result.early).toBe(0);
  expect(result.called).toBe(1);
  expect(result.start).toBeGreaterThan(15);
  expect(result.stop).toBeLessThan(12);
  expect(result.speed).toBeCloseTo(0, 1);
  expect(result.heat).toBe(0);
  expect(result.count).toBe(1);
  expect(result.quiet).toBe(0);
});
