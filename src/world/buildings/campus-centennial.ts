/**
 * The two public levels on HKU Estates routes 2 and 3. The lobbies in HKU's
 * podium plan face the same walk. The three separate towers are above
 * the podium, with Shaw closest to the C1 bridge and Jockey Club uphill.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { railing, solid } from '../colliders';
import { paint } from './arch';
import { approach } from './campus-hillside';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

// Principal axes and centres from the Lands Department 2012/14 footprints.
// The roof deck needs a 24.8m span on the short axis for the playable set.
export const centennialSites = [
  {
    name: 'Shaw',
    surveyId: '3188716087T20120307',
    x: -207.5,
    z: -9,
    ry: Math.PI / 2 - 0.1351,
    w: 24.8,
    d: 56.38,
    h: 41.5,
  },
  {
    name: 'Jockey Club',
    surveyId: '3191116035T20120307',
    x: -193.64,
    z: 22.61,
    ry: -0.0389,
    w: 55.4,
    d: 13.61,
    h: 38.5,
  },
  {
    name: 'Cheng Yu Tung',
    surveyId: '3181716044T20120307',
    x: -248.91,
    z: 17.49,
    ry: -0.302,
    w: 17.52,
    d: 16.94,
    h: 32.3,
  },
  { name: 'Chi Wah', surveyId: '3194716065T20140508', x: -173.1, z: 3.64, ry: -0.2874, w: 9.8, d: 18.16, h: 11.1 },
] as const;

export const SHAW = centennialSites[0];
export function shawPoint(across: number, y: number, along: number) {
  const c = Math.cos(SHAW.ry),
    s = Math.sin(SHAW.ry);
  return { x: SHAW.x + across * c + along * s, y, z: SHAW.z + along * c - across * s };
}

const lower = 56.07,
  upper = 59.3;
const paving: Style = { mat: 'walk', c: [1.06, 1.01, 0.94] };
const terracotta = paint('#cc8b68'),
  joint = paint('#a46d54'),
  frame = paint('#dad9ce', 0.38, 0.28),
  aluminium = paint('#818b88', 0.3, 0.64),
  dark = paint('#394747');
const glass: Style = { mat: 'glass', c: hex('#72b3a6'), a: [0.38, 0, 0, 0] };
const lamp: Style = { mat: 'neon', c: hex('#ffedce'), a: [0, 0, 3, 0] };

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function board(k: GeometryBuilder, label: string, x: number, y: number, w: number) {
  const id = HORIZONTAL.findIndex((s) => s.zh === label);
  if (id < 0) throw Error('Missing Centennial sign ' + label);
  const left = x - w / 2,
    right = x + w / 2;
  k.quad(
    { mat: 'sign', a: [0, 0, 0.55, 0] },
    [left, y, 0.17],
    [right, y, 0.17],
    [right, y + w / 5, 0.17],
    [left, y + w / 5, 0.17],
    signUV('h', id),
  );
}

function entrance(k: GeometryBuilder, tower: string, floor: string) {
  block(k, dark, 0, 0, 0.07, 4.24, 2.77, 0.14);
  for (const side of [-1, 1]) {
    k.box(paint('#52807f', 0.23, 0.08), side * 0.99, 0.04, 0.145, 1.91, 2.07, 0.025, 'tbnew');
    k.box(frame, side * 0.99, 1.22, 0.162, 1.91, 0.068, 0.02);
    k.box(aluminium, side * 0.12, 0.78, 0.183, 0.06, 0.65, 0.08);
    block(k, frame, side * 2.25, 0, 0.08, 0.26, 2.78, 0.16);
  }
  k.box(lamp, 0, 2.73, 0.19, 4.34, 0.045, 0.23);
  board(k, tower, 0, 2.13, 2.94);
  board(k, floor, 3.78, 1.3, 2.46);
}

/** Glass at the outer edge, stopping where stairs or a bridge meet the deck. */
function rail(k: GeometryBuilder, x: number, z: number, width: number, turn = false) {
  k.at(x, upper, z, turn ? -Math.PI / 2 : 0, () => {
    k.box(glass, width / 2, 0.11, 0, width, 0.87, 0.05);
    k.box(aluminium, width / 2, 1, 0, width, 0.08, 0.1);
    const n = Math.ceil(width / 2.28);
    for (let i = 0; i <= n; i++) k.box(aluminium, (width * i) / n, 0, 0, 0.059, 1.04, 0.054);
    railing(k.world(0, 0, 0), k.world(width, 0, 0));
  });
}

function gallery(k: GeometryBuilder, left: number, right: number) {
  const x = (left + right) / 2,
    w = right - left;
  // Continuous dark frames and orange ceramic panels over both walks.
  const panes = fac(hex('#4b575c'), 0.71, 0.34, 3, 1.65, 3.23, 1.53, 2.96);
  // LG/F is a shopfront-height curtain wall under a deep slab. The typical
  // upper floor window pattern runs into its soffit by nearly half a metre.
  solid(k, x, lower, 13.2, w, 6.44, 1.6);
  k.box(panes, x, upper, 13.2, w, 3.21, 1.6, 'b');
  k.box(dark, x, lower, 13.2, w, upper - lower, 1.6, 't');
  const bays = Math.round(w / 1.65);
  const tint = paint('#38575e', 0.22, 0.25);
  for (let i = 0; i < bays; i++) {
    const centre = left + ((i + 0.5) * w) / bays;
    k.box(tint, centre, lower + 0.18, 12.38, w / bays - 0.08, 2.45, 0.045, 'tbsew');
  }
  k.box(aluminium, x, lower + 2.19, 12.34, w, 0.066, 0.035, 'tbsew');
  block(k, paving, x, upper - 0.45, 10.75, w, 0.45, 3.3);
  block(k, frame, x, upper + 2.8, 10.75, w, 0.4, 3.3);
  for (const y of [upper, upper + 3.2]) {
    block(k, terracotta, x, y - 0.49, 9.07, w, 0.68, 0.22);
    for (const up of [-0.26, -0.035]) k.box(joint, x, y + up, 8.957, w, 0.016, 0.015, 'tbsew');
    const count = Math.round(w / 1.09);
    for (let i = 1; i < count; i++) k.box(joint, left + (w * i) / count, y - 0.49, 8.957, 0.021, 0.68, 0.016, 'tbsew');
  }
  const n = Math.ceil(w / 7);
  for (let i = 0; i <= n; i++) {
    const post = left + 0.4 + ((w - 0.8) * i) / n;
    if ([-226.5, -190.5, -209.75, -198.25].some((opening) => Math.abs(opening - post) < 1.62)) continue;
    if ([-249, -213, -193.64].some((door) => Math.abs(post - door) < 2)) continue;
    for (const y of [lower, upper]) {
      block(k, frame, post, y, 9.49, 0.38, 2.8, 0.39);
      if (i < n) k.box(lamp, post + w / (2 * n), y + 2.72, 10.81, 1.82, 0.06, 0.15);
    }
  }
}

export function centennialEntrances(k: GeometryBuilder) {
  // Enclosed upper link over the podium garden. The side walls are
  // glazed between two bands of terracotta, as seen from the lawn.
  k.at(-209, 65.9, 9.1, Math.PI / 2, () => {
    block(k, terracotta, 0, 0, 0, 13.4, 1.28, 3.9);
    block(k, terracotta, 0, 2.85, 0, 13.4, 1.16, 3.9);
    block(k, paint('#466675', 0.2, 0.35), 0, 1.28, 0, 13.4, 1.57, 3.7);
    for (const side of [-1, 1]) {
      for (let x = -6.5; x <= 6.5; x += 1.3) k.box(frame, x, 1.28, side * 1.87, 0.065, 1.57, 0.06, 'tb');
      for (const y of [0.35, 0.72, 1.08, 3.21, 3.62]) k.box(joint, 0, y, side * 1.951, 13.4, 0.028, 0.012, 'tbew');
    }
  });
  gallery(k, -274, -208);
  gallery(k, -200, -152);
  for (const [x, tower] of [
    [-249, '鄭裕彤教學樓'],
    [-213, '逸夫教學樓'],
    [-193.64, '賽馬會教學樓'],
  ] as const) {
    for (const y of [lower, upper]) k.at(x, y, 12.4, Math.PI, () => entrance(k, tower, y === lower ? 'LG/F' : 'G/F'));
  }
  // A short detour over the forecourt leaves the lift lobby open to the sky.
  block(k, paving, -204, upper - 0.45, 7.85, 15, 0.45, 2.5);
  block(k, paving, -204, upper - 0.45, 9.54, 8, 0.45, 0.88);
  // Repeat the green lift light below the bridge where the upper one is hidden.
  const green: Style = { mat: 'neon', c: hex('#54ffd0'), a: [0, 0, 6, 0] };
  k.box(green, -204, upper - 0.36, 6.58, 1.6, 0.26, 0.06);
  k.box(green, -204, lower + 2.31, 10.24, 1.6, 0.21, 0.06);
  for (const x of [-205.52, -204, -202.48]) k.box(aluminium, x, lower, 10.25, 0.07, 2.23, 0.08);
  k.box(frame, -204, lower + 2.2, 10.25, 3.15, 0.09, 0.08);
  rail(k, -211.5, 6.68, 15);
  rail(k, -208, 9.89, 8);
  for (const x of [-211.42, -196.58]) rail(k, x, 6.68, 2.5, true);
  // The two flights run beside the lower walk, never across the route to the lift.
  for (const [top, dir] of [
    [-228, -1],
    [-189, 1],
  ]) {
    k.at(top, upper, 7.85, (dir * Math.PI) / 2, () => {
      approach(k, 0, 2.5, 8, false, { landing: 0, paving: lower });
      const foot = lower - upper;
      for (const x of [-1.305, 1.305]) {
        k.sheet(glass, [x, 0.09, 0], [x, 0.94, 0], [x, foot + 0.94, 8], [x, foot + 0.09, 8]);
      }
    });
    block(k, terracotta, top - dir * 1.5, lower, 7.85, 3, upper - lower, 2.5);
    rail(k, Math.min(top, top - dir * 3), 6.68, 3);
    rail(k, top - dir * 2.91, 6.68, 2.5, true);
  }
  for (const [a, b] of [
    [-274, -228],
    [-225, -211.5],
    [-196.5, -192],
    [-189, -152],
  ])
    rail(k, a, 9.18, b - a);
  for (const x of [-273.92, -152.08]) rail(k, x, 9.18, 3.22, true);
  for (const x of [-207.99, -200.01]) rail(k, x, 9.98, 2.42, true);
}
