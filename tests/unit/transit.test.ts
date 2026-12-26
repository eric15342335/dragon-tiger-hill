import { beforeEach, expect, it } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { HORIZONTAL, signUV } from '../../src/world/buildings/signs';
import { boxes, posts } from '../../src/world/colliders';
import { road, roadsNear } from '../../src/world/layout';
import { buildStations } from '../../src/world/streets/stations';
import { escalators, routeFour, tramway } from '../../src/world/streets/transit';

beforeEach(() => {
  boxes.length = 0;
  posts.length = 0;
});

it('keeps the signs at HKU, both Sai Ying Pun lift banks and the pier distinct, clear of the road legends', () => {
  const k = new GeometryBuilder(0);
  buildStations(k);
  const signs = k.geo('sign', 0, 0);
  const plates = [0, 0, 8, 8, 9].map((i) => signUV('p', i));
  expect(signs.count).toBe(4 * plates.length);
  for (const [i, uv] of plates.entries())
    expect([...signs.t.slice(8 * i, 8 * i + 2), ...signs.t.slice(8 * i + 4, 8 * i + 6)]).toEqual(uv);
  expect(signs.p[8 * 3]).toBeGreaterThan(395);
  expect(signs.p[12 * 3]).toBeGreaterThan(325);
  expect(signs.p[12 * 3]).toBeLessThan(342);
  expect(plates[2][0]).toBeGreaterThan(signUV('slow')[2]);
  expect(plates[2][1]).toBeLessThan(plates[4][3]);
});

it('connects the terrace to the HKU lift lobby above Pok Fu Lam Road', () => {
  buildStations(new GeometryBuilder());
  const bridge = boxes.find((b) => b.hz >= 20 && !b.soft);
  if (!bridge) throw new Error('Missing bridge');
  expect(bridge.y + bridge.hy).toBeCloseTo(56.05);
  expect(bridge.z + bridge.hz).toBeGreaterThan(-33);
  const pfl = roadsNear(bridge.x, -54, 4)[0];
  expect(bridge.y - bridge.hy - pfl.y).toBeGreaterThan(6);
});

it('names each cross street at its own landing, visible in both directions above head height', () => {
  const k = new GeometryBuilder(0);
  escalators(k);
  const signs = k.geo('sign', 0, 0);
  for (const id of ['FIR', 'SEC', 'THI', 'HIG']) {
    const r = road(id);
    const atlas = signUV(
      'h',
      HORIZONTAL.findIndex((s) => s.zh === r.zh),
    );
    const sides = [];
    for (let i = 0; i < signs.count; i += 4) {
      const [x, y, z] = signs.p.slice(i * 3, i * 3 + 3);
      if (!roadsNear(x, z, 12).some((n) => n.road === r)) continue;
      const [u, v] = signs.t.slice(2 * i, 2 * i + 2);
      expect([u, v]).toEqual(atlas.slice(0, 2));
      const ladder = roadsNear(x, z, 7).find((n) => n.road.id === 'CEN');
      if (!ladder) throw Error('Plate away from Centre Street');
      expect(y - ladder.y).toBeGreaterThan(2.3);
      sides.push(Math.sign(signs.p[i * 3 + 3] - x));
    }
    expect(sides.toSorted((a, b) => a - b)).toEqual([-1, 1]);
  }
});

it('keeps the covered flights clear of every cross street', () => {
  escalators(new GeometryBuilder());
  for (const z of [-199, -173, -140, -109]) {
    expect(boxes.some((b) => b.z > z)).toBe(true);
    expect(boxes.some((b) => b.z < z)).toBe(true);
  }
  for (const b of boxes) {
    expect(b.z).toBeGreaterThan(-216);
    expect(roadsNear(b.x, b.z, 12).filter((n) => n.road.id !== 'CEN' && n.d < n.road.hw + n.road.walk)).toEqual([]);
  }
});

it('keeps Route 4 piers between the traffic lanes and away from side streets', () => {
  routeFour(new GeometryBuilder());
  const piers = posts.filter((b) => b.hy > 3);
  expect(piers.length).toBeGreaterThan(10);
  for (const b of piers) {
    const near = roadsNear(b.x, b.z, 10);
    expect(near.map((n) => n.road.id)).toEqual(['CRW']);
    expect(near[0].d + b.radius).toBeLessThan(1);
  }
});

it('branches north of Des Voeux Road West to the depot, west of the Hill Road flyover', () => {
  const k = new GeometryBuilder(0);
  tramway(k);
  const yard = boxes.find((b) => b.hx > 40);
  if (!yard) throw new Error('Missing tram depot');
  expect(yard.z + yard.hz).toBeLessThan(-250 - road('DVR').hw);
  expect(yard.x + yard.hx).toBeLessThan(-205);
  const g = k.geo('prop', 0, 0);
  const rails = new Set(g.p.filter((_, i) => i % 3 === 2 && Math.abs(g.p[i - 2] + 248) < 0.001 && g.p[i - 1] < 5));
  expect(rails.size).toBeGreaterThanOrEqual(8);
});
