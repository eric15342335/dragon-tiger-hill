/** Tai Sang Building, shop 1A. The paired rows of maimai DX cabinets face the centre aisle. */
import { BoxGeometry, CylinderGeometry, Matrix4, TorusGeometry } from 'three/webgpu';

import type { GeometryBuilder } from '../../core/geometry/geometry-builder';
import { solid } from '../colliders';
import { paint } from './arch';
import { metal } from './facade';

const DRUM = new CylinderGeometry(0.45, 0.45, 0.08, 24).rotateX(Math.PI / 2);
const SCREEN = new CylinderGeometry(0.34, 0.34, 0.02, 24).rotateX(Math.PI / 2);
const RING = new TorusGeometry(0.43, 0.022, 8, 24);
const JUDGE = new TorusGeometry(0.285, 0.009, 6, 24);
const BUTTON = new BoxGeometry(0.055, 0.145, 0.045);
const NOTE = new TorusGeometry(0.036, 0.011, 6, 12);

const place = new Matrix4();
const turn = new Matrix4();
const at = (x: number, y: number, z: number) => place.makeTranslation(x, y, z);

export function gameZone(k: GeometryBuilder, w: number) {
  const graphite = metal('#19202b'),
    steel = metal('#888b95'),
    pearl = paint('#eef3fa', 0.24, 0.08),
    screenBg = paint('#0e1f4a', 0.3, 0, 0.65),
    buttonWhite = paint('#f7fbff', 0.2, 0, 0.45),
    judgeLine = paint('#c8f4ff', 0.2, 0, 1.4),
    blue = paint('#51ceff', 0.3, 0, 2),
    pink = paint('#fd3878', 0.3, 0, 1.9),
    amber = paint('#ffc555', 0.34, 0, 1.8);
  const accents = [pink, blue, amber];
  const jackets = [pink, amber, blue];

  solid(k, 0, 0, -4.58, w - 0.6, 3.4, 0.24);
  k.box(graphite, 0, 0, -4.58, w - 0.6, 3.4, 0.24);
  k.box(graphite, 0, 3.13, -2.24, w - 0.58, 0.21, 4.61);
  for (const i of [-1, 0, 1]) k.box(blue, i * 1.62, 3.08, -2.25, 0.08, 0.055, 4.2);
  for (const side of [-1, 1]) {
    const x = (w / 2 - 0.51) * side;
    solid(k, x, -0.25, 0, 0.74, 3.52, 0.2);
    k.box(graphite, x, -0.25, 0, 0.74, 3.52, 0.2);
    for (let j = 0; j < 4; j++) k.box(j % 2 ? blue : pink, x - 0.2 * side, 0.05 + j * 0.77, 0.123, 0.081, 0.71, 0.074);
    for (let i = 0; i < 3; i++) k.at(side * 2.43, 0, -0.85 - i * 1.31, -side * 0.88, () => maimai(i));
    k.at(side * 0.69, 0, -3.87, 0, () => maimai(side < 0 ? 0 : 1));
  }
  // Overhead DX bridge joining the back twin pair.
  k.box(pearl, 0, 2.1, -3.83, 0.42, 0.14, 0.46);
  for (let j = 0; j < 3; j++) k.box(accents[j], (j - 1) * 0.13, 2.12, -3.58, 0.12, 0.1, 0.03);

  function maimai(i: number) {
    const trim = accents[i];
    solid(k, 0, -0.26, 0, 1.04, 2.32, 0.77);
    // Base plinth and glossy white body.
    k.box(graphite, 0, -0.26, 0, 0.98, 0.38, 0.76);
    k.box(pearl, 0, 0.12, 0, 0.98, 1.54, 0.76);
    // Side LED strips (cyan left, pink right).
    k.box(blue, -0.495, 0.12, 0.35, 0.025, 1.54, 0.04);
    k.box(pink, 0.495, 0.12, 0.35, 0.025, 1.54, 0.04);
    // Lower front console: headphone/speaker bar, coin slot, and Aime reader.
    k.box(pearl, 0, 0.56, 0.41, 0.94, 0.14, 0.06);
    k.box(graphite, -0.27, 0.59, 0.444, 0.18, 0.08, 0.012);
    k.box(steel, 0, 0.585, 0.444, 0.12, 0.09, 0.012);
    k.box(blue, 0.27, 0.59, 0.444, 0.16, 0.08, 0.012);
    k.box(graphite, 0, 0.18, 0.385, 0.58, 0.3, 0.012);
    // Circular "washing machine" touchscreen, LED ring, judgment circle, and 8 perimeter buttons.
    const cy = 1.19;
    k.add(pearl, DRUM, at(0, cy, 0.4));
    k.add(trim, RING, at(0, cy, 0.445));
    k.add(screenBg, SCREEN, at(0, cy, 0.438));
    k.add(judgeLine, JUDGE, at(0, cy, 0.452));
    for (let b = 0; b < 8; b++) {
      const a = ((b + 0.5) * Math.PI) / 4;
      k.add(
        buttonWhite,
        BUTTON,
        place.makeTranslation(Math.cos(a) * 0.385, cy + Math.sin(a) * 0.385, 0.455).multiply(turn.makeRotationZ(a)),
      );
    }
    for (let n = 0; n < 4; n++) {
      const a = n * 1.57 + i * 0.65 + 0.35;
      const r = 0.11 + ((n + i) % 3) * 0.06;
      k.add(accents[(n + i) % 3], NOTE, at(Math.cos(a) * r, cy + Math.sin(a) * r, 0.456));
    }
    // Upper DX sub-monitor with song jacket and score bars.
    k.box(pearl, 0, 1.66, -0.04, 0.92, 0.44, 0.64);
    k.box(graphite, 0, 1.71, 0.285, 0.78, 0.34, 0.016);
    k.box(screenBg, 0, 1.73, 0.3, 0.72, 0.3, 0.012);
    k.box(jackets[i], -0.21, 1.77, 0.312, 0.2, 0.2, 0.01);
    k.box(blue, 0.14, 1.9, 0.312, 0.36, 0.055, 0.01);
    k.box(amber, 0.14, 1.8, 0.312, 0.36, 0.055, 0.01);
    // Top DX crown and glowing marquee bar.
    k.box(pearl, 0, 2.1, 0.04, 0.96, 0.14, 0.48);
    k.box(trim, 0, 2.12, 0.29, 0.86, 0.1, 0.03);
  }
}
