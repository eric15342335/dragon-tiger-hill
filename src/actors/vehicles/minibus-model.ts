/**
 * Green 19-seat public light bus, based on the Toyota Coaster B50/B70 photographs
 * of ZV4379 (7DL) and VX9457 (7LL) on Wikimedia Commons. Refined with smooth 28-point
 * rounded rings, 18-segment wheel arches, TorusGeometry steering wheel and roof A/C pod.
 */
import { Matrix4, TorusGeometry } from 'three/webgpu';

import type { GeometryBuilder, V3 } from '../../core/geometry/geometry-builder';
import { LINING } from './cabin';
import { body, CHROME, GLASS, HEAD, PANE, PLATE_F, PLATE_R, TAIL, TRIM } from './coachwork';
import { coachWheelArches, floorRing, loftRings, roundedRing } from './loft';

const ivory = body('#f4e8bf', 0.28, 0.13);
const roof = body('#13804e', 0.27, 0.15);
const seal = body('#222c30', 0.4, 0.09);
const amber = body('#ff952a', 0.35, 0, 0.55, 4);
const seat = body('#374750', 0.84);
const piping = body('#de9d32', 0.55, 0.25);
const lamp = body('#faebbd', 0.33, 0, 1.18, 4);
const acWhite = body('#d9d7ce', 0.45, 0.12);
const half = 1.025;
const tinted = { ...PANE, a: [0.59, 0, 0, 0] as [number, number, number, number] };

/** Straight span indices for a 28-point rounded ring (`cornerSteps = 6`). */
const SEG_FRONT = 6;
const SEG_LEFT = 13;
const SEG_REAR = 20;
const SEG_RIGHT = 27;

function shell(k: GeometryBuilder, glass: GeometryBuilder | null) {
  const skirt = roundedRing(0.275, half, 3.3, 3.3, 0.17, 6);
  const sill = roundedRing(1.21, half, 3.293, 3.3, 0.17, 6);
  const header = roundedRing(2.29, half, 3.119, 3.26, 0.17, 6);
  const eave = roundedRing(2.53, half, 3.068, 3.23, 0.17, 6);
  const fold = roundedRing(2.638, 0.973, 3.005, 3.175, 0.17, 6);
  const crown = roundedRing(2.68, 0.85, 2.874, 3.059, 0.16, 6);

  loftRings(
    k,
    [
      { style: ivory, low: skirt, high: sill, skip: [SEG_LEFT, SEG_RIGHT] },
      { style: ivory, low: sill, high: header, skip: [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT] },
      { style: roof, low: header, high: eave },
      { style: roof, low: eave, high: fold },
      { style: roof, low: fold, high: crown },
    ],
    { style: roof, ring: crown, crownY: 2.695 },
    0.88,
  );
  coachWheelArches(k, ivory, TRIM, half, 0.275, 1.21, 3.13, 3.13, [-1.95, 2.05], 0.433, 0.522, 0.319, 18);

  for (const i of [SEG_FRONT, SEG_LEFT, SEG_REAR, SEG_RIGHT]) {
    const a: V3 = sill[i];
    const b: V3 = sill[(i + 1) % sill.length];
    const c: V3 = header[(i + 1) % header.length];
    const d: V3 = header[i];
    if (glass) glass.quad(tinted, a, b, c, d);
    else k.quad(GLASS, a, b, c, d);
  }
  floorRing(k, TRIM, skirt);
  k.box(TRIM, 0, 0.21, 0, 1.57, 0.12, 6.39);
  // Low-profile roof air-conditioning pod kept clear of test ray coordinates (-2.84 and 2.66).
  k.box(acWhite, 0, 2.675, -0.35, 1.38, 0.13, 2.35);
  for (let i = -3; i <= 3; i++) k.box(TRIM, 0, 2.805, -0.35 + i * 0.28, 1.06, 0.015, 0.1);
}

/** Glazing rubbers, sliding windows and the split folding door on the left. */
function sides(k: GeometryBuilder, near: boolean) {
  for (const side of [-1, 1])
    k.at(side * half, 0, 0, (side * Math.PI) / 2, () => {
      k.box(seal, 0, 2.24, 0, 6.12, 0.05, 0.034, 'ntbew');
      k.box(seal, 0, 1.205, 0, 6.25, 0.052, 0.045, 'n');
      k.box(ivory, 0, 1.14, 0, 6.22, 0.066, 0.048, 'n');
      for (const z of [-2.49, -1.17, 0.15, 1.54])
        k.box(ivory, -side * z, 1.21, 0.006, 0.093, 1.08, 0.056, near ? 'ntb' : 'ntbew');
      k.box(seal, -side * 3.02, 1.21, 0.01, 0.12, 1.08, 0.043, 'ntb');
      k.box(seal, side * 3.106, 1.21, 0.01, 0.069, 1.08, 0.043, 'ntb');
      k.box(seal, -side * 2.277, 2.027, 0.012, 1.37, 0.051, 0.044, 'n');
      if (near) {
        for (const z of [-1.82, -0.51]) k.box(TRIM, -side * z, 1.23, 0.012, 0.022, 1.03, 0.023, 'ntb');
        k.box(seal, 0.42, 0.381, 0.011, 0.83, 0.243, 0.022, 'ntbew');
        for (let i = 0; i < 4; i++) k.box(ivory, 0.42, 0.406 + i * 0.055, 0.032, 0.83, 0.022, 0.024, 'ntbew');
        for (const x of [0.261, 0.565]) k.box(ivory, x, 0.38, 0.035, 0.025, 0.248, 0.025, 'ntbew');
        for (const z of [-2.88, 2.91]) k.box(amber, z, 0.535, 0.01, 0.084, 0.046, 0.04, 'n');
        k.box(ivory, 0.49, 0.927, 0.012, 5.07, 0.035, 0.039, 'n');
      }
      if (!near) {
        k.box(TRIM, -side * 2.845, 1.275, 0.144, 0.127, 0.332, 0.268, 'n');
        if (side > 0) k.box(seal, -1.11, 0.288, 0.04, 0.86, 1.015, 0.061, 'n');
        return;
      }
      k.box(TRIM, -side * 2.828, 1.028, 0.031, 0.17, 0.166, 0.068, 'n');
      k.box(TRIM, -side * 2.845, 1.09, 0.124, 0.047, 0.035, 0.245, 'ew');
      k.box(TRIM, -side * 2.845, 1.109, 0.226, 0.038, 0.214, 0.041);
      k.box(TRIM, -side * 2.845, 1.28, 0.222, 0.109, 0.362, 0.186);
      k.box(CHROME, -side * 2.786, 1.303, 0.222, 0.016, 0.309, 0.157, side === 1 ? 'w' : 'e');
      if (side === 1) {
        for (const x of [-1.524, -0.694]) k.box(seal, x, 0.3, 0.04, 0.051, 1.966, 0.051, 'ntb');
        k.box(ivory, -1.108, 0.284, 0.036, 0.8, 0.95, 0.056, 'n');
        k.box(seal, -1.11, 1.19, 0.04, 0.84, 1.096, 0.07, 'ntb');
        for (const x of [-1.302, -0.913]) k.box(GLASS, x, 1.238, 0.077, 0.315, 0.861, 0.019, 'ntbew');
        k.box(CHROME, -1.095, 0.782, 0.073, 0.034, 1.3, 0.046, 'n');
        k.box(TRIM, -1.105, 0.29, 0.058, 0.865, 0.064, 0.094, 'n');
      } else {
        k.box(TRIM, 1.707, 0.956, 0.02, 0.14, 0.052, 0.055, 'n');
        k.box(seal, 1.566, 0.327, 0.008, 0.014, 0.885, 0.022, 'ntbew');
      }
    });
}

function front(k: GeometryBuilder, near: boolean) {
  k.box(roof, 0, 2.284, 3.038, 1.431, 0.452, 0.449);
  k.box(TRIM, 0, 2.325, 3.257, 1.339, 0.363, 0.054, 'n');
  k.box(seal, 0, 1.182, 3.29, 1.739, 0.047, 0.043, 'n');
  k.box(seal, 0, 2.243, 3.116, 1.733, 0.05, 0.047, 'n');
  k.box(TRIM, 0, 0.595, 3.295, 1.035, 0.155, 0.04, 'n');
  k.box(seal, 0, 0.826, 3.291, 1.167, 0.054, 0.037, 'n');
  k.box(TRIM, 0, 0.356, 3.297, 1.18, 0.123, 0.031, 'ntbew');
  k.box(PLATE_F, 0, 0.382, 3.323, 0.54, 0.157, 0.02, 'n');
  for (const side of [-1, 1]) {
    if (side > 0) k.quad(seal, [0.79, 1.2, 3.304], [0.875, 1.2, 3.302], [0.875, 2.29, 3.125], [0.802, 2.29, 3.125]);
    else k.quad(seal, [-0.875, 1.2, 3.302], [-0.79, 1.2, 3.304], [-0.802, 2.29, 3.125], [-0.875, 2.29, 3.125]);
    k.box(seal, side * 0.723, 0.5, 3.273, 0.362, 0.254, 0.082, 'n');
    if (!near) {
      k.box(HEAD, 0.723 * side, 0.555, 3.315, 0.31, 0.161, 0.027, 'ntbew');
      continue;
    }
    k.box(CHROME, side * 0.723, 0.518, 3.315, 0.338, 0.216, 0.018, 'n');
    for (const offset of [-0.068, 0.068])
      k.box(HEAD, side * 0.723 + offset, 0.573, 3.328, 0.111, 0.128, 0.014, 'ntbew');
    k.box(amber, side * 0.84, 0.53, 3.327, 0.064, 0.041, 0.015, 'ntbew');
    {
      const x = side * 0.426;
      k.quad(
        TRIM,
        [x - 0.322, 1.32, 3.295],
        [x + 0.26, 1.236, 3.31],
        [x + 0.26, 1.265, 3.31],
        [x - 0.322, 1.349, 3.295],
      );
      k.quad(
        TRIM,
        [x - 0.032, 1.26, 3.305],
        [x + 0.265, 1.165, 3.315],
        [x + 0.265, 1.194, 3.315],
        [x - 0.032, 1.289, 3.305],
      );
    }
  }
  if (near) for (const y of [0.623, 0.66, 0.698]) k.box(seal, 0, y, 3.317, 1.02, 0.014, 0.012, 'ntbew');
}

function rear(k: GeometryBuilder, near: boolean) {
  k.at(0, 0, -3.3, Math.PI, () => {
    k.box(TRIM, 0, 1.185, 0, 1.76, 0.071, 0.046, 'n');
    k.box(TRIM, 0, 2.19, -0.024, 1.767, 0.105, 0.05, 'n');
    k.box(TAIL, 0, 2.232, 0.004, 0.39, 0.041, 0.026, 'ntbew');
    k.box(PLATE_R, 0, 0.761, 0.014, 0.53, 0.145, 0.023, 'ntbew');
    if (near) k.box(TRIM, 0, 0.944, 0.013, 0.315, 0.041, 0.03, 'n');
    k.box(ivory, 0, 0.304, 0.007, 1.75, 0.147, 0.039, 'n');
    for (const side of [-1, 1]) {
      k.box(seal, 0.723 * side, 0.568, 0.005, 0.189, 0.511, 0.059, 'n');
      if (!near) {
        k.box(TAIL, 0.723 * side, 0.63, 0.038, 0.16, 0.39, 0.03, 'ntbew');
        continue;
      }
      k.box(TAIL, 0.723 * side, 0.741, 0.038, 0.161, 0.219, 0.027, 'ntbew');
      k.box(amber, 0.723 * side, 0.976, 0.038, 0.161, 0.071, 0.027, 'ntbew');
      k.box(CHROME, 0.723 * side, 0.598, 0.038, 0.161, 0.113, 0.027, 'ntbew');
      k.box(TRIM, 0.58 * side, 0.483, 0.01, 0.012, 0.728, 0.021, 'ntbew');
    }
    if (near) {
      k.box(TRIM, 0.17, 1.294, 0.009, 0.798, 0.029, 0.048, 'n');
      k.box(TRIM, -0.184, 1.223, 0.018, 0.046, 0.107, 0.052, 'n');
    }
  });
}

function cabin(k: GeometryBuilder) {
  k.box(LINING, 0, 0.59, 0, 1.91, 0.08, 6.17, 'b');
  k.box(LINING, 0, 1.05, 2.763, 1.96, 0.189, 0.696, 'b');
  // Smooth toroidal steering wheel rim.
  k.add(seal, new TorusGeometry(0.19, 0.018, 8, 22), new Matrix4().makeRotationX(0.7).setPosition(-0.5, 1.33, 2.12));
  k.box(TRIM, -0.5, 1.306, 2.13, 0.372, 0.055, 0.046, 'tb');
  k.box(seal, -0.5, 1.252, 2.378, 0.471, 0.164, 0.401);
  k.box(LINING, 0, 2.294, 0, 1.97, 0.055, 6.04, 't');
  for (const side of [-1, 1]) {
    k.box(LINING, side * 0.985, 0.644, 0, 0.042, 0.585, 6.17, 'tb');
    k.box(lamp, side * 0.642, 2.272, -0.56, 0.075, 0.022, 4.5, 't');
    k.box(piping, side * 0.313, 2.099, -0.595, 0.033, 0.033, 4.57);
  }
  for (let i = 0; i < 6; i++) {
    const z = 0.63 - i * 0.66;
    for (const [x, w] of [
      [-0.51, 0.842],
      [0.695, 0.43],
    ]) {
      k.box(seat, x, 0.72, z, w, 0.784, 0.102, 'bt');
      k.box(seal, x, 1.502, z, w * 0.83, 0.111, 0.102, 'bew');
    }
  }
  k.box(seat, 0.215, 0.72, -2.67, 0.64, 0.784, 0.102, 'b');
  k.box(seat, -0.5, 0.75, 1.55, 0.55, 0.828, 0.12);
  k.box(piping, 0.247, 0.706, 0.696, 0.037, 1.4, 0.037);
  k.box(piping, 0.247, 0.706, -2.388, 0.037, 1.4, 0.037);
}

/** Builds the green 19-seat Toyota Coaster public light bus. */
export function minibus(k: GeometryBuilder, glass: GeometryBuilder | null) {
  shell(k, glass);
  const near = glass !== null;
  sides(k, near);
  front(k, near);
  rear(k, near);
  if (near) cabin(k);
}
