import { init, World } from '@dimforge/rapier3d-compat';
import { Group, Mesh, MeshBasicNodeMaterial, Texture, Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { PLATE_COUNT, registration } from '../../src/actors/vehicles/registration';
import { VehicleLettering } from '../../src/actors/vehicles/vehicle-lettering';
import { type Kind, KINDS } from '../../src/actors/vehicles/vehicle-model-factory';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';

// Exercise the real dynamic geometry without requiring a browser canvas.
vi.mock('../../src/core/rendering/textures', () => ({ canvas: () => new Texture() }));
beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
});

const ORDINARY = /^(?!AM|LC|ZG|FU|FV|A[A-Z])[A-HJ-NPR-Z]{2} [1-9]\d{0,3}$/;
const FORMATS: Partial<Record<Kind, RegExp>> = {
  tram: /^[1-9]\d{0,2}$/,
  patrol: /^AM [1-9]\d{0,3}$/,
  ambulance: /^A [1-9]\d{0,2}$/,
  scooter: /^(?!AM|LC|ZG|FU|FV|A[A-Z])[A-HJ-NPR-Z]{2}\n[1-9]\d{0,3}$/,
};
it.each(KINDS.filter((kind) => kind !== 'bmw'))('assigns distinct Hong Kong numbers to the %s', (kind) => {
  const numbers = Array.from({ length: PLATE_COUNT }, (_, i) => registration(kind, i));
  expect(new Set(numbers).size).toBe(PLATE_COUNT);
  for (const n of numbers) expect(n).toMatch(FORMATS[kind] ?? ORDINARY);
});

it("gives the President's BMW the fixed personalized plate HKU1", () => {
  for (let i = 0; i < 4; i++) expect(registration('bmw', i)).toBe('HKU1');
});

it('withholds reserved official prefixes from civilian plates across all letter pairs', () => {
  for (let i = 0; i < 506; i++) expect(registration('sedan', i)).toMatch(ORDINARY);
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
  world.free();
});

it('letters a taxi and a scooter in one draw, and takes off what has gone', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const taxi = registry.spawn('taxi', 0, 0, 0, 0, false);
  const group = new Group();
  const batch = new VehicleLettering(group);
  const [mesh] = group.children;
  if (!(mesh instanceof Mesh)) throw new Error('No lettering batch');
  batch.add(taxi);
  batch.add(registry.spawn('scooter', 0, 0, 0, 0, false));
  batch.commit();
  expect(group.children).toHaveLength(1);
  expect(mesh.geometry.drawRange.count).toBe(10 * 6);
  const tint = mesh.geometry.getAttribute('color');
  expect(tint.getZ(0)).toBe(1);
  expect(tint.getZ(4)).toBeLessThan(0.05);
  const pos = mesh.geometry.getAttribute('position');
  expect(pos.getZ(0)).toBeGreaterThan(2.4);
  expect(pos.getZ(4)).toBeLessThan(-2.37);
  expect(pos.getZ(36)).toBeLessThan(-0.9);
  taxi.place(10, 0, 16, Math.PI / 2);
  registry.sync(0, new Vector3(10, 0, 16));
  batch.clear();
  batch.add(taxi);
  batch.commit();
  expect(mesh.geometry.drawRange.count).toBe(9 * 6);
  expect(pos.getX(0)).toBeGreaterThan(12.4);
  world.free();
});
