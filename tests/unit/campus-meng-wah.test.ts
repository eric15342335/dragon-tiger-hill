import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { hillsideSites } from '../../src/world/buildings/campus-hillside';
import { buildMengWah, mengWahSites } from '../../src/world/buildings/campus-meng-wah';
import { boxes, tri } from '../../src/world/colliders';
import { groundY, placeAt, roadsNear, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

const scene = new GeometryBuilder();
beforeAll(() => {
  buildMengWah(scene);
});

it('keeps both staggered wings and the higher lift core on their own Lands rings', () => {
  for (const [id, x, z, top] of [
    ['3238415949T20050430', 80.723, 69.284, 142.3],
    ['3237415928T20050430', 85.166, 86.334, 142.2],
    ['3237415939T20050430', 82.77, 77.796, 150.1],
  ] as const) {
    const site = mengWahSites.find((s) => s.surveyId === id);
    if (!site) throw new Error('Missing wing ' + id);
    const body = boxes.find((b) => b.hx > 4 && b.hy > 14 && Math.hypot(b.x - x, b.z - z) < 0.2);
    expect(body, site.name).toBeDefined();
    const roof = boxes.filter((b) => Math.abs(b.z - z) < 6 && Math.abs(b.x - x) < 14);
    expect(Math.max(...roof.map((b) => b.y + b.hy)), site.name).toBeCloseTo(57.07 + top - 97.1, 2);
  }
  for (const [, mesh] of scene.drawn()) {
    for (let i = 0; i < mesh.p.length; i += 3) {
      const x = mesh.p[i],
        z = mesh.p[i + 2];
      if (!clearOfStory(x, z) || roadsNear(x, z, 16).some((n) => n.d < verge(n.road)))
        throw new Error('Blocked route at ' + x + ',' + z);
    }
  }
});

it('takes the return stair from the terrace to the two Old Halls in ascending order', () => {
  const flights = [];
  for (let i = 0; i < tri.i.length; i += 3) {
    const [a, b, c] = tri.i.slice(i, i + 3).map((v) => 3 * v);
    const foot = tri.v[a + 1],
      top = tri.v[c + 1];
    if (foot !== tri.v[b + 1] || top <= foot + 1 || top > 70) continue;
    const width = Math.hypot(tri.v[b] - tri.v[a], tri.v[b + 2] - tri.v[a + 2]);
    const run = Math.hypot(tri.v[c] - tri.v[b], tri.v[c + 2] - tri.v[b + 2]);
    if (run < 1e-6) continue;
    expect(width).toBeGreaterThan(2.5);
    expect((top - foot) / run).toBeLessThan(Math.tan((40 * Math.PI) / 180));
    flights.push([foot, top]);
  }
  const levels = ['Eliot Hall', 'May Hall'].map((name) => hillsideSites.find((s) => s.name === name)?.y);
  expect(flights).toEqual([
    [57.07, levels[0]],
    [levels[0], levels[1]],
  ]);
  expect(groundY(67, 76)).toBeCloseTo(flights[0][0], 0);
  expect(placeAt(68, 77)?.id).toBe('meng-wah');
});

it('supports each bridge turn and door with standing room, including below the gallery', () => {
  for (const [x, z, y] of [
    [70, 78.7, 57.07],
    [86, 78.7, 57.07],
    [95.6, 77.31, 60.25],
    [96.31, 69.53, 60.25],
    [100.61, 69.71, 60.25],
    [99.62, 76.97, 65.25],
    [100.2, 87.5, 65.25],
    [106.09, 87.84, 65.25],
  ]) {
    const under = boxes.filter((b) => {
      const c = Math.cos(b.ry),
        s = Math.sin(b.ry),
        dx = x - b.x,
        dz = z - b.z;
      return Math.abs(c * dx - s * dz) < b.hx && Math.abs(s * dx + c * dz) < b.hz;
    });
    expect(
      under.some((b) => Math.abs(b.y + b.hy - y) < 0.01),
      [x, z, y].join(),
    ).toBe(true);
    expect(
      under.some((b) => b.y + b.hy > y + 0.1 && b.y - b.hy < y + 2),
      [x, z, y].join(),
    ).toBe(false);
  }
});
