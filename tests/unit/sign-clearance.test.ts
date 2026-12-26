import { expect, it } from 'vitest';

import { signObstruction } from '../../scripts/lib/sign-clearance';

const deck = [
  { y: 5.7, normal: 1 },
  { y: 5, normal: -1 },
];
const below = (street: number) => signObstruction(3, 4, false, 5.7, [...deck, { y: street, normal: 1 }]);

it('checks the pavement under a deck separately from the walkway on its top', () => {
  expect(below(0)).toBeUndefined();
  expect(below(1)).toBe(1);
  expect(below(3.1)).toBe(3.1);
  expect(signObstruction(3, 4, false, undefined, deck)).toBeDefined();
  expect(signObstruction(3, 4, false, 5.7, deck.slice(0, 1))).toBeDefined();
  expect(signObstruction(3, 5.1, false, 5.7, deck)).toBeDefined();
});

it('still flags a buried plaque even on a solid wall', () => {
  expect(signObstruction(3, 4, true, 5.7, [...deck, { y: 3.1, normal: 1 }])).toBe(3.1);
  expect(signObstruction(3, 4, true, 5.7, [...deck, { y: 2.9, normal: 1 }])).toBeUndefined();
});
