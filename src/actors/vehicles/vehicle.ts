/** One vehicle: either gliding along the road network (kinematic) or fully simulated on four sprung wheels. */
import {
  ColliderDesc,
  type DynamicRayCastVehicleController,
  Ray as Beam,
  RigidBodyDesc,
  RigidBodyType,
  type RigidBody,
  type World,
} from '@dimforge/rapier3d-compat';
import {
  Box3,
  type BufferGeometry,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  Ray,
  Vector3,
} from 'three/webgpu';

import { MOVING } from '../../core/geometry/geometry-builder';
import { EVERYTHING, GROUP, groups } from '../../core/physics';
import { lean, steerLimit } from '../../logic/gait';
import { clamp, damp, lerp } from '../../logic/math';
import { Cow } from './cow';
import { registration } from './registration';
import type { Kind, VehicleModel } from './vehicle-model-factory';
import type { WheelInstancePool } from './wheel-instance-pool';

export interface Controls {
  throttle: number;
  steer: number;
  handbrake: boolean;
}
const IDLE: Controls = { throttle: 0, steer: 0, handbrake: false };
/** A scooter with nobody at the bars stands on its brakes, or it would ride off down a steep street by itself. */
const STOOD: Controls = { ...IDLE, handbrake: true };
const REST = 0.3;
const CLEARANCE = 0.5;
const [m4, wheelLocal, spin, scale] = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()];
const UP = new Vector3(0, 1, 0);
const SIDEWAYS = new Vector3(1, 0, 0);
const flat = new Quaternion();
/** What rests on the seat, in the space of the body: the hips of a driver, and the shoes of a rider, who sits lower. */
const DRIVER = new Vector3(0, 0.518, -0.261);
const RIDER = new Vector3(0, 0.12, 0);

export class Vehicle {
  readonly mesh: Mesh;
  readonly plate: string;
  readonly body: RigidBody;
  readonly position = new Vector3();
  readonly rotation = new Quaternion();
  readonly forward = new Vector3(0, 0, 1);
  health = 100;
  speed = 0;
  occupied = false;
  /** Mission vehicles are never recycled by traffic. */
  pinned = false;
  steer = 0;
  slip = 0;
  /** Largest sudden change of speed in any step of this frame: how hard we just hit something. */
  impact = 0;
  private hardest = 0;
  /** Set once the fuel tank has gone up. */
  burnt = false;
  /** The wheel that has been blown off, or -1. */
  lost = -1;
  private roll = 0;
  /** How far the wheels turn in one frame, in radians, and whether that is too fast to follow the spokes. */
  private whirl = 0;
  private blurred = false;
  readonly wheelbase: number;
  readonly cow: Cow | null;
  private controller: DynamicRayCastVehicleController | null = null;
  private lastSpeed = 0;
  readonly velocity = new Vector3();

  constructor(
    readonly kind: Kind,
    readonly model: VehicleModel & { far: BufferGeometry },
    private readonly world: World,
    material: Material,
    x: number,
    y: number,
    z: number,
    heading: number,
    simulated: boolean,
    readonly plateIndex = 0,
  ) {
    this.plate = registration(kind, plateIndex);
    this.health = model.health ?? 100;
    this.mesh = new Mesh(model.geometry, material);
    const axles = model.wheels.map((w) => w.z);
    this.wheelbase = Math.max(...axles) - Math.min(...axles);
    this.mesh.castShadow = true;
    this.mesh.layers.enable(MOVING);
    this.mesh.receiveShadow = true;
    this.cow = kind === 'cow' ? new Cow(material) : null;
    if (this.cow) {
      this.mesh.layers.disableAll();
      this.mesh.add(this.cow.root);
    }
    flat.setFromAxisAngle(UP, heading);
    const desc = (simulated ? RigidBodyDesc.dynamic() : RigidBodyDesc.kinematicPositionBased())
      .setTranslation(x, y, z)
      .setRotation(flat)
      .setLinearDamping(0.06)
      .setAngularDamping(0.9)
      // a railing is thinner than the distance covered in one step at full speed
      .setCcdEnabled(true);
    this.body = world.createRigidBody(desc);
    const [hx, hy, hz] = model.half;
    const r = Math.min(0.12, hx * 0.3);
    // The box starts above kerb height, so tyres climb kerbs and the bumper does not catch on them.
    const top = model.centre + hy;
    const base = Math.min(Math.max(model.centre - hy, CLEARANCE), top - 0.4);
    world.createCollider(
      ColliderDesc.roundCuboid(hx - r, (top - base) / 2 - r, hz - r, r)
        .setTranslation(0, (top + base) / 2, 0)
        .setDensity(0)
        .setFriction(0.25)
        .setRestitution(0.12)
        .setCollisionGroups(groups(GROUP.vehicle, EVERYTHING)),
      this.body,
    );
    const m = model.mass;
    const inertia = {
      x: (m / 3) * (hy * hy + hz * hz),
      y: (m / 3) * (hx * hx + hz * hz),
      z: (m / 3) * (hx * hx + hy * hy),
    };
    this.body.setAdditionalMassProperties(
      m,
      { x: 0, y: model.centre * 0.52, z: 0 },
      inertia,
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    // it weighs nothing until the first physics step otherwise, and wheels on the ground before that freeze it for good
    this.body.recomputeMassPropertiesFromColliders();
    if (simulated) this.attachWheels();
    this.remember();
    this.sync();
  }

  get simulated() {
    return this.controller !== null;
  }
  get heading() {
    return Math.atan2(this.forward.x, this.forward.z);
  }

  /** Takes the damage of a shot. A double-decker is so big that it takes half. */
  shot(amount: number) {
    this.health = Math.max(0, this.health - (this.kind === 'bus' ? amount / 2 : amount));
  }

  /** Leaves the rails and becomes a physical object, keeping its momentum. */
  release() {
    if (this.controller) return;
    const v = this.forward.clone().multiplyScalar(this.speed);
    this.body.setBodyType(RigidBodyType.Dynamic, true);
    this.body.setLinvel(v, true);
    this.lastSpeed = this.speed;
    this.attachWheels();
  }

  private attachWheels() {
    const c = this.world.createVehicleController(this.body);
    c.indexUpAxis = 1;
    c.setIndexForwardAxis = 2;
    for (const [i, w] of this.model.wheels.entries()) {
      c.addWheel({ x: w.x, y: w.r + REST - 0.05, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, w.r);
      c.setWheelSuspensionStiffness(i, 36);
      c.setWheelSuspensionCompression(i, 3.4);
      c.setWheelSuspensionRelaxation(i, 4.8);
      c.setWheelMaxSuspensionTravel(i, 0.3);
      c.setWheelMaxSuspensionForce(i, this.model.mass * 60);
      c.setWheelSideFrictionStiffness(i, 1);
      c.setWheelFrictionSlip(i, this.model.grip);
    }
    this.controller = c;
  }

  /** Applies driver input, if anybody drives, and advances wheels and suspension. Call once per physics step. */
  drive(hands: Controls | undefined, wet: number, dt: number) {
    const c = this.controller;
    if (!c) return;
    // left alone it falls asleep, because brakes let it creep down a slope, until something hits it or somebody drives it
    if (hands) this.body.wakeUp();
    else if (this.body.isSleeping()) return;
    const { model } = this;
    const n = model.wheels.length;
    const input = hands ?? (n === 2 ? STOOD : IDLE);
    const v = c.currentVehicleSpeed();
    const dead = this.health <= 0 && !this.cow;
    const ratio = Math.abs(v) / model.top;
    const braking = input.throttle * v < -0.4 && Math.abs(v) > 1.2;
    const pull =
      dead || braking || input.handbrake
        ? 0
        : input.throttle *
          model.power *
          // reverse gear pulls nearly as hard, which hills need, but runs out at a third of the speed
          Math.max(0, 1 - (input.throttle < 0 ? ratio * 3.2 : ratio) ** 2) *
          (input.throttle < 0 ? 0.9 : 1) *
          (v < 9 ? 1.45 : 1);
    const most = steerLimit(v, model.top, this.wheelbase, n);
    this.steer = damp(this.steer, input.steer * most, 9, dt);
    // the limit shrinks as a scooter gathers speed, faster than the bars would follow
    if (n === 2) this.steer = clamp(this.steer, -most, most);
    if (n === 2) this.body.setSoftCcdPrediction(this.closing(dt) ? 1 : 0);
    const idle = !input.throttle ? model.mass * 0.0042 : 0;
    // at a standstill it is held, or anybody walking into it would roll it away
    const held = !input.throttle && Math.abs(v) < 0.6;
    // each wheel takes the same share of the weight, so two need more of it to stop like four
    const brake = braking || input.handbrake || held ? model.mass * 0.0416 * (n > 2 ? 1 : 1.5) : idle;
    // hooves hold in the wet as well as in the dry
    const grip = model.grip * lerp(1, 0.8, this.cow ? 0 : wet);
    for (const [i, w] of model.wheels.entries()) {
      const front = w.z > 0;
      c.setWheelSteering(i, front ? this.steer : 0);
      c.setWheelEngineForce(i, pull / n);
      c.setWheelBrake(i, brake);
      // the back of a car slides out for a sharp turn, but a scooter needs both tyres to stop
      c.setWheelFrictionSlip(i, input.handbrake && !front && n > 2 ? grip * 0.42 : front ? grip * 1.04 : grip);
    }
    c.updateVehicle(dt, undefined, groups(GROUP.vehicle, GROUP.world));
    const grounded = model.wheels.some((_, i) => c.wheelIsInContact(i));
    const w = this.body.angvel();
    if (grounded) this.body.applyImpulse({ x: 0, y: -model.mass * ratio * 5 * dt, z: 0 }, !!hands);
    else this.body.setAngvel({ x: w.x * 0.97, y: w.y + input.steer * dt * 1.6, z: w.z * 0.97 }, !!hands);
    // two-wheelers balance themselves; cars that end up on their roof are nudged back over
    const up = UP.clone().applyQuaternion(this.rotation);
    // but a kickstand only holds one that stands still, so a hit knocks it over
    const leaning = up.y < 0 || Math.abs(SIDEWAYS.clone().applyQuaternion(this.rotation).y) > 0.3;
    const stood = !this.burnt && !leaning && Math.hypot(this.velocity.x, this.velocity.z) < 1;
    const balanced = hands || this.occupied || stood || this.cow;
    if (n === 2 ? balanced : up.y < 0.35) {
      // four legs hardly lean
      const tilt = n === 2 ? lean(v, this.steer, this.wheelbase) * (this.cow ? 0.25 : 1) : 0;
      const side = new Vector3(this.forward.z, 0, -this.forward.x);
      const want = UP.clone().addScaledVector(side, tilt);
      // a scooter with both wheels down follows the ground, or one tyre hangs over a slope and the other sinks into it
      const [ahead, behind] = [c.wheelContactPoint(0), c.wheelContactPoint(1)];
      if (n === 2 && c.wheelIsInContact(0) && c.wheelIsInContact(1) && ahead && behind) {
        const along = new Vector3().copy(ahead).sub(behind);
        want.addScaledVector(along, -along.y / along.lengthSq());
      } else if (n === 2 && !hands && grounded) {
        // nor is one left hanging: standing on one tyre, it drops onto the other
        want.crossVectors(this.forward, side);
      }
      want.normalize();
      const fix = up.cross(want).multiplyScalar(n === 2 ? 11 : 5);
      this.body.setAngvel({ x: damp(w.x, fix.x, 12, dt), y: w.y, z: damp(w.z, fix.z, 12, dt) }, !!hands);
    }
  }

  /**
   * Whether another vehicle is right ahead of a fast scooter, which would be through its side before the physics saw them
   * touch. Looking one step ahead stops that, but also catches on the road, so it is for that moment alone.
   */
  private closing(dt: number) {
    const v = new Vector3().copy(this.body.linvel());
    const speed = v.length();
    if (speed < 15) return false;
    const { x, y, z } = this.body.translation();
    const reach = this.model.half[2] + speed * dt * 2;
    const ahead = new Beam({ x, y: y + this.model.centre + this.model.half[1] * 0.8, z }, v.divideScalar(speed));
    return (
      this.world.castRay(ahead, reach, true, undefined, groups(EVERYTHING, GROUP.vehicle), undefined, this.body) !==
      null
    );
  }

  /** A blast at `from` throws a scooter that nobody rides onto its side. Its own tank does too, which has no direction. */
  topple(from: Vector3, speed: number) {
    if (this.model.wheels.length !== 2 || this.occupied || this.cow) return;
    const away = this.position.clone().sub(from).setY(0);
    if (away.lengthSq() < 0.01) away.set(this.forward.z, 0, -this.forward.x);
    away.setLength(speed);
    this.body.setLinvel(away, true);
    this.body.setAngvel(UP.clone().cross(away), true);
  }

  /** Sets a simulated vehicle down somewhere, at rest. */
  place(x: number, y: number, z: number, heading: number) {
    flat.setFromAxisAngle(UP, heading);
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation(flat, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.lastSpeed = this.hardest = 0;
    this.remember();
    this.sync();
  }

  /** Where a place is as seen from the vehicle: metres ahead of its middle, and to its side. */
  local(q: { x: number; z: number }) {
    const [x, z] = [q.x - this.position.x, q.z - this.position.z];
    // in plan: `forward` points up or down a steep street, where it is shorter than a metre from above
    const [fx, fz] = [Math.sin(this.heading), Math.cos(this.heading)];
    return { along: x * fx + z * fz, across: x * fz - z * fx };
  }
  /** The other way round, at height `y`. */
  beside({ along, across }: { along: number; across: number }, y: number) {
    const [fx, fz] = [Math.sin(this.heading), Math.cos(this.heading)];
    return { x: this.position.x + fx * along + fz * across, y, z: this.position.z + fz * along - fx * across };
  }

  /** Has a vehicle on rails feel a collision, which the physics does not tell it about. */
  bump(lost: number) {
    this.hardest = Math.max(this.hardest, lost);
  }

  /** Moves a vehicle that is still on rails. */
  follow(x: number, y: number, z: number, heading: number, pitch: number, speed: number) {
    flat.setFromAxisAngle(UP, heading).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
    this.body.setNextKinematicTranslation({ x, y, z });
    this.body.setNextKinematicRotation(flat);
    this.speed = speed;
  }

  /** Notes what the last physics step took off its speed. */
  private feel() {
    if (!this.controller) return;
    const v = this.body.linvel();
    const total = Math.hypot(v.x, v.y, v.z);
    this.hardest = Math.max(this.hardest, this.lastSpeed - total);
    this.lastSpeed = total;
  }

  /** Notes where it stands. Call before every physics step. */
  remember() {
    this.feel();
    this.before.position.copy(this.body.translation());
    this.before.rotation.copy(this.body.rotation());
    this.position.copy(this.before.position);
    this.rotation.copy(this.before.rotation);
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation);
    // what gives way or leaves its rails is judged by these, several times in a slow frame
    if (this.controller) this.speed = this.velocity.copy(this.body.linvel()).dot(this.forward);
  }
  private readonly before = { position: new Vector3(), rotation: new Quaternion() };

  /** Reads the physics state back into the scene. `part` is how far to show it between the last two physics steps. */
  sync(dt = 0, part = 1) {
    this.position.lerpVectors(this.before.position, this.position.copy(this.body.translation()), part);
    this.rotation.copy(this.before.rotation).slerp(flat.copy(this.body.rotation()), part);
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation);
    this.mesh.position.copy(this.chassis);
    this.mesh.quaternion.copy(this.rotation);
    if (this.controller) {
      this.velocity.copy(this.body.linvel());
      this.speed = this.velocity.dot(this.forward);
      const side = Math.abs(this.velocity.x * this.forward.z - this.velocity.z * this.forward.x);
      this.slip = damp(this.slip, side, 10, dt);
      this.feel();
    }
    this.impact = this.hardest;
    this.hardest = 0;
    this.roll += this.speed * dt;
    this.cow?.update(dt, this.speed, this.occupied);
    if (dt <= 0) return;
    this.whirl = damp(this.whirl, (Math.abs(this.speed) * dt) / this.model.wheels[0].r, 6, dt);
    // spokes that move most of the way to the next one in a frame seem to stand still or run backwards
    this.blurred = this.whirl > (this.blurred ? 0.22 : 0.3);
  }

  /** Height of the bottom of the tyres above its own origin, which sinks below the road as the springs settle. */
  get sole() {
    return this.controller ? REST - 0.05 - (this.controller.wheelSuspensionLength(0) ?? REST) : 0;
  }

  /**
   * Where the bodywork is drawn. The wheels of a two-wheeler stay on the road while its origin sinks below it, so the
   * body has to ride up with them, or its low side ends up under the road when it leans.
   */
  get chassis(): Vector3 {
    const at = this.position.clone();
    if (this.model.wheels.length !== 2) return at;
    return at.addScaledVector(UP.clone().applyQuaternion(this.rotation), this.sole);
  }

  /** Seats somebody, whose feet are at the origin of `root`, in the pose that goes with this vehicle. */
  carry(root: Object3D) {
    const { seat, recline = 0, wheels } = this.model;
    root.quaternion.copy(this.rotation).multiply(flat.setFromAxisAngle(SIDEWAYS, -recline));
    root.position
      .copy(wheels.length === 2 ? RIDER : DRIVER)
      .applyQuaternion(root.quaternion)
      .negate()
      .add(new Vector3(seat[0], seat[1] + (this.cow?.bounce ?? 0), seat[2]).applyQuaternion(this.rotation))
      .add(this.chassis);
  }

  /** How the ground below it tilts. That is how a car tilts too, but a scooter also leans, which its shadow must not. */
  get footing(): Quaternion {
    if (this.model.wheels.length !== 2) return this.rotation;
    const side = new Vector3().crossVectors(UP, this.forward).normalize();
    return flat.setFromRotationMatrix(m4.makeBasis(side, this.forward.clone().cross(side), this.forward));
  }

  /** Adds this vehicle's wheels to the ones drawn this frame. */
  writeWheels(pool: WheelInstancePool, near: boolean) {
    m4.compose(this.position, this.rotation, new Vector3(1, 1, 1));
    const detail = near ? (this.blurred ? 'fast' : 'still') : 'far';
    // a scooter turns by leaning, and its fork does not swing round with the wheel
    const steer = this.model.wheels.length === 2 ? clamp(this.steer, -0.14, 0.14) : this.steer;
    for (const [i, w] of this.model.wheels.entries()) {
      if (i === this.lost) continue;
      const drop = this.controller ? w.r + REST - 0.05 - (this.controller.wheelSuspensionLength(i) ?? REST) : w.y;
      // turned around rather than mirrored, because a mirrored instance is drawn inside out
      const left = w.x < 0;
      wheelLocal.makeRotationY((w.z > 0 ? steer : 0) + (left ? Math.PI : 0)).setPosition(w.x, drop, w.z);
      spin.makeRotationX((left ? -this.roll : this.roll) / w.r);
      scale.makeScale(w.w, w.r, w.r);
      pool.add(this.model.tyres, detail, wheelLocal.multiply(spin).multiply(scale).premultiply(m4));
    }
  }

  /** Distance along a ray to the bodywork, or null if it misses. The box is tested in the vehicle's own space. */
  pierce(from: Vector3, dir: Vector3): number | null {
    const turn = this.rotation.clone().invert();
    const ray = new Ray(from.clone().sub(this.position).applyQuaternion(turn), dir.clone().applyQuaternion(turn));
    const [hx, hy, hz] = this.model.half;
    const middle = new Vector3(0, this.model.centre, 0);
    const body = new Box3().setFromCenterAndSize(middle, new Vector3(hx * 2, hy * 2, hz * 2));
    if (body.containsPoint(ray.origin)) return 0;
    const met = ray.intersectBox(body, new Vector3());
    return met && met.distanceTo(ray.origin);
  }

  /** Takes the see-through windows out, if it has any. The renderer keeps a record of a mesh until told to drop it. */
  dropGlass() {
    for (const pane of this.mesh.children) if (pane instanceof Mesh) pane.dispose();
    this.mesh.clear();
  }

  dispose() {
    if (this.controller) this.world.removeVehicleController(this.controller);
    this.controller = null;
    this.world.removeRigidBody(this.body);
    this.dropGlass();
    this.cow?.dispose();
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}
