import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { asking, bought, honest } from '../../src/logic/bribe';
import { CRIMES, eased, heatLevel, offend } from '../../src/logic/heat';

const rich = { cash: 1e6, wait: 0 };
const points = fc.integer({ min: 0, max: 100 });

describe('bribes', () => {
  it('cost more as the signal climbs, and nobody takes them at No. 10', () => {
    expect([0, 8, 26, 54, 74, 95].map((p) => asking({ ...rich, points: p }))).toEqual([
      'calm',
      100,
      300,
      800,
      2000,
      'storm',
    ]);
  });
  it('need the money, and twenty seconds since the last one', () => {
    expect(asking({ points: 26, cash: 300, wait: 0 })).toBe(300);
    expect(asking({ points: 26, cash: 299, wait: 0 })).toBe('poor');
    expect(asking({ ...rich, points: 26, wait: 0.1 })).toBe('soon');
  });
  it('are never asked for more than you have', async () => {
    await fc.assert(
      fc.property(points, fc.nat(5000), (p, cash) => {
        const sum = asking({ points: p, cash, wait: 0 });
        return typeof sum !== 'number' || sum <= cash;
      }),
    );
  });
  it('bring the signal down only when every officer who saw it took some', () => {
    expect([bought(2, 2), bought(2, 1), bought(0, 0)]).toEqual([true, false, false]);
    expect([honest(0), honest(0.5)]).toEqual([true, false]);
  });
  it('take exactly one step off the signal', async () => {
    await fc.assert(
      fc.property(points, (p) => heatLevel(eased({ points: p, unseen: 3 }).points) === Math.max(0, heatLevel(p) - 1)),
    );
  });
  it('are a crime of their own in front of an honest officer', () => {
    expect(offend({ points: 26, unseen: 5 }, 'bribe').points).toBe(26 + CRIMES.bribe);
  });
});
