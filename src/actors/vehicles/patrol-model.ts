/**
 * Hong Kong Police Force marked patrol saloon (divisional "jam sandwich" white/blue/red livery).
 * Proportions match modern HKPF saloon fleets (Kia Cerato / BMW 3/5-Series class), with a low-profile
 * red/blue LED roof lightbar, grille strobes, rear hazard chevrons, and twin roof radio aerials.
 */
import { CylinderGeometry, Matrix4, SphereGeometry } from 'three/webgpu';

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

/** Metres. Full-size patrol saloon (4.66 m L, 1.78 m W, 2.70 m wheelbase). */
export const PATROL = { L: 4.66, W: 1.78, axle: [1.36, -1.34], wheel: 0.32 } as const;

const WHITE = body('#f3f5f6', 0.22, 0.1);
const HKPF_BLUE = body('#163b8c', 0.26, 0.18);
const HKPF_RED = body('#d4231c', 0.26, 0.15);
const CHEV_YELLOW = body('#f5d01b', 0.34, 0.05, 0.25);
const GLOSS_BLACK = body('#16191c', 0.26, 0.32);
const SIREN_RED = body('#ff2418', 0.24, 0, 1.2, 2);
const SIREN_BLUE = body('#2a6bff', 0.24, 0, 1.2, 3);
const ALLEY = body('#fffdf2', 0.3, 0, 0.9, 4);
const AMBER = body('#e08a1b', 0.24, 0, 0.5, 4);
const SEAT = body('#191e23', 0.85);

const H = PATROL.L / 2;
const NOSE = 0.2;
const LOW = 0.24;
const BELT = 0.95;
const ARCH = PATROL.wheel + 0.075;
const end = sweep(H, PATROL.W, NOSE);
const swept = planSweep(H, PATROL.W, NOSE);

const flank = (y: number, z = 0) => {
  const taperEnd = clamp((Math.abs(z) - (H - 0.36)) / 0.36);
  const tumble = clamp((y - 0.68) / 0.32);
  const swell = 0.028 * Math.sin(clamp((y - LOW) / (BELT - LOW)) * Math.PI);
  return PATROL.W / 2 - 0.032 * tumble * tumble - 0.042 * taperEnd * taperEnd + swell - 0.022;
};

const LOWER: Skin = {
  stations: [
    ...along(H, H - 0.2, 4),
    ...along(H - 0.28, -H + 0.28, 22),
    ...along(-H + 0.2, -H, 4),
    ...archStations(PATROL.axle, ARCH, 18),
  ],
  bottom: (z) => {
    const away = Math.min(...PATROL.axle.map((axle) => Math.abs(z - axle)));
    return away < ARCH ? Math.max(LOW, PATROL.wheel + Math.sqrt(ARCH * ARCH - away * away)) : LOW;
  },
  top: curve([
    [H, 0.66],
    [H - 0.08, 0.75],
    [H - 0.28, 0.83],
    [1.06, 0.94],
    [-1.05, 0.96],
    [-1.68, 0.965],
    [-H + 0.22, 0.935],
    [-H + 0.08, 0.88],
    [-H, 0.82],
  ]),
  side: flank,
  round: 0.07,
  crown: 0.026,
  sweep: swept,
  cornerSteps: 4,
};

const pillar = (y: number) => 0.79 - (y - BELT) * 0.29;
const UPPER: Skin = {
  stations: [1.06, 0.84, 0.6, 0.38, 0.22, 0.05, -0.25, -0.62, -0.88, -1.04, -1.24, -1.48, -1.62],
  bottom: () => BELT - 0.04,
  top: curve([
    [1.06, BELT],
    [0.42, 1.41],
    [0.24, 1.45],
    [-0.12, 1.465],
    [-0.58, 1.46],
    [-0.88, 1.435],
    [-1.06, 1.38],
    [-1.36, 1.18],
    [-1.62, BELT + 0.02],
  ]),
  side: pillar,
  round: 0.068,
  crown: 0.026,
  cornerSteps: 4,
};

const [SILL, HEADER] = [0.975, 1.38];
const WINDOWS: readonly WindowQuad[] = [
  [
    [0.86, SILL],
    [-0.18, SILL],
    [-0.18, HEADER],
    [0.4, HEADER],
  ],
  [
    [-0.27, SILL],
    [-0.96, SILL],
    [-0.85, HEADER - 0.01],
    [-0.27, HEADER],
  ],
  [
    [-1.01, SILL + 0.01],
    [-1.32, SILL + 0.03],
    [-1.02, HEADER - 0.04],
    [-0.9, HEADER - 0.01],
  ],
];

const FRAME: readonly WindowQuad[] = [
  [
    [1.05, 0.92],
    [0.86, 0.92],
    [0.37, 1.43],
    [0.46, 1.43],
  ],
  [
    [-0.18, 0.92],
    [-0.27, 0.92],
    [-0.27, 1.43],
    [-0.18, 1.43],
  ],
  [
    [-0.955, 0.92],
    [-1.015, 0.92],
    [-0.905, 1.415],
    [-0.84, 1.415],
  ],
  [
    [-1.3, 0.92],
    [-1.61, 0.92],
    [-1.08, 1.4],
    [-1.01, 1.4],
  ],
  [
    [1.05, 0.92],
    [-1.61, 0.92],
    [-1.56, SILL + 0.01],
    [1.0, SILL + 0.005],
  ],
  [
    [0.44, HEADER - 0.01],
    [-1.04, HEADER - 0.01],
    [-1.09, 1.43],
    [0.41, 1.43],
  ],
];

const TUB: Cabin = {
  wide: 0.74,
  floor: 0.28,
  sill: 0.975,
  front: 0.98,
  rear: -1.04,
  dash: 0.9,
  shelf: -1.48,
  seat: DRIVER_SEAT,
};

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  if (open) {
    loftSkin(k, WHITE, UPPER, (_, y) => y < 1.405);
    k.quad(LINING, [-0.66, 1.405, -1.08], [0.66, 1.405, -1.08], [0.66, 1.405, 0.42], [-0.66, 1.405, 0.42]);
    for (const [i, quad] of FRAME.entries()) {
      sidePane(k, i === 1 || i === 2 ? GLOSS_BLACK : WHITE, quad, pillar, 0.002);
      sidePane(k, LINING, [quad[1], quad[0], quad[3], quad[2]], pillar, -0.025);
    }
    cabin(k, TUB);
    // Rear parcel-shelf emergency warning strobes.
    k.box(SIREN_RED, -0.26, 1.0, -1.28, 0.22, 0.055, 0.08);
    k.box(SIREN_BLUE, 0.26, 1.0, -1.28, 0.22, 0.055, 0.08);
  } else {
    loftSkin(k, WHITE, UPPER);
    sidePane(
      k,
      GLOSS_BLACK,
      [
        [0.9, SILL - 0.01],
        [-1.35, SILL + 0.02],
        [-1.03, HEADER + 0.005],
        [0.42, HEADER + 0.015],
      ],
      pillar,
      0.002,
    );
  }
  for (const corners of WINDOWS) {
    sidePane(glass ?? k, open ? PANE : GLASS, corners, pillar, 0.006);
    if (!open)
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
  for (const face of [1, -1]) {
    const zRange: [number, number] = face > 0 ? [1.06, 0.42] : [-1.62, -1.06];
    endScreen(
      glass ?? k,
      open ? PANE : GLASS,
      face,
      [0.04, 0.96],
      [-0.98, 0.98],
      zRange,
      UPPER.top,
      pillar,
      0.068,
      0.026,
      0.007,
      6,
    );
    if (open) {
      endScreen(k, TRIM, face, [0, 0.06], [-1.02, 1.02], zRange, UPPER.top, pillar, 0.068, 0.026, 0.008, 6);
      endScreen(k, TRIM, face, [0.94, 1], [-1.02, 1.02], zRange, UPPER.top, pillar, 0.068, 0.026, 0.008, 6);
      for (const side of [-1, 1]) beam(k, WHITE, [side * 0.77, 0.94, zRange[0]], [side * 0.63, 1.41, zRange[1]], 0.072);
    }
  }
}

/** Low-profile aerodynamic HKPF roof LED lightbar and dual roof radio aerials. */
function lightbar(k: GeometryBuilder) {
  const z = -0.22;
  const base = 1.485;
  // Dark mounting feet and centre crossbar resting flush on roof crown.
  for (const s of [-1, 1]) k.box(GLOSS_BLACK, s * 0.46, base - 0.03, z, 0.14, 0.05, 0.2);
  k.box(GLOSS_BLACK, 0, base + 0.01, z, 1.18, 0.04, 0.24);
  // Central white alley / nameplate pod.
  k.box(ALLEY, 0, base + 0.045, z, 0.24, 0.078, 0.22);
  // Left red and right blue contoured LED modules.
  k.box(SIREN_RED, -0.36, base + 0.045, z, 0.46, 0.078, 0.23);
  k.box(SIREN_BLUE, 0.36, base + 0.045, z, 0.46, 0.078, 0.23);
  // End caps smoothly rounding the lightbar tips.
  for (const [s, mat] of [
    [-1, SIREN_RED],
    [1, SIREN_BLUE],
  ] as const) {
    const cap = new SphereGeometry(1, 10, 8).scale(0.065, 0.042, 0.11);
    k.add(mat, cap.translate(s * 0.59, base + 0.084, z));
  }
  k.box(GLOSS_BLACK, 0, base + 0.123, z, 1.18, 0.018, 0.22);
  // Dual short roof police radio whips.
  for (const [x, h] of [
    [-0.14, 0.34],
    [0.14, 0.26],
  ]) {
    k.add(GLOSS_BLACK, new CylinderGeometry(0.008, 0.014, h, 8), new Matrix4().makeTranslation(x, base + h / 2, -0.82));
  }
}

function livery(k: GeometryBuilder) {
  // Classic HKPF "jam sandwich": royal blue broad band with red upper pinstripe along both flanks.
  sideStripe(k, HKPF_BLUE, -2.04, 1.98, 0.54, 0.72, flank, 0.018, 16);
  sideStripe(k, HKPF_RED, -2.04, 1.98, 0.725, 0.775, flank, 0.02, 16);
  // Wrap blue/red stripes around front and rear bumpers for 360-degree identity.
  bentPlate(k, HKPF_BLUE, 1, [0, 0.6], [1.62, 0.045], 0.02, end, 0.045);
  bentPlate(k, HKPF_RED, 1, [0, 0.64], [1.58, 0.025], 0.022, end, 0.045);
  // Rear boot high-visibility red/yellow battenburg chevrons flanking the registration plate.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const style = i % 2 === 0 ? HKPF_RED : CHEV_YELLOW;
      bentPlate(k, style, -1, [side * (0.4 + i * 0.1), 0.5], [0.098, 0.17], 0.014, end, 0.03);
    }
  }
  bentPlate(k, HKPF_BLUE, -1, [0, 0.74], [0.9, 0.038], 0.012, end, 0.03);
}

function ends(k: GeometryBuilder) {
  // Sharp patrol grille with chrome frame slats and twin flashing red/blue grille strobes.
  bentPlate(k, GLOSS_BLACK, 1, [0, 0.64], [0.88, 0.16], 0.018, end, 0.05);
  bentPlate(k, CHROME, 1, [0, 0.715], [0.9, 0.018], 0.024, end, 0.03);
  for (let i = 0; i < 3; i++) bentPlate(k, CHROME, 1, [0, 0.59 + i * 0.042], [0.82, 0.012], 0.024, end, 0.02);
  bentPlate(k, SIREN_RED, 1, [-0.22, 0.66], [0.14, 0.05], 0.04, end, 0.03);
  bentPlate(k, SIREN_BLUE, 1, [0.22, 0.66], [0.14, 0.05], 0.04, end, 0.03);

  bentPlate(k, GLOSS_BLACK, 1, [0, 0.36], [1.24, 0.15], 0.016, end, 0.05);
  bentPlate(k, GLOSS_BLACK, -1, [0, 0.32], [1.46, 0.12], 0.014, end, 0.05);
  bentPlate(k, TRIM, -1, [0, 0.58], [0.62, 0.16], 0.008, end, 0.02);

  for (const side of [-1, 1]) {
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.62, 0.68], [0.42, 0.125], 0.016, end, 0.05);
    bentPlate(k, HEAD, 1, [side * 0.59, 0.68], [0.26, 0.082], 0.024, end, 0.04);
    bentPlate(k, AMBER, 1, [side * 0.78, 0.68], [0.09, 0.082], 0.022, end, 0.04);
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.72, 0.38], [0.2, 0.13], 0.014, end, 0.04);
    bentPlate(k, GLOSS_BLACK, -1, [side * 0.62, 0.74], [0.44, 0.14], 0.014, end, 0.05);
    bentPlate(k, TAIL, -1, [side * 0.6, 0.74], [0.36, 0.095], 0.022, end, 0.04);
    bentPlate(k, AMBER, -1, [side * 0.76, 0.715], [0.095, 0.036], 0.024, end, 0.03);
    k.box(TAIL, side * 0.84, 0.695, -H + 0.18, 0.045, 0.095, 0.22);
    k.box(CHROME, side * 0.5, 0.275, -H - 0.01, 0.09, 0.045, 0.08);
  }
  // AM-series HKPF plates.
  k.box(PLATE_F, 0, 0.31, H + 0.032, 0.52, 0.12, 0.02);
  k.box(PLATE_R, 0, 0.5, -H - 0.016, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = PATROL.axle;
  sideStripe(k, TRIM, -1.0, 1.0, 0.24, 0.295, flank, 0.008, 6);
  for (const side of [-1, 1]) {
    for (const z of [0.95, -0.22, -1.24])
      for (let i = 0; i < 4; i++) {
        const [a, b] = [i, i + 1].map((n) => lerp(z === -1.24 ? 0.68 : 0.3, 0.9, n / 4));
        beam(k, TRIM, [side * (flank(a, z) + 0.003), a, z], [side * (flank(b, z) + 0.003), b, z], 0.008);
      }
    for (const z of [-0.08, -0.96]) {
      k.box(WHITE, side * (flank(0.81, z) + 0.012), 0.795, z, 0.03, 0.04, 0.16);
      k.box(GLOSS_BLACK, side * (flank(0.81, z) + 0.026), 0.802, z, 0.01, 0.016, 0.14);
    }
    const mirror = new SphereGeometry(1, 12, 8).scale(0.11, 0.068, 0.058);
    k.add(WHITE, mirror.translate(side * 0.94, 1.0, 0.72));
    beam(k, GLOSS_BLACK, [side * 0.8, 0.93, 0.75], [side * 0.9, 0.97, 0.73], 0.036);
    for (const z of [front, rear]) k.box(TRIM, side * 0.76, 0.19, z - ARCH - 0.008, 0.18, 0.2, 0.016);
  }
  for (const x of [-0.48, 0.14]) beam(k, TRIM, [x, 0.97, 1.03], [x + 0.44, 1.0, 0.97], 0.015);
}

/** Builds the marked Hong Kong Police Force patrol saloon. */
export function patrol(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftSkin(k, WHITE, LOWER, glass ? lid(TUB) : undefined);
  k.box(TRIM, 0, LOW - 0.02, 0, 1.38, 0.06, PATROL.L - 0.46);
  for (const z of PATROL.axle) k.box(TRIM, 0, LOW, z, 1.34, 0.48, ARCH * 2 + 0.1);
  greenhouse(k, glass);
  livery(k);
  ends(k);
  sides(k);
  lightbar(k);
}
