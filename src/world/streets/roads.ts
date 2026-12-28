/** Carriageways, kerbs, retaining walls, the flyover, lamps, crossings — all swept from the survey. */
import { CylinderGeometry, Matrix4 } from 'three/webgpu';

import type { GeometryBuilder, Style, V3, V4 } from '../../core/geometry/geometry-builder';
import { hex } from '../../core/geometry/geometry-builder';
import { rng } from '../../core/rng';
import { type Bank, banks } from '../../logic/banks';
import { clearance } from '../../logic/footprint';
import { addLight } from '../atmosphere/lightmap';
import { FOOTPRINTS, type Footprint } from '../buildings/city';
import { signUV } from '../buildings/signs';
import { barrier, railing, roundPost, solid, triFan, triQuad } from '../colliders';
import type { Road } from '../layout';
import { CENTRE_MARKET } from '../layout';
import {
  EDGE,
  groundY,
  KERB,
  ROADS,
  STEP,
  naturalHeight,
  CLOSURES,
  outranks,
  road,
  roadsNear,
  terrainY,
  bankEdge,
  verge,
} from '../layout';
import { beside as at } from './beside';
import { buildFurniture, tactile } from './furniture';
import { CROSSINGS } from './junctions';
import { standLamp } from './lamps';
import { buildStations } from './stations';
import { escalators, routeFour, tramway } from './transit';

const other = (r: Road, x: number, z: number, pad: number, higherOnly = false, walks = false) =>
  roadsNear(x, z, 16).some(
    (n) =>
      n.road !== r &&
      n.past < 0.5 &&
      (!higherOnly || outranks(n.road, r)) &&
      n.d < n.road.hw + (walks ? n.road.walk : 0) + pad,
  );

/** Width of the strip between a pavement and the buildings, where there are none. */
const VERGE = 1.9;
const flat = (p: V3): [number, number] => [p[0], p[2]];
/** Something a surface gives way to: how far outside it a point is, and how high it lies there. */
interface Limit {
  of: object;
  gap: number;
  /** Null where the two need not meet at the same height. */
  y: number | null;
}
/** The height a road's surface really has at a point, given the height it was planned at. */
type Level = (n: Road, x: number, z: number, y: number) => number;
type Room = (r: Road, x: number, z: number, y: number) => Limit[];
const room =
  (margin: (n: Road, r: Road) => number, flyover = true, level: Level = (_n, _x, _z, y) => y): Room =>
  (r, x, z, y) => [
    // the flyover only gives way where it comes down to join a street
    ...roadsNear(x, z, 18)
      .filter((n) => n.road !== r && !(r.elevated && Math.abs(n.y - y) > 1))
      // a road stops square at its end, so the street it runs into carries on past it
      .map((n) => ({
        of: n.road,
        y: r.elevated ? null : level(n.road, x, z, n.y),
        gap: Math.max((n.past > 0 ? n.across : n.d) - margin(n.road, r), n.past),
      })),
    ...(r.elevated || !flyover ? [] : roadsNear(x, z, 12, true))
      .filter((n) => Math.abs(n.y - y) < 1)
      .map((n) => ({ of: n.road, y: null, gap: Math.max(n.d - n.road.hw + 0.15, n.past) })),
  ];
/** A carriageway gives way to busier carriageways. */
const street = room((n, r) => {
  if (!outranks(n, r)) return -9;
  // The tram bend at Western Street misses the cut edge by up to 65.1 mm between samples.
  if (n.id === 'DVR' && r.id === 'WES') return n.hw - 0.066;
  // On Water Street the carriageway also meets a bend. Lap the seam like the footway below.
  return n.id === 'PFL' && r.id === 'WAT' ? n.hw - 0.028 : n.hw;
}, false);
/** A pavement gives way to every carriageway and to the pavements of busier roads. */
// Carry the kerb and the adjoining paving 28 mm past the sampled edge.
// Tangents on a bend otherwise miss the chords of the through pavement.
const path = room((n, r) => (outranks(n, r) ? n.hw + n.walk : n.hw) - 0.028);
/**
 * The strip in front of buildings gives way to every road. Whatever it meets has been eased towards its own neighbours,
 * so it takes the height that is really there.
 */
function strip(r: Road, x: number, z: number, y: number): Limit[] {
  const wide = (n: Road) => outranks(n, r) && n.walk > 2.3;
  return room(
    (n) => n.hw + n.walk + (wide(n) ? VERGE : 0),
    true,
    (n, nx, nz, ny) => ease([nx, ny, nz], (wide(n) ? strip : path)(n, nx, nz, ny), 0)[1],
  )(r, x, z, y);
}
/** It also stops at the buildings. */
const verges =
  (houses: readonly Footprint[]): Room =>
  (r, x, z, y) => [...strip(r, x, z, y), ...houses.map((h) => ({ of: h, gap: clearance(h, x, z) + 0.1, y: null }))];

interface Corner {
  p: V3;
  off: number;
  along: number;
  clear: number;
  /** Whatever this corner was cut by. An edge between two corners cut by the same thing is a cut edge. */
  cuts: readonly object[];
  limits: readonly Limit[];
}
type Edge = (a: V3, b: V3, side: 'near' | 'far' | 'start' | 'end' | object) => void;
const EVEN = 1;
/** Eases a surface to the height of whatever it runs into over the last two metres, so no slit or crease is left. */
function ease(p: V3, limits: readonly Limit[], high: number) {
  for (const l of limits) {
    if (l.y === null || l.gap > 2 || Math.abs(l.y + high - p[1]) > EVEN) continue;
    p[1] += (l.y + high - p[1]) * (1 - Math.max(0, l.gap) / 2);
  }
  return p;
}
/**
 * Lays one two-metre length of a road, cut exactly along the edges of whatever it has to give way to. Returns the row of
 * corners at its far end, which the next length starts from.
 */
function surface(
  k: GeometryBuilder,
  r: Road,
  i: number,
  mat: 'road' | 'walk',
  from: number,
  to: number,
  high: number,
  allowed: Room,
  clear: readonly number[],
  edge?: Edge,
  before: readonly Corner[] = [],
): Corner[] {
  const strips = Math.ceil(to - from);
  function corner(ii: number, off: number): Corner {
    const p = at(r, ii, off, high);
    const limits = allowed(r, p[0], p[2], p[1] - high);
    return { p: ease(p, limits, high), off, along: r.s[ii], clear: clear[ii], cuts: [], limits };
  }
  // Adjacent strips share the same eased edge. Clipping creates new
  // corners, so both strips can use the original pair and its road queries.
  let start = before.at(0) ?? corner(i, from),
    end = corner(i + 1, from);
  const row = [end];
  for (let q = 0; q < strips; q++) {
    const off = from + ((to - from) * (q + 1)) / strips;
    const corners = [start, before.at(q + 1) ?? corner(i, off), corner(i + 1, off), end];
    start = corners[1];
    end = corners[2];
    row.push(end);
    // Sutherland and Hodgman's clip, one edge at a time, so that two edges meet in a true corner
    let kept = corners;
    for (const of of new Set(corners.flatMap((c) => c.limits.map((l) => l.of)))) {
      const gap = (c: Corner) => c.limits.find((l) => l.of === of)?.gap ?? 9;
      if (kept.every((c) => gap(c) > 0)) continue;
      kept = kept.flatMap((a, n) => {
        const b = kept[(n + 1) % kept.length];
        const [fa, fb] = [gap(a), gap(b)];
        const out: Corner[] = fa > 0 ? [a] : [];
        if (fa > 0 !== fb > 0) {
          const t = fa / (fa - fb);
          const mix = (u: number, v: number) => u + (v - u) * t;
          const p: V3 = [mix(a.p[0], b.p[0]), mix(a.p[1], b.p[1]), mix(a.p[2], b.p[2])];
          const limits = allowed(r, p[0], p[2], p[1] - high);
          // meet the other surface at its own height, so no slit opens between the two
          ease(
            p,
            limits.filter((l) => l.of === of),
            high,
          );
          out.push({
            p,
            off: mix(a.off, b.off),
            along: mix(a.along, b.along),
            clear: mix(a.clear, b.clear),
            cuts: [...a.cuts.filter((c) => b.cuts.includes(c)), of],
            limits,
          });
        }
        return out;
      });
    }
    if (kept.length < 3) continue;
    const g = k.geo(mat, corners[0].p[0], corners[0].p[2]);
    const o = g.count;
    for (const c of kept)
      g.vert(
        ...c.p,
        0,
        1,
        0,
        c.off,
        c.along,
        [1, 1, 1],
        mat === 'road' ? [r.hw, r.lanes, r.tram ? 1 : 0, c.clear] : [0, 0, 0, 0],
        [r.elevated ? 1 : 0, 0, 0, 0],
      );
    for (let n = 2; n < kept.length; n++) g.idx.push(o, o + n - 1, o + n);
    triFan(kept.map((c) => c.p));
    if (!edge) continue;
    for (const [n, a] of kept.entries()) {
      const b = kept[(n + 1) % kept.length];
      const both = (test: (c: Corner) => boolean) => test(a) && test(b);
      const shared = a.cuts.find((c) => b.cuts.includes(c));
      if (shared) edge(a.p, b.p, shared);
      else if (both((c) => Math.abs(Math.abs(c.off) - Math.min(Math.abs(from), Math.abs(to))) < 1e-4))
        edge(a.p, b.p, 'near');
      else if (both((c) => Math.abs(Math.abs(c.off) - Math.max(Math.abs(from), Math.abs(to))) < 1e-4))
        edge(a.p, b.p, 'far');
      else if (both((c) => c.along === r.s[i])) edge(a.p, b.p, 'start');
      else if (both((c) => c.along === r.s[i + 1])) edge(a.p, b.p, 'end');
    }
  }
  return row;
}

/** Paint on a road, bent over every change of slope. `z` runs along the road from sample `c`. */
function painter(k: GeometryBuilder, r: Road, c: number) {
  const height = (z: number) => {
    const q = Math.max(0, Math.min(r.n - 1.001, c + z / STEP));
    const i = Math.floor(q);
    return r.y[i] + (r.y[i + 1] - r.y[i]) * (q - i) - r.y[c];
  };
  const lay = (st: Style, x: readonly [number, number], z: readonly [number, number], up: number, uv?: V4) => {
    const way = Math.sign(z[1] - z[0]);
    const stops = [z[0]];
    for (let s = Math.ceil(Math.min(...z) / STEP) * STEP; s < Math.max(...z); s += STEP)
      if (s > Math.min(...z)) stops.push(s);
    stops.push(z[1]);
    stops.sort((a, b) => (a - b) * way);
    for (const [n, from] of stops.slice(0, -1).entries()) {
      const to = stops[n + 1];
      const v = (s: number) => (uv ? uv[1] + ((uv[3] - uv[1]) * (s - z[0])) / (z[1] - z[0]) : 0);
      const [low, high] = [height(from) + up, height(to) + up];
      k.quad(
        st,
        [x[0], low, from],
        [x[1], low, from],
        [x[1], high, to],
        [x[0], high, to],
        [uv?.[0] ?? 0, v(from), uv?.[2] ?? 1, v(to)],
      );
    }
  };
  return { height, lay };
}
const lift = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];

/** Whether a flyover touches down here, so nothing may be built across its mouth. */
const underFlyover = (p: V3) =>
  roadsNear(p[0], p[2], 12, true).some((n) => Math.abs(n.y - p[1]) < 4 && n.d < n.road.hw + 1.4);
const needsAccess = ([x, , z]: V3) =>
  (x > 124 && x < 130 && z > -140 && z < -134) || // Third Street shop threshold
  (x > -67 && x < -53 && z > -67 && z < -61) ||
  (x > -197 && x < -189 && z > -53 && z < -47) ||
  (x > 398 && x < 412 && z < -226 && z > -235) ||
  (x > -316 && x < -293 && z > -164 && z < -131) || // The Westwood
  (x > 358 && x < 384 && z > -62 && z < -53) || // shop entrances above Eastern Street
  (x > 325 && x < 343 && z > -81 && z < -69) ||
  (x > -62 && x < -48 && z > -144 && z < -133) || // shophouses below the Third Street bend
  (x > 235 && x < 249 && z > -181 && z < -177) || // B2 station lifts and steps on Second Street
  (x > 278 && x < 294 && z > -169 && z < -165) || // Sai Ying Pun Market frontage on Second Street
  (x > 233 && x < 244 && z > -136 && z < -132) || // path behind Third Street
  (x > -222 && x < -201 && z > -176 && z < -169) || // shops on Queen's Road West, by Whitty Street
  (x > -153 && x < -112 && z > -159 && z < -146) || // and by Hill Road
  (x > 128 && x < 168 && z > -62 && z < -49) || // King's College
  (x > 142 && x < 192 && z > -46 && z < -27); // Western Barracks and Chinese Rhenish Church
/** Retaining walls uphill and railings downhill, wherever the road is cut into the slope. */
export function roadsideBanks(r: Road, s: number) {
  const e = verge(r) + 0.3;
  const rise = Array.from({ length: r.n }, (_, i) => {
    const p = at(r, i, s * e);
    // on the inside of a tight bend this line would double back over the road itself
    const folded = r.x.some((x, q) => Math.abs(q - i) > 1 && Math.hypot(x - p[0], r.z[q] - p[2]) < e - 0.04);
    if (needsAccess(p)) return null;
    if (r.z[i] <= -186 || folded || other(r, p[0], p[2], 1.1, false, true) || underFlyover(p)) return null;
    const probe = (o: number) => {
      const q = at(r, i, s * o);
      return naturalHeight(q[0], q[2]) - r.y[i];
    };
    return Math.max(probe(e + 6), probe(e + 3));
  });
  const result = banks(rise);
  if (r.id === 'PFL' && s < 0) {
    // Keep the Tang Chi Ngong terrace wall full height up to Western Barracks' west cheek wall,
    // instead of tapering across the closed gate recess.
    for (let i = 0; i < result.length; i++) {
      const p = at(r, i, s * e);
      const cur = result[i];
      if (p[0] > 118 && p[0] <= 142 && cur?.kind === 'wall')
        result[i] = { kind: 'wall', height: Math.max(cur.height, 55.5 - r.y[i]) };
    }
  }
  return result;
}

// Tang Chi Ngong's gate at x132 lost its two flanking banyans in
// May 2018. Keep the gap clear and plant on the adjoining stonework.
export function bonhamFig(r: Road, i: number, wall: Bank) {
  if (r.id !== 'PFL' || (i - 40) % 11 !== 0 || wall?.kind !== 'wall' || wall.height < 4) return undefined;
  const edge = at(r, i, -verge(r) - 0.51, wall.height);
  return edge[0] > 98 && edge[0] < 201 && Math.abs(edge[0] - 132) > 10 ? edge : undefined;
}

// Tapered aerial roots follow the curved stone face. They end in its
// joints, within the thickness of the kerb and clear of the footway.
function wallRoots(k: GeometryBuilder, r: Road, i: number, h: number) {
  const bark: Style = { mat: 'prop', c: hex('#695341') };
  const shade: Style = { mat: 'prop', c: hex('#433328') };
  const local = rng(323 + i);
  const edge = verge(r) + 0.3;
  const point = (t: number, u: number, out: number, drop: number): V3 => {
    const f = u / STEP,
      j = i + Math.floor(f),
      mix = f - Math.floor(f);
    const a = at(r, j, -edge + out, h - t * drop);
    const b = at(r, j + 1, -edge + out, h - t * drop);
    return [a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix, a[2] + (b[2] - a[2]) * mix];
  };
  for (let n = -3; n <= 3; n++) {
    const drop = Math.min(h - 0.6, local.range(4.1, 10.2)),
      spread = n * local.range(0.6, 1.18);
    const stem = local.range(0.1, 0.22);
    let last: V3[] = [];
    for (let step = 0; step <= 8; step++) {
      const t = step / 8,
        off = spread * Math.sqrt(t) + (step === 0 ? 0 : local.range(-0.28, 0.28));
      const w = stem * (1 - 0.92 * t),
        depth = step === 0 ? -0.08 : 0.038;
      const q = [point(t, off - w, depth, drop), point(t, off, depth + w, drop), point(t, off + w, depth, drop)];
      if (step > 0) {
        k.sheet(bark, last[0], q[0], q[1], last[1]);
        k.sheet(shade, last[1], q[1], q[2], last[2]);
      }
      last = q;
    }
  }
}

export function hillside(k: GeometryBuilder, r: Road, s: number) {
  const list = roadsideBanks(r, s);
  const rubble: Style = { mat: 'rubble' };
  const coping: Style = { mat: 'concrete' };
  const kerb: Style = { mat: 'concrete', c: [0.9, 0.88, 0.84] };
  const steel: Style = { mat: 'prop', c: hex('#8f9a94'), a: [0.4, 0.8, 0, 0] };
  const both = (st: Style, a: V3, b: V3, c: V3, d: V3, uv: V4 = [0, 0, 1, 1]) => {
    k.quad(st, a, b, c, d, uv);
    k.quad(st, b, a, d, c, uv);
  };
  for (const [i, here] of list.entries()) {
    if (!here) continue;
    const next = list.at(i + 1);
    const e = bankEdge(r, i, s);
    const w0 = at(r, i, s * e);
    if (here.kind === 'rail' && i % 2 === 0) {
      const turn = Math.atan2(r.tx[i], r.tz[i]);
      k.at(w0[0], w0[1], w0[2], turn, () => k.box(steel, 0, 0.4, 0, 0.07, 0.72, 0.07));
    }
    const q0 = at(r, i, s * (e + 0.5));
    const A = here.height;
    if (s < 0 && bonhamFig(r, i, here)) wallRoots(k, r, i, A);
    // close the end of the wall, so nobody sees that it is hollow
    if (here.kind === 'wall' && (list[i - 1]?.kind !== 'wall' || next?.kind !== 'wall')) {
      both(rubble, lift(w0, -0.6), lift(q0, -0.6), lift(q0, A), lift(w0, A), [0, 0, 0.5, A]);
      triQuad(lift(w0, -0.6), lift(q0, -0.6), lift(q0, A), lift(w0, A));
    }
    if (here.kind === 'rail' && (list[i - 1]?.kind !== 'rail' || next?.kind !== 'rail')) {
      both(kerb, lift(w0, -1.2), lift(q0, -4), lift(q0, 0.42), lift(w0, 0.42));
      triQuad(lift(w0, -1.2), lift(q0, -4), lift(q0, 0.42), lift(w0, 0.42));
    }
    if (!next || next.kind !== here.kind) continue;
    const nextEdge = bankEdge(r, i + 1, s);
    const [w1, q1, B] = [at(r, i + 1, s * nextEdge), at(r, i + 1, s * (nextEdge + 0.5)), next.height];
    if (here.kind === 'wall') {
      both(rubble, lift(w1, -0.6), lift(w0, -0.6), lift(w0, A), lift(w1, B), [
        r.s[i + 1],
        0,
        r.s[i],
        (A + B) / 2 + 0.6,
      ]);
      // Match the two diagonals of a twisted cap on a sloping bend.
      k.sheet(coping, lift(w1, B), lift(w0, A), lift(q0, A), lift(q1, B));
      if (s < 0 && r.id === 'PFL' && w0[0] > 102 && w0[0] < 197 && A > 5 && B > 5) {
        // Carry the Bonham footway across the recess to the closed gate.
        if (Math.max(e, nextEdge) > verge(r) + 0.31) {
          const edge = -verge(r);
          const sill: [V3, V3, V3, V3] = [
            at(r, i, edge, KERB),
            at(r, i + 1, edge, KERB),
            lift(w1, KERB),
            lift(w0, KERB),
          ];
          k.quad({ mat: 'walk' }, ...sill, [r.s[i], 0, r.s[i + 1], 1.42]);
          triQuad(...sill);
        }
        // Where the Tang Chi Ngong terrace reaches the road, fill the
        // hollow between the crest and the carved terrain. The gate is
        // closed at street level. Upper approaches stay behind the rail.
        if (w0[0] > 112 && w0[0] < 146) {
          const behind = (j: number): V3 => {
            const [x, , z] = at(r, j, -verge(r) - 10.6);
            return [x, terrainY(x, z) - 0.06, z];
          };
          const a = lift(q0, A),
            b = lift(q1, B),
            c = behind(i + 1),
            d = behind(i);
          // Face the terrace with the same concrete as the coping.
          k.quad(coping, a, b, c, d, [r.s[i], 0, r.s[i + 1], 9.8]);
          triQuad(a, b, c, d);
          const end = (p: V3, t: V3) => {
            both(rubble, p, t, lift(t, -15), lift(p, -15), [0, 0, 9.8, 15]);
            triQuad(p, t, lift(t, -15), lift(p, -15));
            railing(p, t);
            for (const dy of [0.35, 0.99])
              both(steel, lift(p, dy), lift(t, dy), lift(t, dy + 0.06), lift(p, dy + 0.06));
          };
          if (at(r, i - 1, -e)[0] >= 146) end(a, d);
          if (w1[0] <= 112) end(b, c);
        }
        railing(lift(w0, A), lift(w1, B));
        // Coping and the thin green rail at the terrace edge.
        const green: Style = { mat: 'prop', c: hex('#354b3b') };
        both(coping, lift(w0, A), lift(w1, B), lift(w1, B + 0.15), lift(w0, A + 0.15), [0, 0, STEP, 0.15]);
        for (const dh of [0.36, 1])
          both(green, lift(w0, A + dh), lift(w1, B + dh), lift(w1, B + dh + 0.06), lift(w0, A + dh + 0.06));
        for (const u of [0, 0.25, 0.5, 0.75]) {
          const x = w0[0] + (w1[0] - w0[0]) * u,
            z = w0[2] + (w1[2] - w0[2]) * u;
          k.box(green, x, w0[1] + A + u * (w1[1] + B - w0[1] - A), z, 0.044, 1.04, 0.044, 'tb');
        }
      }
      // a low wall can be stepped onto
      triQuad(lift(w1, B), lift(w0, A), lift(q0, A), lift(q1, B));
      both(rubble, lift(q1, B), lift(q0, A), lift(q0, A - 2.4), lift(q1, B - 2.4), [r.s[i + 1], 2.4, r.s[i], 0]);
      triQuad(lift(w0, -0.6), lift(w1, -0.6), lift(w1, B), lift(w0, A));
      triQuad(lift(q0, A - 2.4), lift(q1, B - 2.4), lift(q1, B), lift(q0, A));
      continue;
    }
    both(kerb, lift(w1, -1.2), lift(w0, -1.2), lift(w0, 0.42), lift(w1, 0.42));
    both(kerb, lift(q1, -4), lift(q0, -4), lift(q0, 0.42), lift(q1, 0.42));
    // The concrete back extends below the upright barrier on a steep bank.
    triQuad(lift(q1, -4), lift(q0, -4), lift(q0, 0.42), lift(q1, 0.42));
    // twisted on a slope, so both faces must fold along the same diagonal
    k.sheet(kerb, lift(w1, 0.42), lift(w0, 0.42), lift(q0, 0.42), lift(q1, 0.42));
    for (const y of [0.74, 1.05]) k.sheet(steel, lift(w0, y), lift(w1, y), lift(w1, y + 0.06), lift(w0, y + 0.06));
    const [p0, p1] = [at(r, i, s * (e + 0.25)), at(r, i + 1, s * (e + 0.25))];
    barrier(p0, p1, -1.2, 0.42, 0.5);
    railing(p0, p1, 0.7);
  }
}

/** The higher of a kerb and the carriageway it belongs to. */
function carriageway(r: Road, [x, y, z]: V3): V3 {
  const own = roadsNear(x, z, 16).find((n) => n.road === r)?.y ?? y;
  return [x, Math.max(y, ease([x, own, z], street(r, x, z, own), 0)[1]), z];
}

/** Closes the side of a raised surface, seen from either direction. */
function skirt(k: GeometryBuilder, a: V3, b: V3, deep: number, kerb: boolean) {
  const st: Style = kerb ? { mat: 'concrete', c: [0.82, 0.8, 0.77] } : { mat: 'concrete' };
  const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (long < 0.01) return;
  // building sites are dug out next to some streets, so reach down to whatever is there now
  const low = [a, b].map((p) => p[1] - terrainY(p[0], p[2]) + 0.4);
  deep = Math.max(deep, ...low);
  k.quad(st, a, b, lift(b, -deep), lift(a, -deep), [0, deep, long, 0]);
  k.quad(st, b, a, lift(a, -deep), lift(b, -deep), [0, deep, long, 0]);
  triQuad(a, b, lift(b, -deep), lift(a, -deep));
}

/** Paves what is left between a street and its buildings. Runs after the city, so it can stop at their walls. */
export function buildVerges(k: GeometryBuilder) {
  buildFurniture(k);
  // The closed end of Third Street sits a storey below the back of the
  // Bonham pavement. Return the retaining wall behind the last house.
  k.at(-34.6, 34.48, -97.1, 0, () => {
    k.box({ mat: 'rubble' }, 0, 0, 0, 6.7, 10.86, 5.2, 'tb');
    k.box({ mat: 'concrete' }, 0, 10.86, 0, 6.7, 0.24, 5.2, 'b');
    solid(k, 0, 0, 0, 6.7, 11.1, 5.2);
    // A masonry parapet protects both exposed edges.
    for (const [x, z, w, d] of [
      [0, -2.43, 6.7, 0.34],
      [3.18, 0, 0.34, 5.2],
    ]) {
      k.box({ mat: 'concrete' }, x, 11.1, z, w, 1.06, d, 'b');
      solid(k, x, 11.1, z, w, 1.06, d);
    }
  });
  const radii = FOOTPRINTS.map((h) => Math.hypot(h.w, h.d) / 2 + 5);
  for (const r of ROADS.filter((q) => q.walk > 2.3))
    for (const s of [-1, 1]) {
      const [a, b] = [s * verge(r), s * (verge(r) + VERGE)];
      // steeper ground than this gets a wall or a railing instead
      const level = Array.from(
        { length: r.n - 1 },
        (_, i) => Math.abs(naturalHeight(...flat(at(r, i, b))) - r.y[i]) < 1.7,
      );
      for (const [i, open] of level.entries()) {
        if (!open) continue;
        const mid = at(r, i, b);
        const houses = FOOTPRINTS.filter(
          (h, j) => Math.abs(h.x - mid[0]) < radii[j] && Math.hypot(h.x - mid[0], h.z - mid[2]) < radii[j],
        );
        const allowed = verges(houses);
        surface(k, r, i, 'walk', Math.min(a, b), Math.max(a, b), KERB - 0.045, allowed, [], (p, q, side) => {
          const goesOn = (side === 'start' && level[i - 1]) || (side === 'end' && level[i + 1]);
          if (side === 'near' || (goesOn && !other(r, p[0], p[2], 3, false, true))) return;
          skirt(k, p, q, 2, false);
        });
      }
    }
}

// Street-name blades on the pavement above the tram crossing. Match the
// dark metal rail and double-sided plate beside Yip Cheong Building.
function streetBlade(k: GeometryBuilder, r: Road, plate: number) {
  const zebra = CROSSINGS.find((c) => c.road === r && c.dir === 1);
  if (!zebra) return;
  const steel: Style = { mat: 'prop', c: hex('#546560'), a: [0.5, 0.66, 0, 0] };
  const foot = (i: number) => at(r, i, r.hw + 0.35, KERB);
  const first = zebra.c + 2;
  for (let i = first; i <= first + 3; i++) {
    const p = foot(i);
    const high = i === first + 1 ? 2.42 : 1.05;
    k.box(steel, p[0], p[1] - 0.05, p[2], 0.075, high + 0.05, 0.075);
    if (i === first + 1) {
      k.at(...p, Math.atan2(-r.tz[i], r.tx[i]), () => {
        roundPost(k, 0, 0, 0, 0.06, high);
        k.box(steel, 0, 2.38, 0, 2.32, 0.6, 0.07, 'ns');
        for (const s of [-1, 1])
          k.quad(
            { mat: 'sign' },
            [-s * 1.15, 2.39, s * 0.036],
            [s * 1.15, 2.39, s * 0.036],
            [s * 1.15, 2.97, s * 0.036],
            [-s * 1.15, 2.97, s * 0.036],
            signUV('p', plate),
          );
      });
    }
    if (i === first + 3) break;
    const q = foot(i + 1);
    railing(p, q);
    for (const y of [0.19, 1]) k.sheet(steel, lift(p, y), lift(q, y), lift(q, y + 0.05), lift(p, y + 0.05));
    for (let j = 1; j < 7; j++) {
      const v = (axis: number) => p[axis] + ((q[axis] - p[axis]) * j) / 7;
      k.box(steel, v(0), v(1) + 0.23, v(2), 0.025, 0.78, 0.025, 'tb');
    }
  }
}

export function buildRoads(k: GeometryBuilder) {
  buildStations(k);
  addLight(-60, -26, 11, '#d8fff0', 0.9);
  addLight(-60, -64, 11, '#d8fff0', 0.9);
  addLight(405, -230, 11, '#d8fff0', 0.9);
  addLight(12, -325, 11, '#d8fff0', 0.9);
  escalators(k);
  routeFour(k);
  tramway(k);
  streetBlade(k, road('HIL'), 4);
  streetBlade(k, road('WHI'), 12);
  const r0 = rng(42),
    post: Style = { mat: 'prop', c: hex('#5d6a66'), a: [0.55, 0.6, 0, 0] };
  for (const r of ROADS) {
    const hw = r.hw,
      W = hw + r.walk;
    const clear = Array.from({ length: r.n }, (_, i) => {
      if (r.hill || r.lanes === 1) return 0; // No centre line on Hatton Road or one-way access lanes.
      if (r.id === 'CEN' && r.z[i] > CENTRE_MARKET) return 0;
      let c = 1;
      if (!r.elevated)
        for (const n of roadsNear(r.x[i], r.z[i], 18))
          if (n.road !== r) c = Math.min(c, Math.max(0, Math.min(1, (n.d - n.road.hw - 3.4) / 0.6)));
      return c;
    });
    let middle: Corner[] | undefined;
    const paths = new Map<number, Corner[]>();
    for (let i = 0; i < r.n - 1; i++) {
      const j = i + 1;
      middle = surface(k, r, i, 'road', -hw, hw, 0, street, clear, undefined, middle);
      for (const s of [-1, 1]) {
        const quad = (st: Style, a: V3, b: V3, c: V3, d: V3, uv?: V4) =>
          s > 0 ? k.quad(st, a, b, c, d, uv) : k.quad(st, d, c, b, a, uv ? [uv[0], uv[3], uv[2], uv[1]] : undefined);
        /** Drawn on both faces, for sheets whose open ends can be seen from behind at a crossing. */
        const both = (st: Style, a: V3, b: V3, c: V3, d: V3, uv?: V4) => {
          quad(st, a, b, c, d, uv);
          quad(st, b, a, d, c, uv);
        };
        if (r.elevated) {
          // parapet + soffit
          const inP = [at(r, i, s * hw), at(r, j, s * hw), at(r, j, s * hw, 1), at(r, i, s * hw, 1)],
            o = s * (hw + 0.35);
          if (
            roadsNear(at(r, i, o)[0], at(r, i, o)[2], 12).some(
              (n) => Math.abs(n.y - r.y[i]) < 2.4 && n.d < n.road.hw + 1,
            )
          ) {
            skirt(k, inP[0], inP[1], 1.3, false);
            continue;
          }
          const c: Style = { mat: 'concrete' };
          both(c, inP[1], inP[0], inP[3], inP[2], [0, 0, STEP, 1]);
          quad(c, at(r, i, s * hw, 1), at(r, i, o, 1), at(r, j, o, 1), at(r, j, s * hw, 1), [0, 0, 0.35, STEP]);
          both(c, at(r, i, o, -1.3), at(r, j, o, -1.3), at(r, j, o, 1), at(r, i, o, 1), [r.s[i], 0, r.s[j], 2.3]);
          if (s > 0)
            k.quad(
              c,
              at(r, j, -hw - 0.35, -1.3),
              at(r, j, hw + 0.35, -1.3),
              at(r, i, hw + 0.35, -1.3),
              at(r, i, -hw - 0.35, -1.3),
              [0, r.s[j], 9, r.s[i]],
            );
          const [p0, p1] = [at(r, i, s * (hw + 0.175)), at(r, j, s * (hw + 0.175))];
          barrier(p0, p1, -1.3, 1.2, 0.35);
          railing(p0, p1, 0.55);
          continue;
        }
        if (!r.walk) {
          both(
            { mat: 'concrete' },
            at(r, j, s * hw),
            at(r, i, s * hw),
            at(r, i, s * hw, -1.6),
            at(r, j, s * hw, -1.6),
            [r.s[j], 1.6, r.s[i], 0],
          );
          triQuad(at(r, j, s * hw), at(r, i, s * hw), at(r, i, s * hw, -1.6), at(r, j, s * hw, -1.6));
        }
        if (r.walk) {
          const row = surface(
            k,
            r,
            i,
            'walk',
            Math.min(hw * s, W * s),
            Math.max(hw * s, W * s),
            KERB,
            path,
            clear,
            (a, b, side) => {
              // the next length carries on from here, unless a junction has cut it away
              const continues = (side === 'start' && i > 0) || (side === 'end' && j < r.n - 1);
              if (continues && !other(r, a[0], a[2], 3, false, true)) return;
              const kerb = side === 'near' || ROADS.some((n) => n === side && !outranks(n, r));
              // easing can leave a pavement lower than its own carriageway, whose edge then needs closing
              const [c, d] = side === 'near' ? [carriageway(r, a), carriageway(r, b)] : [a, b];
              skirt(k, c, d, kerb ? 0.5 : 2, kerb);
              if (side === 'near') triQuad(lift(a, -KERB), lift(b, -KERB), b, a);
            },
            paths.get(s),
          );
          paths.set(s, row);
        }
      }
    }
    if (!r.elevated) for (const s of [-1, 1]) hillside(k, r, s);
    // street lamps
    const gap = r.elevated ? 12 : r.hill ? 17 : r.lanes === 4 ? 14 : 13,
      warm = r.hill || ['PFL', 'UD', 'FLY', 'EGD', 'WES', 'CEN'].includes(r.id);
    for (let i = 6, f = 0; i < r.n - 4; i += gap, f++) {
      const s = f % 2 ? 1 : -1,
        off = s * (hw + (r.walk ? 0.55 : 0.15)),
        p = at(r, i, off);
      if (needsAccess(p) || (r.id === 'DVR' && s < 0 && p[0] > -344 && p[0] < -312)) continue;
      if (!r.elevated && (other(r, p[0], p[2], 0.8) || underFlyover(p))) continue;
      const h = r.lanes === 4 ? 9 : 7.2; // arm points at the road
      const l = at(r, i, s * (hw - 1.4));
      const douse = addLight(
        l[0],
        l[2],
        r.lanes === 4 ? 19 : 16,
        warm ? '#ff9a45' : '#d9e4ff',
        warm ? 0.95 : 0.6,
        undefined,
        l[1] + h,
      );
      const yaw = Math.atan2(r.tx[i], r.tz[i]) + (s > 0 ? 0 : Math.PI);
      const standard = (t: GeometryBuilder) => {
        t.add(post, new CylinderGeometry(0.06, 0.1, h, 8), new Matrix4().makeTranslation(0, h / 2, 0));
        t.add(post, new CylinderGeometry(0.14, 0.16, 0.9, 8), new Matrix4().makeTranslation(0, 0.45, 0));
        t.box(post, 0.95, h - 0.06, 0, 1.9, 0.07, 0.07);
        t.box(post, 1.85, h - 0.1, 0, 0.75, 0.1, 0.3);
      };
      const bulb = (t: GeometryBuilder) => {
        t.quad(
          { mat: 'neon', c: hex(warm ? '#ffb469' : '#eaf1ff'), a: [0, 0, 9, 0] },
          [1.5, h - 0.11, 0.12],
          [1.5, h - 0.11, -0.12],
          [2.2, h - 0.11, -0.12],
          [2.2, h - 0.11, 0.12],
        );
      };
      standLamp(k, `street ${h} ${warm}`, h, standard, bulb, douse, [p[0], p[1], p[2], yaw]);
    }
  }
  // crossings with yellow bars and LOOK RIGHT legends
  for (const { road: r, c, dir } of CROSSINGS) {
    // Lay SLOW in the frame of the approaching lane. Extending the
    // zebra's tangent up a bend can send a letter over the centre line.
    const end = c + dir * 4;
    if (r0.chance(0.5) && r.lanes > 1 && r.tx[c] * r.tx[end] + r.tz[c] * r.tz[end] > 0.95) {
      const j = c + dir * Math.round(6.4 / STEP);
      const lane = -dir * r.hw * (r.lanes === 4 ? 0.75 : 0.5);
      const z = dir * 6.4 + r.s[c] - r.s[j];
      k.at(r.x[j], r.y[j], r.z[j], Math.atan2(r.tx[j], r.tz[j]), () => {
        painter(k, r, j).lay(
          { mat: 'decal', a: [1, 0, 0, 0] },
          [lane - dir * 1.5, lane + dir * 1.5],
          [z + dir * 2.1, z - dir * 2.1],
          0.03,
          signUV('slow'),
        );
      });
    }
    const a = Math.atan2(r.tx[c], r.tz[c]),
      { height: rise, lay } = painter(k, r, c);
    k.at(r.x[c], r.y[c], r.z[c], a, () => {
      for (let x = -r.hw + 0.5; x < r.hw - 0.6; x += 1.15)
        lay({ mat: 'decal', c: hex('#e0a315'), a: [0, 0, 0, 0] }, [x, x + 0.6], [1.4, -1.4], 0.03);
      const paint: Style = { mat: 'decal', a: [1, 0, 0, 0] };
      // painted at the kerb, read by whoever is stepping off it. Traffic keeps left, so the near lane of a two-way
      // street comes from the right on both sides
      for (const s of [-1, 1]) {
        if (r.walk && r.y[c - 2] === r.y[c + 2]) {
          const [x, , z] = at(r, c, -s * (r.hw + 0.62));
          if (!other(r, x, z, 0.5, false, true)) tactile(k, s * (r.hw + 0.62));
        }
        const x0 = s * (r.hw - 0.25);
        const x1 = s * (r.hw - 1.35);
        const z = s * 1.05;
        const [y0, y1] = [rise(z) + 0.045, rise(-z) + 0.045];
        k.quad(paint, [x0, y0, z], [x0, y1, -z], [x1, y1, -z], [x1, y0, z], signUV('look'));
      }
    });
  }
  // Hill Road Flyover piers: portals straddling Hill Road lower down, single stems on the slope
  const f = road('FLY'),
    con: Style = { mat: 'concrete', c: [0.88, 0.87, 0.85] };
  for (let i = 14; i < f.n - 24; i += 13) {
    const top = f.y[i] - 1.3,
      x = f.x[i],
      z = f.z[i],
      a = Math.atan2(f.tx[i], f.tz[i]),
      near = roadsNear(x, z, 14);
    if (near.some((n) => n.road.id !== 'HIL' && n.d < n.road.hw + 1)) continue;
    k.at(x, 0, z, a, () => {
      if (near.some((n) => n.road.id === 'HIL')) {
        const legs = [-1, 1].map((s) => {
          let X = s * 6.3;
          // the flyover drifts across Hill Road lower down, so a leg steps outwards until it is off the carriageway
          while (
            Math.abs(X) < 14 &&
            roadsNear(x + Math.cos(a) * X, z - Math.sin(a) * X, 14).some((n) => n.d < n.road.hw + 1.1)
          )
            X += s * 0.5;
          const b = terrainY(x + Math.cos(a) * X, z - Math.sin(a) * X) - 1;
          k.box(con, X, b, 0, 1.3, top - b, 1.5);
          solid(k, X, b, 0, 1.3, top - b, 1.5);
          return X;
        });
        // the cap reaches as far as the legs have stepped, or one stands beside it holding nothing
        const [mid, span] = [(legs[0] + legs[1]) / 2, legs[1] - legs[0] + 1.4];
        k.box(con, mid, top - 1.2, 0, span, 1.2, 1.7);
        solid(k, mid, top - 1.2, 0, span, 1.2, 1.7);
      } else {
        const b = terrainY(x, z) - 1.5;
        k.add(
          con,
          new CylinderGeometry(0.95, 1.1, top - b, 16),
          new Matrix4().makeTranslation(0, (top + b) / 2, 0),
          (_x, y, _z, u) => [u * 6, y],
        );
        k.box(con, 0, top - 1.1, 0, 7.4, 1.1, 1.9);
        solid(k, 0, top - 1.1, 0, 7.4, 1.1, 1.9);
        roundPost(k, 0, b, 0, 1.08, top - b);
      }
    });
  }
}

const EDGE_STEEL: Style = { mat: 'prop', c: hex('#55695c'), a: [0.5, 0.6, 0, 0] };
/** One bay of the fence at the edge of the map, from a post at `a` to where the next one stands at `b`. */
export function fence(k: GeometryBuilder, a: V3, b: V3) {
  const TALL = 2.4;
  k.box(EDGE_STEEL, a[0], a[1] - 0.6, a[2], 0.09, TALL + 0.65, 0.09);
  for (const y of [0.25, 0.95, 1.65, TALL])
    k.sheet(EDGE_STEEL, lift(a, y - 0.05), lift(b, y - 0.05), lift(b, y), lift(a, y));
  triQuad(lift(a, -0.6), lift(b, -0.6), lift(b, TALL), lift(a, TALL));
}
/** The fence along the edge of the map, from one road closure to the next. Runs after the city, so it can stop at walls. */
export function buildEdge(k: GeometryBuilder) {
  const GAP = 3;
  const { minX, maxX, maxZ } = EDGE;
  for (const [x0, z0, x1, z1] of [
    [minX, -342, minX, maxZ],
    [minX, maxZ, maxX, maxZ],
    [maxX, maxZ, maxX, -342],
  ]) {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / GAP);
    const post = (i: number): V3 => {
      const [x, z] = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
      return [x, groundY(x, z), z];
    };
    for (let i = 0; i < n; i++) {
      const [a, b] = [post(i), post(i + 1)];
      const [x, z] = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
      // left out only where a building stands across all of it, or a slot beside its wall would show nothing
      if (FOOTPRINTS.some((f) => clearance(f, a[0], a[2]) < 0 && clearance(f, b[0], b[2]) < 0)) continue;
      // the barriers of a closure stand in front of the streets
      if (roadsNear(x, z, 14).some((q) => q.d < q.road.hw)) continue;
      fence(k, a, b);
    }
  }
}

/** Paths that must stay clear: both traffic lanes of every street, at bumper and roof height. */
export function lanes(): { name: string; heights: number[]; points: V3[] }[] {
  return ROADS.flatMap((r) =>
    [-0.5, 0.5].map((side) => ({
      name: `${r.id} lane`,
      heights: [0.6, 1.5],
      points: Array.from({ length: Math.floor((r.n - 4) / 2) }, (_, q) => 2 + q * 2)
        // no lane goes through a barrier, or the sign a couple of metres before it
        .filter((i) => CLOSURES.every((c) => c.road !== r || (i - c.i) * c.way > 1))
        .map((i): V3 => at(r, i, side * r.hw)),
    })),
  );
}
