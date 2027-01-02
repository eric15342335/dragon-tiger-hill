/** 蕭活煲仔飯 (Siuwoo Clay Pot Rice): stall outside Fairwood at Whitty Street selling $400 molotov clay pot rice. */
import { MOLOTOV } from '../../src/logic/fire';
import { SMOKE } from '../../src/logic/smoke';
import { expect, test } from './play';

test('Siuwoo Clay Pot Rice stands outside Fairwood at Whitty Street and sells takeaway clay pot rice for $400', async ({
  page,
  play,
}) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  const nearFairwood = await page.evaluate(() => {
    const stall = window.game.businesses.places.find((b) => b.id === 'claypot');
    if (!stall) return null;
    return {
      zh: stall.zh,
      en: stall.en,
      distance: Math.hypot(stall.x - -63.21, stall.z - -206.7),
    };
  });
  expect(nearFairwood).toMatchObject({ zh: '蕭活煲仔飯', en: 'SIUWOO CLAY POT RICE' });
  expect(nearFairwood?.distance).toBeLessThan(3);

  expect(await play.visit('claypot')).toBe(true);
  await play.press('enter');
  const menu = page.getByRole('region', { name: 'Siuwoo Clay Pot Rice' });
  await expect(menu).toBeVisible();
  const offer = menu.getByRole('button', { name: /Takeaway clay pot rice × 1.*\$400/u });
  await expect(offer).toHaveAttribute('aria-disabled', 'false');
  await offer.click();
  await expect(page.getByText(/Picked up a takeaway clay pot rice/u)).toBeVisible();
  await expect(offer).toHaveAttribute('aria-disabled', 'true');
  const after = await page.evaluate(() => ({
    cash: window.game.businesses.cash,
    claypot: window.game.combat.arms.loaded.claypot,
  }));
  expect(after).toEqual({ cash: 100, claypot: 1 });
  await play.press('kick');
});

test('throwing takeaway clay pot rice shatters into a 10s storm-proof fire that no boss dies of alone', async ({
  page,
  play,
}) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { player, rig, combat } = window.game;
    player.teleport(1.5, 55.3, -61, 0);
    rig.snap(player.position, 0);
    combat.give('claypot', 1);
  });
  await play.run(0.4);
  await page.keyboard.down('KeyY');
  await page.evaluate(() => window.game.tick(1 / 30));
  await page.keyboard.up('KeyY');
  const result = await page.evaluate(() => {
    const { game } = window;
    const { combat, gunmen } = game;
    const { fire } = combat;
    const at = game.player.position.clone();
    // Wait for the clay pot to leave the hand and shatter on impact.
    let sawClaypot = false;
    for (let i = 0; i < 120 && !fire.patches.length; i++) {
      if (fire.bombs[0]?.kind === 'claypot') sawClaypot = true;
      game.tick(1 / 30);
    }
    const patch = fire.patches[0];
    if (!patch) throw new Error('no claypot patch');
    const source = patch.source;
    const startLeft = patch.left;
    const afterTwoSecondsInStorm = (() => {
      gunmen.clear();
      gunmen.post(patch.p.clone(), 1, 0.2, ['pistol'], false);
      gunmen.post(patch.p.clone(), 1, 0.2, ['pistol'], true, 'wat');
      const crew = gunmen.list[0];
      const boss = gunmen.list[1];
      if (!crew || !boss) throw new Error('missing test targets');
      for (const g of [crew, boss]) {
        g.agent.teleport(patch.p);
        g.person.root.position.copy(patch.p);
      }
      // Step 2 full seconds at full storm (storm = 1) with no double-ticking.
      const prevUpdate = fire.update.bind(fire);
      for (let i = 0; i < 60; i++) {
        prevUpdate(1 / 30, 1, game.camera.quaternion, at, null);
      }
      const inPool = {
        leftAfter2s: patch.left,
        crewHp: crew.health,
        crewMost: crew.most,
        bossHp: boss.health,
        bossMost: boss.most,
      };
      // Move the boss 15m away out of the fire pool; he should keep burning just as fast.
      const away = patch.p.clone().setX(patch.p.x + 15);
      boss.agent.teleport(away);
      boss.person.root.position.copy(away);
      for (let i = 0; i < 30; i++) {
        prevUpdate(1 / 30, 1, game.camera.quaternion, at, null);
      }
      return {
        ...inPool,
        burnsFor: fire['alight'].get(boss.person)?.left ?? 0,
        bossHpOutOfPool: boss.health,
      };
    })();
    return {
      sawClaypot,
      source,
      startLeft,
      ...afterTwoSecondsInStorm,
      claypotLeft: combat.arms.loaded.claypot,
    };
  });
  expect(result.sawClaypot).toBe(true);
  expect(result.source).toBe('claypot');
  expect(result.claypotLeft).toBe(0);
  expect(result.startLeft).toBeGreaterThan(9.8);
  expect(result.startLeft).toBeLessThanOrEqual(10);
  expect(result.leftAfter2s).toBeCloseTo(8, 0);
  // 2 seconds at 20% max HP/s = 40% lost -> 60% remaining (allow +/- 1 beat = 5%).
  expect(result.crewHp).toBeGreaterThanOrEqual(result.crewMost * 0.54);
  expect(result.crewHp).toBeLessThanOrEqual(result.crewMost * 0.66);
  // a boss burns at most as fast as somebody with 150 health: 30 a second, give or take a beat
  expect(Math.abs(result.bossMost - result.bossHp - 60)).toBeLessThan(9);
  // and goes on burning after leaving the pool
  // an ordinary fire lets go of you after 2.5 seconds
  expect(result.burnsFor).toBeGreaterThan(8);
  expect(Math.abs(result.bossMost - result.bossHpOutOfPool - 90)).toBeLessThan(9);
});

test('clay pot rice bursts on a person or a wall without waiting for a fuse, and being taken away puts it out', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(() => {
    const { game } = window;
    const { fire } = game.combat;
    game.player.teleport(1.5, 55.3, -61, 0);
    for (let i = 0; i < 10; i++) game.tick(1 / 30);
    const from = game.player.position.clone();
    from.y += 1.4;
    const fly = (x: number, z: number) => {
      fire.clear();
      const start = from.clone();
      const dir = start.clone().set(x, -0.25, z).normalize();
      fire.throw(start, dir, 'claypot');
      let ticks = 0;
      while (!fire.patches.length && ticks < 150) {
        game.tick(1 / 30);
        ticks += 1;
      }
      const [patch] = fire.patches;
      return patch ? { ticks, gone: Math.hypot(patch.p.x - from.x, patch.p.z - from.z) } : null;
    };
    const open = fly(1, 0);
    game.gunmen.clear();
    game.gunmen.post(from.clone().set(from.x + 3, from.y - 1.4, from.z), 1, 0.2, ['pistol'], false);
    const [target] = game.gunmen.list;
    target.agent.teleport({ x: from.x + 3, y: from.y - 1.4, z: from.z });
    target.person.root.position.set(from.x + 3, from.y - 1.4, from.z);
    const person = fly(1, 0);
    game.gunmen.clear();
    // up against the nearest wall
    const ballistics = game.police['ballistics'];
    const ways = Array.from({ length: 16 }, (_, i) => {
      const dir = from.clone().set(Math.cos((i * Math.PI) / 8), 0, Math.sin((i * Math.PI) / 8));
      return { dir, far: ballistics.obstacle(from, dir, 60, null)?.distance ?? 60 };
    }).toSorted((a, b) => a.far - b.far);
    const [{ dir, far }] = ways;
    from.addScaledVector(dir, far - 2);
    const wall = fly(dir.x, dir.z);
    fire.throw(from.clone(), from.clone().set(1, 0, 0), 'claypot');
    game['harm'](1000);
    game.tick(1 / 30);
    game.respawn();
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    return { open, person, wall, left: [fire.patches.length, fire.bombs.length] };
  });
  expect(got.open?.gone).toBeGreaterThan(5);
  expect(got.person?.gone).toBeLessThan(4);
  expect(got.wall?.ticks).toBeLessThan(10);
  expect(got.wall?.gone).toBeGreaterThan(1);
  expect(got.wall?.gone).toBeLessThan(2.5);
  expect(got.left).toEqual([0, 0]);
});

test('a smoke grenade pops on landing in a clay pot fire, putting out the fire and people burning from it', async ({
  page,
  play,
}) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(
    ({ molotovRadius, molotovSeconds }) => {
      const { game } = window;
      const { combat, gunmen, player } = game;
      const { fire } = combat;
      player.teleport(1.5, 55.3, -61, 0);
      game.rig.snap(player.position, 0);
      fire.clear();
      gunmen.clear();
      const at = player.position.clone().set(-10, 55.05, -61);
      fire.ignite(at, molotovRadius, molotovSeconds, true, 0, 'claypot');
      gunmen.post(at.clone().setX(at.x + 1.5), 1, 0.2, ['pistol'], true, 'wat');
      gunmen.post(at.clone(), 1, 0.2, ['pistol'], true, 'wat');
      const [inside, outside] = gunmen.list;
      if (!inside || !outside) throw new Error('missing test targets');
      inside.agent.teleport(at.clone().setX(at.x + 1.5));
      inside.person.root.position.set(at.x + 1.5, at.y, at.z);
      outside.agent.teleport(at);
      outside.person.root.position.copy(at);
      for (let i = 0; i < 15; i++) fire.update(1 / 30, 0, game.camera.quaternion, player.position, null);
      const burningBefore = {
        inside: fire['alight'].has(inside.person),
        outside: fire['alight'].has(outside.person),
      };
      const away = player.position.clone().set(1.5, 55.05, -61);
      outside.agent.teleport(away);
      outside.person.root.position.copy(away);
      // Regular grenade fire beside the clay pot patch should not be extinguished by smoke.
      fire.ignite(at.clone().setX(at.x - 1.5), 1.8, 7, true, 0, 'grenade');
      let extinguished = 0;
      const prevExtinguish = fire.onExtinguish;
      fire.onExtinguish = (p) => {
        extinguished += 1;
        prevExtinguish(p);
      };
      fire.throw(at.clone().setY(at.y + 1.5), at.clone().set(0, -1, 0), 'smoke');
      let popFrames = 0;
      while (fire.smoke.clouds.length === 0 && popFrames < 60) {
        fire.update(1 / 30, 0, game.camera.quaternion, player.position, null);
        popFrames += 1;
      }
      const sources = fire.patches.map((p) => p.source);
      const afterPop = {
        insideAlight: fire['alight'].has(inside.person),
        outsideAlight: fire['alight'].has(outside.person),
        insideHp: inside.health,
        outsideHp: outside.health,
      };
      for (let i = 0; i < 30; i++) fire.update(1 / 30, 0, game.camera.quaternion, player.position, null);
      fire.onExtinguish = prevExtinguish;
      return {
        burningBefore,
        popFrames,
        extinguished,
        sources,
        afterPop,
        insideHpLater: inside.health,
        outsideHpLater: outside.health,
      };
    },
    { molotovRadius: MOLOTOV.radius, molotovSeconds: MOLOTOV.seconds },
  );
  expect(got.burningBefore).toEqual({ inside: true, outside: true });
  expect(got.popFrames).toBeLessThan(SMOKE.fuse * 30 * 0.5);
  expect(got.extinguished).toBeGreaterThanOrEqual(2);
  expect(got.sources).toEqual(['grenade']);
  expect(got.afterPop.insideAlight).toBe(false);
  expect(got.afterPop.outsideAlight).toBe(true);
  expect(got.insideHpLater).toBe(got.afterPop.insideHp);
  expect(got.outsideHpLater).toBeLessThan(got.afterPop.outsideHp);
});

test('a clay pot thrown into dense smoke is snuffed out, lights in a gap, and goes out when smoke returns', async ({
  page,
  play,
}) => {
  await play.speak('en-HK', 500);
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(
    ({ dispersal, refill }) => {
      const { game } = window;
      const { combat, gunmen, player } = game;
      const { fire } = combat;
      player.teleport(1.5, 55.3, -61, 0);
      game.rig.snap(player.position, 0);
      fire.clear();
      gunmen.clear();
      game['heat'](0);
      const at = player.position.clone().set(-10, 55.05, -61);
      let extinguished = 0;
      const prevExtinguish = fire.onExtinguish;
      fire.onExtinguish = (p) => {
        extinguished += 1;
        prevExtinguish(p);
      };
      const toss = () => {
        fire.throw(at.clone().setY(at.y + 1.5), at.clone().set(0, -1, 0), 'claypot');
        for (let i = 0; i < 60 && fire.bombs.length > 0; i++) game.tick(1 / 30);
      };
      fire.smoke.add(at);
      toss();
      const inSmoke = {
        patches: fire.patches.length,
        extinguished,
        heat: game.stats().heat,
      };
      fire.smoke.disperse(at, game.camera.quaternion);
      toss();
      const inGap = {
        patches: fire.patches.length,
        source: fire.patches[0]?.source ?? null,
        radius: fire.patches[0]?.radius ?? 0,
      };
      const frames = Math.ceil((dispersal + refill * 0.6) * 30);
      for (let i = 0; i < frames; i++) game.tick(1 / 30);
      const returned = {
        patches: fire.patches.length,
        extinguished,
        clouds: fire.smoke.clouds.length,
      };
      fire.onExtinguish = prevExtinguish;
      return { inSmoke, inGap, returned };
    },
    { dispersal: SMOKE.dispersal, refill: SMOKE.refill },
  );
  expect(got.inSmoke).toEqual({ patches: 0, extinguished: 1, heat: 0 });
  expect(got.inGap).toEqual({ patches: 1, source: 'claypot', radius: MOLOTOV.radius });
  expect(got.returned).toEqual({ patches: 0, extinguished: 2, clouds: 1 });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test('the clay pot rice key throws one pot', async ({ page, play }) => {
    await play.speak('en-HK', 500);
    await play.open();
    await play.start();
    await play.skipScenes();
    await page.evaluate(() => window.game.combat.give('claypot', 1));
    await play.run(0.4);
    const key = page.getByRole('button', { name: 'Throw clay pot rice' });
    await key.dispatchEvent('pointerdown');
    await play.run(0.1);
    await key.dispatchEvent('pointerup');
    await play.run(3);
    await expect(key).toHaveCount(0);
    expect(await page.evaluate(() => window.game.combat.arms.loaded.claypot)).toBe(0);
  });
});
