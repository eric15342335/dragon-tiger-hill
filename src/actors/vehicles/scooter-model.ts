/**
 * Hong Kong delivery scooter based on the SYM Jet 14 125 flat-floorboard urban scooter.
 * Features a smooth multi-station lofted V-nose front fairing, smoked mini-windscreen, dual angled
 * LED headlamps, flat ribbed floorboard, upswept rear side panels, chrome telescopic forks, curved
 * Lathe mudguard, exhaust with silver heat shield, CVT cover and insulated rear delivery box.
 */
import { CylinderGeometry, LatheGeometry, Matrix4, SphereGeometry, Vector2 } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { beam, body, CHROME, HEAD, TAIL, TRIM } from './coachwork';
import { along, curve, loftSkin, type Skin } from './loft';

const TEAL = body('#1c8b6f', 0.26, 0.12);
const DARK_PLASTIC = body('#202427', 0.68, 0.08);
const SADDLE = body('#1b1d20', 0.82, 0.02);
const BOX_YELLOW = body('#e0a326', 0.45, 0.04);
const BOX_CREAM = body('#f4ecd9', 0.45, 0.04);
const AMBER = body('#e6921c', 0.3, 0, 0.5, 4);
const SCREEN = body('#1a2328', 0.12, 0.25);

const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

/** Smooth lofted curved front leg-shield fairing (SYM Jet 14 angular V-nose). */
const FRONT_FAIRING: Skin = {
  stations: along(0.84, 0.38, 10),
  bottom: curve([
    [0.84, 0.56],
    [0.72, 0.42],
    [0.54, 0.32],
    [0.38, 0.3],
  ]),
  top: curve([
    [0.84, 0.78],
    [0.72, 0.96],
    [0.56, 1.06],
    [0.38, 0.98],
  ]),
  side: (_y, z) => {
    const t = (z - 0.38) / (0.84 - 0.38);
    return 0.26 - 0.12 * t * t;
  },
  round: 0.06,
  crown: 0.025,
  cornerSteps: 5,
  crease: 0.9,
};

/** Smooth sculpted upswept rear side fairing enclosing under-seat storage & fuel tank. */
const REAR_FAIRING: Skin = {
  stations: along(-0.18, -0.82, 12),
  bottom: curve([
    [-0.18, 0.3],
    [-0.36, 0.34],
    [-0.6, 0.48],
    [-0.82, 0.62],
  ]),
  top: curve([
    [-0.18, 0.72],
    [-0.4, 0.76],
    [-0.65, 0.8],
    [-0.82, 0.82],
  ]),
  side: (_y, z) => {
    const t = (-z - 0.18) / (0.82 - 0.18);
    return 0.23 - 0.075 * t * t;
  },
  round: 0.065,
  crown: 0.02,
  cornerSteps: 5,
  crease: 0.9,
};

/** Curved front mudguard swept over the front tyre. */
function guard(k: GeometryBuilder, s: Style, ...outline: [number, number][]) {
  const g = new LatheGeometry(
    outline.map(([r, x]) => new Vector2(r, x)),
    24,
    -2.65,
    2.3,
  );
  k.add(s, g.rotateZ(-Math.PI / 2), at(0, 0.28, 0.74));
}

/** Builds the SYM Jet 14 125 HK food delivery scooter. */
export function scooter(k: GeometryBuilder) {
  loftSkin(k, TEAL, FRONT_FAIRING);
  loftSkin(k, TEAL, REAR_FAIRING);

  // Dark inner apron & flat cargo floorboard with anti-slip grip ribs.
  k.box(DARK_PLASTIC, 0, 0.3, 0.12, 0.38, 0.08, 0.62);
  for (let i = -2; i <= 2; i++) k.box(TRIM, i * 0.07, 0.38, 0.1, 0.025, 0.015, 0.5);
  k.box(DARK_PLASTIC, 0, 0.34, 0.4, 0.36, 0.58, 0.06);

  // Stepped contoured dual saddle.
  k.box(SADDLE, 0, 0.72, -0.34, 0.32, 0.095, 0.44);
  k.box(SADDLE, 0, 0.775, -0.62, 0.3, 0.085, 0.34);

  // Smoked sporty mini-windscreen above front cowl.
  k.quad(SCREEN, [-0.14, 1.02, 0.62], [0.14, 1.02, 0.62], [0.11, 1.24, 0.48], [-0.11, 1.24, 0.48]);
  k.quad(SCREEN, [0.14, 1.02, 0.62], [-0.14, 1.02, 0.62], [-0.11, 1.24, 0.48], [0.11, 1.24, 0.48]);

  // Dual angled LED headlamps & front amber turn indicators seated cleanly proud of the V-nose fairing.
  for (const s of [-1, 1]) {
    k.box(DARK_PLASTIC, s * 0.09, 0.725, 0.805, 0.115, 0.088, 0.065);
    k.box(HEAD, s * 0.09, 0.735, 0.835, 0.092, 0.064, 0.042);
    k.box(AMBER, s * 0.18, 0.815, 0.75, 0.055, 0.05, 0.065);
  }

  // Handlebar cowl, grips, levers & oval chrome mirrors.
  beam(k, DARK_PLASTIC, [0, 0.6, 0.63], [0, 1.08, 0.5], 0.072);
  beam(k, DARK_PLASTIC, [-0.34, 1.08, 0.44], [0.34, 1.08, 0.44], 0.052);
  k.box(TEAL, 0, 1.04, 0.46, 0.28, 0.09, 0.14);
  for (const s of [-1, 1]) {
    beam(k, TRIM, [s * 0.24, 1.08, 0.44], [s * 0.36, 1.08, 0.44], 0.04);
    beam(k, CHROME, [s * 0.26, 1.08, 0.49], [s * 0.35, 1.08, 0.5], 0.015);
    beam(k, TRIM, [s * 0.26, 1.08, 0.44], [s * 0.37, 1.26, 0.46], 0.02);
    k.add(
      CHROME,
      new SphereGeometry(0.068, 10, 8),
      new Matrix4().makeScale(1.15, 0.82, 0.28).setPosition(s * 0.37, 1.26, 0.46),
    );
  }

  // Chrome telescopic front forks, rear swingarm, twin coil shocks, CVT cover & upswept exhaust muffler.
  for (const s of [-1, 1]) {
    beam(k, CHROME, [s * 0.095, 0.27, 0.74], [s * 0.095, 0.64, 0.62], 0.036);
    beam(k, TRIM, [s * 0.095, 0.27, -0.62], [s * 0.095, 0.38, -0.24], 0.042);
    beam(k, CHROME, [s * 0.11, 0.32, -0.58], [s * 0.11, 0.58, -0.44], 0.028);
  }
  k.box(TRIM, 0, 0.61, 0.62, 0.24, 0.05, 0.08);
  guard(k, TEAL, [0.29, -0.085], [0.315, -0.075], [0.328, -0.04], [0.328, 0.04], [0.315, 0.075], [0.29, 0.085]);
  guard(k, DARK_PLASTIC, [0.286, 0.08], [0.32, 0.04], [0.32, -0.04], [0.286, -0.08]);

  // Upswept exhaust pipe & chrome heat shield on the right (-X).
  k.add(DARK_PLASTIC, new CylinderGeometry(0.048, 0.042, 0.5, 12).rotateX(Math.PI / 2 - 0.16), at(-0.175, 0.35, -0.64));
  k.add(CHROME, new CylinderGeometry(0.054, 0.05, 0.32, 12).rotateX(Math.PI / 2 - 0.16), at(-0.18, 0.365, -0.6));
  // CVT transmission housing on the left (+X).
  k.box(DARK_PLASTIC, 0.135, 0.25, -0.48, 0.07, 0.16, 0.44);

  // Rear tail light, rear fender & licence plate bracket (plate mounts at z = -0.952).
  k.box(TAIL, 0, 0.72, -0.825, 0.19, 0.075, 0.045);
  for (const s of [-1, 1]) k.box(AMBER, s * 0.12, 0.72, -0.82, 0.045, 0.05, 0.045);
  k.box(TRIM, 0, 0.49, -0.928, 0.24, 0.21, 0.035);
  beam(k, TRIM, [0, 0.7, -0.79], [0, 0.66, -0.926], 0.045);

  // Tubular rear rack & insulated yellow/cream delivery thermal box with lid seam.
  k.box(TRIM, 0, 0.852, -0.85, 0.46, 0.056, 0.46);
  for (const x of [-0.115, 0.115]) beam(k, TRIM, [x, 0.64, -0.69], [x, 0.865, -1.02], 0.04);
  k.box(BOX_YELLOW, 0, 0.9, -0.86, 0.5, 0.46, 0.48);
  k.box(BOX_CREAM, 0, 1.04, -0.86, 0.515, 0.16, 0.495);
  k.box(TRIM, 0, 1.24, -0.86, 0.51, 0.025, 0.49);
}
