/** Leaves out things too small to see. Every mesh may carry a reach, in metres, beyond which it is hidden. */
import {
  cameraPosition,
  Discard,
  float,
  Fn,
  interleavedGradientNoise,
  type Nd,
  positionWorld,
  saturate,
  screenCoordinate,
  uniform,
} from 'three/tsl';
import { type Material, Mesh, type Object3D, type PerspectiveCamera, Vector3 } from 'three/webgpu';

import { clamp } from '../../logic/math';
import { U } from './shared-uniforms';

/** Size classes: railings and window ledges, then street furniture and awnings, then buildings and ground. */
export type Size = 0 | 1 | 2;
export const sizeOf = (a: number, b: number, c = 0): Size => {
  // the middle dimension decides: a 10 metre rail is still only as visible as it is thick
  const [, middle] = [Math.abs(a), Math.abs(b), Math.abs(c)].toSorted((p, q) => q - p);
  return middle < 0.42 ? 0 : middle < 1.7 ? 1 : 2;
};
/** Small things are culled in small cells, so a street of railings is not all or nothing. */
export const CELL: Record<Size, number> = { 0: 32.5, 1: 65, 2: 130 };

/** How much of something is there, from 1 in the first three quarters of its reach to 0 at the end of it. */
export const presence = (reach: Nd, away: Nd) => {
  const end = reach.mul(U.reach);
  return saturate(end.sub(away).div(end.mul(0.25)));
};
/** An even pattern of thresholds from 0 to 1. Drawing only the pixels below a share fades things without blending. */
export const speckle = () => interleavedGradientNoise(screenCoordinate.xy);

const FOREVER = 1e6;
const reachOf = uniform(FOREVER).onObjectUpdate(({ object }) => Number(object.userData['reach'] ?? FOREVER));
/**
 * The same material, for things that carry a reach: they dissolve towards the end of it, so nothing is ever seen to
 * appear. Skipping pixels has a cost, so walls and ground, which are always drawn, keep the original.
 */
export function dissolving(material: Material, away: Nd): Material {
  const soft = material.clone();
  const there = speckle().lessThan(presence(reachOf, away));
  const whole: Nd | null = Reflect.get(material, 'fragmentNode');
  if (whole)
    Object.assign(soft, {
      fragmentNode: Fn(() => {
        Discard(there.not());
        return whole;
      })(),
    });
  // seen from the sun nothing is far away, and its shadow stays whole
  else Object.assign(soft, { maskNode: there, maskShadowNode: float(0).lessThan(1) });
  return soft;
}
const softened = new WeakMap<Material, Material>();
/** The usual way to dissolve: by the distance of every pixel. All users of a material share the result. */
export function fading(material: Material): Material {
  const soft = softened.get(material) ?? dissolving(material, positionWorld.sub(cameraPosition).length());
  softened.set(material, soft);
  return soft;
}

const gaze = new Vector3();
/** Whether something coming or going at a place would be seen, given how far away it has faded out. */
export function noticed(camera: PerspectiveCamera, x: number, y: number, z: number, near: number, far: number) {
  const [dx, dy, dz] = [x - camera.position.x, y + 1 - camera.position.y, z - camera.position.z];
  const d = Math.hypot(dx, dy, dz);
  if (d < near) return true;
  const { x: gx, y: gy, z: gz } = camera.getWorldDirection(gaze);
  return d < far && (dx * gx + dy * gy + dz * gz) / d > 0.55;
}

/** Distances are looked at again every 2 m, so things are switched on this much before they start to show. */
const SLACK = 3;

export class Detail {
  private readonly items: { mesh: Mesh; x: number; y: number; z: number; reach: number; radius: number }[] = [];
  private stale = false;
  private readonly last = { x: Infinity, y: 0, z: 0, share: 1 };

  collect(root: Object3D) {
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const reach: unknown = o.userData['reach'];
      if (typeof reach !== 'number') return;
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (!g.boundingSphere) return;
      const { center, radius } = g.boundingSphere;
      this.items.push({ mesh: o, x: center.x, y: center.y, z: center.z, reach, radius });
    });
  }
  /**
   * `goal` is how much of its usual reach everything should keep. It gets there gradually, or it would show.
   * @returns whether that made something that casts a shadow come or go, once it has got there. Walking renews shadows anyway.
   */
  update(eye: Vector3, goal: number): boolean {
    U.reach.value += clamp(goal - U.reach.value, -0.004, 0.004);
    const share = U.reach.value;
    const steady = share === this.last.share;
    if (steady && this.stale) {
      this.stale = false;
      return true;
    }
    if (steady && Math.hypot(eye.x - this.last.x, eye.y - this.last.y, eye.z - this.last.z) < 2) return false;
    Object.assign(this.last, { x: eye.x, y: eye.y, z: eye.z, share });
    for (const i of this.items) {
      const visible =
        (i.x - eye.x) ** 2 + (i.y - eye.y) ** 2 + (i.z - eye.z) ** 2 < (i.reach * share + i.radius + SLACK) ** 2;
      this.stale ||= !steady && i.mesh.castShadow && visible !== i.mesh.visible;
      i.mesh.visible = visible;
    }
    return false;
  }
}
