import type { Collider } from '@dimforge/rapier3d-compat';
import { type BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three/webgpu';

/** Collects static collision while the world is being drawn, then hands it to Rapier in one go. */
import type { GeometryBuilder } from '../core/geometry/geometry-builder';

export interface BoxC {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  ry: number;
  /** Stops bodies but not bullets, sight or the camera, like the bars of a railing. */
  soft?: boolean;
  /** Its shape in the physics world, for the ones that can be broken. */
  collider?: Collider;
}
/** Upright cylinders use a shared centre and half-height in Rapier and in the walking map. */
export interface Post {
  x: number;
  y: number;
  z: number;
  radius: number;
  hy: number;
  soft: boolean;
  /** Left out of the walking map, for trees whose number depends on the graphics setting. */
  offMap?: boolean;
  /** Its shape in the physics world, once there is one. */
  collider?: Collider;
}
export const posts: Post[] = [];
export function roundPost(
  k: GeometryBuilder,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  soft = false,
) {
  const [wx, wy, wz] = k.world(x, y + height / 2, z);
  // The campus plans are compressed horizontally. Keep the full headroom below their arches.
  const matrix = k.m.elements;
  const across = Math.hypot(matrix[0], matrix[2]);
  posts.push({ x: wx, y: wy, z: wz, radius: radius * across, hy: (height * matrix[5]) / 2, soft });
}

export const boxes: BoxC[] = [];
export const tri = { v: [] as number[], i: [] as number[] };
const p = new Vector3(),
  q = new Quaternion(),
  s = new Vector3(),
  m = new Matrix4();

/** Solid box in the builder's current local space (y is the base, like GeometryBuilder.box). */
export function solid(k: GeometryBuilder, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) {
  m.makeRotationY(ry)
    .setPosition(x, y + sy / 2, z)
    .premultiply(k.m)
    .decompose(p, q, s);
  boxes.push({
    x: p.x,
    y: p.y,
    z: p.z,
    hx: (sx / 2) * s.x,
    hy: (sy / 2) * s.y,
    hz: (sz / 2) * s.z,
    ry: 2 * Math.atan2(q.y, q.w),
  });
}
/** Solid box from one post of a wall or railing to the next, `thick` metres deep, so that nothing is pushed through it. */
export function barrier(
  a: readonly number[],
  b: readonly number[],
  low: number,
  high: number,
  thick: number,
  soft = false,
) {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  // on a slope a solid base stays below what is drawn, and the railing above it closes the difference
  const [y0, y1] = [Math.min(a[1], b[1]) + low, (soft ? Math.max : Math.min)(a[1], b[1]) + high];
  boxes.push({
    x: (a[0] + b[0]) / 2,
    y: (y0 + y1) / 2,
    z: (a[2] + b[2]) / 2,
    hx: Math.hypot(dx, dz) / 2,
    hy: (y1 - y0) / 2,
    hz: thick / 2,
    ry: Math.atan2(-dz, dx),
    soft,
  });
}
/** The highest jump clears 1.33 metres and then steps up another 0.42, so railings stop bodies up to here. */
const REACH = 2.2;
/** How much of that is above the lowest bars drawn. There is nothing to see there, so an umbrella passes over. */
export const UNDRAWN = REACH - 0.9;
/**
 * What stops people and vehicles at a railing. It is taller than the bars, and you can see and shoot through it. Over a
 * solid base, make it 0.2 metres thicker than that base: a capsule finds a foothold on any edge that sticks out.
 */
export const railing = (a: readonly number[], b: readonly number[], thick = 0.12) => {
  barrier(a, b, -0.4, REACH, thick, true);
  return boxes[boxes.length - 1];
};
export function triQuad(a: number[], b: number[], c: number[], d: number[]) {
  const o = tri.v.length / 3;
  tri.v.push(...a, ...b, ...c, ...d);
  tri.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
}
/** Makes a flat shape solid, corner by corner. */
export function triFan(corners: readonly number[][]) {
  const o = tri.v.length / 3;
  for (const c of corners) tri.v.push(...c);
  for (let n = 2; n < corners.length; n++) tri.i.push(o, o + n - 1, o + n);
}
/** Makes a drawn shape solid just as it is, for domes and the like. */
export function triShape(k: GeometryBuilder, shape: BufferGeometry, at: Matrix4) {
  const o = tri.v.length / 3;
  const corners = shape.getAttribute('position');
  for (let n = 0; n < corners.count; n++)
    tri.v.push(...p.fromBufferAttribute(corners, n).applyMatrix4(at).applyMatrix4(k.m).toArray());
  const { index } = shape;
  for (let n = 0; n < (index?.count ?? corners.count); n++) tri.i.push(o + (index?.getX(n) ?? n));
}
/** Ramp from (x0,y0,z0) to (x1,y1,z1) with a given half-width — used under every staircase. */
export function ramp(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hw: number) {
  const dx = x1 - x0,
    dz = z1 - z0,
    l = Math.hypot(dx, dz),
    nx = (-dz / l) * hw,
    nz = (dx / l) * hw;
  triQuad([x0 - nx, y0, z0 - nz], [x0 + nx, y0, z0 + nz], [x1 + nx, y1, z1 + nz], [x1 - nx, y1, z1 - nz]);
}
