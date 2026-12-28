/**
 * White Hong Kong private saloon based on the 12th-generation Toyota Corolla Sedan (E210, 2019-present).
 * Features a sculpted low nose, wide trapezoidal honeycomb lower grille, slim bi-LED headlamps,
 * fastback-tapered greenhouse, shark-fin aerial and wraparound rear lamps with chrome boot garnish.
 */
import { SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder } from '../../core/geometry/geometry-builder';
import { clamp, lerp } from '../../logic/math';
import { cabin, type Cabin, lid, LINING } from './cabin';
import { beam, body, CHROME, DRIVER_SEAT, GLASS, HEAD, PANE, PLATE_F, PLATE_R, sweep, TAIL, TRIM } from './coachwork';
import {
  along,
  archStations,
  bentPlate,
  curve,
  endScreen,
  loftSkin,
  planSweep,
  sidePane,
  sideStripe,
  type Skin,
  type WindowQuad,
} from './loft';

/** Metres. Dimensions match the E210 Corolla sedan (4.64 m L, 1.78 m W, 2.70 m wheelbase). */
export const SEDAN = { L: 4.64, W: 1.78, axle: [1.36, -1.34], wheel: 0.32 } as const;

const PEARL = body('#f0f1ec', 0.22, 0.14);
const GLOSS_BLACK = body('#171a1d', 0.22, 0.35);
const DARK_CHROME = body('#565d63', 0.22, 0.85);
const DRL = body('#f5f9ff', 0.18, 0, 2.6, 4);
const AMBER = body('#e08a1b', 0.24, 0, 0.5, 4);
const REFLECTOR = body('#b91e17', 0.3, 0.1);
const SEAT = body('#181c20', 0.85);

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
  // Subtle lower rocker tuck and upper shoulder swell typical of TNGA bodywork.
  const swell = 0.032 * Math.sin(clamp((y - LOW) / (BELT - LOW)) * Math.PI);
  return SEDAN.W / 2 - 0.038 * tumble * tumble - 0.045 * taperEnd * taperEnd + swell - 0.025;
};

const LOWER: Skin = {
  stations: [
    ...along(H, H - 0.2, 4),
    ...along(H - 0.28, -H + 0.28, 22),
    ...along(-H + 0.2, -H, 4),
    ...archStations(SEDAN.axle, ARCH, 18),
  ],
  bottom: (z) => {
    const away = Math.min(...SEDAN.axle.map((axle) => Math.abs(z - axle)));
    return away < ARCH ? Math.max(LOW, SEDAN.wheel + Math.sqrt(ARCH * ARCH - away * away)) : LOW;
  },
  top: curve([
    [H, 0.62],
    [H - 0.08, 0.72],
    [H - 0.28, 0.81],
    [1.1, 0.93],
    [-0.95, 0.96],
    [-1.7, 0.97],
    [-H + 0.22, 0.94],
    [-H + 0.08, 0.88],
    [-H, 0.8],
  ]),
  side: flank,
  round: 0.075,
  crown: 0.028,
  sweep: swept,
  cornerSteps: 4,
};

const pillar = (y: number) => 0.79 - (y - BELT) * 0.32;
const UPPER: Skin = {
  stations: [1.08, 0.85, 0.62, 0.38, 0.22, 0.05, -0.25, -0.62, -0.86, -1.04, -1.25, -1.48, -1.66],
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
  side: pillar,
  round: 0.07,
  crown: 0.028,
  cornerSteps: 4,
};

const [SILL, HEADER] = [0.97, 1.365];
const WINDOWS: readonly WindowQuad[] = [
  [
    [0.86, SILL],
    [-0.18, SILL],
    [-0.18, HEADER],
    [0.4, HEADER],
  ],
  [
    [-0.27, SILL],
    [-0.95, SILL],
    [-0.84, HEADER - 0.01],
    [-0.27, HEADER],
  ],
  [
    [-1.0, SILL + 0.01],
    [-1.33, SILL + 0.04],
    [-1.02, HEADER - 0.05],
    [-0.9, HEADER - 0.01],
  ],
];

const FRAME: readonly WindowQuad[] = [
  [
    [1.07, 0.92],
    [0.86, 0.92],
    [0.37, 1.415],
    [0.46, 1.415],
  ],
  [
    [-0.18, 0.92],
    [-0.27, 0.92],
    [-0.27, 1.415],
    [-0.18, 1.415],
  ],
  [
    [-0.945, 0.92],
    [-1.005, 0.92],
    [-0.905, 1.4],
    [-0.835, 1.4],
  ],
  [
    [-1.31, 0.92],
    [-1.65, 0.92],
    [-1.09, 1.39],
    [-1.01, 1.39],
  ],
  [
    [1.07, 0.92],
    [-1.65, 0.92],
    [-1.6, SILL + 0.01],
    [1.0, SILL + 0.005],
  ],
  [
    [0.44, HEADER - 0.01],
    [-1.04, HEADER - 0.015],
    [-1.09, 1.415],
    [0.41, 1.415],
  ],
];

const TUB: Cabin = {
  wide: 0.74,
  floor: 0.28,
  sill: 0.97,
  front: 0.98,
  rear: -1.04,
  dash: 0.9,
  shelf: -1.52,
  seat: DRIVER_SEAT,
};

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  if (open) {
    loftSkin(k, PEARL, UPPER, (_, y) => y < 1.39);
    k.quad(LINING, [-0.66, 1.39, -1.08], [0.66, 1.39, -1.08], [0.66, 1.39, 0.42], [-0.66, 1.39, 0.42]);
    for (const [i, quad] of FRAME.entries()) {
      sidePane(k, i === 1 || i === 2 ? GLOSS_BLACK : PEARL, quad, pillar, 0.002);
      sidePane(k, LINING, [quad[1], quad[0], quad[3], quad[2]], pillar, -0.025);
    }
    cabin(k, TUB);
  } else {
    loftSkin(k, PEARL, UPPER);
    sidePane(
      k,
      GLOSS_BLACK,
      [
        [0.9, SILL - 0.01],
        [-1.36, SILL + 0.02],
        [-1.03, HEADER + 0.005],
        [0.42, HEADER + 0.015],
      ],
      pillar,
      0.002,
    );
  }

  for (const corners of WINDOWS) {
    sidePane(glass ?? k, open ? PANE : GLASS, corners, pillar, 0.006);
    if (!open) {
      // Dark seat silhouettes on shut shell match the open cabin depth.
      sidePane(
        k,
        SEAT,
        [
          [0.14, SILL],
          [-0.12, SILL],
          [-0.14, 1.19],
          [0.04, 1.19],
        ],
        pillar,
        0.01,
      );
    }
  }
  // Chrome beltline trim along both side windows.
  sidePane(
    k,
    CHROME,
    [
      [0.88, SILL - 0.016],
      [-1.34, SILL + 0.025],
      [-1.34, SILL + 0.045],
      [0.88, SILL + 0.004],
    ],
    pillar,
    0.009,
  );
  // Dark B-pillar overlay separating front/rear windows smoothly.
  if (!open)
    sidePane(
      k,
      GLOSS_BLACK,
      [
        [-0.18, SILL],
        [-0.27, SILL],
        [-0.27, HEADER],
        [-0.18, HEADER],
      ],
      pillar,
      0.009,
    );

  // Front and rear sloping screens share identical vertices between `glass` and `shut`.
  for (const face of [1, -1]) {
    const zRange: [number, number] = face > 0 ? [1.08, 0.42] : [-1.66, -1.08];
    const target = glass ?? k;
    endScreen(
      target,
      open ? PANE : GLASS,
      face,
      [0.04, 0.96],
      [-0.98, 0.98],
      zRange,
      UPPER.top,
      pillar,
      0.07,
      0.028,
      0.007,
      6,
    );
    if (open) {
      endScreen(k, TRIM, face, [0, 0.06], [-1.02, 1.02], zRange, UPPER.top, pillar, 0.07, 0.028, 0.008, 6);
      endScreen(k, TRIM, face, [0.94, 1], [-1.02, 1.02], zRange, UPPER.top, pillar, 0.07, 0.028, 0.008, 6);
      for (const side of [-1, 1]) beam(k, PEARL, [side * 0.77, 0.94, zRange[0]], [side * 0.63, 1.4, zRange[1]], 0.07);
    }
  }
  // Shark-fin roof aerial.
  k.box(GLOSS_BLACK, 0, 1.445, -0.78, 0.05, 0.055, 0.14);
  k.quad(GLOSS_BLACK, [-0.02, 1.445, -0.7], [-0.02, 1.445, -0.88], [-0.012, 1.545, -0.87], [-0.012, 1.5, -0.72]);
  k.quad(GLOSS_BLACK, [0.02, 1.445, -0.88], [0.02, 1.445, -0.7], [0.012, 1.5, -0.72], [0.012, 1.545, -0.87]);
}

function ends(k: GeometryBuilder) {
  // E210 front: upper gloss-black bar linking bi-LED headlamps, wide low trapezoidal honeycomb grille.
  bentPlate(k, GLOSS_BLACK, 1, [0, 0.68], [0.84, 0.055], 0.032, end, 0.06);
  bentPlate(k, CHROME, 1, [0, 0.71], [0.22, 0.036], 0.042, end, 0.04);
  bentPlate(k, GLOSS_BLACK, 1, [0, 0.42], [1.14, 0.25], 0.032, end, 0.06);
  for (let i = 0; i < 4; i++) bentPlate(k, TRIM, 1, [0, 0.34 + i * 0.052], [1.1, 0.012], 0.044, end, 0.025);
  bentPlate(k, GLOSS_BLACK, 1, [0, 0.27], [1.38, 0.04], 0.038, end, 0.05);

  // Rear lower black diffuser valance + chrome boot garnish linking wraparound tail lamps.
  bentPlate(k, GLOSS_BLACK, -1, [0, 0.33], [1.44, 0.14], 0.03, end, 0.06);
  bentPlate(k, DARK_CHROME, -1, [0, 0.77], [0.88, 0.04], 0.032, end, 0.045);
  bentPlate(k, TRIM, -1, [0, 0.6], [0.64, 0.16], 0.018, end, 0.025);

  for (const side of [-1, 1]) {
    // Swept bi-LED headlamps with crisp DRL blade and outer amber marker.
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.6, 0.67], [0.46, 0.105], 0.034, end, 0.06);
    bentPlate(k, HEAD, 1, [side * 0.57, 0.675], [0.28, 0.068], 0.044, end, 0.04);
    bentPlate(k, DRL, 1, [side * 0.59, 0.625], [0.36, 0.018], 0.048, end, 0.03);
    bentPlate(k, AMBER, 1, [side * 0.79, 0.67], [0.09, 0.068], 0.04, end, 0.04);
    // Front side air-curtain foglamp recesses.
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.71, 0.42], [0.2, 0.18], 0.032, end, 0.05);
    bentPlate(k, DRL, 1, [side * 0.71, 0.38], [0.08, 0.035], 0.04, end, 0.03);
    // Wraparound rear LED tail lamps.
    bentPlate(k, GLOSS_BLACK, -1, [side * 0.61, 0.77], [0.48, 0.125], 0.034, end, 0.06);
    bentPlate(k, TAIL, -1, [side * 0.6, 0.77], [0.42, 0.086], 0.044, end, 0.04);
    bentPlate(k, AMBER, -1, [side * 0.76, 0.745], [0.1, 0.034], 0.048, end, 0.03);
    k.box(TAIL, side * 0.84, 0.725, -H + 0.18, 0.05, 0.092, 0.24);
    // Lower rear reflectors and exhaust bezel.
    bentPlate(k, REFLECTOR, -1, [side * 0.62, 0.35], [0.18, 0.03], 0.038, end, 0.025);
  }
  k.box(CHROME, -0.52, 0.28, -H - 0.016, 0.1, 0.045, 0.08);
  // Hong Kong registration plates.
  k.box(PLATE_F, 0, 0.31, H + 0.044, 0.52, 0.12, 0.02);
  k.box(PLATE_R, 0, 0.51, -H - 0.02, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = SEDAN.axle;
  // Subtle lower rocker skirt trim and upper shoulder character line.
  sideStripe(k, TRIM, -1.0, 1.0, 0.24, 0.295, flank, 0.008, 6);
  sideStripe(k, PEARL, -1.7, 1.6, 0.79, 0.835, flank, 0.012, 12);
  for (const side of [-1, 1]) {
    // Panel seam lines.
    for (const z of [0.95, -0.22, -1.24])
      for (let i = 0; i < 4; i++) {
        const [a, b] = [i, i + 1].map((n) => lerp(z === -1.24 ? 0.68 : 0.3, 0.9, n / 4));
        beam(k, TRIM, [side * (flank(a, z) + 0.003), a, z], [side * (flank(b, z) + 0.003), b, z], 0.008);
      }
    // Pull door handles.
    for (const z of [-0.08, -0.96]) {
      k.box(PEARL, side * (flank(0.81, z) + 0.012), 0.79, z, 0.03, 0.04, 0.16);
      k.box(CHROME, side * (flank(0.81, z) + 0.026), 0.798, z, 0.01, 0.018, 0.14);
    }
    // Door-mounted aerodynamic wing mirrors on slim stalks.
    const mirror = new SphereGeometry(1, 12, 8).scale(0.11, 0.068, 0.058);
    k.add(PEARL, mirror.translate(side * 0.94, 0.99, 0.72));
    beam(k, GLOSS_BLACK, [side * 0.8, 0.92, 0.75], [side * 0.9, 0.96, 0.73], 0.036);
    // Mudflaps tucked behind wheel arches.
    for (const z of [front, rear]) k.box(TRIM, side * 0.76, 0.19, z - ARCH - 0.008, 0.18, 0.2, 0.016);
  }
  // Wipers nestled at the base of the windscreen.
  for (const x of [-0.48, 0.14]) beam(k, TRIM, [x, 0.96, 1.05], [x + 0.44, 0.995, 0.99], 0.015);
}

/** Builds the white Toyota Corolla E210 private saloon. */
export function sedan(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftSkin(k, PEARL, LOWER, glass ? lid(TUB) : undefined);
  // Underside tray and inner wheel wells.
  k.box(TRIM, 0, LOW - 0.02, 0, 1.38, 0.06, SEDAN.L - 0.46);
  for (const z of SEDAN.axle) k.box(TRIM, 0, LOW, z, 1.34, 0.48, ARCH * 2 + 0.1);
  greenhouse(k, glass);
  ends(k);
  sides(k);
}
