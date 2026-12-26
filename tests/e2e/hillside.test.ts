import { expect, test } from './play';

// Start on the sloping lawn or lower terrace and walk towards the threshold.
// At the Lodge the boundary is the closed gate, below the house itself.
const approaches = [
  ['Eliot west', 211.83, 69.96, 110.85, 214.57, 71.7, 118.84],
  ['Eliot east', 216.03, 69.18, 109.41, 218.77, 71.7, 117.4],
  ['May', 219.91, 73.17, 128.97, 221.67, 75.3, 134.12],
  ['Lodge gate', 177.64, 74.01, 135.3, 178.49, 74.08, 136.59],
  ['Tang Chi Ngong', 244.32, 52.27, -11.64, 243.48, 54.4, -2.28],
  // At Shaw the glass entrance is inset behind the edge of the podium.
  ['Shaw Podium', 112.5, 57.3, 96.66, 112.5, 67.4, 111.62],
  ['Starr', -303.26, 51.81, -11.96, -302.58, 52.2, -16.81],
  ['Lady Ho Tung', -273.26, 50.14, -25.96, -272.58, 50.5, -30.81],
  ['Innovation Wing', -21.6, 60.37, 84, -21.6, 60.07, 75.64],
  ['Geological Museum', -42, 60.37, 86, -48.2, 60.07, 86],
  ['Innovation Wing Two', 95, 67.7, 104.5, 95, 67.4, 109.83],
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
    player.teleport(44, 60.3, 104.8, Math.PI / 2);
    const trip = [1, -1].map((direction) => {
      game.rig.snap(player.position, (direction * Math.PI) / 2);
      const target = direction === 1 ? 94 : 44;
      for (let i = 0; i < 700 && (target - player.position.x) * direction > 0; i++) game.tick(1 / 30);
      return { x: player.position.x, y: player.position.y, z: player.position.z };
    });
    // Climb from the library and turn around the western handrail onto
    // that same terrace. Each turn starts where the previous one ended.
    player.teleport(112.5, 57.3, 96.66, 0);
    const p = player.position;
    for (const [x, z] of [
      [112.5, 110.85],
      [109.5, 110.85],
      [109.5, 107.3],
      [95, 107.3],
    ]) {
      for (let i = 0; i < 320 && Math.hypot(x - p.x, z - p.z) > 0.14; i++) {
        game.rig.snap(p, Math.atan2(x - p.x, z - p.z));
        game.tick(1 / 30);
      }
    }
    return [...trip, { x: p.x, y: p.y, z: p.z }];
  });
  expect(up.x).toBeGreaterThanOrEqual(94);
  expect(up.y).toBeCloseTo(67.4, 1);
  expect(down.x).toBeLessThanOrEqual(44);
  expect(down.y).toBeCloseTo(60, 1);
  expect(Math.abs(up.z - down.z)).toBeLessThan(0.3);
  expect(Math.hypot(crossing.x - 95, crossing.z - 107.3)).toBeLessThan(0.2);
  expect(crossing.y).toBeCloseTo(67.4, 1);
});
