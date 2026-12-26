import { Material, Ray, Vector3 } from 'three/webgpu';
import { beforeEach, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { castWorld, collisionMesh, createPhysics, GROUP } from '../../src/core/physics';
import { posts, roundPost, tri, triQuad } from '../../src/world/colliders';
import { buildNature } from '../../src/world/landscape/nature';
import { road, roadsNear, verge } from '../../src/world/layout';
import { buildRoads, roadsideBanks } from '../../src/world/streets/roads';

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
  // forest trunks are solid too, but they stay out of the walking map
  const sparse = posts.splice(0).filter((p) => !p.offMap);
  expect(sparse.length).toBeGreaterThan(50);
  buildNature(materials, 1);
  expect(posts.filter((p) => !p.offMap)).toEqual(sparse);
  expect(posts.length).toBeGreaterThan(sparse.length);
});

it('keeps the wall banyans on the coping and the school trees off the Bonham Road pavement', () => {
  const pfl = road('PFL'),
    banks = roadsideBanks(pfl, -1);
  buildNature({ prop: new Material(), leaf: new Material() }, 0.3);

  const front = posts.filter((p) => !p.offMap && p.x > 100 && p.x < 196 && p.z > -62 && p.z < -25);
  const byRoad = front.flatMap((p) => {
    const n = roadsNear(p.x, p.z, 16).find((near) => near.road === pfl);
    return n ? [{ p, n }] : [];
  });
  const uphill = byRoad.filter(({ n }) => n.side < 0);
  const school = byRoad.filter(({ n }) => n.side > 0);
  expect(uphill.length).toBeGreaterThan(1);
  expect(school.length).toBeGreaterThan(0);
  for (const { p, n } of uphill) {
    const wall = banks[n.i];
    if (wall?.kind !== 'wall') throw Error('Missing retaining wall');
    expect(Math.abs(p.y - p.hy - n.y - wall.height)).toBeLessThan(0.12);
    expect(n.d - verge(pfl)).toBeGreaterThan(0.3);
    expect(n.d - verge(pfl)).toBeLessThan(0.8);
  }
  for (const { p, n } of school) expect(n.d - p.radius).toBeGreaterThan(verge(pfl));
});

it('fills the drop behind Tang Chi Ngong gate up to the school terrace', () => {
  class Survey extends GeometryBuilder {
    override box() {}
    override quad() {}
    override add() {}
  }
  buildRoads(new Survey());
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    hit = new Vector3();
  for (const [x, z] of [
    [124.6, -32.5],
    [126, -30],
    [129.2, -30.6],
  ]) {
    const probe = new Ray(new Vector3(x, 58, z), new Vector3(0, -1, 0));
    let surface = -Infinity;
    for (let i = 0; i < tri.i.length; i += 3) {
      a.fromArray(tri.v, tri.i[i] * 3);
      b.fromArray(tri.v, tri.i[i + 1] * 3);
      c.fromArray(tri.v, tri.i[i + 2] * 3);
      if (probe.intersectTriangle(a, b, c, true, hit)) surface = Math.max(surface, hit.y);
    }
    expect(surface).toBeGreaterThan(55);
    expect(surface).toBeLessThan(56);
  }
});
