import { expect, it, vi } from 'vitest';

import { lots, probes } from '../../scripts/lib/block-fit';
import { measure, type Point } from '../../scripts/lib/outlines';
import blocks from '../../src/assets/blocks.json';
import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { fillBlocks } from '../../src/world/buildings/blocks';
import { buildCity, FOOTPRINTS, type Footprint } from '../../src/world/buildings/city';
import { boxes } from '../../src/world/colliders';
import { roadsNear, terrainY, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

function lot(rings: Point[][]) {
  return lots({ id: 'site', kind: 'Tower', name: '', base: 0, top: 24, storeys: 8, rings, ...measure(rings) });
}

it('keeps a skewed lot at the survey bearing and centre in either winding', () => {
  const ry = 0.37,
    c = Math.cos(ry),
    s = Math.sin(ry);
  const ring = [
    [-8, -4],
    [8, -4],
    [8, 4],
    [-8, 4],
  ].map(([x, z]) => ({ x: 17 + x * c + z * s, z: 23 - x * s + z * c }));
  for (const shape of [ring, ring.toReversed()]) {
    const [best] = lot([shape]);
    expect(best).toMatchObject({ x: 17, z: 23, w: 16, d: 8 });
    expect(best.ry).toBeCloseTo(ry, 4);
    expect(best.overlap).toBeCloseTo(1);
  }
});
const ring = (x: number, z: number) => [
  { x, z },
  { x: -x, z },
  { x: -x, z: -z },
  { x, z: -z },
];

it('does not fill an enclosed court or a narrow access strip', () => {
  expect(lot([ring(8, 8), ring(2, 2)])).toHaveLength(0);
  expect(lot([ring(0.75, 10)])).toHaveLength(0);
});

it('skips newly occupied plots without adding stale geometry or colliders', () => {
  const scene = new GeometryBuilder(),
    placed: Footprint[] = [];
  const before = boxes.length;
  fillBlocks(scene, placed, () => false);
  expect(placed).toHaveLength(0);
  expect(boxes.length).toBe(before);
  expect(Array.from(scene.drawn())).toHaveLength(0);
});

it('builds each baked plot once, clear of streets and missions and solid to the roof', () => {
  buildCity(new GeometryBuilder(), 1);
  expect(blocks.length).toBeGreaterThan(0);
  for (const b of blocks) {
    const id = b.surveyId;
    expect(
      FOOTPRINTS.filter((f) => f.surveyId === id),
      id,
    ).toHaveLength(1);
    const solids = boxes.filter((p) => p.x === b.x && p.z === b.z);
    expect(Math.max(...solids.map((p) => p.y + p.hy)), id).toBeCloseTo(b.high + b.h);
    expect(Math.min(...solids.map((p) => p.y - p.hy)), id).toBeLessThan(b.low);
    for (const { x, z } of probes(b)) {
      const y = terrainY(x, z);
      if (
        y < b.low ||
        y > b.high ||
        !clearOfStory(x, z) ||
        roadsNear(x, z, 17).some((r) => r.d < verge(r.road)) ||
        roadsNear(x, z, 15, true).some((r) => r.d < r.road.hw)
      )
        throw new Error(`Re-bake ${id}: site changed at ${x}, ${z}`);
    }
  }
});
