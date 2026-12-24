/** Kerbside fittings share the street's prop batches and the walking map's colliders. */
import { CylinderGeometry, LatheGeometry, Matrix4, Vector2 } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { clearance } from '../../logic/footprint';
import { IRON, paint } from '../buildings/arch';
import { boxes, posts, roundPost, solid } from '../colliders';
import { KERB, road, roadsNear, verge, type Road } from '../layout';

const orange = paint('#f06819');
const green = paint('#227565', 0.45, 0.35);
const silver = paint('#a4ada8', 0.4, 0.58);
const cream = paint('#f0e9cc');
const yellow = paint('#e4ae33');
const turned = (path: number[][], segments = 8) =>
  new LatheGeometry(
    path.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
const bin = turned(
  [
    [0.245, 0],
    [0.29, 0.65],
    [0.3, 0.68],
    [0.3, 0.89],
    [0.25, 0.98],
    [0.16, 1.02],
    [0, 1.02],
  ],
  8,
);
const hydrant = turned([
  [0.2, 0],
  [0.2, 0.09],
  [0.13, 0.13],
  [0.13, 0.65],
  [0.17, 0.695],
  [0.115, 0.78],
  [0, 0.78],
]);
const outlet = new CylinderGeometry(0.09, 0.09, 0.49, 8);

function litterBin(k: GeometryBuilder) {
  k.add(orange, bin);
  // The slot and the reflective band face along the pavement.
  k.box(IRON, 0, 0.716, 0, 0.59, 0.13, 0.26);
  k.box(cream, 0, 0.56, 0, 0.56, 0.05, 0.23);
  roundPost(k, 0, 0, 0, 0.29, 1.02);
}

function firePlug(k: GeometryBuilder) {
  const red = paint('#c72d24', 0.5, 0.2);
  k.add(red, hydrant);
  k.add(red, outlet, new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.48, 0));
  for (const s of [-1, 1]) k.box(IRON, s * 0.25, 0.426, 0, 0.056, 0.108, 0.108);
  k.box(red, 0, 0.775, 0, 0.11, 0.075, 0.11);
  roundPost(k, 0, 0, 0, 0.18, 0.85);
}

const flag = new CylinderGeometry(0.31, 0.31, 0.09, 12);
function shelter(k: GeometryBuilder) {
  for (const x of [-1.85, 1.85]) {
    k.box(green, x, 0, -0.42, 0.12, 2.6, 0.13);
    roundPost(k, x, 0, -0.42, 0.07, 2.6, true);
    k.box(green, x, 2.47, 0, 0.12, 0.14, 1.55);
  }
  k.box(green, 0, 2.6, 0, 4.8, 0.17, 1.75);
  solid(k, 0, 2.6, 0, 4.8, 0.17, 1.75);
  k.box(cream, 0, 2.67, 0, 4.82, 0.046, 1.78);
  k.box(silver, 0, 0.43, -0.25, 2.6, 0.07, 0.42);
  for (const x of [-1, 1]) k.box(green, x, 0, -0.25, 0.12, 0.43, 0.41);
  solid(k, 0, 0, -0.25, 2.6, 0.5, 0.42);
  k.at(2.9, 0, 0.22, 0, () => {
    k.box(green, 0, 0, 0, 0.09, 2.7, 0.09);
    roundPost(k, 0, 0, 0, 0.065, 2.7, true);
    // Double-sided stop flag, timetable frame and route bands.
    k.add(orange, flag, new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 2.85, 0));
    k.box(cream, 0, 2.77, 0, 0.13, 0.16, 0.43);
    k.box(green, 0, 1.2, 0, 0.11, 1.12, 0.53);
    k.box(cream, 0, 1.25, 0, 0.15, 1.02, 0.46);
    for (const y of [1.45, 1.8, 2.15]) k.box(yellow, 0, y, 0, 0.18, 0.1, 0.42);
  });
}

function mark(k: GeometryBuilder, st: Style, x: number, z: number, y: number, w: number, d: number) {
  k.quad(
    st,
    [x - w / 2, y, z + d / 2],
    [x + w / 2, y, z + d / 2],
    [x + w / 2, y, z - d / 2],
    [x - w / 2, y, z - d / 2],
  );
}

/** In local crossing coordinates: a strip of warning tiles and ribs pointing across the street. */
export function tactile(k: GeometryBuilder, x: number) {
  mark(k, yellow, x, 0, KERB + 0.02, 0.68, 2.64);
  for (let i = -4; i <= 4; i++) mark(k, cream, x, i * 0.29, KERB + 0.036, 0.54, 0.059);
}

function grate(k: GeometryBuilder) {
  mark(k, IRON, 0, 0, 0.02, 0.7, 0.43);
  for (let i = -3; i <= 3; i++) mark(k, silver, i * 0.09, 0, 0.036, 0.036, 0.37);
}

// A shelter needs a break in both the rails and the lamp/tram posts. Check its full span, including the flag.
function vacant(x: number, y: number, z: number, reach: number) {
  return (
    !posts.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + reach) &&
    !boxes.some(
      (b) =>
        b.y + b.hy > y + 0.02 &&
        b.y - b.hy < y + 3.2 &&
        Math.abs(b.x - x) < b.hx + b.hz + reach &&
        Math.abs(b.z - z) < b.hx + b.hz + reach &&
        clearance({ ...b, w: 2 * b.hx, d: 2 * b.hz }, x, z) < reach,
    )
  );
}

/** Only on the flat streets. Keep the tram depot throat, side roads and crossing approaches clear. */
function site(k: GeometryBuilder, r: Road, i: number, s: number, draw: (k: GeometryBuilder) => void) {
  const off = s * (r.hw + 0.92);
  const x = r.x[i] - r.tz[i] * off,
    z = r.z[i] + r.tx[i] * off,
    y = r.y[i] + KERB;
  if (r.tram && s < 0 && x > -347 && x < -309) return false;
  if (r.id === 'QRW' && Math.abs(x - 60) < 14) return false;
  if (
    roadsNear(x, z, 22).some((n) => n.road !== r && n.d < verge(n.road) + 8) ||
    roadsNear(x, z, 16, true).some((n) => n.d < n.road.hw + 4 && n.y < y + 4)
  )
    return false;
  if (draw === shelter) {
    for (let a = -3; a <= 3; a++) if (!vacant(x + a * r.tx[i], y, z + a * r.tz[i], 1.1)) return false;
  } else if (!vacant(x, y, z, 0.44)) return false;
  const angle = Math.atan2(r.tz[i] * s, -r.tx[i] * s);
  k.at(x, y, z, angle, () => {
    draw(k);
    k.at(0, -KERB, 1.76, 0, () => grate(k));
  });
  return true;
}

export function buildFurniture(k: GeometryBuilder) {
  for (const id of ['DVR', 'QRW', 'CRW', 'THI']) {
    const r = road(id);
    for (const s of id === 'CRW' ? [1] : [-1, 1]) {
      if (id === 'DVR' || id === 'QRW') {
        for (let start = 48 + s * 13; start < r.n - 45; start += 164) {
          for (let i = start; i < start + 36; i++) if (site(k, r, i, s, shelter)) break;
        }
      }
      for (let i = 21 + 6 * s; i < r.n - 12; i += 54) {
        site(k, r, i, s, i % 4 === 3 ? litterBin : firePlug);
      }
    }
  }
}
