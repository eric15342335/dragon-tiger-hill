/**
 * Looks for ground that clips. It pulls the finished geometry out of a build and asks sixteen questions with
 * three-mesh-bvh, half a metre at a time:
 *
 *   poke      does the hillside show through a road, pavement or floor?
 *   flicker   do two surfaces lie so close together that the depth buffer cannot separate them?
 *   blocked   does anything solid stand in a traffic lane or on the mission routes?
 *   hole      looking around from the road, is the nearest face one that points away, and so is not drawn?
 *   snag      does an invisible collision shape stand in a lane, where a car would stop dead?
 *   uneven    where the walking map goes, is the floor you see more than 3 cm above or below the one you stand on?
 *   gap       is there a street or pavement with nothing laid on it?
 *   float     does paving end in mid-air, with no side below its edge?
 *   inside    does paving run on into a building?
 *   ledge     does the paving jump up or down with an open slit, or by more than a tall step?
 *   low       does a sign hang where people would walk into it, or is it partly buried?
 *   covered   does anything stand in front of a sign?
 *   pit       does the ground beside a building drop away more steeply than a person can climb?
 *   window    is any window or louvre of a facade below the paving in front of it?
 *   sink      does anybody who comes down on a roof or a canopy fall through it?
 *   ghost     is something thick and solid-looking drawn where bodies, bullets and the camera pass through?
 *
 *   bun run clipping              report, and fail if anything is found
 *   bun run clipping --list 40    show more places
 */
import { parseArgs } from 'node:util';

import { importNavMesh, getNavMeshPositionsAndIndices, init } from 'recast-navigation';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

import { EDGE, KERB, ROADS } from '../src/world/layout';
import { openGame } from './lib/game';
import { signObstruction } from './lib/sign-clearance';

const { values } = parseArgs({
  options: { page: { type: 'string', default: 'dist/index.html' }, list: { type: 'string', default: '12' } },
});
const game = await openGame({ page: values.page, tier: 'high', title: true, size: '320x180' });
const { meshes, lanes, solid } = await game.page.evaluate(() => {
  const { positions, indices } = window.collision();
  return {
    meshes: window.game.survey().map((m) => ({
      name: m.name,
      panes: m.uv && m.dim && m.aux ? [m.uv, m.dim, m.aux].map((a) => new Uint8Array(a.buffer).toBase64()) : null,
      p: new Uint8Array(m.position.buffer).toBase64(),
      i: new Uint8Array(m.index.buffer).toBase64(),
    })),
    lanes: window.game.lanes(),
    solid: { p: new Uint8Array(positions.buffer).toBase64(), i: new Uint8Array(indices.buffer).toBase64() },
  };
});

const bytes = (s: string) => Uint8Array.fromBase64(s).buffer;
const COVER = new Set(['road', 'walk', 'paver', 'tile']);
const SOFT = new Set(['leaf', 'glass', 'decal', 'neon', 'sign']);
const join = (keep: (name: string) => boolean) => {
  const [p, i, owner]: [number[], number[], string[]] = [[], [], []];
  for (const m of meshes) {
    if (!keep(m.name)) continue;
    const base = p.length / 3;
    for (const v of new Float32Array(bytes(m.p))) p.push(v);
    for (const v of new Uint32Array(bytes(m.i))) {
      i.push(base + v);
      if (i.length % 3 === 0) owner.push(m.name);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(i);
  return { bvh: new MeshBVH(g, { indirect: true }), owner, g };
};
const shapes = new BufferGeometry();
shapes.setAttribute('position', new BufferAttribute(new Float32Array(bytes(solid.p)), 3));
shapes.setIndex(new BufferAttribute(new Uint32Array(bytes(solid.i)), 1));
const physical = new MeshBVH(shapes, { indirect: true });
const land = join((n) => n === 'terrain');
const cover = join((n) => COVER.has(n));
const built = join((n) => n !== 'terrain' && !SOFT.has(n));
/** Shop signs are lettered on both sides, so they hide the open front of the box they hang on. */
const visible = join((n) => n !== 'terrain' && (n === 'sign' || !SOFT.has(n)));

const paving = join((n) => n === 'road' || n === 'walk');
const walls = join((n) => n === 'facade');
const signs = join((n) => n === 'sign');

const KINDS = [
  'poke',
  'flicker',
  'blocked',
  'hole',
  'snag',
  'uneven',
  'gap',
  'float',
  'inside',
  'ledge',
  'low',
  'covered',
  'pit',
  'window',
  'sink',
  'ghost',
] as const;
interface Finding {
  kind: (typeof KINDS)[number];
  what: string;
  x: number;
  y: number;
  z: number;
  by: number;
}
const found: Finding[] = [];
const ray = new Ray();
const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);
const { g } = cover;
const at = (v: number, out: Vector3) => out.fromBufferAttribute(g.attributes['position'], v);
const [a, b, c, n, q] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const seen = new Set<string>();
let looked = 0;
for (let t = 0; t < cover.owner.length; t++) {
  at(g.index?.getX(t * 3) ?? 0, a);
  at(g.index?.getX(t * 3 + 1) ?? 0, b);
  at(g.index?.getX(t * 3 + 2) ?? 0, c);
  n.subVectors(b, a).cross(q.subVectors(c, a));
  const area = n.length() / 2;
  if (area < 0.02 || n.normalize().y < 0.7) continue;
  const steps = Math.min(40, Math.ceil(Math.sqrt(area) / 0.5));
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < steps - i; j++) {
      const [u, v] = [(i + 0.33) / steps, (j + 0.33) / steps];
      q.copy(a)
        .multiplyScalar(1 - u - v)
        .addScaledVector(b, u)
        .addScaledVector(c, v);
      const key = `${cover.owner[t]}|${Math.round(q.x * 2)}|${Math.round(q.z * 2)}|${Math.round(q.y)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      looked += 1;
      ray.origin.set(q.x, q.y + 1.6, q.z);
      ray.direction.copy(DOWN);
      const ground = land.bvh.raycastFirst(ray, DoubleSide);
      if (ground && ground.distance < 1.6 - 0.005)
        found.push({ kind: 'poke', what: cover.owner[t], x: q.x, y: q.y, z: q.z, by: 1.6 - ground.distance });
      else if (ground && ground.distance < 1.6 + 0.035)
        found.push({
          kind: 'flicker',
          what: `${cover.owner[t]} on terrain`,
          x: q.x,
          y: q.y,
          z: q.z,
          by: ground.distance - 1.6,
        });
      ray.origin.y = q.y + 0.05;
      for (const hit of built.bvh.raycast(ray, DoubleSide, 0, 0.1)) {
        const other = built.owner[hit.faceIndex ?? 0];
        const gap = Math.abs(hit.distance - 0.05);
        if (gap > 0.012 || (gap < 1e-4 && other === cover.owner[t]) || (hit.face?.normal.dot(n) ?? 0) < 0.9999)
          continue;
        found.push({ kind: 'flicker', what: `${cover.owner[t]} on ${other}`, x: q.x, y: q.y, z: q.z, by: gap });
        break;
      }
    }
}
// drive every lane and walk every route with a rake of rays at bumper and head height
for (const lane of lanes)
  for (let i = 1; i < lane.points.length; i++) {
    a.set(...lane.points[i - 1]);
    b.set(...lane.points[i]);
    const length = a.distanceTo(b);
    // the barriers that close the map are supposed to be in the way
    if (length < 0.01 || Math.abs(a.x) > 455 || a.z > 436) continue;
    ray.direction.subVectors(b, a).normalize();
    for (const height of lane.heights) {
      ray.origin.copy(a).setY(a.y + height);
      const snag = physical.raycastFirst(ray, DoubleSide, 0, length);
      if (snag)
        found.push({ kind: 'snag', what: lane.name, x: snag.point.x, y: snag.point.y, z: snag.point.z, by: height });
      const hit = built.bvh.raycastFirst(ray, DoubleSide, 0, length);
      const hill = land.bvh.raycastFirst(ray, DoubleSide, 0, length);
      const first = hit ?? hill;
      if (!first) continue;
      const what = `${lane.name} by ${hit ? built.owner[hit.faceIndex ?? 0] : 'terrain'}`;
      found.push({ kind: 'blocked', what, x: first.point.x, y: first.point.y, z: first.point.z, by: height });
    }
  }
for (const lane of lanes.filter((l) => l.name !== 'flight'))
  for (let i = 0; i < lane.points.length; i += 2) {
    a.set(...lane.points[i]);
    if (Math.abs(a.x) > 450 || a.z > 430) continue;
    for (let turn = 0; turn < 12; turn++)
      for (const pitch of [-0.45, -0.2, -0.04]) {
        const angle = (turn / 12) * Math.PI * 2;
        ray.origin.copy(a).setY(a.y + 1.6);
        ray.direction.set(Math.sin(angle) * Math.cos(pitch), Math.sin(pitch), Math.cos(angle) * Math.cos(pitch));
        const hit = visible.bvh.raycastFirst(ray, DoubleSide, 0, 45);
        if (!hit || visible.owner[hit.faceIndex ?? 0] === 'sign') continue;
        // railings and parapets are drawn as two faces back to back, and either one will do
        const near = visible.bvh.raycast(ray, DoubleSide, hit.distance - 0.01, hit.distance + 0.02);
        if (near.some((h) => (h.face?.normal.dot(ray.direction) ?? -1) < 0.02)) continue;
        const hill = land.bvh.raycastFirst(ray, DoubleSide, 0, hit.distance);
        if (hill) continue;
        const what = `${visible.owner[hit.faceIndex ?? 0]} seen from ${lane.name}`;
        found.push({ kind: 'hole', what, x: hit.point.x, y: hit.point.y, z: hit.point.z, by: hit.distance });
      }
  }
// the openings of every facade against the paving in front of them
const openings = new Set<string>();
for (const m of meshes) {
  if (!m.panes) continue;
  const [uv, dim, aux] = m.panes.map((s) => new Float32Array(bytes(s)));
  const p = new Float32Array(bytes(m.p));
  const index = new Uint32Array(bytes(m.i));
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
    a.fromArray(p, i * 3);
    b.fromArray(p, j * 3);
    c.fromArray(p, k * 3);
    n.copy(b).sub(a).cross(q.copy(c).sub(a)).normalize();
    const [cw, ch, ww, wh] = dim.subarray(i * 4, i * 4 + 4);
    const kind = aux[i * 4 + 2];
    const [us, vs] = [0, 1].map((o) => [i, j, k].map((v) => uv[v * 2 + o]));
    const area = (us[1] - us[0]) * (vs[2] - vs[0]) - (us[2] - us[0]) * (vs[1] - vs[0]);
    if (Math.abs(n.y) > 0.1 || Math.abs(area) < 1e-6) continue;
    const low = Math.min(...vs);
    // the shader's window, and under a home's the louvre of its air conditioner
    const sill = ch * (kind === 2 ? 0.45 : 0.55) - wh / 2 - (kind === 0 ? 0.47 : 0.05);
    for (let col = Math.floor(Math.min(...us) / cw); col * cw < Math.max(...us); col++)
      for (let row = Math.floor(low / ch); row * ch < Math.max(...vs); row++)
        for (const side of [-0.45, 0.45]) {
          const u = (col + 0.5) * cw + side * ww;
          const v = Math.max(row * ch + sill, low + 0.02);
          if (v > row * ch + sill + wh) continue;
          const w1 = ((u - us[0]) * (vs[2] - vs[0]) - (us[2] - us[0]) * (v - vs[0])) / area;
          const w2 = ((us[1] - us[0]) * (v - vs[0]) - (u - us[0]) * (vs[1] - vs[0])) / area;
          if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
          q.copy(a)
            .multiplyScalar(1 - w1 - w2)
            .addScaledVector(b, w1)
            .addScaledVector(c, w2)
            .addScaledVector(n, 0.4);
          ray.origin.set(q.x, q.y + 6, q.z);
          ray.direction.copy(DOWN);
          const paved = paving.bvh.raycastFirst(ray, DoubleSide, 0, 6 - 0.1);
          const key = `${Math.round(q.x)}|${Math.round(q.y)}|${Math.round(q.z)}`;
          if (!paved || openings.has(key)) continue;
          openings.add(key);
          found.push({ kind: 'window', what: 'under the paving', x: q.x, y: q.y, z: q.z, by: 6 - paved.distance });
        }
  }
}
/** The barriers that close the map stand outside the city, and nobody gets there. */
const closed = (x: number, z: number) => Math.abs(x) > 450 || z > 430;
const report = (kind: Finding['kind'], what: string, p: Vector3, by: number) => {
  found.push({ kind, what, x: p.x, y: p.y, z: p.z, by });
};
/** First thing hit from a point, as a distance, or null. */
const reach = (tree: MeshBVH, from: Vector3, way: Vector3, far: number) => {
  ray.origin.copy(from);
  ray.direction.copy(way);
  return tree.raycastFirst(ray, DoubleSide, 0, far);
};
// every street from one side of its pavements to the other, on a half metre grid
for (const r of ROADS) {
  const half = r.hw + r.walk - 0.15;
  for (let i = 0; i < r.n - 1; i++)
    for (const t of [0.05, 0.3, 0.55, 0.8])
      for (let off = -half; off <= half; off += 0.5) {
        const mix = (list: Float32Array) => list[i] + (list[i + 1] - list[i]) * t;
        q.set(mix(r.x) - mix(r.tz) * off, mix(r.y) + 1, mix(r.z) + mix(r.tx) * off);
        if (closed(q.x, q.z)) continue;
        const hit = reach(paving.bvh, q, DOWN, 1.45);
        const high = Math.abs(off) > r.hw ? KERB : 0;
        q.y -= 1;
        if (!hit) report('gap', `${r.id} ${high ? 'pavement' : 'carriageway'}`, q, off);
      }
}
const AROUND = [0, 1, 2, 3, 4, 5, 6, 7].map(
  (k) => new Vector3(Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4)),
);
const away = new Vector3();
const floor = new Set<string>();
for (let t = 0; t < paving.owner.length; t++) {
  const corner = (k: number, out: Vector3) =>
    out.fromBufferAttribute(paving.g.attributes['position'], paving.g.index?.getX(t * 3 + k) ?? 0);
  corner(0, a);
  corner(1, b);
  corner(2, c);
  // stairs have undersides too
  if (paving.owner[t] !== 'walk' || n.subVectors(b, a).cross(q.subVectors(c, a)).normalize().y < 0.7) continue;
  for (const [u, v] of [
    [0.33, 0.33],
    [0.8, 0.1],
    [0.1, 0.8],
    [0.1, 0.1],
  ]) {
    q.copy(a)
      .multiplyScalar(1 - u - v)
      .addScaledVector(b, u)
      .addScaledVector(c, v);
    const key = `${Math.round(q.x * 2)}|${Math.round(q.z * 2)}|${Math.round(q.y)}`;
    if (floor.has(key) || closed(q.x, q.z)) continue;
    floor.add(key);
    n.copy(q).setY(q.y + 1.2);
    const behind = AROUND.filter((way) => {
      const hit = reach(walls.bvh, n, way, 25);
      // paving is tucked a little way under the walls it meets
      return hit?.face && hit.distance > 0.8 && hit.face.normal.dot(way) > 0;
    });
    if (behind.length > 6) report('inside', 'walk in a building', q, behind.length);
    // paving is tucked under the edge of the flyover too, where its steps are out of sight
    const hidden = reach(built.bvh, n.copy(q).setY(q.y + 0.02), UP, 2.5) !== null;
    for (const way of AROUND) {
      away.copy(q).addScaledVector(way, 0.15);
      away.y += 1;
      const beside = reach(paving.bvh, away, DOWN, 2);
      const step = beside && !hidden ? 1 - beside.distance : 0;
      if (Math.abs(step) > 0.65) report('ledge', 'step in walk', q, step);
      else if (Math.abs(step) > 0.07) {
        // look at the step from its lower side
        const from = step > 0 ? n.copy(q) : n.copy(away);
        from.y = q.y + step / 2;
        const across = step > 0 ? way : way.clone().negate();
        if (!reach(built.bvh, from, across, 0.2)) report('ledge', 'open step in walk', q, step);
      }
      away.copy(q).addScaledVector(way, 0.6);
      away.y += 1.2;
      // still paved, or built over, or level with the soil next to it
      if (reach(built.bvh, away, DOWN, 1.6) || reach(land.bvh, away, DOWN, 1.55)) continue;
      away.y = q.y - 0.1;
      const back = n.copy(way).negate();
      if (!reach(built.bvh, away, back, 0.62)) report('float', 'edge of walk', q, 0.6);
    }
  }
}
for (let t = 0; t < signs.owner.length; t++) {
  const corner = (k: number, out: Vector3) =>
    out.fromBufferAttribute(signs.g.attributes['position'], signs.g.index?.getX(t * 3 + k) ?? 0);
  corner(0, a);
  corner(1, b);
  corner(2, c);
  if (closed(a.x, a.z)) continue;
  n.subVectors(b, a).cross(q.subVectors(c, a)).normalize();
  if (Math.abs(n.y) > 0.5) continue;
  for (const [u, v] of [
    [0.33, 0.33],
    [0.15, 0.7],
    [0.7, 0.15],
    [0.15, 0.15],
  ]) {
    q.copy(a)
      .multiplyScalar(1 - u - v)
      .addScaledVector(b, u)
      .addScaledVector(c, v);
    away.copy(q).addScaledVector(n, 0.006);
    const front = reach(built.bvh, away, n, 0.2);
    if (front) report('covered', `sign behind ${built.owner[front.faceIndex ?? 0]}`, q, front.distance);
  }
  const lowest = [a, b, c].reduce((p, r) => (r.y < p.y ? r : p));
  away.copy(lowest).addScaledVector(n, 0.05);
  const ceiling = reach(physical, away, UP, 6)?.point.y;
  const flat = reach(physical, away, n.negate(), 0.25);
  // Inspect both the pavement overhead and the one under the sign. A first hit alone can hide a low sign below a bridge.
  ray.origin.copy(away).setY(away.y + 6);
  ray.direction.copy(DOWN);
  const faces = paving.bvh
    .raycast(ray, DoubleSide, 0, 8.2)
    .map((hit) => ({ y: hit.point.y, normal: hit.face?.normal.y ?? 0 }));
  const street = signObstruction(lowest.y, Math.max(a.y, b.y, c.y), !!flat, ceiling, faces);
  if (street !== undefined) report('low', 'sign over a street', lowest, street - lowest.y);
}
/** The steepest ground a walker gets up, as in player.ts. */
const CLIMB = Math.cos(0.95);
for (let t = 0; t < land.owner.length; t++) {
  const corner = (k: number, out: Vector3) =>
    out.fromBufferAttribute(land.g.attributes['position'], land.g.index?.getX(t * 3 + k) ?? 0);
  corner(0, a);
  corner(1, b);
  corner(2, c);
  n.subVectors(b, a).cross(q.subVectors(c, a)).normalize();
  if (n.y > CLIMB) continue;
  q.copy(a).add(b).add(c).divideScalar(3);
  // under a roof or a road nobody sees it, and the cuttings on the hill are meant to be steep
  if (closed(q.x, q.z) || reach(built.bvh, away.copy(q).setY(q.y + 0.05), UP, 300)) continue;
  away.y = Math.max(a.y, b.y, c.y) + 1;
  if (!AROUND.some((way) => reach(walls.bvh, away, way, 8))) continue;
  report('pit', 'steep ground', q, Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y));
}
// from all over the walking map, look around at chest and eye height for something drawn that nothing solid backs up
await init();
const { navMesh } = importNavMesh(new Uint8Array(await Bun.file('src/assets/navigation/mesh.bin').arrayBuffer()));
const [ground, triangles] = getNavMeshPositionsAndIndices(navMesh);
const walkers = new Map<string, Vector3>();
// roofs are islands in the walking map that only an umbrella reaches. Ground is in one of the big islands, or on the hill.
const islands: number[] = [];
const joins = new Map<string, number>();
const root = (k: number): number => (islands[k] === k ? k : (islands[k] = root(islands[k])));
const corners = Array.from(triangles, (v) => {
  const key = a
    .fromArray(ground, v * 3)
    .toArray()
    .map((x) => Math.round(x * 4))
    .join();
  const known = joins.get(key) ?? joins.size;
  joins.set(key, known);
  islands[known] ??= known;
  return known;
});
for (let t = 0; t < triangles.length; t += 3) for (const k of [1, 2]) islands[root(corners[t + k])] = root(corners[t]);
const areas = new Map<number, number>();
for (let t = 0; t < triangles.length; t += 3) {
  a.fromArray(ground, triangles[t] * 3);
  const area =
    n
      .fromArray(ground, triangles[t + 1] * 3)
      .sub(a)
      .cross(q.fromArray(ground, triangles[t + 2] * 3).sub(a))
      .length() / 2;
  areas.set(root(corners[t]), (areas.get(root(corners[t])) ?? 0) + area);
}
for (let t = 0; t < triangles.length; t += 3) {
  const small = (areas.get(root(corners[t])) ?? 0) < 10_000;
  a.fromArray(ground, triangles[t] * 3);
  b.fromArray(ground, triangles[t + 1] * 3);
  c.fromArray(ground, triangles[t + 2] * 3);
  const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c)) / 3));
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < steps - i; j++) {
      const [u, v] = [(i + 0.33) / steps, (j + 0.33) / steps];
      q.copy(a)
        .multiplyScalar(1 - u - v)
        .addScaledVector(b, u)
        .addScaledVector(c, v);
      if (closed(q.x, q.z) || (small && !reach(land.bvh, away.copy(q).setY(q.y + 1), DOWN, 2.5))) continue;
      walkers.set(`${Math.round(q.x / 3)}|${Math.round(q.y / 2)}|${Math.round(q.z / 3)}`, q.clone());
    }
}
// every floor in the walking map, roofs too: what is drawn there against what the feet rest on
// water is glass that is stood on
const seenFloor = join((name) => name === 'glass' || !SOFT.has(name));
const stood = new Set<string>();
/** The first drawn face down a ray that looks up: the underside of something overhead is not a floor. */
const surfaceAt = (down: Ray) =>
  seenFloor.bvh
    .raycast(down, DoubleSide, 0, 3)
    .filter((hit) => (hit.face?.normal.y ?? 0) > 0.5)
    .toSorted((l, r) => l.distance - r.distance)
    .at(0);
for (let t = 0; t < triangles.length; t += 3) {
  const [p0, p1, p2] = [0, 1, 2].map((k) => new Vector3().fromArray(ground, triangles[t + k] * 3));
  const steps = Math.max(1, Math.ceil(Math.max(p0.distanceTo(p1), p0.distanceTo(p2), p1.distanceTo(p2)) / 0.75));
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < steps - i; j++) {
      const [u, v] = [(i + 0.33) / steps, (j + 0.33) / steps];
      q.copy(p0)
        .multiplyScalar(1 - u - v)
        .addScaledVector(p1, u)
        .addScaledVector(p2, v);
      const key = `${Math.round(q.x * 2)}|${Math.round(q.y)}|${Math.round(q.z * 2)}`;
      if (closed(q.x, q.z) || stood.has(key)) continue;
      stood.add(key);
      const under = reach(physical, away.copy(q).setY(q.y + 0.5), DOWN, 1.2);
      if (!under?.face) continue;
      const floorY = under.point.y;
      // nobody stands inside something solid: looking up from there, the first face met looks away
      const lid = reach(physical, away.copy(q).setY(floorY + 0.05), UP, 300);
      if ((lid?.face?.normal.y ?? -1) > 0) continue;
      // a flight of steps is walked as a smooth ramp, half a riser (8.5 cm) above and below its treads, and a hillside
      // or a ramp is drawn in facets that are not the ones it is felt with
      const limit = Math.abs(under.face.normal.y) < 0.995 ? 0.1 : 0.03;
      // the first face down from knee height that looks up: the underside of something overhead is not a floor
      ray.origin.set(q.x, floorY + 0.7, q.z);
      ray.direction.copy(DOWN);
      const top = surfaceAt(ray);
      // a floor with nothing at all drawn near it is an invisible platform, which is another kind of fault
      if (!top) continue;
      const by = top.point.y - floorY;
      // a rail, a bar or a flower stem is no floor: a floor is still there a hand's breadth to every side
      const narrow = [
        [0.1, 0],
        [-0.1, 0],
        [0, 0.1],
        [0, -0.1],
      ].some(([dx, dz]) => {
        ray.origin.set(q.x + dx, floorY + 0.7, q.z + dz);
        const beside = surfaceAt(ray);
        // where a flat floor with the same tilt would be
        const { x, y, z } = top.face?.normal ?? UP;
        return !beside || Math.abs(beside.point.y - (top.point.y - (x * dx + z * dz) / y)) > 0.02;
      });
      if (narrow) continue;
      if (Math.abs(by) > limit)
        found.push({
          kind: 'uneven',
          what: `${seenFloor.owner[top.faceIndex ?? 0]} against its collision`,
          x: q.x,
          y: floorY,
          z: q.z,
          by,
        });
    }
}
// an umbrella can come down anywhere, so everything as wide as a person that is seen from above has to hold them
const seenFromAbove = (x: number, z: number) => reach(seenFloor.bvh, away.set(x, 400, z), DOWN, 450);
for (let x = EDGE.minX; x < EDGE.maxX; x += 1)
  for (let z = EDGE.minZ; z < EDGE.maxZ; z += 1) {
    const top = seenFromAbove(x, z);
    if (!top?.face || Math.abs(top.face.normal.y) < 0.7) continue;
    const { y } = top.point;
    const by = y + 1 - (reach(physical, away.set(x, y + 1, z), DOWN, 450)?.point.y ?? y + 1);
    // where there is nothing solid further down either, there is only the sea
    if (by < 1.5) continue;
    const wide = [
      [0.4, 0],
      [-0.4, 0],
      [0, 0.4],
      [0, -0.4],
    ].every(([dx, dz]) => Math.abs((seenFromAbove(x + dx, z + dz)?.point.y ?? 0) - y) < 0.4);
    if (wide) found.push({ kind: 'sink', what: seenFloor.owner[top.faceIndex ?? 0], x, y, z, by: by - 1 });
  }
const WAYS = Array.from(
  { length: 16 },
  (_, k) => new Vector3(Math.cos((k * Math.PI) / 8), 0, Math.sin((k * Math.PI) / 8)),
);
/** How far off something drawn is, going one way, or a long way if there is nothing. */
const drawn = (from: Vector3, way: Vector3, far: number) => reach(built.bvh, from, way, far)?.distance ?? 99;
const rays: number[] = [];
const spotted: { what: string; at: Vector3; by: number }[] = [];
const taken = new Set<string>();
const [eye, side] = [new Vector3(), new Vector3()];
for (const p of walkers.values()) {
  const floorAt = reach(physical, away.copy(p).setY(p.y + 0.5), DOWN, 2);
  for (const height of [1.1, 1.6])
    for (const way of WAYS) {
      eye.copy(p).setY((floorAt ? floorAt.point.y : p.y) + height);
      const hit = reach(built.bvh, eye, way, 25);
      // from behind it is not drawn
      if (!hit?.face || hit.distance < 0.05 || hit.face.normal.dot(way) >= 0) continue;
      // the top of a ramp, a roof or a sloping kerb is ground, not something that stands in the way
      if (Math.abs(hit.face.normal.y) > 0.7) continue;
      const what = built.owner[hit.faceIndex ?? 0];
      const surface = hit.point.clone();
      const key = `${what}|${Math.round(surface.x * 2)}|${Math.round(surface.y * 2)}|${Math.round(surface.z * 2)}`;
      if (taken.has(key)) continue;
      // thinner than 0.3 m front to back, side to side or top to bottom: a sheet, a rail, a post, a board or a ledge.
      // Front to back, something solid has a far side that faces on, away from whoever is looking.
      const back = reach(built.bvh, n.copy(surface).addScaledVector(way, 0.002), way, 30);
      if (!back?.face || back.distance < 0.3 || back.face.normal.dot(way) <= 0) continue;
      const slim = [
        side.set(-way.z, 0, way.x).multiplyScalar(0.15).clone(),
        side.set(way.z, 0, -way.x).multiplyScalar(0.15).clone(),
        new Vector3(0, 0.15, 0),
        new Vector3(0, -0.15, 0),
      ].some((shift) => Math.abs(drawn(away.copy(eye).add(shift), way, 26) - hit.distance) > 0.3);
      if (slim) continue;
      taken.add(key);
      const { normal } = hit.face;
      rays.push(eye.x, eye.y, eye.z, way.x, way.z, hit.distance, normal.x, normal.y, normal.z);
      spotted.push({ what, at: surface, by: hit.distance });
    }
}
// ask the physics world itself, the way a bullet does: railings and other soft shapes do not count
const through = await game.page.evaluate(
  (packed) => {
    const all = new Float32Array(Uint8Array.fromBase64(packed).buffer);
    const { physics } = window.game;
    physics.step();
    const [origin, dir, from, into] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0 }));
    const missed: number[] = [];
    const stops = (start: typeof origin, way: typeof dir, far: number) =>
      window.cast(physics, start, way, far) !== null;
    for (let k = 0; k < all.length; k += 9) {
      const [x, y, z, dx, dz, far, nx, ny, nz] = all.subarray(k, k + 9);
      Object.assign(origin, { x, y, z });
      Object.assign(dir, { x: dx, z: dz });
      if (stops(origin, dir, far + 0.6)) continue;
      // what is felt at the drawn surface but stops no bullet is a railing, which is meant to be seen and shot through
      // (asked from close by, as another railing may stand between)
      Object.assign(from, { x: x + dx * (far - 0.3), y, z: z + dz * (far - 0.3) });
      if (window.cast(physics, from, dir, 0.6, 0xffff) !== null) continue;
      // a ray that only grazes a surface can slip past the shape behind it, so look straight into the surface as well
      Object.assign(from, { x: x + dx * far + nx * 0.05, y: y + ny * 0.05, z: z + dz * far + nz * 0.05 });
      Object.assign(into, { x: -nx, y: -ny, z: -nz });
      if (stops(from, into, 0.65)) continue;
      // a slope or a flight of steps is felt as a ramp, a hand's width under its treads: not a way through
      origin.y -= 0.2;
      if (!stops(origin, dir, far + 0.6)) missed.push(k / 9);
    }
    return missed;
  },
  new Uint8Array(new Float32Array(rays).buffer).toBase64(),
);
await game.close();
/** Whether somebody can walk right up to a surface, so that it matters what it stops. */
const close = ({ x, y, z }: Vector3) =>
  [-1, 0, 1].some((i) =>
    [-1, 0, 1].some((j) =>
      [-1, 0, 1].some((up) => {
        const p = walkers.get(`${Math.round(x / 3) + i}|${Math.round(y / 2) - 1 + up}|${Math.round(z / 3) + j}`);
        return p !== undefined && Math.hypot(p.x - x, p.z - z) < 4 && y - p.y > 0.3 && y - p.y < 2.4;
      }),
    ),
  );
for (const k of through) if (close(spotted[k].at)) report('ghost', spotted[k].what, spotted[k].at, spotted[k].by);
const most = Number(values.list);
for (const kind of KINDS) {
  const list = found.filter((f) => f.kind === kind);
  process.stdout.write(`${kind}: ${list.length}\n`);
  const groups = Map.groupBy(list, (f) => `${f.what} near ${Math.round(f.x / 25) * 25},${Math.round(f.z / 25) * 25}`);
  for (const [name, spots] of [...groups].toSorted((p, r) => r[1].length - p[1].length).slice(0, most)) {
    const worst = spots.reduce((p, r) => (Math.abs(r.by) > Math.abs(p.by) ? r : p));
    process.stdout.write(
      `  ${name}: ${spots.length}, worst ${worst.by.toFixed(3)} m at ${worst.x.toFixed(1)}, ${worst.y.toFixed(1)}, ${worst.z.toFixed(1)}\n`,
    );
  }
}
process.stdout.write(`Checked ${looked} points of paving and ${lanes.length} lanes and routes.\n`);
process.exitCode = found.length ? 1 : 0;
