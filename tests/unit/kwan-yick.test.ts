import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { kwanYick } from '../../src/world/buildings/kwan-yick';
import { bays } from '../../src/world/buildings/shopfronts';
import { boxes, tri } from '../../src/world/colliders';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

const scene = new GeometryBuilder();
beforeAll(() => {
  kwanYick(scene);
});

const contains = (x: number, z: number) =>
  boxes.some((b) => Math.abs(b.x - x) < b.hx && Math.abs(b.z - z) < b.hz && Math.abs(b.y - 50) < b.hy);

it('keeps both 24-storey crosses joined at the spine with clear re-entrant corners', () => {
  for (const sign of [-1, 1]) {
    expect(contains(sign * 0.1, 0)).toBe(true);
    expect(contains(sign * 9, 9)).toBe(true);
    expect(contains(sign * 9, -9)).toBe(true);
    expect(contains(sign * 16, 9)).toBe(false);
  }
  const facades = Array.from(scene.drawn()).filter(([mat]) => mat === 'facade');
  const rows: number[] = [];
  for (const [, g] of facades) {
    for (let v = 0; v < g.count; v += 4) {
      if (g.a[4 * v + 2] === 0) rows.push((g.t[2 * v + 5] - g.t[2 * v + 1]) / g.d[4 * v + 1]);
    }
  }
  expect(rows.length).toBeGreaterThan(0);
  for (const count of rows) expect(count).toBeCloseTo(24);
});

it('turns the last shop onto the diagonal and keeps its collision behind the window', () => {
  const corner = bays.at(-1);
  if (!corner) throw new Error('No chamfer shop');
  expect(corner.ry).toBeCloseTo(Math.PI / 4);
  expect(bays.slice(0, -1).every((b) => Math.abs(b.ry) < 1e-6)).toBe(true);
  const behind = tri.v.some(
    (x, i) =>
      i % 3 === 0 &&
      x > 14 &&
      tri.v[i + 1] < 0 &&
      Math.abs((corner.x - x + corner.z - tri.v[i + 2]) / Math.SQRT2 - 0.055) < 1e-5,
  );
  expect(behind).toBe(true);
});
