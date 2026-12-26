/** Owns every vehicle in the world, their shared wheels, and the moment ambient traffic becomes physical. */
import type { World } from '@dimforge/rapier3d-compat';
import { positionLocal, sin, vec3 } from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';

import { fading } from '../../core/rendering/detail';
import { PERSON_REACH } from '../people/person';
import { nextPlate, PLATE_COUNT } from './registration';
import { type Controls, IDLE, Vehicle } from './vehicle';
import { VehicleLettering } from './vehicle-lettering';
import { createVehicleModels, type Kind } from './vehicle-model-factory';
import { WheelInstancePool } from './wheel-instance-pool';

/**
 * Vehicles have dissolved into the distance by here, in metres. Trams are bigger and keep to a timetable, and a scooter
 * goes when its rider does.
 */
export const CAR_REACH = 230;
export const TRAM_REACH = 420;
/** Wheels are too small to see sooner than the rest. */
const WHEEL_REACH = 130;
/** Beyond this, in metres, nobody can count the spokes. */
const WHEEL_DETAIL = 22;

export class VehicleRegistry {
  readonly group = new Group();
  readonly all: Vehicle[] = [];
  readonly models: ReturnType<typeof createVehicleModels>;
  private readonly wheelPool: WheelInstancePool;
  private readonly lettering = typeof document === 'undefined' ? null : new VehicleLettering(this.group);
  private serial = 0;
  /** Burnt paint: near black, with patches of grey ash. Unlit, so it reads the same on both renderers. */
  private readonly charred = fading(
    Object.assign(new MeshBasicNodeMaterial(), {
      colorNode: vec3(0.022, 0.018, 0.015).add(
        sin(positionLocal.x.mul(7))
          .mul(sin(positionLocal.z.mul(5)))
          .mul(sin(positionLocal.y.mul(9)))
          .max(0)
          .mul(0.11),
      ),
    }),
  );

  constructor(
    private readonly world: World,
    private readonly material: Material,
    lite: boolean,
    private readonly glass = material,
  ) {
    this.models = createVehicleModels(lite);
    this.wheelPool = new WheelInstancePool(this.group, material, WHEEL_REACH);
    // never seen: it is there so that the burnt material is compiled while loading, not when the first car blows up
    const primer = new Mesh(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)),
      this.charred,
    );
    primer.visible = false;
    this.group.add(primer);
  }

  spawn(kind: Kind, x: number, y: number, z: number, heading: number, simulated: boolean): Vehicle {
    const slot = nextPlate(this.all, this.serial);
    this.serial = (slot + 1) % PLATE_COUNT;
    const v = new Vehicle(
      kind,
      this.models[kind],
      this.world,
      this.material,
      x,
      y + (simulated ? 0.12 : 0),
      z,
      heading,
      simulated,
      slot,
    );
    v.mesh.userData['reach'] = kind === 'tram' ? TRAM_REACH : kind === 'scooter' ? PERSON_REACH : CAR_REACH;
    const { glass } = v.model;
    if (glass) v.mesh.add(Object.assign(new Mesh(glass, this.glass), { userData: v.mesh.userData }));
    this.all.push(v);
    this.group.add(v.mesh);
    return v;
  }

  has(v: Vehicle) {
    return this.all.includes(v);
  }
  remove(v: Vehicle) {
    const i = this.all.indexOf(v);
    if (i < 0) return;
    this.all.splice(i, 1);
    v.dispose();
  }

  /**
   * Leaves a vehicle looking destroyed. A car also loses a wheel, and where that was is returned for whoever throws it.
   */
  wreck(v: Vehicle): { at: Vector3; radius: number } | null {
    v.mesh.material = this.charred;
    v.dropGlass();
    if (v.model.wheels.length < 4) return null;
    v.lost = Math.floor(Math.random() * v.model.wheels.length);
    const w = v.model.wheels[v.lost];
    return { at: new Vector3(w.x, w.y, w.z).applyQuaternion(v.rotation).add(v.position), radius: w.r };
  }

  /** Distance along a ray to the nearest vehicle other than `but`, or null. */
  cast(from: Vector3, dir: Vector3, max: number, but: Vehicle | null): number | null {
    let nearest: number | null = null;
    for (const v of this.all) {
      if (v === but || v.position.distanceTo(from) > max + v.model.half[2]) continue;
      const met = v.pierce(from, dir);
      // from inside one there is nothing to keep out of
      if (met && met < (nearest ?? max)) nearest = met;
    }
    return nearest;
  }

  /** Physics-step update: `inputs` holds whoever is actively driving. */
  step(dt: number, wet: number, inputs: ReadonlyMap<Vehicle, Controls>) {
    for (const v of this.all) v.remember();
    for (const v of this.all) if (v.simulated) v.drive(inputs.get(v) ?? IDLE, wet, dt);
    // anything about to be struck by a simulated vehicle leaves its rails first, so impacts carry real mass
    for (const a of inputs.keys())
      for (const b of this.all) {
        // whoever drives a tram stays on the rails
        if (b.simulated || inputs.has(b)) continue;
        const reach = a.model.half[2] + b.model.half[2] + 0.4 + Math.abs(a.speed) * dt * 3;
        if (
          a.position.distanceToSquared(b.position) < reach * reach &&
          Math.abs(a.position.y - b.position.y) < 3 &&
          this.closing(a, b, dt)
        )
          b.release();
      }
  }

  private closing(a: Vehicle, b: Vehicle, dt: number) {
    const into = b.rotation.clone().invert();
    const local = b.position.clone().sub(a.position).applyQuaternion(into);
    // how much of its width and of its length the attacker turns each way, as the other one sees it
    const nose = a.forward.clone().applyQuaternion(into);
    const [hx, , hz] = a.model.half;
    // sideways it has no other warning, so look as far ahead as it slides in three steps
    const slide = Math.abs(a.velocity.clone().applyQuaternion(into).x) * dt * 3;
    return (
      Math.abs(local.x) < Math.abs(nose.z) * hx + Math.abs(nose.x) * hz + b.model.half[0] + 0.3 + slide &&
      Math.abs(local.z) < Math.abs(nose.z) * hz + Math.abs(nose.x) * hx + b.model.half[2] + 0.3
    );
  }

  /**
   * `share` is how much of the usual viewing distance is left when the machine cannot keep up, and `part` how far to show
   * everything between the last two physics steps.
   */
  sync(dt: number, eye: Vector3, share = 1, part = 1) {
    this.wheelPool.clear();
    this.lettering?.clear();
    for (const v of this.all) {
      v.sync(dt, part);
      const away = v.position.distanceTo(eye);
      const from = away / share;
      // never nearer on a slow machine: the shape of a car is easy to see, and the processor gains nothing
      v.mesh.geometry = away > 40 ? v.model.far : v.model.geometry;
      // the far one has its windows painted on
      for (const pane of v.mesh.children) pane.visible = away <= 40;
      // A passing double-decker can enclose the chase camera. Don't draw its inside walls over Kit.
      const inside = away < 12 && v.pierce(eye, v.forward) === 0;
      v.mesh.visible = from < Number(v.mesh.userData['reach']) && !inside;
      if (inside) continue;
      if (from < 65 && !v.burnt) this.lettering?.add(v);
      if (from < WHEEL_REACH + 3) v.writeWheels(this.wheelPool, away < WHEEL_DETAIL);
    }
    this.wheelPool.commit();
    this.lettering?.commit();
  }
}
