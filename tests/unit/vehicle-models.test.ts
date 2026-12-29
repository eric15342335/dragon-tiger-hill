import { DoubleSide, FrontSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { BufferGeometry } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';

import { createVehicleModels, type Kind, KINDS } from '../../src/actors/vehicles/vehicle-model-factory';
import { simplifierReady } from '../../src/core/geometry/lod';

const triangles = (g: BufferGeometry) => (g.index?.count ?? 0) / 3;

type ColorAttr = { getX(i: number): number; getY(i: number): number; getZ(i: number): number };
const isDark = (c: ColorAttr, i: number) => c.getX(i) < 0.08 && c.getY(i) < 0.08 && c.getZ(i) < 0.08;
const isLight = (c: ColorAttr, i: number) => c.getX(i) > 0.7 && c.getY(i) > 0.7 && c.getZ(i) > 0.68;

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

  it('gives every rounded coach roof outward-facing (+Y) normals so it never turns transparent from above', () => {
    const expected: readonly [Kind, number, number][] = [
      ['van', 0, 2.0],
      ['ambulance', -0.6, 2.4],
      ['minibus', 0, 2.6],
      ['bus', 1.5, 4.2],
      ['tram', 0.2, 4.1],
    ];
    for (const [kind, z, minY] of expected) {
      const bvh = new MeshBVH(near[kind].geometry);
      const hit = bvh.raycastFirst(new Ray(new Vector3(0, 6.5, z), new Vector3(0, -1, 0)), FrontSide);
      if (!hit?.face) throw new Error(`Missing outward roof hit on ${kind}`);
      expect(hit.point.y, `${kind} roof hit height`).toBeGreaterThan(minY);
      expect(hit.face.normal.y, `${kind} roof normal`).toBeGreaterThan(0.5);
    }
  });

  it('keeps dark glazed front windscreens on far LODs instead of bleeding body paint', () => {
    const checks: readonly [Kind, number, number][] = [
      ['bus', 0, 1.6],
      ['bus', 0, 3.3],
      ['van', 0, 1.55],
      ['ambulance', 0, 1.72],
      ['tram', 0, 1.55],
      ['tram', 0, 3.05],
      ['minibus', 0, 1.75],
    ];
    for (const [kind, x, y] of checks) {
      const far = near[kind].far;
      const bvh = new MeshBVH(far);
      const hit = bvh.raycastFirst(new Ray(new Vector3(x, y, 8), new Vector3(0, 0, -1)), FrontSide);
      if (!hit?.face) throw new Error(`Missing front windscreen hit on ${kind}.far y=${y}`);
      const c = far.getAttribute('color');
      const i = hit.face.a;
      expect(c.getX(i), `${kind}.far red at y=${y}`).toBeLessThan(0.15);
      expect(c.getY(i), `${kind}.far green at y=${y}`).toBeLessThan(0.15);
      expect(c.getZ(i), `${kind}.far blue at y=${y}`).toBeLessThan(0.15);
    }
  });

  it('shows flush HKPF Battenburg flanks and rear safety chevrons from outward rays', () => {
    const g = near.patrol.geometry;
    const bvh = new MeshBVH(g);
    const c = g.getAttribute('color');
    let hitBlue = 0;
    let hitYellow = 0;
    for (const z of [-0.5, -0.18, 0.16, 0.5]) {
      for (const y of [0.52, 0.65]) {
        const hit = bvh.raycastFirst(new Ray(new Vector3(3, y, z), new Vector3(-1, 0, 0)), FrontSide);
        if (!hit?.face) throw new Error(`Missing flank hit on patrol at y=${y}, z=${z}`);
        const i = hit.face.a;
        const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
        if (b > 0.2 && b > r * 1.8) hitBlue++;
        if (r > 0.6 && gr > 0.65 && b < 0.15) hitYellow++;
      }
    }
    expect(hitBlue).toBeGreaterThan(0);
    expect(hitYellow).toBeGreaterThan(0);

    let rearRed = 0;
    let rearYellow = 0;
    for (const x of [-0.62, -0.46, 0.46, 0.62]) {
      for (const y of [0.46, 0.58, 0.66]) {
        const hit = bvh.raycastFirst(new Ray(new Vector3(x, y, -5), new Vector3(0, 0, 1)), FrontSide);
        if (!hit?.face) continue;
        const i = hit.face.a;
        const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
        if (r > 0.45 && r > gr * 2.2) rearRed++;
        if (r > 0.72 && gr > 0.48 && b < 0.22) rearYellow++;
      }
    }
    expect(rearRed).toBeGreaterThan(0);
    expect(rearYellow).toBeGreaterThan(0);
  });

  it('keeps saloon driver windows clear and side body edges tightly flush without protruding slabs', () => {
    for (const kind of ['sedan', 'bmw', 'patrol', 'taxi'] as const) {
      const m = near[kind];
      if (!m.glass) throw new Error(`Missing glass for ${kind}`);
      const walls = new MeshBVH(m.geometry);
      const panes = new MeshBVH(m.glass);
      for (const ahead of [-0.08, 0.12, 0.35]) {
        const ray = new Ray(new Vector3(m.seat[0], 1.12, m.seat[2] + ahead), new Vector3(-1, 0, 0));
        expect(walls.raycastFirst(ray, DoubleSide), `${kind} driver window blocked at ahead=${ahead}`).toBeNull();
        expect(panes.raycastFirst(ray, DoubleSide), `${kind} driver glass missing at ahead=${ahead}`).not.toBeNull();
      }
      m.geometry.computeBoundingBox();
      const box = m.geometry.boundingBox;
      if (!box) throw new Error(`Missing bounding box for ${kind}`);
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x)), `${kind} width overflow`).toBeLessThanOrEqual(
        m.half[0] + 0.18,
      );
    }
  });

  it('shows flush HKFSD ambulance Battenburg flanks, rear chevrons, open cab glass and clean nose height', () => {
    const m = near.ambulance;
    if (!m.glass) throw new Error('Missing ambulance glass');
    const walls = new MeshBVH(m.geometry);
    const panes = new MeshBVH(m.glass);
    const c = m.geometry.getAttribute('color');

    let sideYellow = 0;
    let sideRed = 0;
    for (const z of [-0.7, -0.42, -0.14, 0.14]) {
      for (const y of [0.76, 0.96]) {
        const hit = walls.raycastFirst(new Ray(new Vector3(3, y, z), new Vector3(-1, 0, 0)), FrontSide);
        if (!hit?.face) throw new Error(`Missing flank hit on ambulance at y=${y}, z=${z}`);
        const i = hit.face.a;
        const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
        if (r > 0.72 && gr > 0.48 && b < 0.22) sideYellow++;
        if (r > 0.45 && r > gr * 2.2) sideRed++;
      }
    }
    expect(sideYellow).toBeGreaterThan(0);
    expect(sideRed).toBeGreaterThan(0);
    const cantrail = walls.raycastFirst(new Ray(new Vector3(3, 2.17, -0.5), new Vector3(-1, 0, 0)), FrontSide);
    if (!cantrail?.face) throw new Error('Missing cantrail hit on ambulance');
    expect(c.getX(cantrail.face.a)).toBeGreaterThan(0.45);
    expect(c.getX(cantrail.face.a)).toBeGreaterThan(c.getY(cantrail.face.a) * 2.2);

    let rearRed = 0;
    let rearYellow = 0;
    for (const x of [-0.62, -0.38, 0.38, 0.62]) {
      for (const y of [0.72, 0.98, 1.22]) {
        const hit = walls.raycastFirst(new Ray(new Vector3(x, y, -5), new Vector3(0, 0, 1)), FrontSide);
        if (!hit?.face) continue;
        const i = hit.face.a;
        const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
        if (r > 0.45 && r > gr * 2.2) rearRed++;
        if (r > 0.72 && gr > 0.48 && b < 0.22) rearYellow++;
      }
    }
    expect(rearRed).toBeGreaterThan(0);
    expect(rearYellow).toBeGreaterThan(0);

    for (const dir of [new Vector3(0, 0, 1), new Vector3(-1, 0, 0)]) {
      const ray = new Ray(new Vector3(-0.45, 1.58, 1.36), dir);
      expect(walls.raycastFirst(ray, DoubleSide)).toBeNull();
      expect(panes.raycastFirst(ray, DoubleSide)).not.toBeNull();
    }

    // Above the headlamps (top at 0.88 m), outward nose rays hit only the white bonnet (never floating boxes).
    for (const x of [-0.62, 0.62]) {
      const hit = walls.raycastFirst(new Ray(new Vector3(x, 1.06, 5), new Vector3(0, 0, -1)), FrontSide);
      if (!hit?.face) throw new Error(`Missing bonnet hit on ambulance at x=${x}`);
      const i = hit.face.a;
      expect(c.getX(i), `ambulance bonnet red at x=${x}`).toBeGreaterThan(0.75);
      expect(c.getY(i), `ambulance bonnet green at x=${x}`).toBeGreaterThan(0.75);
      expect(c.getZ(i), `ambulance bonnet blue at x=${x}`).toBeGreaterThan(0.75);
    }
  });

  it('keeps horizontal dark/white colour-block edges straight with zero diagonal sawtooth splits', () => {
    const checks: readonly [Kind, readonly number[], number, number][] = [
      ['ambulance', [-0.8, -0.4, 0.0, 0.4, 0.9, 1.15], 0.38, 0.46],
      ['ambulance', [2.46, 2.52, 2.58], 0.56, 0.66],
      ['patrol', [-0.8, -0.4, 0.0, 0.4, 0.8], 0.27, 0.34],
      ['sedan', [-0.8, -0.4, 0.0, 0.4, 0.8], 0.27, 0.34],
    ];
    for (const [kind, zs, darkY, lightY] of checks) {
      const g = near[kind].geometry;
      const bvh = new MeshBVH(g);
      const c = g.getAttribute('color');
      for (const z of zs) {
        const low = bvh.raycastFirst(new Ray(new Vector3(3, darkY, z), new Vector3(-1, 0, 0)), FrontSide);
        const high = bvh.raycastFirst(new Ray(new Vector3(3, lightY, z), new Vector3(-1, 0, 0)), FrontSide);
        if (!low?.face || !high?.face) throw new Error(`Missing flank ray on ${kind} at z=${z}`);
        expect(isDark(c, low.face.a), `${kind} dark edge at y=${darkY}, z=${z}`).toBe(true);
        expect(isLight(c, high.face.a), `${kind} light edge at y=${lightY}, z=${z}`).toBe(true);
      }
    }
  });

  it('keeps interior bulkheads, floors and seams from puncturing the van or ambulance exterior', () => {
    // Van roof and eaves above cargo bulkhead (z = 0.22) must be clean white bodywork.
    const vanBvh = new MeshBVH(near.van.geometry);
    const vanC = near.van.geometry.getAttribute('color');
    for (const x of [-0.82, -0.76, -0.6, 0, 0.6, 0.76, 0.82]) {
      const hit = vanBvh.raycastFirst(new Ray(new Vector3(x, 4, 0.22), new Vector3(0, -1, 0)), FrontSide);
      if (!hit?.face) throw new Error(`Missing van roof hit at x=${x}`);
      expect(isLight(vanC, hit.face.a), `van roof dark puncture at x=${x}`).toBe(true);
    }
    for (const y of [1.94, 2.02]) {
      for (const side of [-1, 1]) {
        const hit = vanBvh.raycastFirst(new Ray(new Vector3(side * 3, y, 0.22), new Vector3(-side, 0, 0)), FrontSide);
        if (!hit?.face) throw new Error(`Missing van eave hit at y=${y}, side=${side}`);
        expect(isLight(vanC, hit.face.a), `van eave dark puncture at y=${y}, side=${side}`).toBe(true);
      }
    }
    // Van front wheel arch must show only the recessed wheel-well liner (|x| <= 0.72), not a protruding cab floor.
    for (const side of [-1, 1]) {
      const hit = vanBvh.raycastFirst(new Ray(new Vector3(side * 3, 0.56, 1.54), new Vector3(-side, 0, 0)), FrontSide);
      if (!hit?.face) throw new Error(`Missing van wheel arch hit on side=${side}`);
      expect(Math.abs(hit.point.x), `van floor protruding into wheel arch side=${side}`).toBeLessThanOrEqual(0.72);
    }

    // Ambulance cab roof/B-pillar at rear bulkhead (z = 0.66) must be clean white bodywork.
    const ambBvh = new MeshBVH(near.ambulance.geometry);
    const ambC = near.ambulance.geometry.getAttribute('color');
    for (const y of [1.94, 2.04]) {
      for (const side of [-1, 1]) {
        const hit = ambBvh.raycastFirst(new Ray(new Vector3(side * 3, y, 0.66), new Vector3(-side, 0, 0)), FrontSide);
        if (!hit?.face) throw new Error(`Missing ambulance cab upper hit at y=${y}, side=${side}`);
        expect(isLight(ambC, hit.face.a), `ambulance bulkhead puncture at y=${y}, side=${side}`).toBe(true);
      }
    }
    // Ambulance front wheel arch must show only the recessed wheel-well liner (|x| <= 0.80), never floor or door seam.
    for (const z of [1.74, 1.76]) {
      for (const y of [0.56, 0.68]) {
        for (const side of [-1, 1]) {
          const hit = ambBvh.raycastFirst(new Ray(new Vector3(side * 3, y, z), new Vector3(-side, 0, 0)), FrontSide);
          if (!hit?.face) throw new Error(`Missing ambulance front arch hit at y=${y}, z=${z}, side=${side}`);
          expect(Math.abs(hit.point.x), `ambulance protrusion in wheel arch z=${z}, y=${y}`).toBeLessThanOrEqual(0.8);
        }
      }
    }
  });

  it("models the President's BMW i7 xDrive60 in black with +15% health and sedan-like performance", () => {
    const m = near.bmw;
    const sedan = near.sedan;
    expect(m.health).toBe(115);
    expect(m.top).toBe(sedan.top);
    expect(m.power / m.mass).toBeCloseTo(sedan.power / sedan.mass, 2);
    const stats = sampleColours(m.geometry);
    expect(stats.headlamps).toBeGreaterThan(0);
    // Outward side panel ray hits glossy black obsidian bodywork.
    const bvh = new MeshBVH(m.geometry);
    const c = m.geometry.getAttribute('color');
    const hit = bvh.raycastFirst(new Ray(new Vector3(3, 0.65, 0), new Vector3(-1, 0, 0)), FrontSide);
    if (!hit?.face) throw new Error('Missing flank hit on bmw');
    expect(isDark(c, hit.face.a)).toBe(true);
  });
});
