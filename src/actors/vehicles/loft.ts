/**
 * Shared smooth lofting and curved-panel helpers for procedural Hong Kong vehicles.
 * Keeps cross-sections rounded with crease-preserving normals and matched glazing seams.
 */
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { BoxGeometry, BufferAttribute, BufferGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { clamp, lerp } from '../../logic/math';
import type { cut } from './cabin';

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

export type SkinZone = 'side' | 'top' | 'front' | 'rear';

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
  /** Optional fixed world-Y horizontal grid lines clamped to `[low, topWall]` for straight colour bands. */
  yLevels?: readonly number[];
  /** Optional normalized horizontal split positions in `[-1, 1]` for front/rear end caps. */
  capXs?: readonly number[];
  /** Plan-view corner pullback mapping `(x, z) -> z`. */
  sweep?: (x: number, z: number) => number;
  /** Crease threshold in radians for smooth vs sharp shading. */
  crease?: number;
  /** Lower flank vertical subdivision steps (default 5 rungs). */
  rungs?: readonly number[];
  /** Number of rounded corner samples along the shoulder fillet (default 5). */
  cornerSteps?: number;
}

export type SkinStyle =
  | Style
  | ((x: number, y: number, z: number, nx: number, ny: number, nz: number, zone: SkinZone) => Style);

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
  } else if (s.yLevels !== undefined) {
    const ys = [low, ...s.yLevels.map((yl) => clamp(yl, low, topWall)), topWall];
    for (const [i, y] of ys.entries()) {
      pts.push([s.side(y, z), y]);
      if (i + 1 < ys.length) zones.push('belt');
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

type Vec3Attr = { getX(i: number): number; getY(i: number): number; getZ(i: number): number };

/** Returns true when triangle `(i0, i1, i2)` in position attribute `p` has non-zero area. */
function isValidTri(p: Vec3Attr, i0: number, i1: number, i2: number): boolean {
  const ax = p.getX(i1) - p.getX(i0);
  const ay = p.getY(i1) - p.getY(i0);
  const az = p.getZ(i1) - p.getZ(i0);
  const bx = p.getX(i2) - p.getX(i0);
  const by = p.getY(i2) - p.getY(i0);
  const bz = p.getZ(i2) - p.getZ(i0);
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  return cx * cx + cy * cy + cz * cz > 1e-18;
}

/** Lofts a closed multi-station shell into `k`, with quad-aligned per-zone styling and cabin cutout. */
export function loftSkin(k: GeometryBuilder, style: SkinStyle, s: Skin, gone?: Parameters<typeof cut>[1], capCols = 6) {
  const stations = sortStations(s.stations);
  const sweep = s.sweep ?? ((_x, z) => z);
  const position: number[] = [];
  const index: number[] = [];
  const triQuad: number[] = [];
  const quadZone: SkinZone[] = [];
  let nextQuad = 0;

  const grid = (rows: V3[][], zoneForCol: (col: number) => SkinZone) => {
    const from = position.length / 3;
    const across = rows[0].length;
    for (const [x, y, z] of rows.flat()) position.push(x, y, sweep(x, z));
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j + 1 < across; j++) {
        const a = from + i * across + j;
        const q = nextQuad++;
        quadZone.push(zoneForCol(j));
        index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
        triQuad.push(q, q);
      }
  };

  const firstSec = skinSection(s, stations[0]);
  const fullZones: SkinZone[] = [
    ...firstSec.zones.map((z): SkinZone => (z === 'belt' || z === 'sideWin' ? 'side' : 'top')),
    ...firstSec.zones.toReversed().map((z): SkinZone => (z === 'belt' || z === 'sideWin' ? 'side' : 'top')),
  ];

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
  grid(stations.map(ring), (col) => fullZones[col] ?? 'side');

  const cap = (z: number, face: 1 | -1) => {
    const ts = s.capXs ?? Array.from({ length: capCols }, (_, i) => -1 + (2 * i) / (capCols - 1));
    const zone: SkinZone = face > 0 ? 'front' : 'rear';
    grid(
      skinSection(s, z).pts.map(([x, y]) => ts.map((t): V3 => [-t * face * x, y, z])),
      () => zone,
    );
  };
  cap(stations[0], 1);
  cap(stations[stations.length - 1], -1);

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  const smooth = toCreasedNormals(g, s.crease ?? 0.88);
  const whole = smooth.index ? smooth.toNonIndexed() : smooth;
  const p = whole.getAttribute('position');
  const n = whole.getAttribute('normal');
  const triCount = p.count / 3;

  if (typeof style !== 'function') {
    const kept: number[] = [];
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      if (!isValidTri(p, i0, i1, i2)) continue;
      if (gone) {
        const cx = (p.getX(i0) + p.getX(i1) + p.getX(i2)) / 3;
        const cy = (p.getY(i0) + p.getY(i1) + p.getY(i2)) / 3;
        const cz = (p.getZ(i0) + p.getZ(i1) + p.getZ(i2)) / 3;
        if (gone(cx, cy, cz)) continue;
      }
      kept.push(i0, i1, i2);
    }
    whole.setIndex(kept);
    k.add(style, whole);
    return;
  }

  // Group valid triangles by quad so both triangles of a quad always receive one unified Style.
  const quadTris = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    if (!isValidTri(p, i0, i1, i2)) continue;
    if (gone) {
      const cx = (p.getX(i0) + p.getX(i1) + p.getX(i2)) / 3;
      const cy = (p.getY(i0) + p.getY(i1) + p.getY(i2)) / 3;
      const cz = (p.getZ(i0) + p.getZ(i1) + p.getZ(i2)) / 3;
      if (gone(cx, cy, cz)) continue;
    }
    const q = triQuad[t];
    let list = quadTris.get(q);
    if (!list) {
      list = [];
      quadTris.set(q, list);
    }
    list.push(t);
  }

  const buckets = new Map<Style, { pos: number[]; norm: number[] }>();
  for (const [q, tris] of quadTris) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    const count = tris.length * 3;
    for (const t of tris) {
      for (let c = 0; c < 3; c++) {
        const vi = t * 3 + c;
        cx += p.getX(vi);
        cy += p.getY(vi);
        cz += p.getZ(vi);
        nx += n.getX(vi);
        ny += n.getY(vi);
        nz += n.getZ(vi);
      }
    }
    const st = style(cx / count, cy / count, cz / count, nx / count, ny / count, nz / count, quadZone[q]);
    let bucket = buckets.get(st);
    if (!bucket) {
      bucket = { pos: [], norm: [] };
      buckets.set(st, bucket);
    }
    for (const t of tris) {
      for (let c = 0; c < 3; c++) {
        const vi = t * 3 + c;
        bucket.pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
        bucket.norm.push(n.getX(vi), n.getY(vi), n.getZ(vi));
      }
    }
  }

  for (const [st, { pos, norm }] of buckets) {
    const sub = new BufferGeometry();
    sub.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    sub.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
    k.add(st, sub);
  }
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
    const isSideGlass = zone === 'sideWin' && wallTop > sillY + 0.015 && sideWindows.some((span) => inSpan(zMid, span));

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

type P2 = readonly [u: number, v: number];

/** Builds a CCW rounded-rectangle loop in `(u, v)`. */
function roundedLoop([u0, u1]: Span, [v0, v1]: Span, radius: number, cornerSteps: number): P2[] {
  const r = clamp(radius, 0.002, Math.min((u1 - u0) / 2 - 0.002, (v1 - v0) / 2 - 0.002));
  const corners: readonly [cu: number, cv: number, a0: number, a1: number][] = [
    [u1 - r, v0 + r, -Math.PI / 2, 0],
    [u1 - r, v1 - r, 0, Math.PI / 2],
    [u0 + r, v1 - r, Math.PI / 2, Math.PI],
    [u0 + r, v0 + r, Math.PI, Math.PI * 1.5],
  ];
  const pts: P2[] = [];
  for (const [cu, cv, a0, a1] of corners)
    for (let i = 0; i <= cornerSteps; i++) {
      const a = lerp(a0, a1, i / cornerSteps);
      pts.push([cu + r * Math.cos(a), cv + r * Math.sin(a)]);
    }
  return pts;
}

/** Appends triangles to `pos`/`norm`, orienting each triangle outward along `outN`. */
function pushOrientedTri(pos: number[], norm: number[], a: V3, b: V3, c: V3, outN: V3) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const lenSq = nx * nx + ny * ny + nz * nz;
  if (lenSq < 1e-18) return;
  const flip = nx * outN[0] + ny * outN[1] + nz * outN[2] < 0;
  const p1 = flip ? c : b;
  const p2 = flip ? b : c;
  pos.push(...a, ...p1, ...p2);
  norm.push(...outN, ...outN, ...outN);
}

/**
 * Flush rounded-corner privacy window with smooth rubber gasket frame and optional sliding-pane mullion.
 * Works on flat coach flanks (`axis = 'x'`, `u = z, v = y`) and rear doors (`axis = 'z'`, `u = x, v = y`).
 */
export function roundedWindow(
  k: GeometryBuilder,
  glassStyle: Style,
  frameStyle: Style,
  axis: 'x' | 'z',
  coord: number,
  sign: 1 | -1,
  [u0, u1]: Span,
  [v0, v1]: Span,
  radius: number,
  border = 0.024,
  cornerSteps = 4,
  mullionU?: number,
) {
  const outN: V3 = axis === 'x' ? [sign, 0, 0] : [0, 0, sign];
  const toV3 = ([u, v]: P2, offset: number): V3 =>
    axis === 'x' ? [coord + sign * offset, v, u] : [u, v, coord + sign * offset];

  const outer = roundedLoop([u0, u1], [v0, v1], radius, cornerSteps);
  const inner = roundedLoop(
    [u0 + border, u1 - border],
    [v0 + border, v1 - border],
    Math.max(0.008, radius - border),
    cornerSteps,
  );
  const n = outer.length;

  // Rubber gasket ring sitting cleanly proud of the body panel.
  const fPos: number[] = [];
  const fNorm: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const o0 = toV3(outer[i], 0.003);
    const o1 = toV3(outer[j], 0.003);
    const i0 = toV3(inner[i], 0.003);
    const i1 = toV3(inner[j], 0.003);
    pushOrientedTri(fPos, fNorm, o0, o1, i1, outN);
    pushOrientedTri(fPos, fNorm, o0, i1, i0, outN);
  }

  // Optional vertical sliding-window mullion sitting slightly proud of the glass.
  if (mullionU !== undefined) {
    const mw = border * 0.65;
    const m0 = toV3([mullionU - mw, v0 + border * 0.5], 0.007);
    const m1 = toV3([mullionU + mw, v0 + border * 0.5], 0.007);
    const m2 = toV3([mullionU + mw, v1 - border * 0.5], 0.007);
    const m3 = toV3([mullionU - mw, v1 - border * 0.5], 0.007);
    pushOrientedTri(fPos, fNorm, m0, m1, m2, outN);
    pushOrientedTri(fPos, fNorm, m0, m2, m3, outN);
  }

  const fg = new BufferGeometry();
  fg.setAttribute('position', new BufferAttribute(new Float32Array(fPos), 3));
  fg.setAttribute('normal', new BufferAttribute(new Float32Array(fNorm), 3));
  k.add(frameStyle, fg);

  // Dark rounded glass pane subdivided as a fan around centre so far-LOD simplification preserves glazing.
  const gPos: number[] = [];
  const gNorm: number[] = [];
  const mid = toV3([(u0 + u1) / 2, (v0 + v1) / 2], 0.005);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pushOrientedTri(gPos, gNorm, mid, toV3(inner[i], 0.005), toV3(inner[j], 0.005), outN);
  }
  const gg = new BufferGeometry();
  gg.setAttribute('position', new BufferAttribute(new Float32Array(gPos), 3));
  gg.setAttribute('normal', new BufferAttribute(new Float32Array(gNorm), 3));
  k.add(glassStyle, gg);
}

/** Clips a 2D convex polygon against half-plane `a*x + b*y + c >= 0`. */
function clipHalfPlane(poly: readonly P2[], a: number, b: number, c: number): P2[] {
  const out: P2[] = [];
  const len = poly.length;
  for (let i = 0; i < len; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % len];
    const d1 = a * p1[0] + b * p1[1] + c;
    const d2 = a * p2[0] + b * p2[1] + c;
    if (d1 >= 0) out.push(p1);
    if ((d1 >= 0 && d2 < 0) || (d1 < 0 && d2 >= 0)) {
      const t = d1 / (d1 - d2);
      out.push([lerp(p1[0], p2[0], t), lerp(p1[1], p2[1], t)]);
    }
  }
  return out;
}

/**
 * Flush diagonal V-chevron safety stripe panel conforming tightly to curved or flat end fascias.
 * Clips each stripe exactly against `[x0, x1] × [y0, y1]` so diagonal edges are razor-smooth.
 */
export function chevronPanel(
  k: GeometryBuilder,
  styleA: Style,
  styleB: Style,
  face: 1 | -1,
  [x0, x1]: Span,
  [y0, y1]: Span,
  stripeW: number,
  slope: number,
  out: number,
  endFn: (x: number) => number,
) {
  const side = x0 + x1 >= 0 ? 1 : -1;
  const sVal = (x: number, y: number) => side * x + slope * y;
  const sVals = [sVal(x0, y0), sVal(x1, y0), sVal(x0, y1), sVal(x1, y1)];
  const bandMin = Math.floor(Math.min(...sVals) / stripeW);
  const bandMax = Math.floor(Math.max(...sVals) / stripeW);
  const strips = Math.max(1, Math.ceil((x1 - x0) / 0.14));
  const outN: V3 = [0, 0, face];

  const buckets = new Map<Style, { pos: number[]; norm: number[] }>([
    [styleA, { pos: [], norm: [] }],
    [styleB, { pos: [], norm: [] }],
  ]);

  for (let sIdx = 0; sIdx < strips; sIdx++) {
    const sx0 = lerp(x0, x1, sIdx / strips);
    const sx1 = lerp(x0, x1, (sIdx + 1) / strips);
    const baseRect: P2[] = [
      [sx0, y0],
      [sx1, y0],
      [sx1, y1],
      [sx0, y1],
    ];
    for (let band = bandMin; band <= bandMax; band++) {
      const lo = band * stripeW;
      const hi = (band + 1) * stripeW;
      let poly = clipHalfPlane(baseRect, side, slope, -lo);
      poly = clipHalfPlane(poly, -side, -slope, hi);
      if (poly.length < 3) continue;
      const st = ((band % 2) + 2) % 2 === 0 ? styleA : styleB;
      const bucket = buckets.get(st);
      if (!bucket) continue;
      const v0: V3 = [poly[0][0], poly[0][1], face * (endFn(poly[0][0]) + out)];
      for (let i = 1; i + 1 < poly.length; i++) {
        const v1: V3 = [poly[i][0], poly[i][1], face * (endFn(poly[i][0]) + out)];
        const v2: V3 = [poly[i + 1][0], poly[i + 1][1], face * (endFn(poly[i + 1][0]) + out)];
        pushOrientedTri(bucket.pos, bucket.norm, v0, v1, v2, outN);
      }
    }
  }

  for (const [st, { pos, norm }] of buckets) {
    if (!pos.length) continue;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
    k.add(st, g);
  }
}

/** Ultra-thin flush vertical door shut line conforming to a curved body flank. */
export function doorSeam(
  k: GeometryBuilder,
  style: Style,
  side: 1 | -1,
  z: number,
  [y0, y1]: Span,
  sideFn: (y: number, z: number) => number,
  sweepFn: (x: number, z: number) => number = (_x, zz) => zz,
  width = 0.008,
  out = 0.003,
  segs = 6,
) {
  const halfW = width / 2;
  const outN: V3 = [side, 0, 0];
  const pos: number[] = [];
  const norm: number[] = [];
  const pt = (yy: number, dz: number): V3 => {
    const x = side * (sideFn(yy, z + dz) + out);
    return [x, yy, sweepFn(x, z + dz)];
  };
  for (let i = 0; i < segs; i++) {
    const ya = lerp(y0, y1, i / segs);
    const yb = lerp(y0, y1, (i + 1) / segs);
    const a = pt(ya, -halfW);
    const b = pt(ya, halfW);
    const c = pt(yb, halfW);
    const d = pt(yb, -halfW);
    pushOrientedTri(pos, norm, a, b, c, outN);
    pushOrientedTri(pos, norm, a, c, d, outN);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
  k.add(style, g);
}
