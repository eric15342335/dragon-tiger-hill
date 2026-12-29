/** How fire burns down. Rain makes it go out sooner. */
export const burnt = (left: number, dt: number, storm: number) => Math.max(0, left - dt * (1 + storm * 3));

/** Takeaway clay pot rice acts as a molotov: 20% of a target's max HP per second for 10 seconds, but no boss dies of one. */
export const MOLOTOV = {
  seconds: 10,
  rate: 0.2,
  /** Health above this does not count, so that one pot takes at most 300 from a boss. */
  most: 150,
  radius: 3.2,
} as const;

/** Fire damage dealt over one tick of `beat` seconds to a target with `maxHealth`. */
export const molotovDamage = (maxHealth: number, beat: number) =>
  Math.min(maxHealth, MOLOTOV.most) * MOLOTOV.rate * beat;
