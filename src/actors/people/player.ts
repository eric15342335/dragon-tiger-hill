/** Kit Mak: on foot, behind a wheel, or hanging from an umbrella over Sai Ying Pun. */
import {
  Capsule,
  ColliderDesc,
  type Collider,
  type KinematicCharacterController,
  QueryFilterFlags,
  RigidBodyType,
  type World,
} from '@dimforge/rapier3d-compat';
import { Group, Matrix4, Mesh, type Material, Vector3, CylinderGeometry, SphereGeometry } from 'three/webgpu';

import { hex, GeometryBuilder, MOVING, type Style } from '../../core/geometry/geometry-builder';
import { castWorld, EVERYTHING, GROUP, groups } from '../../core/physics';
import { fallDamage, glide, type Flight, THROWN } from '../../logic/glide';
import { damp, wrapPi } from '../../logic/math';
import type { Mode } from '../../logic/mission-machine';
import type { Intent } from '../../systems/input/input-adapter';
import { boxes, UNDRAWN } from '../../world/colliders';
import type { Vehicle } from '../vehicles/vehicle';
import type { CharacterFlyweight } from './person';
import { Person } from './person';
import { landing } from './vault';

const HALF = 0.55;
const RADIUS = 0.3;
/** Seconds it takes to get over a railing. */
const VAULT = 0.55;
/** A plain jump rises 1.3 m, so anyone with more air than this below them is past climbing over a railing. */
const DROP = 2.8;
/** Seconds on the ground after jumping out at speed, and how many of them are getting up. */
const TUMBLE = 2.5;
const RISE = 1.25;
export interface Weather {
  windX: number;
  windZ: number;
  storm: number;
  lift: number;
}

/** Kit's umbrella: eight jade panels and a hooked handle. */
function umbrella(material: Material) {
  const k = new GeometryBuilder(0);
  for (let i = 0; i < 8; i++)
    k.add(
      { mat: 'body', c: hex(i % 2 ? '#1f8f72' : '#e9dcbc'), a: [0.6, 0, 0.05, 0] },
      new SphereGeometry(1.05, 3, 6, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI * 0.36),
    );
  const steel: Style = { mat: 'body', c: hex('#3a3f41'), a: [0.4, 0.8, 0, 0] };
  k.add(steel, new CylinderGeometry(0.014, 0.014, 1.15, 6), new Matrix4().makeTranslation(0, 0.5, 0));
  k.add(
    { mat: 'body', c: hex('#6b3f22'), a: [0.5, 0, 0, 0] },
    new CylinderGeometry(0.024, 0.024, 0.2, 8),
    new Matrix4().makeTranslation(0, -0.06, 0),
  );
  const g = k.geo('body', 0, 0).build();
  const mesh = new Mesh(g, material);
  mesh.castShadow = true;
  mesh.layers.enable(MOVING);
  mesh.visible = false;
  return mesh;
}

export class Player {
  readonly group = new Group();
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly person: Person;
  heading = Math.PI;
  mode: Mode = 'foot';
  vehicle: Vehicle | null = null;
  grounded = true;
  /** Set while a one-shot animation owns the body. */
  busy = 0;
  /** Rolling on the ground after jumping out at speed, until `busy` runs out. */
  thrown = false;
  private readonly body: Collider;
  private readonly kcc: KinematicCharacterController;
  private readonly canopy: Mesh;
  private air = 0;
  /** The height above which each railing has nothing drawn. */
  private readonly undrawn = new Map(
    boxes.flatMap((b) => (b.soft && b.collider ? [[b.collider.handle, b.y + b.hy - UNDRAWN] as const] : [])),
  );
  private vaulting: { from: Vector3; to: Vector3; done: number } | null = null;

  constructor(
    private readonly world: World,
    flyweight: CharacterFlyweight,
    material: Material,
  ) {
    this.person = new Person(flyweight);
    this.canopy = umbrella(material);
    this.group.add(this.person.root, this.canopy);
    this.body = world.createCollider(
      ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(groups(GROUP.player, EVERYTHING)),
    );
    this.kcc = world.createCharacterController(0.03);
    this.kcc.enableAutostep(0.42, 0.15, false);
    this.kcc.enableSnapToGround(0.45);
    this.kcc.setMaxSlopeClimbAngle(0.95);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    // how hard you push, not what you weigh: this sends a bin flying, and shifts a car by a hand's breadth
    this.kcc.setCharacterMass(3);
  }
  private passenger = false;
  /** What the player is at the wheel of, and answers for. A passenger on a tram drives nothing. */
  get driving() {
    return this.passenger ? null : this.vehicle;
  }
  /** On foot no more than the way you really make, or running against a wall would count as getting away. */
  get speed() {
    if (this.vehicle) return Math.abs(this.vehicle.speed);
    return Math.min(this.made, Math.hypot(this.velocity.x, this.velocity.z));
  }
  private made = 0;

  teleport(x: number, y: number, z: number, heading = this.heading) {
    this.position.set(x, y + 0.05, z);
    this.from.copy(this.position);
    this.to.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.vaulting = null;
    this.thrown = false;
    this.heading = heading;
    this.mode = 'foot';
    this.canopy.visible = false;
    this.air = 0;
    this.body.setTranslation({ x, y: y + HALF + RADIUS + 0.05, z });
  }

  board(v: Vehicle, passenger = false) {
    this.vehicle = v;
    this.passenger = passenger;
    this.mode = 'vehicle';
    // the ride takes over from a kick or a knock, and step() does not count it down behind a wheel
    this.busy = 0;
    this.body.setEnabled(false);
    this.canopy.visible = false;
  }
  /** Steps out on the side with room, or is thrown out there at speed. Returns the vehicle left behind. */
  leave(blocked: (x: number, z: number) => boolean): Vehicle | null {
    const v = this.vehicle;
    if (!v) return null;
    v.occupied = this.passenger;
    this.vehicle = null;
    this.body.setEnabled(true);
    // A tram is wider than a car and stands on a crowned track, so give a passenger enough room to settle beside it.
    const side = v.model.half[0] + (v.kind === 'tram' ? 0.5 : 0) + 0.75;
    const spot = [1, -1].map(
      (s) =>
        new Vector3(v.position.x + v.forward.z * side * s, v.position.y + 0.3, v.position.z - v.forward.x * side * s),
    );
    const p = spot.find((q) => !blocked(q.x, q.z)) ?? v.position.clone().setY(v.position.y + v.model.half[1] * 2 + 1);
    this.teleport(p.x, p.y, p.z, v.heading);
    this.grounded = false;
    this.thrown = Math.abs(v.speed) >= THROWN;
    this.velocity.copy(v.forward).multiplyScalar(v.speed * (this.thrown ? 0.8 : 0.5));
    if (this.thrown) {
      // and away from its wheels
      this.velocity.add(p.sub(v.position).setY(0).setLength(3));
      this.busy = TUMBLE;
      this.person.play('fallB', 1.6, 0.05);
    }
    return v;
  }

  /** @returns damage taken from falling this step */
  step(dt: number, intent: Intent, yaw: number, w: Weather): number {
    if (this.vehicle) return 0;
    this.busy = Math.max(0, this.busy - dt);
    this.thrown &&= this.busy > 0;
    this.turned -= dt;
    if (this.vaulting) {
      this.vault(dt);
      return 0;
    }
    const amount = this.busy > 0 ? 0 : Math.min(1, Math.hypot(intent.x, intent.y));
    const aim = Math.atan2(intent.x, intent.y) + yaw;
    if (this.mode === 'glide') this.fly(dt, intent, yaw, w);
    else {
      const top = this.turned > 0 ? 3 : intent.held.sprint ? 7.8 : amount < 0.55 ? 1.6 : 4.3;
      const [vx, vz] = [Math.sin(aim) * top * amount, Math.cos(aim) * top * amount];
      const grip = !this.grounded ? 2 : this.thrown ? 3 : 11;
      this.velocity.x = damp(this.velocity.x, vx, grip, dt);
      this.velocity.z = damp(this.velocity.z, vz, grip, dt);
      if (amount > 0.05 && this.turned <= 0) this.heading += wrapPi(aim - this.heading) * Math.min(1, dt * 11);
      this.velocity.y = this.grounded ? -2 : this.velocity.y - 19 * dt;
      if (intent.pressed.jump && this.busy <= 0 && this.climb(amount > 0.05 ? aim : this.heading)) return 0;
      if (this.grounded && intent.pressed.jump && this.busy <= 0) {
        this.velocity.y = 7.1;
        this.grounded = false;
        this.air = 0.05;
      } else if (!this.grounded && intent.pressed.jump && this.air > 0.18) {
        this.mode = 'glide';
        this.thrown = false;
        this.busy = 0;
        this.canopy.visible = true;
      }
    }
    const falling = -this.velocity.y;
    const d = this.velocity.clone().multiplyScalar(dt);
    // an umbrella passes over what is not drawn of a railing
    const feet = this.to.y;
    const over =
      this.mode === 'glide'
        ? // Rapier cannot be asked anything from in here, only JavaScript
          (c: Collider) => feet <= (this.undrawn.get(c.handle) ?? Infinity)
        : undefined;
    const railed = this.railed(d, dt);
    for (const v of railed) v.setBodyType(RigidBodyType.Fixed, false);
    const mask = groups(GROUP.player, EVERYTHING ^ GROUP.player);
    this.kcc.computeColliderMovement(this.body, d, undefined, mask, over);
    let m = this.kcc.computedMovement();
    // The downward push can stop a whole step against a broad flat floor, or between a slope and the wall it meets.
    // Sweep sideways again without the push. A wall or a vehicle still stops the full capsule.
    if (this.grounded && d.y < 0 && Math.hypot(m.x, m.z) < Math.hypot(d.x, d.z) * 0.1) {
      const met = Array.from({ length: this.kcc.numComputedCollisions() }, (_, i) => this.kcc.computedCollision(i));
      if (met.every((c) => c?.collider?.collisionGroups() === groups(GROUP.world, EVERYTHING))) {
        d.y = 0;
        this.kcc.computeColliderMovement(this.body, d, undefined, mask, over);
        m = this.kcc.computedMovement();
      }
    }
    for (const v of railed) v.setBodyType(RigidBodyType.KinematicPositionBased, false);
    this.made = damp(this.made, Math.hypot(m.x, m.z) / dt, 8, dt);
    const p = this.body.translation();
    this.body.setTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    this.from.copy(this.to);
    this.to.set(p.x + m.x, p.y + m.y - HALF - RADIUS - 0.03, p.z + m.z);
    const was = this.grounded;
    this.grounded = this.kcc.computedGrounded() && this.velocity.y <= 0.5;
    this.air = this.grounded ? 0 : this.air + dt;
    // against a wall the umbrella stops going forward, and still comes down as fast as ever
    if (this.mode === 'glide' && Math.hypot(m.x, m.z) < Math.hypot(d.x, d.z) * 0.35) {
      this.velocity.x *= 0.5;
      this.velocity.z *= 0.5;
    }
    if (this.grounded && !was) {
      const soft = this.mode === 'glide';
      this.mode = 'foot';
      this.canopy.visible = false;
      if (falling > 6 && !this.thrown) {
        this.person.play('land', 1.6, 0.05);
        this.busy = 0.28;
      }
      return soft ? 0 : fallDamage(falling);
    }
    return 0;
  }

  /**
   * The vehicles on rails within reach. Rapier glues a character to any it touches: it cancels every step away from it and
   * drags them along its side. So they are to stand still while it works out the way, and `d` gets what they really do:
   * carry whoever is on the roof, and push whoever is in front.
   */
  private railed(d: Vector3, dt: number) {
    const near: Collider[] = [];
    this.world.intersectionsWithShape(
      this.body.translation(),
      this.body.rotation(),
      new Capsule(HALF, RADIUS + 0.4),
      (c) => near.push(c) > 0,
      QueryFilterFlags.ONLY_KINEMATIC,
    );
    return near.flatMap((c) => {
      const v = c.parent();
      if (!v) return [];
      const touch = this.body.contactCollider(c, 0.08);
      if (touch) {
        const n = new Vector3().copy(touch.normal2);
        const moved = new Vector3().copy(v.velocityAtPoint(touch.point2)).multiplyScalar(dt);
        if (n.y > 0.5) d.add(moved);
        else d.addScaledVector(n, Math.max(0, moved.dot(n) - Math.max(0, d.dot(n))));
      }
      return [v];
    });
  }

  /** Shows the body part of the way between the last two physics steps, so it moves on every frame of a fast screen. */
  settle(part: number) {
    if (!this.vehicle) this.position.lerpVectors(this.from, this.to, part);
  }
  private readonly from = new Vector3();
  private readonly to = new Vector3();

  /** Starts over a railing or low wall ahead: from the ground, or from a hop that has not cleared it. */
  private climb(heading: number) {
    const { x, y, z } = this.to;
    const under = this.grounded
      ? 0.2
      : castWorld(this.world, { x, y: y + 0.2, z }, { x: 0, y: -1, z: 0 }, DROP, GROUP.world | GROUP.prop);
    if (under === null) return false;
    // a runner jumps from further off
    const reach = Math.max(1.1, Math.hypot(this.velocity.x, this.velocity.z) * 0.35);
    const feet = new Vector3(x, y + 0.2 - under, z);
    const to = landing(this.world, feet, heading, HALF, RADIUS, reach);
    if (!to) return false;
    this.heading = Math.atan2(to.x - x, to.z - z);
    this.vaulting = { from: this.to.clone(), to, done: 0 };
    this.vault(0);
    return true;
  }
  /** Carries the body over, past whatever is in between. */
  private vault(dt: number) {
    const { vaulting } = this;
    if (!vaulting) return;
    vaulting.done = Math.min(1, vaulting.done + dt / VAULT);
    this.from.copy(this.to);
    this.to.lerpVectors(vaulting.from, vaulting.to, vaulting.done);
    this.to.y += Math.sin(Math.PI * vaulting.done) * 1.1;
    this.body.setTranslation({ x: this.to.x, y: this.to.y + HALF + RADIUS + 0.05, z: this.to.z });
    this.velocity.set(0, 0, 0);
    this.grounded = vaulting.done === 1;
    this.air = this.grounded ? 0 : 0.15;
    if (this.grounded) this.vaulting = null;
  }

  private fly(dt: number, intent: Intent, yaw: number, w: Weather) {
    const steer = intent.x;
    this.heading += (wrapPi(yaw + Math.PI - this.heading) * 0.9 - steer * 1.5) * dt * 1.6;
    const f: Flight = glide(
      { vx: this.velocity.x, vy: this.velocity.y, vz: this.velocity.z },
      { heading: this.heading, pull: -intent.y, windX: w.windX, windZ: w.windZ, storm: w.storm, lift: w.lift },
      dt,
    );
    this.velocity.set(f.vx, f.vy, f.vz);
    if (intent.pressed.jump) {
      this.mode = 'foot';
      this.canopy.visible = false;
    }
  }

  /** Turns towards something quickly, as when raising a gun at it. */
  face(heading: number, dt: number) {
    this.heading += wrapPi(heading - this.heading) * Math.min(1, dt * 18);
    this.turned = 0.12;
  }
  /** Counts down while something other than walking decides which way the body faces. */
  private turned = 0;

  /** Plays a one-shot such as a kick; movement is locked meanwhile. */
  act(clip: 'kick' | 'knock', seconds: number) {
    this.busy = seconds;
    this.thrown = false;
    this.person.play(clip, 1.25, 0.06);
  }

  animate(dt: number, photo: boolean) {
    const { root } = this.person;
    if (this.vehicle) {
      const v = this.vehicle;
      this.position.copy(v.position);
      this.heading = v.heading;
      const open = v.kind === 'scooter' || v.kind === 'cow';
      this.person.root.visible = true;
      v.carry(root);
      this.person.play(open ? 'ride' : 'drive', 1, 0.05);
    } else {
      root.visible = true;
      root.position.copy(this.position);
      root.rotation.set(0, this.heading, 0);
      if (this.mode === 'glide') {
        this.person.play('hang', 1, 0.15);
        this.canopy.rotation.set(0.22, this.heading, 0, 'YXZ');
      } else if (this.thrown) {
        if (this.busy < RISE) this.person.play('rise', 1.25, 0.1);
      } else if (this.busy <= 0) {
        if (photo) this.person.play('photo', 1, 0.12);
        else if (!this.grounded && this.air > 0.14) this.person.play('air', 1, 0.15);
        else
          this.person.move(
            this.speed,
            this.turned > 0 ? wrapPi(Math.atan2(this.velocity.x, this.velocity.z) - this.heading) : 0,
          );
      }
    }
    if (photo) this.person.root.visible = false;
    this.person.clasp(this.mode === 'glide');
    this.person.update(dt);
    this.vehicle?.cow?.straddle(this.person.bones);
    if (this.mode === 'glide') this.carry();
  }
  /** Puts the handle of the umbrella into whichever hand is raised. */
  private carry() {
    const [left, right] = (['L', 'R'] as const).map((side) => this.person.grasp(side, new Vector3()));
    const handle = new Vector3(0, -0.06, 0).applyQuaternion(this.canopy.quaternion);
    this.canopy.position.copy(left.y > right.y ? left : right).sub(handle);
  }
}
