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
  ['Shaw Podium', 112.5, 57.3, 99.16, 112.5, 67.4, 114.12],
  ['Starr', -303.26, 51.81, -11.96, -302.58, 52.2, -16.81],
  ['Lady Ho Tung', -273.26, 50.14, -25.96, -272.58, 50.5, -30.81],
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
