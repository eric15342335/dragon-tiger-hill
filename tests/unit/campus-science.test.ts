import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { hillsideSites } from '../../src/world/buildings/campus-hillside';
import { buildScience, scienceSites } from '../../src/world/buildings/campus-science';
import { boxes } from '../../src/world/colliders';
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
  expect(placeAt(-21.6, 76)?.id).toBe('inno');
  expect(placeAt(-47.8, 86)?.id).toBe('james-lee');
  expect(placeAt(95, 108)?.id).toBe('inno-two');
  expect(placeAt(112.5, 108)?.id).toBe('shaw');
});
