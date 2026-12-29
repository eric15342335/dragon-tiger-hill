/**
 * White Hong Kong commercial van based on the Toyota HiAce H200 (2014-2019 facelift, standard roof).
 * Features smooth rounded corners, bold 2-bar trapezoidal chrome grille, transparent front cab glass
 * with a watertight bulkhead, nearside sliding door rail and vertical pillar-mounted tail lamps.
 */
import type { GeometryBuilder, V3 } from '../../core/geometry/geometry-builder';
import { LINING, steering } from './cabin';
import { beam, body, CHROME, GLASS, HEAD, PANE, PLATE_F, PLATE_R, TAIL, TRIM } from './coachwork';
import { coachWheelArches, floorRing, loftRings, roundedRing, windowGrid } from './loft';

/** Metres. Standard-roof HK HiAce H200 proportions (4.86 m L, 1.84 m W, 2.08 m H). */
export const VAN = { L: 4.86, W: 1.84, H: 2.08, axle: [1.54, -1.5], wheel: 0.33 } as const;

const WHITE = body('#eceee8', 0.28, 0.08);
const SEAL = body('#20262a', 0.55, 0.08);
const BUMPER = body('#222629', 0.52, 0.06);
const AMBER = body('#e08a1b', 0.25, 0, 0.45, 4);
const REVERSE = body('#d4dbe0', 0.2, 0.3);
const SEAT = body('#313a40', 0.88);
const tinted = { ...PANE, a: [0.46, 0, 0, 0] as [number, number, number, number] };

const HALF_W = VAN.W / 2;
const FRONT = VAN.L / 2;
const REAR = VAN.L / 2;
const LOW = 0.28;
const SILL = 1.18;
const HEADER = 1.9;
const EAVE = 2.0;

/** Segment indices on a 28-point ring (`cornerSteps = 6`). */
const SEG_FRONT = 6;
const SEG_LEFT = 13;
const SEG_REAR = 20;
const SEG_RIGHT = 27;

const mixP = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const fOff = (p: V3, dx: number, dy: number, dz: number): V3 => [p[0] + dx, p[1] + dy, p[2] + dz];

function shell(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const open = glass !== null;
  const skirt = roundedRing(LOW, HALF_W, FRONT, REAR, 0.14, 6);
  const sill = roundedRing(SILL, HALF_W, FRONT - 0.02, REAR, 0.14, 6);
  const header = roundedRing(HEADER, HALF_W - 0.05, FRONT - 0.38, REAR - 0.04, 0.14, 6);
  const eave = roundedRing(EAVE, HALF_W - 0.08, FRONT - 0.44, REAR - 0.08, 0.14, 6);
  const crown = roundedRing(VAN.H, HALF_W - 0.2, FRONT - 0.54, REAR - 0.18, 0.16, 6);

  // Weld all vertical coachwork rings and the crowned roof cap into one seamless smooth shell.
  loftRings(
    k,
    [
      { style: WHITE, low: skirt, high: sill, skip: [SEG_LEFT, SEG_RIGHT] },
      { style: WHITE, low: sill, high: header, skip: [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT] },
      { style: WHITE, low: header, high: eave },
      { style: WHITE, low: eave, high: crown },
    ],
    { style: WHITE, ring: crown, crownY: VAN.H + 0.015 },
    0.88,
  );
  coachWheelArches(k, WHITE, TRIM, HALF_W, LOW, SILL, FRONT - 0.14, REAR - 0.14, VAN.axle, 0.4, 0.44, 0.24, 18);

  // Front windscreen framed with dark rubber gasket and subdivided for crisp far-LOD glazing.
  const target = glass ?? k;
  const winStyle = open ? tinted : GLASS;
  const [f0, f1, f2, f3] = [sill[SEG_FRONT], sill[SEG_FRONT + 1], header[SEG_FRONT + 1], header[SEG_FRONT]];
  if (!open) k.quad(SEAL, f0, f1, f2, f3);
  if (open) {
    // Frame-only border around the open front windscreen using thin gasket strips.
    k.box(SEAL, 0, SILL, FRONT - 0.025, 1.56, 0.035, 0.045);
    k.box(SEAL, 0, HEADER - 0.03, FRONT - 0.375, 1.46, 0.035, 0.045);
    windowGrid(
      target,
      winStyle,
      fOff(f0, 0.02, 0.02, 0.008),
      fOff(f1, -0.02, 0.02, 0.008),
      fOff(f2, -0.02, -0.02, 0.008),
      fOff(f3, 0.02, -0.02, 0.008),
      4,
      2,
    );
  } else {
    windowGrid(
      k,
      GLASS,
      fOff(f0, 0.02, 0.02, 0.012),
      fOff(f1, -0.02, 0.02, 0.012),
      fOff(f2, -0.02, -0.02, 0.012),
      fOff(f3, 0.02, -0.02, 0.012),
      4,
      2,
    );
  }
  // Rear tailgate window stays dark-tinted cargo glazing.
  windowGrid(k, GLASS, sill[SEG_REAR], sill[SEG_REAR + 1], header[SEG_REAR + 1], header[SEG_REAR], 4, 2);
  k.quad(
    SEAL,
    [0.76, SILL, -REAR - 0.004],
    [-0.76, SILL, -REAR - 0.004],
    [-0.73, HEADER, -REAR + 0.036],
    [0.73, HEADER, -REAR + 0.036],
  );

  // Side glazing split at the cab bulkhead (z = 0.22): open transparent front cab, dark cargo rear.
  const splitZ = 0.22;
  const tSplitL = (splitZ - sill[SEG_LEFT][2]) / (sill[SEG_LEFT + 1][2] - sill[SEG_LEFT][2]);
  for (const [seg, isLeft] of [
    [SEG_LEFT, true],
    [SEG_RIGHT, false],
  ] as const) {
    const t = isLeft ? tSplitL : 1 - tSplitL;
    const s0 = sill[seg];
    const s1 = sill[(seg + 1) % sill.length];
    const h0 = header[seg];
    const h1 = header[(seg + 1) % header.length];
    const sm = mixP(s0, s1, t);
    const hm = mixP(h0, h1, t);
    if (isLeft) {
      // Front half is open cab door glass, rear half is dark cargo side panel.
      windowGrid(target, winStyle, s0, sm, hm, h0, 3, 2);
      windowGrid(k, GLASS, sm, s1, h1, hm, 4, 2);
    } else {
      windowGrid(k, GLASS, s0, sm, hm, h0, 4, 2);
      windowGrid(target, winStyle, sm, s1, h1, hm, 3, 2);
    }
  }

  floorRing(k, TRIM, skirt);

  // Subtle longitudinal HiAce roof stiffening ribs resting flush on the solid crowned roof.
  for (const x of [-0.42, -0.14, 0.14, 0.42]) k.box(WHITE, x, VAN.H + 0.004, -0.36, 0.055, 0.016, 3.15);

  // Watertight cab interior kept strictly inside curved roof, eaves and front wheel wells (±0.68).
  if (open) {
    // Front footwell between front wheel wells, plus wider rear cab floor behind the front arch.
    k.box(LINING, 0, 0.52, 1.16, 1.32, 0.08, 1.88, 'b');
    k.box(LINING, 0, 0.52, 0.67, 1.72, 0.08, 0.9, 'b');
    // Stepped cargo bulkhead stopping cleanly below the curved van eaves (HEADER = 1.90, x = ±0.87).
    k.box(LINING, 0, 0.52, 0.22, 1.72, 0.68, 0.08, 'tb');
    k.box(LINING, 0, 1.2, 0.22, 1.6, 0.66, 0.08, 'tb');
    k.box(LINING, 0, 1.85, 1.05, 1.54, 0.05, 1.64, 't');
    // Dashboard & steering wheel.
    k.box(LINING, 0, 0.96, 1.92, 1.66, 0.22, 0.48, 'b');
    steering(k, [-0.42, 1.24, 1.56], 0.65);
    // Front twin seats.
    for (const sx of [-0.42, 0.42]) {
      k.box(SEAT, sx, 0.72, 0.92, 0.5, 0.16, 0.48);
      k.box(SEAT, sx, 0.88, 0.66, 0.48, 0.62, 0.12);
      k.box(SEAL, sx, 1.5, 0.65, 0.24, 0.18, 0.1);
    }
  }
  k.box(TRIM, 0, LOW - 0.04, 0, 1.48, 0.1, VAN.L - 0.42);
}

function front(k: GeometryBuilder) {
  // Subtle H200 bonnet nose crease & black wiper cowl.
  k.box(SEAL, 0, SILL - 0.03, FRONT - 0.015, 1.52, 0.06, 0.04);
  // Bold trapezoidal facelift 2-bar chrome grille.
  k.box(SEAL, 0, 0.68, FRONT + 0.005, 1.04, 0.27, 0.05);
  k.box(CHROME, 0, 0.915, FRONT + 0.02, 1.08, 0.038, 0.04);
  k.box(CHROME, 0, 0.805, FRONT + 0.02, 0.96, 0.034, 0.04);
  k.box(CHROME, 0, 0.7, FRONT + 0.018, 0.88, 0.026, 0.035);
  // Stepped front bumper with wide air dam and foglamp recesses.
  k.box(WHITE, 0, 0.34, FRONT + 0.015, 1.66, 0.32, 0.07);
  k.box(BUMPER, 0, 0.38, FRONT + 0.03, 0.96, 0.18, 0.055);
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 0.68, 0.74, FRONT - 0.01, 0.34, 0.2, 0.06);
    k.box(HEAD, s * 0.64, 0.76, FRONT + 0.01, 0.22, 0.15, 0.04);
    k.box(AMBER, s * 0.79, 0.76, FRONT + 0.006, 0.07, 0.15, 0.04);
    k.box(BUMPER, s * 0.68, 0.4, FRONT + 0.03, 0.2, 0.11, 0.04);
    // Wipers resting along windscreen cowl.
    beam(k, SEAL, [s * 0.32 - 0.2, 1.24, FRONT - 0.03], [s * 0.32 + 0.24, 1.28, FRONT - 0.07], 0.018);
  }
  k.box(PLATE_F, 0, 0.39, FRONT + 0.055, 0.52, 0.125, 0.02);
}

function rear(k: GeometryBuilder) {
  // Tailgate centre seam, chrome number-plate garnish & high-mount brake lamp.
  k.box(SEAL, 0, 0.38, -REAR - 0.008, 0.022, 1.5, 0.02);
  k.box(CHROME, 0, 0.89, -REAR - 0.012, 0.64, 0.045, 0.03);
  k.box(SEAL, 0, 0.78, -REAR - 0.006, 0.56, 0.14, 0.02);
  k.box(TAIL, 0, 1.93, -REAR + 0.03, 0.36, 0.045, 0.035);
  k.box(BUMPER, 0, 0.3, -REAR - 0.012, 1.66, 0.14, 0.06);
  k.box(PLATE_R, 0, 0.44, -REAR - 0.016, 0.52, 0.13, 0.02);
  // Tall vertical pillar-mounted HiAce tail lamps.
  for (const s of [-1, 1]) {
    k.box(SEAL, s * 0.79, 0.66, -REAR + 0.005, 0.16, 0.68, 0.05);
    k.box(TAIL, s * 0.79, 0.98, -REAR - 0.006, 0.12, 0.32, 0.03);
    k.box(AMBER, s * 0.79, 0.83, -REAR - 0.006, 0.12, 0.12, 0.03);
    k.box(REVERSE, s * 0.79, 0.69, -REAR - 0.006, 0.12, 0.11, 0.03);
  }
}

function sides(k: GeometryBuilder) {
  for (const side of [-1, 1]) {
    const x = side * HALF_W;
    // Sloped flush black window pillars matching exact sill (±0.92) to header (±0.87) taper.
    for (const z of [0.22, -0.95]) {
      const a: V3 = [side * (HALF_W + 0.005), SILL, z - 0.042];
      const b: V3 = [side * (HALF_W + 0.005), SILL, z + 0.042];
      const c: V3 = [side * (HALF_W - 0.045), HEADER, z + 0.042];
      const d: V3 = [side * (HALF_W - 0.045), HEADER, z - 0.042];
      if (side > 0) k.quad(SEAL, b, a, d, c);
      else k.quad(SEAL, a, b, c, d);
    }
    k.box(SEAL, x + side * 0.006, 1.15, -0.1, 0.02, 0.045, 4.18);
    // Boxy HiAce wing mirrors on cab door brackets.
    k.box(SEAL, x + side * 0.06, 1.32, 1.9, 0.14, 0.04, 0.045);
    k.box(SEAL, x + side * 0.15, 1.26, 1.9, 0.11, 0.28, 0.14);
    k.box(CHROME, x + side * 0.19, 1.28, 1.835, 0.014, 0.24, 0.08);
    // Front door vertical seam (stopping cleanly at SILL) & handle.
    k.box(SEAL, x + side * 0.004, 0.36, 0.82, 0.012, 0.8, 0.014);
    k.box(SEAL, x + side * 0.016, 0.94, 0.98, 0.026, 0.042, 0.17);
    if (side > 0) {
      // Nearside sliding cargo door seam (stopping cleanly at SILL) & horizontal runner groove.
      k.box(SEAL, x + 0.004, 0.36, -0.96, 0.012, 0.8, 0.014);
      k.box(SEAL, x + 0.008, 1.1, -1.62, 0.022, 0.036, 1.32);
      k.box(SEAL, x + 0.016, 0.96, -0.02, 0.028, 0.042, 0.18);
    }
    for (const z of VAN.axle) k.box(TRIM, side * 0.78, 0.19, z - 0.41, 0.2, 0.22, 0.016);
  }
}

/** Builds the white Toyota HiAce H200 commercial van. */
export function van(k: GeometryBuilder, glass: GeometryBuilder | null) {
  shell(k, glass);
  front(k);
  rear(k);
  sides(k);
}
