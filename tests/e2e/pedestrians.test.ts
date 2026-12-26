/** People keep to the pavement, and are on a carriageway only where they are crossing it. */
import { road } from '../../src/world/layout';
import { jaywalking } from '../../src/world/streets/junctions';
import { expect, test } from './play';

/** Streets in different parts of the town, each seen from its own pavement, and the campus. */
const PLACES = ['DVR', 'QRW', 'PFL', 'WES'].map((id) => {
  const r = road(id);
  const i = r.n >> 1;
  const o = r.hw + r.walk / 2;
  return [r.x[i] - r.tz[i] * o, r.y[i] + 0.3, r.z[i] + r.tx[i] * o];
});

test('people stay on the pavement unless they are crossing', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const calm = await page.evaluate(
    (places) => {
      const { game } = window;
      const found: [number, number, number][] = [];
      for (const [x, y, z] of places) {
        game.player.teleport(x, y, z, 0);
        for (let frame = 0; frame < 30 * 75; frame++) {
          game.tick(1 / 30);
          if (frame % 30 !== 0) continue;
          for (const { dead, scared, person } of game.crowd.walks) {
            const at = person.root.position;
            // whoever runs for their life may run where they like
            if (dead < 0 && scared <= 0) found.push([at.x, at.y, at.z]);
          }
        }
      }
      return found;
    },
    [...PLACES, [1.5, 55.3, -65]],
  );
  expect(calm.length).toBeGreaterThan(2000);
  // 3.4% walked the carriageway before it was made costly; what is left is kerbs cut and shoulders brushed
  expect(calm.filter(([x, y, z]) => jaywalking(x, y, z)).length / calm.length).toBeLessThan(0.02);
});
