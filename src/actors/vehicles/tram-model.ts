/**
 * Hong Kong Tramways heritage double-decker tramcar ("Ding Ding").
 * Slender bow-fronted & bow-reared silhouette in Pantone HK Tram Green with heritage cream upper surrounds,
 * single central chrome-bezel round headlamp, black safety fender ("cowcatcher") at both ends,
 * nearside folding boarding gates, roof resistor boxes, overhead trolley pole and transparent two-deck glass.
 */
import { CylinderGeometry, Matrix4, TorusGeometry } from 'three/webgpu';

import type { GeometryBuilder } from '../../core/geometry/geometry-builder';
import { LINING } from './cabin';
import { beam, body, CHROME, GLASS, HEAD, PANE, TAIL, TRIM } from './coachwork';
import { capRing, floorRing, roundedRing, wrapRings } from './loft';

/** Metres. Narrow-gauge HK Tramways envelope (8.20 m L, 1.98 m W, 4.15 m roof height). */
export const TRAM = { L: 8.2, W: 1.98, H: 4.15, axle: [1.1, -1.1], wheel: 0.38 } as const;

const TRAM_GREEN = body('#115e3f', 0.28, 0.12);
const CREAM = body('#f0e2b6', 0.34, 0.08);
const WOOD = body('#7c5230', 0.72, 0.05);
const BRASS = body('#c9a24b', 0.26, 0.85);
const SEAL = body('#1b211e', 0.55, 0.15);
const AMBER = body('#e6921c', 0.3, 0, 0.5, 4);
const CAB_LIGHT = body('#ffe5b4', 0.45, 0, 1.15, 0);
const tinted = { ...PANE, a: [0.54, 0, 0, 0] as [number, number, number, number] };

const HALF_W = TRAM.W / 2;
const HALF_L = TRAM.L / 2;
const LOW = 0.42;

const SEG_FRONT = 6;
const SEG_LEFT = 13;
const SEG_REAR = 20;
const SEG_RIGHT = 27;

/** Smooth bow-ended double-deck tram shell with large rounded end corners. */
function shell(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  const skirt = roundedRing(LOW, HALF_W, HALF_L, HALF_L, 0.48, 6);
  const lowSill = roundedRing(1.06, HALF_W, HALF_L, HALF_L, 0.48, 6);
  const lowTop = roundedRing(2.08, HALF_W, HALF_L, HALF_L, 0.48, 6);
  const upSill = roundedRing(2.44, HALF_W, HALF_L, HALF_L, 0.48, 6);
  const upTop = roundedRing(3.7, HALF_W - 0.02, HALF_L - 0.02, HALF_L - 0.02, 0.48, 6);
  const eave = roundedRing(3.96, HALF_W - 0.06, HALF_L - 0.08, HALF_L - 0.08, 0.46, 6);
  const crown = roundedRing(TRAM.H, HALF_W - 0.24, HALF_L - 0.22, HALF_L - 0.22, 0.4, 6);

  // Lower apron in HK Tram Green.
  wrapRings(k, TRAM_GREEN, skirt, lowSill);
  // Lower deck glazing band with green frame posts.
  wrapRings(k, TRAM_GREEN, lowSill, lowTop, [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]);
  // Heritage cream waist band separating lower and upper decks.
  wrapRings(k, CREAM, lowTop, roundedRing(2.26, HALF_W + 0.012, HALF_L + 0.008, HALF_L + 0.008, 0.48, 6));
  wrapRings(k, TRAM_GREEN, roundedRing(2.26, HALF_W, HALF_L, HALF_L, 0.48, 6), upSill);
  // Upper deck glazing band in heritage cream surrounds.
  wrapRings(k, CREAM, upSill, upTop, [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]);
  // Cantrail & cambered cream/green roof dome.
  wrapRings(k, TRAM_GREEN, upTop, eave);
  wrapRings(k, CREAM, eave, crown);
  capRing(k, CREAM, crown, TRAM.H + 0.04);
  floorRing(k, TRIM, skirt);

  // Windows shared identically between transparent `glass` and opaque `shut`.
  const target = glass ?? k;
  const winStyle = open ? tinted : GLASS;
  for (const [b, t] of [
    [lowSill, lowTop],
    [upSill, upTop],
  ] as const) {
    for (const seg of [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]) {
      target.quad(winStyle, b[seg], b[(seg + 1) % b.length], t[(seg + 1) % t.length], t[seg]);
    }
  }
}

function postsAndGates(k: GeometryBuilder, open: boolean) {
  for (const side of [-1, 1]) {
    const x = side * (HALF_W + 0.012);
    // Heritage cream waist & cantrail pinstripes along both flanks.
    k.box(CREAM, x, 1.0, 0, 0.022, 0.05, TRAM.L - 1.0);
    k.box(CREAM, x, 2.34, 0, 0.022, 0.045, TRAM.L - 1.0);
    // Six side window bays per deck with upper sliding transom bars.
    for (let i = 0; i <= 5; i++) {
      const z = -2.85 + i * 1.14;
      k.box(TRAM_GREEN, x, 1.06, z, 0.032, 1.02, 0.08);
      k.box(CREAM, x, 2.44, z, 0.032, 1.26, 0.08);
    }
    // Horizontal sliding transom bar on both decks.
    k.box(CREAM, x, 1.76, 0, 0.024, 0.04, 6.9);
    k.box(TRAM_GREEN, x, 3.24, 0, 0.024, 0.04, 6.9);
    if (!open) {
      for (const y of [1.9, 3.48]) k.box(CAB_LIGHT, x + side * 0.004, y, 0, 0.018, 0.14, 6.8);
    }
  }

  // Nearside (+X) front and rear folding boarding gates.
  for (const s of [-1, 1]) {
    const z = s * (HALF_L - 1.05);
    k.box(SEAL, HALF_W + 0.022, LOW + 0.02, z, 0.028, 1.66, 0.96);
    for (const d of [-1, 1]) {
      k.box(GLASS, HALF_W + 0.038, LOW + 0.24, z + d * 0.22, 0.018, 1.3, 0.38);
      k.box(BRASS, HALF_W + 0.052, LOW + 0.28, z + d * 0.04, 0.016, 0.95, 0.022);
    }
  }
}

function endsAndFenders(k: GeometryBuilder) {
  for (const s of [-1, 1]) {
    // Three-pane curved end window mullions.
    for (const x of [-0.36, 0.36]) {
      k.box(TRAM_GREEN, x, 1.06, s * (HALF_L + 0.012), 0.06, 1.02, 0.03);
      k.box(CREAM, x, 2.44, s * (HALF_L - 0.008), 0.06, 1.26, 0.03);
    }
    // Recessed upper destination blind (aligned with `TRAM_BLIND`) & lower fleet-number plate.
    k.box(SEAL, 0, 3.73, s * (HALF_L - 0.02), 1.48, 0.33, 0.1);
    k.box(SEAL, 0, 2.12, s * (HALF_L + 0.015), 0.48, 0.28, 0.04);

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
  // Brass driver controller pillar & wooden wheel at front end.
  k.box(TRAM_GREEN, -0.3, 0.62, 3.45, 0.34, 0.86, 0.28);
  k.add(BRASS, new TorusGeometry(0.16, 0.016, 8, 18), new Matrix4().makeRotationX(0.55).setPosition(-0.3, 1.42, 3.35));
  // Longitudinal wooden slatted benches on both decks.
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
  postsAndGates(k, open);
  endsAndFenders(k);
  bogieAndTrolley(k);
  if (open) interior(k);
}
