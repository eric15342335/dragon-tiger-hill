import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
/** Vehicle catalogue. Bodies are bevelled extrusions of a side profile, then tapered and crowned like pressed steel. */
import {
  BufferGeometry,
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Shape,
  SphereGeometry,
  Vector2,
} from 'three/webgpu';

import carAsset from '../../assets/car.json';
import { unpack } from '../../core/geometry/baked';
import { GeometryBuilder, hex, type Style, type V3 } from '../../core/geometry/geometry-builder';
import { simplify } from '../../core/geometry/lod';
import { RIDES } from '../../logic/records';
import { cabin, type Cabin, cut, lid, steering } from './cabin';
import { beam, body, CHROME, DRIVER_SEAT, GLASS, HEAD, PANE, PLATE_F, PLATE_R, sweep, TAIL, TRIM } from './coachwork';
import { minibus } from './minibus-model';
import { TAXI, taxi } from './taxi-model';
import type { WheelDesign } from './wheel-factory';

export const KINDS = RIDES;
export type Kind = (typeof KINDS)[number];
interface Wheel {
  x: number;
  y: number;
  z: number;
  r: number;
  w: number;
}
export interface VehicleModel {
  geometry: BufferGeometry;
  /** Windows that are drawn see-through. The others are painted on the body. */
  glass?: BufferGeometry;
  /** The body with those windows painted on as well, for when nobody can see in. */
  shut?: BufferGeometry;
  wheels: Wheel[];
  tyres: WheelDesign;
  /** Half extents of the collision box and its centre height. */
  half: V3;
  centre: number;
  /** Where the driver's hips go, on the right, and how far the seat leans back beyond that of a saloon, in radians. */
  seat: V3;
  recline?: number;
  name: string;
  zh: string;
  mass: number;
  /** Engine force, top speed (m/s) and tyre grip. */
  power: number;
  top: number;
  grip: number;
}

const AMBER = body('#ff9a1f', 0.3, 0, 0.8, 4);
const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
const axles = (zs: readonly number[], x: number, r: number, w: number): Wheel[] =>
  zs.flatMap((z) => [-1, 1].map((s): Wheel => ({ x: s * x, y: r, z, r, w })));

/** Extrudes a (z, y) side profile across the width and shapes it: nose taper and tumblehome. */
function hull(
  profile: [number, number][],
  width: number,
  nose: number,
  tumble: number,
  from: number,
  bevel = 0.07,
): BufferGeometry {
  const shape = new Shape(profile.map(([z, y]) => new Vector2(z, y)));
  const g = new ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    steps: 6,
    bevelEnabled: true,
    bevelSize: bevel * 0.8,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 10,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  const p = g.attributes['position'];
  let [lo, hi] = [0, 0];
  const [front, rear] = [Math.max(...profile.map(([z]) => z)), Math.min(...profile.map(([z]) => z))];
  for (let i = 0; i < p.count; i++) {
    lo = Math.min(lo, p.getZ(i));
    hi = Math.max(hi, p.getZ(i));
  }
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    // the bevel grows the outline, so pull the ends back to the length that was asked for
    const z = p.getZ(i) * (p.getZ(i) > 0 ? front / hi : rear / lo);
    const t = Math.min(1, Math.abs(x) / (width / 2));
    const end = z > 0 ? z / front : z / rear;
    p.setZ(i, z - Math.sign(z) * nose * t * t * Math.max(0, end - 0.55) * 2.2);
    p.setX(i, x * (1 - Math.max(0, y - from) * tumble));
  }
  return toCreasedNormals(g, 0.55);
}
/** Round wheel-arch cut into the lower edge of a profile. */
const arch = (z: number, y: number, r: number): [number, number][] =>
  Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI - (i / 10) * Math.PI;
    return [z + Math.cos(a) * r, Math.max(y, 0.34 + Math.sin(a) * r)];
  });
const finish = (k: GeometryBuilder) => k.geo('body', 0, 0).build();
/** Each renderer reads how much the glass hides and glows from an attribute of its own. */
const glazed = (g: BufferGeometry) => g.setAttribute('tag', g.getAttribute('aux'));
/** Builds a body twice: with windows to see through, and with painted ones for far away. */
function windowed(build: (k: GeometryBuilder, glass: GeometryBuilder | null) => void) {
  const [k, glass, far] = [new GeometryBuilder(0), new GeometryBuilder(0), new GeometryBuilder(0)];
  build(k, glass);
  build(far, null);
  return { geometry: finish(k), glass: glazed(glass.geo('glass', 0, 0).build()), shut: finish(far) };
}

interface CarSpec {
  L: number;
  W: number;
  hood: number;
  belt: number;
  roof: number;
  screen: [number, number];
  rear: [number, number];
  axle: [number, number];
  wheel: number;
  paint: string;
}
const car = (o: CarSpec, extra?: (k: GeometryBuilder) => void) => ({
  ...windowed((k, glass) => {
    carBody(k, glass, o);
    extra?.(k);
  }),
  wheels: axles(o.axle, o.W / 2 - 0.12, o.wheel, 0.2),
});
function carBody(k: GeometryBuilder, glass: GeometryBuilder | null, o: CarSpec) {
  const h = o.L / 2;
  const low = 0.26;
  const r = o.wheel + 0.07;
  const paint = body(o.paint, 0.26, 0.15);
  // how far the corners sweep back
  const nose = 0.24;
  const end = sweep(h, o.W, nose);
  const lower: [number, number][] = [
    [-h + 0.12, low],
    ...arch(o.axle[1], low, r),
    ...arch(o.axle[0], low, r),
    [h - 0.14, low],
    [h - 0.01, low + 0.16],
    [h - 0.02, o.hood - 0.2],
    [h - 0.16, o.hood - 0.04],
    [o.screen[0], o.belt - 0.02],
    [o.rear[1], o.belt],
    [-h + 0.12, o.belt - 0.03],
    [-h + 0.01, o.belt - 0.2],
    [-h, low + 0.2],
  ];
  const tub: Cabin = {
    wide: o.W / 2 - 0.1,
    floor: low + 0.03,
    sill: o.belt + 0.045,
    front: 0.96,
    rear: -0.98,
    dash: o.screen[0] - 0.18,
    shelf: o.rear[1] + 0.16,
    seat: DRIVER_SEAT,
  };
  const shell = hull(lower, o.W, nose, 0.05, 0.6);
  k.add(paint, glass ? cut(shell, lid(tub)) : shell);
  if (glass) cabin(k, tub);
  const cab: [number, number][] = [
    [o.screen[0], o.belt - 0.05],
    [o.screen[1], o.roof - 0.05],
    [o.rear[0], o.roof - 0.04],
    [o.rear[1], o.belt - 0.05],
  ];
  (glass ?? k).add(glass ? PANE : GLASS, hull(cab, o.W - 0.16, 0.04, 0.3, o.belt, 0.05));
  const w = (o.W - 0.16) * (1 - (o.roof - o.belt) * 0.3);
  k.add(
    paint,
    hull(
      [
        [o.screen[1] + 0.05, o.roof - 0.07],
        [o.screen[1] - 0.12, o.roof - 0.005],
        [o.rear[0] + 0.12, o.roof + 0.005],
        [o.rear[0] - 0.05, o.roof - 0.06],
      ],
      w + 0.05,
      0.02,
      0,
      9,
      0.04,
    ),
  );
  for (const s of [-1, 1]) {
    const [bx, tx] = [s * (o.W / 2 - 0.09), s * (w / 2)];
    beam(k, paint, [bx, o.belt - 0.03, o.screen[0]], [tx, o.roof - 0.04, o.screen[1]], 0.075);
    beam(k, paint, [bx, o.belt - 0.03, o.rear[1]], [tx, o.roof - 0.04, o.rear[0]], 0.11);
    const mid = (o.screen[1] + o.rear[0]) / 2;
    beam(k, TRIM, [bx + s * 0.005, o.belt - 0.03, mid], [tx, o.roof - 0.05, mid], 0.07);
    k.box(TRIM, s * (o.W / 2 + 0.005), low - 0.02, 0, 0.05, 0.1, o.axle[0] - o.axle[1] - r * 2);
    k.box(paint, s * (o.W / 2 + 0.09), o.belt + 0.02, o.screen[0] - 0.12, 0.2, 0.12, 0.1);
    k.box(CHROME, s * (o.W / 2 - 0.005), o.belt - 0.16, mid - 0.2, 0.03, 0.025, 0.16);
    for (const z of [mid, o.screen[0] - 0.06, o.rear[1] + 0.35])
      k.box(TRIM, s * (o.W / 2 - 0.008), low + 0.1, z, 0.012, o.belt - low - 0.16, 0.012);
    k.box(HEAD, s * (o.W / 2 - 0.33), o.hood - 0.27, end(o.W / 2 - 0.33) - 0.045, 0.34, 0.13, 0.14);
    k.box(AMBER, s * (o.W / 2 - 0.1), o.hood - 0.27, end(o.W / 2 - 0.1) - 0.05, 0.1, 0.13, 0.14);
    k.box(TAIL, s * (o.W / 2 - 0.26), o.belt - 0.31, -end(o.W / 2 - 0.26) + 0.045, 0.36, 0.16, 0.14);
  }
  k.box(TRIM, 0, o.hood - 0.28, h - 0.02, o.W * 0.46, 0.13, 0.06);
  // Hong Kong plates: white in front, yellow behind, seated on the bumpers
  k.box(PLATE_F, 0, low + 0.05, h + 0.062, 0.52, 0.12, 0.02);
  k.box(PLATE_R, 0, low + 0.24, -h - 0.022, 0.52, 0.13, 0.02);
  for (const s of [-1, 1]) {
    const strip: [number, number][] = [
      [s * (h - 0.22), low + 0.02],
      [s * (h + 0.055), low + 0.02],
      [s * (h + 0.055), low + 0.17],
      [s * (h - 0.22), low + 0.17],
    ];
    k.add(paint, hull(s > 0 ? strip : strip.toReversed(), o.W + 0.03, nose, 0, 9, 0.04));
  }
  for (const y of [0.25, 0.21, 0.17]) k.box(CHROME, 0, o.hood - y, h + 0.016, o.W * 0.44, 0.014, 0.012);
  k.box(TRIM, 0, o.belt - 0.02, -h + 0.52, o.W - 0.34, 0.012, 0.014);
  k.box(TRIM, 0, o.belt - 0.15, -h - 0.012, 0.3, 0.03, 0.02);
  k.box(TRIM, 0, low - 0.04, 0, o.W - 0.22, 0.06, o.L - 0.5);
}

interface BoxSpec {
  L: number;
  W: number;
  H: number;
  paint: string;
  band: string;
  axle: [number, number];
  wheel: number;
  decks: number;
  service: 'van' | 'ambulance' | 'bus' | 'tram';
}
/** The doors are on the nearside, which is the left: at the front of a bus, and at both ends of a tram. */
function entrances(k: GeometryBuilder, o: BoxSpec, low: number) {
  const h = o.L / 2;
  const x = o.W / 2;
  const tram = o.service === 'tram';
  const top = tram ? 2.06 : Math.min(2.28, o.H - 0.42);
  const door = (z: number, width: number) => {
    k.box(TRIM, x + 0.031, low, z, 0.025, top - low, width);
    for (const s of [-1, 1]) {
      k.box(GLASS, x + 0.05, low + 0.21, z + s * width * 0.24, 0.02, top - low - 0.34, width * 0.42);
      k.box(CHROME, x + 0.064, low + 0.25, z + s * 0.045, 0.016, top - low - 0.51, 0.02);
    }
  };
  if (o.service === 'bus') {
    // the frame of the destination board, a second door, and the cooling unit on the roof
    k.box(TRIM, 0, 2.11, h - 0.018, 2.2, 0.52, 0.12);
    door(h - 0.95, 0.91);
    door(0.45, 1.35);
    k.box(body('#dad6ca'), 0, o.H, -1.7, 1.98, 0.16, 3.7);
    for (let i = -3; i <= 3; i++) k.box(TRIM, 0, o.H + 0.16, -1.7 + i * 0.38, 1.52, 0.012, 0.14);
    return;
  }
  k.box(TRIM, 0, o.H - 0.43, h - 0.01, o.W * 0.72, 0.34, 0.108);
  for (const s of [1, -1]) door(s * (h - 0.99), 1);
}
/** The sliding side door, the split rear doors and their latch. */
function vanPanels(k: GeometryBuilder, o: BoxSpec) {
  const h = o.L / 2;
  for (const z of [-1.16, 0.95]) k.box(TRIM, o.W / 2 + 0.024, 0.57, z, 0.025, 1.39, 0.026);
  k.box(TRIM, o.W / 2 + 0.045, 1.08, 0.74, 0.038, 0.04, 0.21);
  k.box(TRIM, 0, 0.7, -h - 0.034, 0.03, 1.34, 0.035);
  k.box(CHROME, -0.13, 0.98, -h - 0.044, 0.2, 0.035, 0.03);
}
/** Reflective checks, a blue medical star on each side and flashing lamps visible from either end. */
function ambulance(k: GeometryBuilder, o: BoxSpec) {
  const red = body('#ff2418', 0.3, 0, 1, 2);
  const blue = body('#2a6bff', 0.3, 0, 1, 3);
  const yellow = body('#ffdc24', 0.4, 0, 0.35);
  const stripe = body(o.band, 0.4, 0, 0.3);
  const star = body('#1259b7', 0.35, 0, 0.3);
  k.box(TRIM, 0, o.H + 0.06, 1.54, 1.68, 0.08, 0.34);
  k.box(PLATE_F, 0, o.H + 0.14, 1.54, 0.45, 0.14, 0.3);
  for (const s of [-1, 1]) {
    const x = s * (o.W / 2 + 0.01);
    const lamp = s < 0 ? red : blue;
    k.box(lamp, s * 0.53, o.H + 0.14, 1.54, 0.6, 0.16, 0.32);
    k.box(lamp, s * 0.78, o.H - 0.24, -o.L / 2, 0.28, 0.16, 0.1);
    k.box(lamp, s * 0.34, 0.76, o.L / 2 + 0.04, 0.2, 0.09, 0.05);
    k.box(red, x, 2.23, 1.9, 0.045, 0.14, 0.38);
    k.box(blue, x, 2.23, -2.14, 0.045, 0.14, 0.38);
    k.box(stripe, x, 2.09, 0, 0.026, 0.1, o.L - 0.42);
    k.box(yellow, x, 0.78, 0, 0.024, 0.28, o.L - 0.32);
    for (let i = 0; i < 18; i++)
      k.box(stripe, x + s * 0.014, 0.78 + (i % 2) * 0.14, (i - 8.5) * 0.28, 0.012, 0.14, 0.28);
    for (const turn of [-1, 0, 1])
      k.add(star, new BoxGeometry(0.024, 0.76, 0.21).rotateX((turn * Math.PI) / 3), at(x, 1.6, -1.81));
    k.box(PLATE_F, x + s * 0.014, 1.33, -1.81, 0.012, 0.54, 0.05);
    k.box(yellow, s * 0.38, 0.68, -o.L / 2 - 0.02, 0.68, 0.22, 0.024);
  }
}
/** What only a tram has: window posts across both ends, one round headlight, a trolley pole and a bogie. */
function tramFittings(k: GeometryBuilder, o: BoxSpec, low: number, paint: Style) {
  const h = o.L / 2;
  for (const s of [-1, 1]) {
    // the board of the fleet number, below the destination
    k.box(TRIM, 0, 2.12, s * (h + 0.023), 0.46, 0.28, 0.025);
    for (const y of [1.29, 2.91])
      for (const x of [-0.43, 0.43]) k.box(paint, x, y, s * (h + 0.041), 0.065, 0.86, 0.025);
  }
  k.box(TRIM, 0, o.H, 0.4, 0.62, 0.11, 0.78);
  // the pole ends in a pickup at the height of the wire
  k.box(TRIM, 0, o.H + 1.46, -2.6, 0.31, 0.055, 0.1);
  const lamp = (s: Style, r: number, thick: number, z: number) =>
    k.add(
      s,
      new CylinderGeometry(r, r, thick, 16),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.92, h + z),
    );
  lamp(CHROME, 0.16, 0.1, 0.51);
  lamp(HEAD, 0.116, 0.015, 0.565);
  beam(k, TRIM, [0, o.H, 0.4], [0, o.H + 1.5, -2.6], 0.06);
  k.box(TRIM, 0, 0.12, 0, 1.5, 0.4, 3.4);
  for (const s of [-1, 1]) k.box(paint, 0, low + 0.1, s * (h + 0.25), o.W - 0.5, 0.9, 0.5);
}
/** Buses, vans and trams: rounded boxes with glazed decks. */
function coach(o: BoxSpec): { geometry: BufferGeometry; wheels: Wheel[] } {
  const k = new GeometryBuilder(0);
  const h = o.L / 2;
  const tram = o.service === 'tram';
  const low = tram ? 0.42 : 0.32;
  const paint = body(o.paint, 0.34, 0.05);
  const r = o.wheel + 0.08;
  const skirt: [number, number][] = tram
    ? [
        [-h, low],
        [h, low],
      ]
    : [[-h, low], ...arch(o.axle[1], low, r), ...arch(o.axle[0], low, r), [h, low]];
  k.add(
    paint,
    hull(
      [
        ...skirt,
        [h + 0.02, o.H * 0.4],
        [h - (tram ? 0.02 : 0.16), o.H - 0.1],
        [h - 0.3, o.H],
        [-h + 0.12, o.H],
        [-h, o.H - 0.12],
      ],
      o.W,
      0.12,
      0.012,
      1,
      0.1,
    ),
  );
  const end = sweep(h, o.W, 0.12);
  const deckH = (o.H - low) / o.decks;
  for (let d = 0; d < o.decks; d++) {
    const y = low + deckH * d + (d ? 0.62 : o.decks > 1 ? 0.92 : 1.02);
    const wh = d ? deckH - 0.98 : deckH - (o.decks > 1 ? 1.24 : 1.42);
    for (const s of [-1, 1]) {
      const n = Math.round(o.L / 1.35);
      for (let i = 0; i < n; i++) {
        if (o.service === 'ambulance' && i < n - 1) continue;
        const z = -h + 0.45 + ((o.L - 0.9) * (i + 0.5)) / n;
        k.box(GLASS, s * (o.W / 2 + 0.004), y, z, 0.03, wh, (o.L - 0.9) / n - 0.1);
        // only a bus or a tram has its lights on inside
        if (o.service === 'van') continue;
        k.box(
          body('#ffe2b0', 0.5, 0, 1.15, 0),
          s * (o.W / 2 + 0.012),
          y + wh * 0.7,
          z,
          0.02,
          wh * 0.16,
          (o.L - 0.9) / n - 0.24,
        );
      }
    }
    k.box(GLASS, 0, y - 0.05, h - 0.075, o.W - 0.3, wh + 0.1, 0.22);
    k.box(GLASS, 0, y, -h - 0.005, o.W - 0.6, wh, 0.05);
    k.box(body(o.band, 0.4), 0, low + deckH * d + (d ? 0.32 : 0.6), 0, o.W + 0.03, 0.16, o.L - 0.24);
  }

  if (o.service === 'van' || o.service === 'ambulance') vanPanels(k, o);
  else entrances(k, o, low);
  if (o.service === 'ambulance') ambulance(k, o);
  if (!tram) {
    for (let j = 0; j < 4; j++) k.box(TRIM, 0, 0.69 + j * 0.059, h + 0.018, 0.96 - j * 0.04, 0.035, 0.025);
    for (const side of [-1, 1]) k.box(TRIM, side * (o.W / 2 + 0.05), o.H * 0.55 + 0.28, h - 0.1, 0.39, 0.042, 0.06);
  }
  for (const s of [-1, 1]) {
    if (!tram) k.box(HEAD, s * (o.W / 2 - 0.34), low + 0.22, end(o.W / 2 - 0.34) - 0.02, 0.3, 0.2, 0.1);
    k.box(TAIL, s * (o.W / 2 - 0.24), low + 0.3, -end(o.W / 2 - 0.24) + 0.02, 0.18, 0.34, 0.1);
    if (!tram) k.box(TRIM, s * (o.W / 2 + 0.2), o.H * 0.55, h - 0.1, 0.16, 0.34, 0.08);
  }
  if (!tram) {
    k.box(PLATE_F, 0, low + 0.08, h + 0.012, 0.52, 0.12, 0.02);
    k.box(PLATE_R, 0, low + 0.12, -h - 0.012, 0.52, 0.13, 0.02);
  }
  k.box(TRIM, 0, low - 0.14, 0, o.W - 0.3, 0.2, o.L - 0.5);
  if (tram) tramFittings(k, o, low, paint);
  return { geometry: finish(k), wheels: axles(o.axle, tram ? 0.53 : o.W / 2 - 0.18, o.wheel, tram ? 0.1 : 0.26) };
}

/** One side of the front mudguard: an outline of (radius, x) swept over the top of the wheel. */
function guard(k: GeometryBuilder, s: Style, ...outline: [number, number][]) {
  const g = new LatheGeometry(
    outline.map(([r, x]) => new Vector2(r, x)),
    20,
    -2.65,
    2.3,
  );
  k.add(s, g.rotateZ(-Math.PI / 2), at(0, 0.28, 0.74));
}
function scooter(): { geometry: BufferGeometry; wheels: Wheel[] } {
  const k = new GeometryBuilder(0);
  const paint = body('#1f8f72', 0.28, 0.1);
  k.add(
    paint,
    hull(
      [
        [-0.72, 0.42],
        [-0.2, 0.3],
        [0.32, 0.3],
        [0.46, 0.5],
        [0.62, 0.98],
        [0.52, 1],
        [0.34, 0.5],
        [0.24, 0.38],
        [-0.12, 0.38],
        [-0.26, 0.74],
        [-0.78, 0.8],
      ],
      0.34,
      0.06,
      0.1,
      0.4,
      0.05,
    ),
  );
  k.box(TRIM, 0, 0.76, -0.42, 0.3, 0.1, 0.66);
  // the fork holds the wheel from both sides, and the guard follows the tyre
  beam(k, TRIM, [0, 0.6, 0.63], [0, 1.06, 0.5], 0.07);
  for (const s of [-1, 1]) {
    beam(k, CHROME, [s * 0.095, 0.27, 0.74], [s * 0.095, 0.64, 0.62], 0.035);
    beam(k, TRIM, [s * 0.095, 0.27, -0.62], [s * 0.095, 0.38, -0.24], 0.04);
  }
  k.box(TRIM, 0, 0.61, 0.62, 0.24, 0.05, 0.08);
  beam(k, TRIM, [-0.34, 1.08, 0.44], [0.34, 1.08, 0.44], 0.05);
  guard(k, paint, [0.29, -0.085], [0.315, -0.075], [0.328, -0.04], [0.328, 0.04], [0.315, 0.075], [0.29, 0.085]);
  guard(k, TRIM, [0.286, 0.08], [0.32, 0.04], [0.32, -0.04], [0.286, -0.08]);
  k.add(HEAD, new SphereGeometry(0.09, 10, 8), at(0, 0.92, 0.62));
  k.box(TAIL, 0, 0.7, -0.8, 0.18, 0.08, 0.05);
  k.box(TRIM, 0, 0.852, -0.85, 0.46, 0.056, 0.46);
  for (const x of [-0.115, 0.115]) beam(k, TRIM, [x, 0.64, -0.69], [x, 0.865, -1.02], 0.04);
  k.box(body('#e0a326', 0.5), 0, 0.9, -0.86, 0.5, 0.46, 0.48);
  k.box(body('#f4ecd9', 0.5), 0, 1.04, -0.86, 0.515, 0.16, 0.495);
  k.box(TRIM, 0, 0.49, -0.928, 0.24, 0.21, 0.035);
  beam(k, TRIM, [0, 0.7, -0.79], [0, 0.66, -0.926], 0.045);
  for (const s of [-1, 1]) beam(k, TRIM, [s * 0.26, 1.08, 0.44], [s * 0.36, 1.26, 0.46], 0.022);
  for (const s of [-1, 1])
    k.add(CHROME, new SphereGeometry(0.07, 8, 6), new Matrix4().makeScale(1, 1, 0.3).setPosition(s * 0.36, 1.26, 0.46));
  return {
    geometry: finish(k),
    wheels: [
      { x: 0, y: 0.27, z: 0.74, r: 0.27, w: 0.11 },
      { x: 0, y: 0.27, z: -0.62, r: 0.27, w: 0.12 },
    ],
  };
}

const SEDAN: CarSpec = {
  L: 4.62,
  W: 1.74,
  hood: 0.86,
  belt: 0.95,
  roof: 1.46,
  screen: [1.02, 0.36],
  rear: [-0.92, -1.5],
  axle: [1.36, -1.34],
  wheel: 0.31,
  paint: '#6d7478',
};

const box = (L: number, W: number, H: number): Pick<VehicleModel, 'half' | 'centre'> => ({
  half: [W / 2, (H - 0.45) / 2, L / 2],
  centre: (H - 0.45) / 2 + 0.45,
});

/** Bodywork and cabin apart, because together the many small parts inside would use up the triangles of the bodywork. */
function harbourGt(lite: boolean): { geometry: BufferGeometry; glass: BufferGeometry; shut: BufferGeometry } {
  const [paint, trim, glass] = [carAsset.paint, carAsset.trim, carAsset.glass].map(unpack);
  const parts = lite ? [simplify(paint, 0.27, 0.01), simplify(trim, 0.27, 0.04)] : [paint, trim];
  const k = new GeometryBuilder(0);
  steering(k, [-0.52, 0.65, 0.14], 0.35);
  const wheel = finish(k);
  for (const name of Object.keys(wheel.attributes)) if (!paint.hasAttribute(name)) wheel.deleteAttribute(name);
  parts.push(wheel);
  const dark = glass.clone();
  for (let i = 0; i < dark.getAttribute('position').count; i++) {
    dark.getAttribute('color').setXYZ(i, ...hex('#10181c'));
    dark.getAttribute('aux').setXYZW(i, 0.08, 0.1, 0, 0);
  }
  return { geometry: mergeGeometries(parts), glass: glazed(glass), shut: mergeGeometries([paint, trim, dark]) };
}

/** Every model, plus a lighter copy of each body for when it is far from the camera. */
export function createVehicleModels(lite: boolean): Record<Kind, VehicleModel & { far: BufferGeometry }> {
  const light = (m: VehicleModel) => {
    const shut = m.shut ?? m.geometry;
    const [tris, all] = [m.geometry, shut].map((g) => (g.index?.count ?? 0) / 3);
    return {
      ...m,
      geometry: lite && tris > 16_000 ? simplify(m.geometry, 16_000 / tris, 0.01) : m.geometry,
      far: all > 9000 ? simplify(shut, 9000 / all, 0.01) : simplify(shut, 0.68, 0.003),
    };
  };
  const saloon = {
    tyres: 'road' as const,
    half: [0.87, 0.5, 2.3] as V3,
    centre: 0.78,
    seat: DRIVER_SEAT,
    mass: 1350,
    grip: 2.1,
  };
  return {
    taxi: light({
      ...windowed(taxi),
      wheels: axles(TAXI.axle, TAXI.W / 2 - 0.12, TAXI.wheel, 0.2),
      ...saloon,
      name: 'Red Taxi',
      zh: '紅的',
      power: 7600,
      top: 36,
    }),
    sedan: light({
      ...car({ ...SEDAN, paint: '#8d979c' }),
      ...saloon,
      name: 'Private Car',
      zh: '私家車',
      power: 7900,
      top: 38,
    }),
    coupe: light({
      tyres: 'sport',
      ...harbourGt(lite),
      wheels: axles([-1.31, 1.49], 0.98, 0.38, 0.27),
      half: [1.02, 0.44, 2.2],
      centre: 0.72,
      seat: [-0.52, 0.27, -0.02],
      recline: 0.3,
      mass: 1250,
      name: 'Harbour GT',
      zh: '海港 GT',
      power: 13_500,
      top: 56,
      grip: 2.7,
    }),
    patrol: light({
      ...car({ ...SEDAN, paint: '#b9bfc0' }, (k) => {
        for (const s of [-1, 1]) {
          k.box(body('#1b4fb3', 0.35), s * 0.874, 0.58, -0.02, 0.012, 0.13, 3.7);
          k.box(body('#d23a22', 0.35), s * 0.874, 0.72, -0.02, 0.012, 0.05, 3.7);
        }
        k.box(TRIM, 0, 1.47, -0.2, 1.06, 0.06, 0.24);
        k.box(body('#ff2418', 0.3, 0, 1, 2), -0.3, 1.53, -0.2, 0.42, 0.11, 0.2);
        k.box(body('#2a6bff', 0.3, 0, 1, 3), 0.3, 1.53, -0.2, 0.42, 0.11, 0.2);
      }),
      ...saloon,
      name: 'Police Car',
      zh: '警車',
      power: 9800,
      top: 44,
      grip: 2.4,
    }),
    ambulance: light({
      tyres: 'lorry',
      ...coach({
        L: 5.4,
        W: 2,
        H: 2.48,
        paint: '#f8f6e9',
        band: '#e32619',
        axle: [1.74, -1.6],
        wheel: 0.36,
        decks: 1,
        service: 'ambulance',
      }),
      ...box(5.4, 2, 2.48),
      seat: [-0.45, 0.94, 1.36],
      mass: 2500,
      name: 'Ambulance',
      zh: '救護車',
      power: 13_500,
      top: 38,
      grip: 2.1,
    }),
    van: light({
      tyres: 'lorry',
      ...coach({
        L: 4.9,
        W: 1.9,
        H: 2.15,
        paint: '#b4b2aa',
        band: '#c9c6bc',
        axle: [1.55, -1.5],
        wheel: 0.33,
        decks: 1,
        service: 'van',
      }),
      ...box(4.9, 1.9, 2.15),
      seat: [-0.42, 0.9, 0.79],
      mass: 1900,
      name: 'White Van',
      zh: '白色 van 仔',
      power: 9800,
      top: 34,
      grip: 1.9,
    }),
    minibus: light({
      tyres: 'lorry',
      ...windowed(minibus),
      wheels: axles([2.05, -1.95], 0.845, 0.36, 0.26),
      ...box(6.6, 2.05, 2.65),
      seat: [-0.5, 1, 1.74],
      mass: 2600,
      name: 'Green Minibus',
      zh: '綠 van',
      power: 12_500,
      top: 34,
      grip: 2.1,
    }),
    bus: light({
      tyres: 'lorry',
      ...coach({
        L: 10.8,
        W: 2.5,
        H: 4.3,
        paint: '#bf9968',
        band: '#623a30',
        axle: [3.5, -3.1],
        wheel: 0.48,
        decks: 2,
        service: 'bus',
      }),
      ...box(10.8, 2.5, 4.3),
      seat: [-0.6, 0.9, 4.04],
      mass: 6800,
      name: 'Double-decker',
      zh: '雙層巴士',
      power: 30_000,
      top: 27,
      grip: 1.9,
    }),
    tram: light({
      tyres: 'rail',
      ...coach({
        L: 8.2,
        W: 1.98,
        H: 4.15,
        paint: '#17604a',
        band: '#e9d9a6',
        axle: [1.1, -1.1],
        wheel: 0.38,
        decks: 2,
        service: 'tram',
      }),
      ...box(8.2, 1.98, 4.15),
      seat: [-0.3, 0.9, 2.94],
      mass: 7200,
      name: 'Tram',
      zh: '電車',
      power: 20_000,
      top: 13,
      grip: 1.6,
    }),
    scooter: light({
      tyres: 'scooter',
      ...scooter(),
      half: [0.3, 0.34, 0.95],
      centre: 0.62,
      seat: [0, 0.12, -0.36],
      mass: 260,
      name: 'Delivery Scooter',
      zh: '外賣綿羊仔',
      power: 2000,
      top: 29,
      grip: 2.4,
    }),
    // it has a body of its own, see `Cow`, and stands on two wheels that nobody sees
    cow: {
      geometry: new BufferGeometry(),
      far: new BufferGeometry(),
      tyres: 'scooter',
      wheels: [0.47, -0.47].map((z) => ({ x: 0, y: 0.3, z, r: 0.3, w: 0.1 })),
      half: [0.34, 0.62, 1.15],
      centre: 0.95,
      seat: [0, 0.67, -0.2],
      mass: 420,
      name: 'Yellow Cow',
      zh: '黃牛',
      power: 6500,
      top: 12.5,
      grip: 3.6,
    },
  };
}
