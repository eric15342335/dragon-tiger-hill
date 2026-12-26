/**
 * Chinese Rhenish Church Hong Kong 中華基督教禮賢會香港堂, 86A Bonham Road.
 * Completed 1914, blending Gothic and Romanesque revival details.
 * Lands Department footprint: 3253116123T20050430 (base 55.4, top 77.3, h = 21.9 m).
 * Local -Z faces NNW straight onto Bonham Road; +X runs ENE along Bonham Road.
 * Colours and articulation follow Wikimedia Commons photos of 86A Bonham Road:
 * warm pinkish-tan brickwork, cream plaster buttresses/pilasters/crenellations,
 * dark forest-green white-mullioned windows, bright crimson-red gable roof,
 * projecting pointed-arch Gothic portico with balcony terrace, open bellcote
 * housing a bronze bell, and a gold cross crowning the front gable.
 */
import { CylinderGeometry, ExtrudeGeometry, LatheGeometry, Matrix4, Path, Shape, Vector2 } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { hex } from '../../core/geometry/geometry-builder';
import { railing, ramp, solid, triFan, triQuad, triShape } from '../colliders';
import { groundY } from '../layout';
import { IRON, move, paint } from './arch';
import type { Footprint } from './city';
import { HORIZONTAL, signUV } from './signs';

const CHURCH_BRICK: Style = { mat: 'concrete', c: hex('#dfcab8') };
const TRIM = paint('#ece3cf', 0.8, 0.02);
const RED_ROOF = paint('#b81d24', 0.55, 0.14);
const WIN_GREEN = paint('#1f3a2e', 0.3, 0.28);
const DOOR_WOOD = paint('#4c261d', 0.72, 0.05);
const FORECOURT_TILE = paint('#c7ae91', 0.84, 0.02);
const PLANTER_BORDER = paint('#9a8976', 0.86, 0.02);
const SHRUB_GREEN = paint('#365e29', 0.9, 0.0);
const BENCH_WOOD = paint('#754a2e', 0.76, 0.04);
const BRONZE = paint('#4d3c2b', 0.42, 0.72);
const GOLD = paint('#d9b24c', 0.28, 0.85);
const STAINED: readonly Style[] = [
  paint('#a83232', 0.32, 0.12),
  paint('#c98f2e', 0.32, 0.12),
  paint('#28598a', 0.32, 0.12),
  paint('#2f7349', 0.32, 0.12),
];

const NAVE_W = 10.2;
const NAVE_D = 17.0;
const NAVE_Z = 4.5; // z in [-4.0, +13.0]
const EAVE_Y = 13.2;
const RIDGE_Y = 17.2;
const TOTAL_H = 21.9;

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

/** Multi-pane dark forest-green window framed in cream plaster with white cross-mullions. */
function churchWindow(k: GeometryBuilder, x: number, y: number, z: number, w: number, h: number, arched = false) {
  // Cream outer sill and frame.
  k.box(TRIM, x, y - 0.14, z + 0.08, w + 0.36, 0.16, 0.22);
  k.box(TRIM, x - w / 2 - 0.09, y, z + 0.06, 0.18, h, 0.16);
  k.box(TRIM, x + w / 2 + 0.09, y, z + 0.06, 0.18, h, 0.16);
  k.box(TRIM, x, y + h, z + 0.06, w + 0.36, 0.18, 0.18);
  // Dark green glass recessed slightly inside the frame.
  k.box(WIN_GREEN, x, y, z + 0.04, w, h, 0.08);
  // White vertical & horizontal mullions.
  for (const dx of [-w * 0.22, w * 0.22]) k.box(TRIM, x + dx, y, z + 0.09, 0.06, h, 0.04);
  for (let i = 1; i <= 2; i++) k.box(TRIM, x, y + (h * i) / 3, z + 0.09, w, 0.06, 0.04);
  if (arched) {
    const cap = new Shape();
    cap.absarc(0, 0, w / 2 + 0.18, 0, Math.PI, false);
    cap.absarc(0, 0, w / 2 - 0.02, Math.PI, 0, true);
    k.add(
      TRIM,
      new ExtrudeGeometry(cap, { depth: 0.16, bevelEnabled: false, curveSegments: 10 }),
      move(x, y + h * 0.72, z),
    );
  }
}

/** Thick extruded Gothic pointed-arch wall opening. */
function gothicArchWall(
  k: GeometryBuilder,
  w: number,
  h: number,
  archW: number,
  springY: number,
  apexY: number,
  depth: number,
) {
  const hw = w / 2;
  const ahw = archW / 2;
  const shape = new Shape([new Vector2(-hw, 0), new Vector2(hw, 0), new Vector2(hw, h), new Vector2(-hw, h)]);
  const hole = new Path();
  hole.moveTo(-ahw, 0.001);
  hole.lineTo(ahw, 0.001);
  hole.lineTo(ahw, springY);
  hole.quadraticCurveTo(ahw * 0.92, (springY + apexY) * 0.56, 0, apexY);
  hole.quadraticCurveTo(-ahw * 0.92, (springY + apexY) * 0.56, -ahw, springY);
  hole.lineTo(-ahw, 0.001);
  shape.holes.push(hole);
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
  k.add(CHURCH_BRICK, g, move(0, 0, -depth / 2));

  // Cream plaster arch border proud of both faces so the Gothic opening reads cleanly.
  const b = 0.16;
  const trimShape = new Shape();
  trimShape.moveTo(-ahw - b, 0);
  trimShape.lineTo(-ahw - b, springY + 0.04);
  trimShape.quadraticCurveTo(-(ahw + b) * 0.92, (springY + apexY + b) * 0.56, 0, apexY + b);
  trimShape.quadraticCurveTo((ahw + b) * 0.92, (springY + apexY + b) * 0.56, ahw + b, springY + 0.04);
  trimShape.lineTo(ahw + b, 0);
  trimShape.lineTo(ahw, 0);
  trimShape.lineTo(ahw, springY);
  trimShape.quadraticCurveTo(ahw * 0.92, (springY + apexY) * 0.56, 0, apexY);
  trimShape.quadraticCurveTo(-ahw * 0.92, (springY + apexY) * 0.56, -ahw, springY);
  trimShape.lineTo(-ahw, 0);
  trimShape.closePath();
  const tg = new ExtrudeGeometry(trimShape, { depth: depth + 0.06, bevelEnabled: false, curveSegments: 10 });
  k.add(TRIM, tg, move(0, 0, -(depth + 0.06) / 2));
}

function forecourtAndBase(k: GeometryBuilder) {
  const stairX = 5.38;
  const stairW = 2.16;
  const zTop = -6.0;
  const zBot = -10.6;
  const run = zTop - zBot;

  // Full solid stone rubble retaining base & tiled forecourt split cleanly around the stair cutout
  // (x in [4.3, 6.46], z in [-10.8, -6.0]) so the entrance stairs are completely walkable.
  for (const [x, z, w, d] of [
    [-1.3, -7.4, 11.2, 6.8],
    [5.6, -5.0, 2.6, 2.0],
    [6.68, -8.4, 0.44, 4.8],
    [0, NAVE_Z, NAVE_W + 0.4, NAVE_D + 0.6],
  ]) {
    block(k, { mat: 'rubble' }, x, -6, z, w, 5.84, d);
    block(k, FORECOURT_TILE, x, -0.16, z, w, 0.16, d);
  }

  // Cream plastered parapet wall along Bonham Road (-Z at z = -10.6), leaving opening on the east side for steps.
  block(k, TRIM, -1.5, 0, -10.61, 10.8, 1.15, 0.38);
  block(k, PLANTER_BORDER, -1.5, 1.15, -10.61, 10.96, 0.14, 0.48);
  // West return parapet along the Barracks side.
  block(k, TRIM, -6.71, 0, -7.2, 0.38, 1.15, 6.45);
  block(k, PLANTER_BORDER, -6.71, 1.15, -7.2, 0.48, 0.14, 6.55);
  // East return parapet behind the stairs.
  block(k, TRIM, 6.71, 0, -5.0, 0.38, 1.15, 2.0);
  // Corner piers flanking the Bonham Road stair opening.
  block(k, TRIM, 4.08, 0, -10.61, 0.46, 1.4, 0.52);
  block(k, TRIM, 6.67, 0, -10.61, 0.46, 1.4, 0.52);

  // Prominent maroon-and-gold wall plaque 禮賢會香港堂 facing Bonham Road.
  const wallSign = HORIZONTAL.findIndex((s) => s.zh === '禮賢會香港堂');
  if (wallSign >= 0) {
    k.at(-1.8, 0, -10.8, Math.PI, () => {
      k.box(PLANTER_BORDER, 0, -1.35, 0.05, 4.6, 1.02, 0.1);
      k.quad(
        { mat: 'sign', a: [0, 0, 0.5, 0] },
        [-2.22, -1.27, 0.11],
        [2.22, -1.27, 0.11],
        [2.22, -0.41, 0.11],
        [-2.22, -0.41, 0.11],
        signUV('h', wallSign),
      );
    });
  }

  // Solid walkable granite entrance staircase recessed into the east corner of the forecourt
  // rising from the actual grade at Bonham Road up to forecourt level (y = 0.0).
  const [toeX, toeY, toeZ] = k.world(stairX, 0, zBot);
  const rise = Math.max(0.4, toeY - groundY(toeX, toeZ));
  const steps = Math.max(2, Math.round(rise / 0.17));
  const step = run / steps;
  // Half-tread apron meeting the sloping ground at the stair toe.
  k.box(PLANTER_BORDER, stairX, -rise - 0.8, zBot - step / 4, stairW, 0.84, step / 2, 'b');
  for (let i = 0; i < steps; i++) {
    const sy = -rise + ((i + 1) * rise) / steps;
    const sz = zBot + (i + 0.5) * step;
    k.box(PLANTER_BORDER, stairX, -rise - 0.8, sz, stairW, sy + rise + 0.8, step + 0.02, 'b');
  }
  // Fill the solid wedge under the steps so bullets/camera cannot enter beneath the flight.
  const sections = Math.ceil(rise);
  for (let i = 0; i < sections; i++) {
    solid(
      k,
      stairX,
      -rise - 0.8,
      zBot + ((i + 0.5) * run) / sections,
      stairW,
      0.8 + (i * rise) / sections,
      run / sections,
    );
  }
  ramp(...k.world(stairX, -rise, zBot - step / 2), ...k.world(stairX, 0, zTop - step / 2), stairW / 2);
  ramp(...k.world(stairX, 0, zTop - step / 2), ...k.world(stairX, 0, zTop), stairW / 2);
  for (const side of [-1, 1]) {
    const edge = stairX + (side * stairW) / 2;
    triFan([
      k.world(edge, -rise - 0.8, zBot),
      k.world(edge, -rise - 0.8, zTop),
      k.world(edge, 0, zTop),
      k.world(edge, -rise, zBot),
    ]);
    const sx = edge - side * 0.06;
    for (let p = 0; p <= 4; p++) {
      const t = p / 4;
      k.box(IRON, sx, -rise + t * rise - 0.05, zBot + t * run, 0.055, 1.02, 0.055);
    }
    k.sheet(IRON, [sx, -rise + 0.95, zBot], [sx, 0.95, zTop], [sx, 1.0, zTop], [sx, -rise + 1.0, zBot]);
    railing(k.world(sx, -rise, zBot), k.world(sx, 0, zTop));
  }

  // Forecourt planter beds with low green shrubs + two wooden benches (all solid).
  for (const [bx, bz] of [
    [-4.8, -9.2],
    [-4.8, -5.8],
    [1.8, -9.2],
  ]) {
    block(k, PLANTER_BORDER, bx, 0, bz, 2.0, 0.48, 0.95);
    k.box(SHRUB_GREEN, bx, 0.48, bz, 1.68, 0.62, 0.72);
    solid(k, bx, 0.48, bz, 1.68, 0.62, 0.72);
  }
  for (const bx of [-3.6, 1.2]) {
    block(k, BENCH_WOOD, bx, 0, -7.6, 1.65, 0.46, 0.48);
    k.box(BENCH_WOOD, bx, 0.46, -7.39, 1.65, 0.36, 0.08);
    solid(k, bx, 0.46, -7.39, 1.65, 0.36, 0.08);
  }
}

function naveAndRoof(k: GeometryBuilder) {
  // Full solid brick sanctuary core (y = 0 .. 13.2).
  block(k, CHURCH_BRICK, 0, 0, NAVE_Z, NAVE_W, EAVE_Y, NAVE_D);

  // Corner cream plaster buttress piers.
  for (const sx of [-1, 1]) {
    for (const sz of [NAVE_Z - NAVE_D / 2, NAVE_Z + NAVE_D / 2]) {
      block(k, TRIM, sx * (NAVE_W / 2 - 0.1), 0, sz, 0.72, EAVE_Y + 0.9, 0.72);
    }
  }

  // Side walls (+X and -X): 5 bays with pilasters, lower arched & upper rectangular windows, stepped parapet & medallions.
  const baySpan = (NAVE_D - 1.2) / 5;
  for (const side of [-1, 1]) {
    k.at(side * (NAVE_W / 2), 0, NAVE_Z, (side * Math.PI) / 2, () => {
      // Mid-height horizontal plaster string course & upper eave cornice.
      k.box(TRIM, 0, 5.15, 0.08, NAVE_D, 0.32, 0.2);
      k.box(TRIM, 0, EAVE_Y - 0.3, 0.12, NAVE_D + 0.2, 0.36, 0.28);
      // Crenellated plaster parapet along eaves (solid).
      block(k, TRIM, 0, EAVE_Y, -0.18, NAVE_D, 0.95, 0.44);
      for (let i = 0; i < 12; i++) {
        const mx = -NAVE_D / 2 + 0.75 + i * 1.41;
        k.box(TRIM, mx, EAVE_Y + 0.95, -0.18, 0.65, 0.34, 0.44);
      }
      // 5 window bays divided by vertical pilasters + circular roof medallions.
      for (let i = 0; i <= 5; i++) {
        const px = -(NAVE_D - 1.2) / 2 + i * baySpan;
        k.box(TRIM, px, 0, 0.12, 0.44, EAVE_Y, 0.28);
      }
      for (let i = 0; i < 5; i++) {
        const wx = -(NAVE_D - 1.2) / 2 + (i + 0.5) * baySpan;
        churchWindow(k, wx, 1.3, 0, 1.68, 2.75, true);
        churchWindow(k, wx, 6.2, 0, 1.68, 3.85, false);
        // Ornamental recessed circular plaster medallion along parapet.
        k.add(
          PLANTER_BORDER,
          new CylinderGeometry(0.28, 0.28, 0.14, 12),
          new Matrix4().makeRotationX(Math.PI / 2).setPosition(wx, EAVE_Y + 0.46, 0.07),
        );
      }
    });
  }

  // Rear (+Z) solid brick wall with simple high windows.
  k.at(0, 0, NAVE_Z + NAVE_D / 2, 0, () => {
    for (const wx of [-2.4, 2.4]) churchWindow(k, wx, 6.2, 0, 1.5, 3.4, false);
  });

  // Solid triangular gable walls (front at z = -4.0, rear at z = +13.0).
  // Keep peak 4 cm below the roof ridge so brick never pokes through the roof slope.
  const gableShape = new Shape([
    new Vector2(-NAVE_W / 2 - 0.05, 0),
    new Vector2(NAVE_W / 2 + 0.05, 0),
    new Vector2(0, RIDGE_Y - EAVE_Y - 0.04),
  ]);
  const gableGeo = new ExtrudeGeometry(gableShape, { depth: 0.55, bevelEnabled: false });
  for (const gz of [-4.0, 12.45]) {
    k.add(CHURCH_BRICK, gableGeo, move(0, EAVE_Y, gz));
    triShape(k, gableGeo, move(0, EAVE_Y, gz));
  }

  // Bright crimson-red pitched gable roof (ridge along local Z) with triQuad collision + solid ceiling slab.
  solid(k, 0, EAVE_Y - 0.2, NAVE_Z, NAVE_W + 0.2, 0.45, NAVE_D + 0.2);
  const z0 = -3.95;
  const z1 = 12.95;
  const eaveX = NAVE_W / 2 + 0.35;
  const slope = (a: V3, b: V3, c: V3, d: V3) => {
    k.quad(RED_ROOF, a, b, c, d, [0, 0, NAVE_D, 6.6]);
    k.quad(RED_ROOF, b, a, d, c, [0, 0, NAVE_D, 6.6]);
    triQuad(k.world(...a), k.world(...b), k.world(...c), k.world(...d));
  };
  slope([-eaveX, EAVE_Y, z0], [-eaveX, EAVE_Y, z1], [0, RIDGE_Y, z1], [0, RIDGE_Y, z0]);
  slope([eaveX, EAVE_Y, z1], [eaveX, EAVE_Y, z0], [0, RIDGE_Y, z0], [0, RIDGE_Y, z1]);
  // Solid raised cream plaster ridge cap.
  block(k, TRIM, 0, RIDGE_Y - 0.1, NAVE_Z, 0.34, 0.26, NAVE_D);
}

function frontFacadeAndPortico(k: GeometryBuilder) {
  // Everything on the front facade looks towards -Z (Bonham Road).
  k.at(0, 0, -4.0, Math.PI, () => {
    // Solid inner mahogany double church doors behind the portico.
    block(k, DOOR_WOOD, 0, 0, 0.08, 2.35, 3.3, 0.2);
    k.box(TRIM, 0, 3.3, 0.12, 2.65, 0.18, 0.24);
    for (const sx of [-1.25, 1.25]) k.box(TRIM, sx, 0, 0.12, 0.18, 3.45, 0.24);

    // Projecting pointed-arch Gothic portico (w = 4.6, d = 2.5, roof at y = 5.4).
    const pw = 4.6;
    const pd = 2.5;
    const ph = 5.4;
    // Solid corner piers anchoring the portico (thick enough to block player & camera cleanly).
    for (const sx of [-1, 1]) {
      block(k, CHURCH_BRICK, sx * (pw / 2 - 0.42), 0, pd - 0.42, 0.84, ph, 0.84);
      block(k, TRIM, sx * (pw / 2 - 0.42), 0, pd - 0.42, 0.96, 0.55, 0.96);
    }
    // Front thick pointed-arch wall face.
    k.at(0, 0, pd - 0.22, 0, () => {
      gothicArchWall(k, pw, ph, 2.55, 2.15, 4.15, 0.44);
    });
    solid(k, 0, 4.15, pd - 0.22, pw, ph - 4.15, 0.44);
    // Side thick pointed-arch openings.
    for (const sx of [-1, 1]) {
      k.at(sx * (pw / 2 - 0.22), 0, pd / 2, (sx * Math.PI) / 2, () => {
        gothicArchWall(k, pd, ph, 1.25, 2.15, 3.75, 0.44);
      });
      solid(k, sx * (pw / 2 - 0.22), 3.75, pd / 2, 0.44, ph - 3.75, pd);
    }
    // Solid flat portico balcony roof slab + cream balustrade parapet + green planter shrubs.
    block(k, TRIM, 0, ph, pd / 2, pw + 0.24, 0.28, pd + 0.22);
    block(k, TRIM, 0, ph + 0.28, pd - 0.16, pw + 0.1, 0.92, 0.3);
    for (const sx of [-1, 1]) block(k, TRIM, sx * (pw / 2 - 0.14), ph + 0.28, pd / 2, 0.28, 0.92, pd);
    for (const bx of [-1.4, 0, 1.4]) k.box(SHRUB_GREEN, bx, ph + 0.28, pd - 0.55, 0.9, 0.45, 0.55);

    // Upper central sanctuary window above the portico balcony.
    churchWindow(k, 0, 6.2, 0, 2.35, 3.2, false);

    // Flanking front bay windows (above and below string course).
    for (const sx of [-1, 1]) {
      churchWindow(k, sx * 3.65, 1.4, 0, 1.45, 2.7, true);
      churchWindow(k, sx * 3.65, 6.2, 0, 1.55, 3.2, false);
    }

    // Iconic dark navy-and-gold plaque: 禮賢會堂
    const mainSign = HORIZONTAL.findIndex((s) => s.zh === '禮賢會堂');
    if (mainSign >= 0) {
      k.box(PLANTER_BORDER, 0, 9.8, 0.12, 3.1, 0.95, 0.14);
      k.quad(
        { mat: 'sign', a: [0, 0, 0.55, 0] },
        [-1.47, 9.88, 0.2],
        [1.47, 9.88, 0.2],
        [1.47, 10.67, 0.2],
        [-1.47, 10.67, 0.2],
        signUV('h', mainSign),
      );
    }

    // Four-pane square stained-glass window with thick cream plaster cross frame.
    block(k, TRIM, 0, 11.4, 0.08, 2.55, 2.55, 0.2);
    const panes: readonly [number, number][] = [
      [-0.55, 11.78],
      [0.55, 11.78],
      [-0.55, 12.82],
      [0.55, 12.82],
    ];
    for (const [idx, [px, py]] of panes.entries()) k.box(STAINED[idx], px, py, 0.19, 0.88, 0.82, 0.06);

    // Twin stepped cream-plaster vertical buttress piers framing the central gable.
    for (const sx of [-1, 1]) {
      block(k, TRIM, sx * 2.35, 0, 0.28, 0.82, 16.6, 0.82);
      block(k, TRIM, sx * 2.35, 16.6, 0.28, 0.62, 1.5, 0.62);
      block(k, TRIM, sx * 2.35, 18.1, 0.28, 0.42, 0.75, 0.42);
      // Stepped side wing parapet rising from eave to central buttress.
      block(k, TRIM, sx * 3.85, EAVE_Y, 0.1, 2.25, 1.25, 0.56);
      block(k, TRIM, sx * 3.2, EAVE_Y + 1.25, 0.1, 1.2, 0.85, 0.56);
    }

    // Open Gothic pointed-arch bellcote (y = 14.5 .. 20.6) housing the copper bell.
    const bellShape = new Shape([
      new Vector2(-1.45, 0),
      new Vector2(1.45, 0),
      new Vector2(1.45, 4.15),
      new Vector2(0, 6.1),
      new Vector2(-1.45, 4.15),
    ]);
    const bellHole = new Path();
    bellHole.moveTo(-0.72, 0.4);
    bellHole.lineTo(0.72, 0.4);
    bellHole.lineTo(0.72, 2.6);
    bellHole.quadraticCurveTo(0.65, 3.65, 0, 4.25);
    bellHole.quadraticCurveTo(-0.65, 3.65, -0.72, 2.6);
    bellHole.lineTo(-0.72, 0.4);
    bellShape.holes.push(bellHole);
    const bellGeo = new ExtrudeGeometry(bellShape, { depth: 0.72, bevelEnabled: false, curveSegments: 10 });
    k.add(TRIM, bellGeo, move(0, 14.5, -0.14));
    solid(k, 0, 14.5, 0.22, 2.9, 6.0, 0.72);

    // Suspended bronze copper bell inside the bellcote.
    const bellProfile = [
      new Vector2(0.02, 0.72),
      new Vector2(0.18, 0.65),
      new Vector2(0.24, 0.42),
      new Vector2(0.32, 0.15),
      new Vector2(0.42, 0),
      new Vector2(0.02, 0),
    ];
    k.add(BRONZE, new LatheGeometry(bellProfile, 12), move(0, 15.85, 0.22));
    k.box(BRONZE, 0, 16.57, 0.22, 0.08, 0.85, 0.08);

    // Gold Christian cross crowning the bellcote (top at y = 21.9 m).
    k.box(GOLD, 0, 20.55, 0.22, 0.13, 1.35, 0.13);
    k.box(GOLD, 0, 21.4, 0.22, 0.78, 0.13, 0.13);
    solid(k, 0, 20.55, 0.22, 0.15, 1.35, 0.15);
  });
}

export function rhenishChurch(k: GeometryBuilder, footprints: Footprint[]) {
  k.at(180.0, 44.0, -23.5, 0.44, () => {
    forecourtAndBase(k);
    naveAndRoof(k);
    frontFacadeAndPortico(k);
    const [fx, , fz] = k.world(0, 0, 1.1);
    footprints.push({ x: fx, z: fz, ry: 0.44, w: 14.0, d: 23.6, h: TOTAL_H, surveyId: '3253116123T20050430' });
  });
}
