import { beforeEach, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { boxes, posts, roundPost } from '../../src/world/colliders';
import { KERB, roadsNear, verge } from '../../src/world/layout';
import { buildFurniture } from '../../src/world/streets/furniture';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

beforeEach(() => {
  boxes.length = 0;
  posts.length = 0;
});

it('keeps poles, bins and hydrants on the pavement, clear of crossings and the depot throat', () => {
  const k = new GeometryBuilder(0);
  buildFurniture(k);
  expect(posts.some((p) => !p.soft && p.hy > 0.5)).toBe(true);
  expect(posts.some((p) => !p.soft && p.hy < 0.5)).toBe(true);
  const shelters = boxes.filter((b) => b.hx > 2);
  expect(shelters.length).toBeGreaterThan(1);
  expect(posts.filter((p) => p.soft)).toHaveLength(shelters.length * 3);
  for (const p of posts) {
    const [n, ...others] = roadsNear(p.x, p.z, 20);
    expect(n.d - p.radius).toBeGreaterThan(n.road.hw);
    expect(n.d + p.radius).toBeLessThan(verge(n.road));
    expect(p.y - p.hy).toBeCloseTo(n.y + KERB);
    expect(others.every((q) => q.d > verge(q.road) + 3)).toBe(true);
    expect(n.road.id === 'DVR' && n.side < 0 && p.x > -344 && p.x < -312).toBe(false);
  }
});

it('leaves an existing lamp clear even when it is in the way of the shelter roof', () => {
  const k = new GeometryBuilder();
  buildFurniture(k);
  const roof = boxes.find((b) => b.hx > 2);
  if (!roof) throw new Error('Missing shelter');
  boxes.length = 0;
  posts.length = 0;
  roundPost(k, roof.x, roof.y - 2.6, roof.z, 0.12, 7, true);
  buildFurniture(k);
  expect(boxes.every((b) => Math.hypot(b.x - roof.x, b.z - roof.z) > b.hx)).toBe(true);
});
