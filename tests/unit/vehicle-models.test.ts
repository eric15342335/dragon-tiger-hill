import { DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { BufferGeometry } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';

import { createVehicleModels, type Kind, KINDS } from '../../src/actors/vehicles/vehicle-model-factory';
import { simplifierReady } from '../../src/core/geometry/lod';

const triangles = (g: BufferGeometry) => (g.index?.count ?? 0) / 3;

function sampleColours(g: BufferGeometry) {
  const c = g.getAttribute('color');
  const a = g.getAttribute('aux');
  let yellow = 0;
  let blue = 0;
  let red = 0;
  let white = 0;
  let cream = 0;
  let green = 0;
  let sirenRed = 0;
  let sirenBlue = 0;
  let headlamps = 0;
  for (let i = 0; i < c.count; i++) {
    const r = c.getX(i);
    const gr = c.getY(i);
    const b = c.getZ(i);
    const lamp = Math.round(a.getW(i));
    if (r > 0.72 && gr > 0.48 && b < 0.22) yellow++;
    if (b > 0.22 && b > r * 1.8 && b > gr * 1.4) blue++;
    if (r > 0.45 && r > gr * 2.2 && r > b * 2.2) red++;
    if (r > 0.75 && gr > 0.75 && b > 0.7) white++;
    if (r > 0.7 && gr > 0.65 && b > 0.35 && b < r) cream++;
    if (gr > r * 1.8 && gr > b * 1.4 && gr > 0.08) green++;
    if (lamp === 2) sirenRed++;
    if (lamp === 3) sirenBlue++;
    if (lamp === 4) headlamps++;
  }
  return { yellow, blue, red, white, cream, green, sirenRed, sirenBlue, headlamps };
}

let near: ReturnType<typeof createVehicleModels>;
let lite: ReturnType<typeof createVehicleModels>;
beforeAll(async () => {
  await simplifierReady;
  near = createVehicleModels(false);
  lite = createVehicleModels(true);
}, 60_000);

describe('Hong Kong vehicle models', () => {
  it.each(KINDS.filter((k) => k !== 'cow'))(
    '%s stays within mobile and far LOD triangle budgets and clear of the road',
    (kind: Kind) => {
      const m = near[kind];
      const l = lite[kind];
      expect(triangles(m.geometry)).toBeGreaterThan(1500);
      expect(triangles(l.geometry)).toBeLessThanOrEqual(16_000);
      expect(triangles(m.far)).toBeLessThanOrEqual(9000);
      m.geometry.computeBoundingBox();
      const box = m.geometry.boundingBox;
      if (!box) throw new Error(`Missing bounding box for ${kind}`);
      expect(box.min.y).toBeGreaterThan(0.05);
      // Bounding box half-extents stay tightly matched to collision dimensions (allowing mirrors, bumpers, poles).
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThan(m.half[0] + 0.42);
      expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThan(m.half[2] + 0.55);
    },
  );

  it('paints the private car as a white Toyota Corolla E210 saloon', () => {
    const stats = sampleColours(near.sedan.geometry);
    expect(stats.white).toBeGreaterThan(500);
    expect(stats.headlamps).toBeGreaterThan(0);
  });

  it('paints the double-decker in Citybus yellow, royal blue and red livery', () => {
    const stats = sampleColours(near.bus.geometry);
    expect(stats.yellow).toBeGreaterThan(200);
    expect(stats.blue).toBeGreaterThan(50);
    expect(stats.red).toBeGreaterThan(50);
  });

  it('gives the HKPF patrol saloon white bodywork, blue/red stripes and red/blue siren channels', () => {
    const stats = sampleColours(near.patrol.geometry);
    expect(stats.white).toBeGreaterThan(500);
    expect(stats.blue).toBeGreaterThan(40);
    expect(stats.red).toBeGreaterThan(40);
    expect(stats.sirenRed).toBeGreaterThan(0);
    expect(stats.sirenBlue).toBeGreaterThan(0);
  });

  it('gives the HK Tramways tram green bodywork, cream accents and a round headlamp', () => {
    const stats = sampleColours(near.tram.geometry);
    expect(stats.green).toBeGreaterThan(100);
    expect(stats.cream).toBeGreaterThan(100);
    expect(stats.headlamps).toBeGreaterThan(0);
  });

  it('gives the HKFSD ambulance white bodywork, yellow/red bands and siren channels', () => {
    const stats = sampleColours(near.ambulance.geometry);
    expect(stats.white).toBeGreaterThan(200);
    expect(stats.yellow).toBeGreaterThan(40);
    expect(stats.red).toBeGreaterThan(40);
    expect(stats.sirenRed).toBeGreaterThan(0);
    expect(stats.sirenBlue).toBeGreaterThan(0);
  });

  it('leaves the white HiAce van cab windscreen transparent with matching shut glazing', () => {
    const m = near.van;
    if (!m.glass) throw new Error('Missing van glass');
    const walls = new MeshBVH(m.geometry);
    const panes = new MeshBVH(m.glass);
    const ray = new Ray(new Vector3(-0.42, 1.56, 1.2), new Vector3(0, 0, 1));
    expect(walls.raycastFirst(ray, DoubleSide)).toBeNull();
    expect(panes.raycastFirst(ray, DoubleSide)).not.toBeNull();
    const stats = sampleColours(m.geometry);
    expect(stats.white).toBeGreaterThan(200);
  });
});
