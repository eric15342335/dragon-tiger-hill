import { expect, it } from 'vitest';

import { Flashbang } from '../../src/logic/flashbang';

it('fades to white and back over one second of game time', () => {
  const flash = new Flashbang();
  expect(flash.opacity).toBe(0);
  flash.burst();
  expect(flash.opacity).toBe(0);
  flash.update(0.05);
  expect(flash.opacity).toBeCloseTo(0.5);
  flash.update(0.05);
  expect(flash.opacity).toBe(1);
  flash.update(0.5);
  expect(flash.opacity).toBeCloseTo(1);
  flash.update(0.2);
  expect(flash.opacity).toBeCloseTo(0.5);
  flash.update(0.2);
  expect(flash.opacity).toBe(0);
});

it('refreshes only the stuns in a second flash and clears them all on restart', () => {
  const flash = new Flashbang();
  const near = { stunned: false };
  const far = { stunned: false };
  flash.stun(near);
  flash.stun(far);
  flash.update(3);
  flash.stun(near);
  flash.update(2);
  expect(far.stunned).toBe(false);
  expect(near.stunned).toBe(true);
  flash.update(3);
  expect(near.stunned).toBe(false);
  flash.burst();
  flash.stun(near);
  flash.update(0.2);
  flash.clear();
  expect(flash.opacity).toBe(0);
  expect(near.stunned).toBe(false);
});
