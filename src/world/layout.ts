import KDBush from 'kdbush';
import { createNoise2D } from 'simplex-noise';
/**
 * The "survey" of the game world: streets, campus terraces and terrain.
 *
 * It is a compressed but faithful cross-section of the real place. North is -Z.
 * Walk south from Victoria Harbour and you cross Connaught Road West, the tram
 * lines on Des Voeux Road West, Queen's Road West, the ladder streets of Sai
 * Ying Pun, Pok Fu Lam / Bonham Road, the HKU terraces, and finally climb
 * Hatton Road to Pinewood Battery on Lung Fu Shan (Dragon Tiger Hill).
 */
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';

import { clamp, lerp, rng, smooth } from '../core/rng';

export const BOUNDS = { minX: -520, maxX: 520, minZ: -342, maxZ: 460 };
export const SIZE = { x: BOUNDS.maxX - BOUNDS.minX, z: BOUNDS.maxZ - BOUNDS.minZ };
export const SEA_Y = 0.6;
/** Where the playable map stops: at the road closures, and a little way out over the harbour. The drawn ground goes on. */
export const EDGE = { minX: -464, maxX: 464, minZ: -380, maxZ: 444 };
/** Metres outside the playable map, negative inside it. */
export const beyond = (x: number, z: number) => Math.max(EDGE.minX - x, x - EDGE.maxX, EDGE.minZ - z, z - EDGE.maxZ);

type P = [x: number, z: number, y: number];
interface RoadDef {
  id: string;
  name: string;
  zh: string;
  hw: number;
  walk: number;
  lanes: 1 | 2 | 4;
  pts: P[];
  elevated?: boolean;
  tram?: boolean;
  hill?: boolean;
}

const WHITTY_TRAM_Z = -215.5;
const DEFS: RoadDef[] = [
  {
    id: 'CRW',
    name: 'Connaught Road West',
    zh: '干諾道西',
    hw: 8,
    walk: 3.2,
    lanes: 4,
    pts: [
      [-472, -312, 3.6],
      [0, -312, 3.6],
      [472, -312, 3.6],
    ],
  },
  {
    id: 'DVR',
    name: 'Des Voeux Road West',
    zh: '德輔道西',
    hw: 9,
    walk: 3.4,
    lanes: 4,
    tram: true,
    pts: [
      [-472, -229, 4.4],
      [-430, -245, 4.4],
      [-394, -250, 4.4],
      [-355, -250, 4.4],
      [-269, -250, 4.4],
      [-236, -250, 4.4],
      [-200, -238, 4.4],
      [-170, -225, 4.4],
      [-144, -216, 4.4],
      [-106, -208, 4.4],
      [-77, -216, 4.4],
      [-35, -234, 4.4],
      [0, -250, 4.4],
      [62, -252, 4.4],
      [88, -251, 4.4],
      [128, -256, 4.4],
      [150, -259, 4.4],
      [166.8, -262, 4.4],
      [184, -282, 4.4],
      [238, -281, 4.4],
      [275, -284, 4.4],
      [362, -284, 4.4],
      [472, -282, 4.4],
    ],
  },
  {
    id: 'QRW',
    name: "Queen's Road West",
    zh: '皇后大道西',
    hw: 5.5,
    walk: 3,
    lanes: 2,
    pts: [
      [-472, -194, 12],
      [-300, -190, 12],
      [-258, -190, 12],
      [-228, -185, 12],
      [-156, -168, 12],
      [-100, -153, 12],
      [-64, -146, 12],
      [-38, -163, 12],
      [0, -187, 12],
      [20, -192, 12],
      [60, -192, 12],
      [82, -192, 12],
      [125, -210, 9.5],
      [180, -226, 7.4],
      [273, -224, 7.4],
      [360, -222, 7.4],
      [405, -222, 7.4],
      [472, -219, 7.4],
    ],
  },
  {
    id: 'PFL',
    name: 'Pok Fu Lam Road',
    zh: '薄扶林道',
    hw: 6.5,
    walk: 3,
    lanes: 2,
    pts: [
      [472, -84, 36],
      [402, -72, 37],
      [352, -66, 38],
      [303, -63, 38],
      [269, -69, 39],
      [238, -81, 39.5],
      // Bonham Road rounds the southwest corner of Western Street at the
      // school. Keep the bend clear of the university's retaining terrace.
      [216, -77, 39.91],
      [206, -73, 40.12],
      [197, -63, 40.38],
      [190, -54, 40.68],
      [174, -45, 41],
      [158, -39, 41.7],
      [147, -39, 42],
      [126, -47, 42.5],
      [110, -56, 43],
      [99, -62, 43.31],
      [86, -63, 43.6],
      // Bonham follows the north side of Hung Hing Ying, then rounds the west end of Main.
      [68, -62, 44],
      [54, -66, 44.3],
      [34, -81, 44.6],
      [15, -87, 45],
      [-15, -87, 45.5],
      [-26, -84, 45.7],
      [-35, -76, 45.9],
      [-40, -65, 46.1],
      [-46, -58, 46.25],
      [-55, -54.3, 46.4],
      [-61, -54, 46.5],
      [-160, -46, 48],
      [-240, -26, 49],
      [-300, 8, 50],
      [-326, 76, 52.8],
      [-349, 132, 56],
      [-364, 260, 61],
      [-380, 452, 68],
    ],
  },
  {
    id: 'UD',
    name: 'University Drive',
    zh: '大學道',
    hw: 4,
    walk: 2,
    lanes: 2,
    pts: [
      [238, -81, 39.5],
      [247, -60, 44],
      [262, -20, 51.5],
      [250, 40, 61],
      [215, 96, 69],
      [150, 136, 75],
      [114, 144, 76.5],
      [60, 150, 78],
      [-40, 148, 79],
      [-140, 152, 77],
      [-230, 151, 72],
      [-300, 142, 63],
      [-349, 132, 56],
    ],
  },
  {
    id: 'HAT',
    name: 'Hatton Road',
    zh: '克頓道',
    hw: 3.6,
    walk: 0,
    lanes: 2,
    hill: true,
    pts: [
      [114.4, 143, 76.5],
      [101, 176, 83.5],
      [76, 207, 92.2],
      [56, 237, 100],
      [60, 276, 110],
      [44, 318, 121],
      [13, 325, 128],
      [-21, 294, 139],
      [-52, 286, 145.5],
      [-92, 289, 151.5],
      [-118, 310, 157],
      [-117, 363, 162],
    ],
  },
  {
    id: 'FLY',
    name: 'Hill Road Flyover',
    zh: '山道天橋',
    hw: 4.2,
    walk: 0,
    lanes: 2,
    elevated: true,
    pts: [
      [-226, -30, 48.9],
      [-223, -46, 48.7],
      [-216, -62, 47.2],
      [-199, -92, 42],
      [-170, -140, 33],
      [-156, -168, 29],
      [-146, -216, 20],
      [-143, -248, 14.5],
      [-135, -280, 7.2],
      [-118, -299, 4.1],
      [-99, -309, 3.66],
      [-77, -310, 3.6],
    ],
  },
  {
    id: 'HIL',
    name: 'Hill Road',
    zh: '山道',
    hw: 4.5,
    walk: 3,
    lanes: 2,
    pts: [
      [-144, -216, 4.4],
      [-156, -168, 12],
    ],
  },
  {
    id: 'WAT',
    name: 'Water Street',
    zh: '水街',
    hw: 4.5,
    walk: 3,
    lanes: 2,
    pts: [
      [45, -312, 3.6],
      [62, -252, 4.4],
      [77, -211, 11.6],
      [82, -192, 12],
      [81, -181, 12.5],
      [74, -154, 23.5],
      [73, -145, 24],
      [74, -136, 24.35],
      [82, -96, 37],
      [85, -78, 42.9],
      [86, -63, 43.6],
    ],
  },
  {
    id: 'WES',
    name: 'Western Street',
    zh: '西邊街',
    hw: 4.5,
    walk: 2.6,
    lanes: 2,
    pts: [
      [188, -312, 3.6],
      [184, -282, 4.4],
      [180, -226, 7.4],
      [180, -201, 11],
      [179, -177, 17],
      [178, -143, 24],
      [176, -112, 32],
      [174, -45, 41],
    ],
  },
  {
    id: 'CEN',
    name: 'Centre Street',
    zh: '正街',
    hw: 4.5,
    walk: 2.6,
    lanes: 2,
    pts: [
      [276, -312, 3.6],
      [275, -284, 4.4],
      [273, -224, 7.4],
      [272, -199, 11],
      [271, -173, 17],
      [270, -140, 24],
      [268, -109, 32],
      [269, -69, 39],
    ],
  },
  {
    id: 'THI',
    name: 'Third Street',
    zh: '第三街',
    hw: 4.2,
    walk: 2.4,
    lanes: 2,
    pts: [
      [-23, -100, 35],
      [-21, -110, 35],
      [-17, -132, 27.8],
      [-14, -145, 24.5],
      [-8, -154, 24],
      [2, -158, 24],
      [29, -156, 24],
      [56, -145, 24],
      [73, -145, 24],
      [178, -143, 24],
      [270, -140, 24],
      [356, -138, 24],
    ],
  },
  {
    id: 'EAS',
    name: 'Eastern Street',
    zh: '東邊街',
    hw: 4,
    walk: 2.4,
    lanes: 2,
    pts: [
      [364, -312, 3.6],
      [362, -284, 4.4],
      [360, -222, 7.4],
      [359, -195, 11],
      [358, -171, 17],
      [356, -138, 24],
      [354, -105, 32],
      [352, -66, 38],
    ],
  },
  {
    id: 'FIR',
    name: 'First Street',
    zh: '第一街',
    hw: 3.2,
    walk: 1.8,
    lanes: 2,
    pts: [
      [180, -201, 11],
      [272, -199, 11],
      [359, -195, 11],
    ],
  },
  {
    id: 'SEC',
    name: 'Second Street',
    zh: '第二街',
    hw: 3.2,
    walk: 1.8,
    lanes: 2,
    pts: [
      [179, -177, 17],
      [271, -173, 17],
      [358, -171, 17],
    ],
  },
  {
    id: 'HIG',
    name: 'High Street',
    zh: '高街',
    hw: 3.5,
    walk: 2,
    lanes: 2,
    pts: [
      // Upper Water Street meets the bend west of the former stub (OSM 23396788).
      [82, -96, 37],
      [94, -103, 35],
      [100, -108, 33.8],
      [110, -112, 32.4],
      [117, -112, 32.3],
      [176, -112, 32],
      [268, -109, 32],
      [354, -105, 32],
      [420, -102, 32],
      [472, -102, 32],
    ],
  },
  {
    id: 'SMI',
    name: 'Smithfield',
    zh: '士美菲路',
    hw: 4.5,
    walk: 2.6,
    lanes: 2,
    pts: [
      [-430, -312, 3.6],
      [-430, -250, 4.4],
      [-430, -193, 12],
      [-434, -183, 12.3],
      [-441, -130, 27],
      [-442, -120, 27],
      [-443, -110, 27],
      [-448, -63, 36],
      [-472, -20, 43],
    ],
  },
  {
    id: 'BEL',
    name: "Belcher's Street",
    zh: '卑路乍街',
    hw: 4,
    walk: 2.6,
    lanes: 2,
    pts: [
      [-300, -190, 12],
      [-310, -165, 15],
      [-316, -150, 15],
      [-322, -135, 15],
      [-331, -114, 20],
      [-355, -80, 27],
      [-390, -51, 37],
      [-414, -50, 40],
    ],
  },
  {
    id: 'PKF',
    name: 'Pokfield Road',
    zh: '蒲飛路',
    hw: 4.5,
    walk: 2.6,
    lanes: 2,
    pts: [
      [-442, -120, 27],
      [-427, -118, 27],
      [-410, -94, 32],
      [-414, -50, 40],
      // The western return to Smithfield is compressed inside the edge of play.
      [-440, 40, 48],
      [-452, 102, 52.8],
      [-417, 143, 55.5],
      [-378, 132, 55.9],
      [-363, 127, 56],
      [-349, 132, 56],
    ],
  },
  {
    id: 'EGD',
    name: 'East Gate',
    zh: '東閘',
    hw: 3.6,
    walk: 1.6,
    lanes: 2,
    pts: [
      [68, -62, 44],
      [66, -49, 44.25],
      [56, -43, 47.25],
      [47, -47, 50.1],
      [36, -60, 54.7],
      [28, -61, 54.9],
    ],
  },
  {
    // Whitty Street, OSM 26409145 and 24210563. Both one-lane arms
    // run away from the tramway. The north arm ends at the service yard.
    id: 'WHI',
    name: 'Whitty Street',
    zh: '屈地街',
    hw: 2.05,
    walk: 1.9,
    lanes: 1,
    pts: [
      [-90, -255, 3.8],
      [-84.8, -238.2, 4.4],
      [-78.5, WHITTY_TRAM_Z, 4.4],
      [-73.8, -201, 4.4],
      [-68.4, -183, 7.8],
      [-62.4, -163, 12],
      [-57.5, -148.5, 12],
    ],
  },
];

export interface Road extends RoadDef {
  n: number;
  x: Float32Array;
  z: Float32Array;
  y: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  s: Float32Array;
  len: number;
  index: number;
}
/** Queen's Road West is the last junction cars can use on Centre Street. */
export const CENTRE_MARKET = -224;
export const STEP = 2;
/** The chase stays on one road. On the surface route Bonham ends by
 * Kadoorie at OSM node 499019105, west of the Main Building. */
export function roadName(r: Road, i: number) {
  const midX = (r.x[i] + (r.x[i + 1] ?? r.x[i])) / 2;
  return r.id === 'PFL' && midX > -30.3
    ? { id: 'BON', name: 'Bonham Road', zh: '般咸道' }
    : { id: r.id, name: r.name, zh: r.zh };
}

function build(def: RoadDef, index: number): Road {
  const curve = new CatmullRomCurve3(
    def.pts.map((p) => new Vector3(p[0], 0, p[1])),
    false,
    'centripetal',
  );
  curve.arcLengthDivisions = 800;
  const len = curve.getLength(),
    n = Math.max(3, Math.round(len / STEP) + 1);
  const mk = () => new Float32Array(n);
  const r: Road = { ...def, index, n, len, x: mk(), z: mk(), y: mk(), tx: mk(), tz: mk(), s: mk() };
  // Heights are interpolated linearly along arc length between control points, then smoothed,
  // which avoids Catmull-Rom overshoot on the steep ladder streets.
  const marks = def.pts.map((_, i) => i / (def.pts.length - 1));
  const lengths = curve.getLengths(800);
  const sAt = marks.map((t) => lengths[Math.round(t * 800)]);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1),
      s = u * len;
    curve.getPointAt(u, v);
    r.x[i] = v.x;
    r.z[i] = v.z;
    r.s[i] = s;
    curve.getTangentAt(u, v);
    r.tx[i] = v.x;
    r.tz[i] = v.z;
    let k = 0;
    while (k < sAt.length - 2 && s > sAt[k + 1]) k++;
    r.y[i] = lerp(def.pts[k][2], def.pts[k + 1][2], clamp((s - sAt[k]) / (sAt[k + 1] - sAt[k])));
  }
  const src = r.y.slice(),
    W = def.hill || def.id === 'UD' || def.id === 'PFL' || def.elevated ? 9 : 2;
  for (let i = 0; i < n; i++) {
    let a = 0,
      c = 0;
    const w = Math.min(W, i, n - 1 - i);
    for (let k = -w; k <= w; k++) {
      a += src[i + k];
      c++;
    }
    r.y[i] = a / c;
  }
  return r;
}
export const ROADS: Road[] = DEFS.map(build);
export function road(id: string): Road {
  const r = ROADS.find((q) => q.id === id);
  if (!r) throw new Error(`Unknown road ${id}`);
  return r;
}

/** How far inside the edge of the map the barriers of a closure stand. */
const CLEAR = 0.3;
/**
 * The barriers of every street that leads off the map. They stand square across the street and its pavements, at the
 * last place where the whole row fits inside the edge. `x`, `z` is the middle of the row, `tx`, `tz` the way out past
 * it, `half` the length of the row either side of the middle, and `i` the last sample before it.
 */
export const CLOSURES = ROADS.flatMap((r) =>
  (
    [
      [0, 1],
      [r.n - 1, -1],
    ] as const
  ).flatMap(([end, way]) => {
    if (beyond(r.x[end], r.z[end]) <= 0) return [];
    const half = r.hw + r.walk;
    let i: number = end;
    // the middle and both ends of the row, moved back along the street until all are inside
    const out = (x: number, z: number) =>
      [-half, 0, half].some((o) => beyond(x - r.tz[i] * o, z + r.tx[i] * o) > -CLEAR);
    while (out(r.x[i], r.z[i])) i += way;
    const [tx, tz] = [-way * r.tx[i], -way * r.tz[i]];
    let [x, z] = [r.x[i], r.z[i]];
    while (!out(x + tx * 0.25, z + tz * 0.25)) [x, z] = [x + tx * 0.25, z + tz * 0.25];
    return [{ road: r, way, i, half, x, z, tx, tz }];
  }),
);
/** Metres into what is shut off, by the edge of the map or by the barriers of a closure; negative where you can be. */
export const closed = (x: number, z: number) =>
  Math.max(
    beyond(x, z),
    ...CLOSURES.map((c) => {
      const along = (x - c.x) * c.tx + (z - c.z) * c.tz;
      const across = Math.abs((z - c.z) * c.tx - (x - c.x) * c.tz);
      return across < c.half && along < 40 ? along : -Infinity;
    }),
  );
/** The first and last sample open to traffic. A street that leads off the map stops ten metres short of its barrier. */
export const openEnds = (r: Road): readonly [number, number] => {
  const at = (way: 1 | -1) => CLOSURES.find((c) => c.road === r && c.way === way);
  const [a, b] = [at(1), at(-1)];
  return [a ? a.i + 5 : 0, b ? b.i - 5 : r.n - 1];
};

// Spatial index over road samples
const makeIndex = (roads: Road[]) => {
  const ids: [Road, number][] = roads.flatMap((r) => Array.from({ length: r.n }, (_, i): [Road, number] => [r, i]));
  const tree = new KDBush(ids.length, 32, Float32Array);
  for (const [r, i] of ids) tree.add(r.x[i], r.z[i]);
  tree.finish();
  return { ids, tree };
};
const groundIndex = makeIndex(ROADS.filter((r) => !r.elevated));
const flyoverIndex = makeIndex(ROADS.filter((r) => r.elevated));

export interface Near {
  road: Road;
  i: number;
  /** Distance from the centre line, metres. */
  d: number;
  side: number;
  y: number;
  /** Distance to the side of the centre line, as if the road went on for ever. */
  across: number;
  /** Metres beyond the end of the road, negative anywhere along it. */
  past: number;
}
/** Closest point on every road within `max` metres, nearest first. */
export function roadsNear(x: number, z: number, max: number, elevated = false): Near[] {
  const { ids, tree } = elevated ? flyoverIndex : groundIndex;
  const best = new Map<Road, { d: number; i: number }>();
  for (const k of tree.within(x, z, max)) {
    const [r, i] = ids[k];
    const d = (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2;
    const prev = best.get(r);
    if (!prev || d < prev.d) best.set(r, { d, i });
  }
  return Array.from(best, ([r, { i }]) => {
    const dx = x - r.x[i];
    const dz = z - r.z[i];
    const along = clamp(dx * r.tx[i] + dz * r.tz[i], i === 0 ? 0 : -STEP, i === r.n - 1 ? 0 : STEP);
    const j = clamp(i + Math.sign(along), 0, r.n - 1);
    const on = r.s[i] + dx * r.tx[i] + dz * r.tz[i];
    return {
      road: r,
      i,
      d: Math.hypot(dx - r.tx[i] * along, dz - r.tz[i] * along),
      side: Math.sign(-dx * r.tz[i] + dz * r.tx[i]) || 1,
      y: lerp(r.y[i], r.y[j], Math.abs(along) / STEP),
      across: Math.abs(-dx * r.tz[i] + dz * r.tx[i]),
      past: Math.max(-on, on - r.len),
    };
  }).toSorted((a, b) => a.d - b.d);
}

/** The nearest open spot on the streets, on the left of the road. Beside a closure it faces back into the city. */
export function safeStreet(x: number, z: number, preferNearSide = false) {
  const [{ road: r, i, side }] = roadsNear(x, z, 2000);
  const j = clamp(i, ...openEnds(r));
  // A two-metre offset puts a recovered car on the kerb of Whitty Street.
  // Centre it in the single lane and face away from the tram crossing.
  if (r.id === 'WHI') {
    const dir = r.z[j] < WHITTY_TRAM_Z ? -1 : 1;
    return { x: r.x[j], y: r.y[j], z: r.z[j], heading: Math.atan2(dir * r.tx[j], dir * r.tz[j]) };
  }
  const way = preferNearSide && j === i ? -side : j < i ? -1 : 1;
  const [tx, tz] = [r.tx[j] * way, r.tz[j] * way];
  return { x: r.x[j] + tz * 2, y: r.y[j], z: r.z[j] - tx * 2, heading: Math.atan2(tx, tz) };
}

/** Stand a metre behind the kerb on the same side as the taxi's stopping point. */
export function pickupKerb(x: number, z: number) {
  const [{ road: r, i, side }] = roadsNear(x, z, 2000);
  const offset = side * (r.hw + Math.min(1, r.walk / 2));
  return { x: r.x[i] - r.tz[i] * offset, y: r.y[i] + KERB, z: r.z[i] + r.tx[i] * offset };
}

const RANK: Record<string, number> = {
  CRW: 9,
  DVR: 9,
  QRW: 8,
  PFL: 8,
  UD: 5,
  THI: 3,
  FIR: 3,
  SEC: 3,
  HIG: 3,
  EGD: 1,
  HAT: 1,
};
/** Whether one road runs straight on where the two cross, leaving the other to give way. */
export const outranks = (a: Road, b: Road) => {
  const [p, q] = [RANK[a.id] ?? 2, RANK[b.id] ?? 2];
  return p > q || (p === q && a.index < b.index);
};
/** Samples over which a side street climbs or drops to meet the road it joins. */
const EASE = 11;
/** Brings every side street level with the busier road it crosses, across that road's full width. */
function settle(r: Road) {
  const gap = Array.from({ length: r.n }, (_, i): number | null => {
    const main = roadsNear(r.x[i], r.z[i], 18).find((n) => {
      if (n.road === r || !outranks(n.road, r) || Math.abs(n.y - r.y[i]) >= 4.5) return false;
      // On a diagonal approach the outer pavement reaches the main road first.
      const dot = n.road.tx[n.i] * r.tx[i] + n.road.tz[n.i] * r.tz[i];
      return n.d < n.road.hw + n.road.walk + 1.5 + Math.abs(dot) * (r.hw + r.walk);
    });
    return main ? main.y - r.y[i] : null;
  });
  // At the head of a T, the full width of the through road must meet a level stop line.
  for (const end of [0, r.n - 1]) {
    const crossing = roadsNear(r.x[end], r.z[end], 4.2).find(
      (n) => n.road !== r && n.i > 2 && n.i < n.road.n - 3 && outranks(r, n.road) && Math.abs(n.y - r.y[end]) < 2.6,
    );
    if (!crossing) continue;
    const reach = Math.ceil((crossing.road.hw + crossing.road.walk) / STEP);
    for (let d = 0; d <= reach && d < r.n; d++) {
      const i = end === 0 ? d : end - d;
      if (gap[i] === null) gap[i] = r.y[end] - r.y[i];
    }
  }
  // If two easements meet, join the two landings directly. Averaging
  // two offsets otherwise leaves a sharp lip at both ends of short blocks.
  let prev = -1;
  for (let i = 0; i < gap.length; i++) {
    if (gap[i] === null) continue;
    if (prev >= 0 && i - prev <= EASE * 2) {
      const a = r.y[prev] + (gap[prev] ?? 0),
        b = r.y[i] + (gap[i] ?? 0);
      for (let j = prev + 1; j < i; j++) gap[j] = lerp(a, b, (j - prev) / (i - prev)) - r.y[j];
    }
    prev = i;
  }
  for (let i = 0; i < r.n; i++) {
    const own = gap[i];
    if (own !== null) {
      r.y[i] += own;
      continue;
    }
    let [sum, weight] = [0, 0];
    for (const dir of [-1, 1])
      for (let d = 1; d <= EASE; d++) {
        const g = gap[i + dir * d];
        if (g === undefined) break;
        if (g === null) continue;
        const w = 1 - smooth(0, EASE, d);
        sum += g * w;
        weight += w;
        break;
      }
    if (weight > 0) r.y[i] += sum / Math.max(1, weight);
  }
}
for (const r of ROADS.filter((q) => !q.elevated).toSorted((a, b) => (outranks(a, b) ? -1 : 1))) settle(r);
for (const r of ROADS.filter((q) => q.elevated)) settle(r);

// Campus terraces
export interface Pad {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  name: string;
}
export const PADS: Pad[] = [
  { name: 'kings', x0: 156, x1: 168, z0: -60, z1: -53, y: 40.95 },
  { name: 'ki-ling', x0: 220, x1: 234, z0: -267, z1: -242, y: 5.64 },
  { name: 'westwood', x0: -314, x1: -295, z0: -162, z1: -134, y: 15 },
  { name: 'street', x0: -130, x1: 47, z0: -33, z1: 66, y: 56 },
  { name: 'east', x0: 50, x1: 141, z0: -32, z1: 50, y: 55 },
  { name: 'east-south', x0: 130, x1: 194, z0: 10, z1: 50, y: 55 },
  { name: 'barracks', x0: 143, x1: 168, z0: -28, z1: -5, y: 41.8 },
  { name: 'rhenish', x0: 169, x1: 191, z0: -34, z1: -10, y: 44.0 },
  { name: 'main', x0: -29, x1: 55, z0: -67, z1: -5, y: 55 },
  { name: 'haking', x0: -232, x1: -129, z0: -4, z1: 53, y: 56 },
  { name: 'lily', x0: -84, x1: 48, z0: 74, z1: 132, y: 60 },
  { name: 'centennial', x0: -298, x1: -129, z0: 56, z1: 133, y: 58 },
  { name: 'tang', x0: 125, x1: 140, z0: -18, z1: 5, y: 55 },
  { name: 'shaw', x0: 54, x1: 124, z0: 58, z1: 104, y: 57 },
  { name: 'shaw-east', x0: 126, x1: 194, z0: 58, z1: 100, y: 59 },
  { name: 'library', x0: -28, x1: 21, z0: 0, z1: 28, y: 56.75 },
  { name: 'knowles', x0: 26, x1: 52, z0: 3, z1: 33, y: 59 },
  { name: 'kk', x0: 61, x1: 89, z0: 10, z1: 33, y: 59 },
  { name: 'museum', x0: 54, x1: 111, z0: -37, z1: -2, y: 55 },
  { name: 'science', x0: -29, x1: 4, z0: 56, z1: 76, y: 60 },
  { name: 'arcade', x0: -37, x1: 24, z0: 30, z1: 51, y: 56 },
  { name: 'battery', x0: -135, x1: -53, z0: 359, z1: 413, y: 162 },
];

const PROFILE: [number, number][] = [
  [-342, 3],
  [-300, 3.5],
  [-262, 4.4],
  [-238, 4.8],
  [-205, 11],
  [-182, 12.6],
  [-145, 24],
  [-100, 36],
  [-60, 43],
  [-30, 50],
  [40, 57],
  [100, 66],
  [150, 78],
  [200, 95],
  [270, 124],
  [340, 154],
  [400, 176],
  [460, 200],
];
const noise = createNoise2D(rng(1911));
// Terrace heights along the Sai Ying Pun ladder. Track the bases of buildings on each cross street.
const LADDER: [number, number][] = [
  [-342, 3],
  [-312, 3.6],
  [-284, 4.4],
  [-224, 7.4],
  [-199, 11],
  [-173, 17],
  [-140, 24],
  [-109, 32],
  [-69, 39],
  [-48, 42.9],
  [-30, 50],
];
function section(z: number, profile: [number, number][]) {
  let i = 0;
  while (i < profile.length - 2 && z > profile[i + 1][0]) i++;
  const [a, h] = profile[i],
    [b, k] = profile[i + 1];
  return lerp(h, k, clamp((z - a) / (b - a)));
}
const BELCHER_BANK: [number, number][] = [
  [-180, 13],
  [-150, 15.5],
  [-135, 16],
  [-114, 20.5],
  [-80, 27.5],
  [-50, 37],
  [-40, 40],
];
// Shift the profile with the two streets through Hill Road. Without this
// the old Queen's Road terrace reaches the backs of the tram-side shops.
const tramLine = road('DVR').pts.map(([x, z]): [number, number] => [x, z]);
const queensLine = road('QRW').pts.map(([x, z]): [number, number] => [x, z]);
function baseHeight(x: number, z: number) {
  let h = lerp(section(z, PROFILE), section(z, LADDER), smooth(78, 180, x) * smooth(-30, -48, z));
  if (x > -236 && x < 0 && z > -312 && z < -95) {
    const tram = section(x, tramLine);
    const queens = section(x, queensLine);
    const offset = lerp(tram + 250, queens + 194, clamp((z - tram) / (queens - tram)));
    const blend = smooth(-236, -213, x) * smooth(0, -32, x) * smooth(-312, -250, z) * smooth(-95, -139, z);
    h = lerp(h, section(z - offset, PROFILE), blend);
  }
  const up = smooth(120, 260, z);
  h += up * (noise(x * 0.009, z * 0.009) * 13 + noise(x * 0.03, z * 0.03) * 3.2);
  h -= up * 26 * smooth(200, 480, Math.abs(x - 40)); // the spur falls away east and west
  h -= smooth(-280, -480, x) * smooth(-150, 40, z) * 9;
  // Ease the bank beside Belcher's Street down to its surveyed approach.
  // The old north-south profile otherwise leaves an eight metre drop at the kerb.
  if (x < -285 && x > -428 && z < -40 && z > -180) {
    const bank = section(z, BELCHER_BANK);
    const weight = smooth(-285, -313, x) * smooth(-428, -380, x) * smooth(-40, -65, z) * smooth(-180, -150, z);
    h = lerp(h, bank, weight);
  }
  // Behind the downhill kerb below Hung Hing Ying, spread Bonham's drop
  // over the whole bank rather than a single steep triangle beside the houses.
  if (x > -79 && x < 75 && z > -145 && z < -66) {
    const bend = roadsNear(x, z, 37).find(({ road: r, side }) => r.id === 'PFL' && side > 0);
    if (bend) {
      const weight = smooth(-79, -46, x) * smooth(75, 42, x) * smooth(37, 16, bend.d);
      const bank = bend.y - 0.48 * Math.max(0, bend.d - verge(bend.road) - 1);
      h = lerp(h, bank, weight);
    }
  }
  // the western flank runs down to Pok Fu Lam Road, which would otherwise lie in a trench fifty metres deep
  const flank = 57 + (z - 140) * 0.04 + Math.max(0, x + 345) * 0.6;
  if (h > flank) h = lerp(h, flank, smooth(60, 150, z));
  // Follow the switchbacks, rather than carving a sheer trench through
  // the north-south height profile. Hatton's outside drops to the rail.
  if ((x > -158 && x < 141 && z > 155 && z < 398) || (x < -332 && z > 0 && z < 181)) {
    const n = roadsNear(x, z, 35).find(({ road: r }) => r.hill || r.id === 'PKF');
    if (n) {
      const blend = smooth(35, 11, n.d) * (n.road.hill ? smooth(155, 182, z) : smooth(0, 54, z));
      const run = Math.max(0, n.d - n.road.hw);
      const rise = n.road.hill ? n.side * run * (n.side < 0 ? 0.38 : 0.16) : clamp(h - n.y, -run * 0.23, run * 0.23);
      h = lerp(h, n.y + rise, blend);
    }
  }
  return h;
}

/** Terrain before roads are cut into it. */
export function naturalHeight(x: number, z: number) {
  let h = baseHeight(x, z);
  for (const p of PADS) {
    const d = Math.max(p.x0 - x, x - p.x1, p.z0 - z, z - p.z1);
    const apron = p.name === 'battery' ? 40 : 9;
    if (d < apron) h = lerp(p.y, h, smooth(0, apron, d));
  }
  // Through University Street out to Cheng Yu Tung: meet the existing
  // Haking Wong terrace, clear of the C1 bridge and the bus stop below.
  const westBank = Math.max(-278 - x, x + 232, 2 - z, z - 30);
  if (westBank < 9) h = lerp(56, h, smooth(0, 9, westBank));
  // Eliot and May stand parallel on two shelves above the museum.
  // Align the bank between them to the long walls, so the ground rises
  // behind Eliot rather than cutting through its lower windows.
  if (x > 80 && x < 160 && z > 30 && z < 108) {
    const c = Math.cos(0.33),
      s = Math.sin(0.33);
    const across = (x - 117.5) * c - (z - 64.3) * s;
    const uphill = (x - 117.5) * s + (z - 64.3) * c;
    const edge = Math.max(Math.abs(across) - 18, -12 - uphill, uphill - 23);
    const level = lerp(57.5, 63.2, smooth(-1, 9, uphill));
    h = lerp(level, h, smooth(0, 10, edge));
  }
  // Seat the Lodge on the bend, leaving the camber to the road below.
  const lodge = Math.max(Math.abs(x - 139.5) - 11, Math.abs(z - 119.25) - 7);
  if (lodge < 7) h = lerp(73.7, h, smooth(0, 7, lodge));
  // Seat the granite landing below the curved portico. Its outer step
  // meets the footway before the grade falls away to Western Street.
  if (x >= 156 && x <= 168 && z >= -62 && z <= -53) h = Math.min(h, 40.95);
  return h;
}
export const verge = (r: Road) => r.hw + (r.walk || 0.8);

// The gate and projecting eaves sit inside a recess in the uphill wall.
export const bankEdge = (r: Road, i: number, side: number) =>
  verge(r) + (r.id === 'PFL' && side < 0 && r.x[i] > 122 && r.x[i] < 139 ? 1.42 : 0.3);

function carvedHeight(x: number, z: number) {
  let h = naturalHeight(x, z);
  const near = roadsNear(x, z, 25);
  let ws = 0,
    ys = 0,
    wm = 0;
  for (const n of near) {
    // Leave a level threshold outside the shops and spread the climb at the
    // west end of Third Street, where it turns uphill above Queen's Road.
    const e = verge(n.road);
    const returnBend = n.road.id === 'PFL' && x > 15 && x < 65;
    // The four-metre terrain diagonal must stay below the whole
    // gate recess. The rise belongs behind the retaining wall.
    const gate = n.road.id === 'PFL' && n.side < 0 && x > 111 && x < 149;
    const apron = gate ? 5.1 : returnBend ? 3.2 : n.road.id === 'QRW' && x > -230 && x < 0 ? 1.9 : 1.6;
    const turn = n.road.id === 'THI' && x < 77 ? smooth(77, 42, x) * smooth(-91, -114, z) : 0;
    const w = 1 - smooth(e + apron, e + (n.road.hill ? 9 : 7 + turn * 10), n.d);
    if (w <= 0) continue;
    const p = w ** 6;
    ws += p;
    ys += p * n.y;
    wm = Math.max(wm, w);
  }
  if (ws > 0) h = lerp(h, ys / ws, wm);
  // Carve enclosed sunken site strictly behind King's College's retaining walls (all roads stay fixed).
  if (x >= 133.0 && x <= 160.0 && z >= -94.0 && z <= -65.5) h = Math.min(h, 37.35);
  if (x >= 136.0 && x <= 153.5 && z >= -65.5 && z <= -59.0) h = Math.min(h, 37.35);
  if (x >= 133.0 && x <= 136.0 && z >= -65.5 && z <= -61.0) h = Math.min(h, 37.35);
  if (x >= 141.0 && x <= 153.5 && z >= -59.0 && z <= -55.9) h = Math.min(h, 37.35);
  if (x >= 156.0 && x <= 165.0 && z >= -65.0 && z <= -58.2) h = Math.min(h, 40.3);
  // three more points of the grid lie under the curved steps
  if (x >= 165.0 && x <= 167.0 && z >= -64.0 && z <= -61.0) h = Math.min(h, 40.3);
  if (x >= 155.0 && x <= 160.0 && z >= -58.2 && z <= -55.9) h = Math.min(h, 40.3);
  return h;
}

// Baked height grid, shared by renderer, physics and gameplay
const HSTEP = 3.25;
export const HNX = Math.round(SIZE.x / HSTEP) + 1,
  HNZ = Math.round(SIZE.z / HSTEP) + 1;
export const HEIGHTS = new Float32Array(HNX * HNZ);
for (let j = 0; j < HNZ; j++)
  for (let i = 0; i < HNX; i++)
    HEIGHTS[j * HNX + i] = carvedHeight(BOUNDS.minX + (i / (HNX - 1)) * SIZE.x, BOUNDS.minZ + (j / (HNZ - 1)) * SIZE.z);

/** The three indices and weights for the terrain triangle under a spot.
 * Each pavement sample and each packed vertex needs one, so keep it flat. */
export function corners(x: number, z: number) {
  const fx = Math.min(HNX - 1.001, Math.max(0, ((x - BOUNDS.minX) / SIZE.x) * (HNX - 1)));
  const fz = Math.min(HNZ - 1.001, Math.max(0, ((z - BOUNDS.minZ) / SIZE.z) * (HNZ - 1)));
  const i = Math.floor(fx),
    j = Math.floor(fz);
  const u = fx - i,
    v = fz - j,
    o = j * HNX + i;
  return u + v <= 1
    ? { a: o, b: o + 1, c: o + HNX, wa: 1 - u - v, wb: u, wc: v }
    : { a: o + HNX + 1, b: o + HNX, c: o + 1, wa: u + v - 1, wb: 1 - u, wc: 1 - v };
}
export function heightAt({ a, b, c, wa, wb, wc }: ReturnType<typeof corners>) {
  return HEIGHTS[a] * wa + HEIGHTS[b] * wb + HEIGHTS[c] * wc;
}
/** Height of the ground as it is drawn and walked on: flat across each triangle. */
export const terrainY = (x: number, z: number) => heightAt(corners(x, z));
export const KERB = 0.16;
/** Walkable surface height (kerbs and carriageways included, flyover excluded). */
export function groundY(x: number, z: number) {
  const near = roadsNear(x, z, 13);
  for (const n of near) if (n.d <= n.road.hw) return n.y;
  for (const n of near) if (n.d <= n.road.hw + n.road.walk) return n.y + KERB;
  return terrainY(x, z);
}

// Places, for the HUD, the map and missions
export interface Place {
  id: string;
  name: string;
  zh: string;
  x: number;
  z: number;
  r: number;
}
export const PLACES: Place[] = [
  // The small labels follow the entrance terraces rather than the roofs.
  { id: 'eliot', name: 'Eliot Hall', zh: '儀禮堂', x: 115, z: 57, r: 12 },
  { id: 'may', name: 'May Hall', zh: '梅堂', x: 120, z: 74, r: 12 },
  { id: 'meng-wah', name: 'Meng Wah Complex', zh: '明華綜合大樓', x: 82.77, z: 77.8, r: 18 },
  { id: 'lodge', name: 'University Lodge', zh: '大學道一號', x: 141.6, z: 129, r: 13 },
  { id: 'tang', name: 'Tang Chi Ngong Building', zh: '鄧志昂樓', x: 133, z: -11, r: 13 },
  { id: 'run-run', name: 'Run Run Shaw Building', zh: '邵逸夫樓', x: 15, z: 64.1, r: 14 },
  { id: 'runme', name: 'Runme Shaw Building', zh: '邵仁枚樓', x: 52, z: 62.8, r: 14 },
  { id: 'shaw', name: 'Shaw Podium', zh: '邵逸夫平台', x: 32.5, z: 58.1, r: 13 },
  { id: 'starr', name: 'Starr Hall', zh: '施德堂', x: -303, z: -16, r: 13 },
  { id: 'lady-ho-tung', name: 'Lady Ho Tung Hall', zh: '何東夫人紀念堂', x: -273, z: -30, r: 13 },
  { id: 'inno', name: 'Tam Wing Fan Innovation Wing', zh: '譚榮芬創科翼', x: 2.6, z: 56.3, r: 10 },
  { id: 'chow-yei-ching', name: 'Chow Yei Ching Building', zh: '周亦卿樓', x: -142.55, z: 23, r: 12 },
  { id: 'simon-lee', name: 'Simon K.Y. Lee Hall', zh: '李國賢堂', x: -115.4, z: 23, r: 12 },
  { id: 'haking-wong', name: 'Haking Wong Building', zh: '黃克競樓', x: -82.7, z: 23, r: 16 },
  { id: 'inno-two', name: 'Innovation Wing Two', zh: '譚榮芬創科翼二期', x: 15, z: 59.1, r: 6 },
  { id: 'james-lee', name: 'Stephen Hui Geological Museum', zh: '許士芬地質博物館', x: -12.9, z: 64.8, r: 10 },
  { id: 'main', name: 'Main Building', zh: '本部大樓', x: 1.5, z: -33, r: 38 },
  { id: 'hhy', name: 'Hung Hing Ying Building', zh: '孔慶熒樓', x: 2.5, z: -72, r: 8 },
  { id: 'museum', name: 'University Museum', zh: '美術博物館', x: 76, z: -14, r: 20 },
  { id: 'library', name: 'Main Library', zh: '圖書館', x: 0, z: 15, r: 22 },
  { id: 'street', name: 'University Street', zh: '大學街', x: -90, z: 40, r: 70 },
  { id: 'lily', name: 'Lily Pond', zh: '荷花池', x: 6, z: 100, r: 36 },
  { id: 'centennial', name: 'Centennial Campus', zh: '百周年校園', x: -209, z: 8, r: 58 },
  { id: 'battery', name: 'Pinewood Battery', zh: '松林炮台', x: -95, z: 385, r: 52 },
  { id: 'lfs', name: 'Lung Fu Shan', zh: '龍虎山', x: 90, z: 270, r: 150 },
  { id: 'pier', name: 'Western Cargo Pier', zh: '西環貨運碼頭', x: 40, z: -334, r: 90 },
  { id: 'kings', name: "King's College", zh: '英皇書院', x: 148, z: -73, r: 34 },
  { id: 'barracks', name: 'Western Barracks', zh: '西區軍營', x: 155, z: -18, r: 16 },
  { id: 'rhenish', name: 'Chinese Rhenish Church', zh: '禮賢會香港堂', x: 179, z: -24, r: 15 },
  { id: 'kwan-yick-iii', name: 'Kwan Yick Building Phase III', zh: '均益大廈第三期', x: 145, z: -286.65, r: 34 },
  { id: 'westwood', name: 'The Westwood', zh: '西寶城', x: -307, z: -148, r: 32 },
  { id: 'ki-ling', name: "Ki Ling Lane Children's Playground", zh: '奇靈里兒童遊樂場', x: 227, z: -256, r: 13 },
  { id: 'syp', name: 'Sai Ying Pun', zh: '西營盤', x: 240, z: -200, r: 130 },
  { id: 'stt', name: 'Shek Tong Tsui', zh: '石塘咀', x: -230, z: -220, r: 190 },
];
export function placeAt(x: number, z: number) {
  let best: Place | null = null,
    b = 1;
  for (const p of PLACES) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d < b) {
      b = d;
      best = p;
    }
  }
  return best;
}
