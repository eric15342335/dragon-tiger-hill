/**
 * Hong Kong Fire Services Department (HKFSD) Mercedes-Benz Sprinter 516/519CDI box ambulance.
 * Two-part construction: sculpted Sprinter forward cab with transparent glass and aerodynamic roof
 * fairing joined to a smooth bevelled patient module with yellow/red Battenburg checks, blue Star
 * of Life emblems, rear hazard chevrons, grille strobes and red/blue emergency lightbar.
 */
import { BoxGeometry, Matrix4, SphereGeometry } from 'three/webgpu';

import type { GeometryBuilder } from '../../core/geometry/geometry-builder';
import { clamp } from '../../logic/math';
import { LINING, steering } from './cabin';
import { beam, body, CHROME, GLASS, HEAD, PANE, PLATE_F, PLATE_R, TAIL, TRIM } from './coachwork';
import {
  along,
  archStations,
  coachWheelArches,
  curve,
  floorRing,
  loftRings,
  loftSkin,
  roundedRing,
  type Skin,
} from './loft';

/** Metres. Sprinter box ambulance proportions (5.42 m L, 2.00 m W, 2.48 m H). */
export const AMBULANCE = { L: 5.42, W: 2.0, H: 2.48, axle: [1.74, -1.6], wheel: 0.36 } as const;

const WHITE = body('#f6f7f2', 0.26, 0.08);
const HKFSD_RED = body('#dc2217', 0.32, 0, 0.2);
const HKFSD_YELLOW = body('#ffd61f', 0.34, 0, 0.32);
const STAR_BLUE = body('#1259b7', 0.32, 0.05, 0.25);
const SEAL = body('#1f2529', 0.55, 0.08);
const SIREN_RED = body('#ff2418', 0.24, 0, 1.2, 2);
const SIREN_BLUE = body('#2a6bff', 0.24, 0, 1.2, 3);
const ALLEY = body('#fffdf2', 0.3, 0, 0.85, 4);
const AMBER = body('#e08a1b', 0.25, 0, 0.45, 4);
const SEAT = body('#2a3137', 0.85);
const tinted = { ...PANE, a: [0.46, 0, 0, 0] as [number, number, number, number] };

const FRONT = AMBULANCE.L / 2;
const REAR = AMBULANCE.L / 2;
const BOX_W = AMBULANCE.W / 2;
const CAB_W = 0.94;
const BOX_FRONT = 0.68;
const LOW = 0.32;

const CAB_LOWER: Skin = {
  stations: [
    ...along(FRONT, FRONT - 0.16, 4),
    ...along(FRONT - 0.24, BOX_FRONT - 0.04, 10),
    ...archStations([AMBULANCE.axle[0]], 0.44, 16),
  ],
  bottom: (z) => {
    const away = Math.abs(z - AMBULANCE.axle[0]);
    return away < 0.44 ? Math.max(LOW, AMBULANCE.wheel + Math.sqrt(0.44 * 0.44 - away * away)) : LOW;
  },
  top: curve([
    [FRONT, 0.92],
    [FRONT - 0.12, 1.06],
    [FRONT - 0.48, 1.28],
    [1.82, 1.38],
    [BOX_FRONT - 0.04, 1.4],
  ]),
  side: (y, z) => {
    const noseTaper = clamp((z - (FRONT - 0.4)) / 0.4);
    return CAB_W - 0.03 * ((y - 0.7) / 0.6) ** 2 - 0.06 * noseTaper * noseTaper;
  },
  round: 0.08,
  crown: 0.028,
  cornerSteps: 5,
  crease: 0.88,
};

function patientBox(k: GeometryBuilder) {
  const skirt = roundedRing(LOW, BOX_W, BOX_FRONT, REAR, 0.12, 6);
  const mid = roundedRing(1.5, BOX_W, BOX_FRONT, REAR, 0.12, 6);
  const eave = roundedRing(2.38, BOX_W - 0.02, BOX_FRONT - 0.02, REAR - 0.02, 0.12, 6);
  const crown = roundedRing(AMBULANCE.H, BOX_W - 0.14, BOX_FRONT - 0.14, REAR - 0.14, 0.14, 6);

  loftRings(
    k,
    [
      { style: WHITE, low: skirt, high: mid, skip: [13, 27] },
      { style: WHITE, low: mid, high: eave },
      { style: WHITE, low: eave, high: crown },
    ],
    { style: WHITE, ring: crown, crownY: AMBULANCE.H + 0.02 },
    0.88,
  );
  coachWheelArches(
    k,
    WHITE,
    TRIM,
    BOX_W,
    LOW,
    1.5,
    BOX_FRONT - 0.12,
    REAR - 0.12,
    [AMBULANCE.axle[1]],
    0.44,
    0.48,
    0.26,
    18,
  );
  floorRing(k, TRIM, skirt);
}

function cab(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  loftSkin(k, WHITE, CAB_LOWER);
  // Aerodynamic roof fairing smoothly joining cab windscreen header to patient box roof.
  // Rear cab transition pillar joining cab roof down to the lower cab body behind door glass.
  k.box(WHITE, 0, 1.38, 0.68, CAB_W * 1.88, 0.74, 0.16);
  const fLow = roundedRing(2.08, CAB_W - 0.04, 1.48, -BOX_FRONT, 0.12, 5);
  const fHigh = roundedRing(AMBULANCE.H, BOX_W - 0.12, 0.86, -BOX_FRONT, 0.12, 5);
  loftRings(
    k,
    [{ style: WHITE, low: fLow, high: fHigh }],
    { style: WHITE, ring: fHigh, crownY: AMBULANCE.H + 0.01 },
    0.88,
  );
  // Lower cab floor and step sills.
  k.box(TRIM, 0, LOW - 0.04, 0, 1.62, 0.1, AMBULANCE.L - 0.5);

  // Sloped windscreen & cab side door windows.
  const target = glass ?? k;
  const winStyle = open ? tinted : GLASS;
  target.quad(winStyle, [-0.76, 1.36, 1.84], [0.76, 1.36, 1.84], [0.74, 2.08, 1.38], [-0.74, 2.08, 1.38]);
  for (const side of [-1, 1]) {
    const x = side * 0.9;
    // A-pillar framing the sloped windscreen.
    beam(k, WHITE, [side * 0.84, 1.34, 1.84], [side * 0.8, 2.1, 1.38], 0.1);
    beam(k, WHITE, [side * 0.88, 1.38, 0.72], [side * 0.88, 2.1, 0.72], 0.1);
    const a: [number, number, number] = [x, 1.36, 1.72];
    const b: [number, number, number] = [x, 1.36, 0.78];
    const c: [number, number, number] = [x, 2.04, 0.78];
    const d: [number, number, number] = [x, 2.04, 1.36];
    if (side > 0) target.quad(winStyle, a, b, c, d);
    else target.quad(winStyle, b, a, d, c);
    // Wide dual-arm commercial wing mirrors & cab door handles/seams.
    k.box(SEAL, side * 0.98, 1.48, 1.62, 0.18, 0.04, 0.05);
    k.box(SEAL, side * 1.07, 1.36, 1.62, 0.11, 0.34, 0.14);
    k.box(CHROME, side * 1.11, 1.38, 1.555, 0.014, 0.28, 0.08);
    k.box(SEAL, side * 0.945, 0.78, 0.95, 0.018, 0.042, 0.16);
    k.box(SEAL, side * 0.94, 0.42, 1.72, 0.014, 0.92, 0.018);
  }
  if (open) {
    // Watertight cab interior enclosure behind the windscreen and doors.
    k.box(LINING, 0, 0.56, 1.32, 1.72, 0.08, 1.42, 'b');
    k.box(LINING, 0, 0.56, 0.66, 1.82, 1.56, 0.12, 'tb');
    k.box(LINING, 0, 2.08, 1.05, 1.64, 0.06, 0.8, 't');
    k.box(LINING, 0, 1.06, 1.98, 1.68, 0.3, 0.42, 'b');
    steering(k, [-0.45, 1.28, 1.66], 0.62);
    for (const sx of [-0.45, 0.45]) {
      k.box(SEAT, sx, 0.76, 1.26, 0.48, 0.16, 0.48);
      k.box(SEAT, sx, 0.92, 0.98, 0.46, 0.64, 0.12);
      k.box(SEAL, sx, 1.56, 0.97, 0.24, 0.18, 0.09);
    }
  }
}

function faceAndRear(k: GeometryBuilder) {
  // Sprinter 3-slat chrome/black grille with twin red/blue flashing strobes.
  k.box(SEAL, 0, 0.76, FRONT - 0.01, 0.96, 0.26, 0.07);
  for (let i = 0; i < 3; i++) k.box(CHROME, 0, 0.81 + i * 0.065, FRONT + 0.018, 0.88, 0.022, 0.03);
  k.box(SIREN_RED, -0.34, 0.82, FRONT + 0.032, 0.18, 0.075, 0.035);
  k.box(SIREN_BLUE, 0.34, 0.82, FRONT + 0.032, 0.18, 0.075, 0.035);
  k.box(SEAL, 0, 0.42, FRONT + 0.01, 1.72, 0.24, 0.08);
  k.box(PLATE_F, 0, 0.4, FRONT + 0.055, 0.52, 0.125, 0.02);
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 0.66, 0.84, FRONT - 0.02, 0.34, 0.21, 0.07);
    k.box(HEAD, s * 0.63, 0.86, FRONT + 0.008, 0.23, 0.16, 0.04);
    k.box(AMBER, s * 0.79, 0.86, FRONT + 0.004, 0.07, 0.15, 0.04);
    beam(k, SEAL, [s * 0.36 - 0.22, 1.38, 1.85], [s * 0.36 + 0.24, 1.43, 1.8], 0.018);
  }

  // Rear split barn doors, step bumper and diagonal red/yellow safety chevrons.
  k.box(SEAL, 0, 0.44, -REAR - 0.008, 0.028, 1.78, 0.025);
  k.box(SEAL, 0, 0.3, -REAR - 0.035, 1.88, 0.14, 0.1);
  k.box(PLATE_R, 0, 0.44, -REAR - 0.016, 0.52, 0.13, 0.02);
  for (const s of [-1, 1]) {
    // High-vis diagonal chevron bands on rear doors.
    for (let i = 0; i < 4; i++) {
      const band = i % 2 === 0 ? HKFSD_RED : HKFSD_YELLOW;
      k.box(band, s * (0.48 + i * 0.1), 0.56, -REAR - 0.008, 0.098, 0.42, 0.022);
    }
    k.box(TAIL, s * 0.88, 0.72, -REAR - 0.01, 0.12, 0.48, 0.03);
    k.box(AMBER, s * 0.88, 1.02, -REAR - 0.01, 0.12, 0.12, 0.03);
    // Rear upper corner strobes.
    k.box(s < 0 ? SIREN_RED : SIREN_BLUE, s * 0.76, 2.24, -REAR - 0.01, 0.28, 0.15, 0.06);
  }
}

function liveryAndLights(k: GeometryBuilder) {
  // Aerodynamic red/blue emergency roof lightbar on cab fairing.
  const lbZ = 1.18;
  const lbY = 2.5;
  k.box(SEAL, 0, lbY - 0.05, lbZ, 1.66, 0.07, 0.3);
  k.box(ALLEY, 0, lbY + 0.02, lbZ, 0.42, 0.12, 0.28);
  k.box(SIREN_RED, -0.52, lbY + 0.02, lbZ, 0.58, 0.12, 0.29);
  k.box(SIREN_BLUE, 0.52, lbY + 0.02, lbZ, 0.58, 0.12, 0.29);
  for (const [s, mat] of [
    [-1, SIREN_RED],
    [1, SIREN_BLUE],
  ] as const) {
    const cap = new SphereGeometry(1, 10, 8).scale(0.08, 0.062, 0.13);
    k.add(mat, cap.translate(s * 0.81, lbY + 0.08, lbZ));
  }

  // HKFSD side markings: yellow/red Battenburg checks, red cantrail stripe, Star of Life and corner strobes.
  for (const s of [-1, 1]) {
    const x = s * (BOX_W + 0.008);
    k.box(HKFSD_RED, x, 2.09, -1.01, 0.022, 0.1, 3.24);
    for (let i = 0; i < 11; i++) {
      const cz = -2.42 + i * 0.28;
      k.box(i % 2 === 0 ? HKFSD_YELLOW : HKFSD_RED, x, 0.8, cz, 0.022, 0.14, 0.276);
      k.box(i % 2 === 0 ? HKFSD_RED : HKFSD_YELLOW, x, 0.94, cz, 0.022, 0.14, 0.276);
    }
    // Blue Star of Life emblem near rear quarter.
    for (const turn of [-1, 0, 1])
      k.add(
        STAR_BLUE,
        new BoxGeometry(0.024, 0.72, 0.2).rotateX((turn * Math.PI) / 3),
        new Matrix4().makeTranslation(x, 1.62, -1.82),
      );
    k.box(WHITE, x + s * 0.012, 1.36, -1.82, 0.012, 0.52, 0.048);
    // Side upper perimeter emergency strobes.
    k.box(SIREN_RED, x + s * 0.008, 2.24, 0.34, 0.036, 0.13, 0.32);
    k.box(SIREN_BLUE, x + s * 0.008, 2.24, -2.3, 0.036, 0.13, 0.32);
  }
}

/** Builds the HKFSD Mercedes-Benz Sprinter box ambulance. */
export function ambulance(k: GeometryBuilder, glass: GeometryBuilder | null) {
  patientBox(k);
  cab(k, glass);
  faceAndRear(k);
  liveryAndLights(k);
}
