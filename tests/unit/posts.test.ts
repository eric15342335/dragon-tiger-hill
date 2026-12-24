import { Material, Vector3 } from 'three/webgpu';
import { beforeEach, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { castWorld, collisionMesh, createPhysics, GROUP } from '../../src/core/physics';
import { posts, roundPost, tri, triQuad } from '../../src/world/colliders';
import { buildNature } from '../../src/world/landscape/nature';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

beforeEach(() => {
  posts.length = 0;
  tri.v.length = tri.i.length = 0;
});

it('uses the same rotated, scaled post in the walking map and Rapier', async () => {
  const k = new GeometryBuilder();
  k.at(10, 90, 20, Math.PI / 2, () => roundPost(k, 0, 1, 1, 0.25, 2, true), 2);
  expect(posts[0]).toMatchObject({ x: 12, y: 94, z: 20, radius: 0.5, hy: 2, soft: true });
  triQuad([0, 90, 0], [0, 90, 1], [1, 90, 1], [1, 90, 0]);
  const map = collisionMesh();
  const top = map.positions.slice(-24);
  for (let i = 0; i < top.length; i += 3) {
    expect(top[i + 1]).toBe(96);
    expect(Math.hypot(top[i] - 12, top[i + 2] - 20)).toBeCloseTo(0.5, 5);
  }
  const world = await createPhysics();
  try {
    world.step();
    const a = new Vector3(10, 94, 20),
      east = new Vector3(1, 0, 0);
    expect(castWorld(world, a, east, 3, GROUP.prop)).toBeCloseTo(1.5);
    expect(castWorld(world, a, east, 3)).toBeNull();
    expect(castWorld(world, new Vector3(12, 97, 20), new Vector3(0, -1, 0), 2, GROUP.prop)).toBeCloseTo(1);
  } finally {
    world.free();
  }
});

it('keeps collision for the street trees independent of forest detail', () => {
  const materials = { prop: new Material(), leaf: new Material() };
  buildNature(materials, 0.3);
  const sparse = posts.splice(0);
  expect(sparse.length).toBeGreaterThan(50);
  buildNature(materials, 1);
  expect(posts).toEqual(sparse);
});
