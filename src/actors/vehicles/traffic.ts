/** Ambient traffic. Keeps left, queues, yields at junctions, and turns into real wreckage when you hit it. */
import type { PerspectiveCamera, Vector3 } from 'three/webgpu';

import { noticed } from '../../core/rendering/detail';
import { rng } from '../../core/rng';
import type { FlashTarget } from '../../logic/flashbang';
import { heard, pullOver } from '../../logic/horn';
import { clamp, damp, lerp, wrapPi } from '../../logic/math';
import { turns } from '../../logic/network';
import type { SmokeCloud } from '../../logic/smoke';
import { tramSpeed } from '../../logic/tram';
import { groundY, road, STEP } from '../../world/layout';
import { cornering, laneOf, LINES, LOCK, met, overlap, paceAt, paceOn, pointOn, type Way, wayOver } from './crossings';
import { NET, onRoad } from './road-network';
import {
  TRAM_DWELL,
  TRAM_HOLD,
  TRAM_STOPS,
  nearTramPlatform,
  nextTramStop,
  tramPlatform,
  tramStopAt,
  tramTerminalS,
  type TramStop,
} from './tram-stops';
import type { Controls, Vehicle } from './vehicle';
import type { Kind } from './vehicle-model-factory';
import { CAR_REACH, type VehicleRegistry, TRAM_REACH } from './vehicle-registry';

export interface Driver extends FlashTarget {
  car: Vehicle;
  edge: string;
  s: number;
  dir: 1 | -1;
  lane: number;
  x: number;
  z: number;
  heading: number;
  v: number;
  want: number;
  tram: boolean;
  bell: number;
  /** Seconds to stay outside Star Seafood (or at an HKU call target) once the ambulance gets there. */
  call?: number;
  /** Optional target stop for an HKU-premise ambulance call (leaves Star Seafood `dispatchAmbulance` untouched). */
  callTarget?: { edge: string; s: number; dir: 1 | -1 };
  /** Seconds spent standing behind a vehicle, or at the end of the line. */
  waited?: number;
  /** The way round a vehicle that will not move: which lane, past which sample, and what is being passed. */
  pass?: { lane: number; end: number; car: Vehicle } | null;
  /** Seconds left of being hooted at, and the lane pulled into for it, if there was room. */
  urged?: number;
  over?: number | null;
  /** A tram standing at its berth, with the seconds left before it leaves, below nothing while it holds its doors for somebody. */
  dwell?: { stop: TramStop; left: number } | null;
  /** The street it takes at the next junction, its way over, and how many metres of that lie behind it. */
  turn?: string;
  way?: Way | null;
  gone?: number;
  /** Whether that way is its own, or it waits at the line for the others to be out of it. */
  claimed?: boolean;
  held?: boolean;
  /** How far it is beside its lane, to the left of itself, and how steeply it steers there: metres for each metre. */
  aside?: number;
  slant?: number;
}
const MIX: readonly Kind[] = [
  'taxi',
  'taxi',
  'taxi',
  'sedan',
  'sedan',
  'sedan',
  'sedan',
  'minibus',
  'van',
  'van',
  'bus',
];
/** How often a car in traffic is the fast red coupé, which is a find. */
const COUPE = 0.01;
/** How often it is somebody on a scooter. */
const SCOOTER = 0.04;
const LIMIT: Record<string, number> = {
  CRW: 15,
  DVR: 10,
  QRW: 10,
  PFL: 12,
  UD: 9,
  FLY: 13,
  WES: 8,
  CEN: 8,
  EAS: 8,
  FIR: 6,
  SEC: 6,
  HIG: 7,
  WHI: 6,
};
/** Streets wide enough to leave a scooter at the kerb without holding anybody up, and how many stand around you. */
const KERBS = new Set(['QRW', 'DVR', 'PFL', 'WAT', 'WES', 'CEN', 'SMI', 'PKF']);
const PARKED = 2;
/** How far apart they stand, in metres, and the steepest street that anybody leaves one on, as metres up for each along. */
const APART = 60;
const STEEP = 0.1;
/** Comfortable deceleration for a tram running up to its stop, in m/s². */
const TRAM_BRAKE = 2;
/** Seconds a tram rests at the end of the line in plain view. */
const TRAM_REST = 20;
// The restaurant faces the bend on Des Voeux Road West, just short of Western Street.
const STAR = 342;
const kerb = onRoad('DVR', STAR, -road('DVR').hw);
/** The pavement and near lane in front of the window, at street level below the flyover. */
export function outsideStarSeafood(cloud: SmokeCloud) {
  const [x, z] = [cloud.x - kerb.x, cloud.z - kerb.z];
  const across = z * kerb.tx - x * kerb.tz;
  return Math.abs(cloud.y - kerb.y) < 1.5 && Math.abs(x * kerb.tx + z * kerb.tz) < 4.5 && across >= -5 && across <= 6;
}
const open = (id: string) => id !== 'HAT' && id !== 'EGD';
/** Streets that leave the map end at a barrier. */
const leadsOut = (edge: string) => !NET.getNodeAttribute(NET.target(edge), 'open');

/** An open junction can still be a dead end for vehicles, as at the Centre Street steps. */
function options(edges: string[]) {
  const through = edges.filter((e) => !leadsOut(e));
  return through.length ? through : edges;
}
/** The flyover comes down along Connaught Road, where turning back would be a U-turn across all of its lanes. */
const back = (from: string, onto: string) => {
  const [a, b] = [from, onto].map((e) => NET.getEdgeAttributes(e));
  const [p, q] = [onRoad(a.road, a.to, 0), onRoad(b.road, b.from, 0)];
  return (p.tx * q.tx + p.tz * q.tz) * Math.sign(a.to - a.from) * Math.sign(b.to - b.from) < -0.9;
};
/** The stretches of the tramway between two junctions. */
const TRAMWAY = NET.edges().filter((e) => NET.getEdgeAttribute(e, 'road') === 'DVR');
const exits = Object.fromEntries(
  NET.edges().map((edge) => {
    const onward = turns(NET, edge, open).filter((e) => !back(edge, e));
    const buses = onward.filter(
      (e) => !['WES', 'CEN', 'THI', 'EAS', 'FIR', 'SEC', 'HIG', 'WHI'].includes(NET.getEdgeAttribute(e, 'road')),
    );
    return [edge, { car: options(onward), bus: options(buses) }] as const;
  }),
);

export class Traffic {
  readonly drivers: Driver[] = [];
  /** Fires when a tram rings its bell near the player. */
  onBell: (at: Vector3) => void = () => undefined;
  private readonly r = rng(7);
  private readonly edges = NET.edges().filter((e) => open(NET.getEdgeAttribute(e, 'road')) && !leadsOut(e));
  private readonly kerbs = this.edges.filter((e) => KERBS.has(NET.getEdgeAttribute(e, 'road')));
  private timer = 0;

  constructor(
    private readonly vehicleRegistry: VehicleRegistry,
    private readonly camera: PerspectiveCamera,
    private readonly max: number,
  ) {
    for (const [s, dir] of [
      [60, 1],
      [250, 1],
      [400, -1],
      [170, -1],
    ] as const)
      this.addTram(s, dir);
  }

  private addTram(s: number, dir: 1 | -1) {
    const lane = dir > 0 ? -1.5 : 1.5;
    const p = onRoad('DVR', s, lane);
    const heading = Math.atan2(p.tx * dir, p.tz * dir);
    const car = this.vehicleRegistry.spawn('tram', p.x, p.y, p.z, heading, false);
    car.occupied = true;
    this.drivers.push({
      car,
      edge: '',
      s,
      dir,
      lane,
      x: p.x,
      z: p.z,
      heading,
      v: 6,
      want: 7.5,
      tram: true,
      bell: this.r.range(4, 20),
    });
  }

  /** Cars knocked off their route or taken by the player. Nobody drives them away, so they are cleared once out of sight. */
  private readonly strays: Vehicle[] = [];
  adopt(car: Vehicle) {
    if (!this.strays.includes(car)) this.strays.push(car);
  }
  /** Scooters that somebody left at the kerb, for anyone to take. */
  private readonly parked: Vehicle[] = [];
  /** Trams without a driver of their own. They are no part of the traffic, which treats them like any parked vehicle. */
  private readonly taken: Driver[] = [];
  /** Lets the player drive a tram. */
  take(car: Vehicle) {
    const i = this.drivers.findIndex((d) => d.car === car);
    if (i < 0) return;
    const [d] = this.drivers.splice(i, 1);
    this.taken.push(Object.assign(d, { dwell: null, way: null, claimed: false, held: false, waited: 0 }));
  }
  /** The tram a person on foot can get on: one waiting at this pavement, or one standing still beside them. */
  boardable(point: {
    x: number;
    y: number;
    z: number;
  }): { car: Vehicle; stop: TramStop; next: TramStop | null } | null {
    let waiting: { d: Driver; distance: number } | null = null;
    for (const d of this.drivers) {
      if (!d.tram || d.car.simulated || !d.dwell || !nearTramPlatform(point, d.dwell.stop, d.dir)) continue;
      const p = tramPlatform(d.dwell.stop, d.dir);
      const distance = Math.hypot(point.x - p.x, point.y - p.y, point.z - p.z);
      if (!waiting || distance < waiting.distance) waiting = { d, distance };
    }
    if (waiting) {
      const d = waiting.d;
      const dwell = d.dwell;
      if (dwell) return { car: d.car, stop: dwell.stop, next: nextTramStop(dwell.stop.s, d.dir) };
    }
    let beside: { d: Driver; distance: number } | null = null;
    for (const d of this.drivers) {
      if (!d.tram || d.car.simulated || Math.abs(d.car.speed) >= 1) continue;
      const car = d.car;
      const [dx, dz] = [point.x - car.position.x, point.z - car.position.z];
      const along = dx * car.forward.x + dz * car.forward.z;
      const sideways = dx * car.forward.z - dz * car.forward.x;
      if (
        Math.abs(sideways) >= car.model.half[0] + 1.6 ||
        Math.abs(along) >= car.model.half[2] + 1.2 ||
        Math.abs(point.y - car.position.y) >= 3
      )
        continue;
      const distance = dx * dx + dz * dz;
      if (!beside || distance < beside.distance) beside = { d, distance };
    }
    if (!beside) return null;
    const d = beside.d;
    const next = nextTramStop(d.s, d.dir);
    return { car: d.car, stop: next ?? this.tramTerminus(d.dir), next };
  }
  /** Where an ambient tram is, where it goes next, and whether it is resting at the end of the line. */
  tramStatus(
    car: Vehicle,
  ): { at: TramStop | null; next: TramStop | null; terminus: boolean; destination: TramStop | null } | null {
    const d = [...this.drivers, ...this.taken].find((o) => o.tram && o.car === car);
    if (!d) return null;
    const at = d.dwell?.stop ?? null;
    const next = nextTramStop(at ? at.s : d.s, d.dir);
    const terminus = !d.dwell && this.runway(d) < 1 && Math.abs(d.v) < 0.2;
    return { at, next, terminus, destination: this.tramTerminus(d.dir) };
  }
  /** Puts a tram back near a saved spot, for a reload while somebody is riding it. */
  restoreTram(at: { x: number; y: number; z: number }, heading: number): Vehicle | null {
    const dir = Math.sin(heading) >= 0 ? 1 : -1;
    let near: Driver | undefined;
    // Keep the tram going the way the saved one was; taking the nearest of the other track would reverse it.
    for (const sameWay of [true, false]) {
      let nearest = Infinity;
      for (const d of this.drivers) {
        if (!d.tram || d.car.simulated || (sameWay && d.dir !== dir)) continue;
        const distance = Math.hypot(d.car.position.x - at.x, d.car.position.z - at.z);
        if (distance < nearest) [near, nearest] = [d, distance];
      }
      if (near) break;
    }
    if (!near) return null;
    const r = road('DVR');
    const first = tramTerminalS(-1);
    const last = tramTerminalS(1);
    let s = first;
    let best = Infinity;
    for (let i = first; i <= last; i++) {
      const distance = (r.x[i] - at.x) ** 2 + (r.z[i] - at.z) ** 2;
      if (distance < best) [s, best] = [i, distance];
    }
    // A reload at a berth puts the tram back at its doors, not just rolling past the stop it had been held at.
    const berth = tramStopAt(s, 0.2);
    if (berth) s = berth.s;
    near.s = s;
    near.dir = dir;
    near.lane = near.dir > 0 ? -1.5 : 1.5;
    const p = onRoad('DVR', s, near.lane);
    near.x = p.x;
    near.z = p.z;
    near.heading = Math.atan2(p.tx * near.dir, p.tz * near.dir);
    near.v = 0;
    near.want = 7.5;
    near.pass = null;
    near.way = null;
    near.claimed = false;
    near.waited = 0;
    near.dwell = berth ? { stop: berth, left: TRAM_DWELL } : null;
    near.bell = this.r.range(9, 24);
    near.car.steer = 0;
    near.car.speed = 0;
    near.car.place(p.x, p.y, p.z, near.heading);
    return near.car;
  }
  private tramTerminus(dir: 1 | -1): TramStop {
    return dir > 0 ? TRAM_STOPS[TRAM_STOPS.length - 1] : TRAM_STOPS[0];
  }
  private tidy(focus: Vector3, player: Vehicle | null) {
    const far = (v: Vehicle) => v.position.distanceTo(focus);
    for (const [i, car] of [...this.parked.entries()].toReversed()) {
      // once taken it is a stray like any other
      const taken = !this.vehicleRegistry.has(car) || this.strays.includes(car);
      if (!taken && (far(car) < CAR_REACH + 10 || this.seen(car.position))) continue;
      this.parked.splice(i, 1);
      if (!taken) this.vehicleRegistry.remove(car);
    }
    this.strays.sort((a, b) => far(b) - far(a));
    for (let i = this.strays.length - 1; i >= 0; i--) {
      const car = this.strays[i];
      const crowded = this.strays.length > 8 && i === 0;
      if (!this.vehicleRegistry.has(car)) this.strays.splice(i, 1);
      else if (car !== player && !car.pinned && far(car) > (crowded ? 40 : 95) && !this.seen(car.position)) {
        this.vehicleRegistry.remove(car);
        this.strays.splice(i, 1);
      }
    }
  }
  /** Whether anyone would see a car come or go at a place. */
  private seen({ x, y, z }: { x: number; y: number; z: number }, far = CAR_REACH - 12) {
    return noticed(this.camera, x, y, z, 40, far);
  }
  /** Leaves a scooter at the kerb of a street where traffic can still get past it, out of sight. */
  private park(focus: Vector3) {
    const edge = this.r.pick(this.kerbs);
    const a = NET.getEdgeAttributes(edge);
    const dir = a.to > a.from ? 1 : -1;
    const [first, last] = [
      a.from + (dir * (LINES[edge].clear + 4)) / STEP,
      a.to - (dir * (LINES[edge].stop + 4)) / STEP,
    ];
    if ((last - first) * dir < 0) return;
    const s = this.r.range(first, last);
    if (Math.abs(onRoad(a.road, s + 1, 0).y - onRoad(a.road, s - 1, 0).y) > STEEP * 2 * STEP) return;
    const p = onRoad(a.road, s, -dir * (road(a.road).hw - 0.45));
    const d = Math.hypot(p.x - focus.x, p.z - focus.z);
    const near = (o: Vehicle) =>
      Math.hypot(o.position.x - p.x, o.position.z - p.z) < (this.parked.includes(o) ? APART : 10);
    if (d < 25 || d > CAR_REACH || this.seen(p) || this.vehicleRegistry.all.some(near)) return;
    this.parked.push(this.vehicleRegistry.spawn('scooter', p.x, p.y, p.z, Math.atan2(p.tx * dir, p.tz * dir), true));
  }
  private spawn(focus: Vector3, near: number) {
    const edge = this.r.pick(this.edges);
    const a = NET.getEdgeAttributes(edge);
    const dir = a.to > a.from ? 1 : -1;
    // with room to stop before the junction, and never in the middle of one
    const [first, last] = [a.from + (dir * LINES[edge].clear) / STEP, a.to - (dir * (LINES[edge].stop + 10)) / STEP];
    if ((last - first) * dir < 0) return;
    const s = this.r.range(first, last);
    const q = road(a.road);
    const lane = q.lanes === 4 && !q.tram ? -dir * this.r.pick([0.27, 0.74]) * q.hw : laneOf(edge);
    const p = onRoad(a.road, s, q.elevated ? -Math.abs(lane) : lane);
    const d = Math.hypot(p.x - focus.x, p.z - focus.z);
    if (d < near || d > CAR_REACH || this.seen(p) || this.drivers.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 14))
      return;
    const kind = this.r.chance(COUPE) ? 'coupe' : this.r.chance(SCOOTER) ? 'scooter' : this.r.pick(MIX);
    if (kind === 'bus' && ['WES', 'CEN', 'THI', 'EAS', 'FIR', 'SEC', 'HIG', 'HIL', 'WHI', 'WAT', 'UD'].includes(a.road))
      return;
    this.join(kind, edge, s, dir, lane, p);
  }

  /** Sends one ambulance round the bend, from farther back if traffic is in the way. @returns whether there was room */
  dispatchAmbulance(focus: Vector3) {
    const edge = TRAMWAY.find((e) => {
      const { from, to } = NET.getEdgeAttributes(e);
      return from < STAR && STAR < to;
    });
    if (!edge || this.drivers.some((d) => d.call !== undefined && d.callTarget === undefined)) return false;
    const lane = laneOf(edge);
    for (let s = STAR - 16; s > NET.getEdgeAttribute(edge, 'from') + 10; s -= 4) {
      const p = onRoad('DVR', s, lane);
      if (Math.hypot(focus.x - p.x, focus.z - p.z) < 8) continue;
      if (
        this.vehicleRegistry.all.some((v) => Math.hypot(v.position.x - p.x, v.position.z - p.z) < v.model.half[2] + 5)
      )
        continue;
      const driver = this.join('ambulance', edge, s, 1, lane, p);
      driver.turn = exits[edge].car.find((e) => NET.getEdgeAttribute(e, 'road') === 'DVR');
      driver.call = 15;
      return true;
    }
    return false;
  }

  /**
   * Sends an ambulance along the nearest HKU perimeter road (Bonham/Pok Fu Lam Rd or University Drive)
   * without touching the existing Star Seafood `dispatchAmbulance` mechanism.
   */
  dispatchAmbulanceNear(target: { x: number; y: number; z: number }, focus: Vector3) {
    if (this.drivers.some((d) => d.callTarget !== undefined)) return true;
    type Candidate = { edge: string; road: string; from: number; s: number; dir: 1 | -1; dist: number };
    let best: Candidate | null = null;
    let fallback: Candidate | null = null;
    for (const edge of this.edges) {
      const { road: rId, from, to } = NET.getEdgeAttributes(edge);
      if (rId !== 'PFL' && rId !== 'UD') continue;
      const dir: 1 | -1 = to > from ? 1 : -1;
      for (let s = from; (to - s) * dir >= 0; s += dir * 2) {
        const p = onRoad(rId, s, 0);
        const dist = Math.hypot(p.x - target.x, p.z - target.z);
        const cand: Candidate = { edge, road: rId, from, s, dir, dist };
        if (!fallback || dist < fallback.dist) fallback = cand;
        if ((s - from) * dir >= 12 && (!best || dist < best.dist)) best = cand;
      }
    }
    const chosen = best ?? fallback;
    if (!chosen) return false;
    const lane = laneOf(chosen.edge);
    const trySpawn = (startOff: number, minEdgeOff: number) => {
      for (
        let s = chosen.s - chosen.dir * startOff;
        (s - chosen.from) * chosen.dir >= minEdgeOff;
        s -= chosen.dir * 4
      ) {
        const p = onRoad(chosen.road, s, lane);
        if (Math.hypot(focus.x - p.x, focus.z - p.z) < 8) continue;
        if (
          this.vehicleRegistry.all.some((v) => Math.hypot(v.position.x - p.x, v.position.z - p.z) < v.model.half[2] + 5)
        )
          continue;
        const driver = this.join('ambulance', chosen.edge, s, chosen.dir, lane, p);
        driver.call = 15;
        driver.callTarget = { edge: chosen.edge, s: chosen.s, dir: chosen.dir };
        return true;
      }
      return false;
    };
    return trySpawn(16, 4) || trySpawn(8, 2);
  }

  private join(kind: Kind, edge: string, s: number, dir: 1 | -1, lane: number, p: ReturnType<typeof onRoad>) {
    const heading = Math.atan2(p.tx * dir, p.tz * dir);
    const car = this.vehicleRegistry.spawn(kind, p.x, p.y, p.z, heading, false);
    car.occupied = true;
    const driver: Driver = {
      car,
      edge,
      s,
      dir,
      lane,
      x: p.x,
      z: p.z,
      heading,
      v: 6,
      want: LIMIT[NET.getEdgeAttribute(edge, 'road')] ?? 9,
      tram: false,
      bell: 0,
    };
    this.drivers.push(driver);
    return driver;
  }

  update(dt: number, focus: Vector3, player: Vehicle | null, storm: number, inputs?: ReadonlyMap<Vehicle, Controls>) {
    this.timer -= dt;
    const count = Math.round(this.max * (1 - storm * 0.55));
    if (this.timer <= 0) {
      this.timer = 0.12;
      this.tidy(focus, player);
      for (let i = 0; i < 6 && this.drivers.length - 4 < count; i++) this.spawn(focus, 60);
      if (this.parked.length < PARKED) this.park(focus);
    }
    for (let i = this.drivers.length - 1; i >= 0; i--) {
      const d = this.drivers[i];
      const gone = Math.hypot(d.x - focus.x, d.z - focus.z) > CAR_REACH + 10 && !d.tram;
      // nothing left to drive: it rolls to a stop as a physical thing, which is also what lets it burn
      if (d.car.health <= 0) d.car.release();
      if (gone || d.car.simulated) {
        if (gone && !d.car.pinned && d.car !== player) this.vehicleRegistry.remove(d.car);
        else this.adopt(d.car);
        this.drivers.splice(i, 1);
        continue;
      }
      this.step(d, dt, focus, player);
    }
    for (const d of this.taken.slice()) {
      if (d.car.health <= 0) d.car.release();
      const unseen = d.car !== player && d.v === 0 && !this.seen(d.car.position, TRAM_REACH);
      if (d.car.simulated) this.adopt(d.car);
      else if (unseen) {
        d.car.occupied = true;
        this.drivers.push(d);
      } else {
        this.roll(d, dt, inputs?.get(d.car));
        continue;
      }
      this.taken.splice(this.taken.indexOf(d), 1);
    }
  }
  /** Moves a tram as whoever took it says, or lets it roll to a stop with nobody there. */
  private roll(d: Driver, dt: number, input?: Controls) {
    const { car } = d;
    const [hx, hy, hz] = car.model.half;
    let room = this.runway(d);
    for (const o of [...this.drivers, ...this.taken]) {
      const ahead = (o.s - d.s) * d.dir * STEP;
      if (o.tram && o.dir === d.dir && ahead > 0) room = Math.min(room, ahead - hz * 2 - 1);
    }
    d.v = tramSpeed(d.v, input?.handbrake ? -1 : (input?.throttle ?? 0), car.model.top, room, dt);
    for (const o of this.vehicleRegistry.all) {
      const { x, z } = o.position.clone().sub(car.position);
      if (!o.simulated || x * car.forward.x + z * car.forward.z < 0) continue;
      const [at, there] = [car, o].map(({ position: p, heading }) => ({ x: p.x, y: p.y, z: p.z, heading }));
      if (!overlap(at, [hx, hy, hz], there, o.model.half)) continue;
      const v = o.body.linvel();
      const closing = d.v - v.x * car.forward.x - v.z * car.forward.z;
      // pressed a metre into the front it has nowhere to go
      const stuck = overlap(at, [hx - 0.5, hy, hz - 1.25], there, o.model.half);
      if (closing > 1) car.bump(closing * 0.4);
      if (stuck) d.v = 0;
      else if (closing > 1) d.v -= closing * 0.15;
    }
    d.s += (d.dir * d.v * dt) / STEP;
    this.followOnRoad(d, 'DVR', dt);
  }

  /** Space to brake before a barrier or a junction with no permitted turns. */
  private runway(d: Driver) {
    if (!d.tram) {
      const stop = NET.getEdgeAttribute(d.edge, 'to');
      const setback = leadsOut(d.edge) ? 0 : d.car.model.half[2] + 1;
      return (stop - d.s) * d.dir * STEP - setback;
    }
    return (tramTerminalS(d.dir) - d.s) * d.dir * STEP;
  }
  /** Sends a tram that has reached the end of the line back on the other track. Best while nobody is looking. */
  private turnTram(d: Driver) {
    if ([...this.drivers, ...this.taken].some((o) => o.tram && o.dir !== d.dir && Math.abs(o.s - d.s) * STEP < 12))
      return;
    d.dir = d.dir === 1 ? -1 : 1;
    d.lane = -d.lane;
    d.way = null;
    d.claimed = false;
    d.waited = 0;
    const p = onRoad('DVR', d.s, d.lane);
    [d.x, d.z, d.v] = [p.x, p.z, 0];
    d.heading = Math.atan2(p.tx * d.dir, p.tz * d.dir);
    d.car.place(p.x, p.y, p.z, d.heading);
  }
  /** Pulls a tram up square on its stop, stops it and starts the bell before the doors-open pause. */
  private berth(d: Driver, stop: TramStop, dt: number) {
    const p = onRoad('DVR', stop.s, d.lane);
    d.s = stop.s;
    d.x = p.x;
    d.z = p.z;
    d.v = 0;
    d.pass = null;
    d.waited = 0;
    d.heading = Math.atan2(p.tx * d.dir, p.tz * d.dir);
    d.dwell = { stop, left: TRAM_DWELL };
    d.bell = this.r.range(9, 24);
    d.car.steer = damp(d.car.steer, 0, 8, dt);
    this.followOnRoad(d, 'DVR', dt);
    this.onBell(d.car.position);
  }

  /** How much higher the road may be where the other one is: these streets are steep. */
  private slope(a: Vehicle, b: Vehicle) {
    return 0.3 * Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
  }
  private driving(car: Vehicle) {
    return this.drivers.some((o) => o.car === car);
  }
  /** Looks along and across the street from where a driver is, to find strips of carriageway with nothing in them. */
  private survey(d: Driver) {
    const id = NET.getEdgeAttribute(d.edge, 'road');
    const [hx, , hz] = d.car.model.half;
    const p = onRoad(id, d.s, 0);
    const along = (o: Vehicle) => ((o.position.x - p.x) * p.tx + (o.position.z - p.z) * p.tz) * d.dir;
    const aside = (o: Vehicle) => (o.position.z - p.z) * p.tx - (o.position.x - p.x) * p.tz;
    // half the width it takes up across the street, however it is parked
    const wide = (o: Vehicle) =>
      Math.abs(o.forward.x * p.tx + o.forward.z * p.tz) * o.model.half[0] +
      Math.abs(o.forward.x * p.tz - o.forward.z * p.tx) * o.model.half[2];
    const empty = (lane: number, far: number, but?: Vehicle) =>
      this.vehicleRegistry.all.every(
        (o) =>
          o === d.car ||
          o === but ||
          Math.abs(aside(o) - lane) > hx + wide(o) + 0.2 ||
          along(o) < -hz - 3 ||
          along(o) > far + 15,
      );
    return { id, hx, hz, along, aside, wide, empty };
  }
  /** A strip of carriageway beside a vehicle in the way, with nothing else in it, or null to go on waiting. */
  private wayRound(d: Driver, blocker: Vehicle): Driver['pass'] {
    const { id, hx, hz, along, aside, wide, empty } = this.survey(d);
    const far = along(blocker) + blocker.model.half[2] + hz + 3;
    const free = [-1, 1]
      .map((side) => aside(blocker) + side * (wide(blocker) + hx + 0.5))
      .filter((lane) => Math.abs(lane) + hx < road(id).hw && empty(lane, far, blocker))
      .toSorted((a, b) => Math.abs(a - d.lane) - Math.abs(b - d.lane));
    return free.length ? { lane: free[0], end: d.s + (d.dir * far) / STEP, car: blocker } : null;
  }

  /** Computer-driven cars ahead and going your way pull over if there is room, and otherwise get a move on. */
  honk(from: Vehicle) {
    for (const d of this.drivers) {
      const { x: fx, z: fz } = from.forward;
      if (d.tram || Math.abs(d.car.position.y - from.position.y) > 3) continue;
      if (!heard(d.x - from.position.x, d.z - from.position.z, fx, fz)) continue;
      if (Math.sin(d.heading) * fx + Math.cos(d.heading) * fz < 0.5) continue;
      // asked again while still at it, a driver carries on
      if (!d.urged) {
        const { id, hx, empty } = this.survey(d);
        const to = pullOver(d.lane, hx, road(id).hw);
        d.over = to !== null && empty(to, 10) ? to : null;
      }
      d.urged = 6;
      // no sitting and waiting behind whatever is in the way
      d.waited = Math.max(d.waited ?? 0, 4);
    }
  }

  private step(d: Driver, dt: number, focus: Vector3, player: Vehicle | null) {
    if (d.tram && d.dwell) {
      const waiting = !player && nearTramPlatform(focus, d.dwell.stop, d.dir);
      d.dwell.left -= dt;
      d.v = 0;
      d.car.steer = damp(d.car.steer, 0, 8, dt);
      if (d.dwell.left <= (waiting ? -TRAM_HOLD : 0)) d.dwell = null;
      this.followOnRoad(d, 'DVR', dt);
      return;
    }
    const [fx, fz] = [Math.sin(d.heading), Math.cos(d.heading)];
    const reach = 5 + d.v * 1.15 + d.car.model.half[2] + d.car.wheelbase * 1.6;
    d.urged = Math.max(0, (d.urged ?? 0) - dt);
    if (!d.urged) d.over = null;
    // out of the way slowly enough to be passed, or briskly on if there is nowhere to pull in
    let v = d.over ? Math.min(d.want, 3) : d.urged ? d.want * 1.35 : d.want;
    let blocker: Vehicle | undefined;
    const avoid = (x: number, z: number, r: number, gap = 2, car?: Vehicle) => {
      const dx = x - d.x;
      const dz = z - d.z;
      const along = dx * fx + dz * fz;
      if (along > 0.5 && along < reach + r && Math.abs(dx * fz - dz * fx) < 1.5 + d.car.model.half[0]) {
        const most = Math.max(0, (along - r - d.car.model.half[2] - gap) * 0.9);
        if (most < v) [v, blocker] = [most, car];
      }
    };
    const apart = new Set<Vehicle>();
    if (d.claimed)
      for (const o of this.drivers) {
        if (o.way?.node !== d.way?.node) continue;
        // whoever has another way, or waits for its own, is not in this one, whatever the nose points at
        if (o.claimed ? o.way?.id !== d.way?.id : o.held && o.edge !== d.edge) apart.add(o.car);
        // and round a corner the one in front is not straight ahead
        const gap = (o.gone ?? 0) - (d.gone ?? 0);
        if (o.claimed && o.way?.id === d.way?.id && gap > 0)
          v = Math.min(v, Math.max(0, gap - o.car.model.half[2] - d.car.model.half[2] - 2) * 0.9);
      }
    for (const o of this.vehicleRegistry.all)
      if (
        o !== d.car &&
        o !== d.pass?.car &&
        !apart.has(o) &&
        Math.abs(o.position.y - d.car.position.y) < 3 + this.slope(o, d.car)
      )
        // room to steer out, behind something that may never move
        avoid(o.position.x, o.position.z, o.model.half[2], this.driving(o) ? 2 : 3 + d.car.wheelbase * 1.6, o);
    v = Math.min(v, this.bend(d), this.giveWay(d));
    if (d.pass) v = Math.min(v, 4);
    if (!player && Math.abs(focus.y - d.car.position.y) < 3) avoid(focus.x, focus.z, 0.6);
    const next = d.tram ? [] : exits[d.edge][d.car.kind === 'bus' ? 'bus' : 'car'];
    const left = next.length ? Infinity : this.runway(d);
    v = Math.min(v, Math.max(0, left * 0.9));
    // with somebody watching the end of the line a tram rests there for a while, but not until the others pile up behind it
    const rested =
      d.tram && d.car !== player && (d.waited ?? 0) > TRAM_REST && Math.hypot(d.x - focus.x, d.z - focus.z) > 6;
    if (left < 2 && (rested || !this.seen(d.car.position, d.tram ? TRAM_REACH : undefined))) {
      if (d.tram) this.turnTram(d);
      else {
        this.vehicleRegistry.remove(d.car);
        this.drivers.splice(this.drivers.indexOf(d), 1);
        return;
      }
    }
    d.waited = (blocker || left < 2 || (d.held && !d.tram)) && d.v < 0.5 ? (d.waited ?? 0) + dt : 0;
    if (blocker && d.waited > 4 && !d.tram && !this.driving(blocker)) d.pass = this.wayRound(d, blocker);
    if (d.waited > 15 && d.call === undefined && !this.seen(d.car.position, d.tram ? TRAM_REACH : undefined)) {
      if (d.tram) this.turnTram(d);
      else {
        this.vehicleRegistry.remove(d.car);
        this.drivers.splice(this.drivers.indexOf(d), 1);
        return;
      }
    }
    // Brake for the stop even in the last fraction of a sample before the berth; the public lookup's
    // margin is for skipping a stop just after leaving it.
    const stop = d.tram ? nextTramStop(d.s, d.dir, 0) : null;
    const toStop = stop ? (stop.s - d.s) * d.dir : Infinity;
    if (stop) v = Math.min(v, Math.sqrt(2 * TRAM_BRAKE * Math.max(0, toStop) * STEP));
    if (d.call !== undefined) {
      if (d.callTarget) {
        const onEdge = d.edge === d.callTarget.edge;
        const metres = onEdge ? (d.callTarget.s - d.s) * d.callTarget.dir * STEP : Infinity;
        if (onEdge) v = Math.min(v, Math.sqrt(2 * TRAM_BRAKE * Math.max(0, metres)));
        if (onEdge && metres <= 0.1) {
          d.v = v = 0;
          d.call -= dt;
          if (d.call <= 0) {
            d.call = undefined;
            d.callTarget = undefined;
          }
        }
      } else {
        // Pull up just before the crossing, then rejoin the traffic after the call.
        const metres = (STAR - 1 - d.s) * STEP;
        v = Math.min(v, Math.sqrt(2 * TRAM_BRAKE * Math.max(0, metres)));
        if (metres <= 0.1) {
          d.v = v = 0;
          d.call -= dt;
          if (d.call <= 0) d.call = undefined;
        }
      }
    }
    if (d.stunned) v = 0;
    d.v = Math.min(damp(d.v, v, v < d.v ? 4 : 0.9, dt), Math.max(0, left) / dt);
    if (d.tram && stop && (toStop <= 0.04 || (d.v * dt) / STEP >= toStop)) {
      this.berth(d, stop, dt);
      return;
    }
    if (d.way && !d.tram) this.cross(d, d.way, d.v * dt);
    else d.s += (d.dir * d.v * dt) / STEP;
    let id = 'DVR';
    if (d.tram) {
      d.bell -= dt;
      if (d.bell < 0) {
        d.bell = this.r.range(9, 24);
        this.onBell(d.car.position);
      }
    } else {
      id = NET.getEdgeAttribute(d.edge, 'road');
    }
    if (d.pass && (d.s - d.pass.end) * d.dir > 0) d.pass = null;
    this.followOnRoad(d, id, dt);
  }

  /** Looks up where to turn next. @returns the most speed that the bends ahead allow, in m/s */
  private bend(d: Driver): number {
    if (d.tram) return Infinity;
    const next = exits[d.edge][d.car.kind === 'bus' ? 'bus' : 'car'];
    if (!d.way && next.length) {
      d.turn ??= this.r.pick(next);
      d.way = wayOver(d.car, d.edge, d.turn, d.lane);
      d.gone = (d.s - d.way.from) * d.dir * STEP;
    }
    const pace = paceOn(NET.getEdgeAttribute(d.edge, 'road'), d.s, d.dir, cornering(d.car));
    return d.way ? Math.min(pace, paceAt(d.way, d.gone ?? 0)) : pace;
  }
  /** Nobody goes out into a junction before the way over it is clear. @returns the most speed that leaves, in m/s */
  private giveWay(d: Driver): number {
    if (d.tram) {
      const on = (e: string) => {
        const { from, to } = NET.getEdgeAttributes(e);
        return (to - from) * d.dir > 0 && (d.s - from) * d.dir >= 0 && (to - d.s) * d.dir > 0;
      };
      const edge = d.way ? undefined : TRAMWAY.find((e) => on(e));
      const next =
        edge && TRAMWAY.find((e) => NET.source(e) === NET.target(edge) && NET.target(e) !== NET.source(edge));
      if (edge && next) d.way = wayOver(d.car, edge, next, d.lane);
      if (d.way) d.gone = (d.s - d.way.from) * d.dir * STEP;
      if (d.way && (d.gone ?? 0) > d.way.length) {
        d.way = null;
        d.claimed = false;
      }
    }
    const { way, gone = 0 } = d;
    // Trams and an ambulance on a call ask sooner, but still wait for the crossing to clear.
    const priority = d.tram || d.call !== undefined;
    if (!way || d.claimed || -gone > (priority ? 25 : 4 + d.v * 1.2)) return Infinity;
    // but not before they have called at a stop on this side
    const stop = d.tram ? nextTramStop(d.s, d.dir, 0) : null;
    if (stop && (stop.s - way.from) * d.dir * STEP < way.middle) return Infinity;
    d.claimed = this.clear(d, way);
    d.held = !d.claimed;
    return d.claimed ? Infinity : Math.max(0, -gone * 0.9);
  }
  /** Whether everyone with a way over the same junction is out of this one, and nobody stands in it. */
  private clear(d: Driver, way: Way) {
    // on a short street a driver starts part of the way along, and whoever queues behind is not in the way
    const ahead = way.poses.slice(Math.max(0, Math.ceil(((d.gone ?? 0) / way.length) * (way.poses.length - 1))));
    return this.drivers.every((o) => {
      if (o === d) return true;
      if (o.claimed && o.way?.node === way.node) return o.way.id === way.id || (o.gone ?? 0) > met(o.way, way);
      if (o.v > 3 || Math.hypot(o.x - way.poses[0].x, o.z - way.poses[0].z) > way.length + 10) return true;
      const at = { x: o.x, y: o.car.position.y, z: o.z, heading: o.heading };
      return !ahead.some((p) => overlap(p, way.half, at, o.car.model.half));
    });
  }
  /** Goes on along the way over a junction, into the next street. */
  private cross(d: Driver, way: Way, far: number) {
    const gone = (d.gone = (d.gone ?? 0) + far);
    if (d.turn && gone >= way.middle) {
      d.lane = way.points.length ? laneOf(d.turn) : d.lane;
      d.edge = d.turn;
      d.turn = undefined;
      d.pass = null;
      d.over = null;
      const { from, to, road: id } = NET.getEdgeAttributes(d.edge);
      d.dir = to > from ? 1 : -1;
      d.want = LIMIT[id] ?? 9;
    }
    const { from, to } = NET.getEdgeAttributes(d.edge);
    if (gone >= way.length) {
      d.s = way.to + (d.dir * (gone - way.length)) / STEP;
      d.way = null;
      d.claimed = false;
    } else if (d.turn) d.s = gone < 0 ? way.from + (d.dir * gone) / STEP : lerp(way.from, to, gone / way.middle);
    else d.s = lerp(from, way.to, (gone - way.middle) / (way.length - way.middle));
  }

  /** Stands a vehicle on its lane with both axles, pitching it to the pavement under its nose and tail. */
  private followOnRoad(d: Driver, id: string, dt: number) {
    const { wheelbase } = d.car;
    const spot = (u: number) => {
      const at = d.way?.points.length ? (d.gone ?? 0) + u : -1;
      if (d.way && at > d.way.length) return onRoad(id, d.way.to + (d.dir * (at - d.way.length)) / STEP, d.lane);
      return d.way && at >= 0 ? pointOn(d.way, at) : onRoad(id, d.s + (d.dir * u) / STEP, d.lane);
    };
    const [front, rear] = [spot(wheelbase / 2), spot(-wheelbase / 2)];
    const heading = Math.atan2(front.x - rear.x, front.z - rear.z);
    // over to another lane no more sharply than its front wheels can turn
    const [far, tightest] = [d.v * dt, wheelbase / Math.tan(LOCK)];
    const own = d.pass?.lane ?? d.over ?? d.lane;
    const [aside, slant] = [d.aside ?? 0, d.slant ?? 0];
    const wanted = clamp(((d.dir * (d.lane - own) - aside) * 1.2) / tightest, -LOCK, LOCK);
    d.slant = slant + clamp(wanted - slant, -far / tightest, far / tightest);
    d.aside = aside + d.slant * far;
    const turned = wrapPi(heading + Math.atan(d.slant) - d.heading);
    d.heading += turned;
    if (far > 0.001) d.car.steer = damp(d.car.steer, clamp(Math.atan((wheelbase * turned) / far), -LOCK, LOCK), 8, dt);
    d.x = (front.x + rear.x) / 2 + Math.cos(heading) * d.aside;
    d.z = (front.z + rear.z) / 2 - Math.sin(heading) * d.aside;
    const h = d.car.model.half[2] * 0.7;
    const height = (x: number, z: number, s: number) =>
      road(id).elevated ? onRoad(id, s, 0).y : Math.min(groundY(x, z), onRoad(id, s, 0).y + 0.5);
    const [a, b] = [
      height(d.x + Math.sin(d.heading) * h, d.z + Math.cos(d.heading) * h, d.s + (d.dir * h) / STEP),
      height(d.x - Math.sin(d.heading) * h, d.z - Math.cos(d.heading) * h, d.s - (d.dir * h) / STEP),
    ];
    d.car.follow(d.x, (a + b) / 2, d.z, d.heading, -Math.atan2(a - b, h * 2), d.v);
  }
}
