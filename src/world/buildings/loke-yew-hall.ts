/** Loke Yew Hall. From the 1/F landing the parquet runs south towards the dais.
 * Keep the hall clear, as in the HKU CAES photograph before the loose chairs are set out. */
import { CylinderGeometry } from 'three/webgpu';

import type { GeometryBuilder } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { solid } from '../colliders';
import { BRICK, move, paint, PLASTER } from './arch';
import { signUV } from './signs';

const oak = paint('#794222', 0.42);
const walnut = paint('#472313', 0.48);
const brass = paint('#e3b665', 0.32, 0.7);
const white = paint('#fff3db', 0.69, 0, 0.045);
const light = paint('#ffe4b5', 0.5, 0, 1.5);

/** A pair of dark timber doors standing open against their jambs. */
function entrance(k: GeometryBuilder, depth: number) {
  for (const s of [-1, 1]) {
    k.box(oak, s * 1.72, 0, -0.14, 0.36, 3.98, 0.86);
    k.box(walnut, s * 1.44, 0, -0.7, 0.14, 3.25, 1.54);
    solid(k, s * 1.44, 0, -0.7, 0.14, 3.25, 1.54);
    for (const z of [-0.34, -1.08]) for (const h of [0.33, 1.7]) k.box(oak, s * 1.36, h, z, 0.04, 1.12, 0.55);
    k.box(brass, s * 1.31, 1.12, -1.34, 0.1, 0.35, 0.06);
    k.box(white, s * 2.12, 0, -0.17, 0.34, 4.46, 0.68);
    // it ends just inside the brickwork, or the two would flicker through each other
    k.box(white, s * 4.49, 0, -0.2, 4.98, depth, 0.5);
    solid(k, s * 4.25, 0, -0.2, 5.5, depth, 0.5);
    // Inside face of the north wall. Continue the woodwork round the door.
    k.box(oak, s * 4.12, 0, -0.48, 5, 2.68, 0.12);
    k.box(walnut, s * 4.12, 2.65, -0.56, 5, 0.16, 0.34);
    for (const x of [2.2, 3.5, 4.8, 6.1]) k.box(walnut, s * x, 0.16, -0.59, 0.11, 2.48, 0.08);
    k.box(white, s * 4.2, 2.8, -0.54, 0.5, 8.5, 0.46);
    k.box(white, s * 4.2, 7.83, -0.64, 0.82, 0.32, 0.74);
    k.box(oak, s * 4.15, 0, 0.11, 1.7, 2.35, 0.2);
    k.box(paint('#24403b'), s * 4.15, 0.3, 0.22, 1.48, 1.93, 0.05);
  }
  for (const h of [8.13, 11.29]) k.box(white, 0, h, -0.53, 13, 0.36, 0.62);
  k.box(oak, 0, 4.1, -0.57, 4.1, 0.19, 0.65);
  k.box(white, 0, 3.25, -0.2, 4, depth - 3.25, 0.5);
  solid(k, 0, 3.25, -0.2, 4, depth - 3.25, 0.5);
  k.box(oak, 0, 3.24, -0.16, 3.7, 0.95, 0.95);
  k.box(walnut, 0, 3.37, 0.33, 2.96, 0.68, 0.08);
  k.box(walnut, 0, 4.15, -0.12, 4.14, 0.14, 1.06);
  k.quad(
    { mat: 'sign', a: [0, 0, 0.6, 0] },
    [-1.23, 3.42, 0.39],
    [1.23, 3.42, 0.39],
    [1.23, 4, 0.39],
    [-1.23, 4, 0.39],
    signUV('p', 2),
  );
}

/** Timber wainscot, white pilasters, high shutters and a continuous cornice above. */
function wall(k: GeometryBuilder, length: number, height: number, dir: number) {
  // The fourth bay is the side entrance from the cross-gallery.
  for (const [a, b] of [
    [0, 11.9],
    [15.7, length],
  ]) {
    const w = b - a;
    const x = (dir * (a + b)) / 2;
    k.box(BRICK, x, 0, -0.25, w, height, 0.5);
    solid(k, x, 0, -0.25, w, height, 0.5);
    k.box(oak, x, 0, 0.04, w, 2.68, 0.09);
    k.box(walnut, x, 2.65, 0.13, w, 0.16, 0.32);
    k.box(PLASTER, x, 2.79, 0.03, w, height - 2.79, 0.08);
    const count = Math.ceil(w / 1.5);
    for (let i = 0; i < count; i++) k.box(walnut, dir * (a + ((i + 0.5) * w) / count), 0.17, 0.1, 0.1, 2.48, 0.06);
  }
  k.box(BRICK, dir * 13.8, 3.35, -0.25, 3.8, height - 3.35, 0.5);
  solid(k, dir * 13.8, 3.35, -0.25, 3.8, height - 3.35, 0.5);
  k.box(walnut, dir * 13.8, 3.26, -0.23, 4.35, 0.34, 0.88);
  for (const x of [11.96, 15.64]) k.box(oak, dir * x, 0, -0.23, 0.24, 3.26, 0.85);
  k.box(white, (dir * length) / 2, 8.13, 0.12, length, 0.3, 0.48);
  k.box(white, (dir * length) / 2, 11.29, 0.26, length, 0.44, 0.62);
  for (let i = 0; i < 10; i++) {
    const x = (dir * length * (i + 0.5)) / 10;
    if (i !== 3) {
      k.box(oak, x, 3.28, 0.13, 2.24, 4.19, 0.16);
      k.box(walnut, x, 3.43, 0.24, 1.94, 3.85, 0.12);
      for (let j = 0; j < 10; j++) k.box(oak, x, 3.53 + j * 0.39, 0.32, 1.92, 0.24, 0.05);
      k.box(oak, x, 3.4, 0.36, 0.12, 3.9, 0.07);
      k.box(white, x, 3.12, 0.24, 2.5, 0.16, 0.52);
    }
    k.box(oak, x, 8.67, 0.14, 2.26, 2, 0.18);
    k.box(paint('#ad916a', 0.52, 0, 0.12), x, 8.83, 0.26, 1.96, 1.66, 0.08);
    for (const sx of [-0.49, 0, 0.49]) k.box(walnut, x + sx, 8.74, 0.32, 0.08, 1.86, 0.04);
    if (i > 0) {
      const edge = (dir * i * length) / 10;
      k.box(white, edge, 2.82, 0.22, 0.48, 8.48, 0.52);
      k.box(white, edge, 7.83, 0.26, 0.76, 0.32, 0.72);
    }
  }
}

function dais(k: GeometryBuilder) {
  for (const [z, w, h, d] of [
    [2.8, 13, 0.88, 5.6],
    [5.78, 9, 0.66, 0.36],
    [6.14, 9, 0.44, 0.36],
    [6.5, 9, 0.22, 0.36],
  ]) {
    k.box(oak, 0, 0, z, w, h, d);
    k.box(brass, 0, h - 0.056, z + d / 2, w, 0.05, 0.03);
    solid(k, 0, 0, z, w, h, d);
  }
  // Golden pleats and the timber surround visible from the main stair.
  for (let i = 0; i < 38; i++) {
    const x = (i - 18.5) * 0.27;
    k.box(
      paint(i % 2 === 0 ? '#e3b955' : '#cd9532', 0.72, 0, 0.14),
      x,
      0.88,
      0.35,
      0.29,
      7.3,
      i % 2 === 0 ? 0.27 : 0.16,
    );
  }
  for (const s of [-1, 1]) {
    k.box(walnut, s * 5.84, 0.88, 0.7, 1.32, 8.72, 1.38);
    k.box(oak, s * 5.84, 0.88, 1.4, 1, 8.4, 0.14);
    solid(k, s * 5.84, 0.88, 0.7, 1.32, 8.72, 1.38);
  }
  solid(k, 0, 0.88, 0.24, 10.4, 7.3, 0.48);
  k.box(oak, 0, 8.08, 0.78, 10.5, 1.1, 1.4);
  k.box(walnut, 0, 9.16, 0.8, 13, 0.38, 1.45);
  k.box(brass, 0, 8.1, 1.5, 10.4, 0.08, 0.08);
  k.box(PLASTER, 0, 9.5, 0.4, 13, 3.6, 0.82);
}

/** Origin at the centre of the open doorway on 1/F, +Z back towards the lobby. */
export function lokeYewHall(k: GeometryBuilder, length: number, height: number) {
  entrance(k, height);
  const deck = paint('#a56436', 0.32);
  k.box(deck, 0, -0.08, -length / 2, 14, 0.08, length, 'b');
  for (let i = 0; i < 34; i++) {
    const x = (i - 16.5) * 0.38;
    k.box(paint(['#ba7442', '#b37042', '#b67449'][i % 3], 0.38), x, 0, -length / 2, 0.37, 0.009, length, 'b');
  }
  for (const s of [-1, 1]) {
    k.at(s * 6.5, 0, 0, (-s * Math.PI) / 2, () => wall(k, length, height, -s));
  }
  k.at(0, 0, -length, 0, () => dais(k));
  k.box(white, 0, height - 0.32, -length / 2, 13.96, 0.32, length);
  solid(k, 0, height - 0.32, -length / 2, 14, 0.32, length);
  for (let i = 0; i < 10; i++) {
    const z = (-(i + 0.5) * length) / 10;
    k.box(PLASTER, 0, height - 1.1, z + length / 20, 13, 0.85, 0.38);
    for (const x of [-4.3, 0, 4.3]) k.add(light, new CylinderGeometry(0.32, 0.32, 0.16, 12), move(x, height - 0.46, z));
    const p = k.world(0, 0, z);
    addLight(p[0], p[2], 10, '#ffdfb9', 0.85);
  }
  for (const x of [-2.15, 2.15]) k.box(PLASTER, x, height - 1.1, -length / 2, 0.32, 0.85, length);
}
