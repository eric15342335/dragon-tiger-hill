import { Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { probes } from '../../scripts/lib/block-fit';
import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { castWorld, createPhysics, GROUP } from '../../src/core/physics';
import type { Footprint } from '../../src/world/buildings/city';
import { rhenishChurch } from '../../src/world/buildings/rhenish-church';
import { westernBarracks } from '../../src/world/buildings/western-barracks';
import { boxes, posts, tri } from '../../src/world/colliders';
import { placeAt, roadsNear, terrainY, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

const houses: Footprint[] = [];
const barracksBoxes: number[] = [];
const churchBoxes: number[] = [];

beforeAll(() => {
  boxes.length = 0;
  posts.length = 0;
  tri.v.length = 0;
  tri.i.length = 0;
  const k = new GeometryBuilder();
  const startBarracks = boxes.length;
  westernBarracks(k, houses);
  for (let i = startBarracks; i < boxes.length; i++) barracksBoxes.push(i);
  const startChurch = boxes.length;
  rhenishChurch(k, houses);
  for (let i = startChurch; i < boxes.length; i++) churchBoxes.push(i);
});

it('registers all three Lands Department survey IDs clear of Bonham Road and Western Street', () => {
  expect(houses.map((h) => h.surveyId)).toEqual(['3249916107P20050620', '3249016114T20050430', '3253116123T20050430']);
  const podium = houses[0];
  const church = houses[2];
  for (const site of [podium, church]) {
    for (const { x, z } of probes(site)) {
      const blocking = roadsNear(x, z, 20).filter((n) => n.road.id === 'PFL' || n.road.id === 'WES');
      for (const n of blocking) {
        expect(n.d, `${site.surveyId} at (${x.toFixed(1)}, ${z.toFixed(1)}) vs ${n.road.id}`).toBeGreaterThan(
          verge(n.road),
        );
      }
    }
  }
});

it('backs both buildings with solid colliders from below terrain up to their full roof heights', () => {
  const bSolids = barracksBoxes.map((i) => boxes[i]);
  const cSolids = churchBoxes.map((i) => boxes[i]);

  expect(Math.min(...bSolids.map((b) => b.y - b.hy))).toBeLessThan(terrainY(154.5, -16.2));
  expect(Math.max(...bSolids.map((b) => b.y + b.hy))).toBeCloseTo(41.8 + 81.9, 1);

  expect(Math.min(...cSolids.map((b) => b.y - b.hy))).toBeLessThan(terrainY(180.0, -23.5));
  expect(Math.max(...cSolids.map((b) => b.y + b.hy))).toBeCloseTo(44.0 + 21.9, 1);
});

it('blocks pedestrian and upper-level Rapier rays from Bonham Road at the solid exterior walls', async () => {
  const world = await createPhysics();
  try {
    world.step();

    // Ray from Bonham Road directly south towards Western Barracks podium (pedestrian eye height 43.2).
    const bOrigin = new Vector3(152.5, 43.2, -33.0);
    const bDir = new Vector3(154.5 - bOrigin.x, 0, -16.2 - bOrigin.z).normalize();
    const bHit = castWorld(world, bOrigin, bDir, 20, GROUP.world);
    expect(bHit).not.toBeNull();
    expect(bHit ?? 99).toBeLessThan(8.0);

    // Ray at upper residential tower height (y = 55) hits the solid L-wing facade.
    const tOrigin = new Vector3(151.0, 55.0, -33.0);
    const tDir = new Vector3(148.0 - tOrigin.x, 0, -18.0 - tOrigin.z).normalize();
    const tHit = castWorld(world, tOrigin, tDir, 20, GROUP.world);
    expect(tHit).not.toBeNull();
    expect(tHit ?? 99).toBeLessThan(12.0);

    // Ray from Bonham Road towards Chinese Rhenish Church retaining wall & nave.
    const cOrigin = new Vector3(173.0, 43.2, -38.0);
    const cDir = new Vector3(180.0 - cOrigin.x, 0, -23.5 - cOrigin.z).normalize();
    const cHit = castWorld(world, cOrigin, cDir, 20, GROUP.world);
    expect(cHit).not.toBeNull();
    expect(cHit ?? 99).toBeLessThan(10.0);

    // Ray at nave wall height (y = 52) hits the solid brick sanctuary.
    const nOrigin = new Vector3(173.0, 52.0, -38.0);
    const nHit = castWorld(world, nOrigin, cDir, 25, GROUP.world);
    expect(nHit).not.toBeNull();
    expect(nHit ?? 99).toBeLessThan(18.0);
  } finally {
    world.free();
  }
});

it('resolves place labels for both Western Barracks and Chinese Rhenish Church', () => {
  expect(placeAt(155, -18)?.id).toBe('barracks');
  expect(placeAt(155, -18)?.name).toBe('Western Barracks');
  expect(placeAt(179, -24)?.id).toBe('rhenish');
  expect(placeAt(179, -24)?.name).toBe('Chinese Rhenish Church');
});
