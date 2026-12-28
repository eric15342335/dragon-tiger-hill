/**
 * The saloon that nearly every Hong Kong taxi has been since the nineties (Toyota Crown Comfort YXS10/TSS10),
 * drawn after photographs of urban taxis on Wikimedia Commons (VV 9455 and KX 3816). Refined with smooth
 * 4-step shoulder fillets, finer wheel arches, side wing repeaters, bonnet creases and roof drip rails.
 */
import { SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder, V3 } from '../../core/geometry/geometry-builder';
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
  type Skin,
  type WindowQuad,
} from './loft';

/** Metres. The wheels and the hitbox go by these. */
export const TAXI = { L: 4.69, W: 1.7, axle: [1.38, -1.32], wheel: 0.32 } as const satisfies Record<string, unknown>;
const RED = body('#b3121a', 0.24, 0.12);
const SILVER = body('#bfc4c5', 0.3, 0.35);
const BUMPER = body('#1d2123', 0.5);
const LAMP = body('#c4cccf', 0.08, 0.7);
const SEAT = body('#05080a', 0.3);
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
    ...along(H, H - 0.15, 4),
    ...along(H - 0.3, -H + 0.3, 28),
    ...along(-H + 0.15, -H, 4),
    ...archStations(TAXI.axle, ARCH, 18),
  ],
  bottom: (z) => {
    const away = Math.min(...TAXI.axle.map((axle) => Math.abs(z - axle)));
    return away < ARCH ? Math.max(LOW, TAXI.wheel + Math.sqrt(ARCH * ARCH - away * away)) : LOW;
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
  cornerSteps: 4,
};
const pillar = (y: number) => 0.775 - (y - BELT) * 0.27;
const UPPER: Skin = {
  stations: [1.03, 0.82, 0.6, 0.4, 0.34, 0.26, 0.1, -0.3, -0.7, -0.88, -0.98, -1.05, -1.2, -1.42],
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
  side: pillar,
  round: 0.064,
  crown: 0.025,
  cornerSteps: 4,
};

const [SILL, HEADER] = [0.975, 1.4];
const WINDOWS: readonly WindowQuad[] = [
  [
    [0.88, SILL],
    [-0.195, SILL],
    [-0.195, HEADER],
    [0.4, HEADER],
  ],
  [
    [-0.305, SILL],
    [-0.8, SILL],
    [-0.8, HEADER],
    [-0.305, HEADER],
  ],
  [
    [-0.825, SILL],
    [-1.13, SILL],
    [-0.92, HEADER],
    [-0.825, HEADER],
  ],
];
const FRAME: readonly WindowQuad[] = [
  [
    [1.05, 0.92],
    [0.87, 0.92],
    [0.38, 1.45],
    [0.44, 1.45],
  ],
  [
    [-0.19, 0.92],
    [-0.31, 0.92],
    [-0.31, 1.45],
    [-0.19, 1.45],
  ],
  [
    [-0.798, 0.92],
    [-0.827, 0.92],
    [-0.827, 1.45],
    [-0.798, 1.45],
  ],
  [
    [-1.12, 0.92],
    [-1.44, 0.92],
    [-0.97, 1.45],
    [-0.9, 1.45],
  ],
  [
    [1.03, 0.92],
    [-1.42, 0.92],
    [-1.4, SILL + 0.005],
    [0.97, SILL + 0.005],
  ],
  [
    [0.45, HEADER - 0.005],
    [-0.95, HEADER - 0.005],
    [-0.98, 1.45],
    [0.4, 1.45],
  ],
];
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

function glazing(k: GeometryBuilder) {
  for (const face of [1, -1]) {
    const zRange: [number, number] = face > 0 ? [1.03, 0.4] : [-1.42, -0.98];
    endScreen(k, TRIM, face, [0.05, 0.99], [-1.03, 1.03], zRange, UPPER.top, pillar, 0.064, 0.025, 0.004, 6);
    endScreen(k, GLASS, face, [0.09, 0.95], [-0.97, 0.97], zRange, UPPER.top, pillar, 0.064, 0.025, 0.01, 6);
    for (const x of [-0.5, 0.5]) {
      endScreen(k, SEAT, face, [0.12, 0.5], [x - 0.26, x + 0.26], zRange, UPPER.top, pillar, 0.064, 0.025, 0.014, 4);
      endScreen(k, SEAT, face, [0.55, 0.74], [x - 0.13, x + 0.13], zRange, UPPER.top, pillar, 0.064, 0.025, 0.014, 4);
    }
  }
  endScreen(k, TINT, 1, [0.85, 0.95], [-0.97, 0.97], [1.03, 0.4], UPPER.top, pillar, 0.064, 0.025, 0.014, 6);
  sidePane(
    k,
    CHROME,
    [
      [0.93, SILL - 0.016],
      [-0.22, SILL - 0.016],
      [-0.22, HEADER + 0.016],
      [0.405, HEADER + 0.016],
    ],
    pillar,
    0.004,
  );
  sidePane(
    k,
    CHROME,
    [
      [-0.28, SILL - 0.016],
      [-1.17, SILL - 0.016],
      [-0.93, HEADER + 0.016],
      [-0.28, HEADER + 0.016],
    ],
    pillar,
    0.004,
  );
  for (const corners of WINDOWS) sidePane(k, GLASS, corners, pillar, 0.01);
  sidePane(
    k,
    SEAT,
    [
      [0.12, SILL],
      [-0.12, SILL],
      [-0.14, 1.18],
      [0.02, 1.18],
    ],
    pillar,
    0.014,
  );
  sidePane(
    k,
    SEAT,
    [
      [0, 1.2],
      [-0.11, 1.2],
      [-0.12, 1.32],
      [-0.03, 1.32],
    ],
    pillar,
    0.014,
  );
  sidePane(
    k,
    SEAT,
    [
      [-0.6, SILL],
      [-0.79, SILL],
      [-0.79, 1.19],
      [-0.7, 1.19],
    ],
    pillar,
    0.014,
  );
}

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder) {
  loftSkin(k, SILVER, UPPER, (_, y) => y < 1.42);
  k.quad(LINING, [-0.66, 1.43, -1], [0.66, 1.43, -1], [0.66, 1.43, 0.42], [-0.66, 1.43, 0.42]);
  for (const quad of FRAME) {
    sidePane(k, SILVER, quad, pillar, 0.002);
    sidePane(k, LINING, [quad[1], quad[0], quad[3], quad[2]], pillar, -0.025);
  }
  for (const corners of WINDOWS) {
    sidePane(glass, PANE, corners, pillar, 0.004);
    for (const side of [-1, 1])
      for (const [i, [z, y]] of corners.entries()) {
        const [to, up] = corners[(i + 1) % 4];
        beam(k, CHROME, [side * (pillar(y) + 0.004), y, z], [side * (pillar(up) + 0.004), up, to], 0.016);
      }
  }
  for (const face of [1, -1]) {
    const zRange: [number, number] = face > 0 ? [1.03, 0.4] : [-1.42, -0.98];
    endScreen(glass, PANE, face, [0.03, 0.97], [-1.03, 1.03], zRange, UPPER.top, pillar, 0.064, 0.025, 0.006, 6);
    for (const edge of [
      [0, 0.07],
      [0.93, 1],
    ] as const)
      endScreen(k, TRIM, face, edge, [-1.03, 1.03], zRange, UPPER.top, pillar, 0.064, 0.025, 0.008, 6);
    for (const side of [-1, 1])
      beam(k, SILVER, [side * 0.755, 0.94, zRange[0]], [side * 0.625, 1.45, zRange[1]], 0.075);
  }
  endScreen(
    glass,
    { ...TINT, mat: 'glass', a: [0.75, 0, 0, 0] },
    1,
    [0.83, 0.94],
    [-1, 1],
    [1.03, 0.4],
    UPPER.top,
    pillar,
    0.064,
    0.025,
    0.01,
    6,
  );
  cabin(k, TUB);
}

function ends(k: GeometryBuilder) {
  for (const face of [1, -1]) {
    bentPlate(k, BUMPER, face, [0, 0.53], [TAXI.W + 0.02, 0.19], 0.055, end, 0.1);
    for (const side of [-1, 1]) {
      const reach = face > 0 ? H - TAXI.axle[0] - ARCH : H + TAXI.axle[1] - ARCH;
      k.box(BUMPER, side * 0.83, 0.435, face * (H - reach / 2 - 0.03), 0.075, 0.19, reach - 0.06);
    }
  }
  bentPlate(k, CHROME, 1, [0, 0.71], [0.78, 0.17], 0.012, end);
  bentPlate(k, TRIM, 1, [0, 0.71], [0.735, 0.13], 0.02, end);
  for (let i = 0; i < 5; i++) bentPlate(k, CHROME, 1, [0, 0.66 + i * 0.025], [0.72, 0.007], 0.028, end, 0.02);
  bentPlate(k, TRIM, 1, [0, 0.35], [0.8, 0.06], 0.004, end);
  bentPlate(k, CHROME, -1, [0, 0.835], [0.62, 0.03], 0.02, end);
  bentPlate(k, TRIM, -1, [0, 0.725], [0.56, 0.17], 0.002, end);
  for (const side of [-1, 1]) {
    bentPlate(k, CHROME, 1, [side * 0.57, 0.71], [0.35, 0.17], 0.01, end);
    bentPlate(k, LAMP, 1, [side * 0.57, 0.71], [0.325, 0.145], 0.018, end);
    bentPlate(k, HEAD, 1, [side * 0.55, 0.71], [0.15, 0.1], 0.024, end);
    bentPlate(k, LAMP, 1, [side * 0.785, 0.71], [0.09, 0.145], 0.012, end);
    k.box(LAMP, side * 0.806, 0.638, H - 0.17, 0.05, 0.145, 0.17);
    bentPlate(k, LAMP, 1, [side * 0.64, 0.345], [0.16, 0.06], 0.006, end);
    for (const [style, y, h] of [
      [TAIL, 0.7, 0.12],
      [LAMP, 0.785, 0.045],
      [AMBER, 0.845, 0.07],
    ] as const) {
      bentPlate(k, style, -1, [side * 0.71, y], [0.2, h], 0.012, end);
      k.box(style, side * 0.803, y - h / 2, -H + 0.12, 0.05, h, 0.13);
    }
    for (const z of TAXI.axle) k.box(TRIM, side * 0.72, 0.17, z - ARCH - 0.01, 0.2, 0.22, 0.015);
  }
  k.box(PLATE_F, 0, 0.36, H + 0.062, 0.52, 0.13, 0.02);
  k.box(PLATE_R, 0, 0.66, -H - 0.018, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = TAXI.axle;
  for (const side of [-1, 1]) {
    k.box(TRIM, side * (TAXI.W / 2 + 0.004), 0.535, (front + rear) / 2, 0.026, 0.06, front - rear - ARCH * 2);
    k.box(TRIM, side * 0.79, 0.2, (front + rear) / 2, 0.06, 0.06, front - rear - ARCH * 2);
    beam(k, RED, [side * 0.56, 0.88, 1.05], [side * 0.52, 0.82, H - 0.18], 0.018);
    beam(k, CHROME, [side * 0.635, 1.445, 0.35], [side * 0.635, 1.445, -0.94], 0.014);
    k.box(AMBER, side * 0.848, 0.75, 1.12, 0.016, 0.028, 0.068);
    for (const [z, low] of [
      [0.97, 0.26],
      [-0.25, 0.26],
      [-1.13, 0.72],
    ])
      for (let i = 0; i < 4; i++) {
        const [a, b] = [i, i + 1].map((n) => lerp(low, 0.9, n / 4));
        beam(k, TRIM, [side * (flank(a) - 0.001), a, z], [side * (flank(b) - 0.001), b, z], 0.009);
      }
    for (const z of [-0.115, -0.92]) {
      k.box(TRIM, side * 0.843, 0.8, z, 0.012, 0.055, 0.16);
      k.box(CHROME, side * 0.852, 0.815, z, 0.018, 0.026, 0.125);
    }
    const mirror = new SphereGeometry(1, 14, 10).scale(0.105, 0.07, 0.055);
    k.add(TRIM, mirror.translate(side * 0.92, 1.035, 0.8));
    beam(k, TRIM, [side * 0.77, 0.98, 0.82], [side * 0.88, 1, 0.81], 0.04);
  }
  for (const x of [-0.52, 0.12]) beam(k, TRIM, [x, 1.0, 1.0], [x + 0.46, 1.045, 0.945], 0.016);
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
  if (glass) greenhouse(k, glass);
  else {
    loftSkin(k, SILVER, UPPER);
    glazing(k);
  }
  ends(k);
  sides(k);
  roofSign(k);
}
