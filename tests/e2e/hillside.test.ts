import { expect, test } from './play';

// Start on the sloping lawn or lower terrace and walk towards the threshold.
// At the Lodge the boundary is the closed gate, below the house itself.
const approaches = [
  ['Eliot west', 111.33, 57.73, 53.15, 114.07, 60.25, 61.14],
  ['Eliot east', 115.53, 57.73, 51.71, 118.27, 60.25, 59.7],
  ['May', 119.01, 62.93, 71.47, 120.77, 65.25, 76.62],
  ['Lodge gate', 142.04, 75.3, 130.57, 141.69, 74.77, 129.06],
  ['Tang Chi Ngong street gate', 130.659, 42.71, -37.75, 129.17, 42.49, -34.25],
  ['Tang Chi Ngong', 133.32, 55.3, -16.64, 132.48, 57.2, -7.28],
  // At Shaw the glass entrance is inset behind the edge of the podium.
  ['Shaw Podium', 32.5, 56.3, 45.3, 32.5, 67.4, 62.72],
  ['Starr', -303.26, 51.81, -11.96, -302.58, 52.2, -16.81],
  ['Lady Ho Tung', -273.26, 50.14, -25.96, -272.58, 50.5, -30.81],
  ['Innovation Wing', 2.6, 60.37, 57.7, 2.6, 60.07, 56.24],
  ['Geological Museum', -7, 60.37, 64.8, -12.9, 60.07, 64.8],
  ['Innovation Wing Two', 15, 67.7, 55.6, 15, 67.4, 60.93],
  ['Chow Yei Ching loading bay', -142.55, 56.37, 19, -142.55, 56.07, 23.18],
  ['Chow Yei Ching upper walk', -142.55, 59.9, 19, -142.55, 59.6, 23.18],
  ['Hsu Long Sing', -115.4, 56.37, 19, -115.4, 56.07, 23.18],
  ['Simon Lee', -115.4, 59.9, 19, -115.4, 59.6, 23.18],
  ['Haking Wong 4/F', -82.7, 56.37, 19, -82.7, 56.07, 23.18],
  ['Haking Wong 5/F', -82.7, 59.9, 19, -82.7, 59.6, 23.18],
] as const;

test('Kit walks up the campus stairs without jumping and stops at the closed doors', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const reached = await page.evaluate((routes) => {
    const { game } = window;
    const { player, input } = game;
    game.director.start(99);
    const read = input.read.bind(input);
    let walking = false;
    input.read = (riding) => {
      const intent = read(riding);
      intent.y = walking ? -1 : 0;
      return intent;
    };
    return routes.map(([name, x, y, z, dx, dy, dz]) => {
      const heading = Math.atan2(dx - x, dz - z);
      player.teleport(x, y, z, heading);
      game.rig.snap(player.position, heading);
      walking = false;
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
      walking = true;
      const frames = 60 + 18 * Math.hypot(dx - x, dz - z);
      for (let i = 0; i < frames; i++) game.tick(1 / 30);
      const p = player.position;
      return {
        name,
        ahead: (dx - p.x) * Math.sin(heading) + (dz - p.z) * Math.cos(heading),
        // A crossfall on the approach to the Lodge can move Kit sideways.
        across: Math.abs((dx - p.x) * Math.cos(heading) - (dz - p.z) * Math.sin(heading)),
        height: Math.abs(dy - p.y),
      };
    });
  }, approaches);
  for (const { name, ahead, across, height } of reached) {
    expect.soft(ahead, name).toBeGreaterThan(0.25);
    expect.soft(ahead, name).toBeLessThan(0.45);
    expect.soft(across, name).toBeLessThan(0.7);
    expect.soft(height, name).toBeLessThan(0.1);
  }
});

test('Upper University Street joins both flights and the lower route stays open', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const points = await page.evaluate(() => {
    const { game } = window;
    const { player, input } = game;
    game.director.start(99);
    const read = input.read.bind(input);
    input.read = (riding) => {
      const intent = read(riding);
      intent.y = -1;
      return intent;
    };
    const p = player.position;
    function walk(x: number, z: number) {
      const limit = 120 + Math.ceil(15 * Math.hypot(x - p.x, z - p.z));
      for (let i = 0; i < limit && Math.hypot(x - p.x, z - p.z) > 0.14; i++) {
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
      }
      return { distance: Math.hypot(x - p.x, z - p.z), y: p.y };
    }
    // Walk uphill from the A2 bridge, descend and climb the east stair,
    // then follow the whole upper gallery to the west stair.
    player.teleport(-60, 56.35, -33, 0);
    const upper = [
      walk(-60, -10),
      walk(-60, 8),
      walk(-60, 20),
      walk(-60, 32),
      walk(-60, 20),
      walk(-66, 20),
      walk(-66, 6),
      walk(-66, 20),
      walk(-151, 20),
      walk(-151, 6),
    ];
    player.teleport(-151, 56.4, 20, Math.PI / 2);
    return [...upper, walk(-60, 20), walk(-60, 32)];
  });
  for (const [i, p] of points.entries()) {
    expect(p.distance).toBeLessThan(0.2);
    expect(p.y).toBeCloseTo([57.365, 58.844, 59.6, 60.28, 59.6, 59.6, 56, 59.6, 59.6, 56, 56.07, 56.07][i], 1);
  }
});

test('the lower arcade reaches both lab doors and returns via the Lily Pond steps', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const blocked = await page.evaluate(() => {
    const { game } = window;
    game.director.start(99);
    const { player, input } = game;
    const read = input.read.bind(input);
    input.read = (riding) => ({ ...read(riding), y: -1 });
    player.teleport(-25.6, 56.37, 44, 0);
    const p = player.position;
    for (const [x, z, y] of [
      [-25.6, 57.12, 60.07],
      [2.6, 57.12, 60.07],
      [-8, 57.12, 60.07],
      [-8, 64.8, 60.07],
      [-12, 64.8, 60.07],
      [-8, 64.8, 60.07],
      [-8, 84, 60.07],
      [-39, 84, 60.07],
      [-39, 62, 56],
      [-39, 49, 56.07],
    ]) {
      const target = { x, y, z };
      if (!game.navigation.reaches(p, target)) return { target, offMesh: p.toArray() };
      for (let i = 0; i < 600 && Math.hypot(x - p.x, z - p.z) > 0.17; i++) {
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
      }
      if (Math.abs(p.y - y) > 0.15 || Math.hypot(x - p.x, z - p.z) > 0.2) return { target, stuck: p.toArray() };
    }
    return null;
  });
  expect(blocked).toBeNull();
});

test('the exhibition terrace links the pond to the Shaw staircase', async ({ play, page }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const [up, down, crossing] = await page.evaluate(() => {
    const { game } = window;
    const { player, input } = game;
    game.director.start(99);
    const read = input.read.bind(input);
    input.read = (riding) => {
      const intent = read(riding);
      intent.y = -1;
      return intent;
    };
    player.teleport(-8, 60.3, 59.74, Math.PI / 2);
    const trip = [1, -1].map((direction) => {
      game.rig.snap(player.position, (direction * Math.PI) / 2);
      const target = direction === 1 ? 14 : -8;
      for (let i = 0; i < 700 && (target - player.position.x) * direction > 0; i++) game.tick(1 / 30);
      return { x: player.position.x, y: player.position.y, z: player.position.z };
    });
    // Climb from the library and turn around the western handrail onto
    // that same terrace. Each turn starts where the previous one ended.
    player.teleport(32.5, 56.3, 45.3, 0);
    const p = player.position;
    for (const [x, z] of [
      [32.5, 61.95],
      [29.5, 61.95],
      [29.5, 58.4],
      [15, 58.4],
    ]) {
      for (let i = 0; i < 320 && Math.hypot(x - p.x, z - p.z) > 0.14; i++) {
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
      }
    }
    return [...trip, { x: p.x, y: p.y, z: p.z }];
  });
  expect(up.x).toBeGreaterThanOrEqual(14);
  expect(up.y).toBeCloseTo(67.4, 1);
  expect(down.x).toBeLessThanOrEqual(-8);
  expect(down.y).toBeCloseTo(60.07, 1);
  expect(Math.abs(up.z - down.z)).toBeLessThan(0.3);
  expect(Math.hypot(crossing.x - 15, crossing.z - 58.4)).toBeLessThan(0.2);
  expect(crossing.y).toBeCloseTo(67.4, 1);
});
