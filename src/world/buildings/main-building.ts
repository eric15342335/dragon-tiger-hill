/**
 * The Main Building (1910–12, Leigh & Orange), rebuilt from photographs: rusticated granite ground
 * floor, giant Ionic loggia in front of red brick, four turrets, clock tower, four palm courtyards
 * and tiled arcades you can walk through. Local frame: front face at z = 0, building runs to z = -62.
 */
import { CylinderGeometry, ExtrudeGeometry, Matrix4, Shape, Vector2 } from 'three/webgpu';

import { hex, type GeometryBuilder } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { ramp, roundPost, solid } from '../colliders';
import {
  arcade,
  balustrade,
  BRICK,
  column,
  cornice,
  hipRoof,
  IRON,
  move,
  paint,
  PLASTER,
  sash,
  STONE,
  steps,
  turret,
} from './arch';
import { signUV } from './signs';

const G = 5.6;
const F1 = 11.1;
const TOP = 16.6;
/** Clear widths, in metres. The corridors run about four metres wide so there is room for the camera behind a walker. */
const AISLE = 4.2;
const NORTH = 3.8;
const HALL = 6.6;
type Rect = [x0: number, x1: number, z0: number, z1: number];

const block = (k: GeometryBuilder, [x0, x1, z0, z1]: Rect, y0: number, y1: number, stone: boolean) => {
  const [cx, cz, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  k.box(stone ? STONE : BRICK, cx, y0, cz, w, y1 - y0, d, 'tb', y0);
  solid(k, cx, y0, cz, w, y1 - y0, d);
};

function courtyard(k: GeometryBuilder, [x0, x1, z0, z1]: Rect, seed: number) {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  // the last number is how deep the corridor behind that side is
  const sides: [number, number, number, number, number, number][] = [
    [cx, z1, Math.PI, x1 - x0, 4, NORTH],
    [cx, z0, 0, x1 - x0, 4, NORTH],
    [x0, cz, Math.PI / 2, z1 - z0, 3, AISLE],
    [x1, cz, -Math.PI / 2, z1 - z0, 3, AISLE],
  ];
  for (const [x, z, ry, len, bays, deep] of sides) {
    k.at(x, 0, z, ry, () => {
      const h = len / 2;
      arcade(k, PLASTER, -h, h, 0, 0, G - 0.2, bays, 0.75, 2.9, true);
      arcade(k, PLASTER, -h, h, G + 0.1, 0, F1 - G - 0.3, bays, 0.75, 2.8);
      balustrade(k, -h, h, G + 0.1, 0.02, 0.5);
      balustrade(k, -h, h, F1 + 0.1, 0.02, 0.5);
      for (let i = 0; i <= bays; i++) column(k, -h + (len * i) / bays, F1 + 0.1, 0, TOP - F1 - 0.1, 0.24);
      cornice(k, -h, h, TOP, 0.1, 0.7);
      // corridor lanterns and doors along the brick back wall
      for (let i = 0; i < bays; i++) {
        const lx = -h + (len * (i + 0.5)) / bays;
        for (const y of [0, G + 0.1, F1 + 0.1]) {
          k.box(paint('#4a2413', 0.5), lx, y, 0.08 - deep, 1.5, 2.9, 0.1);
          k.box(PLASTER, lx, y + 2.9, 0.1 - deep, 2, 0.26, 0.2);
          k.box({ mat: 'neon', c: hex('#ffc27a'), a: [0, 0, 5, 0] }, lx, y + 4.1, -deep / 2, 0.24, 0.34, 0.24);
          k.box(IRON, lx, y + 4.44, -deep / 2, 0.05, 0.8, 0.05);
        }
        const p = k.world(lx, 0, -deep / 2);
        addLight(p[0], p[2], 7, '#ffb060', 0.75);
      }
    });
  }
  k.box({ mat: 'walk', c: [1.15, 1.08, 1] }, cx, 0.02, cz, x1 - x0, 0.05, z1 - z0, 'b');
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    k.box(PLASTER, cx + dx * 4.6, 0, cz + dz * 3.7, 4.2, 0.66, 3);
    k.box({ mat: 'terrain' }, cx + dx * 4.6, 0.5, cz + dz * 3.7, 3.7, 0.24, 2.5);
    solid(k, cx + dx * 4.6, 0, cz + dz * 3.7, 4.2, 0.72, 3);
  }
  if (seed === 0) {
    // the fountain court
    for (const [r, y, h] of [
      [1.7, 0, 0.6],
      [0.35, 0.5, 1.1],
      [0.95, 1.5, 0.16],
      [0.2, 1.6, 0.7],
    ]) {
      k.add(PLASTER, new CylinderGeometry(r, r, h, 20), move(cx, y + h / 2, cz));
      roundPost(k, cx, y, cz, r, h);
    }
  }
}

function northFront(k: GeometryBuilder) {
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -29 : 8.2;
    const x1 = s < 0 ? -8.2 : 29;
    const bays = 6;
    const bay = (x1 - x0) / bays;
    for (let i = 0; i < bays; i++) {
      const x = x0 + bay * (i + 0.5);
      sash(k, x, 1.5, 0, 1.5, 2.3, i * 0.13 + s, true);
      sash(k, x, G + 0.35, -2.9, 1.5, 3.1, i * 0.17 + s, false);
      sash(k, x, F1 + 0.6, -2.9, 1.5, 2.9, i * 0.19 + s, false);
      balustrade(k, x0 + bay * i + 0.55, x0 + bay * (i + 1) - 0.55, G + 0.1, -0.5);
      balustrade(k, x0 + bay * i + 0.55, x0 + bay * (i + 1) - 0.55, F1 + 0.1, -0.5);
    }
    for (let i = 0; i <= bays; i++) column(k, x0 + bay * i, G + 0.05, -0.55, TOP - G - 0.05, 0.46);
    k.box(PLASTER, (x0 + x1) / 2, F1 - 0.15, -1.45, x1 - x0, 0.28, 2.9);
    k.box({ mat: 'tile' }, (x0 + x1) / 2, G, -1.45, x1 - x0, 0.06, 2.9, 'b');
    cornice(k, x0 - 0.4, x1 + 0.4, TOP, 0, 1.15);
    balustrade(k, x0, x1, TOP + 1, -0.1);
  }
}

function plainSide(k: GeometryBuilder, len: number, bays: number, seed: number) {
  const h = len / 2;
  const bay = len / bays;
  k.box(STONE, 0, 0, -0.2, len, G, 0.62, 'b');
  k.box(PLASTER, 0, G - 0.1, 0.1, len, 0.34, 0.5);
  k.box(PLASTER, 0, F1, 0.05, len, 0.24, 0.36);
  for (let i = 0; i < bays; i++) {
    const x = -h + bay * (i + 0.5);
    sash(k, x, 1.5, 0.1, 1.5, 2.3, seed + i * 0.11, true);
    sash(k, x, G + 0.8, 0, 1.6, 2.8, seed + i * 0.13, true);
    sash(k, x, F1 + 0.8, 0, 1.6, 2.7, seed + i * 0.17);
    k.box(PLASTER, x - bay / 2, G, 0.05, 0.5, TOP - G, 0.24);
  }
  cornice(k, -h, h, TOP, 0, 1.15);
  balustrade(k, -h, h, TOP + 1, -0.1, 0.55);
}

function cornerTower(k: GeometryBuilder, x: number, z: number, seed: number) {
  k.at(x, 0, z, 0, () => {
    const w = 10.4;
    const h = 19.4;
    k.box(STONE, 0, 0, 0, w, h, w, 'b');
    solid(k, 0, 0, 0, w, h + 0.6, w);
    for (let i = 0; i < 4; i++)
      k.at(0, 0, 0, (i * Math.PI) / 2, () => {
        const z1 = w / 2;
        sash(k, 0, 1.4, z1, 2, 2.6, seed + i, true);
        sash(k, 0, G + 0.6, z1, 1.9, 3.1, seed + i * 0.3, false);
        for (const q of [-1.7, 0, 1.7]) sash(k, q, F1 + 0.9, z1, q ? 0.7 : 1.3, 2.7, seed + i + q, true);
        for (const q of [-1, 1]) k.box(BRICK, q * 3.7, G + 0.5, z1 + 0.02, 1.3, TOP - G - 0.6, 0.1);
        k.box(PLASTER, 0, G - 0.1, z1 + 0.06, w + 0.3, 0.36, 0.3);
        cornice(k, -w / 2, w / 2, TOP + 0.2, z1, 1.1);
        const gable = new Shape([
          new Vector2(-2.7, 0),
          new Vector2(2.7, 0),
          new Vector2(1.5, 1.5),
          new Vector2(0, 2.1),
          new Vector2(-1.5, 1.5),
        ]);
        k.add(PLASTER, new ExtrudeGeometry(gable, { depth: 0.5, bevelEnabled: false }), move(0, h, z1 - 0.5));
      });
    turret(k, 0, h, 0, 2.35, 4.4, 3.4);
  });
}

function clockTower(k: GeometryBuilder) {
  k.at(0, TOP, -4.7, 0, () => {
    k.box(STONE, 0, 0, 0, 9.4, 7.4, 9.4, 'b');
    solid(k, 0, 0, 0, 9.4, 14, 9.4);
    for (let i = 0; i < 4; i++)
      k.at(0, 0, 0, (i * Math.PI) / 2, () => {
        for (const q of [-2.4, 0, 2.4]) sash(k, q, 1.4, 4.7, 1.2, 3.2, i + q * 0.1, true);
        cornice(k, -4.7, 4.7, 6.6, 4.7);
        for (const q of [-1, 1]) column(k, q * 3.4, 7.7, 3.35, 5.4, 0.32);
        k.quad(
          { mat: 'sign', a: [0, 0, 1.5, 0] },
          [-1.9, 8.3, 3.07],
          [1.9, 8.3, 3.07],
          [1.9, 12.1, 3.07],
          [-1.9, 12.1, 3.07],
          signUV('clock'),
        );
        k.box(PLASTER, 0, 12.2, 3.1, 4.4, 0.3, 0.4);
        cornice(k, -3.4, 3.4, 13.1, 3.3, 0.9);
      });
    k.box(STONE, 0, 7.4, 0, 6.1, 6.2, 6.1, 'b');
    turret(k, 0, 14, 0, 2.7, 5.2, 5);
  });
}

function entrance(k: GeometryBuilder) {
  k.at(0, 0, 3.2, 0, () => {
    arcade(k, STONE, -7, 7, 0, 0, G, 3, 0.9, 3.1, true);
    for (const s of [-1, 1])
      k.at(s * 7, 0, -1.6, (s * Math.PI) / 2, () => arcade(k, STONE, -1.6, 1.6, 0, 0, G, 1, 0.8, 3.1));
    k.box(PLASTER, 0, G, -1.6, 14.8, 0.4, 4);
    balustrade(k, -7, 7, G + 0.4, 0.1);
    for (const x of [-6.6, -2.4, 2.4, 6.6]) column(k, x, G + 0.4, -2.4, TOP - G - 0.5, 0.42);
    for (const x of [-4.5, 0, 4.5]) {
      sash(k, x, G + 0.9, -3.2, 1.8, 3, x, true);
      sash(k, x, F1 + 0.9, -3.2, 1.8, 2.8, x + 2);
    }
    cornice(k, -7.4, 7.4, TOP, -2.2, 1.15);
    const ped = new Shape([new Vector2(-7.6, 0), new Vector2(7.6, 0), new Vector2(0, 3)]);
    k.add(PLASTER, new ExtrudeGeometry(ped, { depth: 0.7, bevelEnabled: false }), move(0, TOP + 1.1, -2.7));
    const uv = signUV('p', 1);
    k.quad(
      { mat: 'sign', a: [0, 0, 0.9, 0] },
      [-2.6, G - 0.95, 0.34],
      [2.6, G - 0.95, 0.34],
      [2.6, G - 0.05, 0.34],
      [-2.6, G - 0.05, 0.34],
      uv,
    );
    for (let i = 0; i < 3; i++) k.box(PLASTER, 0, 0, 0.9 + (2 - i) * 0.38, 15.4, 0.05 + i * 0.05, 0.4);
  });
}

export function mainBuilding(k: GeometryBuilder) {
  // ground-floor rooms, either side of an entrance hall as wide as all three arches
  block(k, [-39, -HALL, -9.4, 0], 0, G, true);
  block(k, [HALL, 39, -9.4, 0], 0, G, true);
  const [inner, west, east, outer] = [7, 7 + AISLE, 31.2 - AISLE, 31.2];
  const [front, court1, court1Back, mid, midBack, court2, court2Back, rear] = [
    -9.4,
    -9.4 - NORTH,
    -29.1 + NORTH,
    -29.1,
    -32.7,
    -32.7 - NORTH,
    -52.6 + NORTH,
    -52.6,
  ];
  for (const s of [-1, 1]) {
    const m = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    block(k, [...m(outer, 39), rear, front], 0, TOP, false);
    block(k, [...m(west, east), midBack, mid], 0, TOP, false);
    block(k, [...m(4.5, 39), front, -2.9], G, TOP, false);
    for (const [z0, z1, seed] of [
      [court1Back, court1, s < 0 ? 0 : 1],
      [court2Back, court2, 2],
    ])
      courtyard(k, [...m(west, east), z0, z1], seed);
    // tiled corridors around the courts, with slabs above
    for (const [x0, x1, z0, z1] of [
      [inner, outer, court1, front],
      [inner, outer, mid, court1Back],
      [inner, outer, court2, midBack],
      [inner, outer, rear, court2Back],
      [inner, west, court1Back, court1],
      [inner, west, midBack, mid],
      [inner, west, court2Back, court2],
      [east, outer, court1Back, court1],
      [east, outer, midBack, mid],
      [east, outer, court2Back, court2],
    ]) {
      const [a, b] = m(x0, x1);
      const [cx, cz, w, d] = [(a + b) / 2, (z0 + z1) / 2, b - a, z1 - z0];
      k.box({ mat: 'tile' }, cx, 0.02, cz, w, 0.05, d, 'b');
      for (const y of [G - 0.2, F1 - 0.2, TOP - 0.1]) k.box(PLASTER, cx, y, cz, w, 0.3, d);
      for (const y of [G + 0.1, F1 + 0.1]) k.box({ mat: 'tile' }, cx, y, cz, w, 0.03, d, 'b');
      solid(k, cx, TOP - 0.1, cz, w, 0.4, d);
    }
  }
  block(k, [-39, 39, -62, rear], 0, TOP, false);
  block(k, [-inner, inner, rear, court1], 0, TOP + 2.4, false); // Loke Yew Hall
  // A stairwell interrupts the first-floor slab. Keep two clear paths around
  // it to the courtyard arcades, including for the chapter one approach.
  const width = 4.6;
  const rise = 3.6;
  const start = -4.4;
  const end = court1 + 1.8;
  k.box({ mat: 'tile' }, 0, 0.02, (start + 0.4) / 2, HALL * 2, 0.05, 0.4 - start, 'b');
  k.box(BRICK, 0, G, start / 2, 9, TOP - G, -start, 'b');
  solid(k, 0, G, start / 2, 9, TOP - G, -start);
  k.box(PLASTER, 0, G - 0.25, start / 2, HALL * 2, 0.3, -start);
  k.box(PLASTER, 0, 8.6, (court1 + start) / 2, 9, TOP - 8.6, start - court1);
  solid(k, 0, 8.6, (court1 + start) / 2, 9, TOP - 8.6, start - court1);
  for (const side of [-1, 1]) {
    const length = start - court1;
    const z = (start + court1) / 2;
    const edge = width / 2;
    const x = ((HALL + edge) / 2) * side;
    k.box({ mat: 'tile' }, x, 0.02, z, HALL - edge, 0.05, length, 'b');
    k.box(PLASTER, x, G - 0.25, z, HALL - edge, 0.3, length);
    k.box(PLASTER, side * (edge + 0.18), G, z, 0.36, 3.1, length);
    k.box(STONE, side * (edge + 0.2), 0, start, 0.68, 1.45, 0.72);
    solid(k, side * (edge + 0.2), 0, start, 0.68, 1.45, 0.72);
    k.box(PLASTER, side * (edge + 0.2), 1.44, start, 0.8, 0.16, 0.82);
    k.at(side * edge, rise, (end + court1) / 2, Math.PI / 2, () => balustrade(k, -0.9, 0.9, 0, 0));
  }
  k.at(0, 0.07, start, 0, () => steps(k, width, rise - 0.07, start - end, STONE));
  // Fill the wedge below the treads on each side, behind the handrails.
  const base = new Shape([new Vector2(0, 0), new Vector2(start - end, 0), new Vector2(start - end, rise)]);
  k.add(
    STONE,
    new ExtrudeGeometry(base, { depth: width - 0.04, bevelEnabled: false }),
    new Matrix4().makeRotationY(Math.PI / 2).setPosition(0.02 - width / 2, 0, start),
  );
  solid(k, 0, 0, (start + end) / 2, width - 0.04, 0.08, start - end);
  ramp(...k.world(0, 0.07, start), ...k.world(0, rise, end), width / 2);
  k.box(STONE, 0, 0, (end + court1) / 2, width, rise, end - court1);
  solid(k, 0, 0, (end + court1) / 2, width, rise, end - court1);
  k.at(0, rise, court1, 0, () => {
    const oak = paint('#4a2413', 0.45);
    const panel = paint('#3a1b0e', 0.5);
    const brass = paint('#c9a24a', 0.3, 0.8);
    for (const x of [-2.15, 2.15]) k.box(PLASTER, x, 0.05, 0.14, 0.42, 3.5, 0.3);
    k.box(PLASTER, 0, 3.55, 0.16, 5, 0.32, 0.4);
    k.box(PLASTER, 0, 3.05, 0.1, 3.9, 0.5, 0.2);
    for (const s of [-1, 1]) {
      k.box(oak, s * 0.96, 0.05, 0.08, 1.88, 3, 0.12);
      for (const [y, h] of [
        [0.3, 1],
        [1.55, 1.25],
      ])
        for (const x of [0.52, 1.4]) k.box(panel, s * x, y, 0.13, 0.66, h, 0.06);
      k.box(brass, s * 0.14, 1.2, 0.18, 0.06, 0.34, 0.06);
      // panelling and pilasters along the rest of the wall
      for (const x of [3, 4.9]) k.box(PLASTER, s * x, 0.05, 0.06, 0.3, 4.8, 0.14);
      k.box(oak, s * 3.95, 0.05, 0.05, 1.6, 1.1, 0.1);
      k.box(paint('#b08a3c', 0.4, 0.6), s * 3.95, 1.7, 0.05, 1.3, 1.7, 0.08);
      k.box({ mat: 'prop', c: hex('#5d7466'), a: [0.9, 0, 0, 0] }, s * 3.95, 1.8, 0.1, 1.1, 1.5, 0.04);
    }
    k.quad(
      { mat: 'sign', a: [0, 0, 0.7, 0] },
      [-1.2, 3.9, 0.12],
      [1.2, 3.9, 0.12],
      [1.2, 4.5, 0.12],
      [-1.2, 4.5, 0.12],
      signUV('p', 2),
    );
  });
  // a notice board and benches, so the hall reads at human scale
  for (const x of [-1, 1]) {
    k.box(paint('#4a2413', 0.5), x * (HALL - 0.07), 1, -5.2, 0.12, 1.5, 3);
    k.box({ mat: 'prop', c: hex('#d8cfb8'), a: [0.9, 0, 0, 0] }, x * (HALL - 0.12), 1.1, -5.2, 0.06, 1.3, 2.8);
    k.box(paint('#5a3018', 0.5), x * (HALL - 0.45), 0.06, -5.2, 0.5, 0.42, 2.4);
    solid(k, x * (HALL - 0.45), 0, -5.2, 0.5, 0.48, 2.4);
  }
  for (const x of [-3.6, 3.6])
    for (const z of [-2, -7]) {
      k.box({ mat: 'neon', c: hex('#ffcf8a'), a: [0, 0, 6, 0] }, x, 4.2, z, 0.3, 0.45, 0.3);
      const p = k.world(x, 0, z);
      addLight(p[0], p[2], 8, '#ffb868', 0.9);
    }
  northFront(k);
  for (const s of [-1, 1]) k.at(s * 39, 0, -31, (s * Math.PI) / 2, () => plainSide(k, 42, 9, s));
  k.at(0, 0, -62, Math.PI, () => plainSide(k, 58, 13, 3));
  for (const x of [-34.6, 34.6]) for (const z of [-4.4, -57.6]) cornerTower(k, x, z, x + z);
  entrance(k);
  clockTower(k);
  hipRoof(k, -30, -5, -9.4, -1.5, TOP + 0.6, 2.4);
  hipRoof(k, 5, 30, -9.4, -1.5, TOP + 0.6, 2.4);
  for (const s of [-1, 1]) hipRoof(k, s < 0 ? -38.6 : 31.4, s < 0 ? -31.4 : 38.6, -52, -10, TOP + 0.6, 2.4);
  hipRoof(k, -29, 29, -61.6, -52.8, TOP + 0.6, 2.4);
  hipRoof(k, -7.4, 7.4, -52.6, -12.6, TOP + 2.4, 3.6);
  // floodlighting for the evening
  for (let x = -36; x <= 36; x += 6) {
    const p = k.world(x, 0, 2.6);
    addLight(p[0], p[2], 8, '#ffb469', 0.5);
  }
}
