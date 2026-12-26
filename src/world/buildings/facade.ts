/** Surfaces shared by everything that is built from a footprint. */
import { hex, type RGB, type Style } from '../../core/geometry/geometry-builder';

/** The desktop shader rounds seed × 997 to a whole number, so a seed that lands halfway between two speckles. */
const steady = (seed: number) => (Math.abs(seed * 997 - Math.floor(seed * 997) - 0.5) < 0.05 ? seed + 0.1 / 997 : seed);

export const fac = (
  c: RGB,
  seed: number,
  lit: number,
  kind: 0 | 1 | 2 | 3,
  cw: number,
  ch: number,
  ww: number,
  wh: number,
): Style => ({ mat: 'facade', c, a: [steady(seed), lit, kind, 0], d: [cw, ch, ww, wh] });
export const con: Style = { mat: 'concrete' };
export const roofHut: Style = { ...con, c: [0.8, 0.78, 0.75] };
export const metal = (h: string, r = 0.5, m = 0.6): Style => ({ mat: 'prop', c: hex(h), a: [r, m, 0, 0] });
