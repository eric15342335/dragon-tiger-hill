/**
 * Shared smooth lofting and curved-panel helpers for procedural Hong Kong vehicles.
 * Keeps cross-sections rounded with crease-preserving normals and matched glazing seams.
 */
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { BoxGeometry, BufferAttribute, BufferGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { clamp, lerp } from '../../logic/math';
import { cut } from './cabin';

export type Point2 = readonly [z: number, y: number];
export type WindowQuad = readonly [Point2, Point2, Point2, Point2];
export type Span = readonly [from: number, to: number];

/** Piecewise-linear profile through points ordered from front (+Z) to rear (-Z). */
export const curve = (points: readonly Point2[]) => (z: number) => {
  const next = points.findIndex(([at]) => at <= z);
  const i = next < 0 ? points.length - 1 : Math.max(1, next);
  const [[a, from], [b, to]] = [points[i - 1], points[i]];
  return lerp(from, to, clamp((z - a) / (b - a)));
};

/** Evenly spaced sample stations from `from` to `to` inclusive. */
export const along = (from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => lerp(from, to, i / steps));

/** Smooth longitudinal stations clustered over semicircular wheel arches. */
export const archStations = (axles: readonly number[], archR: number, steps = 18) =>
  axles.flatMap((z) => Array.from({ length: steps + 1 }, (_, i) => z + Math.cos((i / steps) * Math.PI) * archR));

/** De-duplicates stations that sit within `eps` metres so lofted grids stay non-degenerate. */
function sortStations(stations: readonly number[], eps = 1e-4): number[] {
  const sorted = stations.toSorted((a, b) => b - a);
  const out: number[] = [];
  for (const z of sorted) if (out.length === 0 || out[out.length - 1] - z > eps) out.push(z);
  return out;
}

/** One lofted bodywork skin defined by longitudinal stations and cross-section functions. */
export interface Skin {
  stations: readonly number[];
  bottom: (z: number) => number;
  top: (z: number) => number;
  side: (y: number, z: number) => number;
  /** Radius of the shoulder fillet between side and top, and crown height at centreline. */
  round: number;
  crown: number;
  /** Plan-view corner pullback mapping `(x, z) -> z`. */
  sweep?: (x: number, z: number) => number;
  /** Crease threshold in radians for smooth vs sharp shading. */
  crease?: number;
  /** Lower flank vertical subdivision steps (default 5 rungs). */
  rungs?: readonly number[];
  /** Number of rounded corner samples along the shoulder fillet (default 4). */
  cornerSteps?: number;
}

const DEFAULT_RUNGS: readonly number[] = [0, 0.25, 0.5, 0.75, 1];

/** Builds a smooth plan-view corner sweep matching coachwork `sweep`. */
export const planSweep = (halfL: number, width: number, nose: number) => (x: number, z: number) => {
  const reach = Math.abs(z) / halfL;
  return z - Math.sign(z) * nose * ((2 * x) / width) ** 2 * Math.max(0, reach - 0.55) * 2.2;
};

/** Half a cross-section from the lower sill up over the rounded shoulder to the centreline. */
function skinSection(s: Skin, z: number): [x: number, y: number][] {
  const [low, top] = [s.bottom(z), s.top(z)];
  const span = Math.max(0.01, top - low);
  const r = Math.min(s.round, span * 0.58);
  const edge = s.side(top - r, z);
  const rx = r * 1.35;
  const inner = Math.max(0, edge - rx);
  const rungs = s.rungs ?? DEFAULT_RUNGS;
  const cs = s.cornerSteps ?? 4;
  const corner: [number, number][] = Array.from({ length: cs - 1 }, (_, i) => {
    const a = ((i + 1) / cs) * (Math.PI / 2);
    return [inner + rx * Math.cos(a), top - r + r * Math.sin(a)];
  });
  return [
    ...rungs.map((t): [number, number] => [s.side(lerp(low, top - r, t), z), lerp(low, top - r, t)]),
    ...corner,
    [inner, top],
    [inner * 0.5, top + s.crown * 0.75],
    [0, top + s.crown],
  ];
}

/** Lofts a closed multi-station shell into `k`, with optional triangle cutout for open cabins. */
export function loftSkin(k: GeometryBuilder, style: Style, s: Skin, gone?: Parameters<typeof cut>[1], capCols = 6) {
  const stations = sortStations(s.stations);
  const sweep = s.sweep ?? ((_x, z) => z);
  const position: number[] = [];
  const index: number[] = [];
  const grid = (rows: V3[][]) => {
    const from = position.length / 3;
    const across = rows[0].length;
    for (const [x, y, z] of rows.flat()) position.push(x, y, sweep(x, z));
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j + 1 < across; j++) {
        const a = from + i * across + j;
        index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
      }
  };
  const ring = (z: number) => {
    const half = skinSection(s, z);
    return [
      ...half,
      ...half
        .slice(0, -1)
        .toReversed()
        .map(([x, y]): [number, number] => [-x, y]),
    ].map(([x, y]): V3 => [x, y, z]);
  };
  grid(stations.map(ring));
  const cap = (z: number, face: number) => {
    const ts = Array.from({ length: capCols }, (_, i) => -1 + (2 * i) / (capCols - 1));
    grid(skinSection(s, z).map(([x, y]) => ts.map((t): V3 => [-t * face * x, y, z])));
  };
  cap(stations[0], 1);
  cap(stations[stations.length - 1], -1);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  const smooth = toCreasedNormals(g, s.crease ?? 0.62);
  k.add(style, gone ? cut(smooth, gone) : smooth);
}

/** Smooth rounded-rectangle horizontal ring, clockwise from above starting at front-right (-X, +Z). */
export function roundedRing(
  y: number,
  halfW: number,
  frontZ: number,
  rearZ: number,
  radius: number,
  cornerSteps = 6,
): V3[] {
  const r = Math.min(radius, halfW * 0.9, (frontZ + rearZ) * 0.45);
  const pts: V3[] = [];
  // Four corners: FR (-w+r, f-r), FL (w-r, f-r), RL (w-r, -b+r), RR (-w+r, -b+r).
  // Angles sweep from PI to PI/2, PI/2 to 0, 0 to -PI/2, -PI/2 to -PI in (x=cos, z=sin).
  const corners: readonly [cx: number, cz: number, a0: number, a1: number][] = [
    [-halfW + r, frontZ - r, Math.PI, Math.PI / 2],
    [halfW - r, frontZ - r, Math.PI / 2, 0],
    [halfW - r, -rearZ + r, 0, -Math.PI / 2],
    [-halfW + r, -rearZ + r, -Math.PI / 2, -Math.PI],
  ];
  for (const [cx, cz, a0, a1] of corners)
    for (let i = 0; i <= cornerSteps; i++) {
      const a = lerp(a0, a1, i / cornerSteps);
      pts.push([cx + r * Math.cos(a), y, cz + r * Math.sin(a)]);
    }
  return pts;
}

/** Wraps a lofted band between two matching horizontal rings with creased normals. */
export function wrapRings(
  k: GeometryBuilder,
  style: Style,
  low: readonly V3[],
  high: readonly V3[],
  skip: readonly number[] = [],
  crease = 0.65,
) {
  const n = low.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const skipSet = new Set(skip);
  for (let i = 0; i < n; i++) {
    if (skipSet.has(i)) continue;
    const j = (i + 1) % n;
    const base = pos.length / 3;
    pos.push(...low[i], ...low[j], ...high[j], ...high[i]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  if (!idx.length) return;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  k.add(style, toCreasedNormals(g, crease));
}

/** Closes the top of a horizontal ring with a smooth crowned cap facing +Y. */
export function capRing(k: GeometryBuilder, style: Style, ring: readonly V3[], crownY?: number, crease = 0.65) {
  const n = ring.length;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const [x, y, z] of ring) {
    cx += x;
    cy += y;
    cz += z;
  }
  const mid: V3 = [cx / n, crownY ?? cy / n, cz / n];
  const pos: number[] = [mid[0], mid[1], mid[2]];
  for (const p of ring) pos.push(p[0], p[1], p[2]);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % n);
    // Outward +Y winding for rings running clockwise from above (-X,+Z -> +X,+Z).
    idx.push(0, a, b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  k.add(style, toCreasedNormals(g, crease));
}

/** Closes the bottom of a horizontal ring facing -Y. */
export function floorRing(k: GeometryBuilder, style: Style, ring: readonly V3[]) {
  const n = ring.length;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const [x, y, z] of ring) {
    cx += x;
    cy += y;
    cz += z;
  }
  const pos: number[] = [cx / n, cy / n, cz / n];
  for (const p of ring) pos.push(p[0], p[1], p[2]);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % n);
    // Outward -Y winding for rings running clockwise from above (-X,+Z -> +X,+Z).
    idx.push(0, b, a);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  k.add(style, toCreasedNormals(g, 0.5));
}

/** A curved plate bent along the front (+1) or rear (-1) face conforming to `end(x)`. */
export function bentPlate(
  k: GeometryBuilder,
  style: Style,
  face: number,
  [x, y]: readonly [number, number],
  [w, h]: readonly [number, number],
  out: number,
  endFn: (x: number) => number,
  thick = 0.06,
) {
  const segs = Math.max(1, Math.round(w / 0.12));
  const g = new BoxGeometry(w, h, thick, segs);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i) + x;
    p.setXYZ(i, px, p.getY(i) + y, p.getZ(i) + face * (endFn(px) + out - thick / 2));
  }
  k.add(style, g);
}

/** Flat window quad mirrored to both sides of a lofted cabin. */
export function sidePane(
  k: GeometryBuilder,
  style: Style,
  corners: WindowQuad,
  xAtY: (y: number) => number,
  out: number,
) {
  for (const side of [1, -1]) {
    const [a, b, c, d] = corners.map(([z, y]): V3 => [side * (xAtY(y) + out), y, z]);
    if (side > 0) k.quad(style, a, b, c, d);
    else k.quad(style, b, a, d, c);
  }
}

/** Curved windscreen (+1) or rear window (-1) strip conforming to an upper skin. */
export function endScreen(
  k: GeometryBuilder,
  style: Style,
  face: number,
  [from, to]: Span,
  [left, right]: Span,
  [baseZ, headZ]: Span,
  topFn: (z: number) => number,
  sideFn: (y: number, z?: number) => number,
  round: number,
  crown: number,
  out: number,
  segs = 6,
) {
  const point = (t: number, across: number): V3 => {
    const z = lerp(baseZ, headZ, t);
    const y = topFn(z);
    const inner = sideFn(y - round, z) - round * 1.35;
    return [across * inner, y + crown * (1 - across * across) + out, z + face * out];
  };
  for (let i = 0; i < segs; i++) {
    const [a, b] = [i, i + 1].map((n) => lerp(left, right, n / segs) * face);
    k.quad(style, point(from, a), point(from, b), point(to, b), point(to, a));
  }
}

/** Smooth semicircular wheel-arch wall cutouts and dark inner wheel-well liners. */
export function coachWheelArches(
  k: GeometryBuilder,
  paint: Style,
  liner: Style,
  halfW: number,
  lowY: number,
  sillY: number,
  frontZ: number,
  rearZ: number,
  axles: readonly number[],
  archRx: number,
  archRy: number,
  innerDepth: number,
  steps = 18,
) {
  const ordered = axles.toSorted((a, b) => a - b);
  for (const side of [-1, 1]) {
    const x = side * halfW;
    const edge = (z: number, y: number): V3 => [x, y, z];
    const points: V3[] = [edge(-rearZ, lowY)];
    for (const az of ordered)
      for (let i = 0; i <= steps; i++) {
        const a = (i * Math.PI) / steps;
        points.push(edge(az - archRx * Math.cos(a), lowY + archRy * Math.sin(a)));
      }
    points.push(edge(frontZ, lowY));
    for (let i = 1; i < points.length; i++) {
      const [a, b] = side === 1 ? [points[i], points[i - 1]] : [points[i - 1], points[i]];
      k.quad(paint, a, b, [x, sillY, b[2]], [x, sillY, a[2]]);
      if (a[1] > lowY + 1e-3 || b[1] > lowY + 1e-3)
        k.quad(liner, b, a, [x - side * innerDepth, a[1], a[2]], [x - side * innerDepth, b[1], b[2]]);
    }
    for (const az of ordered)
      k.box(liner, side * (halfW - innerDepth), lowY, az, 0.04, archRy + 0.04, archRx * 2 + 0.04, 'tb');
  }
}

/** Subdivides a flat window quad into a grid so far-LOD simplification preserves dark glass colour. */
export function windowGrid(k: GeometryBuilder, style: Style, a: V3, b: V3, c: V3, d: V3, cols = 4, rows = 2) {
  const bilerp = (u: number, v: number): V3 => {
    const lx = a[0] + (b[0] - a[0]) * u;
    const ly = a[1] + (b[1] - a[1]) * u;
    const lz = a[2] + (b[2] - a[2]) * u;
    const rx = d[0] + (c[0] - d[0]) * u;
    const ry = d[1] + (c[1] - d[1]) * u;
    const rz = d[2] + (c[2] - d[2]) * u;
    return [lx + (rx - lx) * v, ly + (ry - ly) * v, lz + (rz - lz) * v];
  };
  for (let r = 0; r < rows; r++) {
    const v0 = r / rows;
    const v1 = (r + 1) / rows;
    for (let col = 0; col < cols; col++) {
      const u0 = col / cols;
      const u1 = (col + 1) / cols;
      k.quad(style, bilerp(u0, v0), bilerp(u1, v0), bilerp(u1, v1), bilerp(u0, v1));
    }
  }
}

/** Smooth cylindrical/elliptical horizontal side strip or livery band along a curved body flank. */
export function sideStripe(
  k: GeometryBuilder,
  style: Style,
  zFrom: number,
  zTo: number,
  yLow: number,
  yHigh: number,
  sideFn: (y: number, z: number) => number,
  out: number,
  segs = 10,
) {
  for (const side of [-1, 1])
    for (let i = 0; i < segs; i++) {
      const z0 = lerp(zFrom, zTo, i / segs);
      const z1 = lerp(zFrom, zTo, (i + 1) / segs);
      const p = (z: number, y: number): V3 => [side * (sideFn(y, z) + out), y, z];
      if (side > 0) k.quad(style, p(z0, yLow), p(z1, yLow), p(z1, yHigh), p(z0, yHigh));
      else k.quad(style, p(z1, yLow), p(z0, yLow), p(z0, yHigh), p(z1, yHigh));
    }
}
