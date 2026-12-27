import { expect, it } from 'vitest';

import { TRIP, tripStrength } from '../../src/logic/trip';

it('comes on within a second, holds, and has let go of the picture by the end', () => {
  expect(tripStrength(0, TRIP)).toBe(0);
  expect(tripStrength(0.4, TRIP - 0.4)).toBeCloseTo(0.5);
  for (const left of [TRIP - 1, TRIP / 2, 2]) expect(tripStrength(TRIP - left, left)).toBe(1);
  expect(tripStrength(TRIP - 1, 1)).toBe(0.5);
  expect(tripStrength(TRIP, 0)).toBe(0);
});

it('fades in only once and holds through the original expiry when pills stack', () => {
  expect(tripStrength(0.4, 2 * TRIP - 0.4)).toBeCloseTo(0.5);
  for (const elapsed of [1, TRIP, TRIP + 1]) expect(tripStrength(elapsed, 2 * TRIP - elapsed)).toBe(1);
  expect(tripStrength(2 * TRIP - 1, 1)).toBe(0.5);
});
