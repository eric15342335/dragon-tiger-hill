/**
 * Throwables in flight, fireballs, and fire which burns on, spreads to people for a moment and dies
 * sooner in rain. A smoke canister leaves behind a cloud that hides people from each other for its own while.
 */
import { mix, oneMinus, smoothstep, uv, vec3 } from 'three/tsl';
import {
  AdditiveBlending,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  type Quaternion,
  Vector3,
} from 'three/webgpu';

import { createClayPot, createWarhead } from '../../actors/people/firearm-factory';
import type { Person } from '../../actors/people/person';
import type { Vehicle } from '../../actors/vehicles/vehicle';
import { rocketDrop, RPG, type Throwable } from '../../logic/arms';
import { burnt, inMolotov, smothered } from '../../logic/fire';
import { Flashbang } from '../../logic/flashbang';
import { SMOKE } from '../../logic/smoke';
import { Blast } from '../presentation/blast';
import type { Effects } from '../presentation/effects';
import { SmokeScreen } from '../presentation/smoke-screen';
import type { Ballistics } from './ballistics';

const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
const PATCHES = 10;
const TONGUES = 10;
const ALIGHT = 16;
/** Seconds from throwing a grenade to its bang, and between two helpings of damage from a fire. */
const FUSE: Record<Throwable, number> = { grenade: 1.7, smoke: SMOKE.fuse, flashbang: 1.2, claypot: 4 };
export const BEAT = 0.25;
const ROCKET = { speed: 60, life: 3.5, trail: 0.02 };

export interface Patch {
  p: Vector3;
  radius: number;
  left: number;
  /** Whether the player started it, and so answers for whoever dies in it. */
  mine: boolean;
  /** Height of a wreck that is burning, so that flames stand on top of it, or 0 on open ground. */
  over: number;
  /** What started the fire, for kill records. */
  source?: 'grenade' | 'rpg' | 'claypot';
}
interface Alight {
  left: number;
  again: () => void;
  /** Oil fire from a clay pot burns its full 10s regardless of rain. */
  oil: boolean;
  /** Already ticked by a patch on this beat so alight does not double-hit. */
  ticked: boolean;
}
interface Bomb {
  mesh: Mesh;
  v: Vector3;
  fuse: number;
  kind: Throwable;
}
interface Rocket {
  mesh: Mesh;
  v: Vector3;
  age: number;
  trail: number;
  flown: number;
}

const additive = () =>
  new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });

const tin = (flash: boolean) =>
  Object.assign(new MeshBasicNodeMaterial(), {
    colorNode: mix(
      flash ? vec3(0.03, 0.05, 0.1) : vec3(0.4, 0.43, 0.46),
      flash ? vec3(1, 1, 1) : vec3(0.95, 0.56, 0.1),
      smoothstep(0.38, 0.43, uv().y).mul(oneMinus(smoothstep(0.58, 0.63, uv().y))),
    ),
  });

export class Explosives {
  readonly group = new Group();
  readonly patches: Patch[] = [];
  readonly bombs: Bomb[] = [];
  /** The clouds smoke canisters leave behind, drawn here and asked about by the ballistics. */
  readonly smoke = new SmokeScreen();
  readonly flash = new Flashbang();
  readonly rockets: Rocket[] = [];
  private readonly alight = new Map<Person, Alight>();
  private readonly flames: InstancedMesh;
  readonly blast = new Blast();
  private readonly body = new IcosahedronGeometry(0.11, 0);
  private readonly canister = new CylinderGeometry(0.05, 0.05, 0.18, 10);
  private readonly materials = {
    grenade: Object.assign(new MeshBasicNodeMaterial(), { colorNode: vec3(0.03, 0.06, 0.03) }),
    smoke: tin(false),
    flashbang: tin(true),
  };
  private readonly claypot = createClayPot().geometry;
  private readonly warhead = createWarhead();
  private beat = 0;
  private time = 0;
  private readonly m = new Matrix4();
  private readonly s = new Vector3();
  private readonly p = new Vector3();
  private readonly dir = new Vector3();

  onBoom: (at: Vector3) => void = () => undefined;
  /** A smoke canister has burnt down and burst into its cloud. No bang, no fire. */
  onSmoke: (at: Vector3) => void = () => undefined;
  onFlash: (at: Vector3) => void = () => undefined;
  /** A takeaway clay pot rice has shattered into a burning patch. */
  onMolotov: (at: Vector3) => void = () => undefined;
  /** Dense smoke has put out a clay pot fire or someone burning from one. */
  onExtinguish: (at: Vector3) => void = () => undefined;
  /** Returns the distance to the first person along a thrown projectile step, or null. */
  onThrowHit: (from: Vector3, dir: Vector3, range: number) => number | null = () => null;
  /** Returns the distance to the first person along a rocket step, or null. */
  onRocketCheck: (from: Vector3, dir: Vector3, range: number) => number | null = () => null;
  onRocketBoom: (at: Vector3, car: Vehicle | null) => void = () => undefined;
  /** A helping of fire for whoever stands in a patch. */
  onBeat: (patch: Patch) => void = () => undefined;

  constructor(
    private readonly ballistics: Ballistics,
    private readonly effects: Effects,
    private readonly material: Material,
  ) {
    const side = uv().x.sub(0.5).abs().mul(uv().y.add(1));
    this.flames = new InstancedMesh(
      new PlaneGeometry(1, 1).translate(0, 0.5, 0),
      Object.assign(additive(), {
        colorNode: mix(vec3(2.4, 0.9, 0.12), vec3(1.4, 0.15, 0.02), uv().y),
        opacityNode: oneMinus(smoothstep(0.15, 0.5, side)).mul(oneMinus(uv().y)),
      }),
      PATCHES * TONGUES + ALIGHT * 3,
    );
    this.flames.frustumCulled = false;
    this.flames.visible = false;
    this.flames.renderOrder = 3;
    this.group.add(this.flames, this.blast.group, this.smoke.group);
  }

  /** All four follow the same arc; clay pots shatter on contact instead of waiting for a fuse. */
  throw(from: Vector3, dir: Vector3, kind: Throwable = 'grenade') {
    const mesh = new Mesh(
      kind === 'grenade' ? this.body : kind === 'claypot' ? this.claypot : this.canister,
      kind === 'claypot' ? this.material : this.materials[kind],
    );
    mesh.position.copy(from);
    this.group.add(mesh);
    this.bombs.push({
      mesh,
      v: dir
        .clone()
        .multiplyScalar(13)
        .setY(dir.y * 13 + 3.5),
      fuse: FUSE[kind],
      kind,
    });
  }
  /** Fires a shaped-charge warhead along `dir` from `from`. */
  launch(from: Vector3, dir: Vector3) {
    const mesh = new Mesh(this.warhead, this.material);
    mesh.position.copy(from);
    mesh.quaternion.setFromUnitVectors(FORWARD, dir);
    this.group.add(mesh);
    this.rockets.push({ mesh, v: dir.clone().multiplyScalar(ROCKET.speed), age: 0, trail: 0, flown: 0 });
  }
  /** Something going up. */
  fireball(at: Vector3, dispersed: boolean) {
    this.blast.burst(at, this.ballistics.floor(at), dispersed);
  }
  /** Sets the ground alight. The oldest fire goes out when there are too many. */
  ignite(
    at: Vector3,
    radius: number,
    seconds: number,
    mine: boolean,
    over = 0,
    source: 'grenade' | 'rpg' | 'claypot' = 'grenade',
  ) {
    const p = at.clone().setY(this.ballistics.floor(at));
    this.patches.push({ p, radius, left: seconds, mine, over, source });
    if (this.patches.length > PATCHES) this.patches.shift();
  }
  /** Someone walks away burning. `again` hurts them once more. */
  burn(person: Person, again: () => void, seconds = 2.5, oil = false, ticked = false) {
    if (this.alight.size < ALIGHT || this.alight.has(person))
      this.alight.set(person, { left: seconds, again, oil, ticked });
  }
  /** Steam puffs and callback when smoke puts out a clay pot fire. */
  douse(at: Vector3, radius: number) {
    const { x, y, z } = at;
    const puffs = radius > 0.5 ? 4 : 1;
    for (let i = 0; i < puffs; i++) {
      const a = (i * Math.PI * 2) / puffs + Math.random() * 0.5;
      const r = radius * 0.45 * Math.random();
      this.effects.puff(this.p.set(x + Math.cos(a) * r, y + 0.3, z + Math.sin(a) * r), radius > 0.5 ? 1.1 : 0.6);
    }
    this.onExtinguish(at);
  }
  /** Clear projectiles, fires and smoke when starting again. */
  clear() {
    for (const { mesh } of [...this.bombs, ...this.rockets]) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.bombs.length = 0;
    this.rockets.length = 0;
    this.patches.length = 0;
    this.alight.clear();
    this.smoke.clear();
    this.flash.clear();
    this.flames.count = 0;
    this.flames.visible = false;
  }

  private fly(dt: number, own: Vehicle | null) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      const at = b.mesh.position;
      const full = FUSE[b.kind];
      b.fuse -= dt;
      // it leaves the hand as small as it was in there, and grows until it can be seen from afar
      b.mesh.scale.setScalar(Math.min(1, 0.5 + (full - b.fuse) * 2));
      // a thrown canister tumbles, so its band shows however it is seen
      if (b.kind !== 'grenade') {
        b.mesh.rotation.x += 5.5 * dt;
        b.mesh.rotation.y += 3 * dt;
      }
      if (b.kind === 'claypot') {
        if (Math.random() < dt * 18) this.effects.puff(at, 0.22);
        this.effects.blaze(at, 10);
      }
      b.v.y -= 9.8 * dt;
      const across = Math.hypot(b.v.x, b.v.z);
      const speed = Math.hypot(b.v.x, b.v.y, b.v.z);
      const person =
        b.kind === 'claypot' && speed > 0.1
          ? this.onThrowHit(
              at,
              this.dir.set(b.v.x / speed, b.v.y / speed, b.v.z / speed),
              Math.max(0.25, speed * dt + 0.14),
            )
          : null;
      // each ray reaches as far as this frame's movement, or a fast grenade is through the wall before it looks
      const wall =
        across > 0.1
          ? this.ballistics.obstacle(
              at,
              this.s.set(b.v.x / across, 0, b.v.z / across),
              Math.max(0.2, across * dt + 0.11),
              own,
            )
          : null;
      if (wall) {
        at.addScaledVector(this.s, Math.max(0, wall.distance - 0.11));
        b.v.multiply(this.s.set(-0.3, 1, -0.3));
      }
      if (b.kind !== 'claypot' || (!wall && person === null)) {
        at.x += b.v.x * dt;
        at.z += b.v.z * dt;
      }
      const up = b.v.y > 0;
      const floor = this.ballistics.obstacle(at, up ? UP : DOWN, 0.12 + Math.abs(b.v.y) * dt, own);
      if (floor) {
        at.y += (up ? 1 : -1) * (floor.distance - 0.11);
        b.v.set(b.v.x * 0.6, -b.v.y * 0.3, b.v.z * 0.6);
      }
      if (b.kind !== 'claypot' || (!floor && person === null)) at.y += b.v.y * dt;
      const shattered = b.kind === 'claypot' && (wall !== null || floor !== null || person !== null);
      const doused =
        b.kind === 'smoke' &&
        !up &&
        floor !== null &&
        this.patches.some((p) => p.source === 'claypot' && inMolotov(at, p.p, p.radius));
      if (b.fuse > 0 && !shattered && !doused) continue;
      this.group.remove(b.mesh);
      b.mesh.dispose();
      this.bombs.splice(i, 1);
      if (b.kind === 'smoke') this.onSmoke(at.clone());
      else if (b.kind === 'flashbang') this.onFlash(at.clone());
      else if (b.kind === 'claypot') this.onMolotov(at.clone());
      else this.onBoom(at.clone());
    }
  }
  private flyRockets(dt: number, own: Vehicle | null) {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      const at = r.mesh.position;
      r.age += dt;
      r.trail -= dt;
      const speed = r.v.length();
      const step = speed * dt;
      const horiz = Math.hypot(r.v.x, r.v.z) * dt;
      const drop = rocketDrop(r.flown, step, horiz);
      const [dx, dy, dz] = [r.v.x * dt, r.v.y * dt - drop, r.v.z * dt];
      const dist = Math.hypot(dx, dy, dz);
      this.dir.set(dx, dy, dz).divideScalar(dist || 1);
      r.mesh.quaternion.setFromUnitVectors(FORWARD, this.dir);
      const wall = this.ballistics.obstacle(at, this.dir, dist + 0.18, own);
      const foe = this.onRocketCheck(at, this.dir, dist + 0.18);
      const hitDist = wall && foe !== null ? Math.min(wall.distance, foe) : (wall?.distance ?? foe);
      const hitCar = wall && (foe === null || wall.distance <= foe) ? wall.car : null;
      if (hitDist !== null || r.age >= ROCKET.life) {
        if (hitDist !== null) at.addScaledVector(this.dir, Math.max(0, hitDist - 0.08));
        const impact = at.clone();
        this.group.remove(r.mesh);
        r.mesh.dispose();
        this.rockets.splice(i, 1);
        this.onRocketBoom(impact, hitCar);
        continue;
      }
      at.x += dx;
      at.y += dy;
      at.z += dz;
      r.flown += step;
      if (r.flown <= RPG.flat && r.trail <= 0) {
        r.trail = ROCKET.trail;
        const tail = this.p.copy(at).addScaledVector(this.dir, -0.25);
        this.effects.puff(tail, 0.38);
        this.blast.plume(tail, 0, 0.55);
        this.effects.blaze(at, 12);
      }
    }
  }

  private tongue(i: number, at: Vector3, height: number, facing: Quaternion) {
    const flicker = 0.75 + 0.25 * Math.sin(this.time * 17 + i * 2.3);
    this.s.set(height * 0.6, height * flicker, 1);
    this.flames.setMatrixAt(i, this.m.compose(at, facing, this.s));
  }

  update(dt: number, storm: number, facing: Quaternion, ear: Vector3, own: Vehicle | null) {
    this.time += dt;
    // before anything new is let off, so a cloud born this frame gets its whole life
    this.smoke.update(dt, facing);
    this.flash.update(dt);
    this.fly(dt, own);
    this.flyRockets(dt, own);
    this.beat -= dt;
    const beat = this.beat <= 0;
    if (beat) this.beat = this.beat + BEAT <= 0 ? BEAT : this.beat + BEAT;
    let n = 0;
    let near = 0;
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const patch = this.patches[i];
      if (patch.source === 'claypot' && smothered(patch.p, patch.radius, this.smoke.clouds)) {
        this.patches.splice(i, 1);
        this.douse(patch.p, patch.radius);
        continue;
      }
      patch.left = burnt(patch.left, dt, patch.source === 'claypot' ? 0 : storm);
      if (patch.left <= 0) {
        this.patches.splice(i, 1);
        continue;
      }
      if (beat) this.onBeat(patch);
      const size = Math.min(1, patch.left / 3);
      for (let t = 0; t < TONGUES; t++) {
        const a = t * 2.4;
        // on a wreck every other flame stands on the bodywork, where the steel cannot hide it
        const atop = patch.over > 0 && t % 2 === 0;
        const r = patch.radius * Math.sqrt((t + 0.5) / TONGUES) * (atop ? 0.4 : patch.over ? 1 : 0.8);
        const y = patch.p.y + (atop ? patch.over * 0.8 : 0);
        this.p.set(patch.p.x + Math.cos(a) * r, y, patch.p.z + Math.sin(a) * r);
        this.tongue(n++, this.p, (1.1 + (t % 3) * 0.6 + (patch.over ? 0.6 : 0)) * size, facing);
      }
      if (Math.random() < dt * (patch.over ? 5 : 2.5) * size)
        this.blast.plume(this.p.copy(patch.p).setY(patch.p.y + patch.over + 1), 0, 1 + patch.radius * 0.35);
      const d = patch.p.distanceTo(ear);
      if (d < 30 && 1 - d / 30 > near) {
        near = 1 - d / 30;
        this.effects.blaze(patch.p, near * (22 + Math.random() * 12));
      }
    }
    for (const [person, a] of this.alight) {
      if (a.oil && smothered(person.root.position, 0, this.smoke.clouds)) {
        this.alight.delete(person);
        this.douse(person.root.position, 0.4);
        continue;
      }
      a.left = burnt(a.left, dt, a.oil ? 0 : storm);
      if (a.left <= 0 || person.gone) {
        this.alight.delete(person);
        continue;
      }
      if (beat) {
        if (a.ticked) a.ticked = false;
        else a.again();
      }
      for (let t = 0; t < 3; t++) {
        this.p.copy(person.root.position);
        this.p.y += 0.3 + t * 0.45;
        this.tongue(n++, this.p, 0.6, facing);
      }
    }
    this.flames.count = n;
    this.flames.visible = n > 0;
    this.flames.instanceMatrix.needsUpdate = true;
    this.blast.update(dt, facing);
  }
}
