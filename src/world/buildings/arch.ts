/** Classical and modern building parts used by the campus landmarks. */
import {
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Path,
  Shape,
  SphereGeometry,
  Vector2,
} from 'three/webgpu';

import {
  hex,
  type GeometryBuilder,
  type RGB,
  type Style,
  type V3,
  type V4,
} from '../../core/geometry/geometry-builder';
import { railing, ramp, roundPost, solid, triQuad } from '../colliders';
import { fac } from './facade';

export const STONE: Style = { mat: 'stone' };
export const PLASTER: Style = { mat: 'concrete', c: hex('#f6e9d8') };
export const BRICK: Style = { mat: 'brick' };
export const CONCRETE: Style = { mat: 'concrete' };
export const IRON: Style = { mat: 'prop', c: hex('#2c332f'), a: [0.45, 0.7, 0, 0] };
export const move = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
export const paint = (c: number | string, rough = 0.7, metal = 0, glow = 0): Style => ({
  mat: 'prop',
  c: hex(c),
  a: [rough, metal, glow, 0],
});
const baluster = new LatheGeometry(
  [
    [0.07, 0],
    [0.09, 0.08],
    [0.05, 0.16],
    [0.1, 0.36],
    [0.05, 0.62],
    [0.08, 0.7],
  ].map(([r, y]) => new Vector2(r, y)),
  6,
);
const shaft = new CylinderGeometry(0.42, 0.5, 1, 18, 3);

/** Straight wall in the local XY plane pierced by round-headed arches. The face looks towards +Z. */
export function arcade(
  k: GeometryBuilder,
  s: Style,
  x0: number,
  x1: number,
  y: number,
  z: number,
  h: number,
  bays: number,
  pier: number,
  spring: number,
  collide = false,
) {
  const shape = new Shape([new Vector2(x0, 0), new Vector2(x1, 0), new Vector2(x1, h), new Vector2(x0, h)]);
  const bay = (x1 - x0) / bays;
  const r = (bay - pier) / 2;
  for (let i = 0; i < bays; i++) {
    const cx = x0 + bay * (i + 0.5);
    const hole = new Path();
    hole.moveTo(cx - r, 0.001);
    hole.lineTo(cx + r, 0.001);
    hole.lineTo(cx + r, spring);
    hole.absarc(cx, spring, r, 0, Math.PI, false);
    hole.lineTo(cx - r, 0.001);
    shape.holes.push(hole);
    k.box(PLASTER, cx, y + spring + r - 0.12, z + 0.03, 0.34, 0.5, 0.52);
  }
  k.add(s, new ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false, curveSegments: 9 }), move(0, y, z - 0.225));
  for (let i = 0; i <= bays; i++) {
    const px = x0 + bay * i;
    k.box(PLASTER, px, y + spring - 0.12, z, pier + 0.14, 0.2, 0.6);
    if (collide) solid(k, px, y, z, pier, spring + r, 0.5);
  }
}

export function balustrade(k: GeometryBuilder, x0: number, x1: number, y: number, z: number, step = 0.42) {
  const mid = (x0 + x1) / 2;
  const len = x1 - x0;
  k.box(PLASTER, mid, y, z, len, 0.12, 0.26);
  k.box(PLASTER, mid, y + 0.82, z, len, 0.13, 0.32);
  solid(k, mid, y, z, len, 0.95, 0.32);
  const n = Math.max(1, Math.floor(len / step));
  for (let i = 0; i < n; i++) k.add(PLASTER, baluster, move(x0 + (len * (i + 0.5)) / n, y + 0.12, z));
}

/** Ionic column: plinth, tapered shaft, volutes and abacus. */
export function column(k: GeometryBuilder, x: number, y: number, z: number, h: number, r = 0.42) {
  const q = r / 0.42;
  if (r >= 0.28) roundPost(k, x, y, z, 0.5 * q, h);
  k.box(PLASTER, x, y, z, 1.15 * q, 0.24, 1.15 * q);
  k.add(PLASTER, new CylinderGeometry(0.5 * q, 0.54 * q, 0.22, 18), move(x, y + 0.35, z));
  const body = h - 0.46 - 0.62 * q;
  k.add(PLASTER, shaft, new Matrix4().makeScale(q, body, q).setPosition(x, y + 0.46 + body / 2, z));
  const top = y + h - 0.62 * q;
  k.box(PLASTER, x, top, z, 0.92 * q, 0.3 * q, 0.8 * q);
  for (const sx of [-1, 1])
    k.add(
      PLASTER,
      new CylinderGeometry(0.2 * q, 0.2 * q, 0.86 * q, 10),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(x + sx * 0.46 * q, top + 0.12 * q, z),
    );
  k.box(PLASTER, x, top + 0.3 * q, z, 1.2 * q, 0.32 * q, 1.1 * q);
}

/** A framed sash window with a parallax room behind it. */
export function sash(
  k: GeometryBuilder,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  seed: number,
  arched = false,
  frame: Style = PLASTER,
) {
  const g = fac([0.9, 0.88, 0.84], seed, 0.55, 3, w, h, w * 0.96, h * 0.97);
  k.quad(
    g,
    [x - w / 2, y, z + 0.04],
    [x + w / 2, y, z + 0.04],
    [x + w / 2, y + h, z + 0.04],
    [x - w / 2, y + h, z + 0.04],
    [0, 0, w, h],
  );
  for (const s of [-1, 1]) k.box(frame, x + s * (w / 2 + 0.11), y - 0.1, z + 0.08, 0.24, h + 0.2, 0.2);
  k.box(frame, x, y - 0.24, z + 0.14, w + 0.7, 0.2, 0.34);
  if (arched) {
    const shape = new Shape();
    shape.absarc(0, 0, w / 2 + 0.24, 0, Math.PI, false);
    shape.lineTo(w / 2 + 0.24, 0);
    k.add(frame, new ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false, curveSegments: 8 }), move(x, y + h, z));
    k.box(frame, x, y + h + w / 2 - 0.02, z + 0.14, 0.34, 0.5, 0.26);
  } else {
    k.box(frame, x, y + h, z + 0.1, w + 0.5, 0.3, 0.26);
    k.box(frame, x, y + h + 0.3, z + 0.16, w + 0.8, 0.13, 0.4);
  }
}

/** Stepped cornice running along local X, projecting towards +Z. */
export function cornice(k: GeometryBuilder, x0: number, x1: number, y: number, z: number, scale = 1) {
  const mid = (x0 + x1) / 2;
  const len = x1 - x0;
  for (const [dy, h, d] of [
    [0, 0.34, 0.16],
    [0.34, 0.16, 0.42],
    [0.5, 0.26, 0.66],
    [0.76, 0.12, 0.8],
  ])
    k.box(PLASTER, mid, y + dy * scale, z + (d * scale) / 2 - 0.1, len + d * scale, h * scale, d * scale + 0.2);
  // someone coming down on the roof lands on the ledge, not in it
  solid(k, mid, y, z + 0.4 * scale - 0.1, len + 0.8 * scale, 0.88 * scale, 0.8 * scale + 0.2);
}

/** Octagonal lantern with columns, dome and finial — the turrets of the Main Building. */
export function turret(k: GeometryBuilder, x: number, y: number, z: number, r: number, h: number, pole: number) {
  k.at(x, y, z, 0, () => {
    k.box(PLASTER, 0, 0, 0, r * 2.5, 0.5, r * 2.5);
    k.add(STONE, new CylinderGeometry(r, r, h, 8), move(0, 0.5 + h / 2, 0), (a, b, c) => [Math.atan2(a, c) * r, b]);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      k.at(0, 0.5, 0, a, () => {
        k.box({ mat: 'prop', c: hex('#1c1a17'), a: [0.3, 0, 0, 0] }, 0, h * 0.2, r * 0.93, r * 0.42, h * 0.56, 0.06);
        k.box(PLASTER, 0, h * 0.76, r * 0.95, r * 0.5, 0.18, 0.16);
      });
      k.at(0, 0.5, 0, (i * Math.PI) / 4, () => column(k, 0, 0, r * 1.12, h, r * 0.09));
    }
    k.add(PLASTER, new CylinderGeometry(r * 1.32, r * 1.22, 0.45, 16), move(0, 0.7 + h, 0));
    k.add(
      PLASTER,
      new SphereGeometry(r * 1.02, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2),
      new Matrix4().makeScale(1, 1.15, 1).setPosition(0, 0.9 + h, 0),
    );
    const top = 0.9 + h + r * 1.15;
    k.add(PLASTER, new CylinderGeometry(r * 0.24, r * 0.3, r * 0.6, 10), move(0, top + r * 0.2, 0));
    k.add(PLASTER, new SphereGeometry(r * 0.27, 10, 6), move(0, top + r * 0.6, 0));
    k.add(IRON, new CylinderGeometry(0.03, 0.05, pole, 5), move(0, top + r * 0.6 + pole / 2, 0));
  });
}

/** Hipped tile roof over a rectangle. */
export function hipRoof(k: GeometryBuilder, x0: number, x1: number, z0: number, z1: number, y: number, rise: number) {
  const s: Style = { mat: 'roof' };
  const alongX = x1 - x0 > z1 - z0;
  const half = Math.min(x1 - x0, z1 - z0) / 2;
  const run = Math.hypot(half, rise);
  /** One slope of the roof, which someone can land on from the air. */
  const slope = (p: V3, q: V3, r: V3, t: V3, uv: V4) => {
    k.quad(s, p, q, r, t, uv);
    triQuad(k.world(...p), k.world(...q), k.world(...r), k.world(...t));
  };
  if (alongX) {
    const zc = (z0 + z1) / 2;
    slope([x0, y, z1], [x1, y, z1], [x1 - half, y + rise, zc], [x0 + half, y + rise, zc], [0, 0, x1 - x0, run]);
    slope([x1, y, z0], [x0, y, z0], [x0 + half, y + rise, zc], [x1 - half, y + rise, zc], [0, 0, x1 - x0, run]);
    slope([x1, y, z1], [x1, y, z0], [x1 - half, y + rise, zc], [x1 - half, y + rise, zc], [0, 0, z1 - z0, run]);
    slope([x0, y, z0], [x0, y, z1], [x0 + half, y + rise, zc], [x0 + half, y + rise, zc], [0, 0, z1 - z0, run]);
  } else {
    const xc = (x0 + x1) / 2;
    slope([x1, y, z1], [x1, y, z0], [xc, y + rise, z0 + half], [xc, y + rise, z1 - half], [0, 0, z1 - z0, run]);
    slope([x0, y, z0], [x0, y, z1], [xc, y + rise, z1 - half], [xc, y + rise, z0 + half], [0, 0, z1 - z0, run]);
    slope([x0, y, z1], [x1, y, z1], [xc, y + rise, z1 - half], [xc, y + rise, z1 - half], [0, 0, x1 - x0, run]);
    slope([x1, y, z0], [x0, y, z0], [xc, y + rise, z0 + half], [xc, y + rise, z0 + half], [0, 0, x1 - x0, run]);
  }
}

/** Flight of real steps from (0,0) up along -Z, with side walls. */
export function steps(k: GeometryBuilder, w: number, rise: number, run: number, s: Style = CONCRETE) {
  const n = Math.max(2, Math.round(rise / 0.17));
  for (let i = 0; i < n; i++) {
    const y = (rise * i) / n;
    // The lawn dips at the bottom. The long paved flights also span a hollow behind Main Building.
    const deep = i && s.mat !== 'paver' ? 0.6 : 1.6;
    k.box(s, 0, y - deep, -(run * (i + 0.5)) / n, w, rise / n + deep, run / n + 0.02, 'b');
    if (s.mat === 'paver' || s.mat === 'walk') {
      const top = y + rise / n + 0.018,
        front = -(run * i) / n,
        edge = w / 2 - 0.08;
      const stripe = paint(i === 0 || i === n - 1 ? '#dca82e' : '#666256');
      k.quad(stripe, [-edge, top, front], [edge, top, front], [edge, top, front - 0.06], [-edge, top, front - 0.06]);
    }
  }
  // half a tread ahead of the noses, so that no foot is more than half a riser off the tread it stands on
  const half = run / n / 2;
  const across = (w / 2) * Math.hypot(k.m.elements[0], k.m.elements[2]);
  ramp(...k.world(0, 0, half), ...k.world(0, rise, half - run), across);
  ramp(...k.world(0, rise, half - run), ...k.world(0, rise, -run), across);
  for (const q of [-1, 1]) {
    const x = q * (w / 2 + 0.06);
    for (let i = 0; i <= 3; i++) k.box(IRON, x, (rise * i) / 3, (-run * i) / 3, 0.06, 1, 0.06);
    k.sheet(IRON, [x - 0.04, 1, 0], [x + 0.04, 1, 0], [x + 0.04, rise + 1, -run], [x - 0.04, rise + 1, -run]);
    for (let i = 0; i < 3; i++)
      railing(k.world(x, (rise * i) / 3, (-run * i) / 3), k.world(x, (rise * (i + 1)) / 3, (-run * (i + 1)) / 3));
  }
}

export interface ModernSpec {
  w: number;
  d: number;
  h: number;
  wall: RGB;
  cell: [number, number, number, number];
  seed: number;
  fins?: 'v' | 'h';
  fin?: RGB;
  pilotis?: number;
  plant?: { x: number; z: number; w: number; d: number };
  lit?: number;
}
/** Post-war and contemporary campus blocks: ribbon glazing, sun-breakers, planted roofs. */
export function modern(k: GeometryBuilder, o: ModernSpec) {
  const base = o.pilotis ?? 0;
  const body = fac(o.wall, o.seed, o.lit ?? 0.5, 3, ...o.cell);
  if (base) {
    for (let x = -o.w / 2 + 1; x <= o.w / 2 - 1; x += (o.w - 2) / Math.max(1, Math.round(o.w / 7)))
      for (const z of [-o.d / 2 + 1, o.d / 2 - 1]) {
        k.add(CONCRETE, new CylinderGeometry(0.42, 0.42, base, 12), move(x, base / 2, z));
        roundPost(k, x, 0, z, 0.42, base);
      }
    k.box(
      fac([0.6, 0.6, 0.58], o.seed + 0.5, 0.85, 1, 2.4, base, 2.3, base - 0.6),
      0,
      0,
      0,
      o.w * 0.6,
      base,
      o.d * 0.6,
      'tb',
    );
    solid(k, 0, 0, 0, o.w * 0.6, base, o.d * 0.6);
  }
  k.box(body, 0, base, 0, o.w, o.h - base, o.d, base ? '' : 'b');
  k.box({ mat: 'concrete', c: [0.95, 0.95, 0.93] }, 0, o.h, 0, o.w + 0.5, 1, o.d + 0.5);
  // 2 cm over the solid roof below: any more and feet sink into the grass
  k.box({ mat: 'terrain' }, 0, o.h + 0.6, 0, o.w - 1.4, 0.42, o.d - 1.4);
  const plant = o.plant ?? { x: o.w * 0.2, z: 0, w: o.w * 0.24, d: o.d * 0.4 };
  k.box(CONCRETE, plant.x, o.h + 1, plant.z, plant.w, 3.4, plant.d);
  solid(k, 0, base, 0, o.w, o.h + 1 - base, o.d);
  solid(k, plant.x, o.h + 1, plant.z, plant.w, 3.4, plant.d);
  const s: Style = { mat: 'prop', c: o.fin ?? hex('#d9d6cd'), a: [0.75, 0, 0, 0] };
  const [cw, ch] = o.cell;
  if (o.fins === 'h') for (let y = base + ch; y < o.h; y += ch) k.box(s, 0, y - 0.1, 0, o.w + 1.5, 0.14, o.d + 1.5);
  if (o.fins === 'v') {
    for (let x = -o.w / 2; x <= o.w / 2 + 0.01; x += cw)
      for (const q of [-1, 1]) k.box(s, x, base, q * (o.d / 2 + 0.3), 0.16, o.h - base, 0.6, 'tb');
    for (let z = -o.d / 2; z <= o.d / 2 + 0.01; z += cw)
      for (const q of [-1, 1]) k.box(s, q * (o.w / 2 + 0.3), base, z, 0.6, o.h - base, 0.16, 'tb');
  }
}
