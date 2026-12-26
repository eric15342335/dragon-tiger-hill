/** The Westwood entrance faces Belcher's Street. The six towers share a
 * stepped car park and garden deck. Heights and tower centres from LandsD.
 */
import { CircleGeometry, Matrix4, Vector3 } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { solid } from '../colliders';
import type { Footprint } from './city';
import { fac, metal } from './facade';
import { HORIZONTAL, signUV } from './signs';

const cream: Style = { mat: 'concrete', c: hex('#e0cdb8') };
const shell: Style = { mat: 'concrete', c: hex('#c99881') };
const glass: Style = { mat: 'glass', c: hex('#77abb0'), a: [0.45, 0, 0.25, 0] };
const white = metal('#f5f4ed', 0.78, 0.12);
const steel = metal('#687778'),
  jade = metal('#41848c', 0.3),
  shadow = metal('#332720', 1, 0);
const deck = 69.9;
const towers = [
  ['3171316207T20050430', -310.7, -78.29, 214.7, 47, 22],
  ['3175616195T20050430', -286.2, -72.35, 217.9, 48, 20],
  ['3184216204T20050430', -236.05, -77.78, 208.6, 45, 20],
  ['3181016232T20050430', -248.58, -100.18, 221, 49, 22],
  ['3178916280T20050430', -264.52, -127.26, 220.8, 49, 21],
  ['3176716317T20050430', -277.52, -150.34, 208.5, 45, 21],
] as const;

function entrance(k: GeometryBuilder) {
  const mat = metal('#f4c47d', 0.6, 0);
  k.box(cream, 0, -0.46, 1.06, 24, 0.59, 2.12, 'b');
  solid(k, 0, -0.46, 1.06, 24, 0.59, 2.12);
  // Thin metal ribs across the double-height glazed lobby and the red shop to its left.
  k.box(glass, 0, -2, 0, 24, 11.7, 0.22);
  k.box(metal('#c52f29', 0.7, 0), -8, -2, 0.13, 7.4, 11.4, 0.18);
  for (let i = -6; i <= 6; i++) k.box(steel, i * 2, -2, 0.25, 0.055, 11.6, 0.11);
  for (const y of [3.6, 9.5]) k.box(steel, 0, y, 0.25, 24, 0.13, 0.12);
  k.box(metal('#262a28'), 3, -0.4, 0.3, 7.6, 3.7, 0.1);
  for (let x = 0; x < 7; x++) {
    k.box(glass, x, -0.2, 0.38, 0.96, 3.4, 0.08);
    k.box(steel, x - 0.5, -0.2, 0.44, 0.07, 3.4, 0.12);
  }
  for (const x of [0.46, 2.48, 4.48, 6.51]) k.box(white, x, 0.24, 0.51, 0.064, 2.85, 0.06);
  k.box(mat, 3, 3.35, 0.39, 8.1, 0.44, 0.1);
  const disc = new CircleGeometry(1, 24);
  const badge = (style: Style, x: number, y: number, z: number, w: number, h: number, angle = 0) =>
    k.add(
      style,
      disc,
      new Matrix4()
        .makeRotationZ(angle)
        .scale(new Vector3(w, h, 1))
        .setPosition(x, y, z),
    );
  badge(white, 3, 14.93, 0.65, 0.98, 0.98);
  for (const i of [-1, 0, 1]) badge(shadow, 3 + i * 0.39, 15.2 - Math.abs(i) * 0.48, 0.67, 0.13, 0.36, -i * 0.62);
  // Seasonal produce posters. No real brand or copied advertising artwork.
  for (const i of [-1, 0, 1]) {
    k.box(white, -8 + i * 2, 1.1, 0.32, 1.66, 2.19, 0.06);
    k.box(shell, -8 + i * 2, 1.34, 0.37, 1.55, 1.86, 0.04);
    badge(i === 0 ? jade : mat, -8 + i * 2, 2.3, 0.43, 0.65, 0.65);
    badge(white, -7.81 + i * 2, 2.81, 0.45, 0.22, 0.11, 0.4);
  }
  for (const x of [-1.6, 7.6]) {
    k.box(white, x, -1.2, 0.78, 0.92, 5.7, 1.6);
    solid(k, x, -1.2, 0.78, 0.92, 5.7, 1.6);
  }
  k.box(white, 3, 4.5, 0.78, 10.12, 0.84, 1.6);
  solid(k, 3, 4.5, 0.78, 10.12, 0.84, 1.6);
  k.box({ mat: 'neon', c: hex('#ffe6b4'), a: [0, 0, 1.5, 0] }, 3, 4.42, 1.12, 8.2, 0.08, 0.32);
  // Warm vertical timber above the portal. Use the common sign atlas for the lettering.
  k.box(shadow, 0, 9.7, 0.19, 24, 6.75, 0.55);
  solid(k, 0, -2, 0.12, 24, 18.45, 0.32);
  const timber = metal('#a56e4d', 0.87, 0);
  for (let i = 0; i < 120; i++) k.box(timber, -11.9 + i * 0.2, 9.7, 0.51, 0.136, 6.75, 0.16, 'n');
  const plate = HORIZONTAL.findIndex((s) => s.zh === '西寶城');
  k.quad(
    { mat: 'sign', a: [0, 0, 0.65, 0] },
    [-1, 10.18, 0.62],
    [7, 10.18, 0.62],
    [7, 13.56, 0.62],
    [-1, 13.56, 0.62],
    signUV('h', plate),
  );
  // The lift shaft comes down beside the entrance from the roof garden.
  k.box(shell, 13.5, -4, -1.1, 3, 58, 3);
  solid(k, 13.5, -4, -1.1, 3, 58, 3);
  k.box(glass, 13.5, -2, 0.46, 1.42, 55.9, 0.14);
  for (let j = 0; j < 17; j++) k.box(white, 13.5, j * 3.2, 0.57, 1.42, 0.06, 0.1);
}

export function westwood(k: GeometryBuilder, plots: Footprint[]) {
  // Split the sloping lot into connected terraces. Every face has the same
  // collider as its slab, including the side streets uphill of the entrance.
  function terrace(x: number, z: number, w: number, d: number, base: number, ry = 0) {
    k.at(x, 0, z, ry, () => {
      const height = deck - base;
      k.box(cream, 0, base, 0, w, height, d, 'b');
      solid(k, 0, base, 0, w, height, d);
      for (let y = 33.1; y < 61; y += 4.4) {
        k.box(fac(hex('#967f72'), 0.27, 0.4, 1, 2.8, 1.6, 2.65, 1.48), 0, y, 0, w + 0.12, 1.6, d + 0.12, 'tb');
        k.box(shell, 0, y - 0.3, 0, w + 0.32, 0.3, d + 0.32, 'b');
      }
      k.box(fac(hex('#c7af99'), 0.28, 0.15, 1, 1.2, 6, 0.84, 5.72), 0, 62, 0, w + 0.16, 6, d + 0.16, 'tb');
      k.box(cream, 0, 68.9, 0, w + 0.54, 1, d + 0.54, 'b');
      plots.push({ x, z, ry, w, d, h: height });
    });
  }
  terrace(-274, -78, 98, 36, 23);
  terrace(-269, -108, 69, 24, 20);
  terrace(-271, -131, 42, 22, 14);
  terrace(-278, -153, 29, 22, 10);
  const ry = -1.95;
  k.at(-307.25, 15, -147.65, ry, () => {
    const [x, , z] = k.world(0, 0, -15);
    // Body behind the recessed glazed facade.
    k.box(cream, 0, -6, -15.06, 24, 60.9, 30, 'b');
    solid(k, 0, -6, -15.06, 24, 60.9, 30);
    plots.push({ x, z, ry, w: 24, d: 30, h: 54.9, surveyId: '3173716341T20080229' });
    for (let y = 16.5; y < 54; y += 3.8) {
      k.box(glass, 0, y, 0, 24, 2.1, 0.19);
      k.box(cream, 0, y + 2.1, 0, 24, 0.35, 0.65);
    }
    entrance(k);
  });
  plots.push({ x: -271.82, z: -98.41, w: 102, d: 104, h: deck - 15, ry: 0, surveyId: '3177916240P20060312' });
  for (const [surveyId, x, z, roof, floors, w] of towers) {
    const height = roof - deck,
      h = height - 3.7;
    const angle = 0.42;
    k.at(x, deck, z, angle, () => {
      const bays = fac(hex('#d9b699'), floors / 51, 0.66, 0, 1.77, h / floors, 1.56, 1.86);
      for (const a of [0, Math.PI / 2]) {
        k.at(0, 0, 0, a, () => {
          k.box(bays, 0, 0, 0, w, h, 9.6, 'b');
          solid(k, 0, 0, 0, w, h, 9.6);
          for (const side of [-1, 1]) {
            k.box(jade, (side * w) / 2, 0, 0, 0.31, h, 1.44);
            for (const off of [-4.6, -0.88, 0.88, 4.6]) k.box(cream, (side * w) / 2, 0, off, 0.53, h, 0.36, 'b');
            for (const off of [-1, 1]) k.box(shell, side * (w / 2 - 1.8), 0, off * 4.8, 0.6, h, 0.7, 'b');
          }
        });
      }
      k.box(shell, 0, h, 0, 9.7, 3.7, 9.7);
      solid(k, 0, h, 0, 9.7, 3.7, 9.7);
      k.box(cream, 0, height - 0.6, 0, 10.5, 0.6, 10.5);
      solid(k, 0, height - 0.6, 0, 10.5, 0.6, 10.5);
    });
    plots.push({ x, z, w, d: w, h: height, ry: angle, surveyId });
  }
}
