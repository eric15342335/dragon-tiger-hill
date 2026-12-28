/**
 * Citybus (城巴) Hong Kong double-decker bus based on the Alexander Dennis Enviro400 (2-axle 10.6 m HK spec).
 * Vibrant Citybus canary yellow primary bodywork with royal blue and red corporate accent bands, white pinstripes,
 * domed upper front brow with HK tree-guard rail, wraparound windscreens, dual pod headlamps, Hanover destination
 * board, two glazed nearside doors, roof A/C pod and transparent double-deck glazing.
 */
import { CylinderGeometry, Matrix4, TorusGeometry } from 'three/webgpu';

import type { GeometryBuilder, V3 } from '../../core/geometry/geometry-builder';
import { LINING } from './cabin';
import { beam, body, CHROME, GLASS, HEAD, PANE, PLATE_F, PLATE_R, TAIL, TRIM } from './coachwork';
import { capRing, coachWheelArches, floorRing, roundedRing, windowGrid, wrapRings } from './loft';

/** Metres. HK-spec 2-axle Alexander Dennis Enviro400 proportions. */
export const BUS = { L: 10.6, W: 2.5, H: 4.3, axle: [3.4, -3.05], wheel: 0.48 } as const;

const CITY_YELLOW = body('#f4c418', 0.28, 0.1);
const CITY_BLUE = body('#0f4c9c', 0.3, 0.14);
const CITY_RED = body('#d62828', 0.3, 0.12);
const PIN_WHITE = body('#f4f4ef', 0.34, 0.05);
const SEAL = body('#181c20', 0.48, 0.1);
const AC_WHITE = body('#dedcd4', 0.42, 0.12);
const AMBER = body('#ff9a1f', 0.3, 0, 0.55, 4);
const REVERSE = body('#d9e0e5', 0.25, 0.2);
const CAB_LIGHT = body('#ffe7bd', 0.45, 0, 1.15, 0);
const SEAT = body('#2d4a7c', 0.85);
const tinted = { ...PANE, a: [0.54, 0, 0, 0] as [number, number, number, number] };

const HALF_W = BUS.W / 2;
const FRONT = BUS.L / 2;
const REAR = BUS.L / 2;
const LOW = 0.32;

const SEG_FRONT = 6;
const SEG_LEFT = 13;
const SEG_REAR = 20;
const SEG_RIGHT = 27;

function shell(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  const skirt = roundedRing(LOW, HALF_W, FRONT, REAR, 0.16, 6);
  const lowSill = roundedRing(1.06, HALF_W, FRONT, REAR, 0.16, 6);
  const lowTop = roundedRing(2.14, HALF_W, FRONT - 0.02, REAR, 0.16, 6);
  const upSill = roundedRing(2.68, HALF_W, FRONT - 0.05, REAR, 0.16, 6);
  const upTop = roundedRing(3.96, HALF_W - 0.03, FRONT - 0.1, REAR - 0.02, 0.17, 6);
  const brow = roundedRing(4.18, HALF_W - 0.08, FRONT - 0.18, REAR - 0.06, 0.18, 6);
  const crown = roundedRing(BUS.H, HALF_W - 0.24, FRONT - 0.34, REAR - 0.16, 0.2, 6);

  // Lower skirt in Citybus blue below yellow flanks with circular wheel-arch cutouts.
  wrapRings(k, CITY_BLUE, skirt, roundedRing(0.68, HALF_W, FRONT, REAR, 0.16, 6), [SEG_LEFT, SEG_RIGHT]);
  wrapRings(k, CITY_YELLOW, roundedRing(0.68, HALF_W, FRONT, REAR, 0.16, 6), lowSill, [SEG_LEFT, SEG_RIGHT]);
  coachWheelArches(k, CITY_YELLOW, TRIM, HALF_W, LOW, 1.06, FRONT - 0.16, REAR - 0.16, BUS.axle, 0.58, 0.62, 0.34, 18);

  // Lower deck glass band.
  wrapRings(k, CITY_YELLOW, lowSill, lowTop, [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]);
  // Inter-deck band in Citybus yellow with red & blue corporate waist stripes.
  wrapRings(k, CITY_YELLOW, lowTop, upSill);
  // Upper deck glass band.
  wrapRings(k, CITY_YELLOW, upSill, upTop, [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]);

  // Smooth domed roof brow & crown in Citybus yellow.
  wrapRings(k, CITY_YELLOW, upTop, brow);
  wrapRings(k, CITY_YELLOW, brow, crown);
  capRing(k, CITY_YELLOW, crown, BUS.H + 0.02);
  floorRing(k, TRIM, skirt);

  // Glazing quads shared identically between transparent `glass` and opaque `shut`,
  // surrounded by dark rubber gasket trim and subdivided so far-LOD simplification never bleeds yellow over windscreens.
  const target = glass ?? k;
  const winStyle = open ? tinted : GLASS;
  const putWindow = (a: V3, b: V3, c: V3, d: V3, cols: number, rows: number, frontOrRear: boolean) => {
    if (frontOrRear) {
      const zOut = a[2] > 0 ? 0.008 : -0.008;
      // Dark rubber gasket perimeter frames the opening and buffers glass from neighbouring yellow paint.
      if (!open) k.quad(SEAL, a, b, c, d);
      const inset = (p: V3, sx: number, sy: number): V3 => [p[0] + sx, p[1] + sy, p[2] + (open ? 0 : zOut)];
      const [dx, dy] = [0.025, 0.025];
      const [xa, xb] = a[0] < b[0] ? [dx, -dx] : [-dx, dx];
      windowGrid(
        target,
        winStyle,
        inset(a, xa, dy),
        inset(b, xb, dy),
        inset(c, xb, -dy),
        inset(d, xa, -dy),
        cols,
        rows,
      );
    } else {
      windowGrid(target, winStyle, a, b, c, d, cols, rows);
    }
  };
  for (const [b, t] of [
    [lowSill, lowTop],
    [upSill, upTop],
  ] as const) {
    putWindow(b[SEG_FRONT], b[SEG_FRONT + 1], t[SEG_FRONT + 1], t[SEG_FRONT], 4, 2, true);
    for (const seg of [SEG_LEFT, SEG_RIGHT]) {
      putWindow(b[seg], b[(seg + 1) % b.length], t[(seg + 1) % t.length], t[seg], 6, 2, false);
    }
    // Lower rear is the engine bay; upper rear has the classic wide Enviro400 window.
    if (b === upSill) putWindow(b[SEG_REAR], b[SEG_REAR + 1], t[SEG_REAR + 1], t[SEG_REAR], 4, 2, true);
    else k.quad(CITY_YELLOW, b[SEG_REAR], b[SEG_REAR + 1], t[SEG_REAR + 1], t[SEG_REAR]);
  }
  // Thin dark gasket borders around both front windscreens on the open mesh too.
  for (const [y0, y1, z0, z1] of [
    [1.06, 2.14, FRONT, FRONT - 0.02],
    [2.68, 3.96, FRONT - 0.05, FRONT - 0.1],
  ]) {
    k.box(SEAL, 0, y0, z0 - 0.01, BUS.W - 0.3, 0.04, 0.05);
    k.box(SEAL, 0, y1 - 0.04, z1 - 0.01, BUS.W - 0.3, 0.04, 0.05);
  }

  // Citybus corporate roof A/C unit with radiator grilles.
  k.box(AC_WHITE, 0, BUS.H - 0.01, -1.65, 1.98, 0.22, 3.85);
  for (let i = -4; i <= 4; i++) k.box(TRIM, 0, BUS.H + 0.21, -1.65 + i * 0.36, 1.56, 0.016, 0.14);
  // Lower chassis tray.
  k.box(TRIM, 0, LOW - 0.12, 0, 2.15, 0.18, BUS.L - 0.5);
}

function liveryAndPillars(k: GeometryBuilder, open: boolean) {
  for (const side of [-1, 1]) {
    const x = side * (HALF_W + 0.012);
    // Citybus corporate waist ribbons: royal blue lower, white pin, bright red upper.
    k.box(CITY_BLUE, x, 0.62, 0, 0.022, 0.11, BUS.L - 0.34);
    k.box(PIN_WHITE, x, 0.73, 0, 0.022, 0.032, BUS.L - 0.34);
    k.box(CITY_RED, x, 0.762, 0, 0.022, 0.09, BUS.L - 0.34);
    // Inter-deck corporate stripe band.
    k.box(CITY_BLUE, x, 2.18, 0, 0.022, 0.16, BUS.L - 0.34);
    k.box(PIN_WHITE, x, 2.34, 0, 0.022, 0.04, BUS.L - 0.34);
    k.box(CITY_RED, x, 2.38, 0, 0.022, 0.18, BUS.L - 0.34);
    // Upper blue cantrail flash near the rear.
    k.box(CITY_BLUE, x, 3.98, -2.6, 0.022, 0.16, 4.9);
    // Rear-quarter blue & red sweeping block accent (post-2023 Citybus identity).
    k.box(CITY_BLUE, x + side * 0.004, 1.08, -4.45, 0.02, 1.04, 1.35);
    k.box(CITY_RED, x + side * 0.004, 2.7, -4.65, 0.02, 1.24, 0.95);
    // Black window mullions dividing each deck into 7 clean bays.
    for (let i = 0; i < 6; i++) {
      const z = -3.7 + i * 1.48;
      k.box(SEAL, x, 1.06, z, 0.024, 1.08, 0.075);
      k.box(SEAL, x, 2.68, z, 0.024, 1.28, 0.075);
    }
    // Illuminated interior light strip visible on far LOD (`shut`).
    if (!open) {
      for (const y of [1.94, 3.74]) k.box(CAB_LIGHT, x + side * 0.004, y, 0, 0.018, 0.14, BUS.L - 0.8);
    }
  }
  // Wrap blue/red waist stripes across the front face between decks.
  k.box(CITY_BLUE, 0, 2.18, FRONT - 0.015, BUS.W - 0.24, 0.08, 0.04);
  k.box(CITY_RED, 0, 2.6, FRONT - 0.042, BUS.W - 0.24, 0.08, 0.04);
  // Rear engine bay corporate colour blocks.
  k.box(CITY_BLUE, 0, 0.36, -REAR - 0.008, BUS.W - 0.28, 0.34, 0.04);
  k.box(CITY_RED, 0, 2.18, -REAR - 0.008, BUS.W - 0.28, 0.2, 0.04);
  k.box(CITY_BLUE, 0, 2.38, -REAR - 0.008, BUS.W - 0.28, 0.18, 0.04);
}

function doorsAndFittings(k: GeometryBuilder) {
  // Nearside (+X) front boarding door & mid-ship double exit door.
  const door = (z: number, width: number) => {
    k.box(SEAL, HALF_W + 0.026, LOW + 0.02, z, 0.032, 2.02, width);
    for (const s of [-1, 1]) {
      k.box(GLASS, HALF_W + 0.042, LOW + 0.24, z + s * width * 0.24, 0.02, 1.66, width * 0.42);
      k.box(CHROME, HALF_W + 0.056, LOW + 0.32, z + s * 0.05, 0.016, 1.24, 0.02);
    }
  };
  door(FRONT - 0.96, 0.94);
  door(0.45, 1.38);

  // Front Hanover orange LED destination display recess.
  k.box(SEAL, 0, 2.16, FRONT - 0.01, 2.18, 0.48, 0.12);
  // Side route number display box near front door.
  k.box(SEAL, HALF_W + 0.022, 1.72, FRONT - 1.9, 0.03, 0.34, 0.62);

  // HK upper-deck front tree-guard rail protecting the curved brow glass.
  for (const x of [-0.95, 0, 0.95]) k.box(SEAL, x, 3.6, FRONT - 0.015, 0.052, 0.62, 0.085);
  beam(k, SEAL, [-1.06, 3.92, FRONT + 0.035], [1.06, 3.92, FRONT + 0.035], 0.055);

  // Extended bus wing mirrors.
  for (const s of [-1, 1]) {
    k.box(SEAL, s * (HALF_W + 0.14), 2.48, FRONT - 0.08, 0.32, 0.045, 0.06);
    k.box(SEAL, s * (HALF_W + 0.26), 2.16, FRONT - 0.04, 0.12, 0.38, 0.16);
    k.box(CHROME, s * (HALF_W + 0.31), 2.19, FRONT - 0.12, 0.016, 0.32, 0.09);
  }
  // Front windscreen wipers.
  for (const x of [-0.55, 0.55]) beam(k, SEAL, [x, 1.12, FRONT + 0.02], [x + 0.38, 1.56, FRONT + 0.01], 0.022);
}

function faceAndRear(k: GeometryBuilder) {
  // Contoured Enviro400 front bumper, central dark grille & dual circular pod headlamps.
  k.box(SEAL, 0, 0.52, FRONT + 0.018, 1.16, 0.34, 0.06);
  for (let i = 0; i < 4; i++) k.box(TRIM, 0, 0.58 + i * 0.065, FRONT + 0.042, 1.04, 0.026, 0.025);
  k.box(PLATE_F, 0, 0.4, FRONT + 0.018, 0.52, 0.125, 0.02);
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 0.9, 0.5, FRONT + 0.005, 0.42, 0.24, 0.06);
    for (const dx of [-0.09, 0.09])
      k.add(
        HEAD,
        new CylinderGeometry(0.068, 0.068, 0.04, 14).rotateX(Math.PI / 2),
        new Matrix4().makeTranslation(s * 0.9 + dx, 0.62, FRONT + 0.025),
      );
    k.box(AMBER, s * 1.12, 0.58, FRONT + 0.02, 0.09, 0.12, 0.04);
  }

  // Rear engine radiator louvres, vertical LED tail-lamp pods & registration plate.
  k.box(SEAL, 0, 0.78, -REAR - 0.01, 1.62, 1.12, 0.04);
  for (let i = 0; i < 9; i++) k.box(TRIM, 0, 0.86 + i * 0.11, -REAR - 0.028, 1.5, 0.04, 0.02);
  k.box(PLATE_R, 0, 0.44, -REAR - 0.016, 0.52, 0.13, 0.02);
  k.box(TAIL, 0, 2.58, -REAR - 0.012, 0.46, 0.055, 0.03);
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 1.04, 0.76, -REAR - 0.005, 0.22, 0.74, 0.05);
    k.box(TAIL, s * 1.04, 1.12, -REAR - 0.02, 0.15, 0.34, 0.03);
    k.box(AMBER, s * 1.04, 0.94, -REAR - 0.02, 0.15, 0.14, 0.03);
    k.box(REVERSE, s * 1.04, 0.79, -REAR - 0.02, 0.15, 0.11, 0.03);
  }
}

function interior(k: GeometryBuilder) {
  // Lower deck floor, driver cab enclosure & inter-deck slab.
  k.box(LINING, 0, 0.56, 0, 2.28, 0.08, 9.8, 'b');
  k.box(LINING, 0, 2.22, 0, 2.34, 0.14, 9.9, 'tb');
  k.box(LINING, 0, 3.96, 0, 2.24, 0.06, 9.7, 't');
  // Warm interior ceiling strip lights visible through glass.
  for (const s of [-1, 1]) {
    k.box(CAB_LIGHT, s * 0.65, 2.16, -0.3, 0.12, 0.03, 8.2, 't');
    k.box(CAB_LIGHT, s * 0.65, 3.91, -0.3, 0.12, 0.03, 8.2, 't');
  }
  // Driver cab dashboard, steering wheel & rear cab screen behind seat.
  k.box(LINING, -0.58, 0.95, 4.76, 1.12, 0.32, 0.68, 'b');
  k.add(SEAL, new TorusGeometry(0.21, 0.02, 8, 22), new Matrix4().makeRotationX(0.68).setPosition(-0.6, 1.24, 4.44));
  k.box(SEAT, -0.6, 0.68, 3.82, 0.54, 0.16, 0.52);
  k.box(SEAT, -0.6, 0.84, 3.55, 0.52, 0.66, 0.12);
  // Simplified passenger seating rows on both decks for rich see-through silhouette.
  for (let i = 0; i < 8; i++) {
    const z = 2.6 - i * 0.86;
    for (const side of [-1, 1]) {
      k.box(SEAT, side * 0.72, 2.52, z, 0.82, 0.58, 0.12);
      if (i > 1 && i < 7) k.box(SEAT, side * 0.72, 0.8, z, 0.82, 0.58, 0.12);
    }
  }
  // Ensure inner rear engine wall closes lower deck completely.
  k.box(LINING, 0, 0.56, -4.95, 2.3, 1.7, 0.16, 'tb');
}

/** Builds the Citybus (城巴) Alexander Dennis Enviro400 double-decker bus. */
export function bus(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  shell(k, glass);
  liveryAndPillars(k, open);
  doorsAndFittings(k);
  faceAndRear(k);
  if (open) interior(k);
}
