/** Owns every vehicle in the world, their shared wheels, and the moment ambient traffic becomes physical. */
import type { World } from '@dimforge/rapier3d-compat';
import { Group, type Material, type Vector3 } from 'three/webgpu';

import { nextPlate, PLATE_COUNT } from './registration';
import { type Controls, IDLE, Vehicle } from './vehicle';
import { VehicleLettering } from './vehicle-lettering';
import { createVehicleModels, type Kind } from './vehicle-model-factory';
import { WheelInstancePool } from './wheel-instance-pool';

/** Vehicles have dissolved into the distance by here, in metres. Trams are bigger and keep to a timetable. */
export const CAR_REACH = 230;
export const TRAM_REACH = 420;
/** Wheels are too small to see sooner than the rest. */
const WHEEL_REACH = 130;
/** Beyond this, in metres, nobody can count the spokes. */
const WHEEL_DETAIL = 22;

export class VehicleRegistry {
  readonly group = new Group();
  readonly all: Vehicle[] = [];
  private readonly models: ReturnType<typeof createVehicleModels>;
  private readonly wheelPool: WheelInstancePool;
  private readonly lettering = typeof document === 'undefined' ? null : new VehicleLettering(this.group);
  private serial = 0;

  constructor(
    private readonly world: World,
    private readonly material: Material,
    lite: boolean,
  ) {
    this.models = createVehicleModels(lite);
    this.wheelPool = new WheelInstancePool(this.group, material, WHEEL_REACH);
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
    v.mesh.userData['reach'] = kind === 'tram' ? TRAM_REACH : CAR_REACH;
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

  /** Physics-step update: `inputs` holds whoever is actively driving. */
  step(dt: number, wet: number, inputs: ReadonlyMap<Vehicle, Controls>) {
    for (const v of this.all) v.remember();
    for (const v of this.all) if (v.simulated) v.drive(inputs.get(v) ?? IDLE, wet, dt);
    // anything about to be struck by a simulated vehicle leaves its rails first, so impacts carry real mass
    for (const a of inputs.keys())
      for (const b of this.all) {
        if (b.simulated || b === a) continue;
        const reach = a.model.half[2] + b.model.half[2] + 0.4 + Math.abs(a.speed) * dt * 3;
        if (
          a.position.distanceToSquared(b.position) < reach * reach &&
          Math.abs(a.position.y - b.position.y) < 3 &&
          this.closing(a, b)
        )
          b.release();
      }
  }

  private closing(a: Vehicle, b: Vehicle) {
    const d = b.position.clone().sub(a.position);
    const local = d.applyQuaternion(b.rotation.clone().invert());
    return (
      Math.abs(local.x) < a.model.half[2] + b.model.half[0] &&
      Math.abs(local.z) < a.model.half[2] + b.model.half[2] + 0.3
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
      // A passing double-decker can enclose the chase camera. Don't draw its inside walls over Kit.
      const inside = away < 12 && v.pierce(eye, v.forward) === 0;
      v.mesh.visible = from < 420 && !inside;
      if (inside) continue;
      if (from < 65) this.lettering?.add(v);
      if (from < WHEEL_REACH + 3) v.writeWheels(this.wheelPool, away < WHEEL_DETAIL);
    }
    this.wheelPool.commit();
    this.lettering?.commit();
  }
}
