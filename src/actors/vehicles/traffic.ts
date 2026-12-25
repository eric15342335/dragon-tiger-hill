/** Ambient traffic. Keeps left, queues, yields at junctions, and turns into real wreckage when you hit it. */
import type { PerspectiveCamera, Vector3 } from 'three/webgpu';

import { noticed } from '../../core/rendering/detail';
import { rng } from '../../core/rng';
import { heard, pullOver } from '../../logic/horn';
import { clamp, damp, wrapPi } from '../../logic/math';
import { turns } from '../../logic/network';
import { groundY, openEnds, road, STEP } from '../../world/layout';
import { NET, onRoad } from './road-network';
import {
  TRAM_DWELL,
  TRAM_STOPS,
  nearTramPlatform,
  nextTramStop,
  tramPlatform,
  tramStopAt,
  type TramStop,
} from './tram-stops';
import type { Vehicle } from './vehicle';
import type { Kind } from './vehicle-model-factory';
import { CAR_REACH, type VehicleRegistry, TRAM_REACH } from './vehicle-registry';

export interface Driver {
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
  /** Seconds spent standing behind a vehicle. */
  waited?: number;
  /** The way round a vehicle that will not move: which lane, past which sample, and what is being passed. */
  pass?: { lane: number; end: number; car: Vehicle } | null;
  /** Seconds left of being hooted at, and the lane pulled into for it, if there was room. */
  urged?: number;
  over?: number | null;
  /** A tram standing at its berth, with the seconds left before it leaves. */
  dwell?: { stop: TramStop; left: number } | null;
}
const MIX: readonly Kind[] = ['taxi', 'taxi', 'taxi', 'sedan', 'sedan', 'minibus', 'minibus', 'van', 'bus', 'coupe'];
const LIMIT: Record<string, number> = { CRW: 15, DVR: 10, QRW: 10, PFL: 12, UD: 9, FLY: 13, WES: 8, CEN: 8 };
/** Comfortable deceleration for a tram running up to its stop, in m/s². */
const TRAM_BRAKE = 2;
/** Samples either side of a berth within which a tram must not turn in place. */
const BERTH_REACH = 1;
const open = (id: string) => id !== 'HAT' && id !== 'EGD';
/** Streets that leave the map end at a barrier. */
const leadsOut = (edge: string) => !NET.getNodeAttribute(NET.target(edge), 'open');

/** An open junction can still be a dead end for vehicles, as at the Centre Street steps. */
function options(edges: string[]) {
  const through = edges.filter((e) => !leadsOut(e));
  return through.length ? through : edges;
}
const exits = Object.fromEntries(
  NET.edges().map((edge) => {
    const onward = turns(NET, edge, open);
    const buses = onward.filter((e) => !['WES', 'CEN', 'THI'].includes(NET.getEdgeAttribute(e, 'road')));
    return [edge, { car: options(onward), bus: options(buses) }] as const;
  }),
);

export class Traffic {
  readonly drivers: Driver[] = [];
  /** Fires when a tram rings its bell near the player. */
  onBell: (at: Vector3) => void = () => undefined;
  private readonly r = rng(7);
  private readonly edges = NET.edges().filter((e) => open(NET.getEdgeAttribute(e, 'road')) && !leadsOut(e));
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
    const d = this.drivers.find((o) => o.tram && o.car === car);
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
    const [first, last] = openEnds(r);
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
  private spawn(focus: Vector3, near: number) {
    const edge = this.r.pick(this.edges);
    const a = NET.getEdgeAttributes(edge);
    const s = this.r.range(a.from, a.to);
    const dir = a.to > a.from ? 1 : -1;
    const q = road(a.road);
    const lane = -dir * (a.road === 'DVR' ? 5.7 : q.lanes === 4 ? this.r.pick([0.27, 0.74]) * q.hw : q.hw * 0.48);
    const p = onRoad(a.road, s, q.elevated ? -Math.abs(lane) : lane);
    const d = Math.hypot(p.x - focus.x, p.z - focus.z);
    if (d < near || d > CAR_REACH || this.seen(p) || this.drivers.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 14))
      return;
    const kind = this.r.pick(MIX);
    if (kind === 'bus' && ['WES', 'CEN', 'THI', 'HIL', 'WAT', 'UD'].includes(a.road)) return;
    const heading = Math.atan2(p.tx * dir, p.tz * dir);
    const car = this.vehicleRegistry.spawn(kind, p.x, p.y, p.z, heading, false);
    car.occupied = true;
    this.drivers.push({
      car,
      edge,
      s,
      dir,
      lane,
      x: p.x,
      z: p.z,
      heading,
      v: 6,
      want: LIMIT[a.road] ?? 9,
      tram: false,
      bell: 0,
    });
  }

  update(dt: number, focus: Vector3, player: Vehicle | null, storm: number) {
    this.timer -= dt;
    const count = Math.round(this.max * (1 - storm * 0.55));
    if (this.timer <= 0) {
      this.timer = 0.12;
      this.tidy(focus, player);
      for (let i = 0; i < 6 && this.drivers.length - 4 < count; i++) this.spawn(focus, 60);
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
  }

  /** Space to brake before a barrier or a junction with no permitted turns. */
  private runway(d: Driver) {
    if (!d.tram) {
      const stop = NET.getEdgeAttribute(d.edge, 'to');
      const setback = leadsOut(d.edge) ? 0 : d.car.model.half[2] + 1;
      return (stop - d.s) * d.dir * STEP - setback;
    }
    const [first, last] = openEnds(road('DVR'));
    return (d.dir > 0 ? last - d.s : d.s - first) * STEP;
  }
  /** Sends a tram that has reached the end of the line back on the other track. Only for when nobody is looking. */
  private turnTram(d: Driver) {
    if (d.dwell || tramStopAt(d.s, BERTH_REACH) !== null) return;
    if (this.drivers.some((o) => o.tram && o.dir !== d.dir && Math.abs(o.s - d.s) * STEP < 12)) return;
    d.dir = d.dir === 1 ? -1 : 1;
    d.lane = -d.lane;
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
      // A tram waits longer while somebody is on foot at its platform, and leaves once they are aboard.
      const last = d.dir > 0 ? TRAM_STOPS.at(-1) : TRAM_STOPS[0];
      const terminalBusy =
        d.dwell.stop === last &&
        this.drivers.some((o) => o !== d && o.tram && o.dir === d.dir && (o.s - d.s) * d.dir > 0.4);
      if (!terminalBusy && (player || !nearTramPlatform(focus, d.dwell.stop, d.dir))) d.dwell.left -= dt;
      d.v = 0;
      d.car.steer = damp(d.car.steer, 0, 8, dt);
      if (d.dwell.left <= 0) d.dwell = null;
      this.followOnRoad(d, 'DVR', dt);
      return;
    }
    const [fx, fz] = [Math.sin(d.heading), Math.cos(d.heading)];
    const reach = 5 + d.v * 1.15 + d.car.model.half[2];
    d.urged = Math.max(0, (d.urged ?? 0) - dt);
    if (!d.urged) d.over = null;
    // out of the way slowly enough to be passed, or briskly on if there is nowhere to pull in
    let v = d.over ? Math.min(d.want, 3) : d.urged ? d.want * 1.35 : d.want;
    let blocker: Vehicle | undefined;
    const avoid = (x: number, z: number, r: number, gap = 2, car?: Vehicle) => {
      const [dx, dz] = [x - d.x, z - d.z];
      const along = dx * fx + dz * fz;
      if (along > 0.5 && along < reach + r && Math.abs(dx * fz - dz * fx) < 1.5 + d.car.model.half[0]) {
        const most = Math.max(0, (along - r - d.car.model.half[2] - gap) * 0.9);
        if (most < v) [v, blocker] = [most, car];
      }
    };
    for (const o of this.vehicleRegistry.all)
      if (o !== d.car && o !== d.pass?.car && Math.abs(o.position.y - d.car.position.y) < 3)
        // room to steer out, behind something that may never move
        avoid(o.position.x, o.position.z, o.model.half[2], this.driving(o) ? 2 : 4.5, o);
    if (d.pass) v = Math.min(v, 4);
    if (!player && Math.abs(focus.y - d.car.position.y) < 3) avoid(focus.x, focus.z, 0.6);
    const next = d.tram ? [] : exits[d.edge][d.car.kind === 'bus' ? 'bus' : 'car'];
    const left = next.length ? Infinity : this.runway(d);
    v = Math.min(v, Math.max(0, left * 0.9));
    if (left < 2 && !this.seen(d.car.position, d.tram ? TRAM_REACH : undefined)) {
      if (d.tram) this.turnTram(d);
      else {
        this.vehicleRegistry.remove(d.car);
        this.drivers.splice(this.drivers.indexOf(d), 1);
        return;
      }
    }
    d.waited = blocker && d.v < 0.5 ? (d.waited ?? 0) + dt : 0;
    if (blocker && d.waited > 4 && !d.tram && !this.driving(blocker)) d.pass = this.wayRound(d, blocker);
    if (d.waited > 15 && !this.seen(d.car.position, d.tram ? TRAM_REACH : undefined)) {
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
    d.v = Math.min(damp(d.v, v, v < d.v ? 4 : 0.9, dt), Math.max(0, left) / dt);
    if (d.tram && stop && (toStop <= 0.04 || (d.v * dt) / STEP >= toStop)) {
      this.berth(d, stop, dt);
      return;
    }
    d.s += (d.dir * d.v * dt) / STEP;
    let id = 'DVR';
    if (d.tram) {
      d.bell -= dt;
      if (d.bell < 0) {
        d.bell = this.r.range(9, 24);
        this.onBell(d.car.position);
      }
    } else {
      const a = NET.getEdgeAttributes(d.edge);
      id = a.road;
      if (next.length && (a.to - d.s) * d.dir <= 0) {
        d.edge = this.r.pick(next);
        d.pass = null;
        d.over = null;
        const b = NET.getEdgeAttributes(d.edge);
        id = b.road;
        d.s = b.from;
        d.dir = b.to > b.from ? 1 : -1;
        const q = road(id);
        d.lane = -d.dir * (id === 'DVR' ? 5.7 : q.lanes === 4 ? 0.74 * q.hw : q.hw * 0.48);
        if (q.elevated) d.lane = -Math.abs(d.lane);
        d.want = LIMIT[id] ?? 9;
      }
    }
    if (d.pass && (d.s - d.pass.end) * d.dir > 0) d.pass = null;
    this.followOnRoad(d, id, dt);
  }

  /** Points a vehicle along its lane, pitching it to the pavement under its nose and tail. */
  private followOnRoad(d: Driver, id: string, dt: number) {
    const own = d.pass?.lane ?? d.over ?? d.lane;
    // pursue a point a little way down the lane, like a driver does; this rounds every corner naturally
    const look = 3.4 + d.v * 0.42;
    const t = onRoad(id, d.s + (d.dir * look) / STEP, own);
    const aim = Math.atan2(t.x - d.x, t.z - d.z);
    const turn = clamp(wrapPi(aim - d.heading), -1, 1);
    d.heading += turn * Math.min(1, dt * (1.2 + d.v * 0.32));
    d.car.steer = damp(d.car.steer, turn, 8, dt);
    d.x += Math.sin(d.heading) * d.v * dt;
    d.z += Math.cos(d.heading) * d.v * dt;
    const lane = onRoad(id, d.s, own);
    d.x = damp(d.x, lane.x, 0.7, dt);
    d.z = damp(d.z, lane.z, 0.7, dt);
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
