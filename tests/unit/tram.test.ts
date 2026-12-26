import { init, World } from '@dimforge/rapier3d-compat';
import { MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { onRoad } from '../../src/actors/vehicles/road-network';
import { Traffic } from '../../src/actors/vehicles/traffic';
import {
  TRAM_DWELL,
  TRAM_HOLD,
  TRAM_PLATFORM_REACH,
  TRAM_STOPS,
  nearTramPlatform,
  nextTramStop,
  tramPlatform,
  tramStopAt,
  tramTerminalS,
} from '../../src/actors/vehicles/tram-stops';
import * as catalogue from '../../src/actors/vehicles/vehicle-model-factory';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';
import { tramSpeed } from '../../src/logic/tram';
import { KERB, road, STEP } from '../../src/world/layout';
import { TRAM_PLATFORM_AHEAD } from '../../src/world/streets/tram-stops';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
  // The same read-only meshes serve every tram. Keep separate bodies and
  // traffic worlds per case without simplifying an entire fleet each time.
  const build = catalogue.createVehicleModels;
  const meshes = build(true);
  vi.spyOn(catalogue, 'createVehicleModels').mockImplementation((lite) => (lite ? meshes : build(false)));
});

it('finds the next stop strictly ahead in each direction', () => {
  expect(nextTramStop(0, 1)?.id).toBe('kennedy-town');
  expect(nextTramStop(17, 1)?.id).toBe('whitty-street-depot');
  expect(nextTramStop(16.64, 1)?.id).toBe('kennedy-town');
  expect(nextTramStop(16.7, 1)?.id).toBe('whitty-street-depot');
  expect(nextTramStop(459, 1)).toBeNull();
  expect(nextTramStop(458.6, 1)?.id).toBe('western-market');

  expect(nextTramStop(100, -1)?.id).toBe('whitty-street-depot');
  expect(nextTramStop(79, -1)?.id).toBe('kennedy-town');
  expect(nextTramStop(79.36, -1)?.id).toBe('whitty-street-depot');
  expect(nextTramStop(79.3, -1)?.id).toBe('kennedy-town');
  expect(nextTramStop(17, -1)).toBeNull();
  expect(tramStopAt(253, 0.35)?.id).toBe('water-street');
  expect(tramStopAt(253.4, 0.35)).toBeNull();
});

it('puts each platform on the stopping side, outside shelter collisions', () => {
  const r = road('DVR');
  for (const stop of TRAM_STOPS) {
    for (const dir of [1, -1] as const) {
      const p = tramPlatform(stop, dir);
      const centre = onRoad('DVR', stop.s + (stop.along ?? TRAM_PLATFORM_AHEAD), 0);
      expect(p.z < centre.z).toBe(dir > 0);
      expect(p.y).toBeCloseTo(centre.y + KERB, 5);
      expect(Math.hypot(p.x - centre.x, p.z - centre.z)).toBeCloseTo(r.hw + 0.92, 3);
      expect(nearTramPlatform(p, stop, dir)).toBe(true);
      expect(nearTramPlatform(p, stop, dir, 0.2)).toBe(true);
      expect(nearTramPlatform({ x: p.x + TRAM_PLATFORM_REACH + 0.01, y: p.y, z: p.z }, stop, dir)).toBe(false);
      expect(nearTramPlatform({ x: p.x + 0.3, y: p.y, z: p.z }, stop, dir, 0.2)).toBe(false);
      expect(nearTramPlatform(tramPlatform(stop, dir > 0 ? -1 : 1), stop, dir)).toBe(false);
    }
  }
});

it('brakes at a berth, holds its doors for someone there, but not for ever', () => {
  const world = new World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 0);
  const traffic = new Traffic(registry, camera, 0);
  const tram = traffic.drivers.find((d) => d.tram && d.dir === -1 && d.s === 170);
  if (!tram) throw new Error('Missing westbound tram');
  const stop = TRAM_STOPS.find((s) => s.id === 'water-street');
  if (!stop) throw new Error('Missing Water Street stop');

  // Bring this tram up to its approach to Water Street, travelling west at its full line speed.
  tram.s = 270;
  tram.v = tram.want = 7.5;
  tram.dwell = null;
  tram.pass = null;
  tram.waited = 0;
  tram.bell = 999;
  const at = (s: number) => onRoad('DVR', s, tram.lane);
  const place = (s: number) => {
    const p = at(s);
    tram.x = p.x;
    tram.z = p.z;
    tram.heading = Math.atan2(p.tx * tram.dir, p.tz * tram.dir);
    tram.car.place(p.x, p.y, p.z, tram.heading);
  };
  place(tram.s);
  const rings: Vector3[] = [];
  traffic.onBell = (where) => rings.push(where.clone());
  // Nobody is standing near the route until the tram is at its berth.
  const focus = new Vector3(0, 0, 0);
  const tick = (aboard: typeof tram.car | null = null) => {
    traffic.update(1 / 60, focus, aboard, 0);
    world.step();
    registry.sync(1 / 60, camera.position);
  };

  expect(traffic.tramStatus(tram.car)).toMatchObject({
    at: null,
    next: { id: 'water-street' },
    terminus: false,
    destination: { id: 'kennedy-town' },
  });
  const dwell = () => tram.dwell;
  const speeds: number[] = [];
  let ticks = 0;
  while (!dwell() && ticks < 900) {
    tick();
    speeds.push(tram.v);
    ticks++;
  }
  expect(dwell(), `did not berth in ${ticks} ticks`).not.toBeNull();
  expect(tram.s).toBe(stop.s);
  expect(tram.v).toBe(0);
  expect(tram.car.speed).toBe(0);
  expect(dwell()?.stop.id).toBe('water-street');
  expect(dwell()?.left).toBe(TRAM_DWELL);
  expect(speeds.every((v) => v >= 0 && v <= tram.want)).toBe(true);
  const slowing = speeds.findIndex((v) => v < tram.want - 0.1);
  expect(slowing).toBeGreaterThan(0);
  expect(speeds.slice(slowing).every((v, i, list) => i === 0 || v <= list[i - 1] + 1e-6)).toBe(true);
  expect(Math.min(...speeds.slice(-30))).toBeLessThan(1);
  expect(rings.some((where) => where.distanceTo(tram.car.position) < 2)).toBe(true);
  expect(tram.bell).toBeGreaterThan(0);
  expect(tram.bell).toBeLessThanOrEqual(24);
  expect(traffic.tramStatus(tram.car)).toMatchObject({
    at: { id: 'water-street' },
    next: { id: 'whitty-street-depot' },
    terminus: false,
    destination: { id: 'kennedy-town' },
  });

  // Stand on the westbound platform: the doors are held, and this tram is the boardable one.
  const platform = tramPlatform(stop, tram.dir);
  focus.set(platform.x, platform.y, platform.z);
  for (let i = 0; i < (TRAM_DWELL + TRAM_HOLD - 1) * 60; i++) tick();
  expect(dwell()?.stop.id).toBe('water-street');
  expect(tram.s).toBe(stop.s);
  expect(tram.v).toBe(0);
  const boarding = traffic.boardable(focus);
  expect(boarding?.car).toBe(tram.car);
  expect(boarding?.stop.id).toBe('water-street');
  expect(boarding?.next?.id).toBe('whitty-street-depot');
  expect(traffic.boardable(at(stop.s - 4))?.car).not.toBe(tram.car);

  // Somebody who just stands there cannot keep the line waiting, and once they are aboard it goes at once.
  for (let i = 0; i < 90; i++) tick();
  expect(dwell()).toBeNull();
  tram.dwell = { stop, left: -1 };
  tick(tram.car);
  expect(dwell()).toBeNull();
  for (let i = 0; i < 120; i++) tick(tram.car);
  expect(tram.s).toBeLessThan(stop.s - 0.5);
  expect(tram.v).toBeGreaterThan(0.5);
  expect(traffic.boardable(focus)).toBeNull();

  // Reload puts an ambient tram back on the nearest track sample at rest, clear of any berth.
  const restored = traffic.restoreTram(tram.car.position, -Math.PI / 2);
  expect(restored).toBe(tram.car);
  expect(tram.dwell).toBeNull();
  expect(tram.v).toBe(0);
  expect(tram.dir).toBe(-1);
  expect(tram.lane).toBe(1.5);
  const expected = onRoad('DVR', tram.s, tram.lane);
  expect(tram.x).toBeCloseTo(expected.x, 5);
  expect(tram.z).toBeCloseTo(expected.z, 5);
  expect(tram.heading).toBeCloseTo(Math.atan2(expected.tx * tram.dir, expected.tz * tram.dir), 5);
  expect(tram.s * STEP).toBeGreaterThanOrEqual(tramTerminalS(-1) * STEP);
  expect(tram.s * STEP).toBeLessThanOrEqual(tramTerminalS(1) * STEP);
  world.free();
});

it('reports a tram resting at the end of the line as a terminus', () => {
  const world = new World({ x: 0, y: -9.81, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 0);
  const traffic = new Traffic(registry, camera, 0);
  const tram = traffic.drivers.find((d) => d.tram && d.dir === 1 && d.s === 250);
  if (!tram) throw new Error('Missing eastbound tram');
  tram.s = tramTerminalS(1);
  tram.v = 0;
  tram.dwell = null;
  const p = onRoad('DVR', tram.s, tram.lane);
  tram.x = p.x;
  tram.z = p.z;
  tram.heading = Math.atan2(p.tx * tram.dir, p.tz * tram.dir);
  tram.car.place(p.x, p.y, p.z, tram.heading);
  expect(traffic.tramStatus(tram.car)).toMatchObject({
    at: null,
    next: null,
    terminus: true,
    destination: { id: 'western-market' },
  });
  world.free();
});

it('lets a person board a stopped tram away from a berth and restores a saved tram on the right rail', () => {
  const world = new World({ x: 0, y: -9.81, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 0);
  const traffic = new Traffic(registry, camera, 0);
  const tram = traffic.drivers.find((d) => d.tram && d.dir === -1 && d.s === 170);
  if (!tram) throw new Error('Missing westbound tram');
  tram.s = 320;
  tram.v = 0;
  tram.dwell = null;
  tram.bell = 999;
  const parked = onRoad('DVR', tram.s, tram.lane);
  tram.x = parked.x;
  tram.z = parked.z;
  tram.heading = Math.atan2(parked.tx * tram.dir, parked.tz * tram.dir);
  tram.car.place(parked.x, parked.y, parked.z, tram.heading);
  registry.sync(0, camera.position);
  const f = tram.car.forward;
  const side = tram.car.model.half[0] + 1;
  const beside = {
    x: tram.car.position.x + f.z * side,
    y: tram.car.position.y,
    z: tram.car.position.z - f.x * side,
  };
  const withoutStop = nextTramStop(tram.s, tram.dir);
  expect(traffic.boardable(beside)).toMatchObject({
    car: tram.car,
    stop: { id: withoutStop?.id },
    next: { id: withoutStop?.id },
  });
  expect(traffic.tramStatus(tram.car)).toMatchObject({ at: null, next: { id: 'water-street' }, terminus: false });
  tram.car.speed = 1.2;
  expect(traffic.boardable(beside)).toBeNull();
  tram.car.speed = 0;
  const farther = side + 0.75;
  expect(
    traffic.boardable({ x: tram.car.position.x + f.z * farther, y: beside.y, z: tram.car.position.z - f.x * farther }),
  ).toBeNull();

  const restored = traffic.restoreTram(tram.car.position, Math.PI / 2);
  if (!restored) throw new Error('No eastbound tram to restore');
  const rider = traffic.drivers.find((d) => d.car === restored);
  if (!rider) throw new Error('Restored car is not an ambient tram');
  // The nearest tram was the westbound one at the same berth; restoring eastbound must take the eastbound service.
  expect(restored).not.toBe(tram.car);
  expect(rider.dir).toBe(1);
  expect(rider.lane).toBe(-1.5);
  expect(rider.s).toBe(320);
  expect(rider.v).toBe(0);
  expect(rider.car.speed).toBe(0);
  expect(rider.dwell).toBeNull();
  const expected = onRoad('DVR', rider.s, rider.lane);
  expect(rider.x).toBeCloseTo(expected.x, 5);
  expect(rider.z).toBeCloseTo(expected.z, 5);
  expect(rider.heading).toBeCloseTo(Math.atan2(expected.tx * rider.dir, expected.tz * rider.dir), 5);
  // and the westbound tram whose track point was saved is left alone, still going west.
  expect(tram.dir).toBe(-1);
  expect(tram.lane).toBe(1.5);
  expect(tram.s).toBe(320);
  world.free();
});

it('restores a tram saved at a berth with its dwell and stop status intact', () => {
  const world = new World({ x: 0, y: -9.81, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 0);
  const traffic = new Traffic(registry, camera, 0);
  const stop = TRAM_STOPS.find((s) => s.id === 'western-street');
  if (!stop) throw new Error('Missing Western Street stop');
  const saved = onRoad('DVR', stop.s, -1.5);
  const restored = traffic.restoreTram(saved, Math.PI / 2);
  if (!restored) throw new Error('No tram to restore');
  const driver = traffic.drivers.find((d) => d.car === restored);
  if (!driver) throw new Error('Restored car is not an ambient tram');
  expect(driver.s).toBe(stop.s);
  expect(driver.dir).toBe(1);
  expect(driver.lane).toBe(-1.5);
  expect(driver.v).toBe(0);
  expect(driver.dwell).toMatchObject({ stop: { id: 'western-street' }, left: TRAM_DWELL });
  expect(traffic.tramStatus(restored)).toMatchObject({
    at: { id: 'western-street' },
    next: { id: 'western-market' },
    terminus: false,
    destination: { id: 'western-market' },
  });
  const p = onRoad('DVR', stop.s, -1.5);
  expect(driver.x).toBeCloseTo(p.x, 5);
  expect(driver.z).toBeCloseTo(p.z, 5);
  // Rapier stores translations in single precision. Compare the exact representable point.
  expect(driver.car.position.x).toBe(Math.fround(p.x));
  expect(driver.car.position.z).toBe(Math.fround(p.z));
  world.free();
});

it('keeps the trams going with somebody idle at the end of the line, looking down it', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 10;
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  const { x, y, z } = tramPlatform(TRAM_STOPS[TRAM_STOPS.length - 1], 1);
  camera.position.set(x, y + 3, z);
  camera.lookAt(x - 50, y, z);
  const traffic = new Traffic(registry, camera, 0);
  const still = new Map<object, number>();
  let longest = 0;
  for (let i = 0; i < 10 * 240; i++) {
    traffic.update(1 / 10, new Vector3(x, y, z), null, 0);
    world.step();
    registry.sync(1 / 10, camera.position);
    for (const d of traffic.drivers) {
      still.set(d, d.v < 0.2 ? (still.get(d) ?? 0) + 1 / 10 : 0);
      longest = Math.max(longest, still.get(d) ?? 0);
    }
  }
  expect(longest).toBeLessThan(40);
  world.free();
});

/** Holds the lever of a tram for some seconds. */
const run = (v: number, lever: number, seconds: number, room = Infinity) => {
  let gone = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    v = tramSpeed(v, lever, 13, room - gone, 1 / 60);
    gone += v / 60;
  }
  return { v, gone };
};
it('pulls away slowly, needs room to stop, and never runs past the end of it', () => {
  expect(run(0, 1, 2).v).toBeLessThan(7.5);
  expect(run(0, 1, 8).v).toBeGreaterThan(11);
  expect(run(0, 1, 60).v).toBeLessThanOrEqual(13);
  const braked = run(12, -1, 10);
  expect(braked.v).toBe(0);
  expect(braked.gone).toBeGreaterThan(18);
  expect(braked.gone).toBeLessThan(30);
  // with nobody at the lever it rolls out
  expect(run(12, 0, 5).v).toBeGreaterThan(5);
  expect(run(12, 0, 20).v).toBe(0);
  const end = run(12, 1, 60, 30);
  expect(end.gone).toBeCloseTo(30, 1);
  expect(end.gone).toBeLessThanOrEqual(30.001);
});

it('drives a taken tram up to the one in front, on to the end of the line, and back into service unseen', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 20;
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 5000);
  const traffic = new Traffic(registry, camera, 0);
  const [mine, front] = [60, 250].map((s) => {
    const d = traffic.drivers.find((o) => o.s === s);
    if (!d) throw new Error(`No tram at ${s}`);
    return d;
  });
  front.dwell = { stop: TRAM_STOPS[2], left: 60 };
  traffic.take(mine.car);
  expect(traffic.drivers).toHaveLength(3);
  const focus = new Vector3(0, 0, 0);
  const lever = new Map([[mine.car, { throttle: 1, steer: 0, handbrake: false }]]);
  let closest = Infinity;
  let top = 0;
  const go = (seconds: number, player: typeof mine.car | null) => {
    for (let i = 0; i < seconds * 20; i++) {
      traffic.update(1 / 20, focus, player, 0, player ? lever : undefined);
      registry.step(1 / 20, 0, player ? lever : new Map());
      world.step();
      registry.sync(1 / 20, camera.position);
      top = Math.max(top, mine.v);
      if (front.dir === mine.dir) closest = Math.min(closest, (front.s - mine.s) * STEP);
    }
  };
  go(50, mine.car);
  expect(top).toBeGreaterThan(11);
  expect(mine.v).toBe(0);
  expect(closest).toBeGreaterThan(mine.car.model.half[2] * 2);
  expect(mine.car.simulated || front.car.simulated).toBe(false);
  // the one in front goes on, turns round at the end, and lets it through
  go(200, mine.car);
  expect(closest).toBeGreaterThan(mine.car.model.half[2] * 2);
  expect(mine.s).toBeCloseTo(tramTerminalS(1), 1);
  expect(traffic.tramStatus(mine.car)).toMatchObject({ terminus: true });
  // left there out of sight
  mine.car.occupied = false;
  go(1, null);
  expect(traffic.drivers).toContain(mine);
  expect(mine.car.occupied).toBe(true);
  world.free();
});

it('shoves a car off the rails, and stops at one that cannot give way', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 60;
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  const traffic = new Traffic(registry, camera, 0);
  const tram = traffic.drivers.find((d) => d.s === 60);
  if (!tram) throw new Error('No tram');
  traffic.take(tram.car);
  const lever = new Map([[tram.car, { throttle: 1, steer: 0, handbrake: false }]]);
  let felt = 0;
  const go = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      traffic.update(1 / 60, tram.car.position, tram.car, 0, lever);
      registry.step(1 / 60, 0, lever);
      world.step();
      registry.sync(1 / 60, camera.position);
      felt = Math.max(felt, tram.car.impact);
    }
  };
  const p = onRoad('DVR', 90, tram.lane);
  const car = registry.spawn('sedan', p.x, p.y, p.z, tram.heading, true);
  const from = car.position.clone();
  go(12);
  expect(felt).toBeGreaterThan(2.4);
  expect(car.position.distanceTo(from)).toBeGreaterThan(5);
  expect(tram.s).toBeGreaterThan(90);
  // as if walls held this one
  const q = onRoad('DVR', tram.s + 25, tram.lane);
  registry.remove(car);
  const wall = registry.spawn('van', q.x, q.y, q.z, tram.heading, true);
  wall.body.lockTranslations(true, true);
  wall.body.lockRotations(true, true);
  go(12);
  expect(tram.v).toBeLessThan(0.1);
  expect(tram.car.position.distanceTo(wall.position)).toBeGreaterThan(4);
  world.free();
});
