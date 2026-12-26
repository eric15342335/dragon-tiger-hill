import { ColliderDesc, init, World } from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three/webgpu';
import { beforeAll, expect, it } from 'vitest';

import { landing } from '../../src/actors/people/vault';
import { EVERYTHING, GROUP, groups } from '../../src/core/physics';

beforeAll(() => init());

/** Flat ground, a railing a metre ahead, and whatever `behind` adds past it. */
function over(behind?: number, tall = false) {
  const world = new World({ x: 0, y: 0, z: 0 });
  const box = (hx: number, hy: number, hz: number, y: number, z: number, group: number) =>
    world.createCollider(
      ColliderDesc.cuboid(hx, hy, hz).setTranslation(0, y, z).setCollisionGroups(groups(group, EVERYTHING)),
    );
  box(20, 1, 20, -1, 0, GROUP.world);
  box(1, 1.3, 0.05, 0.9, 1, GROUP.prop);
  if (behind !== undefined) box(1, 0.6, 2, behind, 3.2, GROUP.vehicle);
  if (tall) box(1, 1.3, 0.05, 1.3, 1, GROUP.world);
  world.step();
  const to = landing(world, new Vector3(0, 0, 0), 0, 0.55, 0.3, 1.5);
  world.free();
  return to;
}

it('vaults a railing, but not into a vehicle parked behind it', () => {
  expect(over()?.z).toBeGreaterThan(1.3);
  expect(over(1.1)).toBeNull();
});

it('does not go through a thin wall taller than you', () => {
  expect(over(undefined, true)).toBeNull();
});
