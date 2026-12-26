/**
 * Des Voeux Road West at Western Street, seen from the tram (+Z).
 * Lands footprints 3249016586T20050430, 3252816597T20050430 and
 * 3250916593P20060312. Two joined crosses and one splayed corner.
 * Colours, bay rhythm and service galleries from the October 2025 view:
 * https://commons.wikimedia.org/wiki/File:HK_SYP_西營盤_Sai_Ying_Pun_德輔道西_Des_Voeux_Road_West_n_Western_Street_均益大廈三期_Kwan_Yick_Building_Three_pink_facade_October_2025_R12S_01.jpg
 */
import { ExtrudeGeometry, Shape } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { rng, type Rng } from '../../core/rng';
import { addLight } from '../atmosphere/lightmap';
import { solid, triFan, triQuad } from '../colliders';
import { fac, metal } from './facade';
import { bays } from './shopfronts';
import { HORIZONTAL, signUV } from './signs';

const BASE = 10.7,
  FLOORS = 24,
  HALF = 3.08;
const wall = (tone: string): Style => ({ mat: 'concrete', c: hex(tone) });
const pink = hex('#e7c2bc'),
  rose = wall('#c78f89'),
  stone = wall('#eaded0'),
  sill = metal('#efd5ca', 0.95, 0.05);
const pipe = metal('#935e52'),
  aluminium = metal('#d5dad6'),
  shade = metal('#3d4041');
const laundry = ['#f7efe6', '#c6daef', '#3f5360', '#b6403a'].map((c) => metal(c, 1, 0));

function condenser(k: GeometryBuilder, x: number, y: number) {
  k.box(aluminium, x, y, 0.16, 0.68, 0.42, 0.32, 'n');
  k.box(shade, x + 0.06, y + 0.055, 0.325, 0.48, 0.31, 0.02, 'tbenw');
}

/** The three stacks on the end wall have a tiny central window.
 * The return walls have two stacks and a dark pipe well between them.
 */
function elevation(k: GeometryBuilder, r: Rng, width: number, height: number, end = false) {
  const gap = end ? 1.28 : 0.9;
  const half = width / 2;
  const cell = (width - gap) / 2;
  const floor = height / FLOORS;
  const windowBand = (x: number, w: number, span: number, service: boolean) => {
    const face = fac(service ? hex('#af7469') : pink, r(), 0.58, 0, w, floor, span, service ? 1.05 : 1.48);
    const a = x - w / 2,
      b = x + w / 2;
    k.quad(face, [a, 0, 0], [b, 0, 0], [b, height, 0], [a, height, 0], [0, 0, w, height]);
  };
  windowBand(0, gap, end ? 0.64 : 0.49, !end);
  for (const side of [-1, 1]) {
    const x = (side * (cell + gap)) / 2;
    windowBand(x, cell, cell - 0.32, false);
    k.box(rose, side * (half - 0.08), 0, 0.058, 0.16, height, 0.12, 'nb');
    if (!end) {
      k.box(rose, side * (gap / 2 + 0.05), 0, 0.08, 0.11, height, 0.17, 'nb');
      k.box(pipe, side * (gap / 2 - 0.09), 0, 0.11, 0.072, height, 0.075, 'nb');
    }
    for (let i = 0; i < FLOORS; i++) {
      const y = floor * (i + 0.55) - 0.74;
      // Two faces per drip moulding. The inset windows themselves come from
      // the shared residential shader on both rendering tiers.
      const a = x - cell / 2 + 0.1,
        b = x + cell / 2 - 0.1;
      k.quad(sill, [a, y, 0.115], [b, y, 0.115], [b, y + 0.065, 0.115], [a, y + 0.065, 0.115]);
      k.quad(sill, [a, y + 0.065, 0.115], [b, y + 0.065, 0.115], [b, y + 0.065, 0], [a, y + 0.065, 0]);
      if (r.chance(i < 10 ? 0.52 : 0.28)) condenser(k, x - side * (cell / 2 - 0.55), y + 0.13);
      if (i < 14 && r.chance(0.1)) {
        k.box(shade, x, y + 0.25, 0.44, 1.32, 0.055, 0.05);
        for (const offset of [-0.59, 0.59]) k.box(shade, x + offset, y + 0.25, 0.22, 0.045, 0.05, 0.44, 'n');
        for (const offset of [-0.3, 0.27]) {
          const length = r.range(0.38, 0.74);
          k.box(r.pick(laundry), x + offset, y + 0.29 - length, 0.44, 0.46, length, 0.06);
        }
      }
    }
  }
  k.box(rose, 0, height, 0, width, 0.68, 0.18);
  solid(k, 0, height, 0, width, 0.68, 0.18);
}

function tower(k: GeometryBuilder, side: number, r: Rng) {
  const height = side < 0 ? 66.6 : 66;
  const halfWidth = 9.2;
  const slab = (x: number, z: number, w: number, d: number) => {
    k.box(rose, x, 0, z, w, height, d, 'bnsew');
    // The thinner service strips drop out at distance. Keep the interior opaque.
    k.box(rose, x, 0, z, w - 0.1, height, d - 0.1, 'tb');
    solid(k, x, 0, z, w, height, d);
  };
  slab(0, 0, 2 * halfWidth, 2 * HALF);
  // The inner tips of blocks A and B are party walls, with no openings.
  k.at(side * halfWidth, 0, 0, (side * Math.PI) / 2, () => elevation(k, r, 2 * HALF, height, true));
  for (const direction of [-1, 1]) {
    k.at(0, 0, 0, direction > 0 ? 0 : Math.PI, () => {
      const depth = 10.35;
      const wing = depth - HALF;
      slab(0, HALF + wing / 2, 2 * HALF, wing);
      k.at(0, 0, depth, 0, () => elevation(k, r, 2 * HALF, height, true));
      const length = halfWidth - HALF;
      for (const sign of [-1, 1]) {
        k.at(sign * HALF, 0, HALF + wing / 2, (sign * Math.PI) / 2, () => elevation(k, r, wing, height));
        k.at(sign * (HALF + length / 2), 0, HALF, 0, () => elevation(k, r, length, height));
      }
    });
  }
  // Block A rises a little above the adjoining roof on B.
  if (side < 0) k.box(rose, halfWidth - 0.05, height - 0.6, 0, 0.1, 0.6, 2 * HALF, 'tbnws');
  const cabin = wall('#d3a19b');
  k.box(cabin, 0, height, 0, 5.2, 2.86, 4.8, 'b');
  solid(k, 0, height, 0, 5.2, 3, 4.8);
  k.box(aluminium, 0, height + 2.86, 0, 5.46, 0.14, 5.1);
  for (const x of [-2, 2]) k.box(pipe, x, height + 3, 0, 0.075, 1.4, 0.075);
}

/** The chamfer faces the tram stop. Carry the walkable roof and its
 * collision right up to this diagonal instead of using a square proxy.
 */
function podium(k: GeometryBuilder) {
  const front = 11.3,
    east = 20.7,
    corner = 6.2;
  const plan = [
    [-east, front],
    [east - corner, front],
    [east, front - corner],
    [east, -12.3],
    [-east, -12.3],
  ];
  const floor = -2;
  const outline = new Shape();
  outline.moveTo(-east, -front);
  for (const [x, z] of plan.slice(1)) outline.lineTo(x, -z);
  outline.closePath();
  const body = new ExtrudeGeometry(outline, { depth: BASE - floor, bevelEnabled: false });
  k.add(wall('#c0aca0'), body.rotateX(-Math.PI / 2).translate(0, floor, 0));
  triFan(plan.map(([x, z]) => k.world(x, BASE, z)));
  for (const [i, [x, z]] of plan.entries()) {
    const [u, v] = plan[(i + 1) % plan.length];
    triQuad(k.world(x, floor, z), k.world(u, floor, v), k.world(u, BASE, v), k.world(x, BASE, z));
    const w = Math.hypot(u - x, v - z);
    k.at((x + u) / 2, 0, (z + v) / 2, Math.atan2(z - v, u - x), () => {
      const street = i === 0 || i === 1;
      if (street) {
        const n = i === 0 ? 7 : 1;
        const width = (w - 0.65) / n;
        const ry = Math.atan2(k.m.elements[8], k.m.elements[10]);
        for (let j = 0; j < n; j++) {
          const [bx, by, bz] = k.world((j - (n - 1) / 2) * width, 0, 0.055);
          bays.push({ road: 'DVR', side: -1, at: bx, x: bx, y: by, z: bz, ry, width, paint: '#ded6c6' });
        }
        for (const a of [-1, 1]) {
          k.box(stone, a * (w / 2 - 0.16), 0, 0.14, 0.32, 6.55, 0.32, 'n');
          solid(k, a * (w / 2 - 0.16), 0, 0.14, 0.32, 6.55, 0.32);
        }
        k.box(wall('#a48c80'), 0, 4.45, 0.035, w - 0.65, 2.08, 0.08, 'n');
        const fittings = rng(i + 152);
        for (let a = 1; a < w - 0.75; a += fittings.range(1.15, 2.2)) {
          const offset = a - w / 2;
          condenser(k, offset, fittings.range(4.67, 5.01));
          if (fittings.chance(0.52)) condenser(k, offset + fittings.range(-0.22, 0.29), fittings.range(5.6, 5.97));
        }
        k.box(aluminium, 0, 6.54, 0.54, w, 1.23, 1.1, 'n');
        solid(k, 0, 6.54, 0.54, w, 1.23, 1.1);
        k.box(shade, 0, 6.45, 0.56, w, 0.09, 1.06, 'n');
        const [lx, , lz] = k.world(0, 0, 1);
        addLight(lx, lz, 6, '#ffdfb3', 0.34);
      } else {
        if (i === 2) {
          k.box(aluminium, -w / 2 + 1.4, 6.54, 0.54, 2.8, 1.23, 1.1, 'n');
          solid(k, -w / 2 + 1.4, 6.54, 0.54, 2.8, 1.23, 1.1);
          k.box(stone, -w / 2 + 0.24, 0, 0.18, 0.48, 6.54, 0.41, 'n');
          solid(k, -w / 2 + 0.24, 0, 0.18, 0.48, 6.54, 0.41);
        }
        const n = Math.floor(w / 3);
        for (let j = 0; j < n; j++) {
          k.box(shade, ((j - (n - 1) / 2) * w) / n, 0.12, 0.04, w / n - 0.3, 3.42, 0.1, 'n');
        }
        k.box(rose, 0, 3.68, 0.12, w, 0.85, 0.26, 'n');
      }
      const band = fac(hex('#bdafa3'), 0.7, 0.66, 1, w / Math.round(w / 2.7), 2.8, 2.15, 1.54);
      k.box(band, 0, 7.8, 0.05, w, 2.8, 0.11, 'tbenw');
      k.box(stone, 0, 10.55, 0.07, w, 0.15, 0.16, 'n');
      if (i === 0) {
        const plate = HORIZONTAL.findIndex((s) => s.zh === '均益大廈第三期');
        if (plate >= 0) {
          k.box(shade, 0, 8.05, 0.19, 9.4, 2.38, 0.2, 'n');
          k.quad(
            { mat: 'sign', a: [0, 0, 0.55, 0] },
            [-4.6, 8.1, 0.31],
            [4.6, 8.1, 0.31],
            [4.6, 10.4, 0.31],
            [-4.6, 10.4, 0.31],
            signUV('h', plate),
          );
        }
      }
    });
  }
}

export function kwanYick(k: GeometryBuilder) {
  podium(k);
  const r = rng(273);
  for (const side of [-1, 1]) k.at(side * 9.2, BASE, 0, 0, () => tower(k, side, r));
}
