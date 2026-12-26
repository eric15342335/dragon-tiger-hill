import { World } from '@dimforge/rapier3d-compat';
import { MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { Traffic } from '../../src/actors/vehicles/traffic';
import type { Kind } from '../../src/actors/vehicles/vehicle-model-factory';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import type * as Random from '../../src/core/rng';
import { prepareFleet } from './traffic-fleet';

/** Every list that something was picked from. */
const picked = vi.hoisted((): (readonly unknown[])[] => []);
vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
vi.mock('../../src/core/rng', async (load) => {
  const real = await load<typeof Random>();
  const rng = (seed: number) => {
    const r = real.rng(seed);
    const from = r.pick.bind(r);
    r.pick = <T>(items: readonly T[]) => {
      picked.push(items);
      return from(items);
    };
    return r;
  };
  return { ...real, rng };
});
beforeAll(prepareFleet);

it('draws traffic from mostly private cars, then taxis, with few minibuses, buses and scooters', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const traffic = new Traffic(registry, new PerspectiveCamera(), 8);
  for (let i = 0; i < 200; i++) traffic.update(1 / 60, new Vector3(0, 0, -200), null, 0);
  const mix = picked.find((list) => list.includes('taxi'));
  if (!mix) throw new Error('No traffic came');
  const share = (kind: Kind) => mix.filter((k) => k === kind).length;
  expect(mix).toHaveLength(12);
  expect((['taxi', 'sedan', 'minibus', 'van', 'bus', 'scooter'] as const).map(share)).toEqual([3, 4, 1, 2, 1, 1]);
  world.free();
});
