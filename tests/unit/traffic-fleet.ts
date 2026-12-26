import { init } from '@dimforge/rapier3d-compat';
import { vi } from 'vitest';

import * as catalogue from '../../src/actors/vehicles/vehicle-model-factory';
import { simplifierReady } from '../../src/core/geometry/lod';

/** Only the original vehicle meshes are shared. Each test makes a fresh simulation. */
export async function prepareFleet() {
  await Promise.all([init(), simplifierReady]);
  const build = catalogue.createVehicleModels;
  const meshes = build(true);
  vi.spyOn(catalogue, 'createVehicleModels').mockImplementation((lite) => (lite ? meshes : build(false)));
}
