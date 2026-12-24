/** Ambient traffic. Keeps left, queues, yields at junctions, and turns into real wreckage when you hit it. */
import type { PerspectiveCamera, Vector3 } from 'three/webgpu';

import { noticed } from '../../core/rendering/detail';
import { rng } from '../../core/rng';
import { clamp, damp, wrapPi } from '../../logic/math';
import { turns } from '../../logic/network';
import { groundY, openEnds, road, STEP } from '../../world/layout';
import { NET, onRoad } from './road-network';
import type { Vehicle } from './vehicle';
import type { Kind } from './vehicle-model-factory';
import { CAR_REACH, type VehicleRegistry, TRAM_REACH } from './vehicle-registry';

interface Driver {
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
}
const MIX: readonly Kind[] = ['taxi', 'taxi', 'taxi', 'sedan', 'sedan', 'minibus', 'minibus', 'van', 'bus', 'coupe'];
const LIMIT: Record<string, number> = { CRW: 15, DVR: 10, QRW: 10, PFL: 12, UD: 9, FLY: 13, WES: 8, CEN: 8 };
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
    if (this.drivers.some((o) => o.tram && o.dir !== d.dir && Math.abs(o.s - d.s) * STEP < 12)) return;
    d.dir = d.dir === 1 ? -1 : 1;
    d.lane = -d.lane;
    const p = onRoad('DVR', d.s, d.lane);
    [d.x, d.z, d.v] = [p.x, p.z, 0];
    d.heading = Math.atan2(p.tx * d.dir, p.tz * d.dir);
    d.car.place(p.x, p.y, p.z, d.heading);
  }

  private step(d: Driver, dt: number, focus: Vector3, player: Vehicle | null) {
    const [fx, fz] = [Math.sin(d.heading), Math.cos(d.heading)];
    const reach = 5 + d.v * 1.15 + d.car.model.half[2];
    let v = d.want;
    const avoid = (x: number, z: number, r: number) => {
      const [dx, dz] = [x - d.x, z - d.z];
      const along = dx * fx + dz * fz;
      if (along > 0.5 && along < reach + r && Math.abs(dx * fz - dz * fx) < 1.5 + d.car.model.half[0])
        v = Math.min(v, Math.max(0, (along - r - d.car.model.half[2] - 2) * 0.9));
    };
    for (const o of this.vehicleRegistry.all)
      if (o !== d.car && Math.abs(o.position.y - d.car.position.y) < 3)
        avoid(o.position.x, o.position.z, o.model.half[2]);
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
    d.v = Math.min(damp(d.v, v, v < d.v ? 4 : 0.9, dt), Math.max(0, left) / dt);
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
    // pursue a point a little way down the lane, like a driver does; this rounds every corner naturally
    const look = 3.4 + d.v * 0.42;
    const t = onRoad(id, d.s + (d.dir * look) / STEP, d.lane);
    const aim = Math.atan2(t.x - d.x, t.z - d.z);
    const turn = clamp(wrapPi(aim - d.heading), -1, 1);
    d.heading += turn * Math.min(1, dt * (1.2 + d.v * 0.32));
    d.car.steer = damp(d.car.steer, turn, 8, dt);
    d.x += Math.sin(d.heading) * d.v * dt;
    d.z += Math.cos(d.heading) * d.v * dt;
    const lane = onRoad(id, d.s, d.lane);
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
