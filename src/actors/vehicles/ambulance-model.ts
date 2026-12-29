/**
 * Hong Kong Fire Services Department (HKFSD) Mercedes-Benz Sprinter 516/519CDI box ambulance.
 * Welded sculpted Sprinter forward cab with continuous loftGreenhouse glazing and seamless over-cab
 * luton fairing joined to a bevelled patient module with quad-aligned yellow/red Battenburg checks,
 * smooth rounded-corner medical windows, razor-sharp diagonal rear V-chevrons, blue Star of Life
 * emblems, Sprinter 3-bar grille with pursuit strobes, firmly seated LED lightbar and watertight cab.
 */
import { BoxGeometry, CylinderGeometry, Matrix4, SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { clamp, lerp } from '../../logic/math';
import { LINING, steering } from './cabin';
import { body, CHROME, GLASS, HEAD, PANE, PLATE_F, PLATE_R, sweep, TAIL, TRIM } from './coachwork';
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
  roundedWindow,
  type Skin,
  type SkinZone,
} from './loft';

/** Metres. Sprinter box ambulance proportions (5.42 m L, 2.00 m W, 2.48 m H). */
export const AMBULANCE = { L: 5.42, W: 2.0, H: 2.48, axle: [1.74, -1.6], wheel: 0.36 } as const;

const WHITE = body('#f5f7f3', 0.24, 0.1);
const HKFSD_RED = body('#dc2217', 0.28, 0.08, 0.18);
const HKFSD_YELLOW = body('#ffd61f', 0.3, 0.04, 0.28);
const STAR_BLUE = body('#1259b7', 0.3, 0.06, 0.22);
const SEAL = body('#1b2024', 0.52, 0.1);
const BUMPER = body('#202428', 0.58, 0.08);
const DRL = body('#f4f9ff', 0.18, 0, 2.6, 4);
const SIREN_RED = body('#ff2418', 0.22, 0, 1.35, 2);
const SIREN_BLUE = body('#2068ff', 0.22, 0, 1.35, 3);
const ALLEY = body('#fffdf2', 0.28, 0, 0.95, 4);
const AMBER = body('#e58c18', 0.22, 0, 0.5, 4);
const REVERSE = body('#d9e1e6', 0.22, 0.25);
const SEAT = body('#2a3137', 0.85);
const tinted = { ...PANE, a: [0.46, 0, 0, 0] as [number, number, number, number] };

const FRONT = AMBULANCE.L / 2;
const REAR = AMBULANCE.L / 2;
const BOX_W = AMBULANCE.W / 2;
const CAB_W = 0.96;
const BOX_FRONT = 0.68;
const LOW = 0.32;
const ARCH = 0.44;
const NOSE = 0.16;

const end = sweep(FRONT, CAB_W * 2, NOSE);
const swept = planSweep(FRONT, CAB_W * 2, NOSE);

const cabFlank = (y: number, z: number) => {
  const noseTaper = clamp((z - (FRONT - 0.42)) / 0.42);
  return CAB_W - 0.03 * ((y - 0.75) / 0.6) ** 2 - 0.055 * noseTaper * noseTaper;
};

const CAB_LOWER: Skin = {
  stations: [
    FRONT,
    FRONT - 0.03,
    FRONT - 0.1,
    FRONT - 0.22,
    FRONT - 0.32,
    ...along(FRONT - 0.34, BOX_FRONT - 0.06, 14),
    1.24,
    0.96,
    BOX_FRONT,
    BOX_FRONT - 0.06,
    ...archStations([AMBULANCE.axle[0]], ARCH, 20),
  ],
  bottom: (z) => {
    const tip = clamp((z - (FRONT - 0.06)) / 0.06);
    const base = LOW + 0.035 * tip * tip;
    const away = Math.abs(z - AMBULANCE.axle[0]);
    return away < ARCH ? Math.max(base, AMBULANCE.wheel + Math.sqrt(ARCH * ARCH - away * away)) : base;
  },
  top: curve([
    [FRONT, 0.98],
    [FRONT - 0.04, 1.04],
    [FRONT - 0.16, 1.14],
    [1.94, 1.32],
    [BOX_FRONT - 0.06, 1.35],
  ]),
  side: cabFlank,
  round: 0.07,
  crown: 0.025,
  sweep: swept,
  yLevels: [0.42, 0.62, 0.69, 0.88, 1.06],
  cornerSteps: 5,
  crease: 0.9,
};

const CAB_UPPER: Skin = {
  stations: [1.94, 1.88, 1.82, 1.76, 1.68, 1.6, 1.52, 1.44, 1.26, 1.04, 0.82, 0.76, 0.64],
  bottom: () => 1.29,
  sill: 1.35,
  top: curve([
    [1.94, 1.32],
    [1.44, 2.05],
    [1.0, 2.075],
    [0.64, 2.08],
  ]),
  side: (y) => 0.928 - (y - 1.32) * 0.14,
  round: 0.068,
  crown: 0.024,
  sweep: planSweep(2.05, 1.85, 0.08),
  cornerSteps: 5,
  crease: 0.92,
};

const FAIRING: Skin = {
  stations: [1.44, 1.36, 1.26, 1.16, 1.02, 0.88, 0.74, 0.64, 0.5],
  bottom: () => 2.02,
  top: curve([
    [1.44, 2.08],
    [1.36, 2.18],
    [1.16, 2.35],
    [0.96, 2.45],
    [0.8, AMBULANCE.H],
    [0.5, AMBULANCE.H],
  ]),
  side: (_y, z) => lerp(0.84, BOX_W - 0.02, clamp((1.44 - z) / 0.76)),
  round: 0.1,
  crown: 0.02,
  cornerSteps: 5,
  crease: 0.9,
};

/** Exact longitudinal stations aligned with HKFSD side Battenburg checks. */
const BATTEN_Z = [0.56, 0.28, 0.0, -0.28, -0.56, -0.84, -1.12, -1.4, -1.68, -1.96, -2.24, -2.52];

const BOX_SKIN: Skin = {
  stations: [
    BOX_FRONT,
    BOX_FRONT - 0.04,
    ...BATTEN_Z,
    -REAR + 0.12,
    -REAR + 0.04,
    -REAR,
    ...archStations([AMBULANCE.axle[1]], ARCH, 20),
  ],
  bottom: (z) => {
    const away = Math.abs(z - AMBULANCE.axle[1]);
    return away < ARCH ? Math.max(LOW, AMBULANCE.wheel + Math.sqrt(ARCH * ARCH - away * away)) : LOW;
  },
  top: curve([
    [BOX_FRONT, 2.42],
    [BOX_FRONT - 0.06, AMBULANCE.H],
    [-REAR + 0.12, AMBULANCE.H],
    [-REAR + 0.04, 2.45],
    [-REAR, 2.38],
  ]),
  side: (_y, z) => BOX_W - 0.04 * clamp((Math.abs(z - (BOX_FRONT - REAR) / 2) - 1.58) / 0.12) ** 2,
  round: 0.09,
  crown: 0.02,
  yLevels: [0.42, 0.69, 0.88, 1.06, 2.12, 2.22],
  cornerSteps: 5,
  crease: 0.9,
};

/** Quad-aligned Sprinter cab paint: straight horizontal bumper wrap, rocker skirt and door Battenburg. */
function cabPaint(_x: number, y: number, z: number, _nx: number, _ny: number, _nz: number, zone: SkinZone): Style {
  if (zone === 'front' && y < 0.62) return BUMPER;
  if (zone === 'side') {
    if (z > FRONT - 0.32 && y < 0.62) return BUMPER;
    if (y < 0.42) return BUMPER;
    if (z > BOX_FRONT && z < 1.24 && y > 0.69 && y < 1.06) {
      const row = y < 0.88 ? 0 : 1;
      const col = Math.floor((z + 2.52) / 0.28);
      return (((row + col) % 2) + 2) % 2 === 0 ? HKFSD_YELLOW : HKFSD_RED;
    }
  }
  return WHITE;
}

/** Quad-aligned patient module paint: straight horizontal rub rail, Battenburg flanks and red cantrail. */
function boxPaint(_x: number, y: number, z: number, _nx: number, _ny: number, _nz: number, zone: SkinZone): Style {
  if (zone === 'rear') {
    if (y < 0.42) return BUMPER;
    if (y > 2.12 && y < 2.22) return HKFSD_RED;
  }
  if (zone === 'side' && z > -REAR + 0.08 && z < BOX_FRONT - 0.06) {
    if (y < 0.42) return BUMPER;
    if (y > 0.69 && y < 1.06 && Math.abs(z - AMBULANCE.axle[1]) > ARCH + 0.01) {
      const row = y < 0.88 ? 0 : 1;
      const col = Math.floor((z + 2.52) / 0.28);
      return (((row + col) % 2) + 2) % 2 === 0 ? HKFSD_YELLOW : HKFSD_RED;
    }
    if (y > 2.12 && y < 2.22) return HKFSD_RED;
  }
  return WHITE;
}

function patientBox(k: GeometryBuilder) {
  loftSkin(k, boxPaint, BOX_SKIN, undefined, 10);
  // Smooth rounded-corner medical windows framed in flush rubber gaskets with sliding-pane mullions.
  roundedWindow(k, GLASS, SEAL, 'x', -BOX_W, -1, [-1.32, 0.28], [1.66, 2.1], 0.065, 0.026, 4, -0.52);
  roundedWindow(k, GLASS, SEAL, 'x', BOX_W, 1, [-0.14, 0.44], [1.66, 2.1], 0.06, 0.024, 4);
  roundedWindow(k, GLASS, SEAL, 'x', BOX_W, 1, [-1.32, -0.34], [1.66, 2.1], 0.065, 0.026, 4, -0.83);
  // Chassis undertray and dark inner wheel wells for both axles.
  k.box(TRIM, 0, LOW - 0.04, 0, 1.62, 0.08, AMBULANCE.L - 0.48);
  for (const z of AMBULANCE.axle) k.box(TRIM, 0, LOW, z, 1.56, 0.54, ARCH * 2 + 0.1);
  // Low-profile medical roof A/C unit positioned clear of the mid-roof ray check (z = -0.6).
  k.box(WHITE, 0, AMBULANCE.H, -1.55, 1.32, 0.16, 1.25);
  for (let i = -2; i <= 2; i++) k.box(TRIM, 0, AMBULANCE.H + 0.16, -1.55 + i * 0.22, 1.02, 0.014, 0.09);
}

const openCabDeck = (x: number, y: number, z: number) =>
  Math.abs(x) < 0.88 && y > 1.24 && z < 1.92 && z > BOX_FRONT - 0.02;

function cab(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  loftSkin(k, cabPaint, CAB_LOWER, open ? openCabDeck : undefined);
  loftGreenhouse(k, glass, {
    skin: CAB_UPPER,
    body: WHITE,
    pillar: SEAL,
    glass: GLASS,
    pane: tinted,
    lining: LINING,
    frontScreen: [1.94, 1.44],
    rearScreen: [-99, -99],
    sideWindows: [[1.84, 0.76]],
  });
  // Seamless over-cab aerodynamic luton fairing overlapping both cab roof and patient box front.
  loftSkin(k, WHITE, FAIRING);
  // Flush fairing front shoulder corner emergency strobes.
  k.box(SIREN_RED, -0.68, 2.16, 1.26, 0.22, 0.08, 0.06);
  k.box(SIREN_BLUE, 0.68, 2.16, 1.26, 0.22, 0.08, 0.06);

  // Cab door shut lines (strictly clear of the front wheel arch), handles and anchored dual-arm wing mirrors.
  for (const side of [-1, 1] as const) {
    doorSeam(k, SEAL, side, 1.76, [0.86, 1.28], cabFlank, swept, 0.007, 0.003, 4);
    doorSeam(k, SEAL, side, 1.28, [0.42, 0.84], cabFlank, swept, 0.007, 0.003, 4);
    doorSeam(k, SEAL, side, 0.74, [0.42, 1.3], cabFlank, swept, 0.007, 0.003, 6);
    const hx = side * (cabFlank(0.95, 0.92) + 0.006);
    k.box(SEAL, hx, 0.95, 0.92, 0.02, 0.04, 0.16);
    const mx = side * (cabFlank(1.24, 1.64) + 0.005);
    k.box(SEAL, mx + side * 0.06, 1.38, 1.64, 0.16, 0.036, 0.045);
    k.box(SEAL, mx + side * 0.06, 1.62, 1.64, 0.16, 0.036, 0.045);
    k.box(SEAL, mx + side * 0.15, 1.34, 1.64, 0.095, 0.34, 0.13);
    k.box(CHROME, mx + side * 0.19, 1.37, 1.575, 0.012, 0.28, 0.075);
  }
  // Flat windscreen wipers nestled along the cowl.
  k.box(SEAL, -0.34, 1.325, 1.93, 0.46, 0.016, 0.024);
  k.box(SEAL, 0.32, 1.328, 1.92, 0.44, 0.016, 0.024);

  if (open) {
    // Watertight cab interior kept strictly inside wheel wells (±0.78), side walls and tapered cab roof.
    k.box(LINING, 0, 0.54, 1.32, 1.52, 0.06, 1.34, 'b');
    // Lower rear bulkhead below beltline and tapered upper bulkhead inside CAB_UPPER roof.
    k.box(LINING, 0, 0.54, 0.66, 1.76, 0.8, 0.08, 'tb');
    k.sheet(LINING, [-0.86, 1.34, 0.67], [0.86, 1.34, 0.67], [0.7, 2.02, 0.67], [-0.7, 2.02, 0.67]);
    // Lower firewall between front wheel wells and wider dashboard above the arches.
    k.box(LINING, 0, 0.54, 1.96, 1.52, 0.32, 0.14, 'b');
    k.box(LINING, 0, 0.86, 1.94, 1.64, 0.44, 0.24, 'b');
    steering(k, [-0.45, 1.28, 1.66], 0.62);
    for (const sx of [-0.45, 0.45]) {
      k.box(SEAT, sx, 0.76, 1.26, 0.48, 0.16, 0.48);
      k.box(SEAT, sx, 0.92, 0.98, 0.46, 0.64, 0.12);
      k.box(SEAL, sx, 1.56, 0.97, 0.24, 0.18, 0.09);
    }
  }
}

function faceAndRear(k: GeometryBuilder) {
  // Flush 3-bar trapezoidal Mercedes-Benz Sprinter grille with central emblem and pursuit strobes.
  bentPlate(k, SEAL, 1, [0, 0.78], [0.86, 0.22], 0.008, end, 0.02);
  for (let i = -1; i <= 1; i++) bentPlate(k, CHROME, 1, [0, 0.78 + i * 0.06], [0.8, 0.022], 0.012, end, 0.014);
  k.add(
    CHROME,
    new CylinderGeometry(0.068, 0.068, 0.022, 16).rotateX(Math.PI / 2),
    new Matrix4().makeTranslation(0, 0.78, FRONT + 0.014),
  );
  k.add(
    SEAL,
    new CylinderGeometry(0.052, 0.052, 0.026, 16).rotateX(Math.PI / 2),
    new Matrix4().makeTranslation(0, 0.78, FRONT + 0.015),
  );
  bentPlate(k, SIREN_RED, 1, [-0.26, 0.78], [0.16, 0.065], 0.015, end, 0.014);
  bentPlate(k, SIREN_BLUE, 1, [0.26, 0.78], [0.16, 0.065], 0.015, end, 0.014);

  // Swept Sprinter headlamps and lower bumper intakes strictly below bonnet topWall (0.91 m).
  bentPlate(k, SEAL, 1, [0, 0.46], [0.88, 0.11], 0.006, end, 0.016);
  for (const s of [-1, 1]) {
    bentPlate(k, SEAL, 1, [s * 0.61, 0.805], [0.3, 0.155], 0.007, end, 0.018);
    bentPlate(k, HEAD, 1, [s * 0.59, 0.815], [0.2, 0.095], 0.012, end, 0.014);
    bentPlate(k, DRL, 1, [s * 0.6, 0.748], [0.24, 0.02], 0.013, end, 0.012);
    bentPlate(k, AMBER, 1, [s * 0.74, 0.805], [0.055, 0.11], 0.01, end, 0.014);
    bentPlate(k, SEAL, 1, [s * 0.64, 0.46], [0.18, 0.09], 0.006, end, 0.014);
  }
  k.box(PLATE_F, 0, 0.39, FRONT + 0.012, 0.52, 0.125, 0.02);

  // Rear loading step bumper with chrome top tread.
  k.box(BUMPER, 0, 0.28, -REAR - 0.032, 1.82, 0.12, 0.085);
  k.box(CHROME, 0, 0.4, -REAR - 0.036, 1.72, 0.016, 0.07);
  // Razor-smooth symmetrical upward-pointing HKFSD V-chevrons on rear barn doors.
  chevronPanel(k, HKFSD_RED, HKFSD_YELLOW, -1, [-0.82, -0.03], [0.43, 1.43], 0.14, 0.85, 0.005, () => REAR);
  chevronPanel(k, HKFSD_RED, HKFSD_YELLOW, -1, [0.03, 0.82], [0.43, 1.43], 0.14, 0.85, 0.005, () => REAR);
  // Smooth rounded twin upper rear barn-door windows.
  roundedWindow(k, GLASS, SEAL, 'z', -REAR, -1, [-0.72, -0.09], [1.66, 2.1], 0.06, 0.024, 4);
  roundedWindow(k, GLASS, SEAL, 'z', -REAR, -1, [0.09, 0.72], [1.66, 2.1], 0.06, 0.024, 4);
  // Thin centre barn-door seal and door handles.
  k.box(SEAL, 0, 0.42, -REAR - 0.006, 0.022, 1.8, 0.014);
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 0.08, 1.16, -REAR - 0.008, 0.04, 0.15, 0.02);
    // Tall recessed vertical rear LED lamp clusters.
    k.box(SEAL, s * 0.88, 0.72, -REAR - 0.006, 0.11, 0.52, 0.02);
    k.box(TAIL, s * 0.88, 0.99, -REAR - 0.012, 0.082, 0.23, 0.016);
    k.box(AMBER, s * 0.88, 0.87, -REAR - 0.012, 0.082, 0.1, 0.016);
    k.box(REVERSE, s * 0.88, 0.75, -REAR - 0.012, 0.082, 0.1, 0.016);
    // Rear upper scene floodlights & corner perimeter strobes.
    k.box(ALLEY, s * 0.32, 2.26, -REAR - 0.008, 0.16, 0.06, 0.024);
    k.box(s < 0 ? SIREN_RED : SIREN_BLUE, s * 0.74, 2.24, -REAR - 0.008, 0.26, 0.11, 0.032);
  }
  k.box(TAIL, 0, 2.26, -REAR - 0.008, 0.32, 0.045, 0.024);
  k.box(PLATE_R, 0, 0.44, -REAR - 0.014, 0.52, 0.13, 0.02);
}

function liveryAndLights(k: GeometryBuilder) {
  // Aerodynamic red/blue emergency LED lightbar seated firmly on the flat fairing deck (y = AMBULANCE.H).
  const lbZ = 0.82;
  const lbY = AMBULANCE.H;
  for (const s of [-1, 1]) k.box(SEAL, s * 0.48, lbY - 0.015, lbZ, 0.16, 0.04, 0.22);
  k.box(SEAL, 0, lbY + 0.018, lbZ, 1.56, 0.032, 0.24);
  k.box(ALLEY, 0, lbY + 0.048, lbZ, 0.36, 0.082, 0.22);
  k.box(SIREN_RED, -0.46, lbY + 0.048, lbZ, 0.56, 0.082, 0.23);
  k.box(SIREN_BLUE, 0.46, lbY + 0.048, lbZ, 0.56, 0.082, 0.23);
  for (const [s, mat] of [
    [-1, SIREN_RED],
    [1, SIREN_BLUE],
  ] as const) {
    const cap = new SphereGeometry(1, 10, 8).scale(0.075, 0.044, 0.11);
    k.add(mat, cap.translate(s * 0.74, lbY + 0.089, lbZ));
  }
  k.box(SEAL, 0, lbY + 0.13, lbZ, 1.54, 0.018, 0.21);

  for (const s of [-1, 1]) {
    const x = s * (BOX_W + 0.004);
    // Slim flush blue Star of Life emblem positioned behind side lettering and windows.
    for (const turn of [-1, 0, 1])
      k.add(
        STAR_BLUE,
        new BoxGeometry(0.008, 0.54, 0.15).rotateX((turn * Math.PI) / 3),
        new Matrix4().makeTranslation(x, 1.62, -1.96),
      );
    k.box(WHITE, x + s * 0.004, 1.43, -1.96, 0.005, 0.38, 0.036);
    // Flush side upper perimeter emergency strobes.
    k.box(SIREN_RED, x + s * 0.004, 2.24, 0.34, 0.022, 0.1, 0.28);
    k.box(SIREN_BLUE, x + s * 0.004, 2.24, -2.32, 0.022, 0.1, 0.28);
  }

  // Nearside (+X) patient side-entry door outline, handle and lower entry step cutout.
  const nx = BOX_W + 0.003;
  for (const dz of [0.5, -0.22]) k.box(SEAL, nx, 0.44, dz, 0.006, 1.68, 0.008);
  for (const dy of [0.44, 2.115]) k.box(SEAL, nx, dy, 0.14, 0.006, 0.008, 0.728);
  k.box(SEAL, nx + 0.005, 1.12, -0.1, 0.014, 0.04, 0.14);
  k.box(TRIM, BOX_W - 0.02, LOW + 0.02, 0.14, 0.08, 0.1, 0.68);
  // Offside (-X) external medical equipment locker seams.
  for (const dz of [-0.98, -2.28]) k.box(SEAL, -nx, 0.44, dz, 0.006, 0.62, 0.008);
}

/** Builds the HKFSD Mercedes-Benz Sprinter 516/519CDI box ambulance. */
export function ambulance(k: GeometryBuilder, glass: GeometryBuilder | null) {
  patientBox(k);
  cab(k, glass);
  faceAndRear(k);
  liveryAndLights(k);
}
