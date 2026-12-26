import { expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { buildCity } from '../../src/world/buildings/city';
import { roofHut } from '../../src/world/buildings/facade';
import { boxes } from '../../src/world/colliders';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

it('has something solid wherever a hut is drawn on a roof', () => {
  const k = new GeometryBuilder(0);
  const huts: number[][] = [];
  const box = k.box.bind(k);
  vi.spyOn(k, 'box').mockImplementation((st, x, y, z, ...rest) => {
    if (st === roofHut) huts.push(k.world(x, y + 1, z));
    box(st, x, y, z, ...rest);
  });
  buildCity(k, 0);
  expect(huts.length).toBeGreaterThan(100);
  const bare = huts.filter(
    ([x, y, z]) => !boxes.some((b) => Math.hypot(x - b.x, z - b.z) < 0.01 && Math.abs(y - b.y) < b.hy),
  );
  expect(bare).toEqual([]);
});
