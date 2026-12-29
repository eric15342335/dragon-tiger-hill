/**
 * White Hong Kong private saloon based on the 12th-generation Toyota Corolla Sedan (E210, 2019-present).
 * Welded continuous lower shell and greenhouse with flush-painted lower grille, rocker skirt, rear
 * diffuser, wraparound tail-lamp corners, bi-LED headlamps, chrome boot garnish and shark-fin aerial.
 */
import { SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { clamp } from '../../logic/math';
import { cabin, type Cabin, lid, LINING } from './cabin';
import { body, CHROME, DRIVER_SEAT, GLASS, HEAD, PANE, PLATE_F, PLATE_R, sweep, TAIL, TRIM } from './coachwork';
import {
  along,
  archStations,
  bentPlate,
  curve,
  doorSeam,
  loftGreenhouse,
  loftSkin,
  planSweep,
  type Skin,
  type SkinZone,
} from './loft';

/** Metres. Dimensions match the E210 Corolla sedan (4.64 m L, 1.78 m W, 2.70 m wheelbase). */
export const SEDAN = { L: 4.64, W: 1.78, axle: [1.36, -1.34], wheel: 0.32 } as const;

const PEARL = body('#f0f1ec', 0.22, 0.14);
const GLOSS_BLACK = body('#171a1d', 0.22, 0.35);
const DARK_CHROME = body('#565d63', 0.22, 0.85);
const DRL = body('#f5f9ff', 0.18, 0, 2.6, 4);
const AMBER = body('#e08a1b', 0.24, 0, 0.5, 4);
const REFLECTOR = body('#b91e17', 0.3, 0.1);

const H = SEDAN.L / 2;
const NOSE = 0.22;
const LOW = 0.24;
const BELT = 0.94;
const ARCH = SEDAN.wheel + 0.075;
const end = sweep(H, SEDAN.W, NOSE);
const swept = planSweep(H, SEDAN.W, NOSE);

const flank = (y: number, z = 0) => {
  const taperEnd = clamp((Math.abs(z) - (H - 0.38)) / 0.38);
  const tumble = clamp((y - 0.68) / 0.32);
  const swell = 0.032 * Math.sin(clamp((y - LOW) / (BELT - LOW)) * Math.PI);
  return SEDAN.W / 2 - 0.038 * tumble * tumble - 0.045 * taperEnd * taperEnd + swell - 0.025;
};

const LOWER: Skin = {
  stations: [
    H,
    H - 0.04,
    H - 0.14,
    H - 0.24,
    ...along(H - 0.3, -H + 0.3, 26),
    -H + 0.25,
    -H + 0.24,
    -H + 0.14,
    -H + 0.04,
    -H,
    ...archStations(SEDAN.axle, ARCH, 20),
  ],
  bottom: (z) => {
    const away = Math.min(...SEDAN.axle.map((axle) => Math.abs(z - axle)));
    const tip = clamp((Math.abs(z) - (H - 0.06)) / 0.06);
    const base = LOW + 0.035 * tip * tip;
    return away < ARCH ? Math.max(base, SEDAN.wheel + Math.sqrt(ARCH * ARCH - away * away)) : base;
  },
  top: curve([
    [H, 0.7],
    [H - 0.04, 0.75],
    [H - 0.14, 0.81],
    [1.08, 0.93],
    [-0.95, 0.96],
    [-1.7, 0.97],
    [-H + 0.18, 0.93],
    [-H + 0.06, 0.87],
    [-H, 0.81],
  ]),
  side: flank,
  round: 0.068,
  crown: 0.028,
  sweep: swept,
  yLevels: [0.295, 0.38, 0.52, 0.72, 0.83],
  capXs: [-1, -0.88, -0.71, -0.45, -0.22, 0, 0.22, 0.45, 0.71, 0.88, 1],
  cornerSteps: 5,
  crease: 0.9,
};

const UPPER: Skin = {
  stations: [
    1.08, 1.0, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.42, 0.22, 0.02, -0.18, -0.27, -0.55, -0.84, -0.95, -1.0, -1.08,
    -1.16, -1.24, -1.33, -1.42, -1.54, -1.66,
  ],
  bottom: () => BELT - 0.04,
  top: curve([
    [1.08, BELT],
    [0.42, 1.39],
    [0.22, 1.435],
    [-0.1, 1.45],
    [-0.55, 1.445],
    [-0.86, 1.425],
    [-1.08, 1.36],
    [-1.4, 1.15],
    [-1.66, BELT + 0.02],
  ]),
  side: (y) => 0.79 - (y - BELT) * 0.31,
  round: 0.064,
  crown: 0.028,
  sill: 0.97,
  sweep: planSweep(1.75, SEDAN.W * 0.9, 0.085),
  cornerSteps: 5,
  crease: 0.92,
};

const TUB: Cabin = {
  wide: 0.74,
  floor: 0.28,
  sill: 0.97,
  front: 0.98,
  rear: -0.93,
  dash: 0.9,
  shelf: -1.52,
  seat: DRIVER_SEAT,
};

/** Quad-aligned Corolla E210 lower trim, trapezoidal grille, rear diffuser & tail-lamp corners. */
function sedanPaint(x: number, y: number, z: number, _nx: number, _ny: number, _nz: number, zone: SkinZone): Style {
  if (zone === 'front' && y > 0.27 && y < 0.52 && Math.abs(x) < 0.58) return GLOSS_BLACK;
  if (zone === 'rear' && y < 0.38 && Math.abs(x) < 0.72) return GLOSS_BLACK;
  if (zone === 'side' && z > -H + 0.14 && z < H - 0.14) {
    if (y < 0.295) return GLOSS_BLACK;
    if (z < -H + 0.25 && y > 0.72 && y < 0.83) return TAIL;
  }
  return PEARL;
}

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftGreenhouse(k, glass, {
    skin: UPPER,
    body: PEARL,
    pillar: GLOSS_BLACK,
    glass: GLASS,
    pane: PANE,
    lining: LINING,
    frontScreen: [1.08, 0.42],
    rearScreen: [-1.08, -1.66],
    sideWindows: [
      [0.92, -0.18],
      [-0.27, -0.95],
      [-1.0, -1.33],
    ],
    blackPillars: [
      [-0.18, -0.27],
      [-0.95, -1.0],
    ],
  });
  if (glass !== null) cabin(k, TUB);
  // Shark-fin roof aerial.
  k.box(GLOSS_BLACK, 0, 1.445, -0.78, 0.05, 0.05, 0.14);
  k.quad(GLOSS_BLACK, [-0.02, 1.445, -0.7], [-0.02, 1.445, -0.88], [-0.012, 1.54, -0.87], [-0.012, 1.495, -0.72]);
  k.quad(GLOSS_BLACK, [0.02, 1.445, -0.88], [0.02, 1.445, -0.7], [0.012, 1.495, -0.72], [0.012, 1.54, -0.87]);
}

function ends(k: GeometryBuilder) {
  // E210 front upper gloss-black bar linking bi-LED headlamps + horizontal honeycomb slats.
  bentPlate(k, GLOSS_BLACK, 1, [0, 0.675], [0.78, 0.052], 0.008, end, 0.018);
  bentPlate(k, CHROME, 1, [0, 0.695], [0.2, 0.032], 0.013, end, 0.014);
  for (let i = 0; i < 4; i++) bentPlate(k, TRIM, 1, [0, 0.33 + i * 0.048], [1.02, 0.012], 0.012, end, 0.012);
  // Rear dark-chrome boot garnish linking wraparound tail lamps.
  bentPlate(k, DARK_CHROME, -1, [0, 0.77], [0.78, 0.036], 0.009, end, 0.016);

  for (const side of [-1, 1]) {
    // Swept bi-LED headlamps strictly within nose corner width.
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.58, 0.67], [0.36, 0.098], 0.007, end, 0.018);
    bentPlate(k, HEAD, 1, [side * 0.555, 0.675], [0.22, 0.06], 0.012, end, 0.014);
    bentPlate(k, DRL, 1, [side * 0.575, 0.632], [0.29, 0.016], 0.014, end, 0.012);
    bentPlate(k, AMBER, 1, [side * 0.73, 0.67], [0.06, 0.058], 0.01, end, 0.014);
    // Front side foglamp recesses.
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.67, 0.42], [0.16, 0.14], 0.006, end, 0.016);
    bentPlate(k, DRL, 1, [side * 0.67, 0.39], [0.068, 0.028], 0.011, end, 0.012);
    // Rear LED tail lamps strictly within rear corner width.
    bentPlate(k, GLOSS_BLACK, -1, [side * 0.58, 0.77], [0.38, 0.115], 0.007, end, 0.018);
    bentPlate(k, TAIL, -1, [side * 0.57, 0.77], [0.34, 0.078], 0.012, end, 0.014);
    bentPlate(k, AMBER, -1, [side * 0.71, 0.75], [0.075, 0.028], 0.014, end, 0.012);
    // Lower rear reflectors.
    bentPlate(k, REFLECTOR, -1, [side * 0.58, 0.35], [0.15, 0.026], 0.01, end, 0.012);
  }
  k.box(CHROME, -0.5, 0.28, -H - 0.006, 0.095, 0.042, 0.06);
  // Hong Kong registration plates.
  k.box(PLATE_F, 0, 0.31, H + 0.012, 0.52, 0.12, 0.02);
  k.box(PLATE_R, 0, 0.51, -H - 0.012, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = SEDAN.axle;
  for (const side of [-1, 1] as const) {
    // Crisp flush door shut lines following the curved flank.
    for (const [z, y0] of [
      [0.92, 0.3],
      [-0.22, 0.3],
      [-1.18, 0.72],
    ])
      doorSeam(k, GLOSS_BLACK, side, z, [y0, 0.88], flank, swept, 0.007, 0.003, 6);
    // Slim flush door handles.
    for (const z of [-0.08, -0.96]) {
      const hx = side * (flank(0.81, z) + 0.006);
      k.box(PEARL, hx, 0.795, z, 0.02, 0.032, 0.15);
      k.box(CHROME, hx + side * 0.008, 0.802, z, 0.008, 0.014, 0.13);
    }
    // Door-mounted wing mirrors anchored cleanly to front door shoulder.
    const mx = side * (flank(0.95, 0.72) + 0.01);
    k.box(GLOSS_BLACK, mx + side * 0.035, 0.94, 0.72, 0.09, 0.046, 0.088);
    const mirror = new SphereGeometry(1, 12, 8).scale(0.095, 0.06, 0.054);
    k.add(PEARL, mirror.translate(mx + side * 0.085, 0.985, 0.71));
    // Mudflaps tucked behind wheel arches.
    for (const z of [front, rear]) k.box(TRIM, side * 0.75, 0.19, z - ARCH - 0.008, 0.17, 0.19, 0.016);
  }
  // Low-profile windscreen wipers resting along cowl.
  k.box(TRIM, -0.26, 0.95, 1.04, 0.44, 0.014, 0.02);
  k.box(TRIM, 0.28, 0.952, 1.02, 0.42, 0.014, 0.02);
}

/** Builds the white Toyota Corolla E210 private saloon. */
export function sedan(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftSkin(k, sedanPaint, LOWER, glass ? lid(TUB) : undefined);
  k.box(TRIM, 0, LOW - 0.02, 0, 1.38, 0.06, SEDAN.L - 0.46);
  for (const z of SEDAN.axle) k.box(TRIM, 0, LOW, z, 1.34, 0.48, ARCH * 2 + 0.1);
  greenhouse(k, glass);
  ends(k);
  sides(k);
}
