import { expect, it } from 'vitest';

import { PLACES, road, roadsNear } from '../../src/world/layout';

function place(id: string) {
  const p = PLACES.find((q) => q.id === id);
  if (!p) throw new Error(id);
  return p;
}
it('keeps the campus and battery on the surveyed sides of Main Building', () => {
  const main = place('main');
  expect.soft(place('hhy').z, 'Hung Hing Ying to north').toBeLessThan(main.z - 20);
  expect.soft(Math.abs(place('hhy').x - main.x), 'HHY faces entrance').toBeLessThan(15);
  expect.soft(place('library').z, 'Library south').toBeGreaterThan(main.z);
  expect.soft(place('museum').x, 'Museum east').toBeGreaterThan(main.x);
  expect.soft(place('museum').z, 'Museum south').toBeGreaterThan(main.z);
  expect.soft(place('battery').x, 'Battery west').toBeLessThan(main.x);
  expect.soft(place('battery').z, 'Battery south').toBeGreaterThan(main.z);
});
it('reaches the junctions in order across town and uphill', () => {
  function crossings(id: string, other: string[]) {
    const r = road(id);
    let last = -1;
    for (const name of other) {
      const i = r.x.findIndex((x, j) =>
        roadsNear(x, r.z[j], 3).some((n) => n.road.id === name && Math.abs(n.y - r.y[j]) < 1),
      );
      expect.soft(i, id + ' meets ' + name + ' in order').toBeGreaterThan(last);
      last = i;
    }
  }
  for (const id of ['DVR', 'QRW']) crossings(id, ['HIL', 'WAT', 'WES', 'CEN']);
  for (const id of ['WAT', 'WES', 'CEN']) crossings(id, ['CRW', 'DVR', 'QRW', 'THI', 'PFL']);
  crossings('THI', ['WAT', 'WES', 'CEN']);
  expect.soft(road('PKF').z[0], 'Pokfield ends inland').toBeGreaterThan(-190);
});
