import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { buildCampus, SPOTS } from '../../src/world/buildings/campus';
import { boxes, tri } from '../../src/world/colliders';
import { PLACES } from '../../src/world/layout';

// Survey the generated solids without a browser canvas or GPU.
vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(() => {
  buildCampus(new GeometryBuilder());
});

it('puts the actual campus buildings at their map pins', () => {
  for (const id of ['hhy', 'library', 'museum']) {
    const p = PLACES.find((place) => place.id === id);
    if (!p) throw new Error(id);
    expect(
      boxes.some((b) => b.x === p.x && b.z === p.z && b.hy >= 2 && b.hx > 4),
      id,
    ).toBe(true);
  }
  expect(SPOTS.museum.z).toBeGreaterThan(0);
});

it('raises Loke Yew Hall above the lobby while leaving room for the two side aisles', () => {
  const landing = boxes.find((b) => b.x === 98 && b.z > -18 && b.z < -15 && b.hx > 2 && b.hx < 3);
  if (!landing) throw new Error('No raised hall landing');
  expect(landing.y + landing.hy).toBeGreaterThan(58);
  const top = tri.v.find(
    (_value, i) =>
      i % 3 === 1 && Math.abs(tri.v[i - 1] - 98) < 3 && Math.abs(tri.v[i + 1] - (landing.z - landing.hz)) < 1e-8,
  );
  expect(top).toBeCloseTo(landing.y + landing.hy, 10);
  for (const x of [94, 102]) {
    expect(boxes.some((b) => Math.abs(x - b.x) < b.hx && Math.abs(-19 - b.z) < b.hz && Math.abs(56 - b.y) < b.hy)).toBe(
      false,
    );
  }
});

it('keeps the Centennial glass wall solid all the way to both end columns', () => {
  for (const x of [-276, -213, -150])
    expect(boxes.some((b) => Math.abs(x - b.x) < b.hx && Math.abs(68 - b.z) < b.hz && Math.abs(59 - b.y) < b.hy)).toBe(
      true,
    );
});
