import { expect, it, vi } from 'vitest';

import survey from '../../references/places.json';
import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { buildCity } from '../../src/world/buildings/city';
import { bays } from '../../src/world/buildings/shopfronts';
import { boxes } from '../../src/world/colliders';
import { placeAt, roadsNear, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

it('keeps the police corner and the Phase III shops on opposite sides of the tram without blocking the footways', () => {
  const sites = survey.places.filter((p) => ['kwan-yick-iii', 'western-police-station'].includes(p.id));
  const margins = new Map<string, number>();
  const shops: typeof bays = [];
  class Survey extends GeometryBuilder {
    override box() {}
    override quad() {}
    override add() {}
    override at(...args: Parameters<GeometryBuilder['at']>) {
      const first = boxes.length,
        front = bays.length;
      super.at(...args);
      const site = sites.find((p) => p.game.x === args[0] && p.game.z === args[2]);
      if (!site || boxes.length === first) return;
      shops.push(...bays.slice(front));
      for (const b of boxes.slice(first)) {
        if (b.y - b.hy > args[1] + 2) continue;
        for (const u of [-b.hx, b.hx])
          for (const v of [-b.hz, b.hz]) {
            const c = Math.cos(b.ry),
              s = Math.sin(b.ry);
            const x = b.x + c * u + s * v,
              z = b.z - s * u + c * v;
            for (const near of roadsNear(x, z, 22)) {
              const key = site.id + ' ' + near.road.id;
              margins.set(key, Math.min(margins.get(key) ?? Infinity, near.d - verge(near.road)));
            }
          }
      }
    }
  }
  buildCity(new Survey(), 1);
  for (const [key, distance] of margins) expect(distance, key).toBeGreaterThan(0);
  // The short east wall of the station meets the Western Street footway.
  expect(margins.get('western-police-station WES')).toBeLessThan(2);
  expect(margins.get('western-police-station DVR')).toBeLessThan(3);
  expect(margins.get('kwan-yick-iii DVR')).toBeLessThan(3);
  // Keep the diagonal shop as well as the street-facing windows.
  expect(shops.some((b) => Math.sin(b.ry) > 0.5)).toBe(true);
  for (const b of shops) {
    const n = roadsNear(b.x, b.z, 20).find((q) => q.road.id === 'DVR');
    expect(n?.side).toBe(-1);
    expect(placeAt(b.x, b.z)?.id).toBe('kwan-yick-iii');
  }
});
