/**
 * What makes a street look used: litter in the gutter, chewing gum on the pavement, patches on the road, rubbish bags
 * put out by the bins and shop walls, and cigarette ends where people stand and smoke. None of it is solid.
 */
import { CylinderGeometry, IcosahedronGeometry, Matrix4 } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style, type V3 } from '../../core/geometry/geometry-builder';
import { rng, type Rng } from '../../core/rng';
import { clearance } from '../../logic/footprint';
import { paint } from '../buildings/arch';
import { FOOTPRINTS, type Footprint } from '../buildings/city';
import { closed, KERB, road, roadsNear, STEP, verge, type Road } from '../layout';
import { beside, inDepotMouth } from './beside';
import { binSpots } from './bins';
import { shelters } from './furniture';

/** Samples between two heaps in the gutter. The campus, its drive and Bonham Road along its front are kept clean. */
const DIRTY: Record<string, number> = {
  CRW: 3,
  DVR: 3,
  QRW: 3,
  HIL: 2,
  WAT: 2,
  WES: 2,
  CEN: 2,
  THI: 2,
  SMI: 2,
  PKF: 2,
};

export interface SmokingSpot {
  x: number;
  y: number;
  z: number;
  /** Which way whoever stands there looks. */
  heading: number;
}
/** Where people stand to smoke: round the ashtray on a bin, or by a wall out in the open. Filled by `buildLitter`. */
export const SMOKING: SmokingSpot[] = [];

const decal = (c: string): Style => ({ mat: 'decal', c: hex(c), a: [0, 0, 0, 0] });
const matte = (c: string) => paint(c, 0.9, 0);
const PATCH = decal('#26272a');
const GUM = matte('#1d1b19');
const BUTTS = [matte('#c99a5b'), matte('#d9d5c8')];
const PAPER = ['#d8d5ca', '#c9c4b2', '#e3d27a', '#d99aa0'].map(matte);
const PACKETS = ['#cfd8e6', '#b9382c', '#2f6f52', '#e8e4d8'].map(matte);
const CARD = matte('#7a5c3a');
const BAGS = [paint('#17191c', 0.35, 0), paint('#17191c', 0.35, 0), paint('#c9c7bd', 0.45, 0)];
const bag = new IcosahedronGeometry(0.21, 1);
const can = new CylinderGeometry(0.033, 0.033, 0.12, 6).rotateZ(Math.PI / 2);

/** A point on a road: `s` samples along it, fractions and all, `off` metres to its side, on whatever is paved there. */
function ground(r: Road, s: number, off: number, up: number): V3 {
  const i = Math.max(0, Math.min(r.n - 2, Math.floor(s)));
  const high = Math.abs(off) <= r.hw ? 0 : Math.abs(off) <= verge(r) ? KERB : KERB - 0.045;
  const [a, b] = [beside(r, i, off, high + up), beside(r, i + 1, off, high + up)];
  return [a[0] + (b[0] - a[0]) * (s - i), a[1] + (b[1] - a[1]) * (s - i), a[2] + (b[2] - a[2]) * (s - i)];
}

/** The buildings near where things are being dropped. A bend can take a pavement into one. */
let houses: readonly Footprint[] = [];
const housesNear = (x: number, z: number) =>
  FOOTPRINTS.filter((h) => Math.hypot(h.x - x, h.z - z) < Math.hypot(h.w, h.d) / 2 + 8);
const walled = ([x, , z]: V3) => houses.some((h) => clearance(h, x, z) < 0.25);

/** Something flat, `w` across and `l` along, turned by `turn`, lying on the slope of the road. */
function flat(
  k: GeometryBuilder,
  st: Style,
  r: Road,
  s: number,
  off: number,
  w: number,
  l: number,
  turn = 0,
  up = 0.016,
) {
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const corner = (x: number, z: number) => ground(r, s + (x * n + z * c) / STEP, off + x * c - z * n, up);
  if (walled(ground(r, s, off, up))) return;
  const corners: [V3, V3, V3, V3] = [
    corner(-w / 2, -l / 2),
    corner(w / 2, -l / 2),
    corner(w / 2, l / 2),
    corner(-w / 2, l / 2),
  ];
  if ((w > 0.3 || l > 0.3) && corners.some(walled)) return;
  // A downhill camera can see the underside of a mark across a sharp
  // change in grade. Keep these small stains on continuous paving.
  if (st === GUM) {
    const ys = corners.map((p) => p[1]);
    if (Math.max(...ys) - Math.min(...ys) > 0.04) return;
  }
  // nor may a sheet bridge a bend in the paving, or its middle touches the ground
  const middle = corners.reduce((sum, p) => sum + p[1], 0) / 4;
  if (Math.abs(middle - ground(r, s, off, up)[1]) > 0.004) return;
  k.quad(st, ...corners);
}

/** One thing dropped: paper, a leaflet, a can, a drink carton or a tissue pack. */
function drop(k: GeometryBuilder, d: Rng, r: Road, s: number, off: number) {
  const kind = d.int(0, 5);
  if (kind < 3) {
    flat(k, d.pick(PAPER), r, s, off, d.range(0.13, 0.24), d.range(0.16, 0.3), d.range(0, 3.1), d.range(0.015, 0.02));
    return;
  }
  const [x, y, z] = ground(r, s, off, 0);
  if (walled([x, y, z])) return;
  k.at(x, y, z, d.range(0, 6.3), () => {
    if (kind === 3) k.add(d.pick(PACKETS), can, new Matrix4().makeTranslation(0, 0.033, 0));
    else if (kind === 4) k.box(d.pick(PACKETS), 0, 0, 0, 0.16, 0.055, 0.07, 'b');
    else k.box(PAPER[0], 0, 0, 0, 0.11, 0.028, 0.065, 'b');
  });
}

function butts(k: GeometryBuilder, d: Rng, r: Road, s: number, off: number, many: number) {
  for (let i = 0; i < many; i++) {
    const at = off + d.range(-0.4, 0.4);
    flat(k, d.pick(BUTTS), r, s + d.range(-0.25, 0.25), at, 0.025, 0.085, d.range(0, 3.1), 0.014);
  }
}

/** Rubbish bags put out for the night, with a flattened carton beside them. */
function bags(k: GeometryBuilder, d: Rng, r: Road, s: number, off: number) {
  const many = d.int(2, 3);
  for (let i = 0; i < many; i++) {
    const [x, y, z] = ground(r, s + (i - 1) * 0.15, off + d.range(-0.04, 0.04), 0);
    if (walled([x, y, z])) continue;
    const [wide, high] = [d.range(0.8, 1.15), d.range(0.7, 1)];
    k.at(x, y, z, d.range(0, 6.3), () => {
      const wrapper = d.pick(BAGS);
      // Keep the same random sequence even at a shop with sacks out on the pavement.
      if (houses.some((h) => clearance(h, x, z) < 1.25)) return;
      k.add(wrapper, bag, new Matrix4().makeScale(wide, high, wide).setPosition(0, 0.17 * high, 0));
    });
  }
  flat(k, CARD, r, s + d.range(0.3, 0.45), off, 0.45, 0.6, d.range(-0.3, 0.3), 0.022);
}

/** Whether a place is clear of crossings, closures and the tram depot's gate. */
function open(r: Road, x: number, z: number) {
  return (
    closed(x, z) < -3 &&
    !(r.id === 'DVR' && inDepotMouth(x, 3)) &&
    roadsNear(x, z, 22).every((n) => n.road === r || n.d > verge(n.road) + 2.5)
  );
}
const clearOfStops = (x: number, z: number) => shelters.every(([sx, sz]) => Math.hypot(sx - x, sz - z) > 9);
const heading = (r: Road, i: number, side: number) => Math.atan2(r.tz[i] * side, -r.tx[i] * side);

/** How far to the side of a street the first wall stands, if one does within reach of the pavement. */
function wall(r: Road, i: number, side: number) {
  const [mx, , mz] = beside(r, i, side * verge(r));
  const walls = FOOTPRINTS.filter((h) => Math.hypot(h.x - mx, h.z - mz) < Math.hypot(h.w, h.d) / 2 + 4);
  for (let off = r.hw + 1.6; off < verge(r) + 2.1; off += 0.1) {
    const [x, , z] = beside(r, i, side * off);
    if (walls.some((h) => clearance(h, x, z) < 0.42)) return off;
  }
  return null;
}

/** Everything round one litter bin: two places to stand and smoke, the ends on the ground, and perhaps bags. */
function roundBin(k: GeometryBuilder, d: Rng, x: number, z: number) {
  const [near] = roadsNear(x, z, 12);
  if (!near || !(near.road.id in DIRTY)) return;
  const { road: r, i, side } = near;
  houses = housesNear(x, z);
  const s = i + ((x - r.x[i]) * r.tx[i] + (z - r.z[i]) * r.tz[i]) / STEP;
  const off = Math.abs(near.across);
  butts(k, d, r, s, side * off, 14);
  if (d.chance(0.6)) bags(k, d, r, s - 0.34, side * (off + 0.05));
  for (let n = 0; n < 4; n++) drop(k, d, r, s + d.range(-0.5, 0.5), side * (off + d.range(-0.6, 0.6)));
  if (!clearOfStops(x, z)) return;
  for (const [along, aside] of [
    [0.38, 0.3],
    [0.05, 0.75],
  ]) {
    const [px, py, pz] = ground(r, s + along, side * (off + aside), 0);
    if (walled([px, py, pz]) || !clearOfStops(px, pz)) continue;
    SMOKING.push({ x: px, y: py, z: pz, heading: Math.atan2(x - px, z - pz) });
  }
}

/** Runs after the city and the kerbs, so it knows where the walls and the bins are. */
export function buildLitter(k: GeometryBuilder) {
  SMOKING.length = 0;
  const d = rng(1975);
  for (const [id, gap] of Object.entries(DIRTY)) {
    const r = road(id);
    for (const side of [-1, 1])
      for (let i = 3; i < r.n - 4; i++) {
        const [x, , z] = beside(r, i, side * r.hw);
        if (!open(r, x, z)) continue;
        houses = housesNear(x, z);
        const walk = () => side * d.range(r.hw + 0.25, verge(r) - 0.15);
        for (let n = d.int(0, 2); n > 0; n--) {
          const size = d.range(0.06, 0.11);
          flat(k, GUM, r, i + d(), walk(), size, size, d(), 0.014);
        }
        if ((i + side) % gap === 0) {
          const s = i + d();
          for (let n = d.int(2, 5); n > 0; n--)
            drop(k, d, r, s + d.range(-0.4, 0.4), side * (r.hw - d.range(0.1, 0.5)));
          if (d.chance(0.5)) drop(k, d, r, i + d(), walk());
        }
        if (d.chance(0.035))
          flat(k, PATCH, r, i, side * d.range(1.2, r.hw - 1), d.range(0.9, 1.7), d.range(1.5, 3.6), 0, 0.01);
        if (i % 5 !== 2) continue;
        const off = wall(r, i, side);
        if (off === null) continue;
        const at = side * (off - 0.1);
        const [wx, wy, wz] = ground(r, i, at, 0);
        // they lie a little further on, where the wall may have ended
        if (d.chance(0.45) && wall(r, i + 1, side) !== null) bags(k, d, r, i + 0.8, at);
        if (walled([wx, wy, wz]) || !clearOfStops(wx, wz) || !d.chance(0.5)) continue;
        butts(k, d, r, i, at, 9);
        SMOKING.push({ x: wx, y: wy, z: wz, heading: heading(r, i, side) });
      }
  }
  for (const { x, z } of binSpots()) roundBin(k, d, x, z);
}
