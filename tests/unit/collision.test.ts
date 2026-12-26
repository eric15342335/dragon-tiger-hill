import { describe, expect, it } from 'vitest';

import { cornerRound, meet, pushOut, shove } from '../../src/logic/collision';

const CAR = [0.9, 0.5, 2.3] as const;

describe('a vehicle and somebody on foot', () => {
  it.each([
    ['knocks over whoever it touches at speed', 2.6, 0, 9, 'hit'],
    ['does so in reverse too', -2.6, 0, -9, 'hit'],
    ['catches people with its corner', 2.6, 1.2, 9, 'hit'],
    ['only nudges at walking pace', 2.6, 0, 3, 'dodge'],
    ['still nudges at 5 m/s', 2.6, 0, 5, 'dodge'],
    ['nudges somebody already beside the door', -1, 1.2, 3, 'dodge'],
    ['is noticed a few metres ahead', 6.7, 0, 9, 'dodge'],
    ['is not noticed sooner for going faster', 6.9, 0, 30, null],
    ['scatters people beside the road', 4, 4, 9, 'dodge'],
    ['leaves them alone when it crawls past', 2.8, 2, 3, null],
    ['is noticed late when it crawls', 5.2, 0, 2, null],
    ['but in time to step aside', 5, 0, 2, 'dodge'],
    ['is no danger from behind', -4, 0, 9, null],
    ['is no danger behind a reversing car', 4, 0, -9, null],
    ['is seen coming in reverse', -4, 0, -9, 'dodge'],
    ['misses at the front by a hand', 2.71, 0, 9, 'dodge'],
    ['misses at the side by a hand', 0, 1.26, 9, null],
  ] as const)('%s', (_, along, across, speed, what) => {
    expect(meet(along, across, speed, CAR)).toBe(what);
  });
});

it('puts anybody inside a vehicle out by its nearest side', () => {
  const half = [1, 1, 3] as const;
  expect(pushOut(0.5, 1.1, half, 0.4)).toEqual({ along: 0.5, across: 1.45 });
  expect(pushOut(3.2, -0.2, half, 0.4)).toEqual({ along: expect.closeTo(3.45), across: -0.2 });
  expect(pushOut(0, 0, half, 0.4)).toEqual({ along: 0, across: 1.45 });
  // not into the wall it is parked beside
  expect(pushOut(0.5, 1.1, half, 0.4, (q) => q.across < 1.2)).toEqual({ along: 0.5, across: -1.45 });
  expect(pushOut(0, 1.5, half, 0.4)).toBeNull();
  expect(pushOut(3.5, 0, half, 0.4)).toBeNull();
});

it('pushes nobody along in front of a moving vehicle for long', () => {
  let [at, along, across] = [0, 2.8, 0.1];
  for (let i = 0; i < 60; i++) {
    at += 2 / 30;
    const out = shove(along - at, across, 2, CAR, 0.4, 1 / 30);
    if (out) [along, across] = [out.along + at, out.across];
  }
  // beside it, with its nose past them
  expect(across).toBeCloseTo(CAR[0] + 0.45);
  expect(at + CAR[2]).toBeGreaterThan(along);
});

it('leads round the corners of a vehicle that stands in the way', () => {
  const half = [1, 1, 3] as const;
  const goal = { along: 0, across: 5 };
  expect(cornerRound({ along: 0, across: -1.4 }, { along: 0, across: -5 }, half)).toBeNull();
  const first = cornerRound({ along: 0.5, across: -1.4 }, goal, half);
  expect(first).toEqual({ along: 3.9, across: -1.9 });
  expect(cornerRound({ along: 3.9, across: -1.9 }, goal, half)).toEqual({ along: 3.9, across: 1.9 });
  // with a wall at that end of it they go round the other
  expect(cornerRound({ along: 0.5, across: -1.4 }, goal, half, (c) => c.along < 0)).toEqual({
    along: -3.9,
    across: -1.9,
  });
  // there is no way to a place inside it
  expect(cornerRound({ along: 0, across: -1.4 }, { along: 0, across: 0 }, half)).toBeNull();
});
