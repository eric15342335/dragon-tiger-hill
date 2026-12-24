import { init, World } from '@dimforge/rapier3d-compat';
import { Group, Mesh, MeshBasicNodeMaterial, Texture, Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { PLATE_COUNT, registration } from '../../src/actors/vehicles/registration';
import { VehicleLettering } from '../../src/actors/vehicles/vehicle-lettering';
import { KINDS } from '../../src/actors/vehicles/vehicle-model-factory';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';

// Exercise the real dynamic geometry without requiring a browser canvas.
vi.mock('../../src/core/rendering/textures', () => ({ canvas: () => new Texture() }));
beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
});

it.each(KINDS)('assigns distinct Hong Kong numbers to the %s', (kind) => {
  const numbers = Array.from({ length: PLATE_COUNT }, (_, i) => registration(kind, i));
  expect(new Set(numbers).size).toBe(PLATE_COUNT);
  const format =
    kind === 'tram'
      ? /^[1-9]\d{0,2}$/
      : kind === 'patrol'
        ? /^AM [1-9]\d{0,3}$/
        : kind === 'scooter'
          ? /^[A-HJ-NPR-Z]{2}\n[1-9]\d{0,3}$/
          : /^(?!AM)[A-HJ-NPR-Z]{2} [1-9]\d{0,3}$/;
  for (const n of numbers) expect(n).toMatch(format);
});

it('recycles traffic without changing or duplicating a registration on the road', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const taxi = () => registry.spawn('taxi', 0, 0, 0, 0, false);
  const pinned = taxi();
  const original = pinned.plate;
  for (let i = 0; i < PLATE_COUNT * 2; i++) {
    const current = taxi();
    expect(current.plate).not.toBe(original);
    registry.remove(current);
  }
  expect(pinned.plate).toBe(original);

  const group = new Group();
  const batch = new VehicleLettering(group);
  const [mesh] = group.children;
  if (!(mesh instanceof Mesh)) throw new Error('No lettering batch');
  batch.add(pinned);
  batch.add(registry.spawn('scooter', 0, 0, 0, 0, false));
  batch.commit();
  expect(group.children).toHaveLength(1);
  expect(mesh.geometry.drawRange.count).toBe(7 * 6);
  const tint = mesh.geometry.getAttribute('color');
  expect(tint.getZ(0)).toBe(1);
  expect(tint.getZ(4)).toBeLessThan(0.05);
  const pos = mesh.geometry.getAttribute('position');
  expect(pos.getZ(0)).toBeGreaterThan(2.4);
  expect(pos.getZ(4)).toBeLessThan(-2.37);
  expect(pos.getZ(24)).toBeLessThan(-0.9);
  pinned.place(10, 0, 16, Math.PI / 2);
  registry.sync(0, new Vector3(10, 0, 16));
  batch.clear();
  batch.add(pinned);
  batch.commit();
  expect(mesh.geometry.drawRange.count).toBe(6 * 6);
  expect(pos.getX(0)).toBeGreaterThan(12.4);
  world.free();
});
