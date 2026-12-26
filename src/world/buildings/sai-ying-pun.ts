/** Sai Ying Pun, the two faces of the station between First and Second
 * streets. OSM way 819440232, entrance nodes 2555265437 and 2555265438.
 * Keep the fitted Lands plot and give its uphill side a separate entrance. */
import { CircleGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { railing, ramp, solid } from '../colliders';
import { move, paint } from './arch';
import type { Footprint } from './city';
import { HORIZONTAL, signUV } from './signs';

const dark = paint('#242930'),
  slate = paint('#525d60'),
  stone = paint('#b2b1a4');
const clay = paint('#be6d47'),
  louvre = paint('#87472e'),
  steel = paint('#aaafb0', 0.42, 0.62);
const glass = paint('#588081', 0.28, 0.42),
  lamp = paint('#fff2de', 0.55, 0, 2.4);
const frame = paint('#737d81'),
  burgundy = paint('#9e1744', 0.58, 0.11, 0.18);
const panel: Style = { mat: 'sign', a: [0, 0, 1.22, 0] };

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function board(k: GeometryBuilder, exit: string, x: number, y: number, z: number) {
  const name = HORIZONTAL.findIndex((s) => s.zh === exit);
  k.box(dark, x, y, z, 5.02, 0.68, 0.13);
  k.quad(
    panel,
    [x - 2.25, y + 0.01, z + 0.079],
    [x + 0.94, y + 0.01, z + 0.079],
    [x + 0.94, y + 0.67, z + 0.079],
    [x - 2.25, y + 0.67, z + 0.079],
    signUV('p', 8),
  );
  k.quad(
    panel,
    [x + 1, y + 0.01, z + 0.079],
    [x + 2.34, y + 0.01, z + 0.079],
    [x + 2.34, y + 0.67, z + 0.079],
    [x + 1, y + 0.67, z + 0.079],
    signUV('h', name),
  );
}

// The station roundel is drawn here with the same materials as the signs.
function roundel(k: GeometryBuilder) {
  k.add(burgundy, new CircleGeometry(0.87, 28), move(0, 0, 0));
  k.box(lamp, 0, -0.62, 0.024, 0.12, 1.24, 0.023, 'tbnew');
  for (const side of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * i) / 12,
        b = (Math.PI * (i + 1)) / 12;
      const arc = (t: number, r: number): [number, number, number] => [
        Math.cos(t) * r,
        side * (0.58 - Math.sin(t) * r),
        0.04,
      ];
      k.sheet(lamp, arc(a, 0.4), arc(b, 0.4), arc(b, 0.52), arc(a, 0.52));
    }
}

function canopy(k: GeometryBuilder, y: number) {
  const clear: Style = { mat: 'glass', c: [0.39, 0.62, 0.6], a: [0.35, 0, 0, 0] };
  k.box(clear, 0, y, 6.6, 12.72, 0.1, 1.59);
  solid(k, 0, y, 6.6, 12.72, 0.1, 1.59);
  k.box(frame, 0, y - 0.05, 7.38, 12.71, 0.14, 0.09);
  for (let j = -5; j <= 5; j++) k.box(frame, j * 1.24, y - 0.095, 6.6, 0.062, 0.11, 1.58);
}

/** The flat apron meets the door at local z=4.11. The steps descend to
 * the footway. Their ground floors are 11.16 and 17.16 respectively. */
function flight(k: GeometryBuilder, x: number, w: number) {
  block(k, stone, x, -0.95, 4.84, w, 1.75, 1.46);
  for (let i = 0; i < 5; i++) {
    const z = 5.72 + i * 0.3,
      y = 0.8 - i * 0.16;
    block(k, stone, x, -0.95, z, w, 0.95 + y, 0.3);
    k.box(steel, x, y - 0.046, z + 0.15, w, 0.049, 0.028, 'tbn');
  }
  // First Street falls just behind the kerb. Carry the pavement up to
  // the first riser so that it is a single step high at both entrances.
  block(k, stone, x, -0.72, 7.34, w, 0.72, 0.54);
  ramp(...k.world(x, 0, 7.22), ...k.world(x, 0.8, 5.62), w / 2);
  for (const side of [-1, 1]) {
    const bar = x + side * (w / 2 - 0.09);
    for (const i of [0, 4]) k.box(steel, bar, 0.8 - i * 0.16, 5.72 + i * 0.3, 0.056, 0.87, 0.056);
    k.sheet(steel, [bar, 1.66, 5.63], [bar, 1.71, 5.63], [bar, 1.01, 6.99], [bar, 0.96, 6.99]);
  }
}

function lift(k: GeometryBuilder, x: number, y: number) {
  k.box(dark, x, y, 4.13, 1.8, 2.45, 0.1);
  for (const side of [-1, 1]) k.box(steel, x + side * 0.39, y, 4.2, 0.76, 2.34, 0.06, 'tbnew');
  k.box(frame, x + 0.92, y + 0.8, 4.22, 0.13, 0.36, 0.12, 'n');
  k.box(lamp, x + 0.92, y + 0.91, 4.29, 0.059, 0.052, 0.02, 'tbnew');
  k.box(burgundy, x - 0.75, y + 2.35, 4.21, 0.28, 0.17, 0.06, 'tbn');
  k.box(lamp, x, y + 2.32, 4.23, 0.39, 0.06, 0.06);
}

// Behind the street glazing the two stairwells descend into the podium.
// The accessible lift pair is on the left at B2, flush with the pavement.
function lobby(k: GeometryBuilder, x: number, w: number) {
  const tile = paint('#957f68', 0.52, 0.1, 0.1);
  const pane: Style = { mat: 'glass', c: [0.22, 0.32, 0.33], a: [0.14, 0, 0, 0] };
  const edge = w * 0.5;
  k.box(dark, x, 0, 2.26, w, 3.55, 0.1, 'tbnew');
  k.box(stone, x, 0.71, 3.93, w, 0.09, 0.42, 'nb');
  k.box(slate, x, 3.46, 3.14, w, 0.18, 2.12, 'tn');
  for (const side of [-1, 1]) {
    k.box(tile, x + side * (edge - 0.05), 0.15, 3.15, 0.11, 3.36, 1.94, 'tb');
    k.box(lamp, x + side * w * 0.29, 3.38, 3.16, 0.14, 0.08, 1.61, 'tn');
    k.box(steel, x + side * edge * 0.47, 0.8, 4.127, 0.046, 2.7, 0.053, 'tb');
  }
  for (const dx of [-0.39, 0, 0.39]) {
    const r = x + w * dx;
    k.box(steel, r, 0.8, 3.81, 0.097, 0.91, 0.12, 'tb');
    k.sheet(steel, [r, 1.71, 3.9], [r, 1.8, 3.9], [r, 0.94, 2.34], [r, 0.85, 2.34]);
  }
  k.box(pane, x, 0.8, 4.11, w, 2.68, 0.024, 'tbnew');
  k.box(steel, x, 1.64, 4.14, w, 0.045, 0.034, 'tbn');
  for (let i = -3; i <= 3; i++) k.box(lamp, x + (w * i) / 8, 1.87, 4.15, 0.082, 0.049, 0.014, 'tbnew');
}

// B1, downhill. Grey piers divide the stairs under the orange tile bands.
function first(k: GeometryBuilder) {
  k.box(slate, 0, 3.5, 4.12, 12.62, 0.94, 0.06, 'tbnew');
  k.box(dark, 4.14, 0.8, 4.12, 3.088, 2.73, 0.06, 'tbnew');
  for (const x of [-5.63, -2.6, 2.35, 5.94]) block(k, slate, x, -1, 4.97, 0.51, 5.4, 1.72);
  block(k, slate, -4.18, -1, 4.97, 2.67, 5.46, 1.72);
  for (let i = 1; i < 9; i++) k.box(frame, -4.18, i * 0.45, 5.842, 2.65, 0.019, 0.036, 'tbnew');
  for (let i = 0; i < 7; i++) k.box(steel, -4.18, 2.2 + i * 0.1, 5.87, 1.35, 0.046, 0.06, 'n');
  flight(k, -0.14, 4.39);
  flight(k, 4.14, 3.05);
  lobby(k, -0.14, 4.39);
  lift(k, 4.04, 0.8);
  block(k, slate, 0, 4.22, 4.98, 12.65, 0.42, 1.75);
  k.box(stone, 0, 4.11, 4.99, 11.91, 0.11, 1.7);
  k.box(lamp, 0, 4.03, 4.87, 10.91, 0.06, 0.14);
  board(k, 'B1', -0.11, 3.44, 5.28);
  canopy(k, 4.75);
  k.at(4.5, 6.86, 5.97, 0, () => roundel(k));
  k.box(glass, -4.85, 6.14, 5.94, 1.67, 1.09, 0.11, 'tbnew');
  for (const y of [6.13, 6.83, 7.24]) k.box(steel, -4.85, y, 5.99, 1.72, 0.058, 0.09);
}

// B2, uphill. Twin street-level lifts share the frontage with a short
// covered staircase. A single canopy leads past the perforated screen.
function second(k: GeometryBuilder) {
  block(k, slate, -2.61, -1, 4.95, 7.42, 4.62, 1.73);
  block(k, slate, 5.73, -1, 4.95, 1.18, 4.62, 1.73);
  block(k, stone, -2.61, -1, 6.46, 7.42, 1, 1.29);
  for (let i = 0; i < 4; i++) k.box(steel, -5.14, 1.14 + 0.24 * i, 5.85, 1.55, 0.19, 0.09, 'n');
  k.box(burgundy, -4.06, 2.33, 5.87, 0.82, 0.4, 0.13, 'n');
  k.at(-1.9, 0, 1.71, 0, () => {
    for (const x of [-1.02, 1.02]) lift(k, x, 0);
  });
  flight(k, 3.1, 3.98);
  lobby(k, 3.1, 3.98);
  block(k, slate, 0, 3.62, 4.95, 12.65, 0.32, 1.76);
  k.box(lamp, 3.06, 3.54, 5.12, 3.65, 0.07, 0.15);
  canopy(k, 3.86);
  board(k, 'B2', 2.6, 3.04, 5.87);
  for (let i = 0; i < 16; i++) k.box(louvre, -2.66, 4.03 + i * 0.169, 5.98, 7.28, 0.101, 0.22, 'n');
  for (const x of [-6.13, -4.43, -2.69, -0.9, 0.87]) k.box(frame, x, 3.98, 6.07, 0.081, 2.79, 0.096, 'tbn');
  k.box(glass, 3, 4.18, 5.94, 3.75, 2.52, 0.13, 'tbnew');
  block(k, frame, 3.1, 6.68, 6.63, 4.34, 0.21, 1.97);
  for (let i = 0; i < 4; i++) k.box(frame, 3.1, 4.06 + i * 0.67, 6.04, 4.33, 0.053, 0.09, 'tbn');
  block(k, frame, 0.94, 0, 6.78, 0.18, 6.72, 0.18);
  for (const x of [-5.93, -4.21]) k.box(steel, x, 0, 6.86, 0.04, 0.82, 0.04);
  k.box(steel, -5.07, 0.81, 6.86, 1.76, 0.044, 0.044);
  railing(k.world(-5.93, 0, 6.86), k.world(-4.21, 0, 6.86));
}

export function marketStation(k: GeometryBuilder, footprints: Footprint[]) {
  const plot = { surveyId: '3265216387T20150331', x: 241.87, z: -186.79, w: 12.65, d: 11.69, ry: -0.0259, h: 14.9 };
  footprints.push(plot);
  k.at(plot.x, 11.16, plot.z, plot.ry, () => {
    solid(k, 0, -1.3, 0, plot.w, 14.01, 8.22);
    k.box(slate, 0, -1.3, 0, plot.w, 14.01, 8.22, 'ns');
    k.box(slate, 0, -1.3, 0, plot.w, 14.01, 4.35, 'tbew');
    block(k, clay, 0, 4.64, -4.97, plot.w, 8.07, 1.75);
    block(k, clay, 0, 9.94, 4.97, plot.w, 2.77, 1.75);
    block(k, slate, 0, -1, 4.97, plot.w, 6, 1.75);
    for (const side of [-1, 1])
      k.at(0, 0, 0, side === 1 ? 0 : Math.PI, () => {
        const bottom = side === 1 ? 9.94 : 4.64;
        for (let y = bottom + 0.22; y < 12.69; y += 0.24) k.box(louvre, 0, y, 5.86, 12.64, 0.021, 0.047, 'tbnew');
        for (let i = -6; i <= 6; i++) k.box(louvre, i, bottom, 5.86, 0.016, 12.71 - bottom, 0.048, 'tbnew');
      });
    block(k, frame, 0, 12.71, 0, 12.86, 0.31, 11.85);
    block(k, slate, -1.5, 13.02, -0.24, 6.8, 1.88, 4.54);
    k.at(0, 0, 0, Math.PI, () => first(k));
    k.at(0, 6, 0, 0, () => second(k));
  });
}
