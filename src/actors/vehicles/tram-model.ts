/**
 * Hong Kong Tramways heritage double-decker tramcar ("Ding Ding"), matching the real 1:1 window layout:
 * slender 0.18 m rounded corners giving full-width 3-pane front/rear windscreens on both decks,
 * 6 equal upper-deck side bays, 4 main lower-deck salon bays flanked by end windows (offside) and
 * twin-leaf folding boarding gates (nearside), Pantone HK Tram Green livery with heritage cream waist,
 * cantrail and cambered roof dome, central round headlamp, safety cowcatchers and overhead trolley pole.
 */
import { CylinderGeometry, Matrix4, TorusGeometry } from 'three/webgpu';

import type { GeometryBuilder, V3 } from '../../core/geometry/geometry-builder';
import { LINING } from './cabin';
import { beam, body, CHROME, GLASS, HEAD, PANE, TAIL, TRIM } from './coachwork';
import { capRing, floorRing, roundedRing, windowGrid, wrapRings } from './loft';

/** Metres. Narrow-gauge HK Tramways envelope (8.20 m L, 1.98 m W, 4.15 m roof height). */
export const TRAM = { L: 8.2, W: 1.98, H: 4.15, axle: [1.1, -1.1], wheel: 0.38 } as const;

const TRAM_GREEN = body('#115e3f', 0.28, 0.12);
const CREAM = body('#f0e2b6', 0.34, 0.08);
const WOOD = body('#7c5230', 0.72, 0.05);
const BRASS = body('#c9a24b', 0.26, 0.85);
const ALU = body('#b6bcc0', 0.32, 0.72);
const SEAL = body('#1b211e', 0.55, 0.15);
const AMBER = body('#e6921c', 0.3, 0, 0.5, 4);
const CAB_LIGHT = body('#ffe5b4', 0.45, 0, 1.15, 0);
const tinted = { ...PANE, a: [0.5, 0, 0, 0] as [number, number, number, number] };

const HALF_W = TRAM.W / 2;
const HALF_L = TRAM.L / 2;
const LOW = 0.42;
/** Authentic tight corner radius (~0.18 m) preserving full-width 3-pane windscreens. */
const CORNER_R = 0.18;

const SEG_FRONT = 6;
const SEG_LEFT = 13;
const SEG_REAR = 20;
const SEG_RIGHT = 27;

/** Adds a crisp aluminium/rubber window frame around a horizontal span on a side wall (`+1` left / `-1` right). */
function sidePaneWithFrame(
  k: GeometryBuilder,
  target: GeometryBuilder,
  winStyle: ReturnType<typeof body>,
  open: boolean,
  side: 1 | -1,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  ventY: number,
) {
  const x = side * HALF_W;
  const xGlass = x - side * 0.004;
  // Thin top/bottom/side rubber + aluminium frame strips.
  const zMid = (z0 + z1) / 2;
  const span = Math.abs(z1 - z0);
  k.box(ALU, x + side * 0.006, y0, zMid, 0.022, 0.032, span);
  k.box(ALU, x + side * 0.006, y1 - 0.032, zMid, 0.022, 0.032, span);
  k.box(ALU, x + side * 0.006, y0, z0, 0.022, y1 - y0, 0.032);
  k.box(ALU, x + side * 0.006, y0, z1, 0.022, y1 - y0, 0.032);
  // Signature upper sliding-vent horizontal transom rail (~22% from top).
  k.box(ALU, x + side * 0.008, ventY - 0.022, zMid, 0.024, 0.044, span);
  const a: V3 = [xGlass, y0, side > 0 ? z1 : z0];
  const b: V3 = [xGlass, y0, side > 0 ? z0 : z1];
  const c: V3 = [xGlass, y1, side > 0 ? z0 : z1];
  const d: V3 = [xGlass, y1, side > 0 ? z1 : z0];
  if (!open) {
    // Buffer glass inside dark seal on shut mesh so far LOD preserves crisp window panes.
    k.quad(SEAL, a, b, c, d);
    const zOut = x + side * 0.004;
    const inset = 0.022;
    const za = side > 0 ? z1 - inset : z0 + inset;
    const zb = side > 0 ? z0 + inset : z1 - inset;
    windowGrid(
      k,
      GLASS,
      [zOut, y0 + inset, za],
      [zOut, y0 + inset, zb],
      [zOut, y1 - inset, zb],
      [zOut, y1 - inset, za],
      2,
      2,
    );
  } else {
    windowGrid(target, winStyle, a, b, c, d, 2, 1);
  }
}

/** Smooth 1:1HK Tramways shell with tight 0.18 m end corners and genuine green/cream bands. */
function shell(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  const skirt = roundedRing(LOW, HALF_W, HALF_L, HALF_L, CORNER_R, 6);
  const lowSill = roundedRing(1.08, HALF_W, HALF_L, HALF_L, CORNER_R, 6);
  const lowTop = roundedRing(2.04, HALF_W, HALF_L, HALF_L, CORNER_R, 6);
  const waistLow = roundedRing(2.08, HALF_W + 0.008, HALF_L + 0.006, HALF_L + 0.006, CORNER_R, 6);
  const waistHigh = roundedRing(2.44, HALF_W + 0.008, HALF_L + 0.006, HALF_L + 0.006, CORNER_R, 6);
  const upSill = roundedRing(2.5, HALF_W, HALF_L, HALF_L, CORNER_R, 6);
  const upTop = roundedRing(3.62, HALF_W, HALF_L, HALF_L, CORNER_R, 6);
  const eave = roundedRing(3.96, HALF_W - 0.04, HALF_L - 0.06, HALF_L - 0.06, CORNER_R, 6);
  const crown = roundedRing(TRAM.H, HALF_W - 0.2, HALF_L - 0.18, HALF_L - 0.18, CORNER_R, 6);

  // Lower apron in Pantone HK Tram Green.
  wrapRings(k, TRAM_GREEN, skirt, lowSill);
  // Lower deck glazing band (curved corners remain green; straight flanks/ends built explicitly below).
  wrapRings(k, TRAM_GREEN, lowSill, lowTop, [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]);
  // Inter-deck waist band: cream lining strip + HK Tram Green deck panel + cream upper belt.
  wrapRings(k, CREAM, lowTop, waistLow);
  wrapRings(k, TRAM_GREEN, waistLow, waistHigh);
  wrapRings(k, CREAM, waistHigh, upSill);
  // Upper deck glazing band (curved corners remain green; straight flanks/ends built explicitly below).
  wrapRings(k, TRAM_GREEN, upSill, upTop, [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]);
  // Cantrail & cambered cream roof dome (`capRing` now faces +Y).
  wrapRings(k, TRAM_GREEN, upTop, eave);
  wrapRings(k, CREAM, eave, crown);
  capRing(k, CREAM, crown, TRAM.H + 0.04);
  floorRing(k, TRIM, skirt);

  const target = glass ?? k;
  const winStyle = open ? tinted : GLASS;

  // Front & rear full-width 3-pane windscreens on both decks.
  for (const s of [1, -1] as const) {
    const zEnd = s * HALF_L;
    const zGlass = zEnd + s * (open ? -0.004 : 0.006);
    const putEndPane = (x0: number, x1: number, y0: number, y1: number, ventY: number | null) => {
      const xm = (x0 + x1) / 2;
      const w = x1 - x0;
      k.box(ALU, xm, y0, zEnd + s * 0.006, w, 0.032, 0.022);
      k.box(ALU, xm, y1 - 0.032, zEnd + s * 0.006, w, 0.032, 0.022);
      k.box(ALU, x0, y0, zEnd + s * 0.006, 0.032, y1 - y0, 0.022);
      k.box(ALU, x1, y0, zEnd + s * 0.006, 0.032, y1 - y0, 0.022);
      if (ventY !== null) k.box(ALU, xm, ventY - 0.02, zEnd + s * 0.008, w, 0.04, 0.024);
      const ax = s > 0 ? x0 : x1;
      const bx = s > 0 ? x1 : x0;
      if (!open) {
        k.quad(SEAL, [ax, y0, zEnd], [bx, y0, zEnd], [bx, y1, zEnd], [ax, y1, zEnd]);
        const ins = 0.022;
        const ia = s > 0 ? x0 + ins : x1 - ins;
        const ib = s > 0 ? x1 - ins : x0 + ins;
        windowGrid(
          k,
          GLASS,
          [ia, y0 + ins, zGlass],
          [ib, y0 + ins, zGlass],
          [ib, y1 - ins, zGlass],
          [ia, y1 - ins, zGlass],
          2,
          2,
        );
      } else {
        windowGrid(target, winStyle, [ax, y0, zGlass], [bx, y0, zGlass], [bx, y1, zGlass], [ax, y1, zGlass], 2, 1);
      }
    };
    const endBays: readonly [number, number][] = [
      [-0.81, -0.355],
      [-0.3, 0.3],
      [0.355, 0.81],
    ];
    for (const [x0, x1] of endBays) {
      // Lower deck 3-pane driver windscreen.
      putEndPane(x0, x1, 1.08, 2.04, null);
      // Upper deck 3-pane panoramic windscreen with signature upper sliding vent bar.
      putEndPane(x0, x1, 2.5, 3.62, 3.36);
    }
    // Slender vertical HK Tram Green mullions dividing the 3 windscreen panes.
    for (const mx of [-0.3275, 0.3275]) {
      k.box(TRAM_GREEN, mx, 1.08, zEnd, 0.056, 0.96, 0.055);
      k.box(TRAM_GREEN, mx, 2.5, zEnd, 0.056, 1.12, 0.055);
    }
    // Corner green stiles framing outer windscreens to the 0.18 m rounded corners.
    for (const cx of [-0.81, 0.81]) {
      k.box(TRAM_GREEN, cx, 1.08, zEnd, 0.04, 0.96, 0.05);
      k.box(TRAM_GREEN, cx, 2.5, zEnd, 0.04, 1.12, 0.05);
    }
  }

  // Side walls: 6 equal upper-deck bays both sides; lower deck has 4 central salon bays + end windows / boarding gates.
  const zUpperStart = -3.62;
  const zUpperEnd = 3.62;
  const upperBayCount = 6;
  const upperPillarW = 0.095;
  const upperTotalW = zUpperEnd - zUpperStart;
  const upperBayW = (upperTotalW - upperPillarW * (upperBayCount - 1)) / upperBayCount;

  // Lower deck salon bays span between boarding/cab zones.
  const lowerSalonZ0 = -2.42;
  const lowerSalonZ1 = 2.42;
  const lowerBayCount = 4;
  const lowerPillarW = 0.1;
  const lowerBayW = (lowerSalonZ1 - lowerSalonZ0 - lowerPillarW * (lowerBayCount - 1)) / lowerBayCount;

  for (const side of [1, -1] as const) {
    const x = side * HALF_W;
    // Short green end corner piers linking the side openings to the 0.18 m corners.
    for (const pz of [-3.77, 3.77]) {
      k.box(TRAM_GREEN, x, 1.08, pz, 0.05, 0.96, 0.3);
      k.box(TRAM_GREEN, x, 2.5, pz, 0.05, 1.12, 0.3);
    }
    // Upper deck: 6 equal passenger windows + 5 green pillars.
    for (let i = 0; i < upperBayCount; i++) {
      const z0 = zUpperStart + i * (upperBayW + upperPillarW);
      const z1 = z0 + upperBayW;
      sidePaneWithFrame(k, target, winStyle, open, side, z0, z1, 2.5, 3.62, 3.36);
      if (i < upperBayCount - 1) k.box(TRAM_GREEN, x, 2.5, z1 + upperPillarW / 2, 0.05, 1.12, upperPillarW);
    }
    // Lower deck: 4 main salon passenger windows + 3 green pillars.
    for (let i = 0; i < lowerBayCount; i++) {
      const z0 = lowerSalonZ0 + i * (lowerBayW + lowerPillarW);
      const z1 = z0 + lowerBayW;
      sidePaneWithFrame(k, target, winStyle, open, side, z0, z1, 1.08, 2.04, 1.8);
      if (i < lowerBayCount - 1) k.box(TRAM_GREEN, x, 1.08, z1 + lowerPillarW / 2, 0.05, 0.96, lowerPillarW);
    }
    // Solid green pillars dividing central lower salon from front/rear gate or end-window bays.
    for (const pz of [-2.47, 2.47]) k.box(TRAM_GREEN, x, 1.08, pz, 0.05, 0.96, 0.12);

    if (side < 0) {
      // Offside (-X): authentic front and rear cab/staircase windows matching the 4-bay salon.
      for (const [z0, z1] of [
        [-3.62, -2.53],
        [2.53, 3.62],
      ] as const) {
        sidePaneWithFrame(k, target, winStyle, open, side, z0, z1, 1.08, 2.04, 1.8);
      }
    } else {
      // Nearside (+X): solid boarding/exit gate framing & twin-leaf folding gates cleanly filling the bays.
      for (const zGate of [-3.08, 3.08]) {
        k.box(TRAM_GREEN, x, 1.08, zGate, 0.05, 0.96, 1.1);
        k.box(SEAL, x + 0.012, LOW + 0.02, zGate, 0.036, 1.62, 1.02);
        for (const d of [-1, 1]) {
          k.box(GLASS, x + 0.028, LOW + 0.24, zGate + d * 0.23, 0.02, 1.24, 0.4);
          k.box(BRASS, x + 0.042, LOW + 0.28, zGate + d * 0.045, 0.016, 0.92, 0.022);
        }
      }
    }

    // Heritage cream waist & lower skirt pinstripes along both flanks.
    k.box(CREAM, x + side * 0.01, 0.99, 0, 0.02, 0.04, TRAM.L - 0.38);
    k.box(CREAM, x + side * 0.01, 2.05, 0, 0.02, 0.038, TRAM.L - 0.38);
    if (!open) {
      for (const y of [1.9, 3.48]) k.box(CAB_LIGHT, x + side * 0.002, y, 0, 0.012, 0.12, 7.0);
    }
  }
}

function endsAndFenders(k: GeometryBuilder) {
  for (const s of [-1, 1]) {
    // Recessed upper destination blind (aligned with `TRAM_BLIND`) & lower fleet-number plate.
    k.box(SEAL, 0, 3.73, s * (HALF_L - 0.02), 1.48, 0.33, 0.1);
    k.box(SEAL, 0, 2.12, s * (HALF_L + 0.015), 0.48, 0.28, 0.04);

    // Classic central windscreen wiper on driver's pane.
    beam(k, SEAL, [0.18 * s, 1.13, s * (HALF_L + 0.02)], [-0.08 * s, 1.62, s * (HALF_L + 0.02)], 0.018);

    // Classic single central chrome-bezel round headlight.
    const lampZ = s * (HALF_L + 0.06);
    const housing = new CylinderGeometry(0.165, 0.175, 0.12, 20).rotateX(Math.PI / 2);
    const lens = new CylinderGeometry(0.122, 0.122, 0.03, 20).rotateX(Math.PI / 2);
    k.add(CHROME, housing, new Matrix4().makeTranslation(0, 0.88, lampZ));
    k.add(HEAD, lens, new Matrix4().makeTranslation(0, 0.88, lampZ + s * 0.058));

    // Flanking tail lamps & amber turn indicators.
    for (const side of [-1, 1]) {
      k.box(TAIL, side * 0.56, 0.72, s * (HALF_L + 0.018), 0.12, 0.1, 0.04);
      k.box(AMBER, side * 0.72, 0.72, s * (HALF_L + 0.018), 0.09, 0.1, 0.04);
    }
    // Black metal mesh safety fender ("cowcatcher") slung under both ends.
    k.box(TRIM, 0, LOW - 0.16, s * (HALF_L + 0.24), TRAM.W - 0.56, 0.08, 0.46);
    for (let i = -3; i <= 3; i++) k.box(SEAL, i * 0.2, LOW - 0.16, s * (HALF_L + 0.36), 0.03, 0.34, 0.04);
    k.box(TRAM_GREEN, 0, LOW + 0.04, s * (HALF_L + 0.22), TRAM.W - 0.52, 0.12, 0.44);
  }
}

function bogieAndTrolley(k: GeometryBuilder) {
  // Central narrow-gauge steel truck / bogie frame.
  k.box(TRIM, 0, 0.16, 0, 1.48, 0.34, 3.4);
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 0.68, 0.24, 0, 0.12, 0.22, 3.1);
    for (const z of TRAM.axle) {
      k.add(
        SEAL,
        new CylinderGeometry(0.11, 0.11, 0.14, 12).rotateZ(Math.PI / 2),
        new Matrix4().makeTranslation(s * 0.72, 0.38, z),
      );
    }
  }
  // Roof gantry, resistor boxes, spring-tensioned trolley pole & wire pickup shoe (wire height 5.65 m).
  k.box(TRIM, 0, TRAM.H, 0.4, 0.68, 0.12, 0.84);
  for (const z of [-1.8, 1.9]) k.box(SEAL, 0, TRAM.H, z, 0.86, 0.16, 0.52);
  beam(k, SEAL, [0, TRAM.H + 0.06, 0.4], [0, TRAM.H + 1.48, -2.6], 0.055);
  k.box(BRASS, 0, TRAM.H + 1.46, -2.6, 0.31, 0.06, 0.1);
}

function interior(k: GeometryBuilder) {
  // Lower deck wooden floor, upper deck floor slab & cream ceiling.
  k.box(WOOD, 0, 0.56, 0, 1.76, 0.06, 7.6, 'b');
  k.box(LINING, 0, 2.22, 0, 1.82, 0.1, 7.7, 'tb');
  k.box(CREAM, 0, 3.92, 0, 1.7, 0.05, 7.4, 't');
  for (const s of [-1, 1]) {
    k.box(CAB_LIGHT, s * 0.5, 2.15, 0, 0.08, 0.03, 6.2, 't');
    k.box(CAB_LIGHT, s * 0.5, 3.87, 0, 0.08, 0.03, 6.2, 't');
  }
  // Brass driver controller pillar & wheel at front end.
  k.box(TRAM_GREEN, -0.3, 0.62, 3.45, 0.34, 0.86, 0.28);
  k.add(BRASS, new TorusGeometry(0.16, 0.016, 8, 18), new Matrix4().makeRotationX(0.55).setPosition(-0.3, 1.42, 3.35));
  // Wooden slatted passenger seats on both decks.
  for (let i = 0; i < 6; i++) {
    const z = -2.2 + i * 0.88;
    for (const s of [-1, 1]) {
      k.box(WOOD, s * 0.58, 2.48, z, 0.48, 0.52, 0.1);
      k.box(WOOD, s * 0.58, 0.82, z, 0.48, 0.52, 0.1);
    }
  }
  // Vertical brass grab poles.
  for (const s of [-1, 1]) for (const z of [-2.0, 0, 2.0]) k.box(BRASS, s * 0.25, 0.62, z, 0.035, 1.6, 0.035);
}

/** Builds the Hong Kong Tramways heritage double-decker tramcar. */
export function tram(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  shell(k, glass);
  endsAndFenders(k);
  bogieAndTrolley(k);
  if (open) interior(k);
}
