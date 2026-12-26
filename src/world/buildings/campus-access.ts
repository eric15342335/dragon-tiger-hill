/**
 * The two elevated approaches at opposite ends of HKU. The C1 escalator is
 * a walkable flight. The museum bridge meets the east lift on the top storey.
 */
import { CylinderGeometry, Matrix4 } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { railing, roundPost, solid, triQuad } from '../colliders';
import { BRICK, CONCRETE, IRON, modern, PLASTER, paint, steps, STONE } from './arch';
import { HORIZONTAL, signUV } from './signs';

const silver = paint('#bcc7cc', 0.42, 0.46);
const turquoise = paint('#598b92', 0.45, 0.25);
const oak = paint('#af7955');
const glazing: Style = { mat: 'glass', c: hex('#9dc2cd'), a: [0.45, 0.1, 0.26, 0] };
const light = paint('#fcf8db', 0.5, 0, 2.2);
const tile: Style = { mat: 'walk', c: [0.92, 0.96, 0.97] };
const granite = paint('#b5b0a6', 0.85);

function block(k: GeometryBuilder, material: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(material, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function lift(k: GeometryBuilder) {
  k.box(IRON, 0, 0, 0, 2.32, 2.61, 0.15);
  for (const x of [-0.51, 0.51]) k.box(silver, x, 0, 0.1, 1, 2.4, 0.08);
  k.box(light, 0, 2.48, 0.1, 0.38, 0.06, 0.08);
  k.box(IRON, 1.26, 0.9, 0.09, 0.09, 0.31, 0.05);
}

function board(k: GeometryBuilder, cell: number) {
  k.box(IRON, 0, 0, 0, 4.5, 0.92, 0.12);
  k.quad(
    { mat: 'sign', a: [0, 0, 1.55, 0] },
    [-2.2, 0.02, 0.07],
    [2.2, 0.02, 0.07],
    [2.2, 0.9, 0.07],
    [-2.2, 0.9, 0.07],
    signUV('p', cell),
  );
  if (cell !== 0) return;
  // Exit C1, beside the station name.
  k.box(paint('#ffd344'), 2.83, 0, 0, 1.13, 0.92, 0.12);
  for (const y of [0.18, 0.67]) k.box(IRON, 2.63, y, 0.075, 0.36, 0.1, 0.04);
  for (const x of [2.5, 3.05]) k.box(IRON, x, 0.18, 0.075, 0.1, 0.59, 0.04);
  k.box(IRON, 2.96, 0.6, 0.075, 0.12, 0.11, 0.04);
}

/** Back the flights completely where the ground falls away under them. */
function stair(k: GeometryBuilder, width: number, rise: number, run: number) {
  steps(k, width, rise, run, tile);
  const n = Math.round(rise / 0.17);
  for (let i = 0; i < n; i++) {
    const h = (rise * (i + 1)) / n;
    const z = (-run * (i + 0.5)) / n;
    k.box(CONCRETE, 0, -9, z, width - 0.03, h + 8.72, run / n, 'tb');
    // The collision ramp runs half a riser below the leading edge of the visible tread.
    solid(k, 0, -9, z, width - 0.03, h + 9 - rise / n, run / n);
  }
}

/** Waist-high glazed screens with a round-edged metal cap. */
function screen(k: GeometryBuilder, x: number, y: number, z: number, length: number) {
  k.box(IRON, x, y, z, 0.18, 0.2, length);
  k.box(glazing, x, y + 0.2, z, 0.09, 0.86, length);
  k.box(silver, x, y + 1.05, z, 0.16, 0.09, length);
  const n = Math.ceil(length / 1.5);
  for (let i = 0; i <= n; i++) k.box(silver, x, y + 0.17, z + length * (i / n - 0.5), 0.13, 0.91, 0.06);
  railing(k.world(x, y, z - length / 2), k.world(x, y, z + length / 2), 0.19);
}

/** LG1 on the campus side. The bridge clears the tall buses on Pok Fu Lam Road. */
function crossing(k: GeometryBuilder) {
  block(k, CONCRETE, 0, -0.58, 21, 4.6, 0.49, 36);
  block(k, tile, 0, -0.09, 21, 4.6, 0.09, 36);
  block(k, PLASTER, 0, 3.72, 21, 5.1, 0.12, 36);
  // Looking up the bridge from C1, the left parapet is tiled, the right side glazed.
  k.box(paint('#d39b87'), 2.21, 0, 21, 0.22, 1.05, 36);
  k.box(silver, 2.21, 1.05, 21, 0.27, 0.1, 36);
  for (const side of [-1, 1]) {
    const x = 2.21 * side;
    if (side < 0) screen(k, x, 0, 21, 36);
    else railing(k.world(x, 0, 3), k.world(x, 0, 39), 0.19);
    k.box(turquoise, x, 3.46, 21, 0.22, 0.25, 36);
    k.box(silver, side * 2.46, 3.64, 21, 0.18, 0.28, 36);
    k.box(silver, side * 2.31, -0.52, 21, 0.12, 0.47, 36);
    for (let z = 3; z <= 39; z += 4.5) {
      k.box(silver, x, 0, z, 0.17, 3.7, 0.21);
      // Slender diagonal arms carry the roof a little past the glazed screens.
      k.add(
        silver,
        new CylinderGeometry(0.083, 0.083, 1.2, 6),
        new Matrix4().makeRotationZ(side * 0.75).setPosition(side * 1.8, 3.07, z),
      );
      k.box(turquoise, x, 1.02, z, 0.23, 0.24, 0.27);
    }
  }
  for (let z = 3; z <= 39; z += 2.25) {
    k.box(silver, 0, 3.52, z, 4.6, 0.2, 0.13);
    if ((z - 3) % 4.5 === 0) {
      k.box(light, 0, 3.47, z, 1.56, 0.06, 0.11);
      const [x, , at] = k.world(0, 3.4, z);
      addLight(x, at, 6.4, '#def6f7', 0.53);
    }
  }
  for (const x of [-0.86, 0.86]) k.box(silver, x, 3.69, 21, 0.07, 0.18, 36);
  for (const z of [5, 35]) {
    block(k, CONCRETE, 0, -14, z, 1.2, 12.92, 1.2);
    block(k, CONCRETE, 0, -1.08, z, 4, 0.5, 1.4);
  }
  k.at(0, 2.56, 5.25, Math.PI, () => {
    k.box(IRON, 0, 0, 0, 3.4, 0.78, 0.12);
    k.box(paint('#2c7042'), -1.33, 0.04, 0.07, 0.67, 0.7, 0.04);
    for (const x of [-1.14, 1.14]) k.box(silver, x, 0.75, 0, 0.042, 0.33, 0.042);
    k.quad(
      { mat: 'sign', a: [0, 0, 1.2, 0] },
      [-0.94, 0.03, 0.075],
      [1.66, 0.03, 0.075],
      [1.66, 0.75, 0.075],
      [-0.94, 0.75, 0.075],
      signUV(
        'h',
        HORIZONTAL.findIndex((s) => s.zh === '香港大學'),
      ),
    );
    // White upward arrow on the green exit panel.
    k.box(PLASTER, -1.33, 0.16, 0.11, 0.08, 0.44, 0.02);
    for (const direction of [-1, 1])
      k.add(
        PLASTER,
        new CylinderGeometry(0.05, 0.05, 0.27, 5),
        new Matrix4().makeRotationZ(direction * 0.78).setPosition(-1.33 + direction * 0.09, 0.51, 0.11),
      );
  });
}

/** Tower above the north pavement. Upper and lower doors share the same shaft. */
function station(k: GeometryBuilder) {
  // The lower concourse extends under the upper landing, between the stair and the bridge pier.
  block(k, CONCRETE, -5, -15, -2, 6, 14.3, 10);
  block(k, CONCRETE, -1, -15, -4, 2, 14.3, 6);
  block(k, tile, -4, -0.7, -2, 8, 0.7, 10);
  block(k, turquoise, -4, 0, -3.6, 7.98, 3.8, 6.8);
  k.box(glazing, -4, 0.4, -0.15, 7.98, 3.18, 0.12);
  for (let x = -7.8; x < 0; x += 1.3) k.box(silver, x, 0, -0.07, 0.09, 3.8, 0.13);
  for (const x of [-5.3, -2.4]) k.at(x, 0, 0, 0, () => lift(k));
  for (const z of [-5.1, -2]) k.at(0, 0, z, Math.PI / 2, () => lift(k));
  block(k, silver, -4, 3.8, -2, 8.6, 0.44, 10.6);
  // The glazing over the turning landing is carried back into the lift tower.
  block(k, glazing, 4.16, 3.8, -1.5, 7.98, 0.1, 9);
  for (let x = 0.25; x <= 8; x += 0.5) k.box(silver, x, 3.73, -1.5, 0.07, 0.17, 9);
  for (const z of [-5.92, -1.02, 2.91]) k.box(silver, 4, 3.56, z, 8.2, 0.17, 0.21);
  for (const [x, z] of [
    [7.9, -5.9],
    [7.9, -1.06],
    [3.9, 2.92],
  ])
    k.add(silver, new CylinderGeometry(0.096, 0.096, 3.6, 8), new Matrix4().setPosition(x, 1.8, z));
  k.at(-4, 2.68, 0.07, 0, () => board(k, 0));
  // The flight beside the tower goes up from the bus stop and turns left.
  block(k, tile, 4, -0.72, -3.5, 8, 0.72, 5);
  block(k, tile, 2, -0.72, 1, 4, 0.72, 4);
  block(k, CONCRETE, 4, -14, -3.5, 8, 13.28, 5);
  screen(k, 7.9, 0, -3.5, 5);
  screen(k, 3.9, 0, 1, 4);
  k.at(4, 0, -5.9, Math.PI / 2, () => screen(k, 0, 0, 0, 8));
  for (const [x, length] of [
    [-6.55, 2.9],
    [1.65, 4.7],
  ])
    k.at(x, 0, 2.92, Math.PI / 2, () => screen(k, 0, 0, 0, length));
  screen(k, -7.9, 0, 1.4, 3.2);
  k.at(6, -5.85, 10, 0, () => {
    stair(k, 3.8, 5.85, 11);
    // Glazed balustrades and the black handrails beside the station flight.
    for (const x of [-1.93, 1.93]) {
      k.sheet(glazing, [x, 0.07, 0], [x, 1, 0], [x, 6.85, -11], [x, 5.92, -11]);
      k.sheet(silver, [x, 0, 0], [x, 0.4, 0], [x, 6.25, -11], [x, 5.85, -11]);
      // Back the entire glazed panel, including the cap at the foot of the stairs.
      triQuad(k.world(x, 0, 0), k.world(x, 1, 0), k.world(x, 6.85, -11), k.world(x, 5.85, -11));
      k.add(
        IRON,
        new CylinderGeometry(0.08, 0.08, Math.hypot(5.85, 11), 8),
        new Matrix4().makeRotationX(-Math.atan2(11, 5.85)).setPosition(x, 3.94, -5.5),
      );
    }
  });
  block(k, tile, 2, -14, 4.5, 4, 8.15, 11);
  block(k, tile, -1, -14, 5, 2, 8.15, 12);
  screen(k, -1.89, -5.85, 7, 8);
  k.box(turquoise, 1, -5.85, -0.97, 6, 5.02, 0.12);
  k.box(glazing, 1, -2.05, -0.88, 6, 1.23, 0.12);
  for (const x of [-0.5, 2.5]) k.at(x, -5.85, -0.86, 0, () => lift(k));
  // The bus-stop approach sits under the deck and its shallow glass canopy.
  k.at(0.5, -3.14, -0.89, 0, () => board(k, 0), 0.9);
  block(k, glazing, 1, -1.62, 5.7, 5.94, 0.12, 5.4);
  for (let x = -1.9; x <= 3.9; x += 0.35) k.box(silver, x, -1.72, 5.7, 0.055, 0.17, 5.4);
  for (const z of [3.05, 5.65, 8.32]) k.box(turquoise, 1, -1.9, z, 6, 0.2, 0.17);
  for (const x of [-1.85, 3.89]) {
    k.add(silver, new CylinderGeometry(0.18, 0.18, 4.1, 10), new Matrix4().setPosition(x, -3.8, 8.32));
    roundPost(k, x, -5.85, 8.32, 0.18, 4.1);
    k.box(light, x, -2.14, 2.16, 0.12, 0.13, 2.5);
  }
}

/** Small lift lobby on the Centennial side. G/F is one level up from the deck. */
function campusLanding(k: GeometryBuilder) {
  block(k, tile, 0, -0.58, 41, 4.6, 0.58, 4);
  for (const x of [-2.21, 2.21]) screen(k, x, 0, 41, 4);
  block(k, glazing, 3.7, -8, 42, 2.9, 13.2, 5.5);
  block(k, silver, 3.7, 5.2, 42, 3.3, 0.28, 5.9);
  for (const z of [39.4, 42, 44.6]) k.box(silver, 2.22, -1.25, z, 0.12, 6.44, 0.12);
  k.at(0, 0, 43, Math.PI, () => stair(k, 4.15, 1.7, 3.6));
  block(k, tile, 0, -6, 52.8, 4.6, 7.7, 12.4);
  for (const x of [-2.21, 2.21]) screen(k, x, 1.7, 52.7, 12.2);
  k.box(oak, -2.37, -0.42, 41, 0.16, 0.36, 4);
}

/** The heritage appraisal places the passage on the uppermost museum floor.
 * The approach stair fits between the tower and the museum's angled east wall.
 */
function museumBridge(k: GeometryBuilder) {
  k.at(89.7, 55, -12.4, 0, () => stair(k, 2.06, 8.25, 13.6));
  // Covered gallery and the east lift. The doors are for the gallery, not a public shortcut.
  k.at(84, 63.25, -29, 0, () => {
    block(k, STONE, 3.5, -0.42, 1.5, 7, 0.42, 3);
    block(k, STONE, 1.7, -0.42, 4.72, 3.4, 0.42, 3.44);
    block(k, glazing, 1.7, -8.35, 7.64, 3.4, 11.65, 2.4);
    block(k, silver, 1.7, 3.3, 7.64, 3.6, 0.22, 2.68);
    k.at(1.7, 0, 6.41, Math.PI, () => lift(k));
    k.at(6.95, 0, 1.52, -Math.PI / 2, () => lift(k));
    for (const x of [0.07, 3.33]) {
      k.box(IRON, x, -8.35, 6.46, 0.12, 11.69, 0.1);
      k.box(silver, x, -8.35, 8.75, 0.16, 11.69, 0.12);
    }
    for (const y of [-4.5, -0.44, 3.12]) k.box(IRON, 1.7, y, 6.4, 3.42, 0.14, 0.14);
    for (let x = 0; x <= 7; x += 1.4) k.box(IRON, x, 0, 0.07, 0.11, 3.07, 0.14);
    block(k, glazing, 3.5, 0, 0.07, 7, 3.04, 0.06);
    block(k, silver, 3.5, 3.04, 1.5, 7, 0.2, 3);
    block(k, silver, 1.7, 3.04, 4.7, 3.4, 0.2, 3.4);
    screen(k, 0.09, 0, 3.2, 6.4);
    screen(k, 3.32, 0, 4.7, 3.4);
    k.at(3.5, 2.39, -0.04, Math.PI, () => board(k, 7));
    k.box(light, 3.5, 2.98, 1.5, 3.8, 0.07, 0.16);
    addLight(87, -27, 6, '#fff1d8', 0.55);
  });
}

/** The tower has a recessed stone lobby above the broad entrance steps. */
export function tsuiEntrance(k: GeometryBuilder) {
  const blue = paint('#2c5668', 0.48, 0.28);
  k.at(98, 55, -20, Math.PI, () => {
    // Close the bays beside the upper gallery and its top flight.
    const ground = k.ground;
    k.ground = (x, z) => (x < 91 && z < -21 ? 63.25 : 55);
    k.at(0, 5.8, 0, 0, () =>
      modern(k, { w: 14, d: 18, h: 40.2, wall: hex('#b77462'), cell: [3.5, 3.7, 1.8, 2.3], seed: 0.84 }),
    );
    k.ground = ground;
    block(k, granite, 0, -0.4, -1.85, 14, 6.2, 14.3);
    // Brick piers and thin horizontal stone courses enclose the front window bays.
    for (const x of [-3.5, 0, 3.5]) k.box(BRICK, x, 5.8, 9.05, 1.75, 40.2, 0.14);
    for (let y = 6.05; y < 46; y += 3.7) k.box(PLASTER, 0, y, 9.11, 14, 0.09, 0.13);
    for (let y = 2.15; y < 5; y += 0.71) k.box(IRON, 0, y, 5.3, 7.9, 0.017, 0.025);
    k.box(oak, 0, 4.26, 5.36, 2.03, 0.51, 0.09);
    block(k, granite, 0, -0.22, 6.15, 8, 1.92, 1.7);
    for (const side of [-1, 1]) {
      block(k, granite, 5.5 * side, -0.25, 6.45, 3, 6.05, 2.3);
      for (let y = 0.73; y < 5; y += 0.71) k.box(IRON, 5.5 * side, y, 7.6, 3, 0.017, 0.025);
      k.box(IRON, 2.76 * side, 1.7, 5.36, 2, 2.92, 0.09);
      k.box(glazing, 2.76 * side, 1.74, 5.43, 1.84, 2.8, 0.08);
      k.box(silver, 2.76 * side, 1.74, 5.5, 0.08, 2.8, 0.09);
      k.box(oak, 1.59 * side, 1.7, 5.46, 0.35, 2.2, 0.27);
      k.box(PLASTER, side * 4.96, 5.8, 9.02, 0.55, 40.2, 0.22);
      block(k, granite, side * 5, 0, 8.1, 1.8, 1.7, 1);
      k.box(oak, side * 0.832, 1.7, 5.55, 0.78, 0.22, 0.32);
      k.box(paint('#41663b'), side * 0.832, 1.92, 5.55, 0.73, 0.13, 0.28);
      k.box(blue, side * 5, 2.62, 8.55, 1.8, 0.1, 0.09);
      for (let i = -5; i <= 5; i++) k.box(blue, side * 5 + i * 0.17, 1.7, 8.55, 0.04, 0.95, 0.04);
    }
    // Brushed aluminium wraps the nose of the canopy.
    block(k, silver, 0, 5.04, 7.1, 14, 0.76, 3.6);
    k.add(
      silver,
      new CylinderGeometry(0.39, 0.39, 14, 12),
      new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 5.42, 8.9),
    );
    for (const x of [-3, 0, 3]) k.box(light, x, 4.95, 7.82, 0.24, 0.1, 0.24);
    k.quad(
      { mat: 'sign', a: [0, 0, 0.72, 0] },
      [-1.38, 2.83, 5.33],
      [1.38, 2.83, 5.33],
      [1.38, 3.76, 5.33],
      [-1.38, 3.76, 5.33],
      signUV(
        'h',
        HORIZONTAL.findIndex((s) => s.zh === '徐展堂樓'),
      ),
    );
    k.at(0, 0, 11, 0, () => {
      stair(k, 8, 1.7, 4);
      // Brushed steel rails set in from the stone parapets.
      for (const x of [-2.5, 2.5]) {
        for (const t of [0, 0.5, 1]) k.box(silver, x, 1.7 * t, -4 * t, 0.06, 1.04, 0.06);
        k.add(
          silver,
          new CylinderGeometry(0.052, 0.052, Math.hypot(1.7, 4), 8),
          new Matrix4().makeRotationX(-Math.atan2(4, 1.7)).setPosition(x, 1.88, -2),
        );
        railing(k.world(x, 0, 0), k.world(x, 1.7, -4));
      }
    });
  });
}

export function buildCampusAccess(k: GeometryBuilder) {
  museumBridge(k);
  k.at(-195, 54.35, -60, -0.23, () => {
    station(k);
    k.at(-2.8, 0, 0, 0, () => {
      crossing(k);
      campusLanding(k);
    });
  });
}
