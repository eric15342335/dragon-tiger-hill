import { PlaneGeometry } from 'three/webgpu';
import { expect, it } from 'vitest';

import { simplifierReady, simplify } from '../../src/core/geometry/lod';

it('protects small features inside a surface without freezing the entire mesh', async () => {
  await simplifierReady;
  const full = new PlaneGeometry(1, 1, 24, 24);
  const uv = full.getAttribute('uv');
  const lock = Uint8Array.from({ length: uv.count }, (_, i) => {
    // A row of otherwise indistinguishable vertices through the middle of a cheek.
    return uv.getY(i) === 0.5 && Math.abs(uv.getX(i) - 0.5) < 0.2 ? 1 : 0;
  });
  const light = simplify(full, 0.2, 0.01, lock);
  const active = new Set(light.index?.array);
  const protectedPoints = Array.from(lock.keys()).filter((i) => lock[i]);
  expect(protectedPoints.length).toBeGreaterThan(1);
  for (const i of protectedPoints) expect(active.has(i)).toBe(true);
  expect(active.size).toBeLessThan(uv.count / 2);
  expect(light.getAttribute('position')).toBe(full.getAttribute('position'));
});
