import { describe, expect, it } from 'vitest';

import { absorb, ARMOUR, mend, MENDS } from '../../src/logic/vitals';

describe('health', () => {
  it('comes back by itself up to the limit and no further', () => {
    expect(mend(40, 8, 1, false)).toBeCloseTo(43.6);
    expect(mend(MENDS - 0.1, 8, 1, false)).toBe(MENDS);
    expect(mend(MENDS, 8, 1, false)).toBe(MENDS);
  });
  it('waits after a wound, and twice as long while the fight goes on', () => {
    expect(mend(40, 7.5, 1, false)).toBe(40);
    expect(mend(40, 15, 1, true)).toBe(40);
    expect(mend(40, 15.1, 1, true)).toBeGreaterThan(40);
  });
  it('comes ever more slowly from halfway up, but gets to the limit', () => {
    expect(mend(50, 8, 1, false)).toBeCloseTo(53.6);
    expect(mend(70, 8, 1, false)).toBeCloseTo(70.49);
    let health = 20;
    for (let t = 0; t < 63; t += 1 / 60) health = mend(health, 8, 1 / 60, false);
    expect(health).toBe(MENDS);
  });
  it('is never taken away above the limit', () => {
    expect(mend(93, 60, 1, false)).toBe(93);
    expect(mend(100, 60, 1, false)).toBe(100);
  });
});

describe('armour', () => {
  it('stops four fifths of a wound until it is worn out', () => {
    expect(absorb(ARMOUR, 100, 10)).toEqual({ armour: 92, health: 98 });
    expect(absorb(ARMOUR, 100, 100)).toEqual({ armour: 20, health: 80 });
    expect(absorb(5, 80, 9)).toEqual({ armour: 0, health: 76 });
  });
  it('leaves everything to health when there is none, which stops at nothing', () => {
    expect(absorb(0, 80, 9)).toEqual({ armour: 0, health: 71 });
    expect(absorb(10, 20, 99)).toEqual({ armour: 0, health: 0 });
  });
});
