import type { Cover } from '../../logic/shelter';

const circle = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [Math.cos(a), Math.sin(a)] as const;
  });
const skyline = circle(12);
const distances = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 13, 16, 21, 27, 34, 55];
const rays = circle(112);

function top(c: Cover, x: number, z: number) {
  const i = Math.floor((x - c.minX) / c.cell),
    j = Math.floor((z - c.minZ) / c.cell);
  return i < 0 || i >= c.wide || j < 0 || j >= c.deep ? -Infinity : c.top[j * c.wide + i];
}

/** Fraction of diffuse light lost to the skyline, integrating sin²(elevation) around the horizon.
 * Sample the drawn town including station roofs, covered walkways and the flyovers. */
export function skyMask(c: Cover, x: number, y: number, z: number) {
  let sum = 0;
  for (const [u, v] of skyline) {
    let steepest = 0;
    for (const d of distances) steepest = Math.max(steepest, (top(c, x + u * d, z + v * d) - y - 1) / d);
    sum += (steepest * steepest) / (1 + steepest * steepest);
  }
  return sum / skyline.length;
}

/** Trace the lamp pool out to the first obstruction in each direction.
 * Under a deck, don't mistake the deck overhead for a wall all around the lamp. */
export function lampOutline(c: Cover, x: number, y: number, z: number, radius: number) {
  const ceiling = top(c, x, z);
  return rays.map(([u, v]) => {
    let d = c.cell * 2;
    for (; d < radius; d += c.cell) {
      const h = top(c, x + u * d, z + v * d);
      if (ceiling > y + 1 && h > y && h <= ceiling + 0.5) continue;
      if (h > y) break;
    }
    const length = Math.min(radius, d);
    return [u * length, v * length] as const;
  });
}
