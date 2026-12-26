import { Mesh, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';

import { createWheelGeometry, DESIGN_NAMES } from '../../src/actors/vehicles/wheel-factory';

describe('wheels', () => {
  it.each(DESIGN_NAMES.flatMap((d) => (['still', 'fast', 'far'] as const).map((detail) => [d, detail] as const)))(
    '%s, %s: round, centred on the axle and light enough to draw by the dozen',
    (design, detail) => {
      const g = createWheelGeometry(design, detail);
      const p = g.getAttribute('position');
      const rim = Array.from({ length: 20 }, () => 0);
      for (let i = 0; i < p.count; i++) {
        const [y, z] = [p.getY(i), p.getZ(i)];
        // corners of the shape lie in the middle of a slice, never on its border
        const slice = Math.round((Math.atan2(y, z) / Math.PI / 2 + 0.5) * 20) % 20;
        rim[slice] = Math.max(rim[slice], Math.hypot(y, z));
      }
      expect(Math.max(...rim) - Math.min(...rim)).toBeLessThan(0.001);
      g.computeBoundingBox();
      expect(g.boundingBox?.min.x).toBeGreaterThan(-0.55);
      expect(g.boundingBox?.max.x).toBeLessThan(0.62);
      expect((g.index?.count ?? 0) / 3).toBeLessThan({ still: 6000, fast: 3500, far: 700 }[detail]);
    },
  );
  it.each(['still', 'fast', 'far'] as const)('of a scooter are closed on both sides, %s', (detail) => {
    const wheel = new Mesh(createWheelGeometry('scooter', detail));
    for (const side of [-1, 1])
      for (const r of [0, 0.2, 0.4, 0.55]) {
        const from = new Vector3(side * 3, r, 0.01);
        expect(new Raycaster(from, new Vector3(-side, 0, 0)).intersectObject(wheel), `${side}, ${r}`).not.toEqual([]);
      }
  });
});
