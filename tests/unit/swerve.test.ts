import { expect, it } from 'vitest';

import { swerve } from '../../src/logic/swerve';

const car = (x: number, z: number, speed: number) => ({ x, z, fx: 0, fz: 1, speed, hx: 0.9, hz: 2.3 });

it('steers a police car round what is in its way, on the open side, or else keeps behind it', () => {
  const me = car(0, 0, 15);
  const there = [0, 40] as const;
  expect(swerve(me, there, [car(6, 15, 0)], () => true)).toEqual({ x: 0, z: 40, most: Infinity });
  // a little to the left of the line, so past its right side is shorter, unless there is a railing
  const stopped = car(0.3, 15, 0);
  const round = swerve(me, there, [stopped], () => true);
  expect(round.x).toBeLessThan(0.3 - 1.8);
  expect(round.most).toBeGreaterThan(10);
  expect(swerve(me, there, [stopped], (x) => x > 0).x).toBeGreaterThan(0.3 + 1.8);
  const behind = swerve(me, there, [car(0, 9, 6)], () => false);
  expect(behind).toMatchObject({ x: 0, z: 40 });
  expect(behind.most).toBeGreaterThan(6);
  expect(behind.most).toBeLessThan(11);
});

it('goes wide of a car stopped across the road', () => {
  const broadside = { ...car(0, 15, 0), fx: 1, fz: 0 };
  expect(Math.abs(swerve(car(0, 0, 15), [0, 40], [broadside], () => true).x)).toBeCloseTo(4.1);
});
