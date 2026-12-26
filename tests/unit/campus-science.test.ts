import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { hillsideSites } from '../../src/world/buildings/campus-hillside';
import { buildScience, scienceSites } from '../../src/world/buildings/campus-science';
import { boxes, tri } from '../../src/world/colliders';
import { groundY, placeAt } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

const scene = new GeometryBuilder();
beforeAll(() => {
  buildScience(scene);
});

it('keeps Hui Oi Chow northeast of James Lee, on the same court below Run Run Shaw', () => {
  const [hui, lee] = scienceSites;
  const shaw = hillsideSites.find((s) => s.name === 'Run Run Shaw Building');
  if (!shaw) throw new Error('Missing Run Run Shaw Building');
  expect(hui.x).toBeGreaterThan(lee.x);
  expect(hui.z).toBeLessThan(lee.z);
  expect(hui.y).toBe(lee.y);
  expect(hui.x).toBeLessThan(shaw.x);
  expect(hui.y).toBeLessThan(shaw.y);
  expect(scene.ground).toBeUndefined();
});

it('places the two labs and both Shaw towers within one terrain cell of their surveyed centres', () => {
  // Lands tower polygons, in the same projection as the rest of the district.
  for (const [id, x, z] of [
    ['3223115988T20050430', -4.219, 47.457],
    ['3220415967T20050430', -20.497, 65.114],
    ['3225915957T20050430', 15.033, 66.488],
    ['3232315953T20050430', 51.964, 67.753],
  ] as const) {
    const site = [...hillsideSites, ...scienceSites].find((s) => s.surveyId === id);
    if (!site) throw new Error('Missing HKU tower ' + id);
    expect(Math.hypot(site.x - x, site.z - z), site.name).toBeLessThan(3.25);
  }
});

it('joins the paved arcade, the science court and the Shaw gallery with two walkable flights', () => {
  const flights = [];
  for (let j = 0; j < tri.i.length; j += 3) {
    const [a, b, c] = tri.i.slice(j, j + 3).map((index) => index * 3);
    const foot = tri.v[a + 1],
      landing = tri.v[c + 1];
    if (foot !== tri.v[b + 1] || landing - foot < 1) continue;
    const width = Math.hypot(tri.v[b] - tri.v[a], tri.v[b + 2] - tri.v[a + 2]);
    const run = Math.hypot(tri.v[c] - tri.v[b], tri.v[c + 2] - tri.v[b + 2]);
    if (run < 1e-6) continue; // The side faces under the treads are vertical.
    expect(width).toBeGreaterThan(2.8);
    expect((landing - foot) / run).toBeLessThan(0.8);
    flights.push([foot, landing]);
  }
  expect(flights).toEqual([
    [56.07, scienceSites[0].y],
    [scienceSites[0].y, 67.4],
  ]);
});

it('supports both lab blocks to their surveyed rooftop heights and leaves the court clear', () => {
  const heights = { '3223115988T20050430': 32.7, '3220415967T20050430': 31.4 };
  for (const site of scienceSites) {
    const frame = boxes.filter((b) => b.x === site.x && Math.abs(b.z - site.z) <= 1);
    expect(Math.min(...frame.map((b) => b.y - b.hy))).toBeLessThan(groundY(site.x, site.z));
    expect(Math.max(...frame.map((b) => b.y + b.hy)) - site.y).toBeCloseTo(heights[site.surveyId], 1);
  }
  for (const [, mesh] of scene.drawn())
    for (let i = 0; i < mesh.p.length; i += 3) {
      const x = mesh.p[i],
        z = mesh.p[i + 2];
      if (!clearOfStory(x, z)) throw new Error('Blocked story location at ' + x + ', ' + z);
    }
  // The last campus crowd stops and the tiger on the Lily Pond terrace.
  for (const [x, z] of [
    [-30, 84],
    [-6, 84],
    [2, 94],
    [-20, 98],
    [-45, 92],
    [-22, 100],
  ]) {
    const blocked = boxes.some(
      (b) => Math.abs(x - b.x) < b.hx + 0.5 && Math.abs(z - b.z) < b.hz + 0.5 && Math.abs(61 - b.y) < b.hy + 0.8,
    );
    expect(blocked).toBe(false);
  }
});

it('distinguishes the two Innovation Wings from the museum and the shared Shaw entrance', () => {
  expect(placeAt(2.6, 56.3)?.id).toBe('inno');
  expect(placeAt(-12.9, 64.8)?.id).toBe('james-lee');
  expect(placeAt(15, 59.1)?.id).toBe('inno-two');
  expect(placeAt(32.5, 59.1)?.id).toBe('shaw');
});
