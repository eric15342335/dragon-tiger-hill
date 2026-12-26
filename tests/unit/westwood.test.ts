import { expect, it } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import type { Footprint } from '../../src/world/buildings/city';
import { HORIZONTAL, signUV } from '../../src/world/buildings/signs';
import { westwood } from '../../src/world/buildings/westwood';
import { boxes } from '../../src/world/colliders';
import { groundY, roadsNear, verge } from '../../src/world/layout';

const k = new GeometryBuilder(0);
const plots: Footprint[] = [];
westwood(k, plots);

it('supports the six surveyed towers on the same terrace and keeps their roof levels', () => {
  const towers = plots.filter((p) => p.surveyId?.includes('T') && p.h > 100);
  expect(towers).toHaveLength(6);
  expect(towers.map((p) => p.surveyId)).toEqual(
    expect.arrayContaining([
      '3171316207T20050430',
      '3175616195T20050430',
      '3176716317T20050430',
      '3178916280T20050430',
      '3181016232T20050430',
      '3184216204T20050430',
    ]),
  );
  for (const { x, z, h } of towers) {
    const centre = boxes.filter((b) => Math.hypot(b.x - x, b.z - z) < 0.05);
    const base = centre.find((b) => b.hy > 60);
    if (!base) throw new Error('Missing tower body');
    expect(base.y - base.hy).toBeCloseTo(69.9);
    expect(Math.max(...centre.map((b) => b.y + b.hy))).toBeCloseTo(69.9 + h);
    expect(
      boxes.some((b) => Math.abs(b.y + b.hy - 69.9) < 0.01 && Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz),
    ).toBe(true);
  }
});

it('faces the timber entrance towards Belcher’s Street with a level, unblocked threshold', () => {
  const plate = HORIZONTAL.findIndex((p) => p.zh === '西寶城');
  expect(plate).toBeGreaterThan(0);
  const signs = k.geo('sign', 0, 0);
  expect(signs.count).toBe(4);
  expect([...signs.t.slice(0, 2), ...signs.t.slice(4, 6)]).toEqual(signUV('h', plate));
  const x = (signs.p[0] + signs.p[3]) / 2,
    z = (signs.p[2] + signs.p[5]) / 2;
  const near = roadsNear(x, z, 15).find((n) => n.road.id === 'BEL');
  if (!near) throw Error('No street in front of the lobby');
  expect(near.d).toBeGreaterThan(verge(near.road));
  const dx = near.road.tz[near.i] * near.side,
    dz = -near.road.tx[near.i] * near.side;
  for (const distance of [0.3, 1.1, 2.1, 2.7]) {
    const a = x + dx * distance,
      b = z + dz * distance;
    for (const box of boxes) {
      if (Math.abs(box.y - near.y - 1) > box.hy) continue;
      const c = Math.cos(box.ry),
        s = Math.sin(box.ry);
      const px = a - box.x,
        pz = b - box.z;
      expect(Math.abs(c * px - s * pz) > box.hx || Math.abs(s * px + c * pz) > box.hz).toBe(true);
    }
    expect(Math.abs(groundY(a, b) - near.y)).toBeLessThan(0.3);
    expect(roadsNear(a, b, 15).find((n) => n.road === near.road)?.d).toBeLessThan(near.d);
  }
});
