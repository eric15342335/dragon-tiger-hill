/** Flat-floor delivery scooter with a short flyscreen and a rack over the back wheel. */
import { CylinderGeometry, LatheGeometry, Matrix4, Vector2 } from 'three/webgpu';

import type { GeometryBuilder, Style, V3 } from '../../core/geometry/geometry-builder';
import { lerp } from '../../logic/math';
import { beam, body, CHROME, HEAD, TAIL, TRIM } from './coachwork';
import { curve, floorRing, loftRings, loftSkin, type RingBand, roundedRing, type Skin } from './loft';

const TEAL = body('#1c8b6f', 0.26, 0.12);
const PLASTIC = body('#30353a', 0.65, 0.08);
const SADDLE = body('#202327', 0.82, 0.02);
const BOX_YELLOW = body('#e0a326', 0.45, 0.04);
const BOX_CREAM = body('#f4ecd9', 0.45, 0.04);
const AMBER = body('#e6921c', 0.3, 0, 0.5, 4);
const SCREEN = body('#243643', 0.24, 0.22);
const STEEL = body('#747d83', 0.28, 0.72);

const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

// Each band takes its colour from the row it rests on.
function stack(k: GeometryBuilder, rows: [Style, V3[]][]) {
  const [style, ring] = rows[rows.length - 1];
  floorRing(k, rows[0][0], rows[0][1]);
  loftRings(
    k,
    rows.slice(0, -1).map(([paint, low], i) => ({ style: paint, low, high: rows[i + 1][1] })),
    { style, ring },
  );
}

// Both lamp clusters wrap round the sides. Draw the left half and reflect it to keep the seams aligned.
const mirror = ([x, y, z]: V3): V3 => [-x, y, z];
const ringOf = (half: V3[]) => [...half, ...half.slice(1, -1).toReversed().map(mirror)];

function band(bands: RingBand[], a: V3[], b: V3[], paints: Style[]) {
  const low = ringOf(a);
  const high = ringOf(b);
  const sides = [...paints, ...paints.toReversed()];
  for (const style of new Set(paints)) {
    const skip = sides.flatMap((s, i) => (s === style ? [] : [i]));
    bands.push({ style, low, high, skip });
  }
}

// The apron tucks in behind the tyre before it flares out over the fork.
const apron = (y: number, front: number, back: number, w: number): V3[] => [
  [0, y, front],
  [w * 0.34, y, front - 0.006],
  [w * 0.62, y, front - 0.021],
  [w * 0.83, y, front - 0.042],
  [w * 0.96, y, front - 0.069],
  [w, y, back + 0.05],
  [w * 0.94, y, back + 0.016],
  [w * 0.78, y, back],
  [0, y, back],
];

function fairing(k: GeometryBuilder) {
  const bands: RingBand[] = [];

  const base = apron(0.272, 0.395, 0.242, 0.157);
  const foot = apron(0.36, 0.435, 0.245, 0.19);
  const waist = apron(0.488, 0.49, 0.319, 0.165);
  const throat = apron(0.587, 0.61, 0.354, 0.155);
  const chin: V3[] = [
    [0, 0.644, 0.803],
    [0.042, 0.644, 0.795],
    [0.096, 0.653, 0.755],
    [0.132, 0.668, 0.69],
    [0.162, 0.68, 0.605],
    [0.177, 0.656, 0.45],
    [0.17, 0.651, 0.388],
    [0.15, 0.651, 0.364],
    [0, 0.651, 0.363],
  ];
  const lower: V3[] = [
    [0, 0.682, 0.853],
    [0.018, 0.684, 0.85],
    [0.108, 0.706, 0.81],
    [0.145, 0.75, 0.756],
    [0.182, 0.802, 0.657],
    [0.196, 0.742, 0.465],
    [0.186, 0.726, 0.397],
    [0.163, 0.726, 0.371],
    [0, 0.726, 0.378],
  ];
  const upper: V3[] = [
    [0, 0.79, 0.812],
    [0.039, 0.797, 0.803],
    [0.118, 0.825, 0.755],
    [0.156, 0.842, 0.708],
    [0.185, 0.86, 0.635],
    [0.201, 0.859, 0.469],
    [0.192, 0.858, 0.417],
    [0.172, 0.858, 0.39],
    [0, 0.858, 0.398],
  ];
  const brow: V3[] = [
    [0, 0.844, 0.769],
    [0.048, 0.856, 0.756],
    [0.118, 0.894, 0.683],
    [0.155, 0.918, 0.616],
    [0.18, 0.934, 0.549],
    [0.187, 0.937, 0.478],
    [0.174, 0.933, 0.425],
    [0.153, 0.932, 0.402],
    [0, 0.932, 0.397],
  ];
  const rim: V3[] = [
    [0, 1.011, 0.631],
    [0.066, 1.009, 0.616],
    [0.126, 1.003, 0.569],
    [0.145, 0.996, 0.531],
    [0.155, 0.991, 0.49],
    [0.153, 0.989, 0.46],
    [0.143, 0.985, 0.432],
    [0.123, 0.983, 0.414],
    [0, 0.983, 0.403],
  ];
  const paint = [TEAL, TEAL, TEAL, TEAL, TEAL, TEAL, PLASTIC, PLASTIC];
  const liner = [TRIM, TRIM, PLASTIC, TEAL, TEAL, TEAL, PLASTIC, PLASTIC];
  floorRing(k, TRIM, ringOf(base));
  band(bands, base, foot, paint);
  band(bands, foot, waist, liner);
  band(bands, waist, throat, liner);
  band(bands, throat, chin, liner);
  band(bands, chin, lower, paint);

  // Recess the reflectors between the two painted lips. The tips wrap round the indicators.
  const lens = (t: number, recess: number) =>
    lower.map(([x, y, z], i): V3 => {
      const [u, v, w] = upper[i];
      const depth = i > 0 && i < 4 ? recess : 0;
      return [lerp(x, u, t) - depth * i * 0.24, lerp(y, v, t), lerp(z, w, t) - depth];
    });
  const socket = [TEAL, TRIM, TRIM, TRIM, TEAL, TEAL, PLASTIC, PLASTIC];
  const sill = lens(0.14, 0.012);
  const reflector = lens(0.26, 0.009);
  const glass = lens(0.8, 0.009);
  band(bands, lower, sill, socket);
  band(bands, sill, reflector, [TEAL, CHROME, CHROME, TRIM, TEAL, TEAL, PLASTIC, PLASTIC]);
  band(bands, reflector, glass, [TEAL, HEAD, HEAD, AMBER, TEAL, TEAL, PLASTIC, PLASTIC]);
  band(bands, glass, upper, socket);
  band(bands, upper, brow, paint);
  band(bands, brow, rim, [SCREEN, SCREEN, TEAL, TEAL, TEAL, TEAL, PLASTIC, PLASTIC]);

  // Loft the screen with the cowl so the reflection runs across the join.
  const footOfScreen = [mirror(rim[2]), mirror(rim[1]), rim[0], rim[1], rim[2]];
  const lip: V3[] = [
    [-0.111, 1.117, 0.474],
    [-0.062, 1.14, 0.505],
    [0, 1.144, 0.519],
    [0.062, 1.14, 0.505],
    [0.111, 1.117, 0.474],
  ];
  bands.push({ style: SCREEN, low: footOfScreen, high: lip, skip: [4] });
  loftRings(k, bands, { style: TRIM, ring: ringOf(rim) }, 0.8);
  for (let i = 0; i < lip.length - 1; i++) {
    k.quad(SCREEN, lip[i + 1], footOfScreen[i + 1], footOfScreen[i], lip[i]);
    beam(k, TRIM, lip[i], lip[i + 1], 0.007);
  }
}

function controls(k: GeometryBuilder) {
  beam(k, TRIM, [0, 0.945, 0.501], [0, 1.07, 0.461], 0.083);
  beam(k, PLASTIC, [-0.238, 1.08, 0.44], [0.238, 1.08, 0.44], 0.034);
  stack(k, [
    [TRIM, roundedRing(1.022, 0.115, 0.53, -0.4, 0.04, 2)],
    [TEAL, roundedRing(1.073, 0.178, 0.512, -0.357, 0.056, 2)],
    [PLASTIC, roundedRing(1.099, 0.158, 0.486, -0.359, 0.051, 2)],
    [SCREEN, roundedRing(1.117, 0.099, 0.469, -0.378, 0.042, 2)],
  ]);

  // A flat rim seats the mirror glass all the way round.
  const shell = new LatheGeometry(
    [new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 0.29), new Vector2(0.76, 0.8), new Vector2(0, 1)],
    12,
  ).rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    beam(k, TRIM, [s * 0.213, 1.08, 0.44], [s * 0.356, 1.08, 0.44], 0.039);
    k.box(PLASTIC, s * 0.219, 1.055, 0.455, 0.046, 0.052, 0.078);
    beam(k, CHROME, [s * 0.221, 1.079, 0.487], [s * 0.258, 1.082, 0.512], 0.015);
    beam(k, CHROME, [s * 0.255, 1.082, 0.512], [s * 0.349, 1.076, 0.498], 0.013);
    beam(k, TRIM, [s * 0.219, 1.096, 0.469], [s * 0.297, 1.233, 0.479], 0.016);
    k.add(TRIM, shell, new Matrix4().makeScale(0.067, 0.045, 0.044).setPosition(s * 0.31, 1.245, 0.46));
    k.add(
      CHROME,
      new CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2),
      new Matrix4().makeScale(0.058, 0.037, 0.006).setPosition(s * 0.31, 1.245, 0.458),
    );
  }
}

// The belly and the underside of the saddle both show through the step.
function panel(k: GeometryBuilder, paint: Style, skin: Skin) {
  const { stations, bottom, side } = skin;
  loftSkin(k, paint, { cornerSteps: 3, rungs: [0, 1], capXs: [-1, 1], ...skin });
  const edge = (s: number, z: number): V3 => [s * side(bottom(z), z), bottom(z), z];
  for (let i = 1; i < stations.length; i++) {
    const [a, b] = [stations[i - 1], stations[i]];
    k.quad(TRIM, edge(-1, b), edge(1, b), edge(1, a), edge(-1, a));
  }
}

function chassis(k: GeometryBuilder) {
  stack(k, [
    [TRIM, roundedRing(0.244, 0.156, 0.359, 0.296, 0.062, 2)],
    [TEAL, roundedRing(0.271, 0.185, 0.383, 0.318, 0.068, 2)],
    [TRIM, roundedRing(0.345, 0.195, 0.369, 0.303, 0.066, 2)],
    [PLASTIC, roundedRing(0.377, 0.19, 0.34, 0.27, 0.054, 2)],
  ]);
  for (let i = -3; i <= 3; i++) k.box(TRIM, i * 0.05, 0.376, 0.06, 0.019, 0.006, 0.406, 'b');

  // Leave room under the seat bucket for the tyre to rise.
  const stations = [-0.134, -0.163, -0.195, -0.227, -0.307, -0.376, -0.475, -0.6, -0.715, -0.812, -0.856];
  const bottom = curve([
    [-0.134, 0.35],
    [-0.307, 0.264],
    [-0.376, 0.46],
    [-0.475, 0.548],
    [-0.6, 0.581],
    [-0.812, 0.635],
    [-0.856, 0.667],
  ]);
  const top = curve([
    [-0.134, 0.467],
    [-0.163, 0.691],
    [-0.195, 0.719],
    [-0.227, 0.727],
    [-0.376, 0.738],
    [-0.715, 0.81],
    [-0.812, 0.811],
    [-0.856, 0.793],
  ]);
  const width = curve([
    [-0.134, 0.129],
    [-0.163, 0.141],
    [-0.227, 0.182],
    [-0.475, 0.214],
    [-0.6, 0.213],
    [-0.715, 0.203],
    [-0.812, 0.177],
    [-0.856, 0.14],
  ]);
  const belt = curve([
    [-0.134, 0.457],
    [-0.163, 0.512],
    [-0.227, 0.539],
    [-0.376, 0.574],
    [-0.6, 0.631],
    [-0.812, 0.681],
    [-0.856, 0.699],
  ]);
  panel(k, PLASTIC, {
    stations,
    bottom,
    top: belt,
    side: (y, z) => width(z) - 0.012 - (belt(z) - y) * 0.13,
    round: 0.008,
    crown: 0.002,
    cornerSteps: 1,
  });
  panel(k, TEAL, {
    stations,
    bottom: belt,
    top,
    side: (y, z) => width(z) - Math.max(0, top(z) - y - 0.083) * 0.12,
    round: 0.039,
    crown: 0.009,
    rungs: [0, 0.46, 1],
  });

  // One pad dips under the rider and rises over the rear bodywork.
  const seat = [-0.133, -0.15, -0.18, -0.26, -0.36, -0.43, -0.51, -0.58, -0.628, -0.657];
  const cushion = curve([
    [-0.133, 0.752],
    [-0.15, 0.797],
    [-0.18, 0.814],
    [-0.36, 0.807],
    [-0.43, 0.816],
    [-0.51, 0.856],
    [-0.58, 0.861],
    [-0.628, 0.85],
    [-0.657, 0.818],
  ]);
  const seatWidth = curve([
    [-0.133, 0.048],
    [-0.15, 0.087],
    [-0.18, 0.119],
    [-0.36, 0.162],
    [-0.51, 0.175],
    [-0.58, 0.165],
    [-0.628, 0.142],
    [-0.657, 0.104],
  ]);
  const seam = curve([
    [-0.133, 0.728],
    [-0.15, 0.703],
    [-0.18, 0.692],
    [-0.36, 0.708],
    [-0.657, 0.772],
  ]);
  panel(k, SADDLE, {
    stations: seat,
    bottom: seam,
    top: cushion,
    side: (_y, z) => seatWidth(z),
    round: 0.039,
    crown: 0.013,
  });
}

// One casting follows the belt from the larger front pulley to the rear axle.
function beltCase(k: GeometryBuilder) {
  const outline = [
    [0.294, -0.231],
    [0.249, -0.244],
    [0.215, -0.282],
    [0.209, -0.327],
    [0.21, -0.451],
    [0.199, -0.616],
    [0.207, -0.652],
    [0.234, -0.68],
    [0.269, -0.691],
    [0.306, -0.68],
    [0.334, -0.651],
    [0.341, -0.615],
    [0.354, -0.462],
    [0.383, -0.341],
    [0.383, -0.301],
    [0.369, -0.264],
    [0.335, -0.239],
  ];
  const rim = (x: number, scale: number) =>
    outline.map(([y, z]): V3 => [x, 0.288 + (y - 0.288) * scale, -0.46 + (z + 0.46) * scale]);
  stack(k, [
    [TRIM, rim(0.077, 1)],
    [PLASTIC, rim(0.154, 1)],
    [PLASTIC, rim(0.181, 0.946)],
    [PLASTIC, rim(0.189, 0.867)],
  ]);
  k.add(PLASTIC, new CylinderGeometry(0.051, 0.065, 0.014, 12).rotateZ(-Math.PI / 2), at(0.195, 0.298, -0.32));
  k.add(STEEL, new CylinderGeometry(0.018, 0.018, 0.012, 6).rotateZ(-Math.PI / 2), at(0.194, 0.27, -0.62));
  for (const y of [0.271, 0.291, 0.311]) {
    k.quad(TRIM, [0.19, y, -0.395], [0.19, y, -0.48], [0.19, y + 0.009, -0.49], [0.19, y + 0.009, -0.405]);
  }
}

function runningGear(k: GeometryBuilder) {
  const start = -2.57;
  const end = -0.58;
  const guard = (style: Style, profile: [number, number][]) => {
    const g = new LatheGeometry(
      profile.map(([r, x]) => new Vector2(r, x)),
      16,
      start,
      end - start,
    );
    k.add(style, g.rotateZ(-Math.PI / 2), at(0, 0.27, 0.74));
  };
  guard(TEAL, [
    [0.284, -0.077],
    [0.303, -0.061],
    [0.31, 0],
    [0.303, 0.061],
    [0.284, 0.077],
  ]);
  guard(TRIM, [
    [0.284, 0.077],
    [0.294, 0],
    [0.284, -0.077],
  ]);
  for (const a of [start, end]) {
    const tip = (x: number, r: number): V3 => [a === start ? x : -x, 0.27 - r * Math.sin(a), 0.74 + r * Math.cos(a)];
    k.quad(TEAL, tip(-0.077, 0.284), tip(-0.061, 0.303), tip(0, 0.31), tip(0, 0.294));
    k.quad(TEAL, tip(0, 0.294), tip(0, 0.31), tip(0.061, 0.303), tip(0.077, 0.284));
  }
  for (const s of [-1, 1]) {
    const x = s * 0.088;
    beam(k, STEEL, [s * 0.055, 0.27, 0.74], [s * 0.118, 0.27, 0.74], 0.035);
    beam(k, STEEL, [x, 0.254, 0.746], [x, 0.452, 0.676], 0.048);
    beam(k, CHROME, [x, 0.45, 0.677], [x, 0.637, 0.611], 0.032);

    const arm = s * 0.098;
    beam(k, STEEL, [s * 0.06, 0.27, -0.62], [s * 0.119, 0.27, -0.62], 0.04);
    beam(k, TRIM, [arm, 0.27, -0.62], [arm, 0.32, -0.253], 0.064);
    beam(k, CHROME, [arm, 0.27, -0.62], [arm, 0.593, -0.506], 0.024);
    beam(k, PLASTIC, [arm, 0.38, -0.581], [arm, 0.584, -0.509], 0.051);
    beam(k, STEEL, [arm, 0.392, -0.577], [arm, 0.41, -0.571], 0.058);
  }

  beltCase(k);

  // The exhaust rises towards the tail, outside the swingarm.
  beam(k, STEEL, [-0.124, 0.293, -0.243], [-0.167, 0.234, -0.457], 0.039);
  const pipe = (style: Style, r1: number, r2: number, length: number, z: number, x: number) => {
    const g = new CylinderGeometry(r1, r2, length, 10).rotateX(Math.PI / 2 + 0.23);
    k.add(style, g, at(x, 0.29 - 0.234 * (z + 0.64), z));
  };
  pipe(TRIM, 0.056, 0.071, 0.449, -0.639, -0.161);
  pipe(CHROME, 0.047, 0.058, 0.312, -0.629, -0.186);
  pipe(STEEL, 0.064, 0.044, 0.043, -0.874, -0.161);
  pipe(TRIM, 0.031, 0.031, 0.047, -0.892, -0.161);
}

const row = (y: number, reach: number): V3[] => [
  [0, y, -0.802],
  [0.146, y, -0.817],
  [0.151, y, -0.851 - reach],
  [0.102, y - 0.012, -0.883 - reach],
  [0, y - 0.022, -0.897 - reach],
];

function tail(k: GeometryBuilder) {
  const base = row(0.711, -0.02);
  const low = row(0.728, 0);
  const high = row(0.778, 0.009);
  const rim = row(0.795, 0);
  const bands: RingBand[] = [];
  const surround = [TRIM, TRIM, TRIM, TRIM];
  floorRing(k, TRIM, ringOf(base));
  band(bands, base, low, surround);
  band(bands, low, high, [TRIM, TRIM, AMBER, TAIL]);
  band(bands, high, rim, surround);
  loftRings(k, bands, { style: TRIM, ring: ringOf(rim) });

  // The mud flap carries the plate just aft of the tyre.
  stack(k, [
    [TRIM, roundedRing(0.411, 0.068, -0.89, 0.919, 0.01, 1)],
    [TRIM, roundedRing(0.516, 0.084, -0.825, 0.927, 0.02, 1)],
    [TRIM, roundedRing(0.636, 0.099, -0.714, 0.921, 0.027, 1)],
    [TRIM, roundedRing(0.719, 0.124, -0.74, 0.854, 0.03, 1)],
  ]);
  k.box(TRIM, 0, 0.494, -0.93, 0.235, 0.195, 0.033);
}

const edge = (y: number, w: number) => roundedRing(y, w, w - 0.873, w + 0.819, 0.036, 2);

function deliveryBox(k: GeometryBuilder) {
  // Carry the tray on the tail shoulders, clear of the pad and the lamp.
  for (const s of [-1, 1]) {
    const mount: V3 = [s * 0.178, 0.779, -0.759];
    const front: V3 = [s * 0.185, 0.892, -0.692];
    beam(k, STEEL, [s * 0.185, 0.763, -0.612], front, 0.03);
    beam(k, STEEL, mount, front, 0.025);
    beam(k, STEEL, mount, [s * 0.185, 0.892, -0.994], 0.032);
  }
  k.box(TRIM, 0, 0.879, -0.856, 0.432, 0.029, 0.389);

  stack(k, [
    [TRIM, edge(0.901, 0.239)],
    [BOX_YELLOW, edge(0.928, 0.247)],
    [BOX_CREAM, edge(1.028, 0.249)],
    [BOX_YELLOW, edge(1.159, 0.25)],
    [TRIM, edge(1.205, 0.25)],
    [TRIM, edge(1.216, 0.258)],
    [BOX_YELLOW, edge(1.23, 0.258)],
    [BOX_YELLOW, edge(1.285, 0.256)],
    [BOX_YELLOW, edge(1.305, 0.237)],
  ]);
  k.box(TRIM, 0, 1.167, -1.074, 0.082, 0.089, 0.018);
  k.box(STEEL, 0, 1.179, -1.085, 0.056, 0.041, 0.012);
}

export function scooter(k: GeometryBuilder) {
  fairing(k);
  controls(k);
  chassis(k);
  runningGear(k);
  tail(k);
  deliveryBox(k);
}
