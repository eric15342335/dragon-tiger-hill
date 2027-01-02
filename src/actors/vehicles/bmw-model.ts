/**
 * President's BMW (校長嘅寶馬) based on the BMW i7 xDrive60 (G70, 2023-present) in Black Sapphire Metallic.
 * Monolithic long-wheelbase executive saloon with quad-aligned flush piano-black lower trim,
 * upright blanked-off illuminated Iconic Glow twin kidney grille, two-tier split crystal DRL &
 * matrix headlamp layout, slim horizontal L-shaped rear LED tail lamps, zero exhaust tips,
 * flush door handles, shark-fin aerial and welded greenhouse glazing.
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

/** Metres. Scaled executive flagship proportions matching BMW i7 G70 (5.18 m L, 1.90 m W, 3.08 m wheelbase). */
export const BMW = { L: 5.18, W: 1.9, axle: [1.54, -1.54], wheel: 0.35 } as const;

const OBSIDIAN = body('#111418', 0.14, 0.42);
const PIANO = body('#0a0c0f', 0.12, 0.32);
const DARK_CHROME = body('#4f565d', 0.2, 0.85);
const ICONIC_GLOW = body('#eef6ff', 0.16, 0, 2.2, 4);
const DRL = body('#f6faff', 0.14, 0, 3.0, 4);
const AMBER = body('#e58c18', 0.22, 0, 0.5, 4);
const REVERSE = body('#dce3e8', 0.2, 0.28);

const H = BMW.L / 2;
const NOSE = 0.16;
const LOW = 0.24;
const BELT = 0.99;
const ARCH = BMW.wheel + 0.075;
const end = sweep(H, BMW.W, NOSE);
const swept = planSweep(H, BMW.W, NOSE);

const flank = (y: number, z = 0) => {
  const taperEnd = clamp((Math.abs(z) - (H - 0.36)) / 0.36);
  const tumble = clamp((y - 0.72) / 0.34);
  const swell = 0.022 * Math.sin(clamp((y - LOW) / (BELT - LOW)) * Math.PI);
  return BMW.W / 2 - 0.028 * tumble * tumble - 0.045 * taperEnd * taperEnd + swell - 0.018;
};

const LOWER: Skin = {
  stations: [
    H,
    H - 0.04,
    H - 0.11,
    H - 0.22,
    ...along(H - 0.32, -H + 0.32, 30),
    -H + 0.28,
    -H + 0.2,
    -H + 0.1,
    -H + 0.04,
    -H,
    ...archStations(BMW.axle, ARCH, 20),
  ],
  bottom: (z) => {
    const away = Math.min(...BMW.axle.map((axle) => Math.abs(z - axle)));
    const tip = clamp((Math.abs(z) - (H - 0.06)) / 0.06);
    const base = LOW + 0.035 * tip * tip;
    return away < ARCH ? Math.max(base, BMW.wheel + Math.sqrt(ARCH * ARCH - away * away)) : base;
  },
  top: curve([
    [H, 0.8],
    [H - 0.04, 0.86],
    [H - 0.16, 0.91],
    [1.16, 0.98],
    [-1.18, 1.0],
    [-1.92, 1.0],
    [-H + 0.14, 0.94],
    [-H + 0.04, 0.89],
    [-H, 0.86],
  ]),
  side: flank,
  round: 0.06,
  crown: 0.024,
  sweep: swept,
  yLevels: [0.3, 0.38, 0.44, 0.62, 0.78, 0.87],
  capXs: [-1, -0.92, -0.76, -0.5, -0.25, 0, 0.25, 0.5, 0.76, 0.92, 1],
  cornerSteps: 5,
  crease: 0.9,
};

const UPPER: Skin = {
  stations: [
    1.18, 1.08, 1.0, 0.92, 0.84, 0.76, 0.68, 0.6, 0.5, 0.28, 0.06, -0.14, -0.24, -0.58, -0.92, -1.16, -1.24, -1.3,
    -1.38, -1.46, -1.54, -1.64, -1.76, -1.88,
  ],
  bottom: () => BELT - 0.04,
  top: curve([
    [1.18, BELT],
    [0.5, 1.46],
    [0.28, 1.5],
    [-0.14, 1.51],
    [-0.78, 1.5],
    [-1.12, 1.475],
    [-1.34, 1.415],
    [-1.6, 1.21],
    [-1.88, BELT + 0.015],
  ]),
  side: (y) => 0.84 - (y - BELT) * 0.27,
  round: 0.062,
  crown: 0.024,
  sill: 1.02,
  sweep: planSweep(1.98, BMW.W * 0.9, 0.08),
  cornerSteps: 5,
  crease: 0.92,
};

const TUB: Cabin = {
  wide: 0.78,
  floor: 0.28,
  sill: 1.02,
  front: 1.06,
  rear: -1.04,
  dash: 0.96,
  shelf: -1.66,
  seat: DRIVER_SEAT,
};

/** Quad-aligned G70 Black Sapphire paint with flush piano-black aero skirts and rear tail corners. */
function bmwPaint(x: number, y: number, z: number, _nx: number, _ny: number, _nz: number, zone: SkinZone): Style {
  if (zone === 'front' && y < 0.44 && Math.abs(x) < 0.68) return PIANO;
  if (zone === 'rear' && y < 0.38) return PIANO;
  if (zone === 'side' && z > -H + 0.14 && z < H - 0.14) {
    if (y < 0.3) return PIANO;
    if (z < -H + 0.28 && y > 0.78 && y < 0.87) return TAIL;
  }
  return OBSIDIAN;
}

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftGreenhouse(k, glass, {
    skin: UPPER,
    body: OBSIDIAN,
    pillar: PIANO,
    glass: GLASS,
    pane: PANE,
    lining: LINING,
    frontScreen: [1.18, 0.5],
    rearScreen: [-1.34, -1.88],
    sideWindows: [
      [1.0, -0.14],
      [-0.24, -1.24],
      [-1.3, -1.52],
    ],
    blackPillars: [
      [-0.14, -0.24],
      [-1.24, -1.3],
    ],
  });
  if (glass !== null) cabin(k, TUB);
  // Sleek gloss-black shark-fin roof aerial.
  k.box(PIANO, 0, 1.495, -0.96, 0.05, 0.048, 0.14);
  k.quad(PIANO, [-0.02, 1.495, -0.88], [-0.02, 1.495, -1.06], [-0.01, 1.59, -1.05], [-0.01, 1.55, -0.9]);
  k.quad(PIANO, [0.02, 1.495, -1.06], [0.02, 1.495, -0.88], [0.01, 1.55, -0.9], [0.01, 1.59, -1.05]);
}

function ends(k: GeometryBuilder) {
  // Upright blanked-off BMW i7 Iconic Glow twin kidney grilles.
  for (const side of [-1, 1]) {
    const gx = side * 0.21;
    bentPlate(k, CHROME, 1, [gx, 0.58], [0.36, 0.3], 0.008, end, 0.018);
    bentPlate(k, ICONIC_GLOW, 1, [gx, 0.722], [0.34, 0.014], 0.013, end, 0.012);
    bentPlate(k, ICONIC_GLOW, 1, [gx, 0.438], [0.34, 0.014], 0.013, end, 0.012);
    bentPlate(k, ICONIC_GLOW, 1, [gx - side * 0.165, 0.58], [0.014, 0.28], 0.013, end, 0.012);
    bentPlate(k, ICONIC_GLOW, 1, [gx + side * 0.165, 0.58], [0.014, 0.28], 0.013, end, 0.012);
    bentPlate(k, PIANO, 1, [gx, 0.58], [0.31, 0.26], 0.011, end, 0.014);
    for (let i = -2; i <= 2; i++) bentPlate(k, DARK_CHROME, 1, [gx + i * 0.055, 0.58], [0.01, 0.24], 0.014, end, 0.012);

    // Two-tier G70 split headlights: ultra-slim upper Crystal DRL blade + recessed lower matrix headlamps.
    bentPlate(k, PIANO, 1, [side * 0.61, 0.77], [0.34, 0.056], 0.007, end, 0.016);
    bentPlate(k, DRL, 1, [side * 0.6, 0.77], [0.27, 0.026], 0.012, end, 0.012);
    bentPlate(k, AMBER, 1, [side * 0.75, 0.77], [0.05, 0.026], 0.012, end, 0.012);
    bentPlate(k, PIANO, 1, [side * 0.6, 0.56], [0.28, 0.16], 0.007, end, 0.016);
    bentPlate(k, HEAD, 1, [side * 0.6, 0.56], [0.18, 0.075], 0.012, end, 0.012);

    // Ultra-slim horizontal L-shaped rear LED tail lamps (all-electric: zero exhaust tips).
    bentPlate(k, PIANO, -1, [side * 0.58, 0.83], [0.42, 0.068], 0.007, end, 0.016);
    bentPlate(k, TAIL, -1, [side * 0.58, 0.822], [0.38, 0.03], 0.011, end, 0.012);
    bentPlate(k, REVERSE, -1, [side * 0.5, 0.846], [0.14, 0.016], 0.012, end, 0.01);
    bentPlate(k, AMBER, -1, [side * 0.68, 0.846], [0.12, 0.016], 0.012, end, 0.01);
  }
  // Satin chrome electric lower rear diffuser accent bar.
  bentPlate(k, CHROME, -1, [0, 0.34], [1.18, 0.02], 0.01, end, 0.014);
  // Personalized Hong Kong HKU1 registration plates.
  k.box(PLATE_F, 0, 0.3, H + 0.012, 0.52, 0.12, 0.02);
  k.box(PLATE_R, 0, 0.52, -H - 0.012, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = BMW.axle;
  for (const side of [-1, 1] as const) {
    // Crisp flush door shut lines and executive chrome lower rocker trim.
    for (const [z, y0] of [
      [1.04, 0.3],
      [-0.18, 0.3],
      [-1.32, 0.78],
    ])
      doorSeam(k, PIANO, side, z, [y0, 0.94], flank, swept, 0.007, 0.003, 6);
    k.box(CHROME, side * (BMW.W / 2 - 0.014), 0.3, 0, 0.012, 0.022, front - rear - ARCH * 2 - 0.04);
    // Flush executive door handles.
    for (const z of [-0.04, -1.04]) {
      const hx = side * (flank(0.89, z) + 0.005);
      k.box(PIANO, hx, 0.885, z, 0.014, 0.028, 0.15);
      k.box(CHROME, hx + side * 0.006, 0.892, z, 0.006, 0.01, 0.13);
    }
    // Contoured gloss-black aero wing mirrors anchored directly into the front door shoulder.
    const mx = side * (flank(0.99, 0.82) + 0.008);
    k.box(PIANO, mx + side * 0.036, 0.985, 0.82, 0.09, 0.048, 0.09);
    const mirror = new SphereGeometry(1, 12, 8).scale(0.096, 0.06, 0.056);
    k.add(OBSIDIAN, mirror.translate(mx + side * 0.088, 1.03, 0.81));
    // Tucked mudflaps behind wheels.
    for (const z of [front, rear]) k.box(TRIM, side * 0.8, 0.19, z - ARCH - 0.008, 0.18, 0.19, 0.016);
  }
  // Low-profile wipers nestled along the cowl.
  k.box(TRIM, -0.28, 0.995, 1.15, 0.46, 0.014, 0.02);
  k.box(TRIM, 0.3, 0.998, 1.13, 0.44, 0.014, 0.02);
}

/** Builds the black BMW i7 xDrive60 President's BMW. */
export function bmw(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftSkin(k, bmwPaint, LOWER, glass ? lid(TUB) : undefined);
  k.box(TRIM, 0, LOW - 0.02, 0, 1.48, 0.06, BMW.L - 0.48);
  for (const z of BMW.axle) k.box(TRIM, 0, LOW, z, 1.44, 0.5, ARCH * 2 + 0.1);
  greenhouse(k, glass);
  ends(k);
  sides(k);
}
