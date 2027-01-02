import { density, type SmokeCloud } from './smoke';

/** How fire burns down. Rain makes it go out sooner. */
export const burnt = (left: number, dt: number, storm: number) => Math.max(0, left - dt * (1 + storm * 3));

/** Takeaway clay pot rice acts as a molotov: 20% of a target's max HP per second for 10 seconds, but no boss dies of one. */
export const MOLOTOV = {
  seconds: 10,
  rate: 0.2,
  /** Health above this does not count, so that one pot takes at most 300 from a boss. */
  most: 150,
  radius: 3.2,
  height: 2,
} as const;

/** Fire damage dealt over one tick of `beat` seconds to a target with `maxHealth`. */
export const molotovDamage = (maxHealth: number, beat: number) =>
  Math.min(maxHealth, MOLOTOV.most) * MOLOTOV.rate * beat;

type Spot = { x: number; y: number; z: number };

/** Whether dense smoke covers a fire (or burning person, with radius 0) standing at `at`. */
export function smothered(at: Spot, radius: number, clouds: readonly SmokeCloud[]): boolean {
  for (const cloud of clouds) {
    if (density(cloud) < 0.5) continue;
    if (at.y + MOLOTOV.height < cloud.y || at.y > cloud.y + cloud.height) continue;
    if (Math.hypot(at.x - cloud.x, at.z - cloud.z) <= cloud.radius + radius) return true;
  }
  return false;
}

/** Whether a spot sits inside a clay pot fire on the ground. */
export function inMolotov(at: Spot, fire: Spot, radius: number): boolean {
  return Math.abs(at.y - fire.y) <= MOLOTOV.height && Math.hypot(at.x - fire.x, at.z - fire.z) <= radius;
}
