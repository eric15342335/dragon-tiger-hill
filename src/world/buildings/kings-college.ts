/**
 * King's College 英皇書院, 63A Bonham Road.
 * Local frame anchored at (148, 41, -73): +X east (Western St), +Z south (Bonham Rd), -Z north (High St).
 * Rebuilt 1:1 from Wikimedia Commons exterior/courtyard photos, Lands Dept survey 3249416152T20050430,
 * Esri aerial imagery, and AMO Monument DM101 documentation:
 *  - Clean 1×3 glazing bars on every historic window (1 central vertical bar, 3 horizontal bars; no facade-shader noise)
 *  - Authentic 5-floor datum: G (deep sunken garden & court), UG (sunken SE portico & 1st loggia), 1, 2, and 3
 *  - Real-world surrounding junction box, traffic lights, No Entry signs, bollards, cabinet, bin & HK pedestrian guardrails
 */
import {
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  Matrix4,
  Shape,
  TorusGeometry,
  Vector2,
} from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { hex } from '../../core/geometry/geometry-builder';
import { barrier, railing, ramp, roundPost, solid, triFan, triQuad } from '../colliders';
import { groundY, road } from '../layout';
import { arcade, BRICK, CONCRETE, IRON, move, paint, PLASTER, STONE } from './arch';
import { HORIZONTAL, PLATES, signUV } from './signs';

const OX = 148;
const OY = 41;
const OZ = -73;

const BASE_Y = -12;
const G_Y = -3.4; // G/F: deep sunken garden & central basketball court (world 37.60)
const PORTICO_Y = -0.55; // UG/F sunken SE corner portico (0.55 m below Bonham Rd)
const UG_Y = 0.1; // UG/F: South Wing 1st loggia & street level
const F1_Y = 3.6; // 1/F: South Wing 2nd loggia & East Wing open gallery

const wood = paint('#6d2924');
const rail = paint('#6e3630', 0.58, 0.45);
const recess = paint('#3d1b18');
const darkBrick = paint('#612720');
const glass = paint('#1e313a', 0.22, 0.36);
const lintel = paint('#8b3e31');
const granite = paint('#cfc9ba', 0.82, 0.02);
const graniteDark = paint('#a9a293', 0.86, 0.02);
const creamStucco = paint('#eae2c8', 0.82, 0.02);
const shadedCream = paint('#c9c0a2', 0.85, 0.02);
const modernTile = paint('#c7766a', 0.72, 0.02);
const modernConcrete = paint('#cfc9be', 0.8, 0.02);
const hallRoof = paint('#2e3338', 0.56, 0.24);
const court = paint('#457867');
const courtEdge = paint('#8d3b32');
const louverGrey = paint('#6b7274', 0.66, 0.14);
const flagpoleWhite = paint('#e8e6e0', 0.4, 0.35);
const downpipe = paint('#5d2d28', 0.62, 0.2);
const brass = paint('#c2a15e', 0.36, 0.7);
const benchWood = paint('#a97b3f', 0.72, 0.04);
const hkRail = paint('#a6adb0', 0.45, 0.62);
const poleGrey = paint('#7a8084', 0.48, 0.45);
const signalBlack = paint('#1e2226', 0.55, 0.35);
const redLens = paint('#4a1a17', 0.3, 0.05);
const amberLens = paint('#54400f', 0.3, 0.05);
const greenLens = paint('#28a745', 0.3, 0.05, 0.6);
const redMan = paint('#d93025', 0.3, 0.05, 1.8);
const greenMan = paint('#173f20', 0.3, 0.05);
const signRed = paint('#c72c24', 0.45, 0.15);
const yellowBox = { mat: 'decal', c: hex('#e0a315'), a: [0, 0, 0, 0] as [number, number, number, number] };
const bollardYellow = paint('#e4a821', 0.4, 0.1, 0.35);
const binOrange = paint('#f06819', 0.55, 0.05);
const shrub = new IcosahedronGeometry(1);
const leaf = [paint('#415e23'), paint('#5a802f'), paint('#31663a')];
const shaftUnit = new CylinderGeometry(0.42, 0.5, 1, 16, 2);

function block(
  k: GeometryBuilder,
  style: Style,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  faces = '',
) {
  const x = (x0 + x1) / 2;
  const z = (z0 + z1) / 2;
  k.box(style, x, y0, z, x1 - x0, y1 - y0, z1 - z0, faces || (y0 < 0 ? 'b' : ''));
  solid(k, x, y0, z, x1 - x0, y1 - y0, z1 - z0);
}

/** Granite Ionic column with square plinth, base torus, tapered shaft, volutes and abacus. */
function graniteColumn(k: GeometryBuilder, x: number, y: number, z: number, h: number, r = 0.25) {
  const q = r / 0.42;
  roundPost(k, x, y, z, Math.max(0.28, 0.46 * q), h);
  k.box(granite, x, y, z, 1.16 * q, 0.24, 1.16 * q);
  k.add(granite, new CylinderGeometry(0.5 * q, 0.55 * q, 0.22, 16), move(x, y + 0.35, z));
  const body = h - 0.46 - 0.62 * q;
  k.add(granite, shaftUnit, new Matrix4().makeScale(q, body, q).setPosition(x, y + 0.46 + body / 2, z));
  const top = y + h - 0.62 * q;
  k.box(granite, x, top, z, 0.94 * q, 0.3 * q, 0.8 * q);
  for (const sx of [-1, 1]) {
    k.add(
      granite,
      new CylinderGeometry(0.2 * q, 0.2 * q, 0.86 * q, 10),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(x + sx * 0.46 * q, top + 0.12 * q, z),
    );
  }
  k.box(granite, x, top + 0.3 * q, z, 1.2 * q, 0.3 * q, 1.12 * q);
}

const arc = (i: number, r: number, y0: number, z: number): V3 => [
  Math.cos((i * Math.PI) / 12) * r,
  y0 + Math.sin((i * Math.PI) / 12) * r,
  z,
];
const circle = (i: number, r: number): V3 => [r * Math.sin((i * Math.PI) / 10), 0, r * Math.cos((i * Math.PI) / 10)];

/** Clean reflective sash window: EXACTLY 1 central vertical bar + 3 horizontal bars (zero extra shader lines). */
function windowBay(
  k: GeometryBuilder,
  x: number,
  y: number,
  z: number,
  w = 1.24,
  h = 2.02,
  sillStyle: Style = PLASTER,
  ac = false,
) {
  const l = x - w / 2;
  const r = x + w / 2;
  // Dark recessed reveal + clean reflective glass (no `fac()` shader pattern!)
  k.quad(glass, [l, y, z + 0.03], [r, y, z + 0.03], [r, y + h, z + 0.03], [l, y + h, z + 0.03]);
  // Outer white perimeter frame
  const f = 0.065;
  k.quad(PLASTER, [l, y, z + 0.055], [l + f, y, z + 0.055], [l + f, y + h, z + 0.055], [l, y + h, z + 0.055]);
  k.quad(PLASTER, [r - f, y, z + 0.055], [r, y, z + 0.055], [r, y + h, z + 0.055], [r - f, y + h, z + 0.055]);
  k.quad(PLASTER, [l, y + h - f, z + 0.055], [r, y + h - f, z + 0.055], [r, y + h, z + 0.055], [l, y + h, z + 0.055]);
  k.quad(PLASTER, [l, y, z + 0.055], [r, y, z + 0.055], [r, y + f, z + 0.055], [l, y + f, z + 0.055]);
  // EXACTLY 1 vertical bar dead center
  k.quad(
    PLASTER,
    [x - 0.032, y, z + 0.062],
    [x + 0.032, y, z + 0.062],
    [x + 0.032, y + h, z + 0.062],
    [x - 0.032, y + h, z + 0.062],
  );
  // EXACTLY 3 horizontal bars (at 25%, 50%, 75%)
  for (let i = 1; i <= 3; i++) {
    const y0 = y + (h * i) / 4;
    k.quad(
      PLASTER,
      [l, y0 - 0.022, z + 0.06],
      [r, y0 - 0.022, z + 0.06],
      [r, y0 + 0.022, z + 0.06],
      [l, y0 + 0.022, z + 0.06],
    );
  }
  // Stone sill + shallow jamb surround
  k.box(sillStyle, x, y - 0.1, z + 0.06, w + 0.18, 0.12, 0.22, 'new');
  k.box(sillStyle, x - w / 2 - 0.035, y, z + 0.04, 0.07, h, 0.1, 'n');
  k.box(sillStyle, x + w / 2 + 0.035, y, z + 0.04, 0.07, h, 0.1, 'n');
  if (ac) {
    k.box(modernConcrete, x - w * 0.22, y + h - 0.44, z + 0.19, 0.52, 0.38, 0.32, 'n');
    k.box(IRON, x - w * 0.22, y + h - 0.39, z + 0.36, 0.38, 0.26, 0.03, 'n');
  }
}

/** Clean tripartite 3-part window used on the lower SW Bonham Road pavilion (no shader grid noise). */
function tripleWindow(k: GeometryBuilder, x: number, y: number, z: number, w = 2.05, h = 1.88) {
  const l = x - w / 2;
  const r = x + w / 2;
  k.quad(glass, [l, y, z + 0.03], [r, y, z + 0.03], [r, y + h, z + 0.03], [l, y + h, z + 0.03]);
  // Outer white frame + 2 mullions dividing into 3 equal sashes
  k.box(PLASTER, l + 0.035, y, z + 0.055, 0.07, h, 0.08, 'n');
  k.box(PLASTER, r - 0.035, y, z + 0.055, 0.07, h, 0.08, 'n');
  k.box(PLASTER, x, y + h - 0.035, z + 0.055, w, 0.07, 0.08, 'n');
  k.box(PLASTER, x, y + 0.035, z + 0.055, w, 0.07, 0.08, 'n');
  for (const fx of [-w / 6, w / 6]) {
    k.box(PLASTER, x + fx, y, z + 0.06, 0.085, h, 0.1, 'n');
  }
  for (let i = 1; i <= 3; i++) {
    const y0 = y + (h * i) / 4;
    k.quad(
      PLASTER,
      [l, y0 - 0.022, z + 0.06],
      [r, y0 - 0.022, z + 0.06],
      [r, y0 + 0.022, z + 0.06],
      [l, y0 + 0.022, z + 0.06],
    );
  }
  k.box(granite, x, y - 0.1, z + 0.07, w + 0.22, 0.12, 0.24, 'new');
  k.box(granite, x, y + h, z + 0.05, w + 0.18, 0.1, 0.16, 'n');
}

/** Rusticated brick corner quoins running vertically up an exterior edge. */
function quoins(k: GeometryBuilder, x: number, y0: number, y1: number, z: number, wide = 0.56) {
  const count = Math.floor((y1 - y0) / 0.62);
  for (let i = 0; i < count; i++) {
    const y = y0 + i * 0.62;
    const w = i % 2 === 0 ? wide : wide * 0.72;
    k.box(lintel, x, y, z, w, 0.34, 0.12, 'new');
  }
}

/** Stepped brick/stone parapet cornice along local X (solid parapet matching visual height). */
function brickCornice(k: GeometryBuilder, x0: number, x1: number, y: number, z: number, parapetH = 0.85) {
  const mid = (x0 + x1) / 2;
  const w = x1 - x0;
  k.box(lintel, mid, y, z + 0.08, w + 0.12, 0.16, 0.3, 'n');
  k.box(granite, mid, y + 0.16, z + 0.16, w + 0.22, 0.18, 0.44, 'n');
  if (parapetH > 0) {
    k.box(BRICK, mid, y + 0.34, z, w, parapetH, 0.26, 'n');
    k.box(granite, mid, y + 0.34 + parapetH, z + 0.06, w + 0.16, 0.14, 0.38, 'n');
    solid(k, mid, y + 0.34, z, w, parapetH + 0.14, 0.28);
  }
}

/** Double leaf mahogany door with radial semicircular fanlight and grey granite arch surround. */
function entrance(k: GeometryBuilder, yBase: number, plaque = false) {
  const doorH = 2.55;
  const archSpring = yBase + doorH;
  k.box(recess, 0, yBase, 0.04, 2.38, doorH, 0.1, 'n');
  for (const side of [-1, 1]) {
    k.box(wood, 0.56 * side, yBase + 0.02, 0.1, 1.08, doorH - 0.1, 0.08, 'n');
    for (const dy of [0.28, 1.32]) {
      k.box(recess, 0.56 * side, yBase + dy, 0.16, 0.82, 0.88, 0.06, 'n');
      k.box(wood, 0.56 * side, yBase + dy + 0.05, 0.19, 0.72, 0.78, 0.045, 'n');
    }
    k.box(brass, side * 0.15, yBase + 0.98, 0.24, 0.055, 0.34, 0.07);
    k.box(granite, side * 1.26, yBase, 0.09, 0.24, doorH + 0.04, 0.28, 'n');
  }
  k.box(granite, 0, archSpring - 0.06, 0.1, 2.92, 0.16, 0.38, 'n');
  for (let i = 0; i < 12; i++) {
    k.quad(
      glass,
      arc(i, 1.15, archSpring, 0.12),
      arc(i + 1, 1.15, archSpring, 0.12),
      arc(0, 0, archSpring, 0.12),
      arc(0, 0, archSpring, 0.12),
    );
    k.quad(
      granite,
      arc(i, 1.38, archSpring, 0.18),
      arc(i + 1, 1.38, archSpring, 0.18),
      arc(i + 1, 1.15, archSpring, 0.18),
      arc(i, 1.15, archSpring, 0.18),
    );
    if (i % 2 === 1) {
      k.quad(
        wood,
        arc(i - 0.08, 1.15, archSpring, 0.15),
        arc(i + 0.08, 1.15, archSpring, 0.15),
        arc(i + 0.08, 0.02, archSpring, 0.15),
        arc(i - 0.08, 0.02, archSpring, 0.15),
      );
    }
  }
  k.box(granite, 0, archSpring + 1.14, 0.14, 0.26, 0.34, 0.3);
  if (plaque) {
    const zhSign = HORIZONTAL.findIndex((s) => s.zh === '英皇書院');
    if (zhSign >= 0) {
      k.quad(
        { mat: 'sign', a: [0, 0, 0.48, 0] },
        [-0.86, archSpring + 0.98, 0.24],
        [0.86, archSpring + 0.98, 0.24],
        [0.86, archSpring + 1.3, 0.24],
        [-0.86, archSpring + 1.3, 0.24],
        signUV('h', zhSign),
      );
    }
  }
}

/** Bare white wall-mounted flagpole with bracket collars (no flag). */
function bareFlagpole(k: GeometryBuilder, x: number, y: number, z: number, height = 5.0) {
  k.add(flagpoleWhite, new CylinderGeometry(0.032, 0.055, height, 8), move(x, y + height / 2, z));
  k.add(flagpoleWhite, new CylinderGeometry(0.08, 0.08, 0.09, 8), move(x, y + height + 0.03, z));
  for (const dy of [0.25, 1.05]) {
    k.box(flagpoleWhite, x, y + dy, z - 0.14, 0.08, 0.06, 0.32, 'tb');
  }
}

/** Carved stone Royal Coat of Arms heraldic relief panel above the 1/F centre window. */
function coatOfArms(k: GeometryBuilder, y: number, z: number) {
  k.box(graniteDark, 0, y, z, 1.24, 0.88, 0.22, 'n');
  k.box(granite, 0, y + 0.05, z + 0.1, 1.08, 0.78, 0.1, 'n');
  k.box(graniteDark, 0, y + 0.18, z + 0.16, 0.44, 0.46, 0.08, 'n');
  k.box(granite, 0, y + 0.65, z + 0.16, 0.28, 0.14, 0.09, 'n');
  for (const side of [-1, 1]) {
    k.box(graniteDark, side * 0.34, y + 0.2, z + 0.15, 0.18, 0.44, 0.07, 'n');
    k.box(graniteDark, side * 0.28, y + 0.62, z + 0.15, 0.14, 0.1, 0.06, 'n');
  }
  k.box(granite, 0, y + 0.1, z + 0.16, 0.86, 0.08, 0.08, 'n');
}

/** A piece of lawn over ground that a neighbouring cut has pulled down. */
function lawn(k: GeometryBuilder, ...corners: [V3, V3, V3, V3]) {
  k.quad({ mat: 'terrain' }, ...corners);
  const [a, b, c, d] = corners.map((p) => k.world(...p));
  triQuad(a, b, c, d);
}

/** Sunken SE curved corner granite Ionic portico (`PORTICO_Y = -0.55`, 3 curved steps descending from Bonham Rd). */
function portico(k: GeometryBuilder) {
  k.at(8.1, 0, 6.4, 0, () => {
    const a0 = 0.26;
    const a1 = 1.4;
    const segs = 12;
    const da = (a1 - a0) / segs;
    const rWall = 7.2;
    const rOuter = 9.6;
    const point = (i: number, r: number, y: number): V3 => {
      const a = a0 + i * da;
      return [r * Math.sin(a), y, r * Math.cos(a)];
    };

    const stoneCourse = (s: Style, r: number, y: number, h: number, inner: number, soffit = false) => {
      for (let i = 0; i < segs; i++) {
        const a = point(i, r, y);
        const b = point(i + 1, r, y);
        const c = point(i + 1, r, y + h);
        const d = point(i, r, y + h);
        const e = point(i + 1, inner, y + h);
        const f = point(i, inner, y + h);
        k.quad(s, a, b, c, d, [i * r * da, 0, (i + 1) * r * da, h]);
        k.quad(s, d, c, e, f, [i * r * da, 0, (i + 1) * r * da, r - inner]);
        if (inner) triQuad(k.world(...d), k.world(...c), k.world(...e), k.world(...f));
        else triFan([k.world(...d), k.world(...c), k.world(...f)]);
        if (soffit) k.quad(s, b, a, point(i, inner, y), point(i + 1, inner, y));
        if (h > 1) barrier(k.world(...point(i, r - 0.1, y)), k.world(...point(i + 1, r - 0.1, y)), 0, h, 0.2);
      }
      for (const i of [0, segs]) {
        const r0 = y < -1 ? rWall : Math.max(rWall, inner);
        if (r0 >= r) continue;
        const l = i ? r : r0;
        const t = i ? r0 : r;
        k.quad(s, point(i, l, y), point(i, t, y), point(i, t, y + h), point(i, l, y + h), [0, 0, r - r0, h]);
        if (h > 1) barrier(k.world(...point(i, l, y)), k.world(...point(i, t, y)), 0, h, 0.16);
      }
    };

    // Foundation slab + 3 sunken curved granite steps + outer street-level granite apron (keeps portico open at -0.55!)
    stoneCourse(STONE, 10.65, BASE_Y, 11.45, rWall - 0.3); // solid base up to PORTICO_Y = -0.55
    stoneCourse(granite, 11.2, -2.4, 2.38, 10.65); // street-level curved apron, clear of the pavement (-0.02)
    // The ground is lowered under the steps, and a coarse grid takes the lawn in front of them down with it
    const outside = (i: number): V3 => {
      const [x, , z] = point(i, 14.6, 0);
      return [x, groundY(OX + 8.1 + x, OZ + 6.4 + z) - OY + 0.02, z];
    };
    for (let i = 0; i < 5; i++) lawn(k, point(i, 11.15, -0.04), outside(i), outside(i + 1), point(i + 1, 11.15, -0.04));
    lawn(k, [0.2, 0, 10.72], [0.2, 0.33, 14.5], outside(0), point(0, 11.15, -0.04));
    lawn(k, [-3.1, 0, 7.4], [-3.1, 0, 10.72], point(0, 11.15, -0.04), point(0, 7.7, -0.04));
    stoneCourse(granite, 10.65, -0.55, 0.53, 10.32); // outer street-level rim (-0.02)
    stoneCourse(granite, 10.32, -0.55, 0.36, 9.98); // step 1 down (-0.19)
    stoneCourse(granite, 9.98, -0.55, 0.19, 9.64); // step 2 down (-0.36)

    // 3 faceted recessed brick entrance bays rising from PORTICO_Y (-0.55) to 11.55 + parapet to 12.40
    const segsPerBay = segs / 3;
    for (let j = 0; j < 3; j++) {
      const iStart = j * segsPerBay;
      const iEnd = iStart + segsPerBay;
      const a = point(iStart, rWall, PORTICO_Y);
      const b = point(iEnd, rWall, PORTICO_Y);
      k.quad(BRICK, a, b, point(iEnd, rWall, 11.55), point(iStart, rWall, 11.55), [0, 0, 3.2, 12.1]);
      barrier(k.world(...a), k.world(...b), 0, 12.1, 0.22);

      // Curved brick entablature & parapet across each bay top (11.55..12.40)
      k.quad(
        lintel,
        point(iStart, rWall, 11.55),
        point(iEnd, rWall, 11.55),
        point(iEnd, rWall, 11.72),
        point(iStart, rWall, 11.72),
      );
      k.quad(
        granite,
        point(iStart, rWall + 0.16, 11.72),
        point(iEnd, rWall + 0.16, 11.72),
        point(iEnd, rWall + 0.16, 11.9),
        point(iStart, rWall + 0.16, 11.9),
      );
      k.quad(
        BRICK,
        point(iStart, rWall, 11.9),
        point(iEnd, rWall, 11.9),
        point(iEnd, rWall, 12.28),
        point(iStart, rWall, 12.28),
      );
      k.quad(
        granite,
        point(iStart, rWall + 0.1, 12.28),
        point(iEnd, rWall + 0.1, 12.28),
        point(iEnd, rWall + 0.1, 12.42),
        point(iStart, rWall + 0.1, 12.42),
      );

      const midA = a0 + (j + 0.5) * segsPerBay * da;
      const cosHalf = Math.cos((segsPerBay * da) / 2);
      k.at(0, 0, 0, midA, () =>
        k.at(0, 0, rWall * cosHalf, 0, () => {
          // Dark brick inner backing behind ground floor doors
          k.box(darkBrick, 0, PORTICO_Y, -0.02, 2.9, 4.15, 0.14, 'n');
          entrance(k, PORTICO_Y, j === 1);

          // 1/F clean 1×3 windows + horizontal granite string-course band
          windowBay(k, 0, 5.25, 0, 1.32, 2.18, PLASTER);
          k.box(granite, 0, 7.45, 0.08, 2.96, 0.32, 0.2, 'n');

          if (j === 1) {
            // Center 1/F bay: projecting rusticated granite frame + Royal Coat of Arms
            for (const sx of [-0.88, 0.88]) {
              k.box(granite, sx, 5.08, 0.1, 0.38, 2.52, 0.24, 'n');
              for (let q = 0; q < 5; q++) k.box(graniteDark, sx, 5.2 + q * 0.48, 0.18, 0.36, 0.1, 0.12, 'n');
            }
            coatOfArms(k, 7.46, 0.1);
          } else {
            // Flanking bays: subtle recessed brick diamond diaper motif above string course
            k.add(
              lintel,
              new CylinderGeometry(0.32, 0.32, 0.08, 4),
              new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 7.98, 0.04),
            );
          }

          // 2/F tall clean 1×3 windows (flat brick lintels, no classical pediments)
          windowBay(k, 0, 8.65, 0, 1.32, 2.38, PLASTER);
          k.box(lintel, 0, 11.03, 0.06, 1.56, 0.16, 0.16, 'n');
        }),
      );
    }

    // 4 coupled pairs of granite Ionic columns (8 columns total) standing on PORTICO_Y = -0.55
    for (const frac of [0.06, 0.34, 0.66, 0.94]) {
      const a = a0 + frac * (a1 - a0);
      k.at(0, 0, 0, a, () => {
        for (const dx of [-0.36, 0.36]) graniteColumn(k, dx, PORTICO_Y, rOuter - 0.36, 4.15, 0.25);
      });
    }

    // Flanking rusticated granite return piers with arched Italian-Renaissance side openings + dwarf parapets
    for (const [endA, side] of [
      [a0, -1],
      [a1, 1],
    ] as const) {
      k.at(0, 0, 0, endA, () => {
        const zMid = (rWall + rOuter) / 2;
        const pier = new Shape([
          new Vector2(-1.1, 0),
          new Vector2(1.1, 0),
          new Vector2(1.1, 4.15),
          new Vector2(-1.1, 4.15),
        ]);
        const arch = new Shape();
        arch.moveTo(-0.46, 0.95);
        arch.lineTo(0.46, 0.95);
        arch.lineTo(0.46, 2.65);
        arch.absarc(0, 2.65, 0.46, 0, Math.PI, false);
        arch.lineTo(-0.46, 0.95);
        pier.holes.push(arch);
        k.add(
          granite,
          new ExtrudeGeometry(pier, { depth: 0.56, bevelEnabled: false, curveSegments: 8 }),
          new Matrix4().makeRotationY(Math.PI / 2).setPosition(side * 0.14 - 0.28, PORTICO_Y, zMid),
        );
        solid(k, side * 0.14, PORTICO_Y, zMid, 0.56, 4.15, 2.2);
        k.box(granite, side * 0.38, PORTICO_Y, rOuter - 0.42, 0.44, 1.48, 0.95, 'n');
        k.box(graniteDark, side * 0.38, PORTICO_Y + 1.48, rOuter - 0.42, 0.52, 0.12, 1.02, 'n');
      });
    }

    // Curved granite entablature: architrave, frieze, dentil strip, stepped cornice, low roof planter rim
    stoneCourse(granite, rOuter, 3.6, 0.22, rWall - 0.15, true);
    stoneCourse(granite, rOuter - 0.12, 3.82, 0.88, rWall - 0.15);
    stoneCourse(graniteDark, rOuter + 0.04, 4.7, 0.1, rWall - 0.15, true);
    stoneCourse(granite, rOuter + 0.2, 4.8, 0.2, rWall - 0.15, true);
    stoneCourse(graniteDark, rOuter + 0.08, 5.0, 0.2, rWall - 0.15);

    const dentils = 28;
    for (let i = 0; i < dentils; i++) {
      const a = a0 + ((i + 0.5) / dentils) * (a1 - a0);
      k.at(0, 4.6, 0, a, () => k.box(graniteDark, 0, 0, rOuter - 0.02, 0.1, 0.1, 0.14, 'tb'));
    }

    // Flat roof over curved entrance block
    stoneCourse(CONCRETE, rWall, 11.4, 0.38, 0, true);

    // KING'S COLLEGE frieze sign blended into weathered granite
    const sign = HORIZONTAL.findIndex((s) => s.zh === "KING'S COLLEGE");
    if (sign >= 0) {
      const [u, v, U, V] = signUV('h', sign);
      const s0 = 3;
      const s1 = 9;
      const cut = (i: number) => u + ((U - u) * (i - s0)) / (s1 - s0);
      for (let i = s0; i < s1; i++) {
        k.quad(
          { mat: 'sign', a: [0, 0, 0.42, 0] },
          point(i, rOuter - 0.09, 3.88),
          point(i + 1, rOuter - 0.09, 3.88),
          point(i + 1, rOuter - 0.09, 4.64),
          point(i, rOuter - 0.09, 4.64),
          [cut(i), v, cut(i + 1), V],
        );
      }
    }

    // Three bare white wall-mounted flagpoles above the entrance parapet (no flags)
    for (const frac of [0.16, 0.5, 0.84]) {
      const a = a0 + frac * (a1 - a0);
      k.at(0, 0, 0, a, () => bareFlagpole(k, 0, 11.2, rWall + 0.24, 5.0));
    }
  });
}

/** Two projecting 3-storey corner pavilions (UG/1/2 above street, parapet 13.15) flanking the sunken portico. */
function cornerPavilions(k: GeometryBuilder) {
  // SE-South Pavilion (faces Bonham Rd)
  block(k, STONE, 5.0, 10.4, 6.4, 13.8, BASE_Y, -0.15);
  block(k, BRICK, 5.0, 10.4, 6.4, 13.8, -0.15, 12.25);
  block(k, CONCRETE, 5.0, 10.4, 6.4, 13.8, 12.25, 12.5);
  k.at(7.7, 0, 13.8, 0, () => {
    for (const bx of [-1.7, 0, 1.7]) {
      windowBay(k, bx, 8.8, 0, 1.05, 2.15, PLASTER);
      windowBay(k, bx, 5.2, 0, 1.05, 2.15, PLASTER);
    }
    windowBay(k, -1.1, 0.85, 0, 1.2, 2.3, PLASTER);
    windowBay(k, 1.1, 0.85, 0, 1.2, 2.3, PLASTER);
    for (const y of [3.95, 7.95]) k.box(lintel, 0, y, 0.04, 5.42, 0.14, 0.14, 'n');
    quoins(k, -2.46, 0.0, 12.1, 0.05, 0.5);
    quoins(k, 2.46, 0.0, 12.1, 0.05, 0.5);
    brickCornice(k, -2.7, 2.7, 12.2, 0, 0.62);
  });
  k.at(10.4, 0, 10.1, Math.PI / 2, () => {
    for (const y of [3.95, 7.95]) k.box(lintel, 0, y, 0.04, 7.4, 0.14, 0.12, 'n');
    brickCornice(k, -3.7, 3.7, 12.2, 0, 0.62);
  });

  // SE-East Pavilion (faces Western Street; starts at x = 10.1 so it never pokes behind East Wing arcade)
  block(k, STONE, 10.1, 16.0, 1.2, 7.8, BASE_Y, -0.15);
  block(k, BRICK, 10.1, 16.0, 1.2, 7.8, -0.15, 12.35);
  block(k, CONCRETE, 10.1, 16.0, 1.2, 7.8, 12.35, 12.6);
  k.at(16.0, 0, 4.5, Math.PI / 2, () => {
    for (const bx of [-1.85, 0, 1.85]) {
      windowBay(k, bx, 8.9, 0, 1.15, 2.15, PLASTER);
      windowBay(k, bx, 5.3, 0, 1.15, 2.15, PLASTER);
      windowBay(k, bx, 0.9, 0, 1.15, 2.45, PLASTER);
    }
    for (const y of [4.05, 8.05]) k.box(lintel, 0, y, 0.04, 6.62, 0.14, 0.14, 'n');
    k.box(granite, 0, -0.15, 0.08, 6.64, 0.42, 0.2, 'n');
    quoins(k, -3.05, 0.0, 12.2, 0.05, 0.52);
    quoins(k, 3.05, 0.0, 12.2, 0.05, 0.52);
    brickCornice(k, -3.3, 3.3, 12.3, 0, 0.62);
    // Low dark lightwell safety railing along Western St edge
    for (let i = -3; i <= 3; i++) k.box(IRON, i * 0.96, -0.15, 0.42, 0.04, 1.02, 0.04, 'tb');
    k.box(IRON, 0, 0.82, 0.42, 6.2, 0.05, 0.06);
  });
  k.at(12.9, 0, 7.8, 0, () => {
    for (const y of [4.05, 8.05]) k.box(lintel, 0, y, 0.04, 6.2, 0.14, 0.12, 'n');
    k.add(downpipe, new CylinderGeometry(0.06, 0.06, 12.4, 8), move(-2.4, 6.1, 0.1));
    brickCornice(k, -3.1, 3.1, 12.3, 0, 0.62);
  });
}

/** South Wing: G/F sunken Roman arched arcade (-3.40..0.10), UG/F & 1/F coupled-column loggias, 2/F brick attic. */
function gardenWing(k: GeometryBuilder) {
  // The end of the walk. Ground that holds up the pavement of Bonham Road rises behind it
  block(k, STONE, -12, -11.55, 8.7, 11.74, G_Y, UG_Y);
  const bay = 17 / 8;
  const center = -12 + 4.5 * bay;

  // Deep sunken garden & arcade base platform (G_Y = -3.40)
  block(k, STONE, -12, 5, 6.4, 17.12, BASE_Y, G_Y);

  // Rear corridor wall split cleanly around the central open walk-through bay (i = 4)
  block(k, BRICK, -12, center - 0.78, 6.4, 8.7, G_Y, UG_Y);
  block(k, BRICK, center + 0.78, 5, 6.4, 8.7, G_Y, UG_Y);
  block(k, BRICK, center - 0.78, center + 0.78, 6.4, 8.7, -0.75, UG_Y);

  // UG/F and 1/F main brick spine behind open loggias
  block(k, BRICK, -12, 5, 6.4, 8.7, UG_Y, 7.55);

  // 2/F enclosed brick attic storey (top slab at 10.85, parapet to 11.35)
  block(k, BRICK, -12, 5, 6.4, 11.23, 7.55, 10.55);
  block(k, CONCRETE, -12, 5, 6.3, 11.35, 10.55, 10.85);

  // G/F sunken Roman arched red-brick arcade along z = 10.90 (crown aligns right around Bonham Rd!)
  arcade(k, BRICK, -12, 5, G_Y, 10.9, 3.5, 8, 0.54, 2.28, true);
  solid(k, -3.5, -0.36, 10.9, 17, 0.46, 0.46);

  // UG/F & 1/F open loggias with coupled white cylindrical columns and dark maroon vertical railings
  const shaft = new CylinderGeometry(0.16, 0.19, 2.94, 10, 1, false);
  for (const y of [UG_Y, F1_Y]) {
    block(k, PLASTER, -12, 5, 8.7, 11.22, y, y + 0.34);
    for (let i = 0; i < 46; i++) k.box(rail, -11.9 + i * 0.373, y + 0.34, 10.92, 0.032, 0.9, 0.035, 'tb');
    k.box(rail, -3.5, y + 1.2, 10.92, 17, 0.06, 0.11);
    solid(k, -3.5, y + 0.34, 10.92, 17, 0.92, 0.12);
    for (let i = 1; i < 8; i++) {
      const x = -12 + bay * i;
      for (const offset of [-0.2, 0.2]) k.add(PLASTER, shaft, move(x + offset, y + 1.98, 10.91));
      for (const h of [0.34, 3.35]) k.box(PLASTER, x, y + h, 10.91, 0.82, 0.2, 0.48, 'tb');
      solid(k, x, y + 0.34, 10.91, 0.78, 3.12, 0.39);
    }
  }
  // White main cornice above 1/F loggia
  k.box(PLASTER, -3.5, 7.12, 11.0, 17.0, 0.38, 0.62);
  k.box(graniteDark, -3.5, 7.5, 11.12, 17.0, 0.09, 0.46);

  // 2/F brick pilasters (9 pilasters framing 8 clean 1×3 windows) + solid parapet
  for (let i = 0; i <= 8; i++) {
    const px = -12 + bay * i;
    k.box(lintel, px, 7.58, 11.26, 0.38, 2.95, 0.16, 'n');
  }
  k.at(-3.5, 0, 11.23, 0, () => brickCornice(k, -8.5, 8.5, 10.45, 0, 0.42));

  // Garden-side clean 1×3 windows and rear corridor classroom doors
  for (let i = 0; i < 8; i++) {
    const x = -12 + bay * (i + 0.5);
    windowBay(k, x, 8.05, 11.23, 1.18, 1.82, PLASTER);
    for (let j = 0; j < 3; j++) {
      if (j === 0 && i === 4) continue;
      const floor = j === 0 ? G_Y : j === 1 ? UG_Y + 0.34 : F1_Y + 0.34;
      if ((i + j) % 3 === 0) {
        k.box(recess, x, floor, 8.73, 1.26, 2.48, 0.1, 'n');
        k.box(wood, x, floor, 8.79, 1.14, 2.38, 0.08, 'n');
        k.box(PLASTER, x, floor + 1.58, 8.82, 0.76, 0.56, 0.08, 'n');
        k.box(glass, x, floor + 1.63, 8.86, 0.66, 0.46, 0.06, 'n');
      } else {
        windowBay(k, x, floor + 0.88, 8.7, 1.32, 1.56, PLASTER);
      }
    }
  }

  // Courtyard-facing (north, z = 6.4) 4-level brick wall (G/UG/1/2) with white corbelled rain canopies
  k.at(-3.5, 0, 6.4, Math.PI, () => {
    for (let i = 0; i < 8; i++) {
      const x = bay * (i - 3.5);
      for (let j = i === 3 ? 1 : 0; j < 4; j++) {
        const wy = j === 0 ? G_Y + 0.9 : j === 1 ? UG_Y + 0.85 : j === 2 ? F1_Y + 0.8 : 8.05;
        windowBay(k, x, wy, 0, 1.24, 1.82, PLASTER, j >= 1 && i % 2 === 0);
      }
      if (i !== 3) {
        for (const cy of [UG_Y + 2.78, F1_Y + 2.73]) {
          k.box(PLASTER, x, cy, 0.32, 1.64, 0.1, 0.66, 'n');
          for (const sx of [-0.62, 0.62]) k.box(PLASTER, x + sx, cy - 0.32, 0.2, 0.12, 0.34, 0.38, 'n');
        }
      }
    }
    // Ground-level dark maroon metal-screened covered walkway (open at the central archway i = 3)
    for (let i = 0; i < 8; i++) {
      if (i === 3) continue;
      const x = bay * (i - 3.5);
      k.box(rail, x, G_Y + 2.75, 0.56, bay, 0.14, 1.12, 'n');
      k.box(rail, x, G_Y + 0.05, 1.08, 0.09, 2.75, 0.09, 'tb');
      k.box(rail, x, G_Y + 0.95, 1.08, bay, 0.06, 0.06, 'tb');
      k.box(rail, x, G_Y + 1.85, 1.08, bay, 0.06, 0.06, 'tb');
      railing(k.world(x - bay / 2, G_Y, 1.08), k.world(x + bay / 2, G_Y, 1.08));
    }
    // a post where each run of bars ends
    for (const [edge, side] of [
      [0, 1],
      [3, -1],
      [4, 1],
      [8, -1],
    ])
      k.box(rail, bay * (edge - 4) + side * 0.045, G_Y + 0.05, 1.08, 0.09, 2.75, 0.09, 'tb');
  });
}

/** Deep sunken garden (G_Y = -3.40), granite retaining wall along Bonham Rd, walkable stair, KC100 bed & fountain. */
function garden(k: GeometryBuilder) {
  // Side planter beds on sunken floor (G_Y = -3.40) with solid trimmed hedges
  // East planter clear of the sunken garden staircase (x ∈ [2.4, 4.4])
  block(k, BRICK, 1.4, 2.35, 11.74, 16.5, G_Y, G_Y + 0.42);
  block(k, leaf[0], 1.5, 2.25, 11.88, 16.36, G_Y + 0.42, G_Y + 0.8);
  // West planter (shortened north of the SW stepped planter terrace)
  block(k, BRICK, -11.9, -10.0, 11.74, 13.5, G_Y, G_Y + 0.42);
  block(k, leaf[0], -11.73, -10.17, 11.88, 13.42, G_Y + 0.42, G_Y + 0.84);
  block(k, leaf[1], -11.51, -10.39, 12.1, 13.28, G_Y + 0.84, G_Y + 1.06);
  // 3-tier solid red-brick & trimmed-hedge stepped corner planter terrace enclosing the SW Bonham Rd slope
  block(k, BRICK, -11.9, -5.0, 13.5, 14.5, G_Y, -1.8);
  block(k, leaf[0], -11.75, -5.15, 13.62, 14.42, -1.8, -1.45);
  block(k, BRICK, -11.9, -5.0, 14.5, 15.5, G_Y, -0.35);
  block(k, leaf[1], -11.75, -5.15, 14.62, 15.42, -0.35, 0.05);
  block(k, BRICK, -11.9, -5.0, 15.5, 16.5, G_Y, 1.05);
  block(k, leaf[0], -11.75, -5.15, 15.62, 16.38, 1.05, 1.32);

  // Central raised lawn with KC100 purple shrub lettering on G_Y = -3.40
  block(k, BRICK, -8.2, 0.6, 11.35, 13.45, G_Y, G_Y + 0.18);
  block(k, leaf[1], -8.2, 0.6, 11.35, 13.45, G_Y + 0.18, G_Y + 0.24);
  const flowers = paint('#442953');
  const bed = [
    '#  #  ###   #   ##   ## ',
    '# #  #     ##  #  # #  #',
    '##   #      #  #  # #  #',
    '# #  #      #  #  # #  #',
    '#  #  ###  ###  ##   ## ',
  ];
  for (const [row, line] of bed.entries()) {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '#') {
        k.add(
          flowers,
          shrub,
          new Matrix4().makeScale(0.24, 0.043, 0.23).setPosition(0.1 - i * 0.33, G_Y + 0.23, 13.06 - row * 0.33),
        );
      }
    }
  }
  for (const x of [-8.0, 0.45]) {
    k.add(paint('#aaa34a'), shrub, new Matrix4().makeScale(0.13, 0.08, 0.16).setPosition(x, G_Y + 0.21, 13.25));
  }

  // Thick solid granite retaining wall along Bonham Rd (y = -12..0.15) sealing the 3.4 m deep sunken garden!
  block(k, STONE, -12, 5, 16.5, 17.12, BASE_Y, 0.15);
  // The ground is a coarse grid, so the cut for the garden also pulls it down between this wall and the pavement.
  // A lawn on either side of the steps covers that ditch.
  lawn(k, [-12, 0.22, 17.12], [-12, 1.35, 20.9], [0.4, 1.0, 20.9], [0.4, 0.22, 17.12]);
  // level with the ramp on both sides of it, so that only a thin edge of stone shows, and across the end of it
  for (const [z0, y0, w0, e0, z1, y1, w1, e1] of [
    [17.12, 0.31, 0.22, 0, 19.45, 0.89, 0.71, 0.22],
    [19.45, 0.89, 0.71, 0.22, 20.9, 0.89, 1.0, 0.36],
    [20.9, 0.89, 1.0, 0.36, 23.6, 0.86, 1.02, 0.64],
  ]) {
    lawn(k, [0.4, w0, z0], [0.4, w1, z1], [2.46, y1, z1], [2.46, y0, z0]);
    lawn(k, [4.69, y0, z0], [4.69, y1, z1], [8.3, e1, z1], [8.3, e0, z0]);
    if (z0 > 19) lawn(k, [2.46, y0, z0], [2.46, y1, z1], [4.69, y1, z1], [4.69, y0, z0]);
  }
  // Low red-brick boundary parapet wall on top of retaining wall, leaving open gateway x ∈ [2.43, 4.69] flush with east return wall
  for (const [l, r] of [
    [-12, 2.4],
    [4.72, 5.0],
  ]) {
    block(k, BRICK, l, r, 16.72, 17.12, 0.15, 1.3);
    block(k, lintel, l - 0.03, r + 0.03, 16.68, 17.16, 1.3, 1.38);
  }
  // Low side return walls along west & east edges of deep sunken garden
  for (const x of [-11.86, 4.86]) {
    block(k, BRICK, x - 0.14, x + 0.14, 11.23, 16.72, G_Y, 1.3);
    block(k, lintel, x - 0.17, x + 0.17, 11.23, 16.72, 1.3, 1.38);
  }

  // Walkable granite staircase descending from Bonham Rd gateway (x = 3.575, z = 16.5, y = 0.22) down to G_Y = -3.40 (z = 11.5)
  const sx = 3.575;
  const sw = 2.24;
  const bx0 = sx - sw / 2;
  const bx1 = sx + sw / 2;
  const zTop = 16.5;
  const zBot = 11.5;
  const yTop = 0.22;
  const rise = yTop - G_Y; // 3.62 m
  const run = zTop - zBot; // 5.0 m
  const nSteps = 21;
  const stepZ = run / nSteps;
  // Half-tread apron meeting the sunken garden floor at the stair toe
  k.box(granite, sx, G_Y - 0.2, zBot - stepZ / 4, sw, 0.22, stepZ / 2, 'b');
  for (let i = 0; i < nSteps; i++) {
    const sy = G_Y + ((i + 1) * rise) / nSteps;
    const sz = zBot + (i + 0.5) * stepZ;
    k.box(granite, sx, G_Y, sz, sw, sy - G_Y, stepZ + 0.03, 'b');
  }
  // Solid stepped filler strictly below the walkable ramp (prevents blocking steps or entering beneath the flight)
  const sections = Math.ceil(rise);
  for (let i = 1; i < sections; i++) {
    solid(
      k,
      sx,
      G_Y,
      zBot + ((i + 0.5) * run) / sections,
      sw - 0.04,
      Math.max(0.1, (i * rise) / sections - 0.06),
      run / sections,
    );
  }
  // Exposed west side cheek enclosure
  triFan([
    k.world(bx0, G_Y - 0.2, zBot),
    k.world(bx0, G_Y - 0.2, zTop),
    k.world(bx0, yTop, zTop),
    k.world(bx0, G_Y, zBot),
  ]);
  // Continuous walkable ramps shifted half a tread forward to match the step noses
  ramp(...k.world(sx, G_Y, zBot - stepZ / 2), ...k.world(sx, yTop, zTop - stepZ / 2), sw / 2);
  ramp(...k.world(sx, yTop, zTop - stepZ / 2), ...k.world(sx, yTop, zTop), sw / 2);
  // Handrail along west edge of staircase (clear of east planter x <= 2.35)
  const hx = bx0 - 0.04;
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    k.box(IRON, hx, G_Y + frac * rise, zBot + frac * run, 0.05, 0.96, 0.05, 'tb');
  }
  k.sheet(
    IRON,
    [hx - 0.03, G_Y + 0.94, zBot],
    [hx + 0.03, G_Y + 0.94, zBot],
    [hx + 0.03, yTop + 0.94, zTop],
    [hx - 0.03, yTop + 0.94, zTop],
  );
  railing(k.world(hx, G_Y, zBot), k.world(hx, yTop, zTop));

  // Sloped granite bridge ramp from zTop = 16.5 (y = 0.22) up to the lawn at zLanding = 19.45 (y = 0.92)
  const zLanding = 19.45;
  const yLanding = 0.92;
  k.quad(
    granite,
    [bx0, yLanding + 0.01, zLanding],
    [bx1, yLanding + 0.01, zLanding],
    [bx1, yTop + 0.01, zTop],
    [bx0, yTop + 0.01, zTop],
  );
  k.quad(
    STONE,
    [bx0, BASE_Y, zTop],
    [bx0, BASE_Y, zLanding],
    [bx0, yLanding + 0.01, zLanding],
    [bx0, yTop + 0.01, zTop],
    [0, 0, zLanding - zTop, yTop - BASE_Y],
  );
  k.quad(
    STONE,
    [bx1, BASE_Y, zLanding],
    [bx1, BASE_Y, zTop],
    [bx1, yTop + 0.01, zTop],
    [bx1, yLanding + 0.01, zLanding],
    [0, 0, zLanding - zTop, yTop - BASE_Y],
  );
  triFan([
    k.world(bx0, BASE_Y, zTop),
    k.world(bx0, BASE_Y, zLanding),
    k.world(bx0, yLanding + 0.01, zLanding),
    k.world(bx0, yTop + 0.01, zTop),
  ]);
  triFan([
    k.world(bx1, BASE_Y, zLanding),
    k.world(bx1, BASE_Y, zTop),
    k.world(bx1, yTop + 0.01, zTop),
    k.world(bx1, yLanding + 0.01, zLanding),
  ]);
  solid(k, sx, BASE_Y, (zTop + zLanding) / 2, sw - 0.04, yTop - 0.08 - BASE_Y, zLanding - zTop);
  ramp(...k.world(sx, yTop, zTop), ...k.world(sx, yLanding, zLanding), sw / 2);
  // Flanking iron railings along the ramp, open towards the lawn
  for (const side of [-1, 1]) {
    const ex = side < 0 ? bx0 : bx1;
    const rx = ex + side * 0.04;
    const bStart = 17.12;
    const yStart = yTop + ((bStart - zTop) / (zLanding - zTop)) * (yLanding - yTop);
    for (const [z, y] of [
      [bStart, yStart],
      [zLanding, yLanding],
    ])
      k.box(IRON, rx, y, z, 0.05, 0.94, 0.05, 'tb');
    k.sheet(
      IRON,
      [rx - 0.03, yStart + 0.92, bStart],
      [rx + 0.03, yStart + 0.92, bStart],
      [rx + 0.03, yLanding + 0.92, zLanding],
      [rx - 0.03, yLanding + 0.92, zLanding],
    );
    railing(k.world(rx, yStart, bStart), k.world(rx, yLanding, zLanding));
  }

  // Wooden-slat park benches with iron frames on sunken lawn edge
  for (const [x, cz, len, legs] of [
    [-9.4, 12.45, 1.6, [11.85, 13.05]],
    [-0.4, 14.13, 2.2, [13.25, 15.01]],
  ] as const) {
    const side = x < -4 ? -1 : 1;
    for (let i = 0; i < 4; i++) k.box(benchWood, x + side * (i - 0.5) * 0.16, G_Y + 0.49, cz, 0.14, 0.06, len);
    for (const z of legs) {
      k.box(IRON, x, G_Y, z, 0.12, 0.51, 0.14);
      k.box(IRON, x + side * 0.28, G_Y + 0.28, z, 0.08, 0.88, 0.12);
    }
    for (const dy of [0.82, 0.99]) k.box(benchWood, x + side * 0.28, G_Y + dy, cz, 0.075, 0.14, len);
    solid(k, x + side * 0.08, G_Y, cz, 0.62, 0.55, len);
  }

  // Octagonal blue-tiled fountain basin on sunken garden floor (G_Y = -3.40)
  k.at(-3.8, G_Y, 15.2, 0, () => {
    k.add(PLASTER, new CylinderGeometry(1.1, 1.1, 0.31, 8), move(0, 0.155, 0));
    k.add(paint('#31778b', 0.18, 0.25), new CylinderGeometry(0.95, 0.95, 0.015, 8), move(0, 0.31, 0));
    k.add(PLASTER, new CylinderGeometry(0.115, 0.21, 0.75, 8), move(0, 0.68, 0));
    k.add(PLASTER, new CylinderGeometry(0.39, 0.14, 0.18, 12), move(0, 1.08, 0));
    roundPost(k, 0, 0, 0, 1.05, 0.32);
    roundPost(k, 0, 0, 0, 0.22, 1.17);
  });

  // West garden return wall (x = -12): tall grey louvered French doors with Juliet balconies (G/F & UG/F)
  k.at(-12.0, 0, 12.6, Math.PI / 2, () => {
    for (const y of [G_Y + 0.1, UG_Y + 0.34]) {
      k.box(louverGrey, 0, y, 0.06, 1.18, 2.48, 0.08, 'n');
      k.box(PLASTER, 0, y + 2.48, 0.14, 1.42, 0.12, 0.28, 'n');
      if (y > -1) {
        k.box(PLASTER, 0, y - 0.1, 0.28, 1.66, 0.12, 0.52, 'tb');
        k.box(IRON, 0, y + 0.92, 0.5, 1.66, 0.05, 0.06, 'tb');
        for (let b = -3; b <= 3; b++) k.box(IRON, b * 0.26, y, 0.5, 0.035, 0.94, 0.035, 'tb');
        k.box(PLASTER, 0, y + 2.6, 0.32, 1.68, 0.1, 0.62, 'tb');
      }
    }
  });
}

/** Stepped SW corner pavilions & narrow recessed vestibule link facing Bonham Road (with clean 1×3 windows). */
function swPavilion(k: GeometryBuilder) {
  // Tall SW Brick Pavilion
  block(k, STONE, -16.6, -12.0, 6.4, 14.0, BASE_Y, 0.35);
  block(k, BRICK, -16.6, -12.0, 6.4, 14.0, 0.35, 12.25);
  block(k, CONCRETE, -16.6, -12.0, 6.4, 14.0, 12.25, 12.5);
  k.at(-14.3, 0, 14.0, 0, () => {
    for (const wy of [1.85, 5.45, 9.0]) {
      windowBay(k, 1.05, wy, 0, 1.15, 2.0, PLASTER, true);
    }
    // Stone-framed dark mahogany side doorway on left G/F (proud of granite frame)
    k.box(granite, -1.1, 1.35, 0.06, 1.56, 2.76, 0.16, 'n');
    k.box(recess, -1.1, 1.35, 0.15, 1.24, 2.58, 0.06, 'n');
    k.box(wood, -1.1, 1.35, 0.2, 1.14, 2.48, 0.08, 'n');
    k.box(brass, -0.96, 2.35, 0.25, 0.05, 0.26, 0.05, 'n');
    k.box(brass, -1.24, 2.35, 0.25, 0.05, 0.26, 0.05, 'n');
    for (const y of [4.45, 8.15]) k.box(lintel, 0, y, 0.04, 4.62, 0.14, 0.14, 'n');
    quoins(k, -2.06, 0.5, 12.1, 0.05, 0.48);
    quoins(k, 2.06, 0.5, 12.1, 0.05, 0.48);
    brickCornice(k, -2.3, 2.3, 12.2, 0, 0.62);
  });

  // Narrow Recessed Link Bay with secondary street entrance vestibule
  block(k, STONE, -18.2, -16.6, 6.4, 13.0, BASE_Y, 0.35);
  block(k, BRICK, -18.2, -16.6, 6.4, 13.0, 0.35, 11.1);
  block(k, CONCRETE, -18.2, -16.6, 6.4, 13.0, 11.1, 11.35);
  k.at(-17.4, 0, 13.0, 0, () => {
    k.box(modernConcrete, 0, 3.65, 0.42, 1.56, 0.2, 0.88, 'tb');
    k.box(glass, 0, 1.3, 0.06, 1.24, 2.35, 0.08, 'n');
    k.box(IRON, 0, 1.3, 0.11, 0.06, 2.35, 0.06, 'n');
    windowBay(k, 0, 5.2, 0, 0.82, 1.65, PLASTER, true);
    windowBay(k, 0, 8.4, 0, 0.82, 1.45, PLASTER);
    brickCornice(k, -0.8, 0.8, 11.05, 0, 0.46);
  });

  // Lower West-End Brick Pavilion (clean tripartite windows facing Bonham Rd)
  block(k, STONE, -21.4, -18.2, 6.4, 12.6, BASE_Y, 0.35);
  block(k, BRICK, -21.4, -18.2, 6.4, 12.6, 0.35, 11.15);
  block(k, CONCRETE, -21.4, -18.2, 6.4, 12.6, 11.15, 11.4);
  k.at(-19.8, 0, 12.6, 0, () => {
    for (const wy of [2.1, 5.3, 8.4]) {
      tripleWindow(k, 0, wy, 0, 2.05, 1.88);
    }
    quoins(k, -1.36, 0.5, 10.95, 0.05, 0.45);
    quoins(k, 1.36, 0.5, 10.95, 0.05, 0.45);
    brickCornice(k, -1.6, 1.6, 11.1, 0, 0.58);
  });
  k.at(-21.4, 0, 9.5, -Math.PI / 2, () => {
    for (const bx of [-1.3, 1.3]) {
      windowBay(k, bx, 5.3, 0, 1.05, 1.88, PLASTER, true);
      windowBay(k, bx, 8.4, 0, 1.05, 1.88, PLASTER, true);
    }
    k.add(downpipe, new CylinderGeometry(0.055, 0.055, 10.8, 8), move(2.55, 5.75, 0.09));
    brickCornice(k, -3.1, 3.1, 11.1, 0, 0.58);
  });
}

/** East 3-storey classroom block + pitched-roof Assembly Hall + East courtyard arcade (G+UG) & 1/F gallery & 2/3 cream stucco. */
function eastWingAndHall(k: GeometryBuilder) {
  // Mid-East 3-storey classroom block (solid wall recessed to x = 10.1 behind x = 8.1 courtyard arcade)
  block(k, STONE, 10.1, 15.4, -8.8, 1.2, BASE_Y, -0.15);
  block(k, BRICK, 10.1, 15.4, -8.8, 1.2, -0.15, 11.75);
  block(k, CONCRETE, 10.1, 15.4, -8.8, 1.2, 11.75, 12.0);
  // Shaded G/F, 1/F & 2/F gallery slabs spanning x = 8.1 to 10.1
  block(k, STONE, 8.1, 10.1, -19.5, 6.4, BASE_Y, G_Y);
  block(k, PLASTER, 8.1, 10.1, -19.5, 6.4, 1.25, 1.55);
  block(k, CONCRETE, 8.1, 10.1, -19.5, 6.4, 5.05, 5.35);
  // the two storeys over the galleries, or the court wall would stand on its own
  block(k, BRICK, 8.1, 10.1, -8.8, 6.4, 5.35, 11.75);
  block(k, CONCRETE, 8.1, 10.1, -8.8, 6.4, 11.75, 12.0);
  // Fill narrow strip between courtyard arcade and SE-East Pavilion (z ∈ [1.2, 6.4])
  block(k, STONE, 10.1, 11.2, 1.2, 6.4, BASE_Y, -0.15);
  block(k, BRICK, 10.1, 11.2, 1.2, 6.4, -0.15, 12.35);

  k.at(15.4, 0, -3.8, Math.PI / 2, () => {
    k.box(BRICK, 0, -4.6, 0, 10.0, 4.45, 0.16, 'n');
    k.box(granite, 0, -0.15, 0.09, 10.0, 0.2, 0.22, 'n');
    for (let i = 0; i < 4; i++) {
      const bx = -3.65 + i * 2.4;
      const w = i === 3 ? 0.92 : 1.18;
      windowBay(k, bx, -2.9, 0.08, w, 1.85, PLASTER);
      windowBay(k, bx, 1.0, 0, w, 2.35, PLASTER);
      windowBay(k, bx, 5.15, 0, w, 2.2, PLASTER);
      windowBay(k, bx, 8.75, 0, w, 2.1, PLASTER);
    }
    for (const y of [4.0, 7.85]) k.box(lintel, 0, y, 0.04, 10.0, 0.14, 0.14, 'n');
    k.add(downpipe, new CylinderGeometry(0.06, 0.06, 16.4, 8), move(4.75, 3.6, 0.12));
    brickCornice(k, -5.0, 5.0, 11.65, 0, 0.58);
  });

  // North-East Assembly Hall / Gymnasium wing with pitched charcoal-slate gable roof
  block(k, STONE, 10.1, 15.8, -25.0, -8.8, BASE_Y, -1.0);
  block(k, BRICK, 10.1, 15.8, -25.0, -8.8, -1.0, 8.1);
  block(k, STONE, 8.1, 10.1, -25.0, -19.5, BASE_Y, -1.0);
  block(k, BRICK, 8.1, 10.1, -25.0, -19.5, -1.0, 8.1);

  const ridgeX = 11.95;
  const eaveY = 8.1;
  const ridgeY = 11.4;
  const z0 = -25.1;
  const z1 = -8.7;
  const eaveL = 7.9;
  const eaveR = 16.05;
  const slope = (p: V3, q: V3, r: V3, t: V3) => {
    k.quad(hallRoof, p, q, r, t);
    triQuad(k.world(...p), k.world(...q), k.world(...r), k.world(...t));
  };
  slope([eaveR, eaveY, z1], [eaveR, eaveY, z0], [ridgeX, ridgeY, z0], [ridgeX, ridgeY, z1]);
  slope([eaveL, eaveY, z0], [eaveL, eaveY, z1], [ridgeX, ridgeY, z1], [ridgeX, ridgeY, z0]);
  for (const [zg, flip] of [
    [-8.8, false],
    [-25.0, true],
  ] as const) {
    const a: V3 = [8.1, eaveY, zg];
    const b: V3 = [15.8, eaveY, zg];
    const c: V3 = [ridgeX, ridgeY, zg];
    if (flip) k.quad(BRICK, b, a, c, c);
    else k.quad(BRICK, a, b, c, c);
    k.box(granite, ridgeX, eaveY + 1.55, zg, 0.22, 0.14, 0.34, 'tb');
  }
  k.box(graniteDark, ridgeX, ridgeY - 0.08, -16.9, 0.28, 0.22, 16.5, 'tb');

  // Outer East Hall facade along Western Street (x = 15.8)
  k.at(15.8, 0, -16.9, Math.PI / 2, () => {
    for (let i = 0; i < 6; i++) {
      const bx = -6.75 + i * 2.7;
      k.box(lintel, bx - 1.35, -1.0, 0.1, 0.34, 6.8, 0.24, 'n');
      windowBay(k, bx, 0.25, 0, 1.24, 4.1, creamStucco);
      k.box(creamStucco, bx - 0.72, 0.15, 0.08, 0.2, 4.3, 0.2, 'n');
      k.box(creamStucco, bx + 0.72, 0.15, 0.08, 0.2, 4.3, 0.2, 'n');
      k.box(creamStucco, bx, 4.45, 0.2, 1.92, 0.22, 0.44, 'n');
      for (const sx of [-0.74, 0.74]) k.box(creamStucco, bx + sx, 4.1, 0.18, 0.18, 0.36, 0.34, 'n');
      k.box(creamStucco, bx, 6.2, 0.06, 1.96, 1.12, 0.16, 'n');
      k.box(recess, bx, 6.36, 0.12, 1.66, 0.8, 0.08, 'n');
      if (i < 5) {
        const by = -3.8 - i * 0.56;
        for (const dx of [-0.42, 0.42]) windowBay(k, bx + dx, by, 0.04, 0.58, 1.9, granite);
      } else {
        k.box(granite, bx, -8.4, 0.05, 1.56, 3.2, 0.16, 'n');
        k.box(recess, bx, -8.35, 0.1, 1.28, 2.9, 0.08, 'n');
        k.box(wood, bx, -8.35, 0.13, 1.18, 2.82, 0.08, 'n');
        k.box(granite, bx, -5.35, 0.14, 1.66, 0.2, 0.28, 'n');
      }
    }
    k.box(lintel, 6.75, -1.0, 0.1, 0.34, 6.8, 0.24, 'n');
    k.box(granite, 0, -1.08, 0.12, 16.3, 0.22, 0.26, 'n');
    k.box(granite, 0, 5.75, 0.14, 16.3, 0.24, 0.34, 'n');
    k.box(graniteDark, 0, 7.85, 0.18, 16.4, 0.25, 0.42, 'n');
  });

  // East Wing Inner Courtyard Face (x = 8.1, facing West onto G/F court)
  k.at(8.1, 0, -6.55, -Math.PI / 2, () => {
    const len = 25.9;
    const bay = len / 10;
    // Tall 10-bay Roman arched arcade spanning G/F + UG/F (y = -3.40..+1.40, h = 4.80)
    arcade(k, BRICK, -len / 2, len / 2, G_Y, 0.18, 4.8, 10, 0.56, 3.3, true);
    k.box(recess, 0, G_Y, -1.94, len, 4.75, 0.08, 'n');
    for (let i = 0; i < 10; i++) {
      const bx = -len / 2 + (i + 0.5) * bay;
      // Lower G/F barred window + upper UG/F window stacked inside each tall arch
      windowBay(k, bx, G_Y + 0.5, -1.88, 1.18, 1.45, PLASTER);
      windowBay(k, bx, G_Y + 2.45, -1.88, 1.18, 1.5, PLASTER);
    }

    // 1/F open gallery (1.40..5.00) with square red-brick piers, maroon vertical pickets & cream inner wall
    k.box(PLASTER, 0, 1.4, 0.18, len, 0.28, 0.48);
    k.box(rail, 0, 2.56, 0.18, len, 0.055, 0.08);
    for (let i = 0; i <= Math.floor(len / 0.45); i++) {
      k.box(rail, -len / 2 + i * 0.45, 1.68, 0.18, 0.032, 0.88, 0.035, 'tb');
    }
    k.box(shadedCream, 0, 1.55, -1.94, len, 3.52, 0.08, 'n');
    for (let i = 0; i < 10; i++) {
      const bx = -len / 2 + (i + 0.5) * bay;
      if (i % 3 === 2) k.box(wood, bx, 1.55, -1.88, 1.04, 2.35, 0.06, 'n');
      else windowBay(k, bx, 2.35, -1.88, 1.24, 1.65, PLASTER);
    }
    for (let i = 0; i <= 10; i++) {
      const px = -len / 2 + (len * i) / 10;
      k.box(BRICK, px, 1.68, 0.18, 0.54, 3.3, 0.46, 'n');
      k.box(PLASTER, px, 4.78, 0.2, 0.66, 0.2, 0.54, 'n');
    }
    // Pale cream entablature beam + red-brick spandrel parapet band
    k.box(PLASTER, 0, 4.98, 0.2, len + 0.1, 0.42, 0.52);
    k.box(BRICK, 0, 5.4, 0.2, len + 0.1, 0.52, 0.48);
    k.box(granite, 0, 5.92, 0.24, len + 0.1, 0.12, 0.54);

    // Southern section (z ∈ [-8.8, +6.4]): 2/F & 3/F pale cream stucco classroom storeys (6.04..12.55)
    const southW = 15.2;
    const southCx = len / 2 - southW / 2;
    k.box(creamStucco, southCx, 6.04, 0.04, southW, 6.5, 0.36, 'n');
    solid(k, southCx, 6.04, 0.04, southW, 6.5, 0.36);
    for (let i = 0; i < 4; i++) {
      const wx = southCx - southW / 2 + (i + 0.5) * (southW / 4);
      windowBay(k, wx, 6.6, 0.22, 1.32, 1.85, PLASTER);
      k.box(IRON, wx, 8.6, 0.44, 1.56, 0.06, 0.52, 'n');
      windowBay(k, wx, 9.75, 0.22, 1.32, 1.85, PLASTER);
    }
    k.box(lintel, southCx, 12.54, 0.22, southW + 0.1, 0.48, 0.46, 'n');

    // Northern section (z ∈ [-19.5, -8.8]): pale cream stucco Hall clerestory beneath dark gable roof
    const northW = 10.7;
    const northCx = -len / 2 + northW / 2;
    k.box(creamStucco, northCx, 6.04, 0.04, northW, 2.06, 0.36, 'n');
    for (let i = 0; i < 5; i++) {
      const cx = northCx - northW / 2 + (i + 0.5) * (northW / 5);
      k.box(creamStucco, cx - 1.07, 6.04, 0.2, 0.22, 2.06, 0.18, 'n');
      k.box(recess, cx, 6.55, 0.2, 1.65, 0.9, 0.08, 'n');
    }
  });

  // SE Chamfered Courtyard Stair Tower (rusticated granite G/F doorway + stacked 1×3 windows, solid)
  k.at(8.1, 0, 6.4, -Math.PI * 0.75, () => {
    k.box(granite, 0, G_Y, -0.5, 2.55, 4.2, 1.3, 'n');
    k.box(recess, 0, G_Y, 0.14, 1.18, 2.45, 0.12, 'n');
    k.box(wood, 0, G_Y, 0.18, 1.06, 2.38, 0.08, 'n');
    k.box(BRICK, 0, 0.8, -0.5, 2.55, 11.7, 1.3, 'n');
    solid(k, 0, G_Y, -0.5, 2.55, 15.9, 1.3);
    for (const wy of [2.1, 5.6, 9.1]) {
      windowBay(k, 0, wy, 0.15, 0.92, 1.82, PLASTER);
    }
    brickCornice(k, -1.28, 1.28, 12.4, 0.15, 0.45);
  });
}

/** North Wing facing High Street: rugged granite retaining wall + red-brick wing (G/UG/1/2) & shaded 6-bay court arcade. */
function northWing(k: GeometryBuilder) {
  block(k, STONE, -19.5, 8.1, -25.0, -21.2, BASE_Y, G_Y);
  block(k, BRICK, -19.5, 8.1, -25.0, -21.2, G_Y, 10.55);
  block(k, CONCRETE, -19.6, 8.2, -25.1, -19.4, 10.55, 10.8);
  // Courtyard arcade deck slab + floor above arched walkway
  block(k, STONE, -13.6, 8.1, -21.2, -19.5, BASE_Y, G_Y);
  block(k, BRICK, -13.6, 8.1, -21.2, -19.5, 0.5, 10.55);

  // Outer North face (z = -25.0)
  k.at(-5.7, 0, -25.0, Math.PI, () => {
    const w = 27.6;
    const bays = 8;
    const span = w / bays;
    k.box(granite, 0, G_Y - 0.15, 0.16, w + 0.2, 0.28, 0.36, 'n');
    for (let i = 0; i <= bays; i++) {
      const px = -w / 2 + i * span;
      k.box(STONE, px, BASE_Y, 0.22, 0.65, G_Y - BASE_Y, 0.56, 'n');
      solid(k, px, BASE_Y, 0.22, 0.65, G_Y - BASE_Y, 0.56);
    }
    for (let i = 0; i < bays; i++) {
      const cx = -w / 2 + (i + 0.5) * span;
      // G/F bricked-up Roman arch recesses with upper clerestory glazed transoms (AMO DM101)
      k.box(recess, cx, G_Y + 0.35, 0.04, 1.86, 3.1, 0.08, 'n');
      k.box(lintel, cx, G_Y + 0.35, 0.08, 1.66, 2.0, 0.08, 'n');
      k.box(glass, cx, G_Y + 2.5, 0.1, 1.56, 0.78, 0.06, 'n');
      k.box(granite, cx, G_Y + 2.43, 0.12, 1.76, 0.12, 0.16, 'n');
      // UG/1/2 classroom clean 1×3 windows
      windowBay(k, cx, 1.0, 0, 1.24, 2.1, PLASTER);
      windowBay(k, cx, 4.5, 0, 1.24, 2.1, PLASTER);
      windowBay(k, cx, 7.9, 0, 1.24, 2.0, PLASTER);
    }
    for (const y of [0.35, 3.85, 7.25]) k.box(lintel, 0, y, 0.04, w, 0.14, 0.14, 'n');
    quoins(k, w / 2 - 0.28, G_Y, 10.4, 0.05, 0.52);
    brickCornice(k, -w / 2, w / 2, 10.45, 0, 0.55);
  });

  // Inner Courtyard (South) face (z = -19.5), centered across court x ∈ [-13.6, 8.1]
  k.at(-2.75, 0, -19.5, 0, () => {
    const w = 21.7;
    const bays = 6;
    const span = w / bays;
    arcade(k, BRICK, -w / 2, w / 2, G_Y, 0.18, 3.9, bays, 0.54, 2.55, true);
    k.box(recess, 0, G_Y, -1.64, w, 3.9, 0.08, 'n');
    for (let i = 0; i < bays; i++) {
      const cx = -w / 2 + (i + 0.5) * span;
      if (i % 3 === 1) k.box(wood, cx, G_Y, -1.58, 1.12, 2.35, 0.06, 'n');
      else windowBay(k, cx, G_Y + 0.9, -1.58, 1.24, 1.55, PLASTER);
      windowBay(k, cx, 1.35, 0, 1.24, 2.1, PLASTER);
      windowBay(k, cx, 4.75, 0, 1.24, 2.1, PLASTER);
      windowBay(k, cx, 8.05, 0, 1.24, 1.95, PLASTER);
    }
    for (const y of [0.6, 4.05, 7.4]) k.box(lintel, 0, y, 0.04, w, 0.14, 0.14, 'n');
    brickCornice(k, -w / 2, w / 2, 10.45, 0, 0.55);
  });
}

/** 2000 modern 5-storey (G, UG, 1, 2, 3) terracotta-tiled West Wing (clean aluminum glazing, zero shader noise). */
function westWing2000(k: GeometryBuilder) {
  block(k, STONE, -19.5, -13.6, -19.5, 6.4, BASE_Y, G_Y);
  block(k, modernTile, -19.5, -13.6, -19.5, 6.4, G_Y, 14.1);
  block(k, modernConcrete, -19.6, -13.5, -19.6, 6.5, 14.1, 14.6);
  // Modest rooftop lift/stair overrun box
  block(k, modernConcrete, -18.8, -14.8, -6.5, -1.5, 14.6, 16.6);

  // Inner Courtyard (East) face (x = -13.6)
  k.at(-13.6, 0, -6.55, Math.PI / 2, () => {
    const mainLen = 20.0;
    const startX = -12.95;
    // G/F grey concrete plinth base
    k.box(modernConcrete, startX + mainLen / 2, G_Y, 0.2, mainLen, 3.5, 0.36, 'n');
    for (let b = 0; b < 4; b++) {
      const bx = startX + (b + 0.5) * (mainLen / 4);
      windowBay(k, bx, G_Y + 0.9, 0.39, 3.1, 1.65, modernConcrete);
    }
    // 4 upper open horizontal corridor gallery levels (UG, 1, 2, 3 = 4 × 3.5 m)
    for (let fl = 0; fl < 4; fl++) {
      const fy = G_Y + 3.5 + fl * 3.5;
      k.box(modernTile, startX + mainLen / 2, fy, 0.24, mainLen, 1.1, 0.4, 'n');
      k.box(recess, startX + mainLen / 2, fy + 1.1, 0.08, mainLen - 0.6, 2.05, 0.08, 'n');
      for (let b = 0; b < 4; b++) {
        const bx = startX + (b + 0.5) * (mainLen / 4);
        k.box(modernTile, startX + b * (mainLen / 4), fy, 0.28, 0.86, 3.5, 0.48, 'n');
        for (const sx of [-0.65, 0.65]) k.box(recess, bx + sx, fy + 0.42, 0.45, 0.32, 0.26, 0.04, 'n');
        k.box(glass, bx, fy + 1.35, 0.14, 3.6, 1.55, 0.05, 'n');
        for (let m = -1; m <= 1; m++) k.box(PLASTER, bx + m * 0.9, fy + 1.35, 0.18, 0.06, 1.55, 0.04, 'n');
        k.box(PLASTER, bx, fy + 2.12, 0.18, 3.6, 0.06, 0.04, 'n');
      }
      k.box(modernTile, startX + mainLen, fy, 0.28, 0.86, 3.5, 0.48, 'n');
      k.box(modernConcrete, startX + mainLen / 2, fy + 3.18, 0.28, mainLen + 0.96, 0.32, 0.56, 'n');
    }
    // South stair/service bay with narrow vertical slotted windows
    const stairCx = 10.0;
    for (let s = 0; s < 5; s++) {
      const sx = stairCx - 2.0 + s * 0.96;
      k.box(recess, sx, 10.6, 0.08, 0.36, 2.3, 0.06, 'n');
      k.box(recess, sx, 7.1, 0.08, 0.36, 1.9, 0.06, 'n');
    }
  });

  // Outer West face (x = -19.5): 5 storeys × 7 bays clean aluminum windows + horizontal concrete bands
  k.at(-19.5, 0, -6.55, -Math.PI / 2, () => {
    const len = 25.9;
    for (let fl = 0; fl < 5; fl++) {
      const fy = G_Y + fl * 3.5;
      k.box(modernConcrete, 0, fy + 3.18, 0.08, len + 0.1, 0.3, 0.22, 'n');
      for (let b = 0; b < 7; b++) {
        const bx = -len / 2 + (b + 0.5) * (len / 7);
        windowBay(k, bx, fy + 1.0, 0.02, 1.85, 1.65, modernConcrete);
      }
    }
  });
}

/** Central green basketball quadrangle at G/F (`G_Y = -3.40`) with crisp lines & steel truss hoops. */
function sportsCourt(k: GeometryBuilder) {
  function line(x: number, z: number, w: number, d: number, style: Style = PLASTER) {
    const l = x - w / 2;
    const r = x + w / 2;
    k.quad(style, [l, 0, z + d / 2], [r, 0, z + d / 2], [r, 0, z - d / 2], [l, 0, z - d / 2]);
  }
  block(k, STONE, -13.6, 8.1, -19.5, 6.4, BASE_Y, G_Y - 0.08);
  block(k, courtEdge, -13.6, 8.1, -19.5, 6.4, G_Y - 0.08, G_Y - 0.01);
  k.box(court, -2.75, G_Y - 0.01, -6.55, 20.3, 0.02, 24.4, 'b');

  const yellowLine = paint('#d9b94e');
  k.at(-2.75, G_Y + 0.015, -6.55, 0, () => {
    for (const side of [-1, 1]) {
      line(0, 10.6 * side, 18.8, 0.08);
      line(side * 9.4, 0, 0.08, 21.2);
      line(0, side * 5.2, 18.8, 0.06, yellowLine);
      line(side * 4.8, 0, 0.08, 4.0);
      for (const z of [-2.0, 2.0]) line(side * 7.1, z, 4.6, 0.08);

      k.at(side * 9.3, 0, 0, (-side * Math.PI) / 2, () => {
        for (const px of [-0.45, 0.45]) {
          k.box(IRON, px, 0, -0.55, 0.1, 3.05, 0.1, 'tb');
          roundPost(k, px, 0, -0.55, 0.07, 3.05, true);
        }
        k.box(IRON, 0, 2.95, -0.35, 1.0, 0.1, 0.65, 'tb');
        k.box(IRON, 0, 2.55, -0.1, 1.0, 0.08, 0.9, 'tb');
        k.box(PLASTER, 0, 2.55, 0.1, 1.5, 1.0, 0.05);
        k.box(IRON, 0, 2.55, 0.13, 0.56, 0.42, 0.04);
        k.add(
          paint('#b54229'),
          new TorusGeometry(0.24, 0.03, 5, 12),
          new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 2.66, 0.36),
        );
      });
    }
    line(0, 0, 18.8, 0.08);
    line(0, 0, 0.08, 21.2);
    for (let i = 0; i < 20; i++) {
      k.quad(PLASTER, circle(i, 1.8), circle(i + 1, 1.8), circle(i + 1, 1.72), circle(i, 1.72));
    }
  });
}

/** Real-world HK traffic signal pole with 3-aspect vehicle head, pedestrian man box & push-button. */
function trafficSignal(k: GeometryBuilder, wx: number, wz: number, yaw: number, lights: 'cars' | 'people') {
  const lx = wx - OX;
  const lz = wz - OZ;
  const ly = groundY(wx, wz) - OY;
  k.at(lx, ly, lz, yaw, () => {
    k.add(poleGrey, new CylinderGeometry(0.065, 0.075, 4.1, 10), move(0, 2.05, 0));
    k.add(PLASTER, new CylinderGeometry(0.078, 0.078, 0.38, 10), move(0, 1.2, 0));
    roundPost(k, 0, 0, 0, 0.09, 4.1, true);
    if (lights === 'people') {
      k.box(signalBlack, 0.19, 2.15, 0.02, 0.22, 0.52, 0.22, 'tb');
      k.box(redMan, 0.31, 2.45, 0.02, 0.02, 0.14, 0.14, 'tb');
      k.box(greenMan, 0.31, 2.24, 0.02, 0.02, 0.14, 0.14, 'tb');
      k.box(bollardYellow, 0.11, 1.05, 0.0, 0.1, 0.26, 0.14, 'tb');
      return;
    }
    // 3-aspect black traffic head
    k.box(signalBlack, 0, 3.15, 0.14, 0.32, 0.92, 0.2, 'tb');
    k.add(
      redLens,
      new CylinderGeometry(0.1, 0.1, 0.04, 10),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 3.86, 0.25),
    );
    k.add(
      amberLens,
      new CylinderGeometry(0.1, 0.1, 0.04, 10),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 3.61, 0.25),
    );
    k.add(
      greenLens,
      new CylinderGeometry(0.1, 0.1, 0.04, 10),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 3.36, 0.25),
    );
  });
}

/** Red circular HK "No Entry" sign mounted on grey pole. */
function noEntrySign(k: GeometryBuilder, wx: number, wz: number, yaw: number) {
  const ly = groundY(wx, wz) - OY;
  k.at(wx - OX, ly, wz - OZ, yaw, () => {
    k.add(poleGrey, new CylinderGeometry(0.04, 0.045, 2.6, 8), move(0, 1.3, 0));
    roundPost(k, 0, 0, 0, 0.055, 2.6, true);
    k.add(
      signRed,
      new CylinderGeometry(0.32, 0.32, 0.04, 16),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 2.55, 0),
    );
    k.box(PLASTER, 0, 2.49, 0.028, 0.44, 0.11, 0.02, 'tb');
    // the back is plain
    k.add(
      poleGrey,
      new CylinderGeometry(0.32, 0.32, 0.01, 16),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 2.55, -0.025),
    );
  });
}

/** Segment of HK Type 2 galvanized steel pedestrian guardrail along kerb between two world XZ points. */
function guardrailRun(k: GeometryBuilder, x0: number, z0: number, x1: number, z1: number) {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  if (dist < 0.8) return;
  const bays = Math.max(1, Math.round(dist / 1.8));
  for (let i = 0; i < bays; i++) {
    const t0 = i / bays;
    const t1 = (i + 1) / bays;
    const ax = x0 + (x1 - x0) * t0;
    const az = z0 + (z1 - z0) * t0;
    const bx = x0 + (x1 - x0) * t1;
    const bz = z0 + (z1 - z0) * t1;
    const ay = groundY(ax, az) - OY;
    const by = groundY(bx, bz) - OY;
    const midX = (ax + bx) / 2 - OX;
    const midZ = (az + bz) / 2 - OZ;
    const midY = (ay + by) / 2;
    const bayLen = Math.hypot(bx - ax, bz - az);
    const ry = Math.atan2(bx - ax, bz - az);
    k.at(midX, midY, midZ, ry, () => {
      // Posts at bay ends
      k.box(hkRail, 0, 0, -bayLen / 2, 0.05, 0.98, 0.05, 'tb');
      if (i === bays - 1) k.box(hkRail, 0, 0, bayLen / 2, 0.05, 0.98, 0.05, 'tb');
      // Top & bottom horizontal rails
      k.box(hkRail, 0, 0.93, 0, 0.05, 0.05, bayLen, 'tb');
      k.box(hkRail, 0, 0.16, 0, 0.045, 0.04, bayLen, 'tb');
      // Vertical steel infill bars
      const bars = Math.max(4, Math.floor(bayLen / 0.22));
      for (let b = 1; b < bars; b++) {
        k.box(hkRail, 0, 0.18, -bayLen / 2 + (b * bayLen) / bars, 0.022, 0.75, 0.022, 'tb');
      }
      solid(k, 0, 0, 0, 0.08, 1.0, bayLen);
    });
  }
}

function kerbPts(r: ReturnType<typeof road>, xMin: number, xMax: number, zMin: number, zMax: number, side: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i < r.n; i++) {
    const wx = r.x[i] - r.tz[i] * side * (r.hw + 0.35);
    const wz = r.z[i] + r.tx[i] * side * (r.hw + 0.35);
    if (wx >= xMin && wx <= xMax && wz >= zMin && wz <= zMax) pts.push([wx, wz]);
  }
  return pts;
}

/** Real-world Bonham Rd / Western St crossing, yellow box junction, signals, No Entry signs, bollards, cabinet, bin & guardrails. */
function streetSurroundings(k: GeometryBuilder) {
  // 1. Yellow Box Junction (黃格仔) across Bonham Rd / Western St intersection center (strictly flat decal at +0.035)
  const jbX0 = 169.5;
  const jbX1 = 179.0;
  const jbZ0 = -50.2;
  const jbZ1 = -41.2;
  const jbY = (wx: number, wz: number) => groundY(wx, wz) - OY + 0.035;
  const drawStrip = (x0: number, z0: number, x1: number, z1: number, w = 0.16) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const nx = (-dz / len) * (w / 2);
    const nz = (dx / len) * (w / 2);
    k.quad(
      yellowBox,
      [x0 - nx - OX, jbY(x0 - nx, z0 - nz), z0 - nz - OZ],
      [x0 + nx - OX, jbY(x0 + nx, z0 + nz), z0 + nz - OZ],
      [x1 + nx - OX, jbY(x1 + nx, z1 + nz), z1 + nz - OZ],
      [x1 - nx - OX, jbY(x1 - nx, z1 - nz), z1 - nz - OZ],
    );
  };
  drawStrip(jbX0, jbZ0, jbX1, jbZ0, 0.18);
  drawStrip(jbX1, jbZ0, jbX1, jbZ1, 0.18);
  drawStrip(jbX1, jbZ1, jbX0, jbZ1, 0.18);
  drawStrip(jbX0, jbZ1, jbX0, jbZ0, 0.18);
  for (let d = -6; d <= 6; d += 2) {
    drawStrip(
      Math.max(jbX0, jbX0 + d),
      Math.max(jbZ0, jbZ0 - d),
      Math.min(jbX1, jbX1 + d),
      Math.min(jbZ1, jbZ1 - d),
      0.12,
    );
    drawStrip(
      Math.max(jbX0, jbX0 + d),
      Math.min(jbZ1, jbZ1 + d),
      Math.min(jbX1, jbX1 + d),
      Math.max(jbZ0, jbZ0 + d),
      0.12,
    );
  }

  // 2. Traffic light poles at the 4 junction corners (strictly on pavement/kerb, clear of carriageways!)
  trafficSignal(k, 166.4, -49.6, -1.14, 'cars'); // at the kerb, for cars coming up Bonham Road
  trafficSignal(k, 168.9, -58.5, 0, 'people'); // the crossing of Western Street, seen from the other side
  trafficSignal(k, 179.9, -57.5, Math.PI, 'people');
  trafficSignal(k, 181.8, -57.2, 2.06, 'cars'); // for cars coming down Bonham Road

  // 3. Two red circular "No Entry" signs flanking Western Street mouth
  noEntrySign(k, 169.1, -60.2, 0.05);
  noEntrySign(k, 179.8, -59.5, -0.05);

  // 4. Two yellow keep-left bollards at Western St crossing kerbs
  for (const [bx, bz] of [
    [169.2, -55.4],
    [179.6, -55.0],
  ]) {
    const by = groundY(bx, bz) - OY;
    k.at(bx - OX, by, bz - OZ, 0, () => {
      k.box(bollardYellow, 0, 0, 0, 0.24, 0.88, 0.14, 'tb');
      k.box(signalBlack, 0, 0, 0, 0.26, 0.14, 0.16, 'tb');
      roundPost(k, 0, 0, 0, 0.14, 0.88, true);
    });
  }

  // 5. Grey steel traffic signal controller cabinet at the kerb, east of the signal
  const cabX = 167.7;
  const cabZ = -50.2;
  k.at(cabX - OX, groundY(cabX, cabZ) - OY, cabZ - OZ, 0.42, () => {
    k.box(poleGrey, 0, 0, 0, 0.78, 1.28, 0.42, 'tb');
    k.box(graniteDark, 0, 0, 0, 0.84, 0.14, 0.48, 'tb');
    solid(k, 0, 0, 0, 0.82, 1.3, 0.44);
  });

  // 6. Street name plates along Western Street, one on each side, as in photographs of 2019 and 2022: one post by the
  // school's east wing, two posts across the road, and none on the curved corner
  const plate = signUV(
    'p',
    PLATES.findIndex((p) => p.zh === '西邊街'),
  );
  for (const [px, pz, posts] of [
    [169.4, -73.5, [0]],
    [179.7, -61.5, [-0.36, 0.36]],
  ] as const)
    k.at(px - OX, groundY(px, pz) - OY, pz - OZ, 1.54, () => {
      for (const dx of posts) {
        k.box(poleGrey, dx, 0, 0, 0.055, 2.35, 0.055, 'tb');
        roundPost(k, dx, 0, 0, 0.04, 2.35, true);
      }
      solid(k, 0, 2.1, 0, 0.96, 0.34, 0.07);
      k.box(PLASTER, 0, 2.1, 0, 0.96, 0.34, 0.07, 'tb');
      for (const s of [-1, 1])
        k.quad(
          { mat: 'sign', a: [0, 0, 0.1, 0] },
          [-0.46 * s, 2.13, 0.04 * s],
          [0.46 * s, 2.13, 0.04 * s],
          [0.46 * s, 2.41, 0.04 * s],
          [-0.46 * s, 2.41, 0.04 * s],
          plate,
        );
    });

  // 7. Orange HK litter bin & small red-brick utility pillar outside SW pavilions
  const bX = 132.4;
  const bZ = -52.8;
  k.at(bX - OX, groundY(bX, bZ) - OY, bZ - OZ, 0.4, () => {
    k.add(binOrange, new CylinderGeometry(0.28, 0.25, 0.96, 8), move(0, 0.48, 0));
    k.box(IRON, 0, 0.72, 0, 0.56, 0.12, 0.2);
    roundPost(k, 0, 0, 0, 0.28, 0.98);
  });
  k.at(-17.3, groundY(OX - 17.3, OZ + 14.3) - OY, 14.3, 0, () => {
    k.box(BRICK, 0, -0.3, 0, 0.9, 2.15, 0.65, 'n');
    k.box(graniteDark, 0, 1.85, 0, 1.0, 0.14, 0.75, 'tb');
    solid(k, 0, -0.3, 0, 0.9, 2.29, 0.65);
  });

  // 8. HK Type 2 galvanized steel pedestrian guardrails hugging exact Bonham Rd & Western St kerbs
  const pfl = road('PFL');
  const chain = (pts: [number, number][]) => {
    for (let i = 0; i < pts.length - 1; i += 2) {
      const j = Math.min(pts.length - 1, i + 2);
      guardrailRun(k, pts[i][0], pts[i][1], pts[j][0], pts[j][1]);
    }
  };
  // Bonham Rd north kerb (skip crossing c=163 around x=164, and keep clear of garden gateway around x=151.4)
  chain(kerbPts(pfl, 126, 149.8, -56, -42, 1));
  chain(kerbPts(pfl, 153.2, 161.2, -56, -42, 1));
  chain(kerbPts(pfl, 166.8, 168.5, -56, -42, 1));
  // Western St west kerb (skip crossing c=128 around z=-57)
  const wes = road('WES');
  chain(kerbPts(wes, 165, 173, -98, -60.5, 1));
}

export function kingsCollege(k: GeometryBuilder) {
  portico(k);
  cornerPavilions(k);
  gardenWing(k);
  garden(k);
  swPavilion(k);
  eastWingAndHall(k);
  northWing(k);
  westWing2000(k);
  sportsCourt(k);
  streetSurroundings(k);
}
