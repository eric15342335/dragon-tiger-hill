/**
 * The two public levels on HKU Estates routes 2 and 3. The lobbies in HKU's
 * podium plan make a triangle. Keep their west-to-east order along the
 * game's straight glass frontage. The garden above is a third level.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { railing, solid } from '../colliders';
import { paint } from './arch';
import { approach } from './campus-hillside';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const lower = 58.07,
  upper = 61.3;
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
  solid(k, x, lower, 63.2, w, 6.44, 1.6);
  k.box(panes, x, upper, 63.2, w, 3.21, 1.6, 'b');
  k.box(dark, x, lower, 63.2, w, upper - lower, 1.6, 't');
  const bays = Math.round(w / 1.65);
  const tint = paint('#38575e', 0.22, 0.25);
  for (let i = 0; i < bays; i++) {
    const centre = left + ((i + 0.5) * w) / bays;
    k.box(tint, centre, lower + 0.18, 62.38, w / bays - 0.08, 2.45, 0.045, 'tbsew');
  }
  k.box(aluminium, x, lower + 2.19, 62.34, w, 0.066, 0.035, 'tbsew');
  block(k, paving, x, upper - 0.45, 60.75, w, 0.45, 3.3);
  block(k, frame, x, upper + 2.8, 60.75, w, 0.4, 3.3);
  for (const y of [upper, upper + 3.2]) {
    block(k, terracotta, x, y - 0.49, 59.07, w, 0.68, 0.22);
    for (const up of [-0.26, -0.035]) k.box(joint, x, y + up, 58.957, w, 0.016, 0.015, 'tbsew');
    const count = Math.round(w / 1.09);
    for (let i = 1; i < count; i++) k.box(joint, left + (w * i) / count, y - 0.49, 58.957, 0.021, 0.68, 0.016, 'tbsew');
  }
  const n = Math.ceil(w / 7);
  for (let i = 0; i <= n; i++) {
    const post = left + 0.4 + ((w - 0.8) * i) / n;
    if ([-226.5, -190.5, -209.75, -198.25].some((opening) => Math.abs(opening - post) < 1.62)) continue;
    for (const y of [lower, upper]) {
      block(k, frame, post, y, 59.49, 0.38, 2.8, 0.39);
      if (i < n) k.box(lamp, post + w / (2 * n), y + 2.72, 60.81, 1.82, 0.06, 0.15);
    }
  }
}

export function centennialEntrances(k: GeometryBuilder) {
  gallery(k, -274, -208);
  gallery(k, -200, -152);
  for (const [x, tower] of [
    [-262, '鄭裕彤教學樓'],
    [-213, '逸夫教學樓'],
    [-164, '賽馬會教學樓'],
  ] as const) {
    for (const y of [lower, upper]) k.at(x, y, 62.4, Math.PI, () => entrance(k, tower, y === lower ? 'LG/F' : 'G/F'));
  }
  // A short detour over the forecourt leaves the lift lobby open to the sky.
  block(k, paving, -204, upper - 0.45, 57.85, 15, 0.45, 2.5);
  block(k, paving, -204, upper - 0.45, 59.54, 8, 0.45, 0.88);
  // Repeat the green lift light below the bridge where the upper one is hidden.
  const green: Style = { mat: 'neon', c: hex('#54ffd0'), a: [0, 0, 6, 0] };
  k.box(green, -204, upper - 0.36, 56.58, 1.6, 0.26, 0.06);
  k.box(green, -204, lower + 2.31, 60.24, 1.6, 0.21, 0.06);
  for (const x of [-205.52, -204, -202.48]) k.box(aluminium, x, lower, 60.25, 0.07, 2.23, 0.08);
  k.box(frame, -204, lower + 2.2, 60.25, 3.15, 0.09, 0.08);
  rail(k, -211.5, 56.68, 15);
  rail(k, -208, 59.89, 8);
  for (const x of [-211.42, -196.58]) rail(k, x, 56.68, 2.5, true);
  // The two flights run beside the lower walk, never across the route to the lift.
  for (const [top, dir] of [
    [-228, -1],
    [-189, 1],
  ]) {
    k.at(top, upper, 57.85, (dir * Math.PI) / 2, () => {
      approach(k, 0, 2.5, 8, false, { landing: 0, paving: lower });
      const foot = lower - upper;
      for (const x of [-1.305, 1.305]) {
        k.sheet(glass, [x, 0.09, 0], [x, 0.94, 0], [x, foot + 0.94, 8], [x, foot + 0.09, 8]);
      }
    });
    block(k, terracotta, top - dir * 1.5, lower, 57.85, 3, upper - lower, 2.5);
    rail(k, Math.min(top, top - dir * 3), 56.68, 3);
    rail(k, top - dir * 2.91, 56.68, 2.5, true);
  }
  for (const [a, b] of [
    [-274, -228],
    [-225, -211.5],
    [-196.5, -192],
    [-189, -152],
  ])
    rail(k, a, 59.18, b - a);
  for (const x of [-273.92, -152.08]) rail(k, x, 59.18, 3.22, true);
  for (const x of [-207.99, -200.01]) rail(k, x, 59.98, 2.42, true);
}
