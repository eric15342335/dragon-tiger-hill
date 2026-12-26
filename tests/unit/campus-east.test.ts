import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { buildEastCampus, eastSites } from '../../src/world/buildings/campus-east';
import { boxes } from '../../src/world/colliders';
import { groundY, roadsNear, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(() => buildEastCampus(new GeometryBuilder()));

it('keeps the three Lands towers at their surveyed heights and near their footprint centroids', () => {
  const survey = [
    [114.39, -14.21, 55.5],
    [123.29, 21.46, 44.5],
    [136.62, 37.27, 42],
  ];
  for (const [i, site] of eastSites.entries()) {
    const [x, z, h] = survey[i];
    expect(Math.hypot(site.x - x, site.z - z), site.name).toBeLessThan(1.5);
    const centre = boxes.filter((b) => Math.hypot(b.x - site.x, b.z - site.z) < 1 && b.hy > 5);
    expect(centre.length, site.name).toBeGreaterThan(0);
    expect(Math.min(...centre.map((b) => b.y - b.hy)), site.name).toBeLessThan(groundY(x, z));
    const roof = Math.max(...boxes.filter((b) => Math.hypot(b.x - site.x, b.z - site.z) < 9).map((b) => b.y + b.hy));
    expect(roof - 55.07, site.name).toBeCloseTo(h);
  }
});

it('leaves roads, checkpoint rings and the service passage between the two labs unobstructed', () => {
  for (const b of boxes) {
    expect(clearOfStory(b.x, b.z)).toBe(true);
    for (const q of roadsNear(b.x, b.z, 16)) expect(q.d).toBeGreaterThan(verge(q.road));
    if (b.y - b.hy > 57 || b.y + b.hy < 55.2) continue;
    const c = Math.abs(Math.cos(b.ry)),
      s = Math.abs(Math.sin(b.ry));
    const dx = c * b.hx + s * b.hz,
      dz = s * b.hx + c * b.hz;
    expect(b.x + dx < 109 || b.x - dx > 140 || b.z + dz < 29 || b.z - dz > 31, JSON.stringify(b)).toBe(true);
  }
});
