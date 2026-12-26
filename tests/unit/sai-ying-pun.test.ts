import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { buildCity, FOOTPRINTS } from '../../src/world/buildings/city';
import { boxes } from '../../src/world/colliders';
import { groundY } from '../../src/world/layout';
import { buildRoads } from '../../src/world/streets/roads';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(() => {
  // Only the solids, including the uphill street railings, are needed.
  class Survey extends GeometryBuilder {
    override box() {}
    override quad() {}
    override add() {}
  }
  const k = new Survey();
  buildCity(k, 1);
  buildRoads(k);
});

it('keeps the measured station west of the market and counts it only once', () => {
  const site = FOOTPRINTS.filter((f) => f.surveyId === '3265216387T20150331');
  expect(site).toHaveLength(1);
  expect(Math.hypot(site[0].x - 241.92, site[0].z + 187.53)).toBeLessThan(1);
  const west = FOOTPRINTS.find((f) => f.surveyId === '3269316384T20050430');
  if (!west) throw new Error('Missing Centre Street Market');
  expect(site[0].x + site[0].w / 2).toBeLessThan(west.x - west.w / 2);
});

it('clears the First Street stairs, the Second Street stairs and the street-level lifts', () => {
  for (const [x, start, z, goal] of [
    [242.09, -198, -191.71, 11.96],
    [237.92, -198, -191.71, 11.96],
    [244.84, -176.1, -181.72, 17.96],
    [240.83, -176.1, -180.32, 17.16],
  ]) {
    let feet = groundY(x, start);
    for (let i = 1; i <= 80; i++) {
      const at = start + ((z - start) * i) / 80;
      const under = boxes.filter((b) => {
        const c = Math.cos(b.ry),
          s = Math.sin(b.ry);
        return Math.abs((x - b.x) * c - (at - b.z) * s) <= b.hx && Math.abs((x - b.x) * s + (at - b.z) * c) <= b.hz;
      });
      const next = Math.max(groundY(x, at), ...under.filter((b) => b.y + b.hy < feet + 0.21).map((b) => b.y + b.hy));
      expect(Math.abs(next - feet)).toBeLessThan(0.21);
      expect(
        under.some((b) => b.y + b.hy > next + 0.03 && b.y - b.hy < next + 2),
        'blocked approach at ' + [x, at],
      ).toBe(false);
      feet = next;
    }
    expect(feet).toBeCloseTo(goal, 2);
  }
});
