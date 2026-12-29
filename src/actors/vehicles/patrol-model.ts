/**
 * Hong Kong Police Force (HKPF) Traffic Branch marked patrol saloon based on the BMW 5 Series (G30).
 * Built as one welded, smoothly contoured executive saloon with quad-aligned royal-blue and
 * fluorescent lime-yellow Battenburg flanks, HKPF red accent stripe, razor-smooth diagonal rear
 * safety chevrons, iconic twin kidney grilles with red/blue pursuit strobes, twin-halo LED headlamps,
 * L-shaped LED tail lamps, sculpted aerodynamic roof LED lightbar, shark-fin aerial and police whip.
 */
import { CylinderGeometry, Matrix4, SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { clamp } from '../../logic/math';
import { cabin, type Cabin, lid, LINING } from './cabin';
import { body, CHROME, DRIVER_SEAT, GLASS, HEAD, PANE, PLATE_F, PLATE_R, sweep, TAIL, TRIM } from './coachwork';
import {
  along,
  archStations,
  bentPlate,
  chevronPanel,
  curve,
  doorSeam,
  loftGreenhouse,
  loftSkin,
  planSweep,
  type Skin,
  type SkinZone,
} from './loft';

/** Metres. Executive saloon proportions matching BMW 5 Series G30 (4.72 m L, 1.82 m W, 2.76 m wheelbase). */
export const PATROL = { L: 4.72, W: 1.82, axle: [1.4, -1.36], wheel: 0.33 } as const;

const WHITE = body('#f4f6f7', 0.2, 0.12);
const HKPF_BLUE = body('#0f3b8c', 0.24, 0.16);
const BATTEN_YELLOW = body('#dce81a', 0.28, 0.06, 0.22);
const HKPF_RED = body('#dc2217', 0.24, 0.12, 0.15);
const CHEV_YELLOW = body('#f5d41a', 0.3, 0.05, 0.25);
const GLOSS_BLACK = body('#14181c', 0.2, 0.35);
const DARK_CHROME = body('#555d64', 0.22, 0.85);
const DRL = body('#f2f8ff', 0.18, 0, 2.8, 4);
const SIREN_RED = body('#ff2418', 0.22, 0, 1.35, 2);
const SIREN_BLUE = body('#2068ff', 0.22, 0, 1.35, 3);
const ALLEY = body('#fffdf2', 0.28, 0, 0.95, 4);
const AMBER = body('#e58c18', 0.22, 0, 0.55, 4);
const REVERSE = body('#d9e1e6', 0.22, 0.25);

const H = PATROL.L / 2;
const NOSE = 0.18;
const LOW = 0.24;
const BELT = 0.94;
const ARCH = PATROL.wheel + 0.075;
const end = sweep(H, PATROL.W, NOSE);
const swept = planSweep(H, PATROL.W, NOSE);

const flank = (y: number, z = 0) => {
  const taperEnd = clamp((Math.abs(z) - (H - 0.34)) / 0.34);
  const tumble = clamp((y - 0.68) / 0.32);
  const swell = 0.026 * Math.sin(clamp((y - LOW) / (BELT - LOW)) * Math.PI);
  return PATROL.W / 2 - 0.03 * tumble * tumble - 0.045 * taperEnd * taperEnd + swell - 0.02;
};

/** Exact longitudinal stations aligned with HKPF Battenburg checkerboard edges. */
const BATTEN_STATIONS = [-2.06, -1.72, -1.38, -1.04, -0.7, -0.36, -0.02, 0.32, 0.66, 1.0, 1.34, 1.68, 2.02];

const LOWER: Skin = {
  stations: [
    H,
    H - 0.03,
    H - 0.09,
    H - 0.2,
    ...along(H - 0.3, -H + 0.3, 28),
    ...BATTEN_STATIONS,
    -H + 0.28,
    -H + 0.2,
    -H + 0.09,
    -H + 0.03,
    -H,
    ...archStations(PATROL.axle, ARCH, 20),
  ],
  bottom: (z) => {
    const away = Math.min(...PATROL.axle.map((axle) => Math.abs(z - axle)));
    const tip = clamp((Math.abs(z) - (H - 0.06)) / 0.06);
    const base = LOW + 0.04 * tip * tip;
    return away < ARCH ? Math.max(base, PATROL.wheel + Math.sqrt(ARCH * ARCH - away * away)) : base;
  },
  top: curve([
    [H, 0.72],
    [H - 0.03, 0.76],
    [H - 0.12, 0.82],
    [1.04, 0.94],
    [-1.08, 0.96],
    [-1.72, 0.96],
    [-H + 0.12, 0.9],
    [-H + 0.03, 0.84],
    [-H, 0.8],
  ]),
  side: flank,
  round: 0.06,
  crown: 0.026,
  sweep: swept,
  yLevels: [0.3, 0.36, 0.455, 0.59, 0.72, 0.77, 0.84],
  capXs: [-1, -0.92, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.92, 1],
  cornerSteps: 5,
  crease: 0.9,
};

const UPPER: Skin = {
  stations: [
    1.06, 0.98, 0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42, 0.22, 0.02, -0.18, -0.27, -0.52, -0.8, -1.0, -1.08, -1.12, -1.2,
    -1.28, -1.36, -1.44, -1.52, -1.62,
  ],
  bottom: () => BELT - 0.04,
  top: curve([
    [1.06, BELT],
    [0.42, 1.4],
    [0.24, 1.435],
    [-0.12, 1.445],
    [-0.58, 1.44],
    [-0.86, 1.42],
    [-1.08, 1.375],
    [-1.34, 1.18],
    [-1.62, BELT + 0.015],
  ]),
  side: (y) => 0.805 - (y - BELT) * 0.28,
  round: 0.062,
  crown: 0.025,
  sill: 0.97,
  sweep: planSweep(1.75, PATROL.W * 0.9, 0.085),
  cornerSteps: 5,
  crease: 0.92,
};

const TUB: Cabin = {
  wide: 0.75,
  floor: 0.28,
  sill: 0.97,
  front: 0.98,
  rear: -1.08,
  dash: 0.9,
  shelf: -1.5,
  seat: DRIVER_SEAT,
};

/** Quad-aligned HKPF livery callback so rocker skirts, air dams & Battenburg have crisp straight edges. */
function patrolPaint(x: number, y: number, z: number, _nx: number, _ny: number, _nz: number, zone: SkinZone): Style {
  if (zone === 'front') {
    if (y < 0.455 && Math.abs(x) < 0.64) return GLOSS_BLACK;
    if (y > 0.3 && y < 0.455 && Math.abs(x) >= 0.64 && Math.abs(x) < 0.78) return GLOSS_BLACK;
  }
  if (zone === 'rear' && y < 0.36) return GLOSS_BLACK;
  if (zone === 'side' && z > -H + 0.14 && z < H - 0.14) {
    if (y < 0.3) return GLOSS_BLACK;
    if (z < -H + 0.28 && y > 0.72 && y < 0.84) return TAIL;
    const away = Math.min(...PATROL.axle.map((axle) => Math.abs(z - axle)));
    if (away > ARCH + 0.01 && z > -2.06 && z < 2.02) {
      if (y > 0.455 && y < 0.72) {
        const row = y < 0.59 ? 0 : 1;
        const col = Math.floor((z + 2.06) / 0.34);
        return (((row + col) % 2) + 2) % 2 === 0 ? HKPF_BLUE : BATTEN_YELLOW;
      }
      if (y > 0.72 && y < 0.77) return HKPF_RED;
    }
  }
  return WHITE;
}

function greenhouse(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftGreenhouse(k, glass, {
    skin: UPPER,
    body: WHITE,
    pillar: GLOSS_BLACK,
    glass: GLASS,
    pane: PANE,
    lining: LINING,
    frontScreen: [1.06, 0.42],
    rearScreen: [-1.08, -1.62],
    sideWindows: [
      [0.9, -0.18],
      [-0.27, -1.08],
      [-1.12, -1.34],
    ],
    blackPillars: [
      [-0.18, -0.27],
      [-1.08, -1.12],
    ],
  });
  if (glass !== null) {
    cabin(k, TUB);
    // Rear parcel-shelf emergency strobes visible through the rear screen.
    k.box(SIREN_RED, -0.26, 0.99, -1.32, 0.22, 0.055, 0.075);
    k.box(SIREN_BLUE, 0.26, 0.99, -1.32, 0.22, 0.055, 0.075);
  }
}

/** Sleek aerodynamic low-profile HKPF roof LED lightbar, shark-fin aerial and police TETRA whip. */
function lightbar(k: GeometryBuilder) {
  const z = -0.18;
  const base = 1.465;
  for (const s of [-1, 1]) k.box(GLOSS_BLACK, s * 0.44, base - 0.032, z, 0.14, 0.045, 0.18);
  k.box(GLOSS_BLACK, 0, base + 0.004, z, 1.16, 0.032, 0.21);
  k.box(ALLEY, 0, base + 0.032, z, 0.26, 0.064, 0.19);
  k.box(SIREN_RED, -0.36, base + 0.032, z, 0.44, 0.064, 0.2);
  k.box(SIREN_BLUE, 0.36, base + 0.032, z, 0.44, 0.064, 0.2);
  for (const [s, mat] of [
    [-1, SIREN_RED],
    [1, SIREN_BLUE],
  ] as const) {
    const cap = new SphereGeometry(1, 10, 8).scale(0.06, 0.036, 0.095);
    k.add(mat, cap.translate(s * 0.58, base + 0.064, z));
  }
  k.box(GLOSS_BLACK, 0, base + 0.096, z, 1.16, 0.016, 0.19);
  // BMW shark-fin aerial + single slim police TETRA radio whip.
  k.box(GLOSS_BLACK, 0, 1.43, -0.8, 0.048, 0.045, 0.13);
  k.quad(GLOSS_BLACK, [-0.02, 1.43, -0.73], [-0.02, 1.43, -0.9], [-0.01, 1.525, -0.89], [-0.01, 1.485, -0.75]);
  k.quad(GLOSS_BLACK, [0.02, 1.43, -0.9], [0.02, 1.43, -0.73], [0.01, 1.485, -0.75], [0.01, 1.525, -0.89]);
  k.add(GLOSS_BLACK, new CylinderGeometry(0.005, 0.01, 0.32, 8), new Matrix4().makeTranslation(0, 1.61, -0.96));
}

function ends(k: GeometryBuilder) {
  // Iconic BMW twin kidney grilles with chrome surrounds, dark slats and red/blue pursuit strobes.
  for (const side of [-1, 1]) {
    const gx = side * 0.2;
    bentPlate(k, CHROME, 1, [gx, 0.615], [0.34, 0.175], 0.008, end, 0.018);
    bentPlate(k, GLOSS_BLACK, 1, [gx, 0.615], [0.305, 0.142], 0.011, end, 0.014);
    for (let i = -2; i <= 2; i++)
      bentPlate(k, DARK_CHROME, 1, [gx + i * 0.056, 0.615], [0.012, 0.136], 0.014, end, 0.012);
    // Angular BMW twin-halo LED headlamps strictly within nose corner width.
    bentPlate(k, GLOSS_BLACK, 1, [side * 0.59, 0.635], [0.32, 0.11], 0.007, end, 0.016);
    for (const dx of [-0.06, 0.055])
      bentPlate(k, HEAD, 1, [side * 0.58 + dx, 0.642], [0.095, 0.054], 0.011, end, 0.012);
    bentPlate(k, DRL, 1, [side * 0.585, 0.598], [0.27, 0.016], 0.012, end, 0.01);
    bentPlate(k, AMBER, 1, [side * 0.72, 0.635], [0.055, 0.062], 0.009, end, 0.012);
    // Rear L-shaped BMW LED tail lamps strictly inside rear width.
    bentPlate(k, GLOSS_BLACK, -1, [side * 0.57, 0.77], [0.38, 0.11], 0.007, end, 0.016);
    bentPlate(k, TAIL, -1, [side * 0.57, 0.755], [0.35, 0.045], 0.011, end, 0.012);
    bentPlate(k, TAIL, -1, [side * 0.69, 0.785], [0.11, 0.075], 0.011, end, 0.012);
    bentPlate(k, REVERSE, -1, [side * 0.48, 0.79], [0.12, 0.025], 0.012, end, 0.01);
    bentPlate(k, AMBER, -1, [side * 0.61, 0.79], [0.09, 0.024], 0.012, end, 0.01);
    // Dual chrome exhaust tips tucked inside the rear diffuser.
    k.box(CHROME, side * 0.52, 0.275, -H - 0.006, 0.088, 0.042, 0.06);
  }
  // Razor-smooth diagonal red/yellow HKPF safety chevrons hugging the curved rear fascia.
  chevronPanel(k, HKPF_RED, CHEV_YELLOW, -1, [-0.74, -0.29], [0.37, 0.7], 0.11, 0.85, 0.005, end);
  chevronPanel(k, HKPF_RED, CHEV_YELLOW, -1, [0.29, 0.74], [0.37, 0.7], 0.11, 0.85, 0.005, end);
  // Twin grille emergency strobes.
  bentPlate(k, SIREN_RED, 1, [-0.2, 0.615], [0.12, 0.048], 0.016, end, 0.012);
  bentPlate(k, SIREN_BLUE, 1, [0.2, 0.615], [0.12, 0.048], 0.016, end, 0.012);
  // Subtle integrated rear boot-lip spoiler flush on the trailing deck edge.
  bentPlate(k, WHITE, -1, [0, 0.87], [1.28, 0.032], 0.012, end, 0.04);
  // AM-series HKPF plates.
  k.box(PLATE_F, 0, 0.31, H + 0.012, 0.52, 0.12, 0.02);
  k.box(PLATE_R, 0, 0.5, -H - 0.012, 0.52, 0.13, 0.02);
}

function sides(k: GeometryBuilder) {
  const [front, rear] = PATROL.axle;
  for (const side of [-1, 1] as const) {
    // Crisp flush door shut seams following the curved flank.
    for (const [z, y0] of [
      [0.92, 0.3],
      [-0.22, 0.3],
      [-1.16, 0.72],
    ])
      doorSeam(k, GLOSS_BLACK, side, z, [y0, 0.88], flank, swept, 0.007, 0.003, 6);
    // Slim flush body-coloured door handles.
    for (const z of [-0.08, -0.96]) {
      const hx = side * (flank(0.84, z) + 0.006);
      k.box(WHITE, hx, 0.835, z, 0.02, 0.032, 0.15);
      k.box(GLOSS_BLACK, hx + side * 0.008, 0.842, z, 0.008, 0.014, 0.13);
    }
    // Contoured aerodynamic BMW wing mirrors anchored directly into front door shoulder.
    const mx = side * (flank(0.95, 0.7) + 0.01);
    k.box(GLOSS_BLACK, mx + side * 0.035, 0.94, 0.7, 0.09, 0.048, 0.09);
    const mirror = new SphereGeometry(1, 12, 8).scale(0.095, 0.06, 0.056);
    k.add(WHITE, mirror.translate(mx + side * 0.085, 0.985, 0.69));
    // Tucked mudflaps behind wheels.
    for (const z of [front, rear]) k.box(TRIM, side * 0.77, 0.19, z - ARCH - 0.008, 0.17, 0.19, 0.016);
  }
  // Low-profile windscreen wipers resting neatly along cowl.
  k.box(TRIM, -0.26, 0.945, 1.03, 0.44, 0.014, 0.02);
  k.box(TRIM, 0.28, 0.948, 1.01, 0.42, 0.014, 0.02);
}

/** Builds the marked Hong Kong Police Force BMW 5 Series (G30) patrol saloon. */
export function patrol(k: GeometryBuilder, glass: GeometryBuilder | null) {
  loftSkin(k, patrolPaint, LOWER, glass ? lid(TUB) : undefined);
  k.box(TRIM, 0, LOW - 0.02, 0, 1.4, 0.06, PATROL.L - 0.48);
  for (const z of PATROL.axle) k.box(TRIM, 0, LOW, z, 1.36, 0.48, ARCH * 2 + 0.1);
  greenhouse(k, glass);
  ends(k);
  sides(k);
  lightbar(k);
}
