import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { above, cover, exposure, HEADROOM, lay, OPEN } from '../../src/logic/shelter';

/** A flat square of two triangles. */
const slab = (x0: number, x1: number, z0: number, z1: number, y: number) =>
  [
    [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1],
    [0, 2, 1, 0, 3, 2],
  ] as const;
const field = () => cover(-10, -10, 20, 20, 0.5);

describe('shelter', () => {
  it('lets the rain in where nothing is overhead', () => {
    expect(exposure(field(), 0, 0, 0)).toBe(1);
    expect(exposure(field(), 500, 0, 0)).toBe(1);
    expect(exposure(field(), 0, 0, -500)).toBe(1);
  });
  it('keeps you dry under a roof, wet on top of it and half wet at its edge', () => {
    const c = field();
    lay(c, ...slab(-4, 4, -4, 4, 3));
    expect(exposure(c, 0, 0, 0)).toBe(0);
    expect(exposure(c, 0, 3, 0)).toBe(1);
    expect(exposure(c, 4, 0, 0)).toBe(0.5);
    expect(exposure(c, 7, 0, 0)).toBe(1);
  });
  it('does not count a bench, but does count a ceiling just over your head', () => {
    const c = field();
    lay(c, ...slab(-4, 4, -4, 4, 1));
    expect(exposure(c, 0, 0, 0)).toBe(1);
    expect(exposure(c, 0, 1 - HEADROOM, 0)).toBe(0);
  });
  it('remembers the highest of several roofs, in any order', () => {
    const [a, b] = [field(), field()];
    for (const y of [3, 9]) lay(a, ...slab(-4, 4, -4, 4, y));
    for (const y of [9, 3]) lay(b, ...slab(-4, 4, -4, 4, y));
    expect(a.top).toEqual(b.top);
    expect(Math.max(...a.top)).toBe(9);
  });
  it('ignores a triangle squashed to a single point', () => {
    const c = field();
    lay(c, [0.25, 3, 0.25, 0.25, 3, 0.25, 0.25, 3, 0.25], [0, 1, 2]);
    expect(above(c, 0.25, 0.25)).toBe(OPEN);
  });
  it('covers exactly the area of a slab, whichever way its triangles wind', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -9, max: 0 }), fc.integer({ min: 1, max: 9 }), fc.boolean(), (from, to, turn) => {
        const c = field();
        const [p, index] = slab(from, to, from, to, 2);
        lay(c, p, turn ? index.toReversed() : index);
        expect(c.top.filter((y) => y > OPEN)).toHaveLength(((to - from) * 2) ** 2);
      }),
    );
  });
  it('follows a slope, and stops at the edge of the map', () => {
    const c = field();
    lay(c, [-99, 0, -99, 99, 0, -99, 0, 99, 99], [0, 1, 2]);
    expect(c.top.every((y) => y > 0)).toBe(true);
    expect(c.top[0]).toBeLessThan(c.top[c.top.length - 1]);
  });
  it('takes no notice of walls', () => {
    const c = field();
    lay(c, [-9, 0, -9, 9, 0, 9, 9, 9, 9], [0, 1, 2]);
    expect(c.top.every((y) => y === OPEN)).toBe(true);
  });
});

/** The height over one spot of a triangle that climbs `rise` metres for each metre east and for each metre south. */
const roof = (rise: number) => {
  const c = cover(0, 0, 8, 8, 1);
  const [x, z] = [
    [0, 4, 1],
    [0, 1, 4],
  ];
  lay(
    c,
    x.flatMap((at, i) => [at, rise * (at + (z[i] ?? 0)), z[i] ?? 0]),
    [0, 1, 2],
  );
  return above(c, 1.5, 1.5);
};

describe('the edges of shelter', () => {
  it('knows nothing beyond the last cell of the map, on any side', () => {
    const c = field();
    lay(c, ...slab(-10, 10, -10, 10, 3));
    expect([above(c, -10, -10), above(c, 9.9, 9.9)]).toEqual([3, 3]);
    expect([above(c, -10.1, 0), above(c, 10, 0), above(c, 0, -10.1), above(c, 0, 10)]).toEqual(
      Array.from({ length: 4 }, () => OPEN),
    );
  });
  it('lets three quarters of the rain reach any corner of a roof', () => {
    const c = field();
    lay(c, ...slab(-4, 4, -4, 4, 3));
    for (const x of [-4, 4]) for (const z of [-4, 4]) expect(exposure(c, x, 0, z)).toBe(0.75);
  });
  it('covers a cell when its middle is inside a triangle or on its edge', () => {
    const c = cover(2, 3, 8, 8, 1);
    lay(c, [2.5, 1, 3.5, 6.5, 1, 3.5, 2.5, 1, 7.5], [0, 1, 2]);
    const covered = [...c.top.entries()].filter(([, y]) => y > OPEN).map(([at]) => [at % 8, Math.floor(at / 8)]);
    expect(covered).toHaveLength(15);
    expect(covered.every(([col = 0, row = 0]) => col + row <= 4)).toBe(true);
  });
  it('takes a steep roof for a roof, but not a face that is nearly upright', () => {
    expect(roof(2)).toBeCloseTo(6);
    expect(roof(3)).toBe(OPEN);
  });
});
