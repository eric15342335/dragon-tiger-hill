/**
 * Wheels, turned on a lathe so they are always round: a tyre with grooves and shoulder blocks, a rim, a brake disc, and a
 * cast face with windows between the spokes. Each design is one unit wide with a radius of one, and its outside faces +X.
 */
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Path,
  Shape,
  Vector2,
} from 'three/webgpu';

import { hex, GeometryBuilder, type RGB, type Style } from '../../core/geometry/geometry-builder';
import { lerp } from '../../logic/math';

type Finish = readonly [colour: RGB, rough: number, metal: number];
const RUBBER: Finish = [hex('#242526'), 0.85, 0];
const GROOVE: Finish = [hex('#0b0b0c'), 0.95, 0];
const WALL: Finish = [hex('#2b2c2e'), 0.7, 0];
const BARREL: Finish = [hex('#34383b'), 0.55, 0.4];
const DISC: Finish = [hex('#8d9397'), 0.35, 0.8];
const STEEL: Finish = [hex('#7c8184'), 0.4, 0.8];

interface Design {
  /** Radius where the tyre meets the rim. */
  rim: number;
  face: Finish;
  /** The edge of the rim and the middle, where they are not like the rest of the face. */
  bright?: Finish;
  /** Windows in the face: how many, from which radius to which, and how wide the metal between them is. */
  windows: number;
  inner: number;
  outer: number;
  spoke: number;
  /** How far the middle lies behind the edge of the rim. Negative stands proud. */
  dish: number;
  nuts: number;
  /** 0 for a flat tread, 1 for the round one of a motorcycle. */
  crown: number;
}
const DESIGNS = {
  road: {
    rim: 0.67,
    face: [hex('#aeb4b8'), 0.3, 0.85],
    windows: 5,
    inner: 0.25,
    outer: 0.59,
    spoke: 0.17,
    dish: 0.1,
    nuts: 5,
    crown: 0,
  },
  sport: {
    rim: 0.74,
    face: [hex('#17181b'), 0.3, 0.5],
    bright: [hex('#ccd1d5'), 0.18, 0.95],
    windows: 10,
    inner: 0.24,
    outer: 0.68,
    spoke: 0.075,
    dish: 0.16,
    nuts: 5,
    crown: 0,
  },
  scooter: {
    rim: 0.6,
    face: [hex('#a3a9ad'), 0.3, 0.85],
    windows: 6,
    inner: 0.22,
    outer: 0.53,
    spoke: 0.085,
    dish: 0.02,
    nuts: 3,
    crown: 1,
  },
  lorry: {
    rim: 0.66,
    face: [hex('#b7b5ab'), 0.45, 0.35],
    windows: 8,
    inner: 0.4,
    outer: 0.55,
    spoke: 0.19,
    dish: 0.08,
    nuts: 8,
    crown: 0,
  },
} satisfies Record<string, Design>;
export const DESIGN_NAMES = ['road', 'sport', 'scooter', 'lorry', 'rail'] as const;
export type WheelDesign = (typeof DESIGN_NAMES)[number];

const style = ([c, rough, metal]: Finish): Style => ({ mat: 'body', c, a: [rough, metal, 0, 0] });
const blend = (a: Finish, b: Finish, t: number): Finish => [
  [lerp(a[0][0], b[0][0], t), lerp(a[0][1], b[0][1], t), lerp(a[0][2], b[0][2], t)],
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
type Point = readonly [radius: number, x: number];
/** Spins an outline around the axle. Outlines run from the inside of the vehicle over the tread to the outside. */
function turn(
  k: GeometryBuilder,
  finish: Finish,
  points: readonly Point[],
  around: number,
  shape?: (g: BufferGeometry) => void,
) {
  const g = new LatheGeometry(
    points.map(([r, x]) => new Vector2(r, x)),
    around,
  ).rotateZ(-Math.PI / 2);
  shape?.(g);
  k.add(style(finish), toCreasedNormals(g, 0.6));
}

/** Half the angle of a window at a radius, or 0 outside it. Corners are rounded. */
function opening(d: Design, r: number) {
  const v = (r - (d.inner + d.outer) / 2) / ((d.outer - d.inner) / 2);
  if (Math.abs(v) >= 1) return 0;
  return Math.max(0, Math.PI / d.windows - Math.asin(d.spoke / 2 / r)) * (1 - v ** 4) ** 0.25;
}
/** How deep the face lies at a radius. */
const depth = (d: Design, r: number) => 0.4 - d.dish * (1 - (r / d.rim) ** 2);

/** The tread and sides. Every other shoulder block is cut back, which leaves the outline a true circle. */
function tyre(k: GeometryBuilder, d: Design, around: number, fine: boolean) {
  const drop = (x: number) => 1 - d.crown * 0.75 * x * x;
  const side: Point[] = [
    [d.rim, 0.43],
    [lerp(d.rim, 1, 0.3), 0.49],
    [lerp(d.rim, 1, 0.62), 0.5],
    [Math.min(drop(0.42), 0.965) - d.crown * 0.03, 0.46],
  ];
  const edge = drop(0.4);
  turn(k, WALL, [...side.map(([r, x]): Point => [r, -x]), [edge, -0.4]], around);
  turn(k, WALL, [[edge, 0.4], ...side.toReversed()], around);
  const ribs = fine ? [-0.4, -0.2, 0, 0.2, 0.4] : [-0.4, 0, 0.4];
  for (const [i, from] of ribs.slice(0, -1).entries()) {
    const to = ribs[i + 1];
    const gap = fine ? 0.02 : 0;
    const [a, b] = [from + (i ? gap : 0), to - (i < ribs.length - 2 ? gap : 0)];
    turn(
      k,
      RUBBER,
      [[drop(a), a], ...(d.crown ? [[drop((a + b) / 2), (a + b) / 2] as const] : []), [drop(b), b]],
      around,
      (g) => {
        if (!fine) return;
        const p = g.getAttribute('position');
        const n = p.count / (around + 1);
        for (let v = 0; v < p.count; v++)
          if (Math.floor(v / n) % 2 && Math.abs(p.getX(v)) > 0.39)
            p.setXYZ(v, p.getX(v), p.getY(v) * 0.975, p.getZ(v) * 0.975);
      },
    );
    if (fine && i < ribs.length - 2)
      turn(
        k,
        GROOVE,
        [
          [drop(b), b],
          [drop(b) - 0.035, b + 0.004],
          [drop(b) - 0.035, to + gap - 0.004],
          [drop(to + gap), to + gap],
        ],
        around,
      );
  }
}
/** The lip of the rim, the inside of the barrel, and the disc or drum that closes it. */
function rim(k: GeometryBuilder, d: Design, around: number, open: boolean) {
  turn(
    k,
    d.bright ?? d.face,
    [
      [d.rim, 0.42],
      [d.rim + 0.005, 0.46],
      [d.rim - 0.035, 0.46],
      [d.rim - 0.045, 0.4],
    ],
    around,
  );
  // at speed the face hides everything behind it
  if (!open) return;
  turn(
    k,
    BARREL,
    [
      [d.rim - 0.045, 0.4],
      [d.rim - 0.07, -0.1],
      [d.rim * 0.8, -0.12],
    ],
    around,
  );
  turn(
    k,
    DISC,
    [
      [d.rim * 0.8, -0.12],
      [d.rim * 0.8, -0.06],
      [d.rim * 0.42, -0.06],
    ],
    around,
  );
  turn(
    k,
    BARREL,
    [
      [d.rim * 0.42, -0.06],
      [0, -0.06],
    ],
    around,
  );
}
const CAP = 0.1;
/** The middle of the face, from a radius inwards, and the cap that stands on it. */
function hub(k: GeometryBuilder, d: Design, from: number, around: number) {
  const base = depth(d, CAP);
  turn(
    k,
    d.bright ?? d.face,
    [
      [from, depth(d, from)],
      [lerp(CAP, from, 0.5), depth(d, lerp(CAP, from, 0.5))],
      [CAP + 0.005, base],
      [CAP, base + 0.08],
      [CAP * 0.6, base + 0.105],
      [0, base + 0.11],
    ],
    around,
  );
}
/** The cast face, with a cap and nuts in the middle. */
function face(k: GeometryBuilder, d: Design, corners: number) {
  const round = new Shape().absarc(0, 0, d.rim - 0.03, 0, Math.PI * 2);
  const [middle, half] = [(d.inner + d.outer) / 2, (d.outer - d.inner) / 2];
  for (let w = 0; w < d.windows; w++) {
    const points = Array.from({ length: corners }, (_, i) => {
      const t = ((i + 0.5) / corners) * Math.PI * 2;
      const r = middle + Math.sign(Math.sin(t)) * Math.sqrt(Math.abs(Math.sin(t))) * half * 0.999;
      const a = (w / d.windows) * Math.PI * 2 + Math.sign(Math.cos(t)) * opening(d, r);
      return new Vector2(Math.cos(a) * r, Math.sin(a) * r);
    });
    round.holes.push(new Path(points));
  }
  // the middle is turned separately, or the dish would have no corners to bend at
  const middleOf = d.inner - 0.03;
  round.holes.push(new Path().absarc(0, 0, middleOf - 0.01, 0, Math.PI * 2));
  const g = new ExtrudeGeometry(round, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.014,
    bevelOffset: -0.014,
    bevelSegments: 1,
    curveSegments: 24,
  }).rotateY(Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) - 0.125 + depth(d, Math.hypot(p.getY(i), p.getZ(i))));
  k.add(style(d.face), toCreasedNormals(g, 0.5));
  hub(k, d, middleOf, 32);
  const ring = lerp(CAP, middleOf, 0.5);
  for (let i = 0; i < d.nuts; i++) {
    const a = ((i + 0.5) / d.nuts) * Math.PI * 2;
    const nut = new CylinderGeometry(0.022, 0.026, 0.07, 6).rotateZ(-Math.PI / 2);
    k.add(style(STEEL), nut.translate(depth(d, ring) + 0.02, Math.cos(a) * ring, Math.sin(a) * ring));
  }
}
/** What the eye makes of the face at speed: at every radius, the average of the metal and of the gaps in it. */
function smear(k: GeometryBuilder, d: Design, around: number, rings: number, middle = around / 2) {
  for (let i = 0; i < rings; i++) {
    const [a, b] = [i / rings, (i + 1) / rings].map((t) => lerp(d.rim - 0.03, d.inner, t));
    const gap = (opening(d, (a + b) / 2) * d.windows) / Math.PI;
    turn(
      k,
      blend(d.face, BARREL, gap),
      [
        [a, depth(d, a)],
        [b, depth(d, b)],
      ],
      around,
    );
  }
  // its corners reach out far enough for its sides to meet the ring
  hub(k, d, d.inner / Math.cos(Math.PI / middle), middle);
}
/** Trams run on solid steel, with a flange on the inside that keeps them on the rails. */
function rail(k: GeometryBuilder, around: number) {
  turn(
    k,
    STEEL,
    [
      [0.3, -0.5],
      [1.08, -0.5],
      [1.08, -0.36],
      [1, -0.3],
      [1, 0.5],
      [0.84, 0.5],
      [0.8, 0.2],
      [0.34, 0.1],
      [0.3, 0.45],
      [0, 0.5],
    ],
    around,
  );
}

/** Up close, up close at speed, and from a distance. */
export type Detail = 'still' | 'fast' | 'far';
export function createWheelGeometry(design: WheelDesign, detail: Detail): BufferGeometry {
  const k = new GeometryBuilder(0);
  // the wheels of a scooter stand in the open and have a face on both sides, each with less detail to make up for it
  const open = design === 'scooter';
  const around = detail === 'far' ? 20 : open ? 32 : 48;
  if (design === 'rail') rail(k, around);
  else {
    const d = DESIGNS[design];
    tyre(k, d, around, detail !== 'far');
    for (const turned of open ? [0, Math.PI] : [0])
      k.at(0, 0, 0, turned, () => {
        if (detail !== 'far') rim(k, d, around, detail === 'still');
        if (detail === 'still') face(k, d, open ? 10 : 20);
        else if (detail === 'fast') smear(k, d, around, 5);
        else if (open) smear(k, d, around, 1, 5);
        else smear(k, d, around, 2);
      });
  }
  return k.geo('body', 0, 0).build();
}
