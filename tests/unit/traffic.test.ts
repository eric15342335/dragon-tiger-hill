import { init, World } from '@dimforge/rapier3d-compat';
import { MeshBasicNodeMaterial, PerspectiveCamera } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { NET, onRoad } from '../../src/actors/vehicles/road-network';
import { Traffic } from '../../src/actors/vehicles/traffic';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';
import { road } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
});

it('stops a car at the Centre Street steps and only recycles it out of sight', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  const traffic = new Traffic(registry, camera, 0);
  const last = road('THI').n - 1;
  const edge = NET.edges().find((e) => {
    const a = NET.getEdgeAttributes(e);
    return a.road === 'THI' && a.to === last;
  });
  if (!edge) throw new Error('Missing eastbound Third Street');
  const s = last - 6,
    lane = -2;
  const { x, y, z, tx, tz } = onRoad('THI', s, lane);
  const heading = Math.atan2(tx, tz);
  const car = registry.spawn('taxi', x, y, z, heading, false);
  traffic.drivers.push({ car, edge, s, dir: 1, lane, x, z, heading, v: 8, want: 9, tram: false, bell: 0 });
  camera.position.set(x - 115, y + 3, z - 44);
  camera.lookAt(car.position);
  for (let i = 0; i < 300; i++) {
    traffic.update(1 / 60, camera.position, null, 0);
    world.step();
    registry.sync(1 / 60, camera.position);
  }
  expect(registry.has(car)).toBe(true);
  expect(car.position.x).toBeGreaterThan(x + 5);
  expect(car.position.x).toBeLessThanOrEqual(road('THI').x[last]);
  expect(car.speed).toBeLessThan(0.1);
  camera.lookAt(x - 200, y, z - 44);
  traffic.update(1 / 60, camera.position, null, 0);
  expect(registry.has(car)).toBe(false);
  world.free();
});

it('keeps a tram in the world but clears its interior when it encloses the camera', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const tram = registry.spawn('tram', 0, 4, 0, 0, false);
  const eye = tram.position.clone();
  eye.y += tram.model.centre;
  registry.sync(1 / 60, eye);
  expect(tram.mesh.visible).toBe(false);
  expect(registry.has(tram)).toBe(true);
  eye.x += 4;
  registry.sync(1 / 60, eye);
  expect(tram.mesh.visible).toBe(true);
  world.free();
});
