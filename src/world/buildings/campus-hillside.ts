/**
 * Old Halls sit above the museum, with May uphill of Eliot. The Shaw
 * Buildings share a podium above the library. Farther west the two student
 * residences face Pok Fu Lam Road below Westwood. The Lodge gate faces the
 * uphill side of the curve of University Drive. With the compressed street
 * still at z138 the survey centroid of the Lodge would sit in the road.
 *
 * Measurements: Lands Department outlines and heights below. Elevations:
 * references/files/{eliot-may-halls,tang-chi-ngong,run-run-shaw-building,
 * university-lodge}. AMO DM120 records the Old Halls' curved door pediments.
 * HKU's own descriptions count 24 and 20 floors for the occupied halls,
 * where the Lands records give 25 and 18. Keep the surveyed total heights.
 * https://www.starr.hku.hk/hall-history/
 * https://www.lhth.hku.hk/hall-life/
 * https://commons.wikimedia.org/wiki/File:Starr_Hall,_University_of_Hong_Kong.jpg
 * https://commons.wikimedia.org/wiki/File:Lady_Ho_Tung_Hall_of_HKU.JPG
 */
import { CylinderGeometry, Shape, ShapeGeometry, SphereGeometry, Vector2 } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { railing, ramp, roundPost, solid, triFan, triQuad } from '../colliders';
import { bankEdge, groundY, road, roadsNear } from '../layout';
import { beside } from '../streets/beside';
import { BRICK, IRON, PLASTER, STONE, cornice, move, paint, sash } from './arch';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const umber = paint('#523325'),
  slate = paint('#4e5558'),
  green = paint('#31624e'),
  brass = paint('#edcb80', 0.4, 0.55);
const cream: Style = { mat: 'concrete', c: hex('#efdfbc') };
const tile: Style = { mat: 'brick', c: hex('#8da8c8') };
const panel = fac(hex('#486663'), 0.63, 0.72, 3, 1.15, 3.4, 1.07, 3.2);

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}
function light(k: GeometryBuilder, z: number) {
  const [x, , p] = k.world(0, 0, z);
  addLight(x, p, 6, '#ffe5bb', 0.36);
}
export function plaque(k: GeometryBuilder, zh: string, y: number, z: number, w: number) {
  const i = HORIZONTAL.findIndex((s) => s.zh === zh);
  if (i < 0) throw new Error('Missing sign for ' + zh);
  const h = w / 5;
  k.box(umber, 0, y - 0.04, z, w + 0.09, h + 0.08, 0.09, 'n');
  k.quad(
    { mat: 'sign', a: [0, 0, 0.56, 0] },
    [-w / 2, y, z + 0.055],
    [w / 2, y, z + 0.055],
    [w / 2, y + h, z + 0.055],
    [-w / 2, y + h, z + 0.055],
    signUV('h', i),
  );
}
export function entrance(k: GeometryBuilder, z: number, label: string) {
  k.box(umber, 0, 0, z + 0.06, 1.95, 2.74, 0.16, 'n');
  for (const side of [-1, 1]) {
    k.box(PLASTER, side * 1.05, 0, z + 0.12, 0.19, 2.88, 0.26, 'n');
    k.box(brass, side * 0.13, 1.04, z + 0.16, 0.06, 0.55, 0.07, 'n');
  }
  if (label) plaque(k, label, 2.76, z + 0.26, 2.94);
  light(k, z + 0.7);
}

/** A solid flight climbs from the actual grade to a level threshold. Use
 * half-tread ramp contacts as in arch.steps. The sides are enclosed all the
 * way to the ground even where the library terrace drops away sharply. */
export function approach(
  k: GeometryBuilder,
  z: number,
  w: number,
  run: number,
  balustrade = false,
  { landing = 1.2, depth = 1, paving }: { landing?: number; depth?: number; paving?: number } = {},
) {
  const start = z + landing + run;
  const [x, y, p] = k.world(0, 0, start);
  const rise = y - (paving ?? groundY(x, p));
  const n = Math.max(2, Math.round(rise / 0.17));
  const step = run / n;
  // The ramp starts half a tread early, including at its downhill corner.
  k.box(STONE, 0, -rise - depth, start + step / 4, w, depth + 0.04, step / 2, 'b');
  if (landing) block(k, STONE, 0, -rise - depth, z + landing / 2, w + 0.24, rise + depth, landing);
  // A long flight across a dip can leave a navigable tunnel inside the
  // stone. Fill it to within one metre of the ramp, below the treads.
  if (!landing) {
    const sections = Math.ceil(rise);
    for (let i = 0; i < sections; i++)
      solid(
        k,
        0,
        -rise - depth,
        start - ((i + 0.5) * run) / sections,
        w,
        depth + (i * rise) / sections,
        run / sections,
      );
  }
  for (let i = 0; i < n; i++) {
    const top = ((i + 1) * rise) / n;
    k.box(STONE, 0, -rise - depth, start - (i + 0.5) * step, w, top + depth, step, 'b');
  }
  ramp(...k.world(0, -rise, start + step / 2), ...k.world(0, 0, start - run + step / 2), w / 2);
  ramp(...k.world(0, 0, start - run + step / 2), ...k.world(0, 0, start - run), w / 2);
  for (const side of [-1, 1]) {
    const a = side * (w / 2 + 0.055);
    // Without these sides, bullets and the camera can pass through the
    // taller flights when viewed from the lower terrace.
    const edge = (side * w) / 2;
    triFan([
      k.world(edge, -rise - depth, start),
      k.world(edge, -rise - depth, start - run),
      k.world(edge, 0, start - run),
      k.world(edge, -rise, start),
    ]);
    const posts = Math.ceil(run / (balustrade ? 0.34 : 1.68));
    const stone = balustrade ? PLASTER : IRON,
      thick = balustrade ? 0.123 : 0.067;
    for (let i = 0; i <= posts; i++)
      k.box(stone, a, (i / posts - 1) * rise - 0.08, start - (run * i) / posts, thick, 1.06, thick);
    k.sheet(
      stone,
      [a - thick, 1 - rise, start],
      [a + thick, 1 - rise, start],
      [a + thick, 1, start - run],
      [a - thick, 1, start - run],
    );
    const segments = Math.ceil(run / 1.68);
    for (let i = 0; i < segments; i++)
      railing(
        k.world(a, (i / segments - 1) * rise, start - (run * i) / segments),
        k.world(a, ((i + 1) / segments - 1) * rise, start - (run * (i + 1)) / segments),
      );
  }
}

function gable(k: GeometryBuilder, w: number, d: number, y: number, h: number) {
  const a = w / 2,
    b = d / 2;
  const triangle = new ShapeGeometry(new Shape([new Vector2(-b, 0), new Vector2(b, 0), new Vector2(0, h)]));
  for (const side of [-1, 1]) {
    k.at(0, y, 0, side === 1 ? 0 : Math.PI, () => {
      k.quad(slate, [-a, 0, b], [a, 0, b], [a, h, 0], [-a, h, 0], [0, 0, w, b]);
      triQuad(k.world(-a, 0, b), k.world(a, 0, b), k.world(a, h, 0), k.world(-a, h, 0));
    });
    k.at(side * a, y, 0, (side * Math.PI) / 2, () => {
      k.add(BRICK, triangle);
      triFan([k.world(-b, 0, 0), k.world(b, 0, 0), k.world(0, h, 0)]);
    });
  }
}

const top = (u: number) => 3.89 - 0.166 * u * u;
function oldHall(k: GeometryBuilder, may: boolean) {
  const w = 33.2,
    d = 8.2,
    eave = may ? 11.82 : 12.65;
  const floor = eave / 3;
  // Leave out the hidden caps at floor level. Their horizontal seam used
  // to flicker through the two bridge thresholds at the west gables.
  k.box(STONE, 0, -5, 0, w, 5, d, 't');
  k.box(BRICK, 0, 0, 0, w, eave, d, 'b');
  solid(k, 0, -5, 0, w, 5, d);
  solid(k, 0, 0, 0, w, eave, d);
  for (const side of [-1, 1]) {
    k.at(0, 0, 0, side === 1 ? 0 : Math.PI, () => {
      for (let n = 0; n < 3; n++) {
        for (let j = -6; j <= 6; j++) {
          if (!j && !n && side === 1) continue;
          const x = j * 2.53;
          if (n === 0 && k.buried(x, 0.52, d / 2 + 0.35)) continue;
          sash(k, x, 0.82 + n * floor, d / 2, n ? 1.03 : 1.24, n ? 1.92 : 1.87, j + n * 0.12, n === 0);
        }
        k.box(PLASTER, 0, (n + 1) * floor - 0.32, d / 2 + 0.05, w + 0.22, 0.13, 0.14, 'n');
      }
      for (const x of [-16.31, -4.1, 4.1, 16.31]) {
        block(k, BRICK, x, 0, d / 2 + 0.11, 0.61, eave, 0.26);
        for (let n = 0; n < 3; n++) k.box(PLASTER, x, n * floor + 0.05, d / 2 + 0.16, 0.72, 0.26, 0.32, 'n');
      }
      cornice(k, -16.85, 16.85, eave - 0.51, d / 2, 0.6);
    });
    k.at((side * w) / 2, 0, 0, (side * Math.PI) / 2, () => {
      for (const x of [-2.2, 0, 2.2])
        for (const n of [1, 2]) sash(k, x, 0.82 + n * floor, 0, 1.01, 1.9, 0.44 + n * 0.15 + x);
    });
    const a = side * (may ? 9.04 : 9.9),
      span = may ? 14.3 : 12.5;
    block(k, BRICK, a, -4.8, 4.9, span, 4.34, 1.46);
    block(k, STONE, a, -0.46, 4.9, span + 0.05, 0.14, 1.5);
    block(k, green, a, -0.32, 4.97, span - 0.25, 0.54, 0.87);
    for (let i = 1; i <= 2; i++) {
      const y = i * floor;
      block(k, STONE, side * 9, y, 4.66, 9.48, 0.18, 1.12);
      k.box(PLASTER, side * 9, y + 0.95, 5.12, 9.48, 0.085, 0.1);
      for (let t = -12; t <= 12; t++) k.box(PLASTER, side * 9 + t * 0.39, y + 0.17, 5.12, 0.049, 0.81, 0.049);
      railing(k.world(side * 9 - 4.7, y, 5.12), k.world(side * 9 + 4.7, y, 5.12));
    }
    const x = side * 12.65;
    block(k, BRICK, x, eave, 0, 0.93, 2.95, 0.8);
    k.box(PLASTER, x, eave + 2.83, 0, 1.08, 0.17, 0.94);
  }
  gable(k, w + 0.42, d + 0.45, eave, may ? 1.87 : 2.14);
  entrance(k, 4.1, may ? 'MAY HALL' : 'ELIOT HALL');
  // Curved central pediment above the entrance.
  for (let i = 0; i < 10; i++) {
    const a = i * 0.34 - 1.7,
      b = a + 0.34;
    k.quad(PLASTER, [a, top(a), 4.43], [b, top(b), 4.43], [b, top(b) + 0.22, 4.43], [a, top(a) + 0.22, 4.43]);
  }
  for (let i = -9; i <= 9; i++) k.box(PLASTER, i * 0.17, eave - 0.495, 4.31, 0.1, 0.19, 0.21, 'n');
  // Both Old Halls have a segmental pediment standing proud of the roof.
  for (let i = 0; i < 16; i++) {
    const a = i * 0.3 - 2.4,
      b = a + 0.3;
    const arch = (x: number) => eave + 1.19 - 0.197 * x * x;
    k.quad(BRICK, [a, eave - 0.3, 4.34], [b, eave - 0.3, 4.34], [b, arch(b), 4.34], [a, arch(a), 4.34]);
    k.quad(PLASTER, [a, arch(a), 4.36], [b, arch(b), 4.36], [b, arch(b) + 0.25, 4.36], [a, arch(a) + 0.25, 4.36]);
    k.quad(slate, [a, arch(a) + 0.25, 4.36], [b, arch(b) + 0.25, 4.36], [b, eave + 1, 1.6], [a, eave + 1, 1.6]);
    // A glider can land on the cap as well as on the main roof.
    triQuad(
      k.world(a, arch(a) + 0.25, 4.36),
      k.world(b, arch(b) + 0.25, 4.36),
      k.world(b, eave + 1, 1.6),
      k.world(a, eave + 1, 1.6),
    );
  }
  if (may) {
    approach(k, 4.1, 3.25, 3.25);
    return;
  }
  // Split Eliot's approach around a stepped circular planting bed. Each
  // flight meets a different height on the crossfall towards the drive.
  block(k, STONE, 0, -4, 4.7, 1.92, 4, 1.2);
  for (const side of [-1, 1]) k.at(side * 2.22, 0, 0, 0, () => approach(k, 4.1, 2.28, 6.25, true));
  for (let i = 0; i < 3; i++) {
    const z = 6.4 + i * 1.92,
      y = -0.46 - i * 0.62;
    k.add(STONE, new CylinderGeometry(0.94, 0.94, y + 4, 16), move(0, (y - 4) / 2, z));
    k.add(green, new CylinderGeometry(0.65, 0.78, 0.35, 12), move(0, y + 0.17, z));
    roundPost(k, 0, -4, z, 0.94, y + 4.35);
  }
}

function balcony(k: GeometryBuilder, x: number, z: number) {
  block(k, STONE, x, 4.02, z + 0.58, 2.84, 0.24, 1.16);
  for (const side of [-1, 1]) {
    k.box(STONE, x + side * 1.3, 4.26, z + 1.04, 0.23, 0.86, 0.23);
    k.box(STONE, x + side * 1.3, 5.1, z + 0.56, 0.25, 0.15, 1.22);
  }
  for (let n = -4; n <= 4; n++) k.box(PLASTER, x + n * 0.255, 4.26, z + 1.04, 0.12, 0.84, 0.13);
  k.box(STONE, x, 5.1, z + 1.04, 2.88, 0.15, 0.26);
  solid(k, x, 4.26, z + 1.04, 2.84, 0.99, 0.21);
}
function school(k: GeometryBuilder) {
  block(k, STONE, 0, -4, 0, 11.8, 16.55, 10.6);
  for (const side of [-1, 1]) {
    k.at(0, 0, 0, side === 1 ? 0 : Math.PI, () => {
      for (const x of [-4.4, -2.26, 0, 2.26, 4.4]) {
        for (let i = 0; i < 3; i++) {
          if (!x && !i && side === 1) continue;
          sash(k, x, 0.89 + i * 4, 5.3, 1.36, 2.25, 0.27 + x + i * 0.04, false, PLASTER);
        }
      }
      cornice(k, -6.16, 6.16, 12.19, 5.3, 0.77);
    });
    k.at(side * 5.9, 0, 0, (side * Math.PI) / 2, () => {
      for (const x of [-3.36, -1.08, 1.08, 3.36])
        for (let i = 0; i < 3; i++) sash(k, x, 0.95 + i * 4, 0, 1.38, 2.18, 0.67 + x + i * 0.15, false, PLASTER);
      for (const x of [-1.86, 1.86]) balcony(k, x, 0);
    });
  }
  block(k, PLASTER, 0, 12.53, 0, 12.45, 0.37, 11.35);
  entrance(k, 5.3, '鄧志昂樓');
  balcony(k, 0, 5.3);
  approach(k, 5.3, 3.26, 3.78);
}

// Jan 2021 Bonham Road photograph. The closed street gate is at the
// foot of the hill, not a low arch across the school door upstairs.
function schoolGate(k: GeometryBuilder) {
  const pfl = road('PFL');
  const near = roadsNear(130, -34, 16).find((n) => n.road === pfl);
  if (!near) throw Error('Missing Bonham Road by the School of Chinese');
  const i = near.i;
  const [x, y, z] = beside(pfl, i, -bankEdge(pfl, i, -1), 0.16);
  k.at(x, y, z, Math.atan2(-pfl.tz[i], pfl.tx[i]), () => {
    const jade = paint('#37766d', 0.44, 0.12);
    const glazed = paint('#5b9b89', 0.39, 0.17);
    for (const side of [-1, 1]) {
      const post = side * 1.68;
      block(k, cream, post, -0.42, 0.21, 0.54, 3.77, 0.73);
      block(k, STONE, post, -0.34, 0.28, 0.69, 0.88, 0.84);
      k.box(PLASTER, post, 2.75, 0.21, 0.69, 0.14, 0.88);
      k.box(STONE, post, 0.45, 0.26, 0.74, 0.14, 0.93);
      k.box(PLASTER, post, 0.68, 0.58, 0.39, 1.92, 0.042, 'n');
      k.box(umber, post, 3.53, 0.38, 0.37, 0.19, 0.83);
    }
    // A short flight is visible behind the ironwork, ending at the wall.
    k.box(slate, 0, -0.18, 0.12, 2.86, 3.04, 0.19, 'tbnew');
    for (let j = 0; j < 4; j++) k.box(STONE, 0, 0.17 * j, 0.45 - 0.065 * j, 2.79, 0.18, 0.14, 'nb');
    for (const side of [-1, 1]) {
      k.box(STONE, side * 0.89, 0.18, 0.48, 0.043, 1.36, 0.052, 'tb');
      k.box(STONE, side * 0.89, 1.49, 0.39, 0.066, 0.067, 0.29, 'n');
    }
    for (let n = -9; n <= 9; n++)
      k.box(IRON, n * 0.149, 0.06, 0.58, 0.04, 2.25 - 0.15 * Math.cos(n * 0.42), 0.055, 'tb');
    for (const h of [0.17, 0.33, 1.9, 2.07]) k.box(IRON, 0, h, 0.58, 2.86, 0.051, 0.064, 'n');
    solid(k, 0, -0.33, 0.31, 2.87, 2.62, 0.59);
    block(k, cream, 0, 2.82, 0.28, 4.25, 0.71, 0.8);
    plaque(k, 'TANG CHI NGONG SCHOOL OF CHINESE', 2.89, 0.75, 2.82);
    block(k, umber, 0, 3.65, 0.33, 4.86, 0.17, 1.36);
    for (let n = -9; n <= 9; n++) {
      const dx = n * 0.246;
      k.box(cream, dx, 3.52, 0.87, 0.12, 0.13, 0.28, 'n');
      k.box(glazed, dx, 3.8, 0.98, 0.126, 0.135, 0.26, 'n');
    }
    k.box(jade, 0, 3.81, 0.33, 4.94, 0.22, 1.39);
    k.box(jade, 0, 4.02, 0.23, 4.78, 0.19, 0.87);
    k.box(glazed, 0, 4.21, 0.11, 4.33, 0.21, 0.37);
    for (const side of [-1, 1]) {
      k.box(glazed, side * 2.29, 4, 0.25, 0.34, 0.34, 1.44);
      k.box(jade, side * 2.05, 4.18, 0.17, 0.29, 0.52, 0.52);
      k.box(glazed, side * 2.15, 4.63, 0.14, 0.42, 0.17, 0.55);
    }
    solid(k, 0, 3.82, 0.32, 4.94, 0.56, 1.39);
  });
}

function lodge(k: GeometryBuilder) {
  block(k, cream, 0, -5, 0, 18.6, 12.44, 9.36);
  block(k, PLASTER, 0, 7.44, 0, 19.2, 0.26, 10.05);
  for (const side of [-1, 1]) {
    k.at(0, 0, 0, side === 1 ? 0 : Math.PI, () => {
      for (const x of [-7.75, -5.54, -3.34, 0, 3.34, 5.54, 7.75]) {
        if (x && !k.buried(x, 0.72, 4.94)) sash(k, x, 1.08, 4.68, 1.19, 1.79, 0.55 + x);
        sash(k, x, 4.65, 4.68, 1.21, 1.93, 0.81 - x);
      }
      k.box(PLASTER, 0, 3.8, 4.72, 18.84, 0.21, 0.31, 'n');
    });
    k.at(side * 9.3, 0, 0, (side * Math.PI) / 2, () => {
      for (const x of [-2, 0, 2]) sash(k, x, 4.6, 0, 1.05, 1.92, 0.33 + x);
    });
  }
  entrance(k, 4.68, '');
  k.at(-4.85, 0, 0, 0, () => plaque(k, '1 UNIVERSITY DRIVE', -1.09, 10.28, 2.44));
  block(k, PLASTER, 0, 3.57, 5.52, 5.44, 0.24, 2.42);
  approach(k, 4.68, 3.62, 3.6);
  for (const side of [-1, 1]) {
    block(k, cream, side * 6.64, -6, 10.05, 7.8, 5.6, 0.37);
    block(k, PLASTER, side * 6.64, -0.4, 10.05, 7.86, 0.21, 0.46);
    block(k, cream, side * 2.95, -6, 10.05, 0.58, 6.06, 0.63);
    k.box(IRON, side * 2.95, 0.06, 10.05, 0.2, 0.38, 0.23);
    k.box(brass, side * 2.95, 0.44, 10.05, 0.34, 0.31, 0.36);
    block(k, green, side * 6.54, -2.4, 9.51, 6.64, 2.31, 0.84);
  }
  for (let i = -5; i <= 5; i++) {
    k.box(green, i * 0.49, -3.45, 10.05, 0.036, 2.96, 0.06);
    for (let n = 0; n < 3; n++)
      k.box(green, i * 0.49 + (n % 2 ? 0.09 : -0.09), 0.67 * n - 2.41, 10.055, 0.36, 0.034, 0.061);
  }
  for (const y of [-2.8, -1.48, -0.53]) k.box(green, 0, y, 10.05, 5.5, 0.055, 0.09);
  solid(k, 0, -3.45, 10.05, 5.5, 2.96, 0.1);
}

// The brothers' two matching blocks share the Shaw Podium. Set the
// threshold above the steep rear library slope.
// https://www.giving.hku.hk/zh/named-building/the-shaws-buildings
function shaw(k: GeometryBuilder, runme: boolean) {
  const h = runme ? 24.9 : 22.3,
    floor = (h - 0.42) / 6;
  const w = 26.6,
    d = 15;
  block(k, STONE, 0, -13, 0, w, 13, d);
  block(k, tile, 0, 0, 0, w, h, d);
  for (const side of [-1, 1]) {
    k.at(0, 0, 0, side === 1 ? 0 : Math.PI, () => {
      for (const x of [-6.42, 6.42]) {
        const glass = fac(hex('#73555c'), 0.22 + x, 0.48, 3, 1.75, floor, 1.69, 1.61);
        k.box(glass, x, 0, 7.53, 10.5, h - 0.42, 0.07, 'tbnew');
        for (let n = 0; n < 6; n++) k.box(tile, x, n * floor + floor * 0.55 + 0.86, 7.76, 10.8, 0.42, 0.58, 'n');
      }
    });
    k.at((side * w) / 2, 0, 0, (side * Math.PI) / 2, () => {
      for (const x of [-4.7, 4.7]) {
        const glass = fac(hex('#73555c'), 0.18 + x, 0.42, 3, 1.8, floor, 1.7, 1.52);
        k.box(glass, x, 0, 0.03, 3.6, h - 0.42, 0.07, 'tbnew');
      }
    });
  }
  if (runme) return;
  // Set the doors back to fit a flight below Recast's 40-degree limit
  // between the library and the upper edge of the cutting.
  k.at(-17.5, 0, -0.4, 0, () => {
    block(k, STONE, 0, -13, 0, 8.4, 13, 14);
    block(k, tile, 0, 0, -0.11, 8.4, 16.4, 13.78);
    k.box(panel, 0, 0, 6.82, 7.64, 3.4, 0.12, 'tbnew');
    block(k, tile, 0, 3.4, 5.53, 8.4, 1.29, 3.02);
    plaque(k, 'THE SHAW BUILDINGS', 3.5, 7.1, 5.34);
    k.box(fac(hex('#59454d'), 0.12, 0.48, 3, 1.65, 3.7, 1.59, 1.52), 0, 4.8, 6.83, 6.6, 11.1, 0.07, 'tbnew');
    for (const side of [-1, 1]) {
      block(k, tile, side * 3.74, 0, 5.55, 0.92, 3.4, 2.9);
      // Stepped planters flank the approach on the library side.
      for (let i = 0; i < 7; i++) {
        // Leave the top of the western side open to Innovation Wing Two.
        if (side === 1 && i < 5) continue;
        const x = side * (3.64 + i * 0.16),
          y = 0.42 - i * 1.48,
          z = 8.1 + i * 1.9;
        block(k, tile, x, -11, z, 1.74 + i * 0.32, 11 + y, 1.9);
        block(k, green, x, y, z, 1.55 + i * 0.32, 0.51, 1.62);
        if (i !== 1 && i !== 4) continue;
        k.add(IRON, new CylinderGeometry(0.053, 0.064, 1.42, 8), move(x, y + 1.1, z));
        roundPost(k, x, y + 0.46, z, 0.064, 1.56);
        k.add(cream, new SphereGeometry(0.22, 8, 6), move(x, y + 1.95, z));
      }
    }
    light(k, 7.8);
    // Keep a turning space past the western rail onto the gallery.
    k.at(-0.44, 0, 0, 0, () => approach(k, 7, 4.44, 14.7));
  });
}

function residence(k: GeometryBuilder, starr: boolean) {
  const h = starr ? 76.3 : 62.8,
    rows = starr ? 23 : 19;
  const wall = hex(starr ? '#e4d5c8' : '#e4cfc3');
  const band = paint(starr ? '#975567' : '#eee4d9');
  const main: Style = { mat: 'concrete', c: wall };
  const floor = (h - 6.1) / rows;
  block(k, main, 0, -7, 0, 7, 11.5, 21);
  block(k, main, 0, 4.5, 0, 7, h - 6.1, 21);
  for (const side of [-1, 1]) {
    k.at(side * 3.5, 4.5, 0, (side * Math.PI) / 2, () => {
      k.box(fac(hex('#806e64'), 0.43, 0.65, 3, 2.1, 4.5, 1.45, 2.96), 0, -4.5, 0.02, 21, 4.5, 0.08, 'tbnew');
      for (let j = -1; j <= 1; j++) k.box(main, j * 8.4, -4.5, 0.085, 0.29, 4.5, 0.21, 'n');
      k.box(band, 0, -0.52, 0.17, 21, 0.51, 0.36, 'n');
      const face = fac(wall, 0.72 + side, 0.59, 0, 2.1, floor, 1.72, 1.19);
      k.box(face, 0, 0, 0.02, 21, rows * floor, 0.06, 'tbnew');
      for (let n = 0; n < rows; n++) {
        const y = n * floor + 0.69;
        if (starr) {
          k.box(band, side * 8.43, y, 0.22, 4.1, 0.26, 0.6, 'n');
          k.box(main, -side * 2.1, y, 0.12, 4.15, 0.21, 0.27, 'n');
        } else k.box(band, 0, y, 0.13, 21, 0.14, 0.32, 'n');
      }
      if (starr)
        k.box(
          fac(hex('#a9988f'), 0.2, 0.25, 1, 4.2, floor, 4, 1.16),
          -side * 2.1,
          0.02,
          0.08,
          4.2,
          rows * floor - 0.03,
          0.09,
          'tbnew',
        );
    });
  }
  block(k, main, 0, h - 1.6, -6, 6.4, 1.6, 7.2);
  block(k, main, 0, -3, 10.9, 6.87, 3, 0.8);
  block(k, starr ? panel : main, 0, 0, 10.9, 6.87, 4.5, 0.8);
  if (!starr) k.box(panel, 0, 0, 11.34, 5.75, 3.4, 0.09, 'n');
  k.box(fac(wall, 0.47, 0.4, 3, 1.7, floor, 1.21, 1.17), 0, 4.5, 10.53, 3.4, rows * floor, 0.08, 'tbnew');
  if (starr) {
    const frame = paint('#106757');
    block(k, panel, 0, 4.5, 11.24, 6.87, 4.48, 1.49);
    for (let i = -3; i <= 3; i++) k.box(frame, i * 1.12, 4.65, 12.01, 0.12, 4.36, 0.13);
    block(k, frame, 0, 8.89, 11.29, 7.22, 0.37, 1.9);
  }
  block(k, starr ? band : PLASTER, 0, 3.47, 12.43, 7.52, 1.34, 3.21);
  for (const x of [-2.79, 2.79]) {
    k.add(PLASTER, new CylinderGeometry(0.28, 0.28, 4.46, 10), move(x, 1.24, 13.32));
    roundPost(k, x, -0.99, 13.32, 0.28, 4.46);
  }
  plaque(k, starr ? 'STARR HALL' : 'LADY HO TUNG HALL', 3.55, 14.1, 5.22);
  light(k, 12.25);
  approach(k, 11.3, 4.38, 2.36);
}

/** Y is the local entrance threshold, not the bottom of the substructure. */
export const hillsideSites = [
  { name: 'Eliot Hall', surveyId: '3244215961T20050430', x: 117.5, y: 60.25, z: 64.3, ry: Math.PI + 0.33 },
  { name: 'May Hall', surveyId: '3245015935T20050430', x: 122.1, y: 65.25, z: 80.5, ry: Math.PI + 0.33 },
  { name: 'University Lodge', surveyId: '3248415827T20050430', x: 139.5, y: 77.1, z: 119.25, ry: 0.22 },
  { name: 'Tang Chi Ngong', surveyId: '3246416079T20050430', x: 132, y: 57.2, z: -2, ry: Math.PI - 0.09 },
  { name: 'Run Run Shaw Building', surveyId: '3225915957T20050430', x: 15, y: 67.4, z: 69.1, ry: Math.PI },
  { name: 'Runme Shaw Building', surveyId: '3232315953T20050430', x: 52, y: 67.4, z: 67.8, ry: Math.PI },
  { name: 'Starr Hall', surveyId: '3172816109T20050430', x: -301, y: 52.2, z: -28, ry: -0.14 },
  { name: 'Lady Ho Tung Hall', surveyId: '3177216142T20050430', x: -271, y: 50.5, z: -42, ry: -0.14 },
] as const;
export function buildHillside(k: GeometryBuilder) {
  const ground = k.ground;
  k.ground = groundY;
  schoolGate(k);
  for (const { x, y, z, ry, name } of hillsideSites)
    k.at(x, y, z, ry, () => {
      switch (name) {
        case 'Eliot Hall':
        case 'May Hall':
          oldHall(k, name === 'May Hall');
          break;
        case 'University Lodge':
          lodge(k);
          break;
        case 'Tang Chi Ngong':
          school(k);
          break;
        case 'Run Run Shaw Building':
        case 'Runme Shaw Building':
          shaw(k, name === 'Runme Shaw Building');
          break;
        case 'Starr Hall':
        case 'Lady Ho Tung Hall':
          residence(k, name === 'Starr Hall');
          break;
      }
    });
  k.ground = ground;
}
