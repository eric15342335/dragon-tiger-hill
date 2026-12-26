/** Main Library. The ancillary doors face Sun Yat-sen Place. Its principal entrance
 * is two storeys higher on the west, off the New Wing terrace. */
import { CylinderGeometry, Matrix4, TorusGeometry, Vector3 } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { railing, ramp, roundPost, solid, triQuad } from '../colliders';
import { BRICK, CONCRETE, IRON, move, paint, steps } from './arch';
import { signUV } from './signs';

export const LIBRARY = { x: 0, y: 57.07, z: 15 };
export const LIBRARY_PLAN = 0.8;
export const READING_ROOM = 8;

const plaster = paint('#eee9df', 0.7, 0, 0.04);
const oak = paint('#d69755', 0.55, 0, 0.1);
const joint = paint('#928d85', 0.75);
const limestone = paint('#e0dace', 0.77);
const shade = paint('#504e46', 0.85);
const glass = paint('#385565', 0.24, 0.36, 0.03);
const silver = paint('#acb5bc', 0.42, 0.52);
const light = paint('#fff7e1', 0.45, 0, 2.4);
const blue = paint('#207eb7', 0.9, 0, 0.08);
const green = paint('#72a250', 0.9, 0, 0.07);
const grey = paint('#a5adb4', 0.85, 0, 0.05);
const amber = paint('#ffb82b', 0.7, 0, 0.06);

function block(k: GeometryBuilder, style: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(style, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function plate(k: GeometryBuilder, cell: number, width: number, height: number) {
  const w = width / 2;
  k.quad(
    { mat: 'sign', a: [0, 0, 0.56, 0] },
    [-w, 0, 0],
    [w, 0, 0],
    [w, height, 0],
    [-w, height, 0],
    signUV('p', cell),
  );
}

/** Long dark ribbon windows split into bays, with projecting sunshades midway across each strip. */
function bands(k: GeometryBuilder, length: number, start: number) {
  const n = Math.round(length / 1.58);
  const ribbon = paint('#3c4b48', 0.33, 0.19, 0.035);
  for (let y = start; y < 28; y += 4) {
    k.box(plaster, 0, y, 0, length, 2.06, 0.48);
    // Sills, narrow shadow gaps and staggered joints break up the pale spandrel.
    k.box(limestone, 0, y, 0.29, length, 0.16, 0.29, 'n');
    k.box(joint, 0, y + 0.16, 0.25, length, 0.045, 0.03, 'tbnew');
    k.box(limestone, 0, y + 1.94, 0.31, length, 0.12, 0.27, 'n');
    for (let i = (y / 4) % 2 ? 3 : 1; i < n; i += 5) {
      const x = -length / 2 + (i * length) / n;
      k.box(joint, x, y + 0.19, 0.26, 0.038, 1.75, 0.04, 'tbnew');
    }
    // Only the street face of the pane is exposed between the courses.
    k.box(ribbon, 0, y + 2.06, -0.06, length, 1.94, 0.2, 'tbn');
    // The louvres shade a lower and a higher strip of glazing.
    for (const h of [2.09, 2.48, 3.88]) k.box(IRON, 0, y + h, 0.08, length, 0.11, 0.14);
    for (let i = 0; i < n; i++) {
      if ((i * 11 + y) % 9 > 1) continue;
      const x = -length / 2 + ((i + 0.5) * length) / n;
      k.box(paint('#897c64', 0.31, 0.18, 0.24), x, y + 2.22, 0.058, length / n - 0.12, 0.57, 0.025, 'tbnew');
    }
    k.box(CONCRETE, 0, y + 2.82, 0.28, length, 0.14, 0.78);
    k.box(limestone, 0, y + 2.82, 0.66, length, 0.28, 0.19, 'n');
    for (let i = 0; i <= n; i++) k.box(IRON, -length / 2 + (i * length) / n, y + 2.06, 0.09, 0.07, 1.94, 0.1, 'tbn');
  }
}

/** G/F glazed frontage and the vertical stair tower at the east end. */
function front(k: GeometryBuilder) {
  k.at(0, 0, -17, Math.PI, () => {
    bands(k, 46, 4);
    block(k, plaster, 0, 3.89, -0.22, 46, 7.89, 0.38);
    k.at(0, 4.27, 0.29, 0, () => plate(k, 10, 5.75, 1.46));
    block(k, glass, -19.25, 0, 0.6, 7.4, 28.65, 2.8);
    for (let i = 0; i <= 5; i++) k.box(silver, -22.94 + 1.47 * i, 0, 2.02, 0.1, 28.65, 0.09);
    for (let i = 1; i < 12; i++) k.box(silver, -19.25, 2.42 * i, 2.03, 7.4, 0.1, 0.1);
    for (const x of [-23, -15.5]) block(k, plaster, x, 0, 0.68, 0.56, 28.7, 3.1);
    for (const side of [-1, 1]) {
      block(k, glass, side * 12.81, 0, -3.5, 20.38, 3.98, 0.34);
      for (let i = 0; i <= 9; i++) k.box(silver, side * (2.64 + 2.26 * i), 0, -3.3, 0.1, 3.96, 0.14);
      // Shadowed jambs deep in the recess and a stone base under each pier.
      block(k, limestone, side * 4.12, 0, -1.67, 1.18, 3.77, 3.25);
      k.box(shade, side * 3.52, 0, -1.67, 0.06, 3.75, 3.26);
      k.box(joint, side * 4.12, 0, -1.65, 1.23, 0.67, 3.26);
      block(k, glass, side * 3.06, 0, -3.46, 0.86, 3.22, 0.38);
      k.box(silver, side * 2.63, 0, -3.19, 0.14, 3.22, 0.15);
      k.box(silver, side * 3.06, 0.95, -3.23, 0.86, 0.11, 0.1);
      k.box(plaster, side * 3.06, 1.69, -3.22, 0.61, 0.87, 0.06);
      k.box(IRON, side * 2.62, 0, -3.5, 0.17, 3.76, 0.46);
      block(k, plaster, side * 11.7, 0, -1.3, 0.7, 4, 0.72);
    }
    // Forecourt bulletin cases flank the old entrance.
    for (const side of [-1, 1]) {
      const board = side * 7.65;
      k.box(IRON, board, 1, -3.19, 5.35, 1.55, 0.18);
      k.box(grey, board, 1.1, -3.08, 5.1, 1.35, 0.05);
      for (const [i, style] of [plaster, blue, oak, plaster, green, plaster].entries()) {
        k.box(style, board + (i - 2.5) * 0.76, 1.3 + (i % 2) * 0.1, -3.04, 0.62, 0.87, 0.03);
      }
    }
    k.box(IRON, 0, 3.22, -3.23, 5.4, 0.51, 0.21);
    k.box(silver, 0, 3.22, -3.5, 5.4, 0.72, 0.42);
    solid(k, 0, 3.22, -3.5, 5.4, 0.72, 0.42);
    block(k, shade, 0, 3.77, -1.32, 46, 0.25, 4.26);
    k.box(limestone, 0, 3.75, 0.765, 46, 0.38, 0.18);
    for (let i = 0; i < 10; i++) k.box(IRON, 0, 3.68, 0.46 - 0.38 * i, 7, 0.1, 0.11);
    for (const x of [-8, -2.67, 2.67, 8]) k.box(light, x, 3.64, -1.62, 0.13, 0.06, 2.74);
  });
}

/** Both flights meet 2/F. The one outside compensates for the compressed height of University Street. */
function flight(k: GeometryBuilder, x: number, z: number, width: number) {
  const n = Math.round(READING_ROOM / 0.17);
  const run = 16;
  k.at(x, 0, z, Math.PI, () => steps(k, width, READING_ROOM, run, plaster));
  for (let i = 1; i < n; i++) {
    const h = (READING_ROOM * i) / n;
    const along = z + ((i + 0.5) * run) / n;
    k.box(CONCRETE, x, 0, along, width - 0.04, h, run / n, 'tb');
    solid(k, x, 0, along, width - 0.04, h, run / n);
  }
}

function terrace(k: GeometryBuilder) {
  block(k, { mat: 'paver', c: [1, 0.96, 0.87] }, -29.5, -0.85, -20, 13, 0.85, 6);
  flight(k, -30, -17, 5.2);
  // Glazing facing the green roof and the approaches from University Street.
  for (const y of [1, 5, 9]) {
    const w = y === 9 ? 12 : 25;
    const z = -16 + w / 2;
    k.box(glass, -23.03, y, z, 0.09, 2.44, w);
    for (let i = 0; i <= w; i += 2) k.box(silver, -23.1, y, -16 + i, 0.07, 2.43, 0.07);
    for (const h of [0, 1.73, 2.36]) k.box(IRON, -23.1, y + h, z, 0.08, 0.08, w);
  }
  block(k, CONCRETE, -28.5, -0.2, 4, 11, READING_ROOM + 0.05, 10);
  block(k, green, -28.5, READING_ROOM - 0.15, 4, 11, 0.15, 10);
  // Continue the University Street paving across the green roof. The stair
  // from the plaza meets the same path directly in front of the doors.
  const tile: Style = { mat: 'paver', c: [1.12, 1.12, 1.08] };
  k.box(tile, -31.375, 8, 4, 3.25, 0.019, 10, 'b');
  k.box(tile, -26.375, 8, 2, 6.75, 0.019, 3.56, 'b');
  k.box(plaster, -33.04, 8, 4, 0.08, 0.026, 10, 'b');
  k.box(plaster, -29.71, 8, 6.39, 0.08, 0.026, 5.22, 'b');
  for (const z of [0.18, 3.82]) k.box(plaster, -26.375, 8, z, 6.75, 0.026, 0.08, 'b');
  for (const z of [-0.8, 8.68]) {
    const end = z < 0 ? -27 : -30.375;
    block(k, plaster, (end - 23) / 2, 8, z, -23 - end, 0.86, 0.32);
  }
  block(k, plaster, -33.75, 8, 4, 0.35, 0.95, 10);
  block(k, plaster, -33.05, 8, -0.8, 1.35, 0.85, 0.32);
  k.at(-23, 8, 2, -Math.PI / 2, () => {
    for (const side of [-1, 1]) {
      block(k, BRICK, side * 4, 0, 0.84, 2.62, 4.7, 2.32);
      k.box(limestone, side * 4, 0, 1.99, 2.64, 0.55, 0.14);
      block(k, glass, side * 2.24, 0, 0.48, 0.61, 3.45, 0.29);
      k.box(silver, side * 1.96, 0, 0.61, 0.09, 3.45, 0.11);
      k.box(silver, side * 2.24, 1.03, 0.65, 0.61, 0.09, 0.09);
      block(k, silver, side * 2.61, 0, 0.56, 0.24, 3.45, 0.42);
    }
    block(k, glass, 0, 3.45, 0.42, 5.26, 0.94, 1.46);
    k.at(0, 3.49, 1.18, 0, () => plate(k, 10, 4.85, 0.88));
    block(k, plaster, 0, 4.4, 2.22, 11.6, 0.36, 4.65);
    for (const x of [-3.8, 0, 3.8]) k.box(light, x, 4.36, 2.5, 1.8, 0.06, 0.3);
    k.box(shade, 0, 4.32, 4.48, 11.58, 0.09, 0.12);
    k.box(silver, 0, 2.98, 0.58, 5.18, 0.48, 0.39);
    solid(k, 0, 2.98, 0.58, 5.18, 0.48, 0.39);
  });
}

/** At the G/F gates, the louvred notice wall and clusters of modular seats open onto the study room. */
function social(k: GeometryBuilder) {
  block(k, oak, 7.9, 0, -6.35, 9.8, 3.7, 0.45);
  for (let i = 0; i < 44; i++) k.box(paint('#b7783a', 0.5), 3.1 + i * 0.22, 0, -6.6, 0.06, 3.7, 0.1);
  k.at(7.85, 2.64, -6.75, Math.PI, () => plate(k, 10, 4.65, 0.94));
  k.box(IRON, 8.65, 0.65, -6.77, 4.15, 1.84, 0.19);
  k.box(glass, 8.65, 0.72, -6.88, 3.95, 1.7, 0.1);
  k.box(plaster, 5.2, 0.7, -6.73, 2, 1.82, 0.2);
  for (const x of [4.7, 5.65])
    for (const y of [0.85, 1.7]) {
      k.box(grey, x, y, -6.85, 0.78, 0.63, 0.04);
      k.box(blue, x, y + 0.5, -6.88, 0.78, 0.1, 0.04);
    }
  // A floor diagram on the digital screen, in the colours of the two study rooms.
  for (const [x, style] of [
    [7.37, green],
    [8.63, blue],
    [9.89, amber],
  ] as const) {
    k.box(style, x, 1.13, -6.94, 1.09, 0.94, 0.04);
    for (const y of [1.38, 1.78]) k.box(plaster, x, y, -6.97, 0.63, 0.1, 0.03);
  }
  for (const side of [-1, 1])
    for (const lane of [1.64, 3.87]) {
      const x = side * lane;
      block(k, silver, x, 0, -10.8, 0.35, 0.95, 1.55);
      block(k, IRON, x, 0.92, -10.8, 0.36, 0.11, 1.62);
      k.box(paint('#49d987', 0.46, 0, 1), x, 1.03, -11.26, 0.23, 0.03, 0.33);
    }
  for (const [i, style] of [green, blue, paint('#e83738'), blue].entries()) {
    const x = 6.2 + i * 1.2;
    block(k, style, x, 0, -10.9, 1.14, 0.49, 1.15);
    block(k, style, x, 0.45, -11.37, 1.14, 0.49, 0.25);
  }
  block(k, oak, 8, 0, -9.35, 2.36, 0.45, 0.92);
  for (const x of [-9.5, -5.5])
    for (const z of [-9, -6]) {
      block(k, blue, x, 0, z, 2.3, 0.46, 0.96);
      block(k, grey, x, 0.41, z + (z < -8 ? -0.35 : 0.35), 2.3, 0.72, 0.26);
    }
  k.box(plaster, -5.6, 3.71, -7.7, 34.8, 0.24, 11.4);
  solid(k, -5.6, 3.71, -7.7, 34.8, 0.24, 11.4);
}

function fixture(k: GeometryBuilder, x: number, y: number, z: number) {
  const m = new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z);
  k.add(light, new TorusGeometry(0.92, 0.07, 5, 18), m);
  k.box(IRON, x, y, z, 0.04, 1.4, 0.04);
  const p = k.world(x, 0, z);
  addLight(p[0], p[2], 8, '#fff5df', 0.76);
}

/** G/F Think Tank. A curved group booth between banks of individual carrels, under a double-height skylight. */
function thinkTank(k: GeometryBuilder) {
  k.box(blue, 0, -0.04, 7.5, 22, 0.046, 18.7);
  // The perforated ceiling runs down the full length of the reading room.
  for (let i = 0; i < 5; i++) k.box(light, 0, 7.61, 0.5 + i * 3.15, 7.4, 0.08, 1.4);
  k.at(0, 3.56, 0.2, Math.PI, () => {
    block(k, plaster, 0, 0, -0.1, 6.8, 1.16, 0.16);
    plate(k, 11, 6.7, 1.12);
    for (const x of [-2.5, 2.5]) k.box(IRON, x, 1.16, 0, 0.05, 3.05, 0.05);
  });
  for (let i = -5; i <= 5; i++) {
    const a = i * 0.41;
    k.at(Math.sin(a) * 2.7, 0, 8 + Math.cos(a) * 2.7, a, () => {
      block(k, grey, 0, 0, 0, 1.14, 1.48, 0.26);
      block(k, oak, 0, 0, -0.42, 0.98, 0.46, 0.65);
      block(k, plaster, 0, 1.44, 0, 1.15, 0.06, 0.28);
    });
  }
  for (const x of [-8, 8])
    for (const z of [2.6, 7.4, 12.2]) {
      block(k, plaster, x, 0, z, 4.4, 0.81, 1.46);
      block(k, grey, x, 0.8, z, 4.42, 0.6, 0.1);
      for (const dx of [-2.1, 0, 2.1]) block(k, grey, x + dx, 0.81, z, 0.12, 0.54, 1.52);
      for (const dx of [-1.06, 1.06])
        for (const s of [-1, 1]) {
          const c = x + dx;
          block(k, blue, c, 0, z + s * 1.18, 0.72, 0.47, 0.68);
          block(k, blue, c, 0.42, z + s * 1.46, 0.72, 0.48, 0.13);
        }
    }
  for (const z of [3.5, 8.5, 13.5]) for (const x of [-7, 0, 7]) fixture(k, x, 6.38, z);
  for (const x of [-11.4, 11.4]) for (const z of [-2, 6, 14]) block(k, plaster, x, 0, z, 0.46, 7.72, 0.46);
  // Storage fronts and a high light strip at the far end of the blue reading room.
  for (const x of [-8.1, 0, 8.1]) {
    k.box(oak, x, 0.12, 16.63, 7.85, 2.5, 0.15);
    k.box(glass, x, 2.82, 16.64, 7.85, 2.72, 0.1);
    k.box(light, x, 5.56, 16.62, 7.85, 0.11, 0.16);
    for (let i = -3; i <= 3; i++) k.box(silver, x + i * 1.15, 0.15, 16.54, 0.06, 5.38, 0.11);
  }
  for (let i = 0; i < 7; i++) k.box(plaster, -5.6, 7.34, -2 + i * 3, 34.8, 0.42, 0.26);
}

function lounge(k: GeometryBuilder) {
  k.box(green, -5, -0.04, 6, 33.5, 0.046, 20.6);
  for (const x of [-17, -9, -1, 7])
    for (const z of [-7, 8, 13]) {
      fixture(k, x, 2.38, z);
      k.add(plaster, new CylinderGeometry(0.98, 0.98, 0.08, 14), move(x, 0.78, z));
      k.add(silver, new CylinderGeometry(0.18, 0.18, 0.78, 8), move(x, 0.39, z));
      roundPost(k, x, 0, z, 0.98, 0.82);
      for (const s of [-1, 1]) {
        block(k, amber, x + s * 1.48, 0, z, 0.75, 0.46, 0.77);
        block(k, amber, x + s * 1.78, 0.44, z, 0.2, 0.46, 0.78);
      }
    }
  block(k, oak, -11, 0, -1.67, 8, 1.2, 1.5);
  block(k, plaster, -11, 1.18, -1.67, 8.14, 0.13, 1.65);
  for (const x of [-13.8, -11, -8.2]) block(k, IRON, x, 1.25, -1.7, 0.7, 0.58, 0.16);
}

/** The separate 24-hour study room faces the Sun Yat-sen Steps. */
function studyHub(k: GeometryBuilder) {
  block(k, plaster, -18, 0, 9.12, 10, 4, 0.24);
  block(k, plaster, -13.1, 0, 13, 0.22, 4, 7.8);
  block(k, plaster, -18, 3.76, 13, 10, 0.28, 8);
  for (const z of [10.8, 15.4]) {
    block(k, oak, -16.3, 0, z, 5.5, 0.78, 0.85);
    for (const x of [-15, -17.5]) block(k, green, x, 0, z + (z < 13 ? 0.9 : -0.9), 0.75, 0.58, 0.75);
    k.box(light, -16.3, 3.69, z, 3.7, 0.09, 0.22);
  }
}

function shelves(k: GeometryBuilder) {
  const spines = [paint('#92252d'), paint('#335580'), paint('#b99944'), paint('#428872'), paint('#b27255')];
  for (const x of [-7, 0, 7]) {
    block(k, oak, x, 0, 15.95, 5.5, 2.42, 0.72);
    for (let i = 0; i < 4; i++) {
      const y = 0.16 + i * 0.55;
      k.box(plaster, x, y, 15.56, 5.5, 0.085, 0.32);
      for (let j = 0; j < 20; j++) {
        k.box(
          spines[(i + j * 3) % 5],
          x - 2.47 + j * 0.26,
          y + 0.09,
          15.51,
          0.25,
          0.32 + ((j * 3 + i) % 4) * 0.034,
          0.21,
        );
      }
    }
  }
}

/**
 * HKU Estates route 6 connects the upper street at Haking Wong to Library 2/F.
 * OSM ways 182670424, 707832737, 182670420 and 182670423 turn south to
 * z46.8, east on the roofed bridge and back north beside Hui Oi Chow.
 * Shift the two ends inwards to clear the lift lobby and science block.
 * The compressed terrain adds 5.47 m of rise. Distribute it along the three
 * spans (<1:12) and keep the turns level, including the existing terrace.
 */
function universityStreet(k: GeometryBuilder) {
  const paving: Style = { mat: 'paver', c: [1.12, 1.12, 1.08] };
  const deck = paint('#b36c52');
  const half = 1.3;
  const west = -54.7,
    east = -25.6,
    turn = 46.8;
  const start = 59.6,
    finish = LIBRARY.y + READING_ROOM;
  const south = turn - half - 24.1;
  const across = east - west - 2 * half;
  const north = turn - half - (LIBRARY.z + 9 * LIBRARY_PLAN);
  const grade = (finish - start) / (south + across + north);
  const y1 = start + south * grade,
    y2 = finish - north * grade;

  function rail(x: number, z: number, dx: number, dz: number) {
    block(k, plaster, x + dx / 2, 0, z + dz / 2, Math.abs(dx) || 0.12, 0.81, Math.abs(dz) || 0.12);
    k.box(silver, x + dx / 2, 0.98, z + dz / 2, Math.abs(dx) || 0.09, 0.08, Math.abs(dz) || 0.09);
    for (const t of [0.15, 0.85]) k.box(silver, x + t * dx, 0.8, z + t * dz, 0.07, 0.19, 0.07);
    railing(k.world(x, 0, z), k.world(x + dx, 0, z + dz), 0.29);
  }
  function landing(x: number, y: number, z: number, side: number) {
    k.at(x, y, z, 0, () => {
      block(k, paving, 0, -0.32, 0, 2 * half, 0.32, 2 * half);
      rail(side * 1.23, -half, 0, 2 * half);
      rail(-half, 1.23, 2 * half, 0);
      block(k, plaster, side, 55.5 - y, 0, 0.46, y - 55.82, 0.62);
      block(k, plaster, 0, 3.16, 0, 2 * half, 0.16, 2 * half);
    });
  }
  function span(x: number, y: number, z: number, yaw: number, run: number, covered: boolean) {
    k.at(x, y, z, yaw, () => {
      const p = (side: number, t: number, h = 0): V3 => [side * half, t * run * grade + h, t * run];
      const a = p(1, 0),
        b = p(-1, 0),
        c = p(-1, 1),
        d = p(1, 1);
      k.quad(paving, a, b, c, d, [0, 0, 2 * half, run]);
      ramp(...k.world(0, 0, 0), ...k.world(...p(0, 1)), half);
      const under = [p(1, 0, -0.32), p(1, 1, -0.32), p(-1, 1, -0.32), p(-1, 0, -0.32)] as const;
      k.quad(CONCRETE, ...under);
      triQuad(k.world(...under[0]), k.world(...under[1]), k.world(...under[2]), k.world(...under[3]));
      if (covered) {
        k.sheet(plaster, p(1, 0, 3.16), p(-1, 0, 3.16), p(-1, 1, 3.16), p(1, 1, 3.16));
        ramp(...k.world(0, 3.16, 0), ...k.world(...p(0, 1, 3.16)), half);
      }
      const bays = Math.ceil(run / 2.8);
      for (const side of [-1, 1]) {
        const bar = side * 0.94;
        function strip(style: Style, at: number, lo: number, hi: number) {
          k.sheet(style, p(at, 0, lo), p(at, 1, lo), p(at, 1, hi), p(at, 0, hi));
        }
        strip(deck, side, -0.32, 0);
        strip(plaster, bar, 0, 0.17);
        strip(glass, bar, 0.17, 0.89);
        strip(silver, bar, 0.98, 1.06);
        if (covered) strip(plaster, side, 3.05, 3.3);
        for (let i = 0; i <= bays; i++) {
          const t = i / bays;
          k.box(silver, ...p(bar, t), 0.09, covered && i % 2 === 0 ? 3.17 : 1.04, 0.09);
          if (i) railing(k.world(...p(bar, (i - 1) / bays)), k.world(...p(bar, t)), 0.24);
          if (covered && side === 1 && i % 2 === 0) {
            k.box(plaster, ...p(0, t, 3), 2 * half, 0.16, 0.15);
            k.box(light, ...p(0, t, 2.95), 1.22, 0.05, 0.12);
          }
        }
      }
    });
  }

  k.at(west, start, 22.8, 0, () => {
    block(k, paving, 0, -0.32, 0, 2 * half, 0.32, 2 * half);
    rail(-half, -1.23, 2 * half, 0);
    rail(1.23, -half, 0, 2 * half);
  });
  span(west, start, 24.1, 0, south, false);
  landing(west, y1, turn, -1);
  span(west + half, y1, turn, Math.PI / 2, across, true);
  landing(east, y2, turn, 1);
  span(east, y2, turn - half, Math.PI, north, true);
  for (const [x, z, h] of [
    [west, 30.1, start + 6 * grade],
    [(west + east) / 2, turn, (y1 + y2) / 2],
    [east, 30, finish - 7.8 * grade],
  ])
    block(k, plaster, x, 55.5, z, 0.45, h - 55.82, 0.62);
}

export function mainLibrary(k: GeometryBuilder) {
  universityStreet(k);
  k.at(LIBRARY.x, LIBRARY.y, LIBRARY.z, 0, () => {
    k.m.scale(new Vector3(LIBRARY_PLAN, 1, LIBRARY_PLAN));
    block(k, grey, 0, -0.35, 0, 46, 0.35, 34);
    front(k);
    terrace(k);
    block(k, plaster, 0, 11.77, 0, 46, 16.7, 34);
    block(k, glass, 22.86, 0, 1.65, 0.28, 11.8, 30.7);
    block(k, plaster, 0, 0, 16.86, 46, 11.8, 0.28);
    for (const [a, b, h, t] of [
      [-17, 11, 0, 8],
      [15, 17, 0, 8],
      [11, 15, 3.3, 8],
      [-17, -0.65, 8, 11.82],
      [4.65, 17, 8, 11.82],
    ])
      block(k, plaster, -22.86, h, (a + b) / 2, 0.28, t - h, b - a);
    for (const side of [-1, 1]) k.at(23 * side, 0, 0, (side * Math.PI) / 2, () => bands(k, 34, 12));
    k.at(0, 0, 17, 0, () => bands(k, 46, 12));
    block(k, plaster, 0, 28.36, 0, 46.85, 0.54, 34.85);
    block(k, CONCRETE, 5, 28.9, 1, 11, 3, 14);
    // The stair cuts a full opening in the slab. Protect its exposed edges on 2/F.
    for (const [x, z, w, d] of [
      [-5.6, 0, 34.8, 34],
      [19.6, 0, 6.8, 34],
      [14, -13.5, 4.4, 7],
      [14, 11.5, 4.4, 11],
    ])
      block(k, plaster, x, 7.66, z, w, 0.34, d);
    for (const x of [11.72, 16.28]) block(k, glass, x, 8, -2, 0.18, 1.18, 16);
    block(k, glass, 14, 8, -10.1, 4.7, 1.18, 0.2);
    flight(k, 14, -10, 4.4);
    social(k);
    thinkTank(k);
    studyHub(k);
    k.at(0, 8, 0, 0, () => {
      lounge(k);
      shelves(k);
    });
    for (const x of [-8, 0, 8])
      for (const z of [-4.8, -11.95]) {
        k.box(light, x, 3.65, z, 2.15, 0.07, 0.27);
        const p = k.world(x, 0, z);
        addLight(p[0], p[2], 7, '#ffefd9', 0.9);
      }
  });
}
