import { afterEach, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { kwanYickOne, kwanYickTwo } from '../../src/world/buildings/kwan-yick-west';
import { bays } from '../../src/world/buildings/shopfronts';
import { boxes } from '../../src/world/colliders';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
afterEach(() => {
  bays.length = 0;
  boxes.length = 0;
});

function at(x: number, y: number, z: number) {
  return boxes.some((b) => {
    const c = Math.cos(b.ry),
      s = Math.sin(b.ry),
      a = x - b.x,
      d = z - b.z;
    return Math.abs(b.y - y) < b.hy && Math.abs(a * c - d * s) < b.hx && Math.abs(a * s + d * c) < b.hz;
  });
}

it.each([
  { phase: 'I', build: kwanYickOne, side: 1, floors: 22 },
  { phase: 'II', build: kwanYickTwo, side: -1, floors: 23 },
])('keeps Phase $phase on the proper side of the tramline with the survey storey count', ({ build, side, floors }) => {
  const scene = new GeometryBuilder();
  build(scene);
  const spans: number[] = [];
  for (const [material, g] of scene.drawn()) {
    if (material !== 'facade') continue;
    for (let v = 0; v < g.count; v += 4) {
      if (g.a[4 * v + 2] === 0) spans.push((g.t[2 * v + 5] - g.t[2 * v + 1]) / g.d[4 * v + 1]);
    }
  }
  expect(spans.length).toBeGreaterThan(0);
  for (const n of spans) expect(n).toBeCloseTo(floors);
  expect(bays.some((b) => b.x < 0) && bays.some((b) => b.x > 0)).toBe(true);
  for (const b of bays) {
    expect(b.road).toBe('DVR');
    expect(b.side).toBe(side);
    expect(Math.cos(b.ry)).toBeCloseTo(-side);
    expect(Math.abs(b.x)).toBeGreaterThan(b.width / 2);
    expect(at(b.x, 1, b.z + 0.2 * side)).toBe(true);
    expect(at(b.x, 1, b.z - 0.2 * side)).toBe(false);
  }
  expect(at(0, 1, bays[0].z)).toBe(true);
});

it('projects two rear wings behind the continuous Phase I street wall', () => {
  kwanYickOne(new GeometryBuilder());
  for (const x of [-16, 0, 16]) expect(at(x, 35, -4)).toBe(true);
  expect(at(-16, 35, 10)).toBe(true);
  expect(at(16, 35, 7)).toBe(true);
  expect(at(0, 35, 7)).toBe(false);
});

it('separates the four Phase II wings on each side of the common spine', () => {
  kwanYickTwo(new GeometryBuilder());
  for (const z of [-7, 7]) {
    for (const x of [-22, -4, 8, 20]) expect(at(x, 35, z)).toBe(true);
    for (const x of [-12, 1.95, 2.05, 13.95, 14.05]) {
      expect(at(x, 35, z)).toBe(false);
      expect(at(x, 35, 0)).toBe(true);
    }
  }
});
