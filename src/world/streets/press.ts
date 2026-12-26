/**
 * Pushes the hillside down wherever it would show through a road, pavement or floor.
 *
 * The terrain is a grid with a point every 3.25 metres, far coarser than a kerb, so carving by formula always leaves a
 * few triangles poking out. This looks at the finished paving instead and lowers exactly the grid points at fault.
 */
import type { Geo } from '../../core/geometry/geometry-builder';
import { corners, HEIGHTS, heightAt } from '../layout';

/** How far below each kind of paving the soil has to stay, in metres. */
const CLEAR: Record<string, number> = { road: 0.12, walk: 0.1, paver: 0.066, tile: 0.066 };
/** Anything buried deeper than this is a basement, and the hill is meant to be above it. */
const BURIED = 2.4;

export function pressTerrain(paving: Iterable<[material: string, geometry: Geo]>) {
  for (const [material, g] of paving) {
    const clear = CLEAR[material];
    if (clear === undefined) continue;
    for (let t = 0; t < g.idx.length; t += 3) {
      const [a, b, c] = [g.idx[t] * 3, g.idx[t + 1] * 3, g.idx[t + 2] * 3];
      const side = (k: number) => [g.p[b + k] - g.p[a + k], g.p[c + k] - g.p[a + k]];
      const [[ux, vx], [uy, vy], [uz, vz]] = [side(0), side(1), side(2)];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const size = Math.hypot(nx, ny, nz);
      if (size < 1e-6 || ny / size < 0.7) continue;
      const across = Math.max(1, Math.ceil(Math.hypot(ux, uz) / 0.3));
      const along = Math.max(1, Math.ceil(Math.hypot(vx, vz) / 0.3));
      for (let i = 0; i <= across; i++)
        for (let j = 0; j <= along * (1 - i / across); j++) {
          const [u, v] = [i / across, j / along];
          const [x, y, z] = [g.p[a] + ux * u + vx * v, g.p[a + 1] + uy * u + vy * v, g.p[a + 2] + uz * u + vz * v];
          const under = corners(x, z);
          const over = heightAt(under) - (y - clear);
          if (over <= 0 || over >= BURIED) continue;
          // each point moves by its share, which brings this spot down by exactly `over`
          const { wa, wb, wc } = under;
          const share = over / (wa * wa + wb * wb + wc * wc);
          HEIGHTS[under.a] -= share * wa;
          HEIGHTS[under.b] -= share * wb;
          HEIGHTS[under.c] -= share * wc;
        }
    }
  }
}
