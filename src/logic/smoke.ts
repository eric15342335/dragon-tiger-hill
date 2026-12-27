/** Smoke grenades. A cloud is an upright cylinder of smoke that stands where it landed until its time runs out. */

import { GUNS } from './arms';
import { smooth } from './math';

/** A cloud of smoke; `(x, y, z)` is the centre of its base on the ground. */
export interface SmokeCloud {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  /** Seconds of smoke left, paused while a grenade has cleared the air. */
  left: number;
  /** Seconds until full density after a blast, including the clear interval. */
  recovery: number;
}

const seconds = 20;
export const SMOKE = {
  seconds,
  radius: 5,
  height: 4.6,
  /** Metres from which somebody can be made out even in the thick of it. */
  near: 4,
  fuse: 1.2,
  dispersal: 5,
  refill: 2,
  // Bound the pool even if repeated blasts keep old clouds alive.
  limit: Math.ceil(seconds / GUNS.smoke.interval),
} as const;

/** A fresh cloud at full life, standing on the ground at `(x, y, z)`. */
export const cloudAt = (x: number, y: number, z: number): SmokeCloud => ({
  x,
  y,
  z,
  radius: SMOKE.radius,
  height: SMOKE.height,
  left: SMOKE.seconds,
  recovery: 0,
});

/** The last two seconds of recovery ease the smoke back in. Fresh canisters have their own initial burst. */
export const density = (cloud: SmokeCloud) => smooth(SMOKE.refill, 0, cloud.recovery);

/** Ages every cloud by `dt` seconds and drops the ones that have cleared, without touching `clouds`. */
export function aged(clouds: readonly SmokeCloud[], dt: number): SmokeCloud[] {
  // A zero step keeps even a cloud that was handed over with no time left.
  if (dt === 0) return clouds.map((cloud) => ({ ...cloud }));
  const left: SmokeCloud[] = [];
  for (const cloud of clouds) {
    // Only the clear interval pauses the smoke clock. A step can cross into the fade.
    const gap = Math.max(0, cloud.recovery - SMOKE.refill);
    const remaining = cloud.left - Math.max(0, dt - gap);
    const recovery = Math.max(0, cloud.recovery - dt);
    // Snap away rounding crumbs at the start of the fade and at expiry.
    if (remaining > 1e-9) {
      left.push({
        ...cloud,
        left: remaining,
        recovery: Math.abs(recovery - SMOKE.refill) < 1e-9 ? SMOKE.refill : recovery,
      });
    }
  }
  return left;
}

type Point = { x: number; y: number; z: number };

/** Whether the straight line from `from` to `to` passes through the cloud's upright cylinder. */
export function intersects(cloud: SmokeCloud, from: Point, to: Point): boolean {
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
  let [lo, hi] = [0, 1];

  // Height: the part of the segment inside the slab y..y+height.
  if (dy === 0) {
    if (from.y < cloud.y || from.y > cloud.y + cloud.height) return false;
  } else {
    const bottom = (cloud.y - from.y) / dy;
    const top = (cloud.y + cloud.height - from.y) / dy;
    lo = Math.max(lo, Math.min(bottom, top));
    hi = Math.min(hi, Math.max(bottom, top));
    if (lo > hi) return false;
  }

  // Find the closest point to the axis on just the part of the line within the cloud's height.
  const [ox, oz] = [from.x - cloud.x, from.z - cloud.z];
  const length2 = dx * dx + dz * dz;
  const t = length2 === 0 ? lo : Math.max(lo, Math.min(hi, -(ox * dx + oz * dz) / length2));
  // A line grazing the rim counts, including the rounding error of a rotated tangent.
  return (ox + t * dx) ** 2 + (oz + t * dz) ** 2 <= cloud.radius ** 2 + 1e-12;
}

/** The first wisps can be scattered again, but only half-density smoke and thicker hides a target. */
export function blocks(cloud: SmokeCloud, from: Point, to: Point): boolean {
  return density(cloud) >= 0.5 && intersects(cloud, from, to);
}

/** Whether any of the clouds hides the straight line from `from` to `to`. Nothing hides somebody who is close. */
export function obscured(from: Point, to: Point, clouds: readonly SmokeCloud[]): boolean {
  if (Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) < SMOKE.near) return false;
  return clouds.some((cloud) => blocks(cloud, from, to));
}
