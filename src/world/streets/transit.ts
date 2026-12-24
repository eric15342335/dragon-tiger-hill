/** Street landmarks follow the survey used by kerbs and traffic. */
import { CatmullRomCurve3, CylinderGeometry, Matrix4, Vector3 } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style, type V3 } from '../../core/geometry/geometry-builder';
import { railing, roundPost, solid } from '../colliders';
import { KERB, road, roadsNear, type Road } from '../layout';

const concrete: Style = { mat: 'concrete', c: hex('#bdbaae') };
const steel: Style = { mat: 'prop', c: hex('#4b5555'), a: [0.35, 0.7, 0, 0] };
const turquoise: Style = { mat: 'prop', c: hex('#33796e'), a: [0.5, 0.4, 0, 0] };

/** The elevated road above Connaught Road West. Piers stay clear of side streets and the Hill Road ramp. */
export function routeFour(k: GeometryBuilder) {
  const r = road('CRW');
  const base = r.y[0],
    soffit = base + 9.8,
    z = r.z[0];
  const width = r.len + 60;
  k.box(concrete, 0, soffit, z, width, 1.4, 12.8);
  k.box(concrete, 0, soffit + 1.4, z, width, 0.45, 15.2);
  k.box(steel, 0, soffit + 1.85, z, width, 0.1, 14.4);
  solid(k, 0, soffit, z, width, 1.95, 15.2);
  for (const s of [-1, 1]) {
    k.box(concrete, 0, soffit + 1.85, z + s * 7.4, width, 1.1, 0.4);
    k.box(steel, 0, soffit + 2.95, z + s * 7.4, width, 0.14, 0.3);
  }
  const shaft = new CylinderGeometry(0.75, 0.75, 8.2, 10);
  const capital = new CylinderGeometry(1.8, 0.75, 1.4, 10);
  for (let x = -448; x <= 448; x += 32) {
    if (roadsNear(x, z, 20).some((n) => n.road !== r && n.d < n.road.hw + 12) || roadsNear(x, z, 17, true).length)
      continue;
    k.at(x, base, z, 0, () => {
      k.box(concrete, 0, -0.3, 0, 5, 0.55, 1.8);
      solid(k, 0, -0.3, 0, 5, 0.55, 1.8);
      k.add(concrete, shaft, new Matrix4().makeTranslation(0, 4.35, 0));
      k.add(concrete, capital, new Matrix4().makeTranslation(0, 9.1, 0));
      roundPost(k, 0, 0.25, 0, 0.75, 9.55);
      k.box(concrete, 0, 9.4, 0, 3.8, 0.4, 7.6);
      for (const s of [-1, 1]) k.box(turquoise, s * 0.76, 0.25, 0, 0.09, 9.2, 0.17);
    });
  }
}
const raised = ([x, y, z]: V3): V3 => [x, y + 0.04, z];
function wire(k: GeometryBuilder, a: V3, b: V3) {
  k.sheet(steel, a, b, raised(b), raised(a));
}

function siding(k: GeometryBuilder, points: number[][]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
  const n = 48;
  const track = Array.from({ length: n + 1 }, (_, i) => {
    const v = curve.getPointAt(i / n),
      t = curve.getTangentAt(i / n);
    // The yard is level with the pavement, above the rails on the main line.
    const y = 4.4 + KERB * Math.min(1, Math.max(0, (-v.z - 255) / 3));
    return (offset: number, height: number): V3 => [v.x - t.z * offset, y + height, v.z + t.x * offset];
  });
  for (const [i, a] of track.entries()) {
    const b = track.at(i + 1);
    if (!b) break;
    for (const s of [-1, 1]) {
      const d = s * 0.53;
      k.quad(steel, a(d - 0.055, 0.051), a(d + 0.055, 0.051), b(d + 0.055, 0.051), b(d - 0.055, 0.051));
    }
    wire(k, a(0, 5.65), b(0, 5.65));
  }
}

/** The main line bends with Des Voeux Road West. Depot tracks branch north and fan out to the east. */
export function tramway(k: GeometryBuilder) {
  const r = road('DVR');
  const at = (i: number, offset: number, dy: number): V3 => [
    r.x[i] - r.tz[i] * offset,
    r.y[i] + dy,
    r.z[i] + r.tx[i] * offset,
  ];
  for (let i = 0; i < r.n - 1; i += 4) {
    for (const lane of [-1.5, 1.5]) wire(k, at(i, lane, 5.65), at(Math.min(r.n - 1, i + 4), lane, 5.65));
  }
  for (let i = 10; i < r.n - 8; i += 16) {
    if (roadsNear(r.x[i], r.z[i], 18).some((n) => n.road !== r && n.d < n.road.hw + 5)) continue;
    if (r.x[i] > -344 && r.x[i] < -312) continue;
    for (const s of [-1, 1]) {
      const off = s * (r.hw + 1.5);
      const [x, y, z] = at(i, off, KERB);
      k.box(steel, x, y, z, 0.095, 6.25, 0.095);
      roundPost(k, x, y, z, 0.055, 6.25, true);
      wire(k, at(i, off, 6.3), at(i, 0, 5.65));
    }
  }
  k.box(concrete, -299, 3, -278.7, 108, 1.56, 28.6);
  solid(k, -299, 3, -278.7, 108, 1.56, 28.6);
  k.box(turquoise, -266, 10.7, -280, 40, 0.55, 24);
  for (const x of [-285, -266, -247])
    for (const z of [-291, -269]) {
      k.box(steel, x, 4.56, z, 0.35, 6.14, 0.35);
      solid(k, x, 4.56, z, 0.35, 6.14, 0.35);
    }
  // The shallow approach lifts both rails to kerb height before they reach the pavement.
  k.quad(concrete, [-343, 4.435, -255], [-318, 4.435, -255], [-318, 4.595, -258], [-343, 4.595, -258]);
  k.box(concrete, -330.5, 4.4, -258.5, 25, 0.195, 1);
  siding(k, [
    [-302, -251.5],
    [-318, -253],
    [-329, -264],
    [-319, -275],
    [-294, -276],
    [-248, -276],
  ]);
  siding(k, [
    [-311, -248.5],
    [-328, -251],
    [-337, -264],
    [-325, -283],
    [-294, -284],
    [-248, -284],
  ]);
}

/** Centre Street has two separate climbs. Leave the Third Street landing open end to end. */
export function escalators(k: GeometryBuilder) {
  const r = road('CEN');
  for (let i = 0; i < r.n - 1; i++) if (r.z[i] > -189 && r.y[i + 1] - r.y[i] > 0.18) flight(k, r, i);
}

function flight(k: GeometryBuilder, r: Road, i: number) {
  const rise = r.y[i + 1] - r.y[i],
    count = Math.ceil(rise / 0.17);
  const at = (t: number, x: number, h: number): V3 => [
    r.x[i] + (r.x[i + 1] - r.x[i]) * t + x,
    r.y[i] + rise * t + h,
    r.z[i] + (r.z[i + 1] - r.z[i]) * t,
  ];
  // The underlying street surface remains a continuous walking ramp below each tread.
  for (let j = 0; j < count; j++) {
    const [x, y, z] = at((j + 0.5) / count, 0, 0.035 + rise / (2 * count));
    const depth = (r.z[i + 1] - r.z[i]) / count;
    k.box(concrete, x - 1.65, y - 0.32, z, 5.5, 0.32, depth, 'b');
    k.box(steel, x + 2.35, y - 0.32, z, 2.45, 0.32, depth, 'b');
    const lip = z - depth / 2,
      top = y + 0.018;
    k.quad(
      { mat: 'prop', c: hex('#e2af2d') },
      [x + 1.19, top, lip + 0.05],
      [x + 3.5, top, lip + 0.05],
      [x + 3.5, top, lip],
      [x + 1.19, top, lip],
    );
  }
  const start = i === 0 || r.y[i] - r.y[i - 1] < 0.18;
  const end = i + 2 === r.n || r.y[i + 2] - r.y[i + 1] < 0.18;
  for (const x of [1.07, 3.61]) {
    railing(at(0, x, 0), at(1, x, 0), 0.2);
    k.sheet(turquoise, at(0, x, 0.05), at(1, x, 0.05), at(1, x, 1.07), at(0, x, 1.07));
    k.sheet(steel, at(0, x - 0.07, 1.08), at(1, x - 0.07, 1.08), at(1, x + 0.07, 1.08), at(0, x + 0.07, 1.08));
  }
  // A shallow barrel vault on red transverse ribs.
  const rib: Style = { mat: 'prop', c: hex('#944d3b') };
  const roof: Style = { mat: 'prop', c: hex('#bdc8c6') };
  const support = (t: number) => {
    const [x, y, z] = at(t, 3.61, 0);
    k.box(steel, x, y, z, 0.16, 3.2, 0.16);
  };
  if (start || i % 3 === 0) support(0);
  if (end) support(1);
  const profile = [2.94, 3.32, 3.44, 3.32, 2.94];
  for (let q = 0; q < 4; q++) {
    const x = 0.5 + q * 0.92,
      h = profile[q],
      y = profile[q + 1];
    k.sheet(roof, at(0, x, h), at(1, x, h), at(1, x + 0.92, y), at(0, x + 0.92, y));
    for (const t of end ? [0, 1] : [0])
      k.sheet(rib, at(t, x, h), at(t, x + 0.92, y), at(t, x + 0.92, y - 0.14), at(t, x, h - 0.14));
  }
}
