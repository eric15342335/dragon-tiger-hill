import { expect, it, vi } from 'vitest';

import places from '../../references/places.json';
import { toGame } from '../../scripts/lib/references';
import { NET, directions } from '../../src/actors/vehicles/road-network';
import { PLACES, road, roadName, roadsNear } from '../../src/world/layout';
import { JUNCTIONS } from '../../src/world/streets/junctions';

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
it('keeps the hilltop and the Pokfield junction on their survey controls', () => {
  const pokfield = road('PKF');
  for (const [name, actual] of [
    ['Pinewood Battery', place('battery')],
    ['Pokfield Road and Pok Fu Lam Road', { x: pokfield.x[pokfield.n - 1], z: pokfield.z[pokfield.n - 1] }],
  ] as const) {
    const control = places.map.points.find((p) => p.name === name);
    if (!control) throw new Error(name);
    const target = toGame(control, places.map);
    expect(Math.hypot(target.x - actual.x, target.z - actual.z), name).toBeLessThan(road('PFL').hw);
  }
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
  for (const id of ['DVR', 'QRW']) crossings(id, ['HIL', 'WHI', 'WAT', 'WES', 'CEN']);
  for (const id of ['WAT', 'WES', 'CEN']) crossings(id, ['CRW', 'DVR', 'QRW', 'THI', 'PFL']);
  crossings('THI', ['WAT', 'WES', 'CEN']);
  crossings('HIG', ['WAT', 'WES', 'CEN', 'EAS']);
  expect.soft(road('PKF').z[0], 'Pokfield ends inland').toBeGreaterThan(-190);
});

it('routes uphill along Whitty Street and keeps through traffic out of its northern yard', () => {
  const r = road('WHI');
  const links = NET.edges()
    .map((edge) => NET.getEdgeAttributes(edge))
    .filter((s) => s.road === r.id);
  expect(links).toHaveLength(1);
  const { from, to } = links[0];
  expect(roadsNear(r.x[from], r.z[from], 2).some((n) => n.road.id === 'DVR')).toBe(true);
  expect(roadsNear(r.x[to], r.z[to], 2).some((n) => n.road.id === 'QRW')).toBe(true);
  expect(r.y[to]).toBeGreaterThan(r.y[from]);
  // Interior corners on OSM ways 26409145 and 24210563, either side of the tram line.
  for (const [x, z] of [
    [-84.8, -238.2],
    [-72.4, -195.3],
    [-64.6, -169.3],
  ])
    expect(roadsNear(x, z, r.hw).some((n) => n.road === r)).toBe(true);
});

it('keeps the chase alignment continuous from Bonham Road to Pok Fu Lam Road', () => {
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
it('changes the surface street name once at the surveyed bend west of Hung Hing Ying', () => {
  // OSM node 499019105 joins ways 23394198 and 84809531 at ground level.
  const corner = toGame({ lat: 22.2847712, lon: 114.1372971 }, places.map);
  const r = road('PFL');
  const splits = Array.from(r.x.keys()).filter((i) => i > 0 && roadName(r, i - 1).id !== roadName(r, i).id);
  expect(splits).toHaveLength(1);
  const [i] = splits;
  expect(Math.hypot(r.x[i] - corner.x, r.z[i] - corner.z)).toBeLessThan(2);
  expect(roadName(r, i - 1)).toMatchObject({ name: 'Bonham Road', zh: '般咸道' });
  expect(roadName(r, i)).toMatchObject({ name: 'Pok Fu Lam Road', zh: '薄扶林道' });
  expect(r.tx[i]).toBeLessThan(0);
  expect(r.tz[i]).toBeGreaterThan(0);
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
  // The surveyed x=45 is halfway between samples on Connaught Road.
  // Follow the same snapped junctions used by the driving graph.
  const points = ['CRW', 'DVR', 'QRW', 'THI', 'HIG', 'PFL'].map((street) => {
    const joint = JUNCTIONS.find((j) => ['WAT', street].every((id) => j.links.some((l) => l.road.id === id)));
    const at = joint?.links.find((l) => l.road === streets);
    if (!joint || !at) throw new Error('Missing Water Street junction at ' + street);
    return { joint, i: at.i };
  });
  expect(points[0].i).toBe(0);
  expect(points[5].i).toBe(streets.n - 1);
  const path = directions(points[0].joint, points[5].joint).filter((s) => s.length > 0);
  expect(path).toHaveLength(5);
  expect(path.every((s) => s.road === streets.id)).toBe(true);
  expect(path.map((s) => [s.from, s.to])).toEqual(points.slice(1).map((p, i) => [points[i].i, p.i]));
});
