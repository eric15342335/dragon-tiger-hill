/**
 * Western Police Station, 280 Des Voeux Road West. The six floors are
 * from OSM way 35973192, the 22 m height from Lands Department building
 * 3252016543T20050430. The low west wing and its display wall follow the
 * photograph in references/files/western-police-station.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { railing, solid } from '../colliders';
import { IRON, paint, steps } from './arch';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const wall: Style = { mat: 'concrete', c: hex('#d2d3cd') };
const plinth: Style = { mat: 'concrete', c: hex('#a4a39c') };
const trim = paint('#515e63', 0.44, 0.48);
const light = paint('#f7f3de', 0.38, 0, 1.8);
const frame = paint('#b5bfc0', 0.49, 0.47);
const tinted = paint('#27353d', 0.22, 0.32);

function volume(k: GeometryBuilder, s: Style, x: number, z: number, w: number, d: number, y: number, top: number) {
  k.box(s, x, y, z, w, top - y, d, y < 0 ? 'b' : '');
  solid(k, x, y, z, w, top - y, d);
}

/** Casements grouped between continuous sun hoods. The first storey at
 * the back is set into the rise to Queen's Road West. */
function windows(k: GeometryBuilder, w: number, bays: number, first: number, end: number, hoods: boolean) {
  const unit = (w - 0.5) / bays;
  for (let row = first; row < end; row++) {
    const y = 1.34 + row * 3.25;
    const pane = fac([0.26, 0.29, 0.31], bays + row * 0.6, 0.51, 3, unit, 1.86, unit - 0.24, 1.65);
    const r = (unit * bays) / 2;
    k.quad(pane, [-r, y, 0.04], [r, y, 0.04], [r, y + 1.86, 0.04], [-r, y + 1.86, 0.04], [0, 0, r * 2, 1.86]);
    k.box(trim, 0, y - 0.07, 0.06, r * 2 + 0.12, 0.09, 0.19, 'n');
    k.box(trim, 0, y + 1.42, 0.08, r * 2, 0.055, 0.06, 'ntbew');
    if (hoods) k.box(plinth, 0, y + 1.87, 0.13, w + 0.03, 0.125, 0.48, 'n');
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5) * unit - r;
      k.box(frame, x, y, 0.07, 0.04, 1.86, 0.055, 'ntbew');
      if ((i * 3 + row + bays) % 5 === 1) {
        k.box(wall, x + 0.14, y + 1.31, 0.18, 0.61, 0.42, 0.44, 'n');
        k.box(trim, x + 0.14, y + 1.38, 0.41, 0.52, 0.28, 0.05, 'n');
        for (const h of [1.45, 1.54]) k.box(frame, x + 0.14, y + h, 0.44, 0.49, 0.023, 0.03, 'ntbew');
      }
    }
  }
}

function nameplate(k: GeometryBuilder, w: number, h: number) {
  const id = HORIZONTAL.findIndex((s) => s.zh === '西區警署');
  k.box(trim, 0, 0, 0, w + 0.11, h + 0.11, 0.16, 'n');
  if (id >= 0)
    k.quad(
      { mat: 'sign', a: [0, 0, 0.7, 0] },
      [-w / 2, 0, 0.09],
      [w / 2, 0, 0.09],
      [w / 2, h, 0.09],
      [-w / 2, h, 0.09],
      signUV('h', id),
    );
}

/** Public entrance at the foot of the slope. */
function porch(k: GeometryBuilder) {
  k.at(-2.55, 0, 6.05, 0, () => {
    volume(k, plinth, 0, 0.5, 4.76, 1, -0.86, 0.85);
    k.at(0, 0, 2.8, 0, () => steps(k, 4.32, 0.85, 1.8, plinth));
    // Close the exposed cheeks beneath the highest risers.
    k.box(plinth, 0, -0.7, 1.36, 4.31, 0.96, 0.72, 'tb');
    k.box(trim, 2.17, 1.92, 0.81, 0.3, 0.44, 0.07, 'n');
    k.box(light, 2.17, 2.16, 0.86, 0.19, 0.11, 0.03, 'n');
    for (const x of [-2.17, 2.17]) volume(k, wall, x, 0.39, 0.4, 0.79, 0.85, 3.86);
    volume(k, plinth, 0, 0.56, 4.86, 1.12, 3.86, 4.33);
    k.box(light, 0, 3.82, 0.52, 2.87, 0.05, 0.34);
    k.box(tinted, 0, 0.85, 0.06, 4, 2.99, 0.14, 'n');
    for (const x of [-1.83, -0.96, 0, 0.96, 1.83]) k.box(frame, x, 0.85, 0.17, 0.09, 2.99, 0.1, 'n');
    for (const y of [0.85, 1.87, 3.22]) k.box(frame, 0, y, 0.17, 3.76, 0.105, 0.1, 'n');
    for (const x of [-0.18, 0.18]) k.box(IRON, x, 1.51, 0.26, 0.056, 0.78, 0.11);
    k.at(0, 3.45, 1.16, 0, () => nameplate(k, 4.35, 0.93));
  });
}

/** Original harbour silhouettes stand in for the changing mural panels. */
function exhibits(k: GeometryBuilder, panels: number) {
  const water = paint('#4b8a9c');
  const colours = ['#b45f41', '#e5af67', '#7a9c89', '#6b8eab'].map((c) => paint(c));
  for (let i = 0; i < panels; i++) {
    const x = (i - (panels - 1) / 2) * 1.34;
    k.box(paint('#bdd2d0'), x, 0.58, 0.04, 1.29, 1.52, 0.06, 'ntbew');
    k.box(water, x, 0.58, 0.085, 1.29, 0.32, 0.035, 'ntbew');
    for (let n = 0; n < 5; n++)
      k.box(
        colours[(n + i) % 4],
        x + (n - 2) * 0.238,
        0.9,
        0.084,
        0.217,
        0.29 + ((i * 3 + n * 7) % 9) * 0.09,
        0.035,
        'ntbew',
      );
  }
}

/** In the Lands outline the low wing extends from x3.5 to 13.8, about
 * two metres in front of the high block. Its roof carries an open fence
 * above the exhibition panels. The sloping side loses its bottom row. */
function westWing(k: GeometryBuilder) {
  volume(k, plinth, 8.65, 5.25, 10.3, 6.3, -2, 5.85);
  volume(k, wall, 8.65, 5.25, 10.68, 6.66, 5.85, 6.1);
  for (const [x, z, angle, w] of [
    [8.65, 8.4, 0, 10.3],
    [13.8, 5.25, 1, 6.3],
    [8.65, 2.1, 2, 10.3],
  ])
    k.at(x, 0, z, (angle * Math.PI) / 2, () => {
      if (angle === 0) {
        exhibits(k, 7);
        k.box(frame, 0, 2.15, 0.09, w, 0.09, 0.16);
      }
      k.box(tinted, 0, 3.28, 0.04, w - 0.33, 1.77, 0.11, 'n');
      const n = Math.round(w / 1.12);
      for (let i = 0; i < n; i++) k.box(frame, ((i + 0.5) / n - 0.5) * w, 3.25, 0.12, 0.075, 1.8, 0.09, 'n');
      k.box(frame, 0, 3.08, 0.09, w, 0.13, 0.17);
      for (const y of [5.24, 5.72, 7.04]) k.box(IRON, 0, y, 0.08, w, 0.07, 0.11);
      for (let i = 0; i <= n * 3; i++) k.box(IRON, (i / (n * 3) - 0.5) * w, 6.1, 0.08, 0.035, 0.96, 0.035, 'tbew');
      railing(k.world(-w / 2, 6.1, 0.08), k.world(w / 2, 6.1, 0.08), 0.32);
    });
}

export function westernPoliceStation(k: GeometryBuilder) {
  // Local +Z towards the tramways. A narrow return runs back from the
  // long wing, exposing the horizontal bands on both sides.
  volume(k, wall, -1.6, -0.1, 10.2, 12.3, -2, 20.35);
  volume(k, wall, -8.35, 3.39, 3.3, 6.04, -2, 21.45);
  volume(k, plinth, -1.6, -0.1, 10.84, 12.88, 20.35, 20.65);
  volume(k, plinth, -8.35, 3.39, 3.98, 6.7, 21.45, 21.68);
  volume(k, plinth, -2.6, -0.9, 4.38, 3.87, 20.65, 22);
  k.box(trim, -2.6, 21.1, 1.07, 3.95, 0.67, 0.11, 'n');
  for (let i = 0; i < 4; i++) k.box(frame, -2.6, 21.15 + i * 0.16, 1.15, 3.9, 0.056, 0.07, 'n');
  for (const [x, z, angle, w, bays, first, end, hood] of [
    [-1.6, 6.05, 0, 10.2, 8, 1, 6, 1],
    [1.58, 6.05, 0, 3.09, 3, 0, 1, 1],
    [-8.35, 6.41, 0, 3.3, 3, 0, 6, 0],
    [-10, 3.39, -1, 6.04, 5, 1, 6, 0],
    [-6.7, -2.94, -1, 6.62, 5, 1, 6, 1],
    [-1.6, -6.25, 2, 10.2, 8, 1, 6, 1],
    [3.5, -0.1, 1, 12.3, 10, 2, 6, 1],
    [3.5, -2.15, 1, 8.2, 7, 1, 2, 1],
  ])
    k.at(x, 0, z, (angle * Math.PI) / 2, () => windows(k, w, bays, first, end, hood === 1));
  for (let i = 0; i < 4; i++) k.box(trim, -9.55 + i * 0.8, 20.1, 6.48, 0.08, 0.72, 0.18, 'n');
  for (let i = 0; i < 7; i++) k.box(trim, -10.07, 20.1, 1.16 + i * 0.73, 0.18, 0.72, 0.085, 'e');
  for (const x of [-6.52, -0.04, 3.39]) k.box(frame, x, 0.18, 6.13, 0.096, 20.2, 0.14, 'tb');
  porch(k);
  westWing(k);
}
