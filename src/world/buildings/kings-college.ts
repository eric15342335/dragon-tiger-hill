/**
 * King's College 英皇書院. Bonham Road is on +Z, Western Street on +X.
 * The AMO's DM101 describes the three original wings and the replacement of
 * the clock tower. Use today's school entrance and the photographed garden
 * arcade (references/files/kings-college) for the bays, colours and mouldings.
 */
import { CylinderGeometry, IcosahedronGeometry, Matrix4, TorusGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { barrier, roundPost, solid, triFan, triQuad } from '../colliders';
import { arcade, BRICK, column, CONCRETE, IRON, move, paint, PLASTER, STONE } from './arch';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const wood = paint('#792d29');
const rail = paint('#79423a', 0.58, 0.5);
const recess = paint('#351c1b');
const glass = paint('#22353c', 0.22, 0.38);
const lintel = paint('#8d4437');
const court = paint('#547f75');
const shrub = new IcosahedronGeometry(1);
const leaf = [paint('#415e23'), paint('#5a802f'), paint('#31663a')];

function block(
  k: GeometryBuilder,
  style: Style,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
) {
  const x = (x0 + x1) / 2;
  const z = (z0 + z1) / 2;
  k.box(style, x, y0, z, x1 - x0, y1 - y0, z1 - z0, y0 < 0 ? 'b' : '');
  solid(k, x, y0, z, x1 - x0, y1 - y0, z1 - z0);
}

const arc = (i: number, r: number, z: number): V3 => [
  Math.cos((i * Math.PI) / 12) * r,
  3.21 + Math.sin((i * Math.PI) / 12) * r,
  z,
];
const hood = (a: number, r: number): V3 => [
  r * Math.cos((a * Math.PI) / 10),
  12.03 + 0.5 * r * Math.sin((a * Math.PI) / 10),
  0.19,
];
const circle = (i: number, r: number): V3 => [r * Math.sin((i * Math.PI) / 10), 0, r * Math.cos((i * Math.PI) / 10)];

/** The small white glazing bars sit on the same sash even around the curve. */
function windowBay(k: GeometryBuilder, x: number, y: number, z: number, seed: number, w = 1.32, h = 2.06) {
  const pane = fac([0.89, 0.9, 0.88], seed, 0.34, 3, w, h, w - 0.12, h - 0.19);
  const l = x - w / 2,
    r = x + w / 2;
  k.quad(pane, [l, y, z + 0.03], [r, y, z + 0.03], [r, y + h, z + 0.03], [l, y + h, z + 0.03], [0, 0, w, h]);
  k.quad(
    PLASTER,
    [x - 0.035, y, z + 0.06],
    [x + 0.035, y, z + 0.06],
    [x + 0.035, y + h, z + 0.06],
    [x - 0.035, y + h, z + 0.06],
  );
  for (let i = 1; i < 4; i++) {
    const y0 = y + (h * i) / 4;
    k.quad(PLASTER, [l, y0, z + 0.05], [r, y0, z + 0.05], [r, y0 + 0.035, z + 0.05], [l, y0 + 0.035, z + 0.05]);
  }
  k.box(PLASTER, x, y - 0.11, z + 0.05, w + 0.15, 0.12, 0.24, 'new');
}

function wings(k: GeometryBuilder) {
  // The street drops nine metres down the side of the school. The stone
  // retaining base continues under the north and east classrooms.
  for (const [x0, x1, z0, z1] of [
    [-19, -13.6, -16.3, 6.4],
    [-13.6, 8.1, -16.3, -11],
    [8.1, 15.5, -16.3, 6.4],
    [-19, -12, 6.4, 13.8],
    [5, 8.1, 6.4, 13.8],
  ]) {
    block(k, STONE, x0, x1, z0, z1, -12, 0.4);
    block(k, BRICK, x0, x1, z0, z1, 0.4, 16);
    block(k, CONCRETE, x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, 16, 16.28);
  }
  // Faces in the local XY plane. The north wing has a basement level
  // exposed by the fall to the lower street.
  for (const [x, z, a, w, bays] of [
    [15.5, -4.95, 1, 22.7, 8],
    [-1.75, -16.3, 2, 34.5, 12],
    [-19, -1.25, -1, 30.1, 10],
    [-15.5, 13.8, 0, 7, 2],
    [6.55, 13.8, 0, 3.1, 1],
    [-2.75, -11, 0, 21.7, 8],
    [8.1, -2.3, -1, 17.4, 6],
    [-13.6, -2.3, 1, 17.4, 6],
  ])
    k.at(x, 0, z, (a * Math.PI) / 2, () => {
      const span = w / bays;
      if (x === 15.5) {
        // Western Street falls away enough for another classroom floor
        // on the downhill six bays. The uphill end stays behind the bank.
        const length = 6 * span;
        const mid = (w - length) / 2;
        k.box(BRICK, mid, -4.18, 0, length, 4.58, 0.18, 'n');
        k.box(lintel, mid, -4.23, 0.04, length, 0.19, 0.23, 'n');
        for (let i = 0; i < 6; i++) windowBay(k, w / 2 - (i + 0.5) * span, -3.2, 0.09, i + 12, 1.32, 2.3);
        for (const i of [1, 3, 4, 6]) {
          const cx = -w / 2 + (i + 0.5) * span;
          const level = i % 2 ? 5.02 : 8.77;
          k.box(CONCRETE, cx, level, 0.21, 0.99, 0.52, 0.44, 'n');
          for (let j = 0; j < 4; j++) k.box(IRON, cx - 0.08, level + 0.08 + j * 0.11, 0.44, 0.71, 0.046, 0.04, 'n');
          solid(k, cx, level, 0.21, 0.99, 0.52, 0.44);
        }
        for (const y of [-3.98, 0.34]) k.box(PLASTER, mid, y, 0.11, length, 0.12, 0.18, 'n');
      }
      if (a === 2) {
        k.box(BRICK, 0, -4.18, 0, w, 4.58, 0.18, 'n');
        for (let i = 0; i < bays; i++) windowBay(k, -w / 2 + (i + 0.5) * span, -3.2, 0.09, i + 1, 1.28, 2.3);
      }
      for (let i = 0; i < bays; i++) {
        const cx = -w / 2 + (i + 0.5) * span;
        for (let j = 0; j < 4; j++) windowBay(k, cx, 1.87 + 3.75 * j, 0, 2.68 + i * 0.68 + j * 0.14);
      }
      for (const y of [4.46, 8.21, 11.96]) k.box(lintel, 0, y, 0, w, 0.11, 0.18, 'n');
      k.box(PLASTER, 0, 15.62, 0, w, 0.21, 0.38, 'n');
      k.box(lintel, 0, 15.83, 0.06, w + 0.14, 0.17, 0.5, 'n');
      // Rusticated corners on the outward faces, cut back from the edges
      // of the inner courtyard so the courses on adjacent wings don't overlap.
      if (x > -14 && x < 9 && z > -12 && z < 7) return;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 20; i++)
          k.box(lintel, side * (w / 2 - 0.29), 0.65 + i * 0.75, 0.04, 0.57, 0.4, 0.11, 'new');
      }
    });
}

/** Double leaf mahogany door with a half-round fanlight and radial bars. */
function entrance(k: GeometryBuilder) {
  k.box(recess, 0, 0.48, 0.035, 2.52, 2.65, 0.09, 'n');
  for (const side of [-1, 1]) {
    k.box(wood, 0.6 * side, 0.5, 0.1, 1.15, 2.53, 0.08, 'n');
    for (const y of [0.74, 1.85]) {
      k.box(recess, 0.6 * side, y, 0.16, 0.86, 0.95, 0.06, 'n');
      k.box(wood, 0.6 * side, y + 0.055, 0.19, 0.76, 0.84, 0.045, 'n');
    }
    k.box(paint('#c2a15e', 0.36, 0.7), side * 0.16, 1.49, 0.24, 0.055, 0.36, 0.075);
    k.box(PLASTER, side * 1.32, 0.48, 0.08, 0.16, 2.69, 0.27, 'n');
  }
  k.box(PLASTER, 0, 3.05, 0.08, 2.95, 0.16, 0.4, 'n');
  for (let i = 0; i < 12; i++) {
    k.quad(glass, arc(i, 1.22, 0.12), arc(i + 1, 1.22, 0.12), arc(0, 0, 0.12), arc(0, 0, 0.12));
    k.quad(PLASTER, arc(i, 1.4, 0.16), arc(i + 1, 1.4, 0.16), arc(i + 1, 1.22, 0.16), arc(i, 1.22, 0.16));
    if (i % 2 === 1)
      k.quad(
        wood,
        arc(i - 0.09, 1.22, 0.15),
        arc(i + 0.09, 1.22, 0.15),
        arc(i + 0.09, 0.02, 0.15),
        arc(i - 0.09, 0.02, 0.15),
      );
  }
  k.box(PLASTER, 0, 4.25, 0.1, 0.23, 0.38, 0.29);
}

/** Three tangent doorway bays under one continuous quarter-round portico. */
function portico(k: GeometryBuilder) {
  // The public footway falls sharply towards Western Street. Continue the
  // middle bay out to the level part of the Bonham Road pavement.
  block(k, STONE, 9.6, 17.8, 12.4, 17.5, -2.4, 0.04);
  // Leave the centre of the landing open. The railing guards the fall
  // down Western Street alongside the lower windows.
  for (let i = 0; i <= 12; i++) k.box(IRON, 17.67, 0.04, 12.54 + i * 0.2, 0.05, 1.03, 0.05, 'tb');
  for (const y of [0.21, 1.06]) k.box(IRON, 17.67, y, 13.74, 0.08, 0.065, 2.47);
  solid(k, 17.67, 0.04, 13.74, 0.1, 1.08, 2.47);
  block(k, STONE, 17.8, 18.14, 12.4, 17.5, -2.4, -0.12);
  k.at(8.1, 0, 6.4, 0, () => {
    const radius = 7.4;
    const step = Math.PI / 24;
    const point = (i: number, r: number, y: number): V3 => [r * Math.sin(i * step), y, r * Math.cos(i * step)];
    const stoneCourse = (s: Style, r: number, y: number, h: number, inner: number, soffit = false) => {
      for (let i = 0; i < 12; i++) {
        const a = point(i, r, y),
          b = point(i + 1, r, y),
          c = point(i + 1, r, y + h),
          d = point(i, r, y + h);
        const e = point(i + 1, inner, y + h),
          f = point(i, inner, y + h);
        k.quad(s, a, b, c, d, [i * r * step, 0, (i + 1) * r * step, h]);
        k.quad(s, d, c, e, f);
        if (inner) triQuad(k.world(...d), k.world(...c), k.world(...e), k.world(...f));
        else triFan([k.world(...d), k.world(...c), k.world(...f)]);
        if (soffit) k.quad(s, b, a, point(i, inner, y), point(i + 1, inner, y));
        if (h > 1) barrier(k.world(...point(i, r - 0.1, y)), k.world(...point(i + 1, r - 0.1, y)), 0, h, 0.2);
      }
      // Close the straight ends where the canopy and landing project
      // beyond the line of the buildings.
      for (const i of [0, 12]) {
        const r0 = y < 0 ? radius : Math.max(radius, inner);
        if (r0 >= r) continue;
        const l = i ? r : r0,
          t = i ? r0 : r;
        k.quad(s, point(i, l, y), point(i, t, y), point(i, t, y + h), point(i, l, y + h));
        if (h > 1) barrier(k.world(...point(i, l, y)), k.world(...point(i, t, y)), 0, h, 0.16);
      }
    };
    stoneCourse(STONE, 10.45, -12, 12.16, 10.12);
    stoneCourse(STONE, 10.12, 0.16, 0.16, 9.79);
    stoneCourse(STONE, 9.79, 0.32, 0.16, 0);
    for (let j = 0; j < 3; j++) {
      const a = point(j * 4, radius, 0.48),
        b = point(j * 4 + 4, radius, 0.48);
      k.quad(BRICK, a, b, point(j * 4 + 4, radius, 16), point(j * 4, radius, 16), [0, 0, 3.83, 15.52]);
      barrier(k.world(...a), k.world(...b), 0, 15.52, 0.16);
      k.at(0, 0, 0, step * (2 + j * 4), () =>
        k.at(0, 0, radius * Math.cos(step * 2), 0, () => {
          entrance(k);
          for (const [i, y] of [6.22, 9.58, 13.12].entries()) windowBay(k, 0, y, 0, 6.3 + i + j * 1.9, 1.64, 2.12);
          // Alternating segmental and triangular pediments.
          for (const x of [-0.93, 0.93]) k.box(PLASTER, x, 9.52, 0.08, 0.19, 2.5, 0.22, 'n');
          k.box(PLASTER, 0, 11.87, 0.11, 2.4, 0.16, 0.46, 'n');
          if (j === 1) {
            k.quad(PLASTER, [-1.2, 12.03, 0.12], [1.2, 12.03, 0.12], [0, 12.68, 0.12], [0, 12.68, 0.12]);
            k.quad(lintel, [-0.8, 12.1, 0.13], [0.8, 12.1, 0.13], [0, 12.52, 0.13], [0, 12.52, 0.13]);
          } else {
            for (let i = 0; i < 10; i++) {
              k.quad(PLASTER, hood(i, 1.13), hood(i + 1, 1.13), hood(i + 1, 0.84), hood(i, 0.84));
            }
          }
        }),
      );
    }
    for (const a of [0.82, 4.28, 7.72, 11.18])
      k.at(0, 0, 0, step * a, () => {
        for (const x of [-0.43, 0.43]) column(k, x, 0.48, 8.99, 4.16, 0.28);
      });
    stoneCourse(PLASTER, 9.72, 4.64, 0.21, 7, true);
    stoneCourse(PLASTER, 9.59, 4.85, 1.02, 7);
    stoneCourse(PLASTER, 9.91, 5.87, 0.22, 7, true);
    stoneCourse(PLASTER, 7.47, 15.76, 0.24, 7, true);
    stoneCourse(CONCRETE, 7.62, 16, 0.28, 0, true);
    const sign = HORIZONTAL.findIndex((s) => s.zh === "KING'S COLLEGE" || s.zh === '英皇書院');
    if (sign >= 0) {
      const [u, v, U, V] = signUV('h', sign);
      const cut = (i: number) => u + ((U - u) * (i - 3)) / 6;
      for (let i = 3; i < 9; i++)
        k.quad(
          { mat: 'sign', a: [0, 0, 0.45, 0] },
          point(i, 9.61, 4.87),
          point(i + 1, 9.61, 4.87),
          point(i + 1, 9.61, 5.85),
          point(i, 9.61, 5.85),
          [cut(i), v, cut(i + 1), V],
        );
    }
  });
}

/** Eight arches on the garden side, then two open galleries. An open bay
 * right of centre leads through to the sports court. */
function gardenWing(k: GeometryBuilder) {
  const bay = 17 / 8;
  const center = -12 + 4.5 * bay;
  block(k, CONCRETE, -12, 5, 6.4, 17.12, -12, 0.9);
  block(k, BRICK, -12, center - 0.78, 6.4, 8.7, 0.9, 4.46);
  block(k, BRICK, center + 0.78, 5, 6.4, 8.7, 0.9, 4.46);
  block(k, BRICK, center - 0.78, center + 0.78, 6.4, 8.7, 3.58, 4.46);
  block(k, BRICK, -12, 5, 6.4, 8.7, 4.46, 12);
  block(k, BRICK, -12, 5, 6.4, 11.23, 12, 16);
  block(k, CONCRETE, -12, 5, 6.25, 11.42, 16, 16.28);
  k.at(-3.5, 0, 6.4, Math.PI, () => {
    for (let i = 0; i < 8; i++) {
      const x = bay * (i - 3.5);
      for (let j = i === 3 ? 1 : 0; j < 4; j++) windowBay(k, x, 1.87 + 3.75 * j, 0, 1 + i + j * 0.3);
    }
  });
  arcade(k, BRICK, -12, 5, 0.9, 10.9, 3.56, 8, 0.54, 2.3, true);
  solid(k, -3.5, 3.98, 10.9, 17, 0.48, 0.45);
  const pot = new CylinderGeometry(0.2, 0.14, 0.31, 7);
  const shaft = new CylinderGeometry(0.164, 0.194, 3.03, 8, 1, true);
  for (const y of [4.46, 8.21]) {
    block(k, PLASTER, -12, 5, 8.7, 11.22, y, y + 0.36);
    for (let i = 0; i < 46; i++) k.box(rail, -11.9 + i * 0.373, y + 0.35, 10.91, 0.035, 0.92, 0.04, 'tbew');
    k.box(rail, -3.5, y + 1.23, 10.91, 17, 0.065, 0.12);
    solid(k, -3.5, y + 0.36, 10.91, 17, 0.94, 0.12);
    for (let i = 1; i < 8; i++) {
      const x = -12 + bay * i;
      for (const offset of [-0.2, 0.2]) k.add(PLASTER, shaft, move(x + offset, y + 2.08, 10.91));
      for (const h of [0.36, 3.58]) k.box(PLASTER, x, y + h, 10.91, 0.84, 0.21, 0.51, 'tb');
      solid(k, x, y + 0.36, 10.91, 0.78, 3.39, 0.39);
    }
  }
  k.box(PLASTER, -3.5, 11.77, 10.98, 17, 0.41, 0.64);
  k.box(lintel, -3.5, 12.18, 11.14, 17, 0.09, 0.46);
  for (let i = 0; i < 8; i++) {
    const x = -12 + bay * (i + 0.5);
    windowBay(k, x, 13.12, 11.23, 12 + i);
    for (let j = 0; j < 3; j++) {
      if (j === 0 && i === 4) continue;
      const floor = j === 0 ? 0.9 : 4.82 + (j - 1) * 3.75;
      if ((i + j) % 3 === 0) {
        k.box(recess, x, floor, 8.73, 1.32, 2.66, 0.1, 'n');
        k.box(wood, x, floor, 8.79, 1.18, 2.55, 0.08, 'n');
        k.box(PLASTER, x, floor + 1.69, 8.82, 0.78, 0.62, 0.08, 'n');
        k.box(glass, x, floor + 1.74, 8.86, 0.68, 0.52, 0.06, 'n');
      } else windowBay(k, x, floor + 0.96, 8.7, i + j * 0.27, 1.35, 1.61);
    }
    if (i !== 7) {
      const post = x + bay / 2;
      k.add(wood, pot, move(post, 1.055, 11.3));
      k.add(leaf[i % 3], shrub, new Matrix4().makeScale(0.35, 0.58, 0.35).setPosition(post, 1.53, 11.3));
    }
  }
}

function garden(k: GeometryBuilder) {
  for (const x of [-10.95, 3.95]) {
    block(k, BRICK, x - 0.95, x + 0.95, 11.74, 16.84, 0.9, 1.31);
    solid(k, x, 1.31, 14.29, 1.88, 0.74, 5.06);
    for (let i = 0; i < 13; i++) {
      const dx = 0.4 * (i % 2 ? 1 : -1);
      k.add(
        leaf[i % 3],
        shrub,
        new Matrix4().makeScale(0.58, 0.45 + (i % 3) * 0.18, 0.69).setPosition(x + dx, 1.43, 12 + i * 0.34),
      );
    }
  }
  for (const x of [-11.86, 4.86]) {
    block(k, BRICK, x - 0.14, x + 0.14, 13.8, 16.84, 0.9, 2.16);
    block(k, lintel, x - 0.17, x + 0.17, 13.8, 16.79, 2.16, 2.23);
  }
  block(k, BRICK, -7.8, 0.7, 11.88, 14.18, 0.9, 1.08);
  block(k, leaf[1], -7.8, 0.7, 11.88, 14.18, 1.08, 1.14);
  // Seen from the gallery. Adapt the changing anniversary bed to the
  // school's centenary theme. Each dark clump stands above the lawn.
  const flowers = paint('#442953');
  const bed = [
    '#  #  ###   #   ##   ## ',
    '# #  #     ##  #  # #  #',
    '##   #      #  #  # #  #',
    '# #  #      #  #  # #  #',
    '#  #  ###  ###  ##   ## ',
  ];
  for (const [row, line] of bed.entries())
    for (let i = 0; i < line.length; i++)
      if (line[i] === '#')
        k.add(
          flowers,
          shrub,
          new Matrix4().makeScale(0.24, 0.043, 0.23).setPosition(0.25 - i * 0.33, 1.129, 13.74 - row * 0.34),
        );
  // The two gold corner plants sit inside the raised bed, below its rim.
  for (const x of [-7.72, 0.58])
    k.add(paint('#aaa34a'), shrub, new Matrix4().makeScale(0.13, 0.08, 0.16).setPosition(x, 1.11, 14));
  for (const [l, r] of [
    [-12, 0.75],
    [2.3, 5],
  ]) {
    block(k, BRICK, l, r, 16.84, 17.12, 0.9, 2.16);
    block(k, lintel, l - 0.03, r + 0.03, 16.79, 17.17, 2.16, 2.23);
  }
  for (const side of [-1, 1]) {
    const x = -3.5 + side * 5.56;
    for (let i = 0; i < 4; i++) k.box(paint('#b68343'), x + side * (i - 0.5) * 0.16, 1.39, 14.13, 0.14, 0.06, 2.4);
    for (const z of [13.21, 15.05]) {
      k.box(IRON, x, 0.9, z, 0.12, 0.51, 0.14);
      k.box(IRON, x + side * 0.28, 1.18, z, 0.08, 0.88, 0.12);
    }
    for (const y of [1.72, 1.89]) k.box(paint('#b68343'), x + side * 0.28, y, 14.13, 0.075, 0.14, 2.4);
    solid(k, x + side * 0.08, 0.9, 14.13, 0.62, 0.55, 2.4);
    solid(k, x + side * 0.28, 1.45, 14.13, 0.08, 0.59, 2.4);
  }
  // Octagonal basin at the near end of the path.
  k.at(-3.5, 0.9, 15.14, 0, () => {
    k.add(PLASTER, new CylinderGeometry(1.15, 1.15, 0.31, 8), move(0, 0.155, 0));
    k.add(paint('#31778b', 0.18, 0.25), new CylinderGeometry(1, 1, 0.015, 8), move(0, 0.31, 0));
    k.add(PLASTER, new CylinderGeometry(0.115, 0.21, 0.75, 8), move(0, 0.68, 0));
    k.add(PLASTER, new CylinderGeometry(0.39, 0.14, 0.18, 12), move(0, 1.08, 0));
    roundPost(k, 0, 0, 0, 1.08, 0.32);
    roundPost(k, 0, 0, 0, 0.22, 1.17);
  });
}

function sportsCourt(k: GeometryBuilder) {
  function line(x: number, z: number, w: number, d: number) {
    const l = x - w / 2,
      r = x + w / 2;
    k.quad(PLASTER, [l, 0, z + d / 2], [r, 0, z + d / 2], [r, 0, z - d / 2], [l, 0, z - d / 2]);
  }
  block(k, STONE, -13.6, 8.1, -11, 6.4, -12, 0.82);
  block(k, court, -13.6, 8.1, -11, 6.4, 0.82, 0.9);
  k.at(-2.75, 0.91, -2.3, 0, () => {
    for (const side of [-1, 1]) {
      line(0, 6.6 * side, 19.9, 0.08);
      line(side * 9.95, 0, 0.08, 13.2);
      line(side * 5.21, 0, 0.08, 4);
      for (const z of [-2, 2]) line(side * 7.58, z, 4.74, 0.08);
      k.at(side * 9.86, 0, 0, (-side * Math.PI) / 2, () => {
        block(k, PLASTER, -0.92, 0.92, -0.09, 0.09, 2.49, 3.61);
        k.box(IRON, 0, 2.91, -0.53, 0.1, 0.12, 0.95);
        k.box(wood, 0, 2.8, 0.1, 0.7, 0.55, 0.04);
        k.box(PLASTER, 0, 2.86, 0.13, 0.58, 0.43, 0.04);
        k.add(
          wood,
          new TorusGeometry(0.26, 0.035, 5, 12),
          new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 2.8, 0.37),
        );
      });
    }
    line(0, 0, 0.08, 13.2);
    for (let i = 0; i < 20; i++)
      k.quad(PLASTER, circle(i, 1.8), circle(i + 1, 1.8), circle(i + 1, 1.72), circle(i, 1.72));
  });
}

export function kingsCollege(k: GeometryBuilder) {
  wings(k);
  portico(k);
  gardenWing(k);
  garden(k);
  sportsCourt(k);
}
