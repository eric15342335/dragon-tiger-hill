import { init, World } from '@dimforge/rapier3d-compat';
import { MeshBVH } from 'three-mesh-bvh';
import { type BufferGeometry, MeshBasicNodeMaterial, Triangle, Vector3 } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';

import { createVehicleModels, type Kind, KINDS } from '../../src/actors/vehicles/vehicle-model-factory';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';
import { REACH } from '../../src/logic/governor';

const triangles = (g: BufferGeometry) => (g.index?.count ?? 0) / 3;
const corners = (g: BufferGeometry, name: 'position' | 'normal', t: number) =>
  [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(g.getAttribute(name), g.index?.getX(t * 3 + k) ?? 0));
/** The value that `share` of the surface stays below. */
const below = (seen: { value: number; area: number }[], share: number) => {
  let left = seen.reduce((sum, s) => sum + s.area, 0) * share;
  return seen.toSorted((a, b) => a.value - b.value).find((s) => (left -= s.area) <= 0)?.value ?? 0;
};

/** Goes over the full body and reports how far the lighter one is, in metres, and how much its shading turns, in degrees. */
function damage(full: BufferGeometry, light: BufferGeometry) {
  const own = light.clone();
  const bvh = new MeshBVH(own);
  const drift: { value: number; area: number }[] = [];
  const bend: typeof drift = [];
  for (let t = 0; t < triangles(full); t += 7) {
    const [a, b, c] = corners(full, 'position', t);
    const area = new Triangle(a, b, c).getArea();
    const hit = bvh.closestPointToPoint(a.clone().add(b).add(c).divideScalar(3));
    if (!hit) continue;
    drift.push({ value: hit.distance, area });
    const [p, q, r] = corners(own, 'position', hit.faceIndex);
    const [n, m, o] = corners(own, 'normal', hit.faceIndex);
    const shade = Triangle.getInterpolation(hit.point, p, q, r, n, m, o, new Vector3());
    if (!shade) continue;
    const [x, y, z] = corners(full, 'normal', t);
    // thin panels have two sides in the same place, and either may be the nearest
    const turn = Math.abs(shade.normalize().dot(x.add(y).add(z).normalize()));
    bend.push({ value: (Math.acos(Math.min(1, turn)) * 180) / Math.PI, area });
  }
  return { drift: below(drift, 0.95), bend: below(bend, 0.5) };
}

let near: ReturnType<typeof createVehicleModels>;
let phone: ReturnType<typeof createVehicleModels>;
let vehicleRegistry: VehicleRegistry;
beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
  near = createVehicleModels(false);
  phone = createVehicleModels(true);
  vehicleRegistry = new VehicleRegistry(new World({ x: 0, y: 0, z: 0 }), new MeshBasicNodeMaterial(), false);
}, 60_000);

describe('a car with fewer triangles', () => {
  // a cow has a body of its own instead of a model
  it.each(KINDS.filter((kind) => kind !== 'cow'))('keeps the shape and the shading of the %s', (kind: Kind) => {
    const { geometry, shut = geometry, far } = near[kind];
    // from far away nobody can see in, so what is inside may go
    for (const [full, light] of [
      [geometry, phone[kind].geometry],
      [shut, far],
    ]) {
      const { drift, bend } = damage(full, light);
      expect(drift).toBeLessThan(0.02);
      expect(bend).toBeLessThan(8);
      expect(triangles(light)).toBeLessThanOrEqual(16_000);
    }
  });

  it.each(['taxi', 'sedan', 'bmw', 'coupe', 'patrol', 'van', 'ambulance', 'minibus', 'bus', 'tram'] as const)(
    'has the windows of the %s painted where the glass was',
    (kind) => {
      const { glass, far } = near[kind];
      expect(damage(glass ?? far, far).drift).toBeLessThan(0.02);
    },
  );

  it.each(REACH)('is not swapped in nearer when only %f of the viewing distance is left', (share) => {
    const car = vehicleRegistry.spawn('coupe', 0, 0, 0, 0, false);
    vehicleRegistry.sync(0, new Vector3(0, 0, 39), share);
    expect(car.mesh.geometry === car.model.geometry).toBe(true);
    vehicleRegistry.sync(0, new Vector3(0, 0, 41), share);
    expect(car.mesh.geometry === car.model.far).toBe(true);
  });
});
