import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  arrest,
  COLD,
  cool,
  CRIMES,
  forceFor,
  GRAB,
  grabs,
  HATED,
  heatLevel,
  offend,
  SIGNALS,
  signalFor,
  stormFor,
} from '../../src/logic/heat';

const points = fc.double({ min: 0, max: 100, noNaN: true });

describe('signals', () => {
  it.each([
    [0, 0],
    [7.9, 0],
    [8, 1],
    [25.9, 1],
    [26, 3],
    [53.9, 3],
    [54, 8],
    [74, 9],
    [94.9, 9],
    [95, 10],
    [100, 10],
  ])('%s points hoists signal %s', (p, signal) => {
    expect(signalFor(p)).toBe(signal);
  });
  it('only ever hoists signals the Observatory has', async () => {
    await fc.assert(fc.property(points, (p) => SIGNALS.includes(signalFor(p))));
  });
  it('sends more officers as the level rises', () => {
    const totals = [0, 8, 26, 54, 74, 95].map((p) => forceFor(p).foot + forceFor(p).cars);
    expect(totals).toEqual([0, 2, 5, 8, 10, 12]);
  });
  it('sends better shots from signal 9', () => {
    expect([54, 74, 95].map((p) => forceFor(p).skill)).toEqual([0.5, 0.6, 0.6]);
  });
  it('sends nobody who shoots at signal 1', () => {
    expect(forceFor(8)).toMatchObject({ armed: false, skill: 0 });
  });
});

describe('offending and cooling', () => {
  it('adds the crime, forgets how long you were hidden, and caps at 100', () => {
    expect(offend({ points: 10, unseen: 5 }, 'ram')).toEqual({ points: 10 + CRIMES.ram, unseen: 0 });
    expect(offend({ points: 99, unseen: 0 }, 'wreck').points).toBe(100);
  });
  it('goes from signal 8 up one signal at a time, and not at once', () => {
    let h = { points: 60, unseen: 0 };
    h = offend(h, 'vault');
    expect(signalFor(h.points)).toBe(9);
    expect(signalFor(offend(h, 'vault', 5).points)).toBe(9);
    expect(signalFor(offend(h, 'vault', 6).points)).toBe(10);
    // and from below to signal 8 at the most
    expect(signalFor(offend({ points: 50, unseen: 0 }, 'vault').points)).toBe(8);
  });
  it('never forgives anything for a further crime', async () => {
    await fc.assert(
      fc.property(points, points, (p, risen) => offend({ points: p, unseen: 0 }, 'murder', risen).points >= p),
    );
  });
  it('holds steady while an officer can see you', () => {
    expect(cool({ points: 30, unseen: 6 }, 1, true)).toEqual({ points: 30, unseen: 0 });
  });
  it('waits before falling, then falls steadily', () => {
    expect(cool({ points: 30, unseen: 0 }, 12, false).points).toBe(30);
    expect(cool({ points: 30, unseen: 12 }, 1, false)).toEqual({ points: 25.5, unseen: 13 });
  });
  it('starts to fall later the higher the signal, and at 10 as soon as at 9', () => {
    const waits = [10, 30, 60, 75, 95].map((p) => forceFor(p).search);
    expect(waits).toEqual(waits.toSorted((a, b) => a - b));
    expect(waits.slice(2)).toEqual([12, 18, 18]);
    for (const p of [10, 30, 60, 75, 95]) {
      const { search } = forceFor(p);
      expect(cool({ points: p, unseen: search - 1 }, 1, false).points).toBe(p);
      expect(cool({ points: p, unseen: search - 0.5 }, 1, false).points).toBeLessThan(p);
    }
  });
  it('falls by time, not by frame', () => {
    expect(cool({ points: 30, unseen: 20 }, 0.5, false).points).toBeCloseTo(27.75);
    // the frame in which the wait ends only counts from there
    expect(cool({ points: 30, unseen: 11.6 }, 0.5, false).points).toBeCloseTo(29.55);
  });
  it('falls at the pace it is given, after the same wait', () => {
    expect(cool({ points: 30, unseen: 12 }, 1, false, 0.5)).toEqual({ points: 27.75, unseen: 13 });
    expect(cool({ points: 30, unseen: 0 }, 12, false, 0.5).points).toBe(30);
    expect(cool({ points: 30, unseen: 20 }, 1, true, 0.5)).toEqual({ points: 30, unseen: 0 });
  });
  it('returns to cold and stays there', () => {
    expect(cool({ points: 1, unseen: 20 }, 1, false).points).toBe(0);
    expect(cool({ points: 0, unseen: 4 }, 1, false)).toBe(COLD);
  });
});

describe('storm', () => {
  it('is calm without trouble and full at the top', () => {
    expect(stormFor(0, 0)).toBe(0);
    expect(stormFor(100, 0)).toBe(1);
    expect(stormFor(95, 0)).toBe(1);
  });
  it('starts each level at its own strength and climbs halfway to the next', () => {
    expect(stormFor(26, 0)).toBeCloseTo(0.4);
    expect(stormFor(40, 0)).toBeCloseTo(0.47);
  });
  it('never drops below the forecast or falls as trouble rises', async () => {
    await fc.assert(
      fc.property(points, points, fc.double({ min: 0, max: 1, noNaN: true }), (a, b, forecast) => {
        const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
        return stormFor(lo, forecast) >= forecast && stormFor(hi, forecast) >= stormFor(lo, forecast) - 1e-9;
      }),
    );
  });
});

describe('arrest', () => {
  it('is what armed officers try only when you are nearly down, calm and not hated', () => {
    const weak = { armed: true, health: 30, killings: 0, quiet: 9, before: false };
    expect(grabs(weak)).toBe(true);
    expect(grabs({ ...weak, health: 60 })).toBe(false);
    expect(grabs({ ...weak, quiet: 1 })).toBe(false);
    expect(grabs({ ...weak, killings: HATED })).toBe(false);
    expect(grabs({ ...weak, armed: false, health: 100, killings: HATED })).toBe(true);
  });
  it('does not change their minds at every scratch', () => {
    const middling = { armed: true, health: 42, killings: 0, quiet: 9 };
    expect([true, false].map((before) => grabs({ ...middling, before }))).toEqual([true, false]);
  });
  it('fills only when an officer is close and you are slow', () => {
    const still = { distance: 1.5, speed: 0, riding: false, armed: false };
    expect(arrest(0.2, 0.45, still)).toBeCloseTo(0.3);
    expect(arrest(0.5, 0.11, { ...still, distance: GRAB })).toBeCloseTo(0.4);
    expect(arrest(0.5, 0.11, { ...still, speed: 5 })).toBeCloseTo(0.4);
    expect(arrest(0.2, 0.7, { ...still, riding: true })).toBeCloseTo(0.3);
  });
  it('gives you more than four seconds to break away, and lets go of someone sprinting off', () => {
    const held = { distance: 1, speed: 0, riding: false, armed: false };
    expect(arrest(0, 4, held)).toBeLessThan(1);
    expect(arrest(0.9, 1, { ...held, speed: 7.8 })).toBe(0);
  });
  it('stops a jogger while officers are unarmed, but not one who sprints or drives, nor once they shoot', () => {
    const jog = { distance: 1, speed: 4.3, riding: false, armed: false };
    expect(arrest(0.5, 0.45, jog)).toBeCloseTo(0.6);
    expect(arrest(0.5, 0.11, { ...jog, speed: 7.8 })).toBeCloseTo(0.4);
    expect(arrest(0.5, 0.11, { ...jog, riding: true })).toBeCloseTo(0.4);
    expect(arrest(0.5, 0.11, { ...jog, armed: true })).toBeCloseTo(0.4);
    expect(arrest(0.2, 0.45, { ...jog, armed: true, speed: 2.1 })).toBeCloseTo(0.3);
  });
  it('stays between empty and full', () => {
    expect(arrest(0.9, 5, { distance: 0, speed: 0, riding: false, armed: false })).toBe(1);
    expect(arrest(0.1, 5, { distance: 99, speed: 0, riding: false, armed: false })).toBe(0);
  });
  it('agrees with heatLevel at zero', () => {
    expect(heatLevel(0)).toBe(0);
  });
});
