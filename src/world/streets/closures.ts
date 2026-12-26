/**
 * Where a street leaves the map, the typhoon has shut it: a row of water-filled barriers (水馬) with a sign in front,
 * and behind it what the storm brought down.
 */
import { CylinderGeometry, Euler, ExtrudeGeometry, Matrix4, Quaternion, Shape, Vector3 } from 'three/webgpu';

import { hex, type GeometryBuilder, type Style, type V3 } from '../../core/geometry/geometry-builder';
import { rng, type Rng } from '../../core/rng';
import { signUV } from '../buildings/signs';
import { barrier, solid } from '../colliders';
import { beyond, CLOSURES, groundY, road } from '../layout';
import { fence } from './roads';

type Closure = (typeof CLOSURES)[number];

const prop = (c: string, rough = 0.6): Style => ({ mat: 'prop', c: hex(c), a: [rough, 0, 0, 0] });
const PLASTIC = [prop('#d9461f', 0.45), prop('#e9e7de', 0.45)];
const RECESS = [prop('#8d2a12', 0.7), prop('#a9a79f', 0.7)];
const LAMP: Style = { mat: 'neon', c: hex('#ffa51e'), a: [0, 0, 5, 0] };
const DARK = prop('#23262a');
const STEEL = prop('#9aa2a6', 0.4);
const BARK = prop('#4a382a', 0.9);
const BAMBOO = prop('#a98a45', 0.8);
const NET: Style = { mat: 'glass', c: hex('#2f9a66'), a: [0.7, 0, 0, 0] };

/** One barrier, 1.5 m long: a wide foot, sloped sides and a narrow top. */
const LONG = 1.44;
const body = (() => {
  const side: [number, number][] = [
    [0.25, 0],
    [0.25, 0.15],
    [0.2, 0.2],
    [0.13, 0.8],
    [0.09, 0.9],
  ];
  const shape = new Shape();
  shape.moveTo(-0.25, 0);
  for (const [x, y] of side) shape.lineTo(x, y);
  for (const [x, y] of side.toReversed()) shape.lineTo(-x, y);
  const g = new ExtrudeGeometry(shape, { depth: LONG, bevelEnabled: false });
  return g.rotateY(Math.PI / 2).translate(-LONG / 2, 0, 0);
})();

function barrierUnit(k: GeometryBuilder, n: number) {
  const c = n % 2;
  k.add(PLASTIC[c], body);
  // two recesses in each sloped face, where the slope lies from (0.2, 0.2) to (0.13, 0.8)
  for (const s of [-1, 1])
    for (const x of [-0.36, 0.36]) {
      const corner = (dx: number, y: number): V3 => [x + s * dx, y, s * (0.204 - ((y - 0.2) * 0.07) / 0.6)];
      k.quad(RECESS[c], corner(-0.22, 0.34), corner(0.22, 0.34), corner(0.2, 0.62), corner(-0.2, 0.62));
    }
  solid(k, 0, 0, 0, LONG, 0.9, 0.5);
  if (c) return;
  k.box(DARK, 0, 0.9, 0, 0.14, 0.06, 0.12);
  k.add(LAMP, new CylinderGeometry(0.075, 0.075, 0.1, 10), new Matrix4().makeTranslation(0, 1.01, 0));
}

/** The warning sign on its own two legs. */
function sign(k: GeometryBuilder) {
  for (const x of [-0.75, 0.75]) {
    k.box(STEEL, x, 0, 0, 0.05, 1.3, 0.05);
    k.box(DARK, x, 0, 0, 0.12, 0.06, 0.6);
  }
  k.box(DARK, 0, 0.78, 0, 2.06, 0.54, 0.04);
  const face: Style = { mat: 'sign', a: [0, 0, 0.7, 0] };
  k.quad(face, [-1, 0.8, 0.025], [1, 0.8, 0.025], [1, 1.3, 0.025], [-1, 1.3, 0.025], signUV('p', 3));
  solid(k, 0, 0, 0, 1.6, 1.3, 0.1);
}

/** A stick from one point to another. */
function limb(k: GeometryBuilder, s: Style, from: V3, to: V3, thick: number) {
  const a = new Vector3(...from),
    way = new Vector3(...to).sub(a);
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize());
  k.add(
    s,
    new CylinderGeometry(thick * 0.6, thick, way.length(), 6),
    new Matrix4().compose(a.addScaledVector(way, 0.5), turn, new Vector3(1, 1, 1)),
  );
}
/** A spray of leaves as the trees of the street have them, turned any way, somewhere about `at`. */
function leaves(k: GeometryBuilder, r: Rng, at: V3) {
  const shade = r.range(0.45, 0.8);
  const leaf: Style = { mat: 'leaf', c: [0.55 * shade, 0.85 * shade, 0.4 * shade], a: [0.05, 0, 0, 0] };
  const middle = new Vector3(at[0] + r.range(-0.7, 0.7), at[1] + r.range(-0.5, 0.4), at[2] + r.range(-0.6, 0.6));
  const turn = new Quaternion().setFromEuler(new Euler(r.range(-1.2, 1.2), r.range(0, 6.3), r.range(-0.6, 0.6)));
  const corner = (x: number, y: number): V3 => new Vector3(x, y, 0).applyQuaternion(turn).add(middle).toArray();
  const [a, b, c, d] = [corner(-0.6, -0.55), corner(0.6, -0.55), corner(0.6, 0.55), corner(-0.6, 0.55)];
  k.quad(leaf, a, b, c, d, [0, 0, 0.49, 1]);
  k.quad(leaf, b, a, d, c, [0, 0, 0.49, 1]);
}

// What lies behind the row. Local x runs along the row, and the street goes on towards -z.
/** A roadside tree lying across the street, its crown heaped high enough to hide what is behind it. */
function fallenTree(k: GeometryBuilder, r: Rng, half: number) {
  const root: V3 = [-half - 1, 0.45, -2.2],
    tip: V3 = [half * 0.4, 1, -3.6];
  limb(k, BARK, root, tip, 0.5);
  // A fallen trunk on a dead end can be approached from behind.
  // The cylinder tapers from a 0.5 m radius to 0.3 m.
  barrier(k.world(...root), k.world(...tip), -0.4, 0.9, 0.8);
  const n = Math.ceil(half * 3);
  for (let i = 0; i < n; i++) {
    const x = -half * 0.7 + ((i + r()) * half * 1.7) / n,
      top: V3 = [x + r.range(-0.8, 0.8), r.range(0.7, 2.1), r.range(-4.6, -2)];
    limb(k, BARK, [x * 0.6, 0.6, -3], top, 0.14);
    for (let card = 0; card < 9; card++) leaves(k, r, top);
  }
}
/** Bamboo scaffolding the wind has brought down across the street, still hung with its netting. */
function scaffolding(k: GeometryBuilder, r: Rng, half: number) {
  const n = Math.ceil((half * 2) / 1.6);
  const top = Array.from({ length: n + 1 }, (_, i): V3 => [
    -half + (i * half * 2) / n,
    r.range(2.2, 3.4),
    r.range(-3.2, -2.4),
  ]);
  for (const [i, [x, y, z]] of top.entries()) {
    limb(k, BAMBOO, [x + r.range(-0.3, 0.3), 0, -2], [x, y + 0.3, z], 0.05);
    if (i === 0) continue;
    const [px, py, pz] = top[i - 1];
    limb(k, BAMBOO, [px, py, pz], [x, y, z], 0.04);
    limb(k, BAMBOO, [px, 1, -2.2], [x, 1.1, -2.2], 0.04);
    k.sheet(NET, [px, 0.1, -2.15], [x, 0.1, -2.15], [x, y, z], [px, py, pz]);
  }
}
const DEBRIS = [fallenTree, scaffolding];

/** `edge`: whether the street leaves the map here, so that nothing may get past. */
function closure(k: GeometryBuilder, c: Omit<Closure, 'i' | 'way'>, n: number, edge = true) {
  const r = rng(1200 + n);
  const { x, z, tx, tz, half } = c;
  /** A point `o` metres along the row from its middle, to the right of whoever faces it, and `d` metres past it. */
  const spot = (o: number, d = 0): V3 => {
    const [px, pz] = [x - tz * o + tx * d, z + tx * o + tz * d];
    return [px, groundY(px, pz), pz];
  };
  const facing = Math.atan2(-tx, -tz);
  const units = Math.ceil((half * 2) / 1.5);
  for (let i = 0; i < units; i++) {
    const o = -half + ((i + 0.5) * half * 2) / units;
    const at = spot(o, r.range(-0.05, 0.02));
    k.at(at[0], at[1], at[2], facing + r.range(-0.035, 0.035), () => {
      barrierUnit(k, i + n);
    });
  }
  // nothing gets over the row, however high it comes: the umbrella meets it as it meets the edge of the map
  const [left, right] = [spot(-half), spot(half)];
  if (edge) barrier(left, right, -0.5, 250, 0.5, true);
  // fences from the ends of the row to the edge of the map, so there is no way round
  for (const end of edge ? [-half, half] : []) {
    let far = 0;
    while (beyond(spot(end, far)[0], spot(end, far)[2]) < 0 && far < 30) far += 0.25;
    const bays = Math.ceil(far / 3);
    for (let i = 0; i < bays; i++) fence(k, spot(end, (i * far) / bays), spot(end, ((i + 1) * far) / bays));
    if (bays) barrier(spot(end), spot(end, far), -0.5, 250, 0.2, true);
  }
  // in the lane that comes this way, which is the left one; inside the map, clear of where the traffic pulls up
  const post = spot(-c.road.hw / 2, edge ? -2.2 : -0.45);
  k.at(post[0], post[1], post[2], facing, () => {
    sign(k);
  });
  const middle = spot(0);
  k.at(middle[0], middle[1], middle[2], facing, () => {
    DEBRIS[n % DEBRIS.length](k, r, c.road.hw);
  });
}

export function buildClosures(k: GeometryBuilder) {
  for (const [n, c] of CLOSURES.entries()) closure(k, c, n);
  // Third Street goes on to the west in life, up to Pok Fu Lam Road. The map stops here, so the storm has shut it.
  const r = road('THI');
  const [tx, tz] = [-r.tx[0], -r.tz[0]];
  closure(k, { road: r, x: r.x[0] + tx, z: r.z[0] + tz, tx, tz, half: r.hw + r.walk }, CLOSURES.length, false);
}
