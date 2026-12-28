/**
 * Shared smooth lofting and curved-panel helpers for procedural Hong Kong vehicles.
 * Keeps cross-sections rounded with crease-preserving normals and matched glazing seams.
 */
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { BoxGeometry, BufferAttribute, BufferGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { clamp, lerp } from '../../logic/math';
import { cut } from './cabin';

type Point2 = readonly [z: number, y: number];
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
  /** Optional window sill height dividing lower belt wall from window glazing zone. */
  sill?: number;
  /** Plan-view corner pullback mapping `(x, z) -> z`. */
  sweep?: (x: number, z: number) => number;
  /** Crease threshold in radians for smooth vs sharp shading. */
  crease?: number;
  /** Lower flank vertical subdivision steps (default 5 rungs). */
  rungs?: readonly number[];
  /** Number of rounded corner samples along the shoulder fillet (default 5). */
  cornerSteps?: number;
}

export type SkinStyle = Style | ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => Style);

export interface GreenhouseConfig {
  skin: Skin;
  body: Style;
  pillar: Style;
  glass: Style;
  pane: Style;
  lining: Style;
  /** Sloped front windscreen `[baseZ, topZ]` ordered from front (+Z) to rear (-Z). */
  frontScreen: readonly [baseZ: number, topZ: number];
  /** Sloped rear windscreen `[topZ, baseZ]` ordered from front (+Z) to rear (-Z). */
  rearScreen: readonly [topZ: number, baseZ: number];
  /** Side window spans `[frontZ, rearZ]`. */
  sideWindows: readonly Span[];
  /** Side pillar spans `[frontZ, rearZ]` rendered in `pillar` style instead of `body`. */
  blackPillars?: readonly Span[];
  /** Optional tinted band across the upper front windscreen `[frontZ, rearZ, style]`. */
  tintBand?: readonly [frontZ: number, rearZ: number, style: Style];
  /** Optional seal frame thickness around side window edges (`0` disables). */
  trimStyle?: Style;
}

export interface RingBand {
  style: Style;
  low: readonly V3[];
  high: readonly V3[];
  skip?: readonly number[];
}

const DEFAULT_RUNGS: readonly number[] = [0, 0.25, 0.5, 0.75, 1];
const CROWN_STEPS: readonly number[] = [0.75, 0.5, 0.25, 0];

/** Builds a smooth plan-view corner sweep matching coachwork `sweep`. */
export const planSweep = (halfL: number, width: number, nose: number) => (x: number, z: number) => {
  const reach = Math.abs(z) / halfL;
  return z - Math.sign(z) * nose * ((2 * x) / width) ** 2 * Math.max(0, reach - 0.55) * 2.2;
};

type SectionZone = 'belt' | 'sideWin' | 'rail' | 'roof';

/** Half a cross-section from the lower sill up over the rounded shoulder to the centreline. */
function skinSection(s: Skin, z: number): { pts: [x: number, y: number][]; zones: SectionZone[] } {
  const [low, top] = [s.bottom(z), s.top(z)];
  const span = Math.max(0.01, top - low);
  const r = Math.min(s.round, span * 0.58);
  const topWall = Math.max(low + 0.004, top - r);
  const edge = s.side(topWall, z);
  const rx = r * 1.35;
  const inner = Math.max(0, edge - rx);
  const cs = s.cornerSteps ?? 5;
  const pts: [number, number][] = [];
  const zones: SectionZone[] = [];

  if (s.sill !== undefined) {
    const sillY = Math.min(s.sill, Math.max(low + 0.002, topWall - 0.002));
    pts.push([s.side(low, z), low]);
    zones.push('belt');
    pts.push([s.side(sillY, z), sillY]);
    zones.push('sideWin');
    const wallSteps = 3;
    for (let i = 1; i <= wallSteps; i++) {
      const y = lerp(sillY, topWall, i / wallSteps);
      pts.push([s.side(y, z), y]);
      if (i < wallSteps) zones.push('sideWin');
    }
  } else {
    const rungs = s.rungs ?? DEFAULT_RUNGS;
    for (const [i, t] of rungs.entries()) {
      const y = lerp(low, topWall, t);
      pts.push([s.side(y, z), y]);
      if (i + 1 < rungs.length) zones.push('belt');
    }
  }

  for (let i = 1; i < cs; i++) {
    const a = (i / cs) * (Math.PI / 2);
    pts.push([inner + rx * Math.cos(a), topWall + r * Math.sin(a)]);
    zones.push('rail');
  }
  zones.push('rail');
  pts.push([inner, top]);
  for (const frac of CROWN_STEPS) {
    const t = 1 - frac * frac;
    pts.push([inner * frac, top + s.crown * (0.25 + 0.75 * t)]);
    zones.push('roof');
  }
  return { pts, zones };
}

/** Partitions triangles of a creased geometry into style buckets preserving smooth precomputed normals. */
function emitByStyle(
  k: GeometryBuilder,
  smooth: BufferGeometry,
  pick: (x: number, y: number, z: number, nx: number, ny: number, nz: number, triIndex: number) => Style | null,
) {
  const whole = smooth.index ? smooth.toNonIndexed() : smooth;
  const p = whole.getAttribute('position');
  const n = whole.getAttribute('normal');
  const buckets = new Map<Style, { pos: number[]; norm: number[] }>();
  const triCount = p.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const cx = (p.getX(i0) + p.getX(i1) + p.getX(i2)) / 3;
    const cy = (p.getY(i0) + p.getY(i1) + p.getY(i2)) / 3;
    const cz = (p.getZ(i0) + p.getZ(i1) + p.getZ(i2)) / 3;
    const nx = (n.getX(i0) + n.getX(i1) + n.getX(i2)) / 3;
    const ny = (n.getY(i0) + n.getY(i1) + n.getY(i2)) / 3;
    const nz = (n.getZ(i0) + n.getZ(i1) + n.getZ(i2)) / 3;
    const st = pick(cx, cy, cz, nx, ny, nz, t);
    if (!st) continue;
    let bucket = buckets.get(st);
    if (!bucket) {
      bucket = { pos: [], norm: [] };
      buckets.set(st, bucket);
    }
    for (const vi of [i0, i1, i2]) {
      bucket.pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
      bucket.norm.push(n.getX(vi), n.getY(vi), n.getZ(vi));
    }
  }
  for (const [st, { pos, norm }] of buckets) {
    const sub = new BufferGeometry();
    sub.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    sub.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
    k.add(st, sub);
  }
}

/** Lofts a closed multi-station shell into `k`, with optional per-triangle style callback and cabin cutout. */
export function loftSkin(k: GeometryBuilder, style: SkinStyle, s: Skin, gone?: Parameters<typeof cut>[1], capCols = 6) {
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
    const { pts } = skinSection(s, z);
    return [
      ...pts,
      ...pts
        .slice(0, -1)
        .toReversed()
        .map(([x, y]): [number, number] => [-x, y]),
    ].map(([x, y]): V3 => [x, y, z]);
  };
  grid(stations.map(ring));
  const cap = (z: number, face: number) => {
    const ts = Array.from({ length: capCols }, (_, i) => -1 + (2 * i) / (capCols - 1));
    grid(skinSection(s, z).pts.map(([x, y]) => ts.map((t): V3 => [-t * face * x, y, z])));
  };
  cap(stations[0], 1);
  cap(stations[stations.length - 1], -1);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  const smooth = toCreasedNormals(g, s.crease ?? 0.88);
  const finalGeo = gone ? cut(smooth, gone) : smooth;
  if (typeof style === 'function') emitByStyle(k, finalGeo, style);
  else k.add(style, finalGeo);
}

const inSpan = (z: number, [a, b]: Span) => z < a && z > b;

/**
 * Builds one welded, smoothly shaded saloon greenhouse shell where A/B/C pillars, roof cantrails,
 * crown, and windscreens/side glass all share exact vertex positions and smooth creased normals.
 */
export function loftGreenhouse(k: GeometryBuilder, glass: GeometryBuilder | null, cfg: GreenhouseConfig) {
  const { skin, body, pillar, glass: shutGlass, pane, lining, frontScreen, rearScreen, sideWindows } = cfg;
  const open = glass !== null;
  const stations = sortStations(skin.stations);
  const sweep = skin.sweep ?? ((_x, z) => z);
  const position: number[] = [];
  const index: number[] = [];
  const triZone: SectionZone[] = [];
  const triZ: number[] = [];

  const firstSec = skinSection(skin, stations[0]);
  const fullZones: SectionZone[] = [...firstSec.zones, ...firstSec.zones.toReversed()];
  const across = firstSec.pts.length * 2 - 1;

  for (const z of stations) {
    const { pts } = skinSection(skin, z);
    const full = [
      ...pts,
      ...pts
        .slice(0, -1)
        .toReversed()
        .map(([x, y]): [number, number] => [-x, y]),
    ];
    for (const [x, y] of full) position.push(x, y, sweep(x, z));
  }

  for (let i = 0; i + 1 < stations.length; i++) {
    const zMid = (stations[i] + stations[i + 1]) / 2;
    for (let j = 0; j + 1 < across; j++) {
      const a = i * across + j;
      index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
      triZone.push(fullZones[j], fullZones[j]);
      triZ.push(zMid, zMid);
    }
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  const smooth = toCreasedNormals(g, skin.crease ?? 0.92);
  const whole = smooth.index ? smooth.toNonIndexed() : smooth;
  const p = whole.getAttribute('position');
  const n = whole.getAttribute('normal');

  const opaqueBuckets = new Map<Style, { pos: number[]; norm: number[] }>();
  const glassBuckets = new Map<Style, { pos: number[]; norm: number[] }>();
  const liningPos: number[] = [];
  const liningNorm: number[] = [];

  const pushTri = (map: Map<Style, { pos: number[]; norm: number[] }>, st: Style, t: number) => {
    let bucket = map.get(st);
    if (!bucket) {
      bucket = { pos: [], norm: [] };
      map.set(st, bucket);
    }
    const base = t * 3;
    for (let c = 0; c < 3; c++) {
      const vi = base + c;
      bucket.pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
      bucket.norm.push(n.getX(vi), n.getY(vi), n.getZ(vi));
    }
  };

  const sillY = skin.sill ?? 0;
  const triCount = p.count / 3;
  for (let t = 0; t < triCount; t++) {
    const zone = triZone[t];
    const zMid = triZ[t];
    const wallTop = skin.top(zMid) - skin.round;
    const isEndScreen = zone === 'roof' && (inSpan(zMid, frontScreen) || inSpan(zMid, rearScreen));
    const isSideGlass = zone === 'sideWin' && wallTop > sillY + 0.035 && sideWindows.some((span) => inSpan(zMid, span));

    if (isEndScreen || isSideGlass) {
      const tint =
        cfg.tintBand && zone === 'roof' && zMid < cfg.tintBand[0] && zMid > cfg.tintBand[1] ? cfg.tintBand[2] : null;
      if (open) {
        if (tint) {
          pushTri(glassBuckets, { ...tint, mat: 'glass', a: [0.72, 0, 0, 0] }, t);
        } else {
          pushTri(glassBuckets, pane, t);
        }
      } else {
        pushTri(opaqueBuckets, tint ?? shutGlass, t);
      }
      continue;
    }

    const isBlackPillar = zone === 'sideWin' && (cfg.blackPillars?.some((span) => inSpan(zMid, span)) ?? false);
    pushTri(opaqueBuckets, isBlackPillar ? pillar : body, t);

    if (open) {
      const base = t * 3;
      const order = [base, base + 2, base + 1];
      for (const vi of order) {
        const px = p.getX(vi);
        const py = p.getY(vi);
        const pz = p.getZ(vi);
        const floor = skin.bottom(pz);
        liningPos.push(px * 0.94, Math.max(floor, py - 0.022), pz);
        liningNorm.push(-n.getX(vi), -n.getY(vi), -n.getZ(vi));
      }
    }
  }

  for (const [st, { pos, norm }] of opaqueBuckets) {
    const sub = new BufferGeometry();
    sub.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    sub.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
    k.add(st, sub);
  }
  if (open && glass) {
    for (const [st, { pos, norm }] of glassBuckets) {
      const sub = new BufferGeometry();
      sub.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      sub.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
      glass.add(st, sub);
    }
    if (liningPos.length) {
      const innerGeo = new BufferGeometry();
      innerGeo.setAttribute('position', new BufferAttribute(new Float32Array(liningPos), 3));
      innerGeo.setAttribute('normal', new BufferAttribute(new Float32Array(liningNorm), 3));
      k.add(lining, innerGeo);
    }
  }
}

/**
 * Welds consecutive horizontal rings and an optional crowned +Y roof cap into one continuous
 * creased-normal geometry so coachwork eaves and roof transitions never show faceted ridges.
 */
export function loftRings(
  k: GeometryBuilder,
  bands: readonly RingBand[],
  cap?: { style: Style; ring: readonly V3[]; crownY?: number },
  crease = 0.88,
) {
  const pos: number[] = [];
  const idx: number[] = [];
  const triStyle: Style[] = [];

  for (const { style, low, high, skip } of bands) {
    const n = low.length;
    const skipSet = skip ? new Set(skip) : null;
    for (let i = 0; i < n; i++) {
      if (skipSet?.has(i)) continue;
      const j = (i + 1) % n;
      const base = pos.length / 3;
      pos.push(...low[i], ...low[j], ...high[j], ...high[i]);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      triStyle.push(style, style);
    }
  }

  if (cap) {
    const { style, ring, crownY } = cap;
    const n = ring.length;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const [x, y, z] of ring) {
      cx += x;
      cy += y;
      cz += z;
    }
    const base = pos.length / 3;
    pos.push(cx / n, crownY ?? cy / n, cz / n);
    for (const p of ring) pos.push(p[0], p[1], p[2]);
    for (let i = 0; i < n; i++) {
      const a = base + 1 + i;
      const b = base + 1 + ((i + 1) % n);
      idx.push(base, a, b);
      triStyle.push(style);
    }
  }

  if (!idx.length) return;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const smooth = toCreasedNormals(g, crease);
  emitByStyle(k, smooth, (_x, _y, _z, _nx, _ny, _nz, t) => triStyle[t] ?? null);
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
  thick = 0.02,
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
