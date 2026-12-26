import { expect, it } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { centreMarkets } from '../../src/world/buildings/centre-markets';
import type { Footprint } from '../../src/world/buildings/city';
import { boxes } from '../../src/world/colliders';
import { groundY, roadsNear, verge } from '../../src/world/layout';

it('puts the two markets on opposite corners and carries the link clear of both streets', () => {
  const fronts: Footprint[] = [];
  const k = new GeometryBuilder();
  centreMarkets(k, fronts);
  for (const [, mesh] of k.drawn()) {
    for (let i = 0; i < mesh.p.length; i += 3)
      if (!clearOfStory(mesh.p[i], mesh.p[i + 2])) throw new Error('Market awning blocks a story checkpoint');
  }
  const [old, active] = fronts;
  // Lands 3269316384T20050430 is the entire closed building. For
  // 3270816338T20050430 the model is the low end on Second Street only.
  expect(Math.hypot(old.x - 257.91, old.z + 185.53)).toBeLessThan(2);
  expect(Math.abs(active.x - 282.21)).toBeLessThan(4);
  expect(active.z).toBeLessThan(-158.43);
  const bridge = boxes.find((b) => b.hx > 10 && b.hz > 1);
  if (!bridge) throw new Error('Missing Centre Street bridge');
  for (const [end, front] of [
    [-1, old],
    [1, active],
  ] as const) {
    expect(Math.abs(bridge.x + end * bridge.hx * Math.cos(bridge.ry) - front.x)).toBeLessThan(front.w / 2);
    expect(Math.abs(bridge.z - end * bridge.hx * Math.sin(bridge.ry) - front.z)).toBeLessThan(front.d / 2);
  }
  // Each projecting pier must stop a shot that grazes the frontage
  // without entering the building itself.
  for (const [x, y, z] of [
    [279.06, 18.3, -166.5],
    [292.58, 18.3, -166.5],
    [263.79, 13.3, -191.71],
  ]) {
    expect(
      boxes.some(
        (b) =>
          Math.abs(b.y - y) < b.hy &&
          Math.abs((x - b.x) * Math.cos(b.ry) - (z - b.z) * Math.sin(b.ry)) < b.hx &&
          Math.abs((z - b.z) * Math.cos(b.ry) + (x - b.x) * Math.sin(b.ry)) < b.hz,
      ),
    ).toBe(true);
  }
  const spans = new Set<string>();
  for (const b of boxes) {
    for (let i = -12; i <= 12; i++)
      for (const side of [-1, 1]) {
        const u = (i * b.hx) / 12,
          v = side * b.hz;
        const x = b.x + u * Math.cos(b.ry) + v * Math.sin(b.ry);
        const z = b.z - u * Math.sin(b.ry) + v * Math.cos(b.ry);
        expect(clearOfStory(x, z)).toBe(true);
        for (const n of roadsNear(x, z, 10)) {
          if (n.d >= verge(n.road)) continue;
          // This also catches a crate or a pier straying onto the footway.
          expect(b).toBe(bridge);
          expect(b.y - b.hy - groundY(x, z)).toBeGreaterThan(5.8);
          spans.add(n.road.id);
        }
      }
  }
  expect(spans).toEqual(new Set(['CEN', 'SEC']));
});
