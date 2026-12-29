/**
 * Hong Kong urban red taxi (Toyota Crown Comfort YXS10/TSS10), drawn after photographs of VV 9455 and KX 3816.
 * Welded lower shell and greenhouse with smooth 5-step fillets, flush wraparound bumpers, 5-bar chrome grille,
 * stacked vertical tail lamps, green upper windscreen tint strip and illuminated TAXI 的士 roof sign.
 */
import { SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder, V3 } from '../../core/geometry/geometry-builder';
import { clamp } from '../../logic/math';
import { cabin, type Cabin, lid, LINING } from './cabin';
import { body, CHROME, DRIVER_SEAT, GLASS, HEAD, PANE, PLATE_F, PLATE_R, sweep, TAIL, TRIM } from './coachwork';
import { along, archStations, bentPlate, curve, loftGreenhouse, loftSkin, planSweep, type Skin } from './loft';

/** Metres. The wheels and the hitbox go by these. */
export const TAXI = { L: 4.69, W: 1.7, axle: [1.38, -1.32], wheel: 0.32 } as const satisfies Record<string, unknown>;
const RED = body('#b3121a', 0.24, 0.12);
const SILVER = body('#bfc4c5', 0.3, 0.35);
const BUMPER = body('#1d2123', 0.5);
const LAMP = body('#c4cccf', 0.08, 0.7);
const TINT = body('#1c5247', 0.1, 0.1);
/** The rear indicators are off. */
const AMBER = body('#c96f14', 0.2, 0.1);

const H = TAXI.L / 2;
const NOSE = 0.1;
const LOW = 0.24;
const BELT = 0.95;
const end = sweep(H, TAXI.W, NOSE);
const swept = planSweep(H, TAXI.W, NOSE);

const ARCH = TAXI.wheel + 0.075;
const flank = (y: number, z = 0) => {
  const last = clamp((Math.abs(z) - (H - 0.3)) / 0.3);
  return TAXI.W / 2 - 0.045 * ((y - 0.62) / 0.38) ** 2 - 0.05 * last * last;
};

const LOWER: Skin = {
  stations: [
    H,
    H - 0.04,
    H - 0.12,
    ...along(H - 0.28, -H + 0.28, 28),
    -H + 0.12,
    -H + 0.04,
    -H,
    ...archStations(TAXI.axle, ARCH, 20),
  ],
  bottom: (z) => {
    const away = Math.min(...TAXI.axle.map((axle) => Math.abs(z - axle)));
    const tip = clamp((Math.abs(z) - (H - 0.05)) / 0.05);
    const base = LOW + 0.025 * tip * tip;
    return away < ARCH ? Math.max(base, TAXI.wheel + Math.sqrt(ARCH * ARCH - away * away)) : base;
  },
  top: curve([
    [H, 0.775],
    [H - 0.05, 0.815],
    [H - 0.2, 0.84],
    [1, 0.95],
    [-1.4, 0.955],
    [-H + 0.15, 0.925],
    [-H + 0.05, 0.9],
    [-H, 0.86],
  ]),
  side: flank,
  round: 0.058,
  crown: 0.02,
  sweep: swept,
  cornerSteps: 5,
  crease: 0.88,
};

const UPPER: Skin = {
  stations: [
    1.03, 0.96, 0.88, 0.8, 0.7, 0.6, 0.53, 0.46, 0.4, 0.26, 0.05, -0.195, -0.305, -0.55, -0.8, -0.825, -0.98, -1.06,
    -1.14, -1.22, -1.32, -1.42,
  ],
  bottom: () => BELT - 0.03,
  top: curve([
    [1.03, BELT],
    [0.4, 1.445],
    [0.26, 1.483],
    [0.1, 1.498],
    [-0.3, 1.505],
    [-0.7, 1.495],
    [-0.88, 1.476],
    [-0.98, 1.435],
    [-1.42, BELT],
  ]),
  side: (y) => 0.775 - (y - BELT) * 0.27,
  round: 0.062,
  crown: 0.025,
  sill: 0.975,
  sweep: planSweep(1.55, TAXI.W * 0.88, 0.05),
  cornerSteps: 5,
  crease: 0.9,
};

const TUB: Cabin = {
  wide: 0.72,
  floor: 0.29,
  sill: 0.975,
  front: 0.96,
  rear: -0.9,
  dash: 0.9,
  shelf: -1.32,
  seat: DRIVER_SEAT,
};

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftGreenhouse(k, glass, {
    skin: UPPER,
    body: SILVER,
    pillar: SILVER,
    glass: GLASS,
    pane: PANE,
    lining: LINING,
    frontScreen: [1.03, 0.4],
    rearScreen: [-0.98, -1.42],
    sideWindows: [
      [0.92, -0.195],
      [-0.305, -0.8],
      [-0.825, -1.13],
    ],
    tintBand: [0.53, 0.4, TINT],
  });
  if (glass !== null) cabin(k, TUB);
}

function ends(k: GeometryBuilder) {
  // Flush wraparound matte-black bumpers.
  for (const face of [1, -1]) {
    bentPlate(k, BUMPER, face, [0, 0.53], [TAXI.W - 0.04, 0.19], 0.036, end, 0.08);
    for (const side of [-1, 1]) {
      const reach = face > 0 ? H - TAXI.axle[0] - ARCH : H + TAXI.axle[1] - ARCH;
      k.box(BUMPER, side * 0.815, 0.435, face * (H - reach / 2 - 0.03), 0.068, 0.19, reach - 0.06);
    }
  }
  // Classic 5-bar chrome Crown Comfort grille.
  bentPlate(k, CHROME, 1, [0, 0.71], [0.76, 0.165], 0.008, end, 0.02);
  bentPlate(k, TRIM, 1, [0, 0.71], [0.72, 0.128], 0.012, end, 0.016);
  for (let i = 0; i < 5; i++) bentPlate(k, CHROME, 1, [0, 0.66 + i * 0.025], [0.7, 0.008], 0.016, end, 0.012);
  bentPlate(k, TRIM, 1, [0, 0.35], [0.76, 0.056], 0.006, end, 0.014);
  bentPlate(k, CHROME, -1, [0, 0.835], [0.6, 0.028], 0.01, end, 0.016);
  bentPlate(k, TRIM, -1, [0, 0.725], [0.54, 0.16], 0.006, end, 0.014);
  for (const side of [-1, 1]) {
    bentPlate(k, CHROME, 1, [side * 0.56, 0.71], [0.33, 0.165], 0.008, end, 0.02);
    bentPlate(k, LAMP, 1, [side * 0.56, 0.71], [0.305, 0.14], 0.012, end, 0.016);
    bentPlate(k, HEAD, 1, [side * 0.54, 0.71], [0.145, 0.095], 0.016, end, 0.014);
    bentPlate(k, LAMP, 1, [side * 0.75, 0.71], [0.065, 0.135], 0.01, end, 0.014);
    bentPlate(k, LAMP, 1, [side * 0.62, 0.345], [0.15, 0.056], 0.008, end, 0.014);
    for (const [style, y, h] of [
      [TAIL, 0.7, 0.12],
      [LAMP, 0.785, 0.045],
      [AMBER, 0.845, 0.07],
    ] as const) {
      bentPlate(k, style, -1, [side * 0.68, y], [0.18, h], 0.01, end, 0.016);
      k.box(style, side * 0.79, y - h / 2, -H + 0.12, 0.045, h, 0.12);
    }
    for (const z of TAXI.axle) k.box(TRIM, side * 0.72, 0.17, z - ARCH - 0.01, 0.2, 0.22, 0.015);
  }
  k.box(PLATE_F, 0, 0.36, H + 0.062, 0.52, 0.13, 0.02);
  k.box(PLATE_R, 0, 0.66, -H - 0.018, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = TAXI.axle;
  for (const side of [-1, 1]) {
    k.box(TRIM, side * (TAXI.W / 2 - 0.004), 0.535, (front + rear) / 2, 0.024, 0.056, front - rear - ARCH * 2);
    k.box(TRIM, side * 0.79, 0.2, (front + rear) / 2, 0.055, 0.055, front - rear - ARCH * 2);
    k.box(AMBER, side * 0.835, 0.75, 1.12, 0.016, 0.026, 0.065);
    for (const z of [-0.115, -0.92]) {
      const hx = side * (flank(0.81, z) + 0.005);
      k.box(TRIM, hx, 0.8, z, 0.016, 0.05, 0.15);
      k.box(CHROME, hx + side * 0.008, 0.815, z, 0.012, 0.022, 0.12);
    }
    const mx = side * (flank(0.95, 0.8) + 0.01);
    k.box(TRIM, mx + side * 0.032, 0.96, 0.8, 0.088, 0.044, 0.082);
    const mirror = new SphereGeometry(1, 12, 8).scale(0.098, 0.064, 0.05);
    k.add(TRIM, mirror.translate(mx + side * 0.08, 1.02, 0.79));
  }
  k.box(TRIM, -0.28, 0.96, 1.01, 0.45, 0.014, 0.02);
  k.box(TRIM, 0.28, 0.962, 0.99, 0.44, 0.014, 0.02);
}

function roofSign(k: GeometryBuilder) {
  const [y, top] = [1.545, 1.675];
  const LIT = body('#fff3cf', 0.4, 0, 1.2, 4);
  k.box(TRIM, 0, 1.51, 0, 0.6, 0.035, 0.2);
  const pt = (x: number, high: boolean, z: number): V3 => [
    x * (high ? 0.245 : 0.29),
    high ? top : y,
    z * (high ? 0.05 : 0.085),
  ];
  for (const [ax, az, bx, bz] of [
    [-1, 1, 1, 1],
    [1, 1, 1, -1],
    [1, -1, -1, -1],
    [-1, -1, -1, 1],
  ])
    k.quad(LIT, pt(ax, false, az), pt(bx, false, bz), pt(bx, true, bz), pt(ax, true, az));
  k.quad(LIT, pt(-1, true, 1), pt(1, true, 1), pt(1, true, -1), pt(-1, true, -1));
}

/** With `glass`, the windows go there and the cabin has an inside. Without, they are painted on. */
export function taxi(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftSkin(k, RED, LOWER, glass ? lid(TUB) : undefined);
  k.box(TRIM, 0, LOW - 0.02, 0, 1.3, 0.06, TAXI.L - 0.5);
  for (const z of TAXI.axle) k.box(TRIM, 0, LOW, z, 1.3, 0.48, ARCH * 2 + 0.1);
  greenhouse(k, glass);
  ends(k);
  sides(k);
  roofSign(k);
}
