/** A few people stand and smoke on the street, never on campus, and drop it to run like anyone else. */
import { road } from '../../src/world/layout';
import { expect, test } from './play';

test('smokers stand by the kerb or a wall, only a few at once, and drop the cigarette to flee', async ({ play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const r = road('QRW');
  const i = r.n >> 1;
  const off = r.hw + r.walk / 2;
  const seen = await play.page.evaluate(
    ([x, y, z]) => {
      const { game } = window;
      game.player.teleport(x, y, z, 0);
      const run = (s: number) => {
        for (let t = 0; t < s; t += 1 / 30) game.tick(1 / 30);
      };
      run(20);
      const lit = () => game.crowd.walks.filter((w) => w.smoke !== undefined);
      const smokers = lit();
      const places = smokers.map((w) => ({ x: w.person.root.position.x, z: w.person.root.position.z }));
      run(3);
      const moved = smokers.map((w, n) =>
        // who has finished walks on
        w.smoke === undefined
          ? 0
          : Math.hypot(w.person.root.position.x - places[n].x, w.person.root.position.z - places[n].z),
      );
      const first = smokers.find((w) => w.smoke !== undefined);
      const at = first?.person.root.position;
      const from = at ? { x: at.x, z: at.z } : { x: 0, z: 0 };
      if (at) game.crowd.scare(at.x + 1, at.y, at.z, 6);
      run(2);
      return {
        count: smokers.length,
        places,
        moved,
        stillLit: first?.smoke !== undefined,
        fled: first ? Math.hypot(first.person.root.position.x - from.x, first.person.root.position.z - from.z) : 0,
      };
    },
    [r.x[i] - r.tz[i] * off, r.y[i] + 0.3, r.z[i] + r.tx[i] * off],
  );
  expect(seen.count).toBeGreaterThan(0);
  expect(seen.count).toBeLessThanOrEqual(4);
  // nobody on the campus, which starts south of Bonham Road
  expect(seen.places.every((p) => p.z < -50)).toBe(true);
  expect(Math.max(...seen.moved)).toBeLessThan(0.3);
  expect(seen.stillLit).toBe(false);
  expect(seen.fled).toBeGreaterThan(2);
});
