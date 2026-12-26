/** Fit an oriented rectangle to each Lands lot before doing any world queries. */
import { areaInside, type Outline, type Point } from './outlines';

interface Plan extends Point {
  w: number;
  d: number;
  ry: number;
}
const cm = (v: number) => Math.round(v * 100) / 100;
function frame(points: Point[], ry: number) {
  const c = Math.cos(ry),
    s = Math.sin(ry);
  let left = Infinity,
    right = -Infinity,
    back = Infinity,
    front = -Infinity;
  for (const { x, z } of points) {
    const a = x * c - z * s,
      b = x * s + z * c;
    left = Math.min(left, a);
    right = Math.max(right, a);
    back = Math.min(back, b);
    front = Math.max(front, b);
  }
  return { x: (left + right) / 2, z: (back + front) / 2, w: right - left, d: front - back, ry };
}

/** The minimum-area enclosing rectangle is parallel to a convex hull edge.
 * Try the survey edges, including the edges of concavities. Nearly parallel
 * edges are indistinguishable at the centimetre precision used in the bake.
 */
function envelope(points: Point[]) {
  let best = frame(points, 0);
  const angles = new Set([0]);
  let a = points[points.length - 1];
  for (const b of points) {
    const angle = Math.atan2(a.z - b.z, b.x - a.x);
    const ry = Math.round((angle - Math.round(angle / (Math.PI / 2)) * (Math.PI / 2)) * 10000) / 10000;
    a = b;
    if (angles.has(ry)) continue;
    angles.add(ry);
    const box = frame(points, ry);
    if (box.w * box.d < best.w * best.d) best = box;
  }
  return best;
}

/** Offer progressively smaller setbacks on the same site. Reject envelopes
 * that would fill courts or erase large notches. Off-centre options may move
 * up to 2.4 m per axis and must still cover most of the surveyed area. */
export function lots({ rings, area }: Outline) {
  const box = envelope(rings[0]);
  const { ry } = box;
  const c = Math.cos(ry),
    s = Math.sin(ry);
  const local = rings.map((ring) => ring.map(({ x, z }) => ({ x: x * c - z * s - box.x, z: x * s + z * c - box.z })));
  const choices: (Plan & { overlap: number })[] = [];
  for (const [sx, sz] of [
    [1, 1],
    [0.85, 1],
    [1, 0.85],
    [0.72, 1],
    [1, 0.72],
    [0.84, 0.84],
    [0.72, 0.84],
    [0.84, 0.72],
    [0.63, 1],
    [1, 0.63],
    [0.77, 0.8],
    [0.8, 0.77],
    [0.66, 0.92],
    [0.92, 0.66],
  ]) {
    const w = cm(box.w * sx),
      d = cm(box.d * sz);
    if (Math.min(w, d) < 2.25) continue;
    const dx = Math.min(2.4, Math.max(0, (box.w - w) / 2));
    const dz = Math.min(2.4, Math.max(0, (box.d - d) / 2));
    const offsets = [[0, 0]];
    if (dx > 0.2 && dz > 0.2) offsets.push([dx, dz], [dx, -dz], [-dx, dz], [-dx, -dz]);
    if (dx > 0.2) offsets.push([-dx, 0], [dx, 0]);
    if (dz > 0.2) offsets.push([0, -dz], [0, dz]);
    for (const [a, b] of offsets) {
      const frameBounds = { minX: a - w / 2, maxX: a + w / 2, minZ: b - d / 2, maxZ: b + d / 2 };
      if (local.slice(1).some((hole) => areaInside([hole], frameBounds) > 0.001)) continue;
      const common = areaInside(local, frameBounds);
      const overlap = common / (w * d + area - common);
      if (overlap < 0.56 || common < area * 0.6 || common < w * d * 0.68) continue;
      const u = box.x + a,
        v = box.z + b;
      choices.push({ x: cm(u * c + v * s), z: cm(v * c - u * s), w, d, ry, overlap });
    }
  }
  return choices.toSorted((a, b) => b.overlap - a.overlap);
}

/** Clearance probes across the footprint and along all four edges. */
export function* probes({ x, z, w, d, ry }: Plan) {
  const c = Math.cos(ry),
    s = Math.sin(ry);
  const nx = Math.ceil(w / 2),
    nz = Math.ceil(d / 2);
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      const a = w * (i / nx - 0.5),
        b = d * (j / nz - 0.5);
      yield { x: x + a * c + b * s, z: z - a * s + b * c };
    }
}
