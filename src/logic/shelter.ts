/** Which places are out of the rain: the height of whatever is on top of each spot, seen from straight above. */
export interface Cover {
  /** Metres between two cells. */
  cell: number;
  minX: number;
  minZ: number;
  wide: number;
  deep: number;
  /** Height of the highest thing over the middle of each cell. */
  top: Float32Array;
}
/** Nothing at all overhead. */
export const OPEN = -100;
/** How far above your feet something has to be to keep you dry, in metres. A kerb, a bench or a car does not. */
export const HEADROOM = 1.6;

export function cover(minX: number, minZ: number, width: number, depth: number, cell: number): Cover {
  const [wide, deep] = [Math.ceil(width / cell), Math.ceil(depth / cell)];
  return { cell, minX, minZ, wide, deep, top: new Float32Array(wide * deep).fill(OPEN) };
}

/** Adds every triangle that rain would land on. `p` holds x, y and z of each corner. */
export function lay(c: Cover, p: ArrayLike<number>, index: ArrayLike<number>) {
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const [ax, ay, az] = [p[i], p[i + 1], p[i + 2]];
    const [ux, uy, uz] = [p[j] - ax, p[j + 1] - ay, p[j + 2] - az];
    const [vx, vy, vz] = [p[k] - ax, p[k + 1] - ay, p[k + 2] - az];
    // twice the area as seen from above, which is next to nothing for a wall
    const flat = ux * vz - uz * vx;
    if (Math.abs(flat) <= 0.3 * Math.hypot(uy * vz - uz * vy, flat, ux * vy - uy * vx)) continue;
    const from = (a: number, u: number, v: number, min: number) =>
      Math.max(0, Math.ceil((a + Math.min(0, u, v) - min) / c.cell - 0.5));
    const to = (a: number, u: number, v: number, min: number, n: number) =>
      Math.min(n - 1, Math.floor((a + Math.max(0, u, v) - min) / c.cell - 0.5));
    const right = to(ax, ux, vx, c.minX, c.wide);
    const bottom = to(az, uz, vz, c.minZ, c.deep);
    for (let row = from(az, uz, vz, c.minZ); row <= bottom; row++)
      for (let col = from(ax, ux, vx, c.minX); col <= right; col++) {
        const [dx, dz] = [c.minX + (col + 0.5) * c.cell - ax, c.minZ + (row + 0.5) * c.cell - az];
        const [a, b] = [(dx * vz - dz * vx) / flat, (dz * ux - dx * uz) / flat];
        if (a < 0 || b < 0 || a + b > 1) continue;
        const at = row * c.wide + col;
        c.top[at] = Math.max(c.top[at], ay + a * uy + b * vy);
      }
  }
}

/** Height of whatever is on top of a spot. The skyline asks this millions of times, so it makes no arrays. */
export const above = (c: Cover, x: number, z: number) => {
  const col = Math.floor((x - c.minX) / c.cell);
  const row = Math.floor((z - c.minZ) / c.cell);
  return col < 0 || row < 0 || col >= c.wide || row >= c.deep ? OPEN : c.top[row * c.wide + col];
};
/** How much rain reaches a spot, from 0 under a roof to 1 in the open, and something between at the edge of one. */
export const exposure = (c: Cover, x: number, y: number, z: number) =>
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].filter(([dx, dz]) => above(c, x + dx, z + dz) < y + HEADROOM).length / 4;
