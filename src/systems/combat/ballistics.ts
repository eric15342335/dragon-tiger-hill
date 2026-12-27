/** What a bullet meets on its way. The player, the crew and the police all ask here, so cover works alike for everyone. */
import type { World } from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three/webgpu';

import type { Person } from '../../actors/people/person';
import type { Vehicle } from '../../actors/vehicles/vehicle';
import type { VehicleRegistry } from '../../actors/vehicles/vehicle-registry';
import { castWorld } from '../../core/physics';
import type { Rng } from '../../core/rng';
import { type Gun, GUNS, stray, strike, threat } from '../../logic/arms';
import type { FlashTarget } from '../../logic/flashbang';
import { prefer } from '../../logic/sides';
import { obscured, type SmokeCloud } from '../../logic/smoke';

/** Whoever is being shot at. */
export interface Mark {
  position: Vector3;
  speed: number;
  /** What they are riding, which does not shelter them. */
  vehicle: Vehicle | null;
}
export interface Shot {
  from: Vector3;
  to: Vector3;
  /** Whether it would get to whoever it was meant for, if nobody else were in the way. */
  hit: boolean;
  gun: Gun;
  by: Person;
  mark: Mark;
}
/** Somebody armed, apart from the player. */
export interface Fighter extends FlashTarget {
  /** What the other side shoots at. */
  mark: Mark;
  /** Whom they are fighting, or null while that is the player or nobody. */
  foe: Mark | null;
  /** Seconds until they look round again. */
  look: number;
  /** Seconds their target has been in plain sight. */
  seen: number;
}
/** How big somebody standing is to a bullet. */
export const BODY = { height: 1.8, radius: 0.36 };
/** Seconds between two looks round, and metres at which the two sides notice each other. */
const LOOK = 0.3;
const NOTICE = 60;
/** Heights of the head, the chest and the knees, any of which can stick out from behind cover. */
const PARTS = [1.6, 1.1, 0.45];

export class Ballistics {
  /** The share of their skill that everyone shoots with. */
  nerve = () => 1;
  /** The smoke clouds standing between people, as the explosives keep them. */
  smoke: readonly SmokeCloud[] = [];
  constructor(
    private readonly world: World,
    private readonly vehicleRegistry: VehicleRegistry,
  ) {}

  /** The first wall, slope or vehicle along a line, or null. `own` is a vehicle to look past. */
  obstacle(from: Vector3, dir: Vector3, range: number, own: Vehicle | null) {
    const wall = castWorld(this.world, from, dir, range);
    let best: { distance: number; car: Vehicle | null } | null = wall === null ? null : { distance: wall, car: null };
    for (const v of this.vehicleRegistry.all) {
      const near = best?.distance ?? range;
      if (v === own || v.position.distanceTo(from) > near + 7) continue;
      const d = v.pierce(from, dir);
      if (d !== null && d < near) best = { distance: d, car: v };
    }
    return best;
  }
  /** The height of the ground under a point, looking past any vehicle there. */
  floor(at: Vector3) {
    const from = { x: at.x, y: at.y + 0.5, z: at.z };
    const d = castWorld(this.world, from, { x: 0, y: -1, z: 0 }, 8);
    return d === null ? at.y : from.y - d;
  }
  clear(from: Vector3, to: Vector3, short: number, own: Vehicle | null) {
    const dir = to.clone().sub(from);
    const d = dir.length();
    return d <= short || this.obstacle(from, dir.divideScalar(d), d - short, own) === null;
  }
  /** Whether the scenery leaves a blast or a fire a way to a body. Vehicles are no shelter from either. */
  open(from: Vector3, to: Vector3) {
    const dir = to.clone().sub(from);
    const d = dir.length();
    return d < 0.1 || castWorld(this.world, from, dir.divideScalar(d), d) === null;
  }
  /** Whether smoke hides the line from one point to another. Walls are not asked here. */
  smoked(from: Vector3, to: Vector3) {
    return obscured(from, to, this.smoke);
  }
  /** The parts of someone that can be hit from a point. */
  showing(from: Vector3, { position, vehicle }: Mark): Vector3[] {
    return PARTS.map((h) => position.clone().setY(position.y + h)).filter((p) => this.clear(from, p, 0.25, vehicle));
  }
  /** The parts of someone that can be seen from a point: clear of walls and vehicles, and not lost in smoke. */
  seen(from: Vector3, mark: Mark): Vector3[] {
    const clear = this.showing(from, mark);
    return this.smoke.length ? clear.filter((p) => !this.smoked(from, p)) : clear;
  }
  /** Looks round for whom to fight. `you` is the player, while in view and wanted. @returns null when that is the player, or nobody */
  seek(f: Fighter, eye: Vector3, foes: readonly Mark[], you: Mark | null, dt: number): Mark | null {
    f.look -= dt;
    if (f.foe && !foes.includes(f.foe)) {
      f.foe = null;
      f.look = 0;
    }
    if (f.look > 0 || !foes.length) return f.foe;
    f.look = LOOK;
    const seen = [...foes, ...(you ? [you] : [])]
      .map((who) => ({ who, distance: eye.distanceTo(who.position) }))
      .filter(({ who, distance }) => who === you || (distance < NOTICE && this.seen(eye, who).length > 0));
    const next = prefer(seen, f.foe ?? you);
    const foe = next === you ? null : next;
    // new to their sights
    if (foe !== f.foe) f.seen = 0;
    f.foe = foe;
    return foe;
  }
  /**
   * One shot at someone, ending where it lands, or null if the muzzle has no clear line to any part of them or one of
   * `mates` stands in it.
   */
  fire(
    by: Person,
    mark: Mark,
    how: { gun: Gun; seconds: number; skill: number; mates: readonly Fighter[] },
    r: Rng,
  ): Shot | null {
    const from = by.muzzle(new Vector3());
    // a barrel poked through a wall is not a way through it
    if (!this.clear(by.root.position.clone().setY(from.y), from, 0, null)) return null;
    // smoke hides them, so no shot is taken at somebody it covers
    const parts = this.seen(from, mark);
    if (!parts.length) return null;
    const { gun, seconds } = how;
    const skill = how.skill * this.nerve();
    const [distance, exposed] = [from.distanceTo(mark.position), parts.length / PARTS.length];
    const hit = r.chance(threat({ distance, speed: mark.speed, seconds, skill, exposed }));
    const to = r.pick(parts);
    const way = to.clone().sub(from).normalize();
    const line = { x: from.x, y: from.y, z: from.z, dx: way.x, dy: way.y, dz: way.z };
    const inLine = ({ mark: { position: p } }: Fighter) =>
      p !== by.root.position && strike(line, { x: p.x, y: p.y, z: p.z, ...BODY }, from.distanceTo(to)) !== null;
    if (how.mates.some(inLine)) return null;
    if (!hit) {
      // a miss still has to go somewhere, so it carries on past your shoulder to whatever is behind
      const past = stray(from, to, r.range(0.5, 1.5) * (r.chance(0.5) ? 1 : -1), r.range(-0.4, 0.7));
      const dir = to.copy(past).sub(from).normalize();
      const { range } = GUNS[gun];
      const end = this.obstacle(from, dir, range, null)?.distance ?? range;
      return { from, to: from.clone().addScaledVector(dir, end), hit, gun, by, mark };
    }
    return { from, to, hit, gun, by, mark };
  }
}
