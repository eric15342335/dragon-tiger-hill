/** Kerbside railings: each two-metre section is drawn apart from the town, so that one can be broken on its own. */
import { type Camera, Group, InstancedMesh, type Material, Matrix4, Mesh, Vector3 } from 'three/webgpu';

import { type FinishOptions, GeometryBuilder, STILL } from '../../core/geometry/geometry-builder';
import { FENCE, rammed } from '../../logic/fences';
import { type BoxC, railing } from '../colliders';

/** How far it lies over once broken, and the most it is bent before that, in radians. */
const FLAT = 1.5;
const BENT = 0.3;
/** From this far off, in metres, a damaged section is put right unseen. */
const GONE = 80;
/** Sections are drawn together by square of this many metres, so that those out of view are not drawn at all. */
const BLOCK = 128;

interface Section {
  box: BoxC;
  base: Matrix4;
  mesh: InstancedMesh[];
  at: number;
  damage: number;
  /** Which way it leans, and how far it has got. */
  side: number;
  angle: number;
  /** Seconds before another hit counts, so that one crash is not counted twice. */
  struck: number;
}
const sections: Section[] = [];
/** The sections that reach into each square of this many metres, so that a vehicle looks only at those by its nose. */
const CELL = 8;
const cells = new Map<number, Section[]>();
const cell = (x: number, z: number) => Math.floor(x / CELL) * 10_000 + Math.floor(z / CELL);
let draw: (k: GeometryBuilder) => void;

/** Stands a section two metres long in the builder's current space, along its x axis. */
export function standFence(k: GeometryBuilder, look: (k: GeometryBuilder) => void) {
  draw = look;
  const box = railing(k.world(-1, 0, 0), k.world(1, 0, 0));
  const one = { box, base: k.m.clone(), mesh: [], at: 0, damage: 0, side: 1, angle: 0, struck: 0 };
  sections.push(one);
  const reach = box.hx + 0.2;
  const near = new Set([-reach, reach].flatMap((dx) => [-reach, reach].map((dz) => cell(box.x + dx, box.z + dz))));
  for (const key of near) cells.set(key, [...(cells.get(key) ?? []), one]);
}

export function buildFences(mats: Record<string, Material>, options: FinishOptions, shadows: boolean) {
  const group = new Group();
  const k = new GeometryBuilder(0);
  draw(k);
  const blocks = Map.groupBy(sections, ({ box }) => `${Math.floor(box.x / BLOCK)},${Math.floor(box.z / BLOCK)}`);
  for (const part of k.finish(mats, options).children) {
    if (!(part instanceof Mesh)) continue;
    const { geometry, material } = part;
    for (const near of blocks.values()) {
      const mesh = new InstancedMesh(geometry, material, near.length);
      for (const [at, one] of near.entries()) {
        mesh.setMatrixAt(at, one.base);
        one.at = at;
        one.mesh.push(mesh);
      }
      mesh.name = part.name;
      mesh.castShadow = shadows;
      if (shadows) mesh.layers.enable(STILL);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

const [m4, tip] = [new Matrix4(), new Matrix4()];
function lean(one: Section) {
  m4.multiplyMatrices(one.base, tip.makeRotationX(one.angle * one.side));
  for (const mesh of one.mesh) {
    mesh.setMatrixAt(one.at, m4);
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Hears where a section was hit. */
type Heard = (at: Vector3) => void;
/** Damages a section, pushed towards (dx, dz). Says whether that is what broke it. */
function hit(one: Section, amount: number, dx: number, dz: number, heard: Heard) {
  if (one.damage >= FENCE.health || amount <= 0) return false;
  one.damage += amount;
  const { ry, x, y, z, hy } = one.box;
  one.side = dx * Math.sin(ry) + dz * Math.cos(ry) < 0 ? -1 : 1;
  const broke = one.damage >= FENCE.health;
  if (broke) one.box.collider?.setEnabled(false);
  else {
    one.angle = (BENT * one.damage) / FENCE.health;
    lean(one);
  }
  heard(new Vector3(x, y - hy + 0.8, z));
  return broke;
}

/** What breaking a railing needs to know about a vehicle. */
interface Mover {
  simulated: boolean;
  speed: number;
  position: Vector3;
  forward: Vector3;
  model: { half: readonly [number, number, number]; wheels: readonly unknown[] };
  body: {
    linvel(): { x: number; y: number; z: number };
    setLinvel(v: { x: number; y: number; z: number }, wake: boolean): void;
  };
}
/** Whether a point on the ground is on a standing section, level with `y`. */
function on({ box, damage }: Section, x: number, y: number, z: number) {
  const [dx, dz] = [x - box.x, z - box.z];
  if (damage >= FENCE.health || Math.abs(dx) > 1.5 + box.hx || Math.abs(dz) > 1.5 + box.hx) return false;
  const [c, s] = [Math.cos(box.ry), Math.sin(box.ry)];
  return Math.abs(box.y - y) < 2.5 && Math.abs(dx * c - dz * s) <= box.hx && Math.abs(dx * s + dz * c) <= box.hz + 0.2;
}

/** The section a vehicle's nose is about to reach: straight ahead first, then at either corner. */
function ahead(v: Mover, speed: number, dt: number) {
  const [hx, , hz] = v.model.half;
  const way = Math.sign(speed);
  const long = hz + Math.abs(speed) * dt * 2;
  for (let corner = 0; corner < 3; corner++) {
    const across = corner === 0 ? 0 : corner === 1 ? -hx : hx;
    const x = v.position.x + v.forward.x * way * long + v.forward.z * across;
    const z = v.position.z + v.forward.z * way * long - v.forward.x * across;
    for (const one of cells.get(cell(x, z)) ?? []) if (on(one, x, v.position.y, z)) return one;
  }
  return null;
}

/**
 * For this many seconds after breaking a section, whatever it reaches is judged by the speed it had before. A car is
 * wider than a section, and would otherwise be stopped by the next one with the speed the first left it.
 */
const CRASH = 0.25;
const crashes = new WeakMap<Mover, { speed: number; left: number }>();

const view = new Vector3();
/**
 * Call before every physics step, so that a section gives way before it can stop what breaks it. Says whether one has
 * just fallen flat or stood up again.
 */
export function stepFences(dt: number, movers: readonly Mover[], camera: Camera, heard: Heard) {
  const eye = camera.position;
  let changed = false;
  for (const v of movers) {
    const crash = crashes.get(v);
    if (crash) crash.left -= dt;
    const again = crash !== undefined && crash.left > 0;
    const speed = again ? crash.speed : v.speed;
    if (!v.simulated || Math.abs(speed) <= FENCE.from) continue;
    const one = ahead(v, speed, dt);
    if (!one || one.struck > 0) continue;
    // only the speed into the railing counts, so scraping along it does little
    const closing = Math.abs(speed * (v.forward.x * Math.sin(one.box.ry) + v.forward.z * Math.cos(one.box.ry)));
    const amount = rammed(closing, v.model.wheels.length);
    if (amount <= 0) continue;
    one.struck = 0.5;
    const along = Math.sign(speed);
    if (!hit(one, amount, v.forward.x * along, v.forward.z * along, heard) || again) continue;
    crashes.set(v, { speed, left: CRASH });
    // the game reads the lost speed as a crash, and takes it out of the vehicle and whoever is in it
    const { x, y, z } = v.body.linvel();
    v.body.setLinvel({ x: x * 0.8, y, z: z * 0.8 }, true);
  }
  for (const one of sections) {
    if (one.struck > 0) one.struck -= dt;
    if (!one.damage) continue;
    const { x, z } = one.box;
    // far off and behind the camera, so that nobody sees it stand up
    if (
      Math.hypot(x - eye.x, z - eye.z) > GONE &&
      camera.getWorldDirection(view).x * (x - eye.x) + view.z * (z - eye.z) < 0 &&
      !movers.some((v) => Math.hypot(x - v.position.x, z - v.position.z) < 5)
    ) {
      one.damage = one.angle = 0;
      one.box.collider?.setEnabled(true);
      lean(one);
      changed = true;
    } else if (one.damage >= FENCE.health && one.angle < FLAT) {
      one.angle = Math.min(FLAT, one.angle + dt * 4);
      lean(one);
      changed ||= one.angle === FLAT;
    }
  }
  return changed;
}

/** A bullet's path: every section it passes through takes a little damage, and lets it on. */
export function shootFences(from: Vector3, to: Vector3, heard: Heard) {
  const [wx, wz] = [to.x - from.x, to.z - from.z];
  for (const one of sections) {
    const { x, y, z, hx, hy, ry } = one.box;
    if (Math.min(from.x, to.x) > x + hx || Math.max(from.x, to.x) < x - hx) continue;
    if (Math.min(from.z, to.z) > z + hx || Math.max(from.z, to.z) < z - hx) continue;
    // where the two lines cross on the ground: how far along the shot, and how far from the middle of the section
    const [ax, az] = [Math.cos(ry) * hx, -Math.sin(ry) * hx];
    const cross = wx * az - wz * ax;
    if (!cross) continue;
    const t = ((x - from.x) * az - (z - from.z) * ax) / cross;
    const u = ((x - from.x) * wz - (z - from.z) * wx) / cross;
    const height = from.y + (to.y - from.y) * t - (y - hy + 0.4);
    if (t >= 0 && t <= 1 && Math.abs(u) <= 1 && height > 0 && height < 1.1) hit(one, FENCE.bullet, wx, wz, heard);
  }
}

export function blastFences(at: Vector3, heard: Heard) {
  for (const one of sections) {
    const { x, y, z } = one.box;
    if (Math.hypot(x - at.x, y - at.y, z - at.z) < FENCE.blast) hit(one, FENCE.health, x - at.x, z - at.z, heard);
  }
}
