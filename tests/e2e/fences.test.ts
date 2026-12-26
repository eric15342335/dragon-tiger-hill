import { expect, test } from './play';

test('a roadside railing bends when nudged, breaks one section at speed and is stood up again out of sight', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(5);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { physics, player, vehicleRegistry, input } = game;
    const run = (n: number) => {
      for (let i = 0; i < n; i++) game.tick(1 / 60);
    };
    // sections are boxes two metres long that only bodies feel
    const rails: { at: { x: number; y: number; z: number }; along: number[]; on: () => boolean }[] = [];
    physics.forEachCollider((c) => {
      const half = c.halfExtents?.();
      if (!half || c.collisionGroups() >>> 16 !== 8 || Math.abs(half.x - 1) > 0.03 || Math.abs(half.y - 1.3) > 0.03)
        return;
      const { y: s, w } = c.rotation();
      const ry = 2 * Math.atan2(s, w);
      rails.push({ at: c.translation(), along: [Math.cos(ry), -Math.sin(ry)], on: () => c.isEnabled() });
    });
    const next = (r: (typeof rails)[number], way: number) =>
      rails.find(
        (o) =>
          Math.hypot(o.at.x - r.at.x - r.along[0] * way * 2, o.at.z - r.at.z - r.along[1] * way * 2) < 0.3 && o !== r,
      );
    // one in the middle of a straight run along Queen's Road West
    const one = rails.find((r) => r.at.x > 20 && Math.abs(r.at.z + 192) < 9 && next(r, 1) && next(r, -1));
    if (!one) throw new Error('no run of railing');
    const [left, right] = [next(one, 1), next(one, -1)];
    const { x, y, z } = one.at;
    const ground = y - 0.9;
    const level = (dx: number, dz: number) =>
      60 - (window.cast(physics, { x: x + dx, y: ground + 60, z: z + dz }, { x: 0, y: -1, z: 0 }, 80) ?? 0);
    // the road is the side a kerb's height down
    let [nx, nz] = [-one.along[1], one.along[0]];
    if (level(nx, nz) < level(-nx, -nz)) [nx, nz] = [-nx, -nz];
    // (nx, nz) now points to the pavement
    const heading = Math.atan2(nx, nz);
    player.teleport(x - nx * 12, ground + 0.4, z - nz * 12);
    const car = vehicleRegistry.spawn('taxi', x - nx * 4, ground + 0.4, z - nz * 4, heading, true);
    const read = input.read.bind(input);
    let [walk, jump] = [false, false];
    input.read = (riding) => {
      const intent = read(riding);
      intent.y = walk ? -1 : 0;
      intent.pressed.jump = jump;
      return intent;
    };
    /** Walks at the section from the road, and says how far past it that got and whether it was vaulted. */
    const stroll = (jumping: boolean) => {
      player.teleport(x - nx * 2, ground + 0.4, z - nz * 2, heading);
      game.rig.snap(player.position, heading);
      run(20);
      walk = true;
      let [past, vaulted] = [-2, false];
      for (let i = 0; i < 120; i++) {
        jump = jumping && i % 30 === 20;
        run(1);
        vaulted ||= player['vaulting'] !== null;
        past = Math.max(past, (player.position.x - x) * nx + (player.position.z - z) * nz);
      }
      walk = jump = false;
      // a late jump further on would still be in the air when the next stroll starts
      run(60);
      return { past, vaulted };
    };
    const stopped = stroll(false);
    const over = stroll(true);
    const ram = (speed: number) => {
      car.place(x - nx * 4, ground + 0.4, z - nz * 4, heading);
      run(60);
      car.body.setLinvel({ x: nx * speed, y: 0, z: nz * speed }, true);
      run(45);
    };
    ram(2.5);
    const parked = one.on();
    ram(10);
    // and then leans on the bent section from a standstill, with the throttle down
    player.board(car);
    let short = 9;
    for (let go = 0; go < 5; go++) {
      car.place(x - nx * 2.5, ground + 0.4, z - nz * 2.5, heading);
      walk = true;
      // much longer and it slides round and drives off along the railing
      for (let i = 0; i < 240; i++) {
        run(1);
        short = Math.min(short, (x - car.position.x) * nx + (z - car.position.z) * nz);
      }
      walk = false;
    }
    player.leave(() => false);
    player.teleport(x - nx * 12, ground + 0.4, z - nz * 12);
    const leant = one.on();
    const nudged = one.on();
    const health = car.health;
    ram(24);
    const rammed = { one: one.on(), left: left?.on(), right: right?.on() };
    const hurt = health - car.health;
    vehicleRegistry.remove(car);

    // on foot again, through the gap: nothing to vault there
    const gap = stroll(true);
    // far off it stays down while the camera looks its way, and stands again once it looks away
    const leave = (look: number) => {
      // Stand on the roof or street at the far end of the sightline. Dropping from a fixed height can knock Kit out.
      const [dx, dz] = [-nx * 120, -nz * 120];
      player.teleport(x + dx, ground + level(dx, dz) + 0.4, z + dz, look);
      game.rig.snap(player.position, look);
      run(2);
      return one.on();
    };
    const seenFromAfar = leave(heading);
    // the wide shadow map follows the player, who now stays put: only the railings can ask for it
    const { shadow } = game.world.sky.lamps.wide;
    const redrawn = () => {
      const asked = shadow.needsUpdate;
      shadow.needsUpdate = false;
      return asked;
    };
    run(60);
    redrawn();
    game.rig.snap(player.position, heading + Math.PI);
    run(60);
    const [back, afterRepair] = [one.on(), redrawn()];

    // a grenade dropped beside it
    player.teleport(x - nx * 12, ground + 0.4, z - nz * 12);
    run(60);
    redrawn();
    game.combat['fire'].throw(
      player.position.clone().set(x - nx, ground + 1, z - nz),
      player.position.clone().set(0, -1, 0),
    );
    run(300);
    const afterBreak = redrawn();
    return {
      afterRepair,
      afterBreak,
      parked,
      nudged,
      leant,
      short,
      rammed,
      hurt,
      stopped,
      over,
      gap,
      seenFromAfar,
      back,
      blown: !one.on(),
    };
  });
  expect(seen.parked).toBe(true);
  expect(seen.nudged).toBe(true);
  expect(seen.leant).toBe(true);
  expect(seen.short).toBeGreaterThan(1.5);
  expect(seen.rammed).toEqual({ one: false, left: true, right: true });
  expect(seen.hurt).toBeGreaterThan(5);
  expect(seen.stopped.past).toBeLessThan(0);
  expect(seen.over.vaulted).toBe(true);
  expect(seen.over.past).toBeGreaterThan(0.6);
  expect(seen.gap.vaulted).toBe(false);
  expect(seen.gap.past).toBeGreaterThan(0.6);
  expect(seen.seenFromAfar).toBe(false);
  expect(seen.back).toBe(true);
  expect(seen.blown).toBe(true);
  // the wide shadow map is asked for again
  expect([seen.afterRepair, seen.afterBreak]).toEqual([true, true]);
});
