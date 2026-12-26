import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { clamp, damp, ease, lerp, smooth, wrapPi } from '../../src/logic/math';

const real = fc.double({ min: -1e4, max: 1e4, noNaN: true });

describe('math', () => {
  it('clamps to 0–1 by default and to a given range', () => {
    expect([clamp(-1), clamp(0.4), clamp(2)]).toEqual([0, 0.4, 1]);
    expect([clamp(-5, -2, 3), clamp(9, -2, 3)]).toEqual([-2, 3]);
  });
  it('interpolates', () => {
    expect(lerp(2, 6, 0.25)).toBe(3);
  });
  it('eases between edges in either direction', () => {
    expect([smooth(0, 10, -1), smooth(0, 10, 5), smooth(0, 10, 11)]).toEqual([0, 0.5, 1]);
    expect(smooth(0, 1, 0.25)).toBeCloseTo(0.15625);
    expect(smooth(10, 0, 10)).toBe(0);
  });
  it('eases no faster than its limit, and slows down as it arrives', () => {
    expect(ease(0, 1, 0.3, 0.02, 0.5)).toBeCloseTo(0.01);
    expect(ease(1, 0, 0.3, 0.02, 0.5)).toBeCloseTo(0.99);
    expect(ease(0.99, 1, 0.3, 0.02, 0.5)).toBeCloseTo(damp(0.99, 1, 0.3, 0.5));
  });
  it('damps the same amount however the time is sliced', async () => {
    await fc.assert(
      fc.property(real, real, fc.double({ min: 0.1, max: 9, noNaN: true }), (a, b, rate) => {
        const once = damp(a, b, rate, 0.2);
        const twice = damp(damp(a, b, rate, 0.1), b, rate, 0.1);
        expect(twice).toBeCloseTo(once, 4);
      }),
    );
    expect(damp(0, 10, 1, 1)).toBeCloseTo(6.321, 3);
  });
  it('wraps angles without changing their direction', async () => {
    await fc.assert(
      fc.property(fc.double({ min: -60, max: 60, noNaN: true }), (a) => {
        const w = wrapPi(a);
        expect(w).toBeGreaterThan(-Math.PI - 1e-9);
        expect(w).toBeLessThanOrEqual(Math.PI + 1e-9);
        expect(Math.cos(w)).toBeCloseTo(Math.cos(a), 6);
        expect(Math.sin(w)).toBeCloseTo(Math.sin(a), 6);
      }),
    );
    expect(wrapPi(Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapPi(-Math.PI)).toBeCloseTo(Math.PI);
  });
});
