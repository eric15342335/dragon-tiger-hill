import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { buildHillside, hillsideSites } from '../../src/world/buildings/campus-hillside';
import { boxes, tri } from '../../src/world/colliders';
import { groundY, placeAt, roadsNear, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

const scene = new GeometryBuilder();
beforeAll(() => {
  buildHillside(scene);
});

const named = (name: string) => {
  const site = hillsideSites.find((s) => s.name === name);
  if (!site) throw new Error(name);
  return site;
};

it('keeps the two Old Halls in order up the hill, east of both Shaws', () => {
  const may = named('May Hall'),
    eliot = named('Eliot Hall');
  const run = named('Run Run Shaw Building'),
    runme = named('Runme Shaw Building');
  expect(may.y).toBeGreaterThan(eliot.y);
  expect(may.z).toBeGreaterThan(eliot.z);
  expect(eliot.x).toBeGreaterThan(runme.x);
  expect(runme.x).toBeGreaterThan(run.x);
  expect(runme.y).toBe(run.y);
  expect(named('Starr Hall').x).toBeLessThan(named('Lady Ho Tung Hall').x);
});

it('names the entrance the player reaches, including the shared Shaw staircase', () => {
  for (const { x, z, ry, name } of hillsideSites) {
    const front = name === 'Starr Hall' || name === 'Lady Ho Tung Hall' ? 14 : 7;
    expect(placeAt(x + front * Math.sin(ry), z + front * Math.cos(ry))?.name, name).toContain(name);
  }
  const west = named('Run Run Shaw Building'),
    east = named('Runme Shaw Building');
  expect(placeAt((west.x + east.x) / 2, west.z - 10)?.id).toBe('shaw');
});

it('supports each landmark down to the hillside without blocking streets or checkpoint rings', () => {
  for (const site of hillsideSites) {
    const solids = boxes.filter((b) => b.x === site.x && b.z === site.z);
    expect(solids.length, site.name).toBeGreaterThan(0);
    expect(Math.min(...solids.map((b) => b.y - b.hy)), site.name).toBeLessThan(groundY(site.x, site.z));
    expect(Math.max(...solids.map((b) => b.y + b.hy)), site.name).toBeGreaterThan(site.y + 6);
  }
  const seen = new Set<string>();
  for (const [, g] of scene.drawn())
    for (let i = 0; i < g.p.length; i += 3) {
      const x = g.p[i],
        z = g.p[i + 2],
        key = x + ',' + z;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!clearOfStory(x, z) || roadsNear(x, z, 16).some((n) => n.d < verge(n.road)))
        throw new Error('Blocked approach at ' + key);
    }
});

it('starts each access ramp on the existing terrain and ends on a solid landing', () => {
  let ramps = 0;
  const roofs = [named('Eliot Hall'), named('May Hall')].map((site) => ({
    site,
    faces: [] as { width: number; eave: number; rise: number }[],
  }));
  for (let i = 0; i < tri.i.length; i += 3) {
    const [a, b, c] = tri.i.slice(i, i + 3).map((v) => v * 3);
    const y = tri.v[a + 1];
    if (tri.v[b + 1] !== y || tri.v[c + 1] <= y + 0.25) continue;
    // A side of the solid staircase has no horizontal area.
    const width = Math.hypot(tri.v[b] - tri.v[a], tri.v[b + 2] - tri.v[a + 2]);
    const run =
      Math.abs(
        (tri.v[b] - tri.v[a]) * (tri.v[c + 2] - tri.v[a + 2]) - (tri.v[c] - tri.v[a]) * (tri.v[b + 2] - tri.v[a + 2]),
      ) / width;
    if (run < 1e-6) continue;
    const x = (tri.v[a] + tri.v[b]) / 2,
      z = (tri.v[a + 2] + tri.v[b + 2]) / 2;
    // The gabled roofs moved down with the two halls. Check both sloping
    // faces of each roof separately from the much narrower stair flights.
    if (width > 20) {
      const roof = roofs.find(({ site }) => Math.hypot(site.x - x, site.z - z) < 5);
      if (!roof) throw new Error('Unexpected roof away from the Old Halls');
      roof.faces.push({ width, eave: y, rise: tri.v[c + 1] - y });
      continue;
    }
    expect(Math.abs(groundY(x, z) - y)).toBeLessThan(0.15);
    const top = tri.v[c + 1];
    expect((top - y) / run).toBeLessThan(0.8);
    expect(
      boxes.some(
        (p) =>
          Math.abs(p.y + p.hy - top) < 0.001 &&
          Math.hypot(p.x - tri.v[c], p.z - tri.v[c + 2]) < Math.hypot(p.hx, p.hz) + 0.25,
      ),
    ).toBe(true);
    ramps++;
  }
  // The Shaws share an approach, while Eliot has two separate flights.
  expect(ramps).toBe(hillsideSites.length);
  for (const { site, faces } of roofs) {
    expect(faces, site.name).toHaveLength(2);
    for (const { width, eave, rise } of faces) {
      expect(width).toBeGreaterThan(33);
      expect(eave).toBeGreaterThan(site.y + 11);
      expect(rise).toBeGreaterThan(1.8);
    }
  }
});
