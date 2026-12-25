import { init, World } from '@dimforge/rapier3d-compat';
import { MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { onRoad } from '../../src/actors/vehicles/road-network';
import { Traffic } from '../../src/actors/vehicles/traffic';
import {
  TRAM_DWELL,
  TRAM_PLATFORM_REACH,
  TRAM_STOPS,
  nearTramPlatform,
  nextTramStop,
  tramPlatform,
  tramStopAt,
  tramTerminalS,
} from '../../src/actors/vehicles/tram-stops';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';
import { KERB, road, STEP } from '../../src/world/layout';
import { TRAM_PLATFORM_AHEAD } from '../../src/world/streets/tram-stops';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
});

it('finds the next stop strictly ahead in each direction', () => {
  expect(nextTramStop(0, 1)?.id).toBe('kennedy-town');
  expect(nextTramStop(17, 1)?.id).toBe('shek-tong-tsui');
  expect(nextTramStop(16.64, 1)?.id).toBe('kennedy-town');
  expect(nextTramStop(16.7, 1)?.id).toBe('shek-tong-tsui');
  expect(nextTramStop(459, 1)).toBeNull();
  expect(nextTramStop(458.6, 1)?.id).toBe('sheung-wan');

  expect(nextTramStop(100, -1)?.id).toBe('shek-tong-tsui');
  expect(nextTramStop(79, -1)?.id).toBe('kennedy-town');
  expect(nextTramStop(79.36, -1)?.id).toBe('shek-tong-tsui');
  expect(nextTramStop(79.3, -1)?.id).toBe('kennedy-town');
  expect(nextTramStop(17, -1)).toBeNull();
  expect(tramStopAt(253, 0.35)?.id).toBe('sai-ying-pun');
  expect(tramStopAt(253.4, 0.35)).toBeNull();
});

it('leaves the last berth room for a queued tram when a tram is turning at either terminal', () => {
  for (const [dir, id] of [
    [1, 'sheung-wan'],
    [-1, 'kennedy-town'],
  ] as const) {
    const end = TRAM_STOPS.find((stop) => stop.id === id);
    if (!end) throw new Error(`Missing ${id}`);
    // 8.2 m of tram plus the 2 m gap the traffic keeps at a standstill.
    expect(Math.abs(tramTerminalS(dir) - end.s) * STEP).toBeGreaterThanOrEqual(8.2 + 2);
  }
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

it('brakes at a berth, holds while someone waits there, then leaves after they board', () => {
  const world = new World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 0);
  const traffic = new Traffic(registry, camera, 0);
  const tram = traffic.drivers.find((d) => d.tram && d.dir === -1 && d.s === 170);
  if (!tram) throw new Error('Missing westbound tram');
  const stop = TRAM_STOPS.find((s) => s.id === 'sai-ying-pun');
  if (!stop) throw new Error('Missing Sai Ying Pun stop');

  // Bring this tram up to its approach to Sai Ying Pun, travelling west at its full line speed.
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
    next: { id: 'sai-ying-pun' },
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
  expect(dwell()?.stop.id).toBe('sai-ying-pun');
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
    at: { id: 'sai-ying-pun' },
    next: { id: 'shek-tong-tsui' },
    terminus: false,
    destination: { id: 'kennedy-town' },
  });

  // Stand on the westbound platform: the full dwell is held, and this tram is the boardable one.
  const platform = tramPlatform(stop, tram.dir);
  focus.set(platform.x, platform.y, platform.z);
  for (let i = 0; i < Math.ceil(TRAM_DWELL * 60) + 60; i++) tick();
  expect(dwell()?.left).toBe(TRAM_DWELL);
  expect(dwell()?.stop.id).toBe('sai-ying-pun');
  expect(tram.s).toBe(stop.s);
  expect(tram.v).toBe(0);
  const boarding = traffic.boardable(focus);
  expect(boarding?.car).toBe(tram.car);
  expect(boarding?.stop.id).toBe('sai-ying-pun');
  expect(boarding?.next?.id).toBe('shek-tong-tsui');
  expect(traffic.boardable(at(stop.s - 4))?.car).not.toBe(tram.car);

  // A player on board is a Vehicle, so the remaining dwell now runs down and the tram departs.
  for (let i = 0; i < 60; i++) tick(tram.car);
  expect(dwell()?.left).toBeCloseTo(TRAM_DWELL - 1, 3);
  let leaving = 0;
  while (dwell() && leaving < 330) {
    tick(tram.car);
    leaving++;
  }
  expect(dwell()).toBeNull();
  expect(leaving).toBeLessThanOrEqual(250);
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
    destination: { id: 'sheung-wan' },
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
  expect(traffic.tramStatus(tram.car)).toMatchObject({ at: null, next: { id: 'sai-ying-pun' }, terminus: false });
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
  const stop = TRAM_STOPS.find((s) => s.id === 'centre-street');
  if (!stop) throw new Error('Missing Centre Street stop');
  const saved = onRoad('DVR', stop.s, -1.5);
  const restored = traffic.restoreTram(saved, Math.PI / 2);
  if (!restored) throw new Error('No tram to restore');
  const driver = traffic.drivers.find((d) => d.car === restored);
  if (!driver) throw new Error('Restored car is not an ambient tram');
  expect(driver.s).toBe(stop.s);
  expect(driver.dir).toBe(1);
  expect(driver.lane).toBe(-1.5);
  expect(driver.v).toBe(0);
  expect(driver.dwell).toMatchObject({ stop: { id: 'centre-street' }, left: TRAM_DWELL });
  expect(traffic.tramStatus(restored)).toMatchObject({
    at: { id: 'centre-street' },
    next: { id: 'sheung-wan' },
    terminus: false,
    destination: { id: 'sheung-wan' },
  });
  const p = onRoad('DVR', stop.s, -1.5);
  expect(driver.x).toBeCloseTo(p.x, 5);
  expect(driver.z).toBeCloseTo(p.z, 5);
  expect(driver.car.position.x).toBeCloseTo(p.x, 5);
  expect(driver.car.position.z).toBeCloseTo(p.z, 5);
  world.free();
});
