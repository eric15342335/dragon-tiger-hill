/**
 * The Main Building (1910–12, Leigh & Orange), rebuilt from photographs: rusticated granite ground
 * floor, giant Ionic loggia in front of red brick, four turrets, clock tower, four palm courtyards
 * and tiled arcades you can walk through. Local frame: front face at z = 0, building runs to z = -62.
 */
import { CylinderGeometry, ExtrudeGeometry, Matrix4, Shape, Vector2 } from 'three/webgpu';

import { hex, type GeometryBuilder } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { roundPost, solid } from '../colliders';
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
import { lokeYewHall } from './loke-yew-hall';
import { GRAND_STAIR, MAIN_PLAN, STOREY as G, TILE } from './main-levels';
import { signUV } from './signs';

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

/** Round once the building is squeezed to its plan, so drawn that much flatter here. */
function oculus(k: GeometryBuilder, x: number, y: number, z: number) {
  for (const [r, offset, style] of [
    [0.58, 0, PLASTER],
    [0.44, 0.06, IRON],
  ] as const) {
    k.add(
      style,
      new CylinderGeometry(r, r, 0.13, 16),
      new Matrix4()
        .makeScale(1, MAIN_PLAN, 1)
        .multiply(new Matrix4().makeRotationX(Math.PI / 2))
        .setPosition(x, y, z + offset),
    );
  }
  for (const dx of [-0.17, 0, 0.17])
    k.box(PLASTER, x + dx, y - 0.38 * MAIN_PLAN, z + 0.13, 0.04, 0.76 * MAIN_PLAN, 0.04);
}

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
      for (let i = 0; i <= bays; i++) {
        const px = -h + (len * i) / bays;
        column(k, px, TILE, 0, F1 - G - TILE, 0.29);
        column(k, px, F1 - G + 0.1, 0, TOP - F1 - 0.1, 0.24);
      }
      balustrade(k, -h, h, F1 - G + 0.1, 0.02, 0.5);
      cornice(k, -h, h, TOP - G, 0.1, 0.7);
      // corridor lanterns and doors along the brick back wall
      for (let i = 0; i < bays; i++) {
        const lx = -h + (len * (i + 0.5)) / bays;
        for (const y of [TILE, F1 - G + 0.1]) {
          if (i === 0 && (ry === 0 || ry === Math.PI)) {
            k.box(paint('#4a2413', 0.5), lx, y, 0.08 - deep, 1.5, 2.9, 0.1);
            k.box(PLASTER, lx, y + 2.9, 0.1 - deep, 2, 0.26, 0.2);
          } else {
            sash(k, lx, y + 0.46, -deep, 1.48, 2.64, i);
            oculus(k, lx, y + 4.1, -deep + 0.13);
          }
          k.box({ mat: 'neon', c: hex('#ffc27a'), a: [0, 0, 5, 0] }, lx, y + 4.1, -deep / 2, 0.24, 0.34, 0.24);
          k.box(IRON, lx, y + 4.44, -deep / 2, 0.05, 0.8, 0.05);
        }
        const p = k.world(lx, 0, -deep / 2);
        addLight(p[0], p[2], 7, '#ffb060', 0.75);
      }
    });
  }
  k.box({ mat: 'walk', c: [1.15, 1.08, 1] }, cx, 0.02, cz, x1 - x0, 0.05, z1 - z0, 'b');
  solid(k, cx, -0.5, cz, x1 - x0, 0.57, z1 - z0);
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    // The stone rim leaves room around the palm and keeps the walking map off its bed.
    k.box(PLASTER, cx + dx * 4.6, 0, cz + dz * 3.7, 3.55, 0.96, 2.5);
    k.box({ mat: 'terrain' }, cx + dx * 4.6, 0.8, cz + dz * 3.7, 3.05, 0.24, 2);
    solid(k, cx + dx * 4.6, 0, cz + dz * 3.7, 3.55, 0.96, 2.5);
    solid(k, cx + dx * 4.6, 0.8, cz + dz * 3.7, 3.05, 0.24, 2);
  }
  if (seed === 0) {
    // Low round pool, flush with the surrounding terrace inside the stone lip.
    k.add(PLASTER, new CylinderGeometry(1.85, 1.78, 0.36, 28), move(cx, 0.25, cz));
    k.add(paint('#376c64', 0.12, 0.35), new CylinderGeometry(1.58, 1.58, 0.04, 28), move(cx, 0.435, cz));
    roundPost(k, cx, TILE, cz, 1.85, 0.37);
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

function plainSide(k: GeometryBuilder, len: number, bays: number, seed: number, east = false) {
  const h = len / 2;
  const bay = len / bays;
  k.box(STONE, 0, 0, -0.2, len, G, 0.62, 'b');
  if (east) {
    for (const [a, b] of [
      [-h, 2],
      [6, h],
    ])
      k.box(PLASTER, (a + b) / 2, G - 0.1, 0.1, b - a, 0.34, 0.5);
  } else k.box(PLASTER, 0, G - 0.1, 0.1, len, 0.34, 0.5);
  k.box(PLASTER, 0, F1, 0.05, len, 0.24, 0.36);
  for (let i = 0; i < bays; i++) {
    const x = -h + bay * (i + 0.5);
    sash(k, x, 1.5, 0.1, 1.5, 2.3, seed + i * 0.11, true);
    if (!east || Math.abs(x - 4) > 2.4) sash(k, x, G + 0.8, 0, 1.6, 2.8, seed + i * 0.13, true);
    sash(k, x, F1 + 0.8, 0, 1.6, 2.7, seed + i * 0.17);
    if (!east || Math.abs(x - bay / 2 - 4) > 2.2) k.box(PLASTER, x - bay / 2, G, 0.05, 0.5, TOP - G, 0.24);
  }
  cornice(k, -h, h, TOP, 0, 1.15);
  balustrade(k, -h, h, TOP + 1, -0.1, 0.55);
}

function cornerTower(k: GeometryBuilder, x: number, z: number, seed: number) {
  k.at(x, 0, z, 0, () => {
    const w = 10.4;
    const h = 19.4;
    k.box(STONE, 0, 0, 0, w, h, w, 'b');
    solid(k, 0, 0, 0, w, h, w);
    // the lantern on top, up to the cap over its columns
    solid(k, 0, h, 0, 5.9, 5.4, 5.9);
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
      k.at(s * 7, 0, -1.6, (s * Math.PI) / 2, () => arcade(k, STONE, -1.6, 1.6, 0, 0, G, 1, 0.8, 3.1, true));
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
    // the lettering shows mirrored from behind, so the plate has a backing
    k.box(PLASTER, 0, G - 0.95, 0.27, 5.2, 0.9, 0.1);
    const uv = signUV('p', 1);
    k.quad(
      { mat: 'sign', a: [0, 0, 0.9, 0] },
      [-2.6, G - 0.95, 0.34],
      [2.6, G - 0.95, 0.34],
      [2.6, G - 0.05, 0.34],
      [-2.6, G - 0.05, 0.34],
      uv,
    );
    for (let i = 0; i < 3; i++) {
      k.box(PLASTER, 0, 0, 0.9 + (2 - i) * 0.38, 15.4, 0.05 + i * 0.035, 0.4);
      solid(k, 0, 0, 0.9 + (2 - i) * 0.38, 15.4, 0.05 + i * 0.035, 0.4);
    }
  });
}

/** The front flight rises past the two G/F corridors. The well ends at
 * the 1/F cross-gallery in front of the hall, where you turn for either court. */
function hallStairs(k: GeometryBuilder, back: number) {
  const { width, start, end } = GRAND_STAIR;
  const rise = G + TILE;
  const edge = width / 2;
  const well = F1 - 0.28;
  const run = start - end;
  const front = -9.4;
  const limestone = paint('#eadac1', 0.86, 0, 0.055);
  // The stair begins in the portico. The side passages start at the paving,
  // but the stairwell walls begin inside the lobby, clear of all three arches.
  const lintel = -1.2;
  const threshold = 0.5;
  k.box(BRICK, 0, G, lintel / 2, 9, TOP - G, -lintel, 'b');
  solid(k, 0, G, lintel / 2, 9, TOP - G, -lintel);
  k.box(PLASTER, 0, G - 0.25, lintel / 2, HALL * 2, 0.3, -lintel);
  solid(k, 0, G - 0.25, lintel / 2, HALL * 2, 0.3, -lintel);
  k.box(PLASTER, 0, well, (lintel + back) / 2, 9, TOP - well, lintel - back);
  solid(k, 0, well, (lintel + back) / 2, 9, TOP - well, lintel - back);
  for (const x of [-3.1, 0, 3.1])
    for (const along of [-4, -7.3, -10.7]) {
      k.box(PLASTER, x, well - 0.14, along, 2.96, 0.15, 3.18);
      k.box(paint('#fff7ea', 0.9, 0, 0.1), x, well - 0.16, along, 2.65, 0.08, 2.8);
      k.add(paint('#fff7c8', 0.35, 0, 2), new CylinderGeometry(0.24, 0.24, 0.09, 12), move(x, well - 0.205, along));
    }
  for (const side of [-1, 1]) {
    const x = ((HALL + edge) / 2) * side;
    const post = side * (edge + 0.2);
    k.box({ mat: 'tile' }, x, 0.02, (threshold + end) / 2, HALL - edge, 0.05, threshold - end, 'b');
    solid(k, x, -0.5, (threshold + end) / 2, HALL - edge, TILE + 0.5, threshold - end);
    // it ends behind the spine, or its edge would flicker through the face of it
    k.box(PLASTER, x + side * 0.1, G - 0.25, (lintel + end) / 2, HALL - edge - 0.2, 0.3, lintel - end);
    solid(k, x, G - 0.25, (lintel + end) / 2, HALL - edge, 0.3, lintel - end);
    k.box(
      { mat: 'tile' },
      (side * (7 + edge)) / 2,
      G + 0.05,
      (end + front) / 2,
      7 - edge,
      TILE - 0.05,
      front - end,
      'b',
    );
    solid(k, (side * (7 + edge)) / 2, G - 0.25, (end + front) / 2, 7 - edge, TILE + 0.25, front - end);
    k.box(PLASTER, (side * (7 + HALL)) / 2, 0, (end + front) / 2, 7 - HALL, G, front - end);
    solid(k, (side * (7 + HALL)) / 2, 0, (end + front) / 2, 7 - HALL, G, front - end);
    // A stone spine either side of the flight. No hidden route into the floor under the courts.
    k.box(limestone, post, 0, (lintel + front) / 2, 0.4, well, lintel - front);
    solid(k, post, 0, (lintel + front) / 2, 0.4, well, lintel - front);
    k.box(limestone, post, 0, (end + front) / 2, 0.4, G, front - end);
    solid(k, post, 0, (end + front) / 2, 0.4, rise, front - end);
    k.box(PLASTER, post, 0, start, 0.68, 1.45, 0.72);
    solid(k, post, 0, start, 0.68, 1.45, 0.72);
    k.box(PLASTER, post, 1.44, start, 0.8, 0.16, 0.82);
    k.at(side * (edge + 0.2), rise, (end + front) / 2, Math.PI / 2, () => balustrade(k, -0.5, 0.5, 0, 0));
    // Dark balusters and timber handrail inside the opening, clear of the stone cheek.
    const rail = side * (edge - 0.21);
    for (let i = 0; i <= 12; i++) {
      k.box(IRON, rail, (G * i) / 12, start - (run * i) / 12, 0.05, 1.1, 0.05);
    }
    const oak = paint('#753615', 0.4);
    k.sheet(
      oak,
      [rail - 0.062, 1.1, start],
      [rail + 0.062, 1.1, start],
      [rail + 0.062, G + 1.1, end],
      [rail - 0.062, G + 1.1, end],
    );
    k.sheet(oak, [rail, 1.12, start], [rail, 1.02, start], [rail, G + 1.02, end], [rail, G + 1.12, end]);
    k.at(side * (HALL - 0.08), 3.62, lintel - 0.7, (-side * Math.PI) / 2, () => oculus(k, 0, 0, 0));
    // Bulletin boards flanking the foot of the stairs, and closed G/F office doors.
    k.box(paint('#884222'), side * 4.85, 0.05, lintel, 2.15, 2.15, 0.17);
    k.box(paint('#104a42'), side * 4.85, 0.3, lintel + 0.09, 1.95, 1.8, 0.05);
    solid(k, side * 4.85, 0.05, lintel, 2.15, 2.15, 0.17);
    k.box(paint('#6c3218'), x, TILE, end + 0.04, 1.8, 3.1, 0.13);
    k.box(PLASTER, x, 3.16, end + 0.06, 2.24, 0.24, 0.28);
  }
  k.at(0, TILE, start, 0, () => steps(k, width, G, run, limestone));
  const wedge = new Shape([new Vector2(0, 0), new Vector2(run, 0), new Vector2(run, rise)]);
  k.add(
    limestone,
    new ExtrudeGeometry(wedge, { depth: width - 0.04, bevelEnabled: false }),
    new Matrix4().makeRotationY(Math.PI / 2).setPosition(0.02 - edge, 0, start),
  );
  k.box(STONE, 0, 0, (end + back) / 2, 14, rise - TILE, end - back);
  k.box({ mat: 'tile' }, 0, rise - TILE, (end + back) / 2, 14, TILE, end - back, 'b');
  solid(k, 0, 0, (end + back) / 2, 14, rise, end - back);
  // Under each tread a solid slice stops lateral shots and the camera below the ramp.
  const n = Math.round(G / 0.17);
  const slice = run / n;
  for (let i = 0; i < n; i++) {
    solid(k, 0, 0, start - slice * (i + 0.5), width - 0.04, TILE + (G * i) / n, slice);
    k.box(paint('#b29d80'), 0, TILE + (G * (i + 1)) / n - 0.045, start - slice * i + 0.012, width - 0.08, 0.046, 0.012);
  }
}

/** A second way in on 1/F through the East Wing and its cross-gallery. */
function eastEntrance(k: GeometryBuilder) {
  const x = -36.2;
  const z = -27;
  const w = 4;
  k.box({ mat: 'tile' }, x, G, z, 10, TILE, w);
  solid(k, x, 0, z, 10, G + TILE, w);
  k.box(STONE, -40.1, 0, z, 2.2, G, w);
  for (const side of [-1, 1]) {
    k.at(-40.1, G + TILE, z + side * 1.88, 0, () => balustrade(k, -1.1, 1.1, 0, 0));
    k.box(PLASTER, -39.14, G, z + side * 2.15, 0.46, 4.5, 0.45);
    solid(k, -39.14, G, z + side * 2.15, 0.46, 4.5, 0.45);
  }
  k.box(PLASTER, -39.14, G + 4.5, z, 0.58, 0.35, 4.9);
  solid(k, -39.14, G + 4.5, z, 0.58, 0.35, 4.9);
  const run = 9.25 / MAIN_PLAN;
  const foot = -41.2 - run;
  k.at(foot, TILE, z, -Math.PI / 2, () => steps(k, w, G, run, STONE));
  const n = Math.round(G / 0.17);
  for (let i = 0; i < n; i++) {
    const cx = foot + (run * (i + 0.5)) / n;
    const h = TILE + (G * i) / n;
    k.box(STONE, cx, -0.1, z, run / n, h + 0.1, w - 0.04, 'tb');
    solid(k, cx, -0.1, z, run / n, h + 0.1, w - 0.04);
  }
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
    if (s < 0) {
      for (const [a, b] of [
        [rear, -29],
        [-25, front],
      ])
        block(k, [...m(outer, 39), a, b], 0, TOP, false);
      block(k, [...m(outer, 39), -29, -25], F1, TOP, false);
      eastEntrance(k);
    } else block(k, [...m(outer, 39), rear, front], 0, TOP, false);
    block(k, [...m(west, east), midBack, mid], 0, TOP, false);
    block(k, [...m(4.5, 39), front, -2.9], G, TOP, false);
    // One closed podium beneath the four open courts. The only public passage on G/F is the vestibule.
    block(k, [...m(inner, outer), rear, front], 0, G, true);
    for (const [z0, z1, seed] of [
      [court1Back, court1, s < 0 ? 0 : 1],
      [court2Back, court2, 2],
    ])
      k.at(0, G, 0, 0, () => courtyard(k, [...m(west, east), z0, z1], seed));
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
      k.box({ mat: 'tile' }, cx, G, cz, w, TILE, d, 'b');
      solid(k, cx, G - 0.5, cz, w, TILE + 0.5, d);
      for (const y of [F1 - 0.2, TOP - 0.1]) k.box(PLASTER, cx, y, cz, w, 0.3, d);
      k.box({ mat: 'tile' }, cx, F1 + 0.1, cz, w, 0.03, d, 'b');
      solid(k, cx, F1 - 0.2, cz, w, 0.33, d);
      solid(k, cx, TOP - 0.1, cz, w, 0.3, d);
    }
  }
  block(k, [-39, 39, -62, rear], 0, TOP, false);
  block(k, [-inner, inner, rear, court1], 0, G, true);
  solid(k, 0, G - 0.2, (rear + court1) / 2, inner * 2, TILE + 0.2, court1 - rear);
  hallStairs(k, court1);
  k.at(0, G + TILE, court1, 0, () => lokeYewHall(k, court1 - rear, TOP + 2.4 - G - TILE));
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
  for (const s of [-1, 1]) k.at(s * 39, 0, -31, (s * Math.PI) / 2, () => plainSide(k, 42, 9, s, s < 0));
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
