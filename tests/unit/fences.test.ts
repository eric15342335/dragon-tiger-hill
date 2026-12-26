import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { FENCE, rammed } from '../../src/logic/fences';
import { shootFences, standFence, stepFences } from '../../src/world/streets/fences';

const hits = (speed: number, wheels = 4) => Math.ceil(FENCE.health / rammed(speed, wheels));

it('breaks a section of railing in one fast hit, a few slower ones, and never at parking speed', () => {
  expect(rammed(4, 4)).toBe(0);
  expect(hits(12)).toBe(1);
  expect(hits(8)).toBe(2);
  expect(hits(22, 2)).toBeGreaterThan(1);
  expect(hits(22, 2)).toBeLessThan(4);
  expect(FENCE.health / FENCE.bullet).toBeGreaterThan(15);
});

it('lets a fast car through where two sections meet, at any frame rate', () => {
  const k = new GeometryBuilder(0);
  for (const x of [-1, 1]) k.at(x, 0, 0, 0, () => standFence(k, () => undefined));
  const car = {
    simulated: true,
    speed: 20,
    position: new Vector3(0, 0, -2.8),
    forward: new Vector3(0, 0, 1),
    model: { half: [1.02, 0.44, 2.2] as const, wheels: [0, 1, 2, 3] },
    body: {
      linvel: () => ({ x: 0, y: 0, z: car.speed }),
      setLinvel: (v: { z: number }) => {
        car.speed = v.z;
      },
    },
  };
  // the speed is read again before every step, so the second section is met after the first has slowed the car
  for (let i = 0; i < 3; i++) stepFences(1 / 60, [car], new PerspectiveCamera(), () => undefined);
  expect(car.speed).toBeCloseTo(16);
  // a bullet is heard by a section only while it still stands
  const heard = vi.fn<() => void>();
  for (const x of [-1, 1]) shootFences(new Vector3(x, 0.9, -3), new Vector3(x, 0.9, 3), heard);
  expect(heard).not.toHaveBeenCalled();
});
