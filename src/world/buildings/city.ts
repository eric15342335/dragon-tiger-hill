/** Procedural Western District: tong lau with shops and neon, slab blocks, pencil towers, harbourfront offices. */
import { CylinderGeometry, Matrix4 } from 'three/webgpu';

import type { RGB, Style } from '../../core/geometry/geometry-builder';
import { hex, type GeometryBuilder } from '../../core/geometry/geometry-builder';
import type { Rng } from '../../core/rng';
import { rng, clamp } from '../../core/rng';
import { SHUTTER, matchFronts, displayFor, clearOfStory, type Front } from '../../logic/shops';
import { addLight } from '../atmosphere/lightmap';
import { railing, solid } from '../colliders';
import type { Road } from '../layout';
import { BOUNDS, KERB, PADS, ROADS, SIZE, groundY, road, roadName, roadsNear, terrainY, verge } from '../layout';
import { verticalIndex, TENANTS, HORIZONTAL, VERTICAL, signUV } from './signs';

const C = 2,
  RX = Math.ceil(SIZE.x / C),
  RZ = Math.ceil(SIZE.z / C);
const occupied = new Uint8Array(RX * RZ);
const cell = (x: number, z: number) => {
  const i = Math.floor((x - BOUNDS.minX) / C),
    j = Math.floor((z - BOUNDS.minZ) / C);
  return i < 0 || j < 0 || i >= RX || j >= RZ ? -1 : j * RX + i;
};
export const isFree = (x: number, z: number) => {
  const c = cell(x, z);
  return c >= 0 && !occupied[c];
};
function reserve(x0: number, x1: number, z0: number, z1: number) {
  for (let x = x0; x <= x1; x += C)
    for (let z = z0; z <= z1; z += C) {
      const c = cell(x, z);
      if (c >= 0) occupied[c] = 1;
    }
}
for (const r of ROADS) {
  const w = r.elevated ? r.hw + 2.2 : verge(r) + 0.2;
  for (let i = 0; i < r.n; i++)
    for (let a = -w; a <= w; a += 1)
      for (let b = -w; b <= w; b += 1)
        if (a * a + b * b <= w * w) {
          const c = cell(r.x[i] + a, r.z[i] + b);
          if (c >= 0) occupied[c] = 1;
        }
}
for (const p of PADS) reserve(p.x0 - 3, p.x1 + 3, p.z0 - 3, p.z1 + 3);
reserve(-520, 520, -342, -322);
reserve(-72, -49, -80, -64);
reserve(306, 324, -185, -164);
reserve(-359, -242, -296, -261);
// Clear the full gliding corridor, including the outer edges of the rings.
reserve(-219, -202, -169, -90);
// The outside of the bend is a steep cutting, not a building site.
reserve(-381, -300, 78, 143);

function claim(x: number, z: number, ry: number, w: number, d: number) {
  const c = Math.cos(ry),
    s = Math.sin(ry),
    cells: number[] = [];
  for (let a = -w / 2; a <= w / 2; a += 1.5)
    for (let b = -d / 2; b <= d / 2; b += 1.5) {
      const k = cell(x + a * c + b * s, z - a * s + b * c);
      if (k < 0 || occupied[k]) return false;
      cells.push(k);
    }
  for (const k of cells) occupied[k] = 2;
  return true;
}
export interface Footprint {
  x: number;
  z: number;
  ry: number;
  w: number;
  d: number;
  h: number;
}
export const FOOTPRINTS: Footprint[] = [];

const WALLS = [
  '#d9c3a5',
  '#c9d2c3',
  '#e2d6c4',
  '#d7b3a0',
  '#b9c7c6',
  '#e6e1d6',
  '#cfa98f',
  '#c8bfae',
  '#a9bdb4',
  '#dccfb2',
  '#d5c9c9',
  '#b7aa98',
].map(hex);
export const fac = (
  c: RGB,
  seed: number,
  lit: number,
  kind: 0 | 1 | 2 | 3,
  cw: number,
  ch: number,
  ww: number,
  wh: number,
): Style => ({ mat: 'facade', c, a: [seed, lit, kind, 0], d: [cw, ch, ww, wh] });
const con: Style = { mat: 'concrete' },
  metal = (h: string, r = 0.5, m = 0.6): Style => ({ mat: 'prop', c: hex(h), a: [r, m, 0, 0] });
const cyl = (r0: number, r1: number, h: number, n = 12) => new CylinderGeometry(r0, r1, h, n);
const T = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

function rooftop(k: GeometryBuilder, r: Rng, w: number, d: number, y: number) {
  k.box(con, 0, y, d / 2 - 0.12, w, 1.1, 0.24);
  k.box(con, 0, y, -d / 2 + 0.12, w, 1.1, 0.24);
  k.box(con, w / 2 - 0.12, y, 0, 0.24, 1.1, d - 0.4);
  k.box(con, -w / 2 + 0.12, y, 0, 0.24, 1.1, d - 0.4);
  k.box(
    { ...con, c: [0.8, 0.78, 0.75] },
    r.range(-0.2, 0.2) * w,
    y,
    r.range(-0.2, 0.1) * d,
    w * 0.32,
    r.range(2.6, 4.4),
    d * 0.34,
  );
  if (r.chance(0.7)) {
    const x = r.range(-0.35, 0.35) * w,
      z = -d * 0.32;
    k.add(metal('#9fb3b5', 0.4, 0.7), cyl(1.1, 1.1, 1.9, 14), T(x, y + 1.9, z));
    for (const a of [-0.7, 0.7]) k.box(metal('#6d7473'), x + a, y, z, 0.12, 1, 1.4);
  }
  for (let i = r.int(1, 3); i--;) {
    const x = r.range(-0.42, 0.42) * w,
      z = r.range(-0.4, 0.4) * d,
      h = r.range(2.5, 6);
    k.box(metal('#7d8583'), x, y, z, 0.05, h, 0.05);
    for (let q = 0; q < 4; q++) k.box(metal('#7d8583'), x, y + h - 0.3 - q * 0.35, z, 1.1 - q * 0.18, 0.03, 0.03);
  }
}

/** How far the street has climbed above a building's doorstep, at a spot in front of it. */
function climb(k: GeometryBuilder, x: number, z: number) {
  const p = k.world(x, 0, z);
  return groundY(p[0], p[2]) - p[1];
}
interface Bay extends Front {
  x: number;
  y: number;
  z: number;
  ry: number;
  width: number;
  paint: string;
  awning?: string;
  vertical?: { h: number; out: number; low: number; depth: number; flick: number };
  forced?: number;
}
const bays: Bay[] = [];
function verticalSign(k: GeometryBuilder, r: Rng, x: number, low: number, z: number, idx?: number) {
  const h = r.range(4.2, 6.6),
    out = r.range(1, 1.5),
    flick = r.chance(0.12) ? 0.3 : 0;
  r();
  const [px, , pz] = k.world(x, 0, z);
  const nearest = bays
    .slice(-4)
    .filter((b) => (idx === undefined ? b.forced === undefined : b.forced === idx))
    .toSorted((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))[0];
  if (!nearest || Math.hypot(nearest.x - px, nearest.z - pz) > 7) return;
  nearest.vertical = {
    h,
    out,
    flick,
    low,
    depth: Math.max(0.9, (px - nearest.x) * Math.sin(nearest.ry) + (pz - nearest.z) * Math.cos(nearest.ry)),
  };
}

function blade(k: GeometryBuilder, bay: Bay, id: number, opens: number, duration: number) {
  const index = verticalIndex(id);
  if (index < 0 || !bay.vertical) return;
  const { h, out, flick, low, depth } = bay.vertical;
  const s = VERTICAL[index],
    w = h / 4,
    z = depth + out + w / 2;
  const y = Math.max(low, climb(k, 0, z) + 3.1);
  const st: Style = { mat: 'sign', a: [opens, flick, s.style === 'box' ? 1.6 : 2.5, duration] };
  for (const side of [-1, 1]) {
    const x = side * 0.13,
      d = (side * w) / 2;
    k.quad(st, [x, y, z + d], [x, y, z - d], [x, y + h, z - d], [x, y + h, z + d], signUV('v', index));
  }
  k.box(metal('#2a2d2d'), 0, y - 0.05, z, 0.24, h + 0.1, w + 0.06, 'ew');
  for (const q of [0.2, 0.85]) k.box(metal('#3a3f3e'), 0, y + h * q, (depth + out) / 2, 0.08, 0.08, depth + out + 0.2);
  const p = k.world(0, 0, z);
  addLight(p[0], p[2], 10, s.style === 'box' ? s.bg : s.c, 0.44, {
    dx: Math.sin(bay.ry),
    dz: Math.cos(bay.ry),
    w: w / 2,
  });
}

/** Record the actual frontage first. Filling as we build would reverse one side and scramble the survey. */
function shopfront(k: GeometryBuilder, r: Rng, w: number, d: number, first?: number) {
  const n = Math.max(1, Math.round(w / 5.5)),
    sw = w / n,
    ry = Math.atan2(k.m.elements[8], k.m.elements[10]);
  const paint = r.pick(['#cec7b3', '#aba99f', '#ddcaae', '#c1cdc4']);
  k.box({ ...con, c: hex(paint) }, 0, 0, 0, w, 4.3, d, 'tbs');
  for (let i = 0; i < n; i++) {
    const localX = -w / 2 + sw * (i + 0.5);
    const [x, y, z] = k.world(localX, 0, d / 2);
    const face = roadsNear(x, z, 22).find(
      ({ road: street, i: j }) => Math.abs(Math.sin(ry) * street.tx[j] + Math.cos(ry) * street.tz[j]) < 0.2,
    );
    const rise = Math.max(...[-sw / 2, sw / 2].map((e) => climb(k, localX + e, d / 2 + 0.5)));
    // Keep the city generator's random stream unchanged, including the old street clutter draws.
    r();
    r();
    const awning = r.chance(0.55) ? r.pick(['#1f6e54', '#b23a26', '#d9b13b', '#2b5f94', '#e6e0d0']) : undefined;
    if (r.chance(0.6))
      for (let q = r.int(1, 3); q--;) {
        r();
        r();
        r();
        r();
      }
    if (!face || rise > 0.9) {
      k.box(con, localX, 0, d / 2, sw, 4.3, 0.2);
      continue;
    }
    const id = roadName(face.road, face.i).id;
    bays.push({
      road: id,
      side: face.side,
      at: alongZ(id) ? z : x,
      x,
      y,
      z,
      ry,
      width: sw,
      paint,
      awning,
      forced: i === 0 ? first : undefined,
    });
  }
}

const alongZ = (id: string) => ['CEN', 'WAT', 'WES', 'HIL'].includes(id);
type Tenant = (typeof TENANTS)[number];
function dressBay(k: GeometryBuilder, b: Bay, shop?: Tenant) {
  const id = b.forced ?? shop?.id;
  const s = id === undefined ? undefined : HORIZONTAL[id];
  const opens = (shop?.opens ?? 0) / 255,
    duration = (shop?.duration ?? 96) / 255;
  const card = shop ? displayFor(shop.category) : id === 0 ? 6 : id === 1 ? 0 : SHUTTER;
  const w = b.width,
    edge = w / 2 - 0.15;
  const surface = fac(hex(b.paint), opens, duration, 2, w, 4.3, w - 0.45, 3.12);
  surface.a = [opens, duration, 2, card];
  k.quad(surface, [-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, 4.3, 0], [-w / 2, 4.3, 0], [0, 0, w, 4.3]);
  k.box(metal('#555b59'), 0, 3.21, 0.088, w - 0.24, 0.13, 0.18, 'n');
  if (id === undefined || !s) return;
  const g: Style = { mat: 'sign', a: [opens, 0, 1.18, shop ? duration : 0] };
  k.quad(g, [-edge, 3.35, 0.36], [edge, 3.35, 0.36], [edge, 4.43, 0.36], [-edge, 4.43, 0.36], signUV('h', id));
  k.box(metal('#33302c'), 0, 3.32, 0.17, w - 0.24, 1.14, 0.34);
  // Project the jambs from the glazing, leaving the pavement free.
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.box({ ...con, c: hex(b.paint) }, x, 0, 0.065, 0.2, 3.31, 0.14, 'tbn');
  if (b.awning && climb(k, 0, 1.35) < 0.23) {
    const a: Style = { mat: 'prop', c: hex(b.awning), a: [0.8, 0, 0.02, 0] };
    k.sheet(a, [-edge, 2.85, 1.35], [edge, 2.85, 1.35], [edge, 3.28, 0.23], [-edge, 3.28, 0.23]);
  }
  if (!b.vertical && id % 2 === 0) b.vertical = { h: 4.4, out: 0.8, flick: 0, low: 5, depth: 1.4 };
  blade(k, b, id, opens, shop ? duration : 0);
  const p = k.world(0, 0, 1.25);
  addLight(p[0], p[2], 8, '#ffe4b4', 0.32);
  addLight(b.x, b.z, 4, s.bg, 0.33, { dx: Math.cos(b.ry), dz: -Math.sin(b.ry), w: edge - 0.15 });
}
// The deep residential blocks leave gaps on the tram route and several short streets. Fit shallow premises
// only on level ground, within a few bays of a surveyed address, outside the same reservations as the towers.
function infill(k: GeometryBuilder) {
  const missing = new Set(TENANTS);
  for (const tenant of matchFronts(
    bays.filter((b) => clearOfStory(b.x, b.z)),
    TENANTS,
  ).values())
    missing.delete(tenant);
  for (const tenant of missing) {
    const { side, road: id, at } = tenant;
    const r = road(id === 'BON' ? 'PFL' : id);
    const axis = alongZ(id) ? r.z : r.x;
    const nearest = axis.reduce((best, v, i) => (Math.abs(v - at) < Math.abs(axis[best] - at) ? i : best), 0);
    for (let delta = 0; delta < 24; delta++) {
      const i = nearest + (delta % 2 ? 1 : -1) * Math.ceil(delta / 2);
      if (
        i < 3 ||
        i >= r.n - 3 ||
        roadName(r, i).id !== id ||
        Math.abs(axis[i] - at) > 27 ||
        Math.abs(r.y[i - 2] - r.y[i + 2]) > 2.1
      )
        continue;
      const d = 5,
        w = 5.2,
        off = side * (verge(r) + 1.2 + d / 2);
      const x = r.x[i] - r.tz[i] * off,
        z = r.z[i] + r.tx[i] * off,
        ry = Math.atan2(r.tz[i] * side, -r.tx[i] * side);
      const y = r.y[i] + KERB;
      const fx = x + (Math.sin(ry) * d) / 2,
        fz = z + (Math.cos(ry) * d) / 2;
      if (!clearOfStory(fx, fz) || Math.abs(groundY(fx, fz) - y) > 0.75 || Math.abs(groundY(x, z) - y) > 2.4) continue;
      if (roadsNear(x, z, 12, true).length || !claim(x, z, ry, w + 0.8, d + 0.8)) continue;
      k.at(x, y, z, ry, () => {
        k.box(con, 0, -3, 0, w, 7.5, d, 's');
        k.box(con, 0, -3, d / 2 - 0.06, w, 3, 0.12);
        k.box(metal('#496566'), 0, 4.3, 0, w + 0.1, 0.26, d + 0.25);
        solid(k, 0, -3, 0, w, 7.56, d);
      });
      FOOTPRINTS.push({ x, z, w, d, h: 4.56, ry });
      bays.push({
        x: fx,
        y,
        z: fz,
        ry,
        width: w,
        paint: '#c3bcae',
        road: id,
        side,
        at: alongZ(id) ? fz : fx,
        awning: '#166050',
      });
      break;
    }
  }
}
function tenants(k: GeometryBuilder) {
  const copy = bays.find((b) => b.road === 'PFL' && b.at > -120);
  if (copy) copy.forced = 1;
  infill(k);
  const placements = matchFronts(
    bays.filter((b) => b.forced === undefined && clearOfStory(b.x, b.z)),
    TENANTS,
  );
  for (const b of bays) k.at(b.x, b.y, b.z, b.ry, () => dressBay(k, b, placements.get(b)));
  bays.length = 0;
}

function tongLau(k: GeometryBuilder, r: Rng, w: number, d: number, first?: number) {
  const fl = r.int(4, 8),
    fh = 3.15,
    c = r.pick(WALLS),
    seed = r(),
    H = 4.4 + fl * fh,
    nb = Math.max(2, Math.round(w / 3.4)),
    cw = w / nb,
    st = fac(c, seed, 0.62, 0, cw, fh, Math.min(2.2, cw - 1), 1.5);
  shopfront(k, r, w, d, first);
  k.box(con, 0, 4.3, 0.2, w, 0.25, d + 0.4);
  k.box(st, 0, 4.55, 0, w, fl * fh, d, 'tb');
  k.box(con, 0, H + 0.1, 0, w, 0.15, d, 'b');
  // cantilevered projections over the pavement, stepped windows and drying racks
  const projections = r.chance(0.7),
    bw = w * r.range(0.5, 0.8);
  if (projections) {
    k.box(
      fac(c, seed + 0.3, 0.62, 0, bw / Math.max(1, Math.round(bw / 3)), fh, 2.1, 1.5),
      0,
      4.55,
      d / 2 + 0.6,
      bw,
      (fl - 0.4) * fh,
      1.2,
      'n',
    );
  }
  for (let f = 0; f < fl; f++)
    for (let i = 0; i < nb; i++) {
      const x = -w / 2 + cw * (i + 0.5),
        y = 4.55 + f * fh,
        onBay = projections && Math.abs(x) < bw / 2,
        z = d / 2 + (onBay ? 1.2 : 0);
      if (r.chance(0.5)) {
        k.box(
          metal(r.pick(['#d8d6cc', '#c9c6b8', '#b9bdb6']), 0.7, 0.1),
          x + r.range(-0.4, 0.4),
          y + 0.28,
          z + 0.28,
          0.78,
          0.46,
          0.52,
        );
        if (r.chance(0.5)) k.box(metal('#87684a', 0.9, 0.2), x, y + 0.2, z + 0.27, 1, 0.06, 0.5);
      }
      if (r.chance(0.14)) {
        for (let q = 0; q < 4; q++)
          k.box(
            {
              mat: 'prop',
              c: hex(r.pick(['#e8e4da', '#cc5a48', '#4c7fa8', '#e4c04f', '#333b46', '#d08fa8'])),
              a: [0.95, 0, 0, 0],
            },
            x - 0.7 + q * 0.42,
            y + 0.75,
            z + 0.85,
            0.32,
            0.55,
            0.03,
          );
        k.box(metal('#c9b27a', 0.8, 0), x, y + 1.3, z + 0.85, 2, 0.04, 0.04);
      }
    }
  rooftop(k, r, w, d, H + 0.25);
  for (let q = r.int(1, 2); q--;)
    verticalSign(k, r, r.range(-0.44, 0.44) * w, r.range(5, 7.5), d / 2 + (projections ? 1.1 : 0));
  if (r.chance(0.16)) scaffold(k, w, H, d);
  return H;
}
/** Bamboo scaffolding with green netting: still the way it's done. */
function scaffold(k: GeometryBuilder, w: number, H: number, d: number) {
  const b: Style = { mat: 'prop', c: hex('#a98a45'), a: [0.8, 0, 0, 0] },
    z = d / 2 + 1.9,
    n = Math.floor(w / 1.5);
  for (let i = 0; i <= n; i++) for (const q of [0, 0.7]) k.box(b, -w / 2 + (i * w) / n, 0, z + q, 0.07, H + 1.2, 0.07);
  for (let y = 1.6; y < H + 1; y += 1.7) for (const q of [0, 0.7]) k.box(b, 0, y, z + q, w + 0.4, 0.06, 0.06);
  const net: Style = { mat: 'glass', c: hex('#3fae78'), a: [0.34, 0, 0, 0] };
  k.sheet(net, [-w / 2, 5, z + 0.8], [w / 2, 5, z + 0.8], [w / 2, H, z + 0.8], [-w / 2, H, z + 0.8]);
}

function tower(k: GeometryBuilder, r: Rng, w: number, d: number, floors: number, y0: number, lux = false) {
  const c = r.pick(WALLS),
    seed = r(),
    pod = r.int(2, 4) * 3.6,
    fh = 3.05,
    H = pod + floors * fh,
    lit = 0.5;
  if (y0 > -2 && !lux) shopfront(k, r, w, d);
  k.box(
    fac([c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], seed, 0.45, 1, 3.2, 3.6, 2.6, 2),
    0,
    lux ? 0 : 4.3,
    0,
    w,
    pod - (lux ? 0 : 4.3),
    d,
    'b',
  );
  k.box(con, 0, pod, 0, w + 0.5, 0.5, d + 0.5);
  const st = (cw: number, ww: number, s: number) => fac(c, seed + s, lit, 0, cw, fh, ww, 1.55),
    W = w * 0.92,
    D = d * 0.92;
  // cruciform plan so every flat gets cross-ventilation — the classic HK tower silhouette
  k.box(st(3, 1.9, 0), 0, pod, 0, W, floors * fh, D * 0.46, 'b');
  k.box(st(2.9, 1.7, 0.2), 0, pod, 0, W * 0.5, floors * fh, D, 'b');
  k.box(st(2.6, 1.3, 0.4), 0, pod, 0, W * 0.74, floors * fh - 0.6, D * 0.74, 'b');
  const acc: RGB = [c[0] * 0.55, c[1] * 0.52, c[2] * 0.5];
  for (const s of [-1, 1]) {
    k.box({ mat: 'concrete', c: acc }, s * W * 0.25, pod, D / 2, 0.5, floors * fh + 1.4, 0.4);
    k.box({ mat: 'concrete', c: acc }, s * W * 0.25, pod, -D / 2, 0.5, floors * fh + 1.4, 0.4);
  }
  k.box({ mat: 'concrete', c: acc }, 0, H, 0, W * 0.5 + 0.5, 1.3, D * 0.5);
  k.box(con, 0, H + 1, 0, W * 0.3, 4.2, D * 0.32);
  rooftop(k, r, W * 0.44, D * 0.9, H + 0.1);
  if (H > 95) k.box({ mat: 'neon', c: hex('#ff2a1a'), a: [0, 0, 7, 0] }, 0, H + 5.3, 0, 0.35, 0.35, 0.35);
  return H + 5;
}
function slab(k: GeometryBuilder, r: Rng, w: number, d: number, floors: number) {
  const c = r.pick(WALLS),
    seed = r(),
    fh = 2.95,
    H = 4.4 + floors * fh,
    n = Math.max(3, Math.round(w / 3.3)),
    cw = w / n;
  shopfront(k, r, w, d);
  k.box(con, 0, 4.3, 0, w + 0.8, 0.3, d + 0.8);
  k.box(fac(c, seed, 0.6, 0, cw, fh, cw - 1.1, 1.5), 0, 4.6, 0, w, floors * fh, d, 'tb');
  for (let i = 0; i < n; i++)
    if (i % 2 === 0)
      k.box(
        fac(c, seed + i, 0.6, 0, cw * 0.9, fh, cw * 0.9 - 0.7, 1.4),
        -w / 2 + cw * (i + 0.5),
        4.6,
        d / 2 + 0.45,
        cw * 0.9,
        floors * fh,
        0.9,
        'n',
      );
  for (let i = 0; i <= n; i += 2)
    k.box(
      { mat: 'prop', c: [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6], a: [0.8, 0.1, 0, 0] },
      -w / 2 + cw * i,
      4.6,
      d / 2 + 0.12,
      0.16,
      floors * fh,
      0.16,
    );
  k.box(con, 0, H + 0.15, 0, w, 0.12, d, 'b');
  rooftop(k, r, w, d, H + 0.2);
  if (r.chance(0.6)) verticalSign(k, r, r.range(-0.4, 0.4) * w, 5.6, d / 2 + 0.9);
  return H;
}
function office(k: GeometryBuilder, r: Rng, w: number, d: number, floors: number) {
  const c = r.pick([hex('#46606a'), hex('#5b6a68'), hex('#6d6a63'), hex('#3d5058')]),
    s = r(),
    fh = 3.7,
    H = 5 + floors * fh;
  k.box(fac(hex('#bdb6a8'), s, 0.95, 1, 4, 5, 3.6, 4.2), 0, 0, 0, w, 5, d, 'tb');
  k.box(fac(c, s, 0.42, 1, 1.6, fh, 1.52, 3), 0, 5, 0, w * 0.96, floors * fh, d * 0.96, 'b');
  k.box(metal('#7e8b8a', 0.35, 0.8), 0, H, 0, w * 0.98, 1.8, d * 0.98);
  k.box(con, 0, H + 1.8, 0, w * 0.4, 4, d * 0.4);
  return H + 5;
}

export const CAFE = { x: 0, z: 0, ry: 0 };
const low = () => 'low';
export function buildCity(k: GeometryBuilder, detail: number) {
  const r = rng(1842);
  const put = (x: number, z: number, ry: number, w: number, d: number, front: number, fn: () => number) => {
    let lo = 1e9;
    const c = Math.cos(ry),
      s = Math.sin(ry);
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1])
        lo = Math.min(
          lo,
          terrainY(x + ((a * w) / 2) * c + ((b * d) / 2) * s, z - ((a * w) / 2) * s + ((b * d) / 2) * c),
        );
    let h = 0;
    k.at(x, front, z, ry, () => {
      h = fn();
      if (lo - 1.5 < front)
        k.box({ mat: 'rubble', c: [0.95, 0.93, 0.9] }, 0, lo - 1.5 - front, 0, w, front - lo + 1.5, d, 'tb', lo);
      solid(k, 0, lo - 1.5 - front, 0, w, h + front - lo + 1.5, d);
    });
    FOOTPRINTS.push({ x, z, ry, w, d, h });
  };
  // the café that starts it all: a fixed corner plot on Queen's Road West
  {
    const q = road('QRW');
    let i = 0;
    while (q.x[i] < 60) i++;
    const X = q.x[i],
      Z = q.z[i] - (verge(q) + 7.2);
    if (claim(X, Z, 0, 13, 13.8))
      put(X, Z, 0, 13, 13.8, q.y[i] + KERB, () => {
        const h = tongLau(k, rng(8), 13, 13.8, 0);
        verticalSign(k, r, 5.4, 4.8, 6.9, 0);
        return h;
      });
    Object.assign(CAFE, { x: X, z: Z + 8.6 });
  }
  const front = (rd: Road, sides: number[], zone: (x: number, z: number) => string | null) => {
    for (const side of sides)
      for (let i = 4; i < rd.n - 4;) {
        const w = r.range(12, 25),
          half = Math.ceil(w / 4),
          m = Math.min(rd.n - 1, i + half),
          zo = zone(rd.x[m], rd.z[m]);
        if (!zo) {
          i += 4;
          continue;
        }
        const d = zo === 'low' ? r.range(14, 17.5) : r.range(16, 22),
          off = side * (verge(rd) + 0.15 + d / 2),
          x = rd.x[m] - rd.tz[m] * off,
          z = rd.z[m] + rd.tx[m] * off,
          ry = Math.atan2(rd.tz[m] * side, -rd.tx[m] * side);
        const wx = Math.min(w, zo === 'slope' ? 19 : 25);
        if (!claim(x, z, ry, wx + 0.2, d)) {
          i += 2;
          continue;
        }
        let y = 1e9;
        for (let q = -half; q <= half; q++) y = Math.min(y, rd.y[clamp(m + q, 0, rd.n - 1)]);
        const t = r(),
          steep = Math.abs(rd.y[Math.min(rd.n - 1, m + 3)] - rd.y[Math.max(0, m - 3)]) > 1.2;
        put(x, z, ry, wx, d, y + KERB, () =>
          zo === 'office'
            ? office(k, r, wx, d, r.int(10, 24))
            : zo === 'low'
              ? t < 0.5
                ? tongLau(k, r, wx, d)
                : t < 0.82
                  ? slab(k, r, wx, d, r.int(9, 19))
                  : tower(k, r, wx, d, r.int(20, 32), 0)
              : zo === 'lux'
                ? tower(k, r, wx, d, r.int(16, 26), 0, true)
                : steep || t < 0.3
                  ? tongLau(k, r, wx, d)
                  : t < 0.5
                    ? slab(k, r, wx, d, r.int(8, 14))
                    : tower(k, r, wx, d, r.int(14, 30), 0),
        );
        i += Math.ceil(wx / 2) + (r.chance(0.12) ? 2 : 0);
      }
  };
  front(road('DVR'), [-1, 1], low);
  front(road('QRW'), [-1, 1], low);
  front(road('CRW'), [1], (x) => (Math.sin(x * 0.02) > -0.1 ? 'office' : 'low'));
  for (const id of ['HIL', 'WAT', 'WES', 'CEN', 'SMI', 'PKF'])
    front(road(id), [-1, 1], (_x, z) => (z < -182 ? 'low' : 'slope'));
  front(road('THI'), [-1, 1], () => 'slope');
  // Bonham / Pok Fu Lam Road: keep the harbour side open in front of the Main Building so the view survives
  front(road('PFL'), [-1, 1], (x, z) =>
    x > 190 ? 'slope' : z > -20 && x < -300 ? 'slope' : x < 20 && x > -150 && z < -40 ? 'slope' : null,
  );
  front(road('UD'), [-1], (x, z) => (x > 225 && z > -40 ? 'lux' : null));
  // infill towers up the slope
  for (let z = -172; z < -84; z += 8)
    for (let x = -480; x < 480; x += 7) {
      if (x > 30 && x < 142 && z > -128) continue;
      if (r.chance(0.25)) continue;
      const w = r.range(16, 21),
        d = r.range(16, 20);
      if (roadsNear(x, z, 16, true).length || !claim(x, z, 0, w + 3, d + 3)) continue;
      const y = groundY(x, z);
      put(x, z, r.chance(0.5) ? 0 : Math.PI / 2, d, d, y, () => tower(k, r, d, d, r.int(12, 32), 0, true));
    }
  for (const [x, z, f] of [
    [330, 40, 30],
    [372, 70, 34],
    [330, 96, 27],
    [402, 20, 32],
    [420, 110, 30],
    [300, 150, 22],
    [360, 150, 26],
    [440, 60, 28],
    [-430, 110, 22],
    [-455, 190, 20],
    [-425, 250, 18],
  ] as const)
    if (claim(x, z, 0, 26, 26)) put(x, z, 0, 24, 24, groundY(x, z), () => tower(k, r, 24, 24, f, 0, true));
  tenants(k);
  // pedestrian rails, bus shelters and the litter of street life on the flat streets
  const rail = metal('#8b9691', 0.45, 0.7);
  for (const id of ['DVR', 'CRW', 'QRW']) {
    const q = road(id);
    for (const s of [-1, 1])
      for (let i = 6; i < q.n - 8; i += 1) {
        const o = s * (q.hw + 0.3),
          x = q.x[i] - q.tz[i] * o,
          z = q.z[i] + q.tx[i] * o;
        if (id === 'DVR' && s < 0 && x >= -344 && x <= -312) continue;
        if (Math.sin(i * 0.11 + s) < 0.2 || roadsNear(x, z, 22).some((n) => n.road !== q && n.d < n.road.hw + 9))
          continue;
        k.at(x, q.y[i] + KERB, z, Math.atan2(-q.tz[i], q.tx[i]), () => {
          k.box(rail, 0, 1.0, 0, 2, 0.05, 0.05);
          k.box(rail, 0, 0.18, 0, 2, 0.04, 0.04);
          if (detail > 0) for (let b = -0.9; b < 1; b += 0.3) k.box(rail, b, 0.2, 0, 0.025, 0.8, 0.025, 'tb');
          k.box(rail, -1, 0, 0, 0.07, 1.08, 0.07);
          railing(k.world(-1, 0, 0), k.world(1, 0, 0));
        });
      }
  }
}
