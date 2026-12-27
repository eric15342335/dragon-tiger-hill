import { describe, expect, it } from 'vitest';

import { aged, blocks, cloudAt, obscured, SMOKE, type SmokeCloud } from '../../src/logic/smoke';

const at = (x: number, y: number, z: number) => ({ x, y, z });

describe('smoke clouds', () => {
  it('covers a ten-metre stretch for forty seconds of active smoke', () => {
    const fresh = cloudAt(0, 0, 0);
    expect(SMOKE).toEqual({ seconds: 40, radius: 5, height: 4.6, fuse: 1.2, limit: 40, dispersal: 5, refill: 2 });
    expect(blocks(fresh, at(-10, 2, 5), at(10, 2, 5))).toBe(true);
    expect(blocks(fresh, at(-10, 2, 5.01), at(10, 2, 5.01))).toBe(false);
  });

  it('sets a new cloud down at full life on the ground it is given', () => {
    const cloud = cloudAt(12, 3.5, -8);
    expect(cloud).toEqual({
      x: 12,
      y: 3.5,
      z: -8,
      radius: SMOKE.radius,
      height: SMOKE.height,
      left: SMOKE.seconds,
      recovery: 0,
    });
    expect(cloud.left).toBe(40);
    expect(cloud.radius).toBe(5);
    expect(cloud.height).toBe(4.6);
  });
});

describe('smoke lifetime', () => {
  const fresh = cloudAt(0, 0, 0);

  it('only spends the part of a step after the smoke returns, even at the end of its life', () => {
    const dispersed = { ...fresh, recovery: 7, left: 0.75 };
    const [hidden, other] = aged([dispersed, fresh], 4.75);
    expect(hidden).toEqual({ ...dispersed, recovery: 2.25 });
    expect(other.left).toBe(35.25);
    expect(blocks(hidden, at(-10, 2, 0), at(10, 2, 0))).toBe(false);
    const [back] = aged([hidden], 0.5);
    expect(back).toEqual({ ...fresh, left: 0.5, recovery: 1.75 });
    expect(blocks(back, at(-10, 2, 0), at(10, 2, 0))).toBe(false);
    expect(aged([dispersed], 5.75)).toEqual([]);
  });

  it('lasts forty seconds and clears exactly at forty', () => {
    expect(aged([fresh], 0.001)[0]?.left).toBeCloseTo(39.999);
    expect(aged([fresh], 20)[0]?.left).toBe(20);
    expect(aged([fresh], 39.999)[0]?.left).toBeGreaterThan(0);
    expect(aged([fresh], 39.999)).toHaveLength(1);
    expect(aged([fresh], 40)).toEqual([]);
    expect(aged([fresh], 40.001)).toEqual([]);
    expect(aged([fresh], 1000)).toEqual([]);
  });

  it('expires on the 2400th sixtieth-of-a-second tick, not the 2401st and not the 2399th', () => {
    let clouds = [fresh];
    for (let tick = 1; tick < 2400; tick++) {
      clouds = aged(clouds, 1 / 60);
      expect(clouds).toHaveLength(1);
      expect(clouds[0]?.left).toBeGreaterThan(0);
    }
    expect(aged(clouds, 1 / 60)).toEqual([]);
  });

  it('still has smoke on every tick before forty seconds, then none on the tick it reaches zero', () => {
    let clouds = [fresh];
    for (let second = 1; second <= 39; second++) {
      clouds = aged(clouds, 1);
      expect(clouds).toHaveLength(1);
      expect(clouds[0]?.left).toBe(40 - second);
    }
    expect(aged(clouds, 1)).toEqual([]);
  });

  it('does not clear a quarter-second cloud before its last quarter second has burned', () => {
    let clouds = [fresh];
    for (let tick = 1; tick <= 159; tick++) {
      clouds = aged(clouds, 0.25);
      expect(clouds).toHaveLength(1);
      expect(clouds[0]?.left).toBeCloseTo(40 - tick * 0.25);
    }
    expect(aged(clouds, 0.25)).toEqual([]);
  });

  it('keeps every cloud for a zero step, even one already out of time', () => {
    const spent: SmokeCloud = { ...fresh, x: 5, left: 0 };
    const almost: SmokeCloud = { ...fresh, x: -5, left: 0.75 };
    const before = [fresh, spent, almost];
    const after = aged(before, 0);
    expect(after).toEqual(before);
    expect(after).not.toBe(before);
    expect(after[0]).not.toBe(before[0]);
    expect(after[2]?.left).toBe(0.75);
  });

  it('ages each cloud by the same amount, dropping only those that reach zero or below', () => {
    const clouds: SmokeCloud[] = [
      { ...fresh, x: 1, left: 10 },
      { ...fresh, x: 2, left: 1 },
      { ...fresh, x: 3, left: 0.5 },
      { ...fresh, x: 4, left: 0 },
    ];
    const after = aged(clouds, 1);
    expect(after).toEqual([{ ...fresh, x: 1, left: 9 }]);
    expect(after.map((c) => c.x)).toEqual([1]);
    expect(aged([{ ...fresh, left: 0.5 }], 0.5)).toEqual([]);
    expect(aged([{ ...fresh, left: 0.5 }], 0.51)).toEqual([]);
  });

  it('never mutates the clouds it is given', () => {
    const first = Object.freeze({ ...fresh, x: 1, left: 5 });
    const second = Object.freeze({ ...fresh, x: 2, left: 0.5 });
    const input: readonly SmokeCloud[] = Object.freeze([first, second]);
    const snapshot = input.map((cloud) => ({ ...cloud }));
    const after = aged(input, 1);
    expect(input).toEqual(snapshot);
    expect(first.left).toBe(5);
    expect(second.left).toBe(0.5);
    expect(after).not.toBe(input);
    expect(after[0]).not.toBe(first);
    after[0].left = 1;
    expect(first.left).toBe(5);
  });

  it('ages all the clouds, independent of the draw limit', () => {
    const eight = Array.from({ length: 8 }, (_, i) => cloudAt(i * 20, 0, 0));
    const after = aged(eight, 1);
    expect(after).toHaveLength(8);
    expect(after.every((c) => c.left === 39)).toBe(true);
    expect(SMOKE.limit).toBe(40);
  });
});

describe('what a cloud blocks', () => {
  // Keep the geometry cases on a fixed cylinder independent of grenade tuning.
  const fresh = { ...cloudAt(0, 0, 0), radius: 3.5 };

  it('blocks a straight line through its middle at any height between the ground and its top', () => {
    expect(blocks(fresh, at(-10, 2, 0), at(10, 2, 0))).toBe(true);
    expect(blocks(fresh, at(-10, 0, 0), at(10, 0, 0))).toBe(true);
    expect(blocks(fresh, at(-10, 4.6, 0), at(10, 4.6, 0))).toBe(true);
    expect(blocks(fresh, at(-10, 0.1, 0.1), at(10, 4.5, 0.1))).toBe(true);
  });

  it('blocks in either direction, and does not care which end is called from', () => {
    const [a, b] = [at(-10, 2, 1), at(10, 2, 1)];
    expect(blocks(fresh, a, b)).toBe(blocks(fresh, b, a));
    expect(blocks(fresh, a, b)).toBe(true);
    const [c, d] = [at(-10, 6, 1), at(10, 6, 1)];
    expect(blocks(fresh, c, d)).toBe(blocks(fresh, d, c));
    expect(blocks(fresh, c, d)).toBe(false);
    const [entering, inside] = [at(-10, 2, 0), at(-2, 2, 0)];
    expect(blocks(fresh, entering, inside)).toBe(true);
    expect(blocks(fresh, inside, entering)).toBe(true);
  });

  it('stops at the cylinder top and starts at its base, with no smoke above or below', () => {
    expect(blocks(fresh, at(-10, 4.61, 0), at(10, 4.61, 0))).toBe(false);
    expect(blocks(fresh, at(-10, 10, 0), at(10, 10, 0))).toBe(false);
    expect(blocks(fresh, at(-10, -0.01, 0), at(10, -0.01, 0))).toBe(false);
    expect(blocks(fresh, at(-10, -5, 0), at(10, -5, 0))).toBe(false);
    // Even a long diagonal that crosses the footprint is clear if it is above the top the whole time.
    expect(blocks(fresh, at(-10, 10, 0), at(0, 6, 0))).toBe(false);
    expect(blocks(fresh, at(-10, -3, 0), at(0, -1, 0))).toBe(false);
  });

  it('meets the top and bottom faces inclusively', () => {
    expect(blocks(fresh, at(-10, 4.599, 0), at(10, 4.599, 0))).toBe(true);
    expect(blocks(fresh, at(-10, 0.001, 0), at(10, 0.001, 0))).toBe(true);
    expect(blocks(fresh, at(0, 4.6, 0), at(0, 4.6, 0))).toBe(true);
    expect(blocks(fresh, at(0, 0, 0), at(0, 0, 0))).toBe(true);
    expect(blocks(fresh, at(0, 4.6001, 0), at(0, 4.6001, 0))).toBe(false);
    expect(blocks(fresh, at(0, -0.0001, 0), at(0, -0.0001, 0))).toBe(false);
  });

  it('does not block a line that passes outside its radius', () => {
    expect(blocks(fresh, at(-10, 2, 3.51), at(10, 2, 3.51))).toBe(false);
    expect(blocks(fresh, at(-10, 2, -3.51), at(10, 2, -3.51))).toBe(false);
    expect(blocks(fresh, at(3.51, 2, -10), at(3.51, 2, 10))).toBe(false);
    // A diagonal that misses the footprint even though both axes cross its extent.
    expect(blocks(fresh, at(-10, 2, 8), at(10, 2, 8))).toBe(false);
    expect(blocks(fresh, at(-10, 2, 6), at(10, 2, 6))).toBe(false);
    // Inside the footprint circle, not merely inside its bounding square.
    expect(blocks(fresh, at(2.6, 2, 2.6), at(2.6, 2, 2.6))).toBe(false);
    expect(blocks(fresh, at(2.4, 2, 2.4), at(2.4, 2, 2.4))).toBe(true);
  });

  it('blocks only where the segment actually is: a line behind or alongside the cloud misses it', () => {
    // Stops short of the smoke, on the far side or the near side.
    expect(blocks(fresh, at(-10, 2, 0), at(-3.6, 2, 0))).toBe(false);
    expect(blocks(fresh, at(3.6, 2, 0), at(10, 2, 0))).toBe(false);
    expect(blocks(fresh, at(-10, 2, 0), at(-20, 2, 0))).toBe(false);
    expect(blocks(fresh, at(10, 2, 0), at(20, 2, 0))).toBe(false);
    // Alongside it: parallel to the axis but outside the circle.
    expect(blocks(fresh, at(-10, 2, 4), at(10, 2, 4))).toBe(false);
    expect(blocks(fresh, at(4, 2, -10), at(4, 2, 10))).toBe(false);
  });

  it('counts endpoints inside the cylinder, and the point between two equal endpoints', () => {
    expect(blocks(fresh, at(0, 2, 0), at(10, 2, 0))).toBe(true);
    expect(blocks(fresh, at(10, 2, 0), at(0, 2, 0))).toBe(true);
    expect(blocks(fresh, at(0, 2, 0), at(0, 2, 0))).toBe(true);
    expect(blocks(fresh, at(-1, 3, 1), at(1, 1, -1))).toBe(true);
    expect(blocks(fresh, at(0, 2, 0), at(0, 2, 3.49))).toBe(true);
    expect(blocks(fresh, at(0, 2, 0), at(0, 2, 3.51))).toBe(true);
    expect(blocks(fresh, at(3.49, 2, 0), at(3.51, 2, 0))).toBe(true);
    // A very short segment that only reaches the rim from inside still counts.
    expect(blocks(fresh, at(3.4, 2, 0), at(3.55, 2, 0))).toBe(true);
    expect(blocks(fresh, at(3.55, 2, 0), at(4, 2, 0))).toBe(false);
    // Neither endpoint is inside, yet the short piece between them crosses the smoke.
    expect(blocks(fresh, at(-3.6, 2, 0), at(-3.4, 2, 0))).toBe(true);
    expect(blocks(fresh, at(3.4, 2, 0), at(3.6, 2, 0))).toBe(true);
  });

  it('handles vertical lines: straight down the middle blocks, off to the side does not', () => {
    expect(blocks(fresh, at(0, -5, 0), at(0, 10, 0))).toBe(true);
    expect(blocks(fresh, at(0, 10, 0), at(0, -5, 0))).toBe(true);
    expect(blocks(fresh, at(0, 1, 0), at(0, 3, 0))).toBe(true);
    expect(blocks(fresh, at(1, 0, -1), at(1, 10, -1))).toBe(true);
    // Vertical, inside the footprint, but ending below the smoke or starting above it.
    expect(blocks(fresh, at(0, -5, 0), at(0, -0.001, 0))).toBe(false);
    expect(blocks(fresh, at(0, 4.601, 0), at(0, 10, 0))).toBe(false);
    expect(blocks(fresh, at(0, 4.601, 0), at(0, 20, 0))).toBe(false);
    expect(blocks(fresh, at(0, 4.6, 0), at(0, 10, 0))).toBe(true);
    expect(blocks(fresh, at(0, -5, 0), at(0, 0, 0))).toBe(true);
    // Vertical, beside the cylinder.
    expect(blocks(fresh, at(3.51, -5, 0), at(3.51, 10, 0))).toBe(false);
    expect(blocks(fresh, at(2.6, 0, 2.6), at(2.6, 10, 2.6))).toBe(false);
    expect(blocks(fresh, at(3.5, 0, 0), at(3.5, 10, 0))).toBe(true);
  });

  it('treats grazing the side or the rim as touching the smoke', () => {
    // Horizontal tangent: the line just kisses the side of the cylinder at its widest point.
    expect(blocks(fresh, at(-10, 2, 3.5), at(10, 2, 3.5))).toBe(true);
    expect(blocks(fresh, at(10, 2, 3.5), at(-10, 2, 3.5))).toBe(true);
    expect(blocks(fresh, at(-10, 2, 3.5001), at(10, 2, 3.5001))).toBe(false);
    // Tangent at an angle, from any direction: the line touches the circle at one point.
    for (const angle of [0.3, 0.7, 1.1, 2.2, 4.1, 5.5]) {
      const [nx, nz] = [Math.cos(angle), Math.sin(angle)];
      const [tx, tz] = [-nz, nx];
      const touch = at(3.5 * nx, 2, 3.5 * nz);
      const from = at(touch.x - 8 * tx, 2, touch.z - 8 * tz);
      const to = at(touch.x + 8 * tx, 2, touch.z + 8 * tz);
      expect(blocks(fresh, from, to)).toBe(true);
      const clear = at(3.51 * nx, 2, 3.51 * nz);
      expect(blocks(fresh, at(clear.x - 8 * tx, 2, clear.z - 8 * tz), at(clear.x + 8 * tx, 2, clear.z + 8 * tz))).toBe(
        false,
      );
    }
    // Grazing the top rim at the exact corner of the height slab and the circle.
    expect(blocks(fresh, at(-10, 4.6, 3.5), at(10, 4.6, 3.5))).toBe(true);
    // A sloping line that crosses the side tangent exactly at the top rim.
    expect(blocks(fresh, at(-10, 9.2, 3.5), at(10, 0, 3.5))).toBe(true);
    expect(blocks(fresh, at(10, 9.2, 3.5), at(-10, 0, 3.5))).toBe(true);
    expect(blocks(fresh, at(-10, 9.2, -3.5), at(10, 0, -3.5))).toBe(true);
    // A hand higher at both ends misses the top rim.
    expect(blocks(fresh, at(-10, 9.21, 3.5), at(10, 0.01, 3.5))).toBe(false);
    // A line that only crosses the footprint at the height where the smoke has already ended misses it.
    expect(blocks(fresh, at(-3.5, 4.7, 3.5), at(3.5, 4.7, 3.5))).toBe(false);
  });

  it('needs the same stretch of the segment to be inside the circle and inside the height range', () => {
    // Inside the height while outside the footprint, then inside the footprint while above the top.
    expect(blocks(fresh, at(-10, -1, 0), at(0, 9, 0))).toBe(false);
    // The reverse slope arrives in the footprint while low enough.
    expect(blocks(fresh, at(-10, 9, 0), at(0, -1, 0))).toBe(true);
    // A gentle climb that enters the smoke's footprint below ground and leaves it inside the slab.
    expect(blocks(fresh, at(-10, -3.5, 0), at(10, 3.5, 0))).toBe(true);
    // A long line from deep below to high above passes through the slab while inside the footprint.
    expect(blocks(fresh, at(-10, -10, 0), at(10, 10, 0))).toBe(true);
    // A diagonal that climbs through the slab and the footprint at once.
    expect(blocks(fresh, at(-10, -10, -10), at(10, 10, 10))).toBe(true);
    // Rising sideways: it is inside the height range only before it reaches the footprint, and above the
    // top by the time it gets there. Reversing the line does not change that.
    expect(blocks(fresh, at(-10, -1, -10), at(10, 19, 10))).toBe(false);
    expect(blocks(fresh, at(10, 19, 10), at(-10, -1, -10))).toBe(false);
    // The same line with a gentler climb is still inside the smoke where it crosses the footprint.
    expect(blocks(fresh, at(-10, -1, -10), at(10, 9, 10))).toBe(true);
    expect(blocks(fresh, at(-10, 5, -10), at(10, 9, 10))).toBe(false);
  });

  it('uses each cloud’s own radius and height rather than the default grenade size', () => {
    const small: SmokeCloud = { ...fresh, x: 5, y: 1, z: -3, radius: 1, height: 2, left: 10 };
    expect(blocks(small, at(5 - 10, 2, -3), at(5 + 10, 2, -3))).toBe(true);
    expect(blocks(small, at(5, 2, -3 - 10), at(5, 2, -3 + 10))).toBe(true);
    // Inside the default height (4.6 m) but above this cloud's 2 m top.
    expect(blocks(small, at(5 - 10, 3.01, -3), at(5 + 10, 3.01, -3))).toBe(false);
    expect(blocks(small, at(5, 3.01, -3), at(5, 3.01, -3))).toBe(false);
    // Inside the default radius but outside this cloud's 1 m radius.
    expect(blocks(small, at(5 - 10, 2, -3 + 1.01), at(5 + 10, 2, -3 + 1.01))).toBe(false);
    expect(blocks(small, at(5, 2, -3 + 1.5), at(5, 3, -3 + 1.5))).toBe(false);
    expect(blocks(small, at(5 - 10, 2, -3 + 0.99), at(5 + 10, 2, -3 + 0.99))).toBe(true);
    // Below this cloud's base, even though it would be underground for the default one.
    const tall: SmokeCloud = { ...fresh, x: 5, y: 2, z: -3, radius: 2, height: 3 };
    expect(blocks(tall, at(5 - 10, 0.5, -3), at(5 + 10, 0.5, -3))).toBe(false);
    expect(blocks(tall, at(5 - 10, 2, -3), at(5 + 10, 2, -3))).toBe(true);
    expect(blocks(tall, at(5 - 10, 5, -3), at(5 + 10, 5, -3))).toBe(true);
    expect(blocks(tall, at(5 - 10, 5.01, -3), at(5 + 10, 5.01, -3))).toBe(false);
    expect(blocks(tall, at(5 - 10, 3, -3 + 2), at(5 + 10, 3, -3 + 2))).toBe(true);
    expect(blocks(tall, at(5 - 10, 3, -3 + 2.01), at(5 + 10, 3, -3 + 2.01))).toBe(false);
  });
});

describe('smoke in the way', () => {
  it('is clear with no clouds, and with clouds that miss the line', () => {
    const fresh = cloudAt(0, 0, 0);
    const [from, to] = [at(-10, 2, 0), at(10, 2, 0)];
    expect(obscured(from, to, [])).toBe(false);
    expect(obscured(at(-10, 2, 6), at(10, 2, 6), [fresh])).toBe(false);
    expect(obscured(at(-10, 2, 0), at(-6, 2, 0), [fresh])).toBe(false);
    expect(obscured(at(0, 2, 6), at(0, 10, 6), [fresh])).toBe(false);
  });

  it('is hidden if any one of several clouds is in the way, wherever it is in the list', () => {
    const [from, to] = [at(-20, 2, 0), at(20, 2, 0)];
    const early = cloudAt(-8, 0, 0);
    const later = cloudAt(7, 0, 0);
    const elsewhere = cloudAt(0, 0, 30);
    expect(obscured(from, to, [elsewhere])).toBe(false);
    expect(obscured(from, to, [elsewhere, early])).toBe(true);
    expect(obscured(from, to, [early, elsewhere])).toBe(true);
    expect(obscured(from, to, [elsewhere, later])).toBe(true);
    expect(obscured(from, to, [early, later])).toBe(true);
    expect(obscured(to, from, [elsewhere, later])).toBe(true);
    // A cloud on the line but beyond the end of the segment does not hide it.
    expect(obscured(from, to, [cloudAt(-30, 0, 0), cloudAt(30, 0, 0)])).toBe(false);
  });

  it('works through the aged list: hidden while a cloud has time left, clear once it has gone', () => {
    const [from, to] = [at(-10, 2, 0), at(10, 2, 0)];
    let clouds = [cloudAt(0, 0, 0)];
    expect(obscured(from, to, clouds)).toBe(true);
    clouds = aged(clouds, 39);
    expect(clouds).toHaveLength(1);
    expect(obscured(from, to, clouds)).toBe(true);
    clouds = aged(clouds, 1);
    expect(clouds).toEqual([]);
    expect(obscured(from, to, clouds)).toBe(false);
  });
});
