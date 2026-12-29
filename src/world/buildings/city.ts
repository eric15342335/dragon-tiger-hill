/** Procedural Western District: tong lau with shops and neon, slab blocks, pencil towers, harbourfront offices. */
import { CylinderGeometry, Matrix4 } from 'three/webgpu';

import type { RGB, Style } from '../../core/geometry/geometry-builder';
import { hex, type GeometryBuilder } from '../../core/geometry/geometry-builder';
import type { Rng } from '../../core/rng';
import { rng, clamp } from '../../core/rng';
import { along, clearOfStory, isLadder } from '../../logic/shops';
import { roundPost, solid } from '../colliders';
import type { Road } from '../layout';
import { BOUNDS, KERB, PADS, ROADS, SIZE, groundY, road, roadsNear, terrainY, verge } from '../layout';
import { inDepotMouth } from '../streets/beside';
import { standFence } from '../streets/fences';
import { TRAM_PLATFORM_AHEAD, TRAM_STOPS } from '../streets/tram-stops';
import { draw, fillBlocks } from './blocks';
import { centreMarkets } from './centre-markets';
import { con, fac, metal, roofHut } from './facade';
import { kiLingLane } from './ki-ling-lane';
import { kingsCollege } from './kings-college';
import { kwanYick } from './kwan-yick';
import { kwanYickOne, kwanYickTwo } from './kwan-yick-west';
import { rhenishChurch } from './rhenish-church';
import { marketStation } from './sai-ying-pun';
import { bays, dressShopfronts, homeless, placeCopyShop, shopDistrict, shopfront, verticalSign } from './shopfronts';
import { CAFE_SIGN } from './signs';
import { westernBarracks } from './western-barracks';
import { westernPoliceStation } from './western-police-station';
import { westwood } from './westwood';
import { yipCheong } from './yip-cheong';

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
// Station A1, Western Police Station, King's College and the shopping podia.
reserve(395, 415, -246, -228);
reserve(139, 174, -248, -223);
reserve(326, 342, -87, -75);
reserve(126, 172, -101, -52);
reserve(141, 193, -39, -3);
reserve(121, 170, -301, -267);
reserve(-239, -176, -233, -186);
reserve(-26, 38, -298, -258);
reserve(-327, -222, -173, -49);
// HKU residences below Pok Fu Lam Road. Reserve their approaches too.
reserve(-311, -291, -42, -12);
reserve(-280, -262, -56, -26);
// Keep new planting off the Shaw stairs, Lodge, Old Halls and School of Chinese.
reserve(79, 147, 97, 128);
reserve(126, 154, 109, 132);
reserve(98, 142, 47, 92);
reserve(124, 141, -20, 6);
reserve(306, 324, -185, -164);
reserve(-359, -242, -296, -261);
// HKU Station C1 lift tower and stairs.
reserve(-205, -187, -70, -50);
// Clear the full gliding corridor, including the outer edges of the rings.
reserve(-230, -199, -110, -82);
reserve(-246, -208, -160, -110);
reserve(-269, -226, -299, -160);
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
const banks = new Map<number, boolean>();
/** Whether open ground within eight metres of a plot is a bank too steep to climb, which a wall would make into a pit. */
function besideBank(x: number, z: number, ry: number, w: number, d: number) {
  const [c, s] = [Math.cos(ry), Math.sin(ry)];
  for (let a = -w / 2 - 8; a <= w / 2 + 8; a += C)
    for (let b = -d / 2 - 8; b <= d / 2 + 8; b += C) {
      const [px, pz] = [x + a * c + b * s, z - a * s + b * c];
      const i = cell(px, pz);
      if (i < 0 || occupied[i]) continue;
      let bank = banks.get(i);
      if (bank === undefined) {
        const y = terrainY(px, pz);
        bank = Math.hypot(terrainY(px + 1, pz) - y, terrainY(px, pz + 1) - y) > 1.3;
        banks.set(i, bank);
      }
      if (bank) return true;
    }
  return false;
}
export interface Footprint {
  surveyId?: string;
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
const cyl = (r0: number, r1: number, h: number, n = 12) => new CylinderGeometry(r0, r1, h, n);
const T = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

function rooftop(k: GeometryBuilder, r: Rng, w: number, d: number, y: number) {
  k.box(con, 0, y, d / 2 - 0.12, w, 1.1, 0.24);
  k.box(con, 0, y, -d / 2 + 0.12, w, 1.1, 0.24);
  k.box(con, w / 2 - 0.12, y, 0, 0.24, 1.1, d - 0.4);
  k.box(con, -w / 2 + 0.12, y, 0, 0.24, 1.1, d - 0.4);
  const hx = r.range(-0.2, 0.2) * w,
    hz = r.range(-0.2, 0.1) * d,
    hh = r.range(2.6, 4.4);
  k.box(roofHut, hx, y, hz, w * 0.32, hh, d * 0.34);
  solid(k, hx, y, hz, w * 0.32, hh, d * 0.34);
  if (r.chance(0.7)) {
    const x = r.range(-0.35, 0.35) * w,
      z = -d * 0.32;
    k.add(metal('#9fb3b5', 0.4, 0.7), cyl(1.1, 1.1, 1.9, 14), T(x, y + 1.9, z));
    for (const a of [-0.7, 0.7]) k.box(metal('#6d7473'), x + a, y, z, 0.12, 1, 1.4);
    roundPost(k, x, y, z, 1.1, 2.85);
  }
  for (let i = r.int(1, 3); i--;) {
    const x = r.range(-0.42, 0.42) * w,
      z = r.range(-0.4, 0.4) * d,
      h = r.range(2.5, 6);
    k.box(metal('#7d8583'), x, y, z, 0.05, h, 0.05);
    for (let q = 0; q < 4; q++) k.box(metal('#7d8583'), x, y + h - 0.3 - q * 0.35, z, 1.1 - q * 0.18, 0.03, 0.03);
  }
}

/** Metres between a shop's address and a place to build it. */
const ASTRAY = 27;
/** The most a street may rise over the eight metres around a new shop. */
const LEVEL = 2.1;
const HOUSE = { w: 5.2, d: 5 };
/** Builds one narrow house over a shop beside a street, if there is room for it. */
function shophouse(k: GeometryBuilder, r: Road, i: number, side: number) {
  const { w, d } = HOUSE;
  const off = side * (verge(r) + 1.2 + d / 2);
  const [x, z, ry] = [r.x[i] - r.tz[i] * off, r.z[i] + r.tx[i] * off, Math.atan2(r.tz[i] * side, -r.tx[i] * side)];
  const y = r.y[i] + KERB;
  const top = 4.55 + (3 + (i % 4)) * 3.15;
  // the middle of its front
  const [fx, fz] = [x + (Math.sin(ry) * d) / 2, z + (Math.cos(ry) * d) / 2];
  if (!clearOfStory(fx, fz) || Math.abs(groundY(fx, fz) - y) > 0.75 || Math.abs(groundY(x, z) - y) > 2.4) return false;
  if (roadsNear(x, z, 12, true).length || !claim(x, z, ry, w + 0.8, d + 0.8)) return false;
  k.at(x, y, z, ry, () => {
    k.box(con, 0, -3, 0, w, 7.5, d, 's');
    k.box(con, 0, -3, d / 2 - 0.06, w, 3, 0.12, 't');
    k.box(metal('#496566'), 0, 4.3, 0, w + 0.1, 0.26, d + 0.25);
    k.box(fac(WALLS[i % WALLS.length], i * 0.37, 0.62, 0, w / 2, 3.15, 1.6, 1.5), 0, 4.55, 0, w, top - 4.55, d, 'tb');
    k.box(con, 0, top, 0, w, 0.15, d, 'b');
    solid(k, 0, -3, 0, w, top + 3.15, d);
  });
  FOOTPRINTS.push({ x, z, w, d, h: top, ry });
  const id = shopDistrict(r, i);
  bays.push({
    road: id,
    side,
    at: along(id, fx, fz),
    x: fx,
    y,
    z: fz,
    ry,
    width: w,
    paint: '#c3bcae',
    awning: '#166050',
  });
  return true;
}
/**
 * The deep residential blocks leave gaps on the tram route and several short streets. The shops that found no bay there
 * get a shophouse on level ground, as close to their address as it goes, and never on a plot that is taken.
 */
function infill(k: GeometryBuilder) {
  for (const { road: id, side, at } of homeless()) {
    // Bonham Road is the east end of the alignment of Pok Fu Lam Road
    const r = road(id === 'BON' ? 'PFL' : id);
    const line = isLadder(id) ? r.z : r.x;
    const nearest = line.reduce((best, v, i) => (Math.abs(v - at) < Math.abs(line[best] - at) ? i : best), 0);
    const fits = (i: number) =>
      i >= 3 &&
      i < r.n - 3 &&
      shopDistrict(r, i) === id &&
      Math.abs(line[i] - at) <= ASTRAY &&
      Math.abs(r.y[i - 2] - r.y[i + 2]) <= LEVEL;
    // here first, then one step back, one step on, two steps back and so on
    const places = Array.from({ length: 24 }, (_, n) => nearest + (n % 2 ? 1 : -1) * Math.ceil(n / 2));
    places.some((i) => fits(i) && shophouse(k, r, i, side));
  }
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
  // The upper end of a hillside plot can already meet the next storey.
  // Leave windows flush there so the public pavement passes the building.
  const projections = r.chance(0.7) && ![-0.42, 0, 0.42].some((t) => k.buried(t * w, 3.4, d / 2 + 0.9)),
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
    // solid, because beside a steep street the upper floors are as low as a minibus
    solid(k, 0, 4.55, d / 2 + 0.6, bw, (fl - 0.4) * fh, 1.2);
  }
  for (let f = 0; f < fl; f++)
    for (let i = 0; i < nb; i++) {
      const x = -w / 2 + cw * (i + 0.5),
        y = 4.55 + f * fh,
        onBay = projections && Math.abs(x) < bw / 2,
        z = d / 2 + (onBay ? 1.2 : 0);
      if (r.chance(0.5)) {
        // drawn from the dice first, so that leaving one out moves nothing else in the city
        const steel = metal(r.pick(['#d8d6cc', '#c9c6b8', '#b9bdb6']), 0.7, 0.1),
          ax = x + r.range(-0.4, 0.4),
          slats = r.chance(0.5),
          clear = !k.buried(x, y + 0.2, z + 0.5);
        if (clear) k.box(steel, ax, y + 0.28, z + 0.28, 0.78, 0.46, 0.52);
        // up a steep street an upper window can be at head height, where the unit is something to hide behind
        if (clear && k.buried(ax, y - 3, z + 0.5)) solid(k, ax, y + 0.28, z + 0.28, 0.78, 0.46, 0.52);
        if (clear && slats) k.box(metal('#87684a', 0.9, 0.2), x, y + 0.2, z + 0.27, 1, 0.06, 0.5);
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
  // the roof as it is drawn, which is what has to be solid
  return H + 0.25;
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
  solid(k, 0, pod, 0, w + 0.5, 0.5, d + 0.5);
  const st = (cw: number, ww: number, s: number) => fac(c, seed + s, lit, 0, cw, fh, ww, 1.55),
    W = w * 0.92,
    D = d * 0.92;
  // cruciform plan so every flat gets cross-ventilation — the classic HK tower silhouette
  k.box(st(3, 1.9, 0), 0, pod, 0, W, floors * fh, D * 0.46, 'b');
  k.box(st(2.9, 1.7, 0.2), 0, pod, 0, W * 0.5, floors * fh, D, 'b');
  k.box(st(2.6, 1.3, 0.4), 0, pod, 0, W * 0.74, floors * fh - 0.6, D * 0.74, 'b');
  const acc: RGB = [c[0] * 0.55, c[1] * 0.52, c[2] * 0.5];
  for (const s of [-1, 1]) {
    for (const z of [D / 2, -D / 2]) {
      k.box({ mat: 'concrete', c: acc }, s * W * 0.25, pod, z, 0.5, floors * fh + 1.4, 0.4);
      solid(k, s * W * 0.25, pod, z, 0.5, floors * fh + 1.4, 0.4);
    }
  }
  k.box({ mat: 'concrete', c: acc }, 0, H, 0, W * 0.5 + 0.5, 1.3, D * 0.5);
  k.box(con, 0, H + 1, 0, W * 0.3, 4.2, D * 0.32);
  rooftop(k, r, W * 0.44, D * 0.9, H + 0.1);
  if (H > 95) k.box({ mat: 'neon', c: hex('#ff2a1a'), a: [0, 0, 7, 0] }, 0, H + 5.3, 0, 0.35, 0.35, 0.35);
  // above the podium only what is drawn is solid: one box over the whole plot would be a roof nobody can see
  solid(k, 0, pod, 0, W, floors * fh, D * 0.46);
  solid(k, 0, pod, 0, W * 0.5, floors * fh, D);
  solid(k, 0, pod, 0, W * 0.74, floors * fh - 0.6, D * 0.74);
  solid(k, 0, H, 0, W * 0.5 + 0.5, 1.3, D * 0.5);
  solid(k, 0, H + 1, 0, W * 0.3, 4.2, D * 0.32);
  return pod + 0.5;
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
    if (i % 2 === 0) {
      solid(k, -w / 2 + cw * (i + 0.5), 4.6, d / 2 + 0.45, cw * 0.9, floors * fh, 0.9);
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
    }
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
  return H + 0.27;
}
function office(k: GeometryBuilder, r: Rng, w: number, d: number, floors: number) {
  const c = r.pick([hex('#46606a'), hex('#5b6a68'), hex('#6d6a63'), hex('#3d5058')]),
    s = r(),
    fh = 3.7,
    H = 5 + floors * fh;
  k.box(fac(hex('#bdb6a8'), s, 0.95, 1, 4, 5, 3.6, 4.2), 0, 0, 0, w, 5, d, 'b');
  k.box(fac(c, s, 0.42, 1, 1.6, fh, 1.52, 3), 0, 5, 0, w * 0.96, floors * fh, d * 0.96, 'b');
  k.box(metal('#7e8b8a', 0.35, 0.8), 0, H, 0, w * 0.98, 1.8, d * 0.98);
  k.box(con, 0, H + 1.8, 0, w * 0.4, 4, d * 0.4);
  solid(k, 0, H + 1.8, 0, w * 0.4, 4, d * 0.4);
  return H + 1.8;
}

export const CAFE = { x: 0, z: 0, ry: 0 };
const low = () => 'low';
export function buildCity(k: GeometryBuilder, detail: number, expand = fillBlocks) {
  const r = rng(1842);
  // windows and louvres stop where the pavement of a steep street climbs past them
  k.ground = groundY;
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
        const h = tongLau(k, rng(8), 13, 13.8, CAFE_SIGN);
        verticalSign(k, r, 5.4, 4.8, 6.9, CAFE_SIGN);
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
  // Bonham / Pok Fu Lam Road: keep the harbour side open in front of the Main Building so the view survives
  front(road('PFL'), [-1, 1], (x, z) =>
    x > 190 ? 'slope' : z > -20 && x < -300 ? 'slope' : x < 20 && x > -150 && z < -40 ? 'slope' : null,
  );
  // Keep continuous shopfronts on the main roads, then give
  // measured plots priority over anonymous hillside infill.
  // The shopping podia face the tram line. Register the survey envelopes
  // in the same local frames as the towers so they cannot drift apart.
  const estate = (
    x: number,
    z: number,
    ry: number,
    build: (k: GeometryBuilder) => void,
    parts: [string, number, number, number, number, number][],
  ) => {
    k.at(x, 4.4 + KERB, z, ry, () => {
      build(k);
      for (const [surveyId, dx, dz, w, d, h] of parts) {
        const [px, , pz] = k.world(dx, 0, dz);
        FOOTPRINTS.push({ x: px, z: pz, ry, w, d, h, surveyId });
      }
    });
  };
  // The two blocks of Phase I follow the tram bend. Keep the flight
  // above the gap to their west rather than moving the estate one block.
  estate(-207, -209.5, -0.34, kwanYickOne, [
    ['3189416428P20060312', 0, 0, 56, 26, 10.2],
    ['3189816436T20050430', 0, 1.8, 55.6, 19.8, 71.8],
  ]);
  // The surveyed Phase II centre (6.3, -264.1) puts the shopfronts
  // on the tram line. At this bend the south wall has 1.2 m to the pavement.
  estate(6, -278, 0.15, kwanYickTwo, [
    ['3225216517P20060312', 0, 0, 56, 26, 6],
    ['3222116498T20050430', -18, 0, 16, 22.8, 67.4],
    ['3225316505T20050430', -4, 0, 12, 16, 76.4],
    ['3227316510T20050430', 8, 0, 12, 16, 76.6],
    ['3229216517T20050430', 20, 0, 12, 16, 81.6],
  ]);
  // Phase III's surveyed centre (157.3, -309.1) falls inside the
  // Connaught Road West carriageway, 2.9 m from its centre line. Turn
  // the podium slightly so the diagonal shop clears the tram-side footway.
  estate(145, -286.65, 0.06, kwanYick, [
    ['3250916593P20060312', 0, -0.5, 41.4, 23.6, 10.7],
    ['3249016586T20050430', -9.2, 0, 18.4, 20.7, 80.3],
    ['3252816597T20050430', 9.2, 0, 18.4, 20.7, 79.7],
  ]);
  k.at(148, 41, -73, 0, () => kingsCollege(k));
  FOOTPRINTS.push({ x: 148, z: -77, ry: 0, w: 39, d: 43, h: 25, surveyId: '3249416152T20050430' });
  westernBarracks(k, FOOTPRINTS);
  rhenishChurch(k, FOOTPRINTS);
  // The station entrance faces the tramway. Its return runs up Western
  // Street, between the sloping footway and the Queen's Road pavement.
  k.at(162.5, 4.4 + KERB, -238.3, Math.PI + 0.18, () => {
    westernPoliceStation(k);
    const [x, , z] = k.world(1.9, 0, 1.3);
    FOOTPRINTS.push({ x, z, ry: 0.18, w: 23.8, d: 15.1, h: 22, surveyId: '3252016543T20050430' });
  });
  westwood(k, FOOTPRINTS);
  yipCheong(k, FOOTPRINTS);
  kiLingLane(k);
  // The two market sites meet the uphill crossing at Second Street.
  reserve(284, 292.7, -212.7, -204.2);
  reserve(250, 263.7, -193.2, -180.3);
  reserve(278.5, 292.68, -166.25, -162.54);
  centreMarkets(k, FOOTPRINTS);
  // Both faces of MTR station block 3265216387T20150331 are permanent.
  reserve(235.4, 248.4, -193.1, -180.5);
  marketStation(k, FOOTPRINTS);
  expand(k, FOOTPRINTS, claim);
  for (const id of ['HIL', 'WAT', 'WES', 'CEN', 'SMI', 'PKF'])
    front(road(id), [-1, 1], (_x, z) => (z < -182 ? 'low' : 'slope'));
  front(road('THI'), [-1, 1], () => 'slope');
  front(road('UD'), [-1], (x, z) => (x > 225 && z > -40 ? 'lux' : null));
  // infill towers up the slope
  for (let z = -172; z < -84; z += 8)
    for (let x = -480; x < 480; x += 7) {
      if (x > 30 && x < 142 && z > -128) continue;
      if (r.chance(0.25)) continue;
      const w = r.range(16, 21),
        d = r.range(16, 20);
      // The return behind Queen's Road West narrows at Whitty Street.
      // Keep the block on its terrace, clear of the uphill pavement.
      const narrow = x === -81 && z === -172;
      const side = narrow ? 13 : d;
      if (roadsNear(x, z, 16, true).length || !claim(x, z, 0, (narrow ? side : w) + 3, side + 3)) continue;
      const y = groundY(x, z);
      put(x, z, r.chance(0.5) ? 0 : Math.PI / 2, side, side, y, () => tower(k, r, side, side, r.int(12, 32), 0, true));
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
  placeCopyShop();
  infill(k);
  // The survey and the deep blocks above leave plots along the streets. Narrow, shallow houses close them, on a
  // generator of their own so that nothing built before moves.
  const own = rng(1857);
  for (const w of [18, 13, 9, 6])
    for (const d of [14, 10, 7, 4.5])
      for (const back of [0.15, 1.2, 2.4])
        for (const q of ROADS) {
          if (q.elevated) continue;
          for (const side of [-1, 1])
            for (let i = 4; i < q.n - 4; i++) {
              // the campus and the hill above it stay open
              if (q.z[i] < -300 || q.z[i] > -50) continue;
              const off = side * (verge(q) + back + d / 2),
                x = q.x[i] - q.tz[i] * off,
                z = q.z[i] + q.tx[i] * off,
                ry = Math.atan2(q.tz[i] * side, -q.tx[i] * side);
              const [c, n] = [Math.cos(ry), Math.sin(ry)];
              // the middle first: most of the street is built on by now
              const open = [0, -0.5, 0.5].every((u) =>
                [0, -0.5, 0.5].every((v) => {
                  const [px, pz] = [x + u * w * c + v * d * n, z - u * w * n + v * d * c];
                  return isFree(px, pz) && clearOfStory(px, pz);
                }),
              );
              if (!open || besideBank(x, z, ry, w, d) || !claim(x, z, ry, w, d)) continue;
              const half = Math.ceil(w / 4);
              const y = Math.min(...q.y.slice(Math.max(0, i - half), i + half + 1)) + KERB;
              put(x, z, ry, w, d, y, () => {
                // there are only so many real shops, and the two shopping streets come first
                if (q.id === 'DVR' || q.id === 'QRW')
                  return d < 10 || own.chance(0.6) ? tongLau(k, own, w, d) : slab(k, own, w, d, own.int(8, 16));
                const storeys = own.int(5, d < 10 ? 9 : 16);
                const surveyId = `${own.int(0, 9999)}`;
                return draw(k, { surveyId, x, z, ry, w, d, h: storeys * 3.1, storeys, high: 0, low: 0 });
              });
            }
        }
  dressShopfronts(k);
  // pedestrian rails, bus shelters and the litter of street life on the flat streets
  const rail = metal('#8b9691', 0.45, 0.7);
  for (const id of ['DVR', 'CRW', 'QRW']) {
    const q = road(id);
    for (const s of [-1, 1])
      for (let i = 6; i < q.n - 8; i += 1) {
        const o = s * (q.hw + 0.3),
          x = q.x[i] - q.tz[i] * o,
          z = q.z[i] + q.tx[i] * o;
        if (id === 'DVR' && s < 0 && inDepotMouth(x)) continue;
        // Drop the rail across the mouth of the ramp onto Connaught Road.
        if (id === 'CRW' && roadsNear(x, z, 8, true).some((n) => n.y - q.y[i] < 4 && n.d < n.road.hw + 1.5)) continue;
        // Leave an opening in the kerb rail in front of each tram platform, so boarding does not fence anyone in.
        if (
          id === 'DVR' &&
          TRAM_STOPS.some((stop) => Math.abs(i - (stop.s + (stop.along ?? TRAM_PLATFORM_AHEAD))) <= 2)
        )
          continue;
        if (Math.sin(i * 0.11 + s) < 0.2 || roadsNear(x, z, 22).some((n) => n.road !== q && n.d < n.road.hw + 9))
          continue;
        k.at(x, q.y[i] + KERB, z, Math.atan2(-q.tz[i], q.tx[i]), () => {
          standFence(k, (t) => {
            t.box(rail, 0, 1.0, 0, 2, 0.05, 0.05);
            t.box(rail, 0, 0.18, 0, 2, 0.04, 0.04);
            if (detail > 0) for (let b = -0.9; b < 1; b += 0.3) t.box(rail, b, 0.2, 0, 0.025, 0.8, 0.025, 'tb');
            t.box(rail, -1, 0, 0, 0.07, 1.08, 0.07);
          });
        });
      }
  }
  k.ground = undefined;
}
