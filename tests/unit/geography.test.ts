import { expect, it, vi } from 'vitest';

import { NET, directions } from '../../src/actors/vehicles/road-network';
import { PLACES, road, roadName, roadsNear } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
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
it('reaches the junctions in order across town and uphill', () => {
  for (const id of ['DVR', 'QRW']) crossings(id, ['HIL', 'WAT', 'WES', 'CEN']);
  for (const id of ['WAT', 'WES', 'CEN']) crossings(id, ['CRW', 'DVR', 'QRW', 'THI', 'PFL']);
  crossings('THI', ['WAT', 'WES', 'CEN']);
  expect.soft(road('PKF').z[0], 'Pokfield ends inland').toBeGreaterThan(-190);
});

it('keeps the chase alignment continuous as the name changes at Water Street', () => {
  const r = road('PFL');
  expect(
    roadName(
      r,
      r.x.findIndex((x) => x < 200),
    ),
  ).toMatchObject({ id: 'BON', zh: '般咸道' });
  expect(
    roadName(
      r,
      r.x.findIndex((x) => x < -40),
    ),
  ).toMatchObject({ id: 'PFL', zh: '薄扶林道' });
  expect(directions({ x: 205, y: 40, z: -80 }, { x: -60, y: 46, z: -54 }).every((e) => e.road === 'PFL')).toBe(true);
});
it('leaves Centre Street open below Queen’s Road and routes through traffic around the escalators', () => {
  const r = road('CEN');
  const links = NET.edges()
    .map((e) => NET.getEdgeAttributes(e))
    .filter((e) => e.road === r.id);
  expect(links.length).toBeGreaterThan(0);
  expect(Math.max(...links.flatMap((e) => [r.z[e.from], r.z[e.to]]))).toBeLessThan(-221);
  const route = directions({ x: 273, y: 7.4, z: -224 }, { x: 269, y: 39, z: -69 });
  expect(route.some((e) => ['WES', 'WAT', 'EAS'].includes(e.road))).toBe(true);
});
it('joins Pokfield and Smithfield at grade and connects both ends of Water Street', () => {
  crossings('PKF', ['SMI', 'PFL']);
  crossings('SMI', ['DVR', 'QRW', 'PKF']);
  const streets = road('WAT');
  const from = { x: -20, y: 3.6, z: -312 },
    to = { x: -20, y: 45.7, z: -57 };
  // At the exact crossing the route can begin with a zero-metre leg on Connaught Road.
  const path = directions(from, to).filter((s) => s.length > 0);
  expect(path).toHaveLength(4);
  expect(path.every((s) => s.road === streets.id)).toBe(true);
});
