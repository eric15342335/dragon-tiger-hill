/** Clamps `v` to [lo, hi]. */
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Hermite interpolation between two edges; edges may be reversed. */
export function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** Frame-rate independent exponential damping. */
export const damp = (a: number, b: number, rate: number, dt: number): number => lerp(a, b, 1 - Math.exp(-rate * dt));
/** Like `damp`, but never faster than `most` a second. */
export const ease = (a: number, b: number, rate: number, most: number, dt: number): number =>
  a + clamp(damp(a, b, rate, dt) - a, -most * dt, most * dt);
/** Wraps an angle to (-π, π]. */
export function wrapPi(angle: number): number {
  const turn = Math.PI * 2;
  const r = angle - turn * Math.ceil((angle - Math.PI) / turn);
  return r;
}
