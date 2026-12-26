/** Rapier world: static collision for the whole map plus helpers shared by every moving thing. */
import { ColliderDesc, HalfSpace, init, Ray, World } from '@dimforge/rapier3d-compat';

import { boxes, posts, tri } from '../world/colliders';
import { BOUNDS, EDGE, HEIGHTS, HNX, HNZ, SIZE } from '../world/layout';

export const GROUP = { world: 1, player: 2, vehicle: 4, prop: 8 } as const;
/** Packs Rapier interaction groups: what I am, and what I touch. */
export const groups = (is: number, touches: number) => (is << 16) | touches;
export const EVERYTHING = 0xffff;

export type PhysicsWorld = World;

/** The terrain grid as triangles, the same ones that the height field of the physics is made of. */
function hillside() {
  const v = new Float32Array(HNX * HNZ * 3);
  const idx = new Uint32Array((HNX - 1) * (HNZ - 1) * 6);
  let q = 0;
  for (let j = 0; j < HNZ; j++) {
    for (let i = 0; i < HNX; i++) {
      const o = j * HNX + i;
      v[o * 3] = BOUNDS.minX + (i / (HNX - 1)) * SIZE.x;
      v[o * 3 + 1] = HEIGHTS[o];
      v[o * 3 + 2] = BOUNDS.minZ + (j / (HNZ - 1)) * SIZE.z;
      if (i < HNX - 1 && j < HNZ - 1) {
        idx.set([o, o + HNX, o + 1, o + 1, o + HNX, o + HNX + 1], q);
        q += 6;
      }
    }
  }
  return { v, idx };
}
const mix = (start: number, list: readonly number[]) =>
  list.reduce((sum, n, k) => (sum * 31 + n * (1 + (k % 97))) % 1e9, start);
/** Every static collision shape as one list of triangles, with a number that changes when any of them does. */
export function collisionMesh() {
  const { v, idx } = hillside();
  const positions = [...v];
  const indices = [...idx];
  const add = (p: readonly number[], t: readonly number[]) => {
    const base = positions.length / 3;
    for (const n of p) positions.push(n);
    for (const n of t) indices.push(base + n);
  };
  add(tri.v, tri.i);
  for (const b of boxes) {
    const [c, s] = [Math.cos(b.ry), Math.sin(b.ry)];
    const corners = [-1, 1].flatMap((y) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].flatMap(([x, z]) => [b.x + x * b.hx * c + z * b.hz * s, b.y + y * b.hy, b.z - x * b.hx * s + z * b.hz * c]),
    );
    add(corners, [4, 6, 5, 4, 7, 6, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  }
  // An octagon is enough for a post, not for a gun mount. Wind the top and the walls outwards for Recast.
  for (const post of posts.filter((p) => !p.offMap)) {
    const sides = post.radius > 1 ? 24 : 8;
    const base = positions.length / 3;
    for (const y of [post.y - post.hy, post.y + post.hy])
      for (let i = 0; i < sides; i++) {
        const a = (i * 2 * Math.PI) / sides;
        positions.push(post.x + post.radius * Math.cos(a), y, post.z + post.radius * Math.sin(a));
      }
    for (let i = 0; i < sides; i++) {
      const a = base + i,
        b = base + ((i + 1) % sides);
      indices.push(a, a + sides, b + sides, a, b + sides, b);
      if (i > 0 && i < sides - 1) indices.push(base + sides, b + sides, a + sides);
    }
  }
  const stamp = Math.round(mix(mix(7, positions), indices));
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), stamp };
}

export async function createPhysics(): Promise<PhysicsWorld> {
  await init();
  const world = new World({ x: 0, y: -16, z: 0 });
  // After every step Rapier walks every body and collider, one WebAssembly call each, to pick up what a torn soft body
  // leaves behind. There are none, so it is only worth it once something has been removed.
  const tidy = world.mapNewSoftBodies.bind(world);
  world.mapNewSoftBodies = () => {
    if (world.colliders.len() !== world.colliders.raw.len()) tidy();
  };
  const g = groups(GROUP.world, EVERYTHING);
  const fixed = (d: ColliderDesc, soft = false) =>
    world.createCollider(d.setCollisionGroups(soft ? groups(GROUP.prop, EVERYTHING) : g).setFriction(0.9));
  // the engine counts north to south first
  const heights = Float32Array.from(HEIGHTS, (_, n) => HEIGHTS[(n % HNZ) * HNX + Math.floor(n / HNZ)]);
  fixed(
    ColliderDesc.heightfield(HNZ - 1, HNX - 1, heights, { x: SIZE.x, y: 1, z: SIZE.z }).setTranslation(
      BOUNDS.minX + SIZE.x / 2,
      0,
      BOUNDS.minZ + SIZE.z / 2,
    ),
  );
  fixed(ColliderDesc.trimesh(Float32Array.from(tri.v), Uint32Array.from(tri.i)));
  for (const b of boxes)
    b.collider = fixed(
      ColliderDesc.cuboid(b.hx, b.hy, b.hz)
        .setTranslation(b.x, b.y, b.z)
        .setRotation({ x: 0, y: Math.sin(b.ry / 2), z: 0, w: Math.cos(b.ry / 2) }),
      b.soft,
    );
  for (const p of posts)
    p.collider = fixed(ColliderDesc.cylinder(p.hy, p.radius).setTranslation(p.x, p.y, p.z), p.soft);
  // the edge of the map is solid all the way out and all the way up, so no speed, ramp or umbrella gets past it
  for (const [x, z, nx, nz] of [
    [EDGE.minX, 0, 1, 0],
    [EDGE.maxX, 0, -1, 0],
    [0, EDGE.minZ, 0, 1],
    [0, EDGE.maxZ, 0, -1],
  ])
    fixed(new ColliderDesc(new HalfSpace({ x: nx, y: 0, z: nz })).setTranslation(x, 0, z));
  return world;
}

const ray = new Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
interface P3 {
  x: number;
  y: number;
  z: number;
}
/** Distance to the first static surface along a normalised direction, or null. Railings only count if `what` has them. */
export function castWorld(
  world: PhysicsWorld,
  from: P3,
  dir: P3,
  max: number,
  what: number = GROUP.world,
): number | null {
  Object.assign(ray.origin, from);
  Object.assign(ray.dir, dir);
  return world.castRay(ray, max, true, undefined, groups(EVERYTHING, what))?.timeOfImpact ?? null;
}
