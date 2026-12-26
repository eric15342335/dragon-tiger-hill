import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { GUNS, take, UNARMED } from '../../src/logic/arms';
import { expected, HEAL, loss, offers, PILL, purse, spoils, takings, VEST } from '../../src/logic/economy';
import { CRIMES, signalFor } from '../../src/logic/heat';
import { deliveryClock, deliveryPay } from '../../src/logic/jobs';
import { ARMOUR } from '../../src/logic/vitals';
import { recess } from '../../src/logic/wat';

const arms = take(UNARMED, 'pistol', 12);
const chance = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });

describe('counters', () => {
  it('sell rounds for guns you own and the other guns themselves', () => {
    const list = offers('dealer', { arms, health: 100, armour: 0, cash: 10_000 });
    expect(list.map((o) => o.kind)).toEqual(['rounds', 'gun', 'gun', 'gun', 'gun', 'gun', 'rounds', 'armour']);
  });
  it('sell a gun with two magazines, and more rounds one magazine at a time', () => {
    const list = offers('dealer', { arms, health: 100, armour: 0, cash: 10_000 });
    expect(list.map((o) => ('count' in o ? o.count : 0))).toEqual([
      GUNS.pistol.magazine,
      GUNS.smg.magazine * 2,
      GUNS.shotgun.magazine * 2,
      GUNS.rifle.magazine * 2,
      GUNS.sniper.magazine * 2,
      GUNS.rpg.magazine * 2,
      GUNS.grenade.magazine,
      0,
    ]);
    const [rounds] = list;
    expect(offers('dealer', { arms, health: 100, armour: 0, cash: rounds.price })[0].ok).toBe(true);
    expect(offers('dealer', { arms, health: 100, armour: 0, cash: rounds.price - 1 })[0].ok).toBe(false);
  });
  it('prices the RPG at 9,000 with two warheads and 1,500 per extra warhead until full', () => {
    const fresh = offers('dealer', { arms: UNARMED, health: 100, armour: 0, cash: 9_000 }).find(
      (o) => 'gun' in o && o.gun === 'rpg',
    );
    expect(fresh).toEqual({ kind: 'gun', gun: 'rpg', count: 2, price: 9_000, full: false, ok: true });
    const owned = offers('dealer', { arms: take(UNARMED, 'rpg', 1), health: 100, armour: 0, cash: 1_500 }).find(
      (o) => 'gun' in o && o.gun === 'rpg',
    );
    expect(owned).toEqual({ kind: 'rounds', gun: 'rpg', count: 1, price: 1_500, full: false, ok: true });
    const full = offers('dealer', { arms: take(UNARMED, 'rpg', 5), health: 100, armour: 0, cash: 20_000 }).find(
      (o) => 'gun' in o && o.gun === 'rpg',
    );
    expect(full).toEqual({ kind: 'rounds', gun: 'rpg', count: 1, price: 1_500, full: true, ok: false });
  });
  it('list nothing in a shop, which is only there to be robbed, and a cure and a pill in the clinic', () => {
    expect(offers('shop', { arms, health: 40, armour: 0, cash: 10_000 })).toEqual([]);
    expect(offers('clinic', { arms, health: 40, armour: 0, cash: HEAL })).toEqual([
      { kind: 'heal', price: HEAL, ok: true },
      { kind: 'pill', price: PILL, ok: false },
    ]);
    expect(offers('clinic', { arms, health: 100, armour: 0, cash: PILL })).toEqual([
      { kind: 'heal', price: HEAL, ok: false },
      { kind: 'pill', price: PILL, ok: true },
    ]);
  });
  it('refuse what you cannot pay for or cannot carry', () => {
    expect(offers('dealer', { arms, health: 100, armour: 0, cash: 0 }).every((o) => !o.ok)).toBe(true);
    const full = take(arms, 'pistol', 999);
    expect(offers('dealer', { arms: full, health: 100, armour: 0, cash: 10_000 })[0]).toMatchObject({
      ok: false,
      full: true,
    });
  });
  it('never sell a lot that the pockets can only take part of', () => {
    const nearly = take(arms, 'pistol', 95);
    expect(offers('dealer', { arms: nearly, health: 100, armour: 0, cash: 10_000 })[0].ok).toBe(false);
    const just = take(arms, 'pistol', 84);
    expect(offers('dealer', { arms: just, health: 100, armour: 0, cash: 10_000 })[0].ok).toBe(true);
  });
  it('heal only the hurt, for money', () => {
    expect(offers('clinic', { arms, health: 100, armour: 0, cash: HEAL })[0].ok).toBe(false);
    expect(offers('clinic', { arms, health: 40, armour: 0, cash: HEAL })[0].ok).toBe(true);
    expect(offers('clinic', { arms, health: 40, armour: 0, cash: HEAL - 1 })[0].ok).toBe(false);
  });
  it('sell one set of armour at a time, at the gun dealer only', () => {
    const vest = (armour: number, cash: number) =>
      offers('dealer', { arms, health: 100, armour, cash }).find((o) => o.kind === 'armour');
    expect(vest(0, 800)).toEqual({ kind: 'armour', price: VEST, ok: true });
    expect(vest(0, 799)?.ok).toBe(false);
    expect(vest(ARMOUR, 10_000)?.ok).toBe(false);
    expect(vest(ARMOUR - 1, 10_000)?.ok).toBe(true);
    expect(offers('clinic', { arms, health: 40, armour: 0, cash: 10_000 })).toHaveLength(2);
  });
  it('make the first chapter pay for several magazines', () => {
    const [rounds] = offers('dealer', { arms, health: 100, armour: 0, cash: 600 });
    expect(Math.floor(600 / rounds.price)).toBeGreaterThanOrEqual(5);
  });
});

describe('robberies', () => {
  const HAULS = ['till', 'safe', 'vault'] as const;
  it('pay more for more trouble', () => {
    const sums = HAULS.map((h) => expected(h, 0));
    expect(sums).toEqual([800, 1300, 2000]);
    const points = HAULS.map((h) => CRIMES[h]);
    expect(points).toEqual(points.toSorted((a, b) => a - b));
    expect(HAULS.map((h) => signalFor(CRIMES[h]))).toEqual([3, 3, 8]);
  });
  it('pay a quarter more for each notch already up, and no more than double', () => {
    expect([0, 1, 2, 3, 4, 5].map((level) => expected('till', level))).toEqual([800, 1000, 1200, 1400, 1600, 1600]);
  });
  it('vary on a bell curve, never by more than a third', async () => {
    // the first chance is how far from the usual sum, the second which way
    expect([takings('safe', 0, 0, 0.3), takings('safe', 0, 0.4, 0), takings('safe', 0, 0.4, 0.5)]).toEqual([
      1300, 1520, 1080,
    ]);
    await fc.assert(
      fc.property(fc.constantFrom(...HAULS), fc.nat(5), chance, chance, (haul, level, a, b) => {
        const usual = expected(haul, level);
        expect(Math.abs(takings(haul, level, a, b) - usual)).toBeLessThanOrEqual(usual / 3 + 5);
      }),
    );
  });
});

describe('a pedestrian', () => {
  it('has $5 to $30 on them, in fives', () => {
    expect([purse(0), purse(0.5), purse(0.999)]).toEqual([5, 20, 30]);
  });
});

describe('a fallen boss', () => {
  it('leaves money, a quarter more or less, and arms, Max Hung more than Sung', () => {
    expect([0, 0.5, 1].map((c) => spoils('sung', false, c).cash)).toEqual([1500, 2000, 2500]);
    expect([0, 0.5, 1].map((c) => spoils('wat', false, c).cash)).toEqual([1130, 1500, 1880]);
    expect(spoils('sung', false, 0).arms).toEqual([['grenade', 2]]);
    expect(spoils('wat', false, 0).arms).toEqual([
      ['sniper', 10],
      ['grenade', 2],
    ]);
  });
  it('leaves $300 more for a sniper rifle you already have', () => {
    expect(spoils('wat', true, 0.5).cash).toBe(1800);
    expect(spoils('sung', true, 0.5).cash).toBe(2000);
  });
  it('is not worth waiting for: a delivery round pays more a minute', () => {
    const round = deliveryPay(1500, 0, 0.5) / deliveryClock(1500);
    expect(spoils('wat', true, 0.5).cash / recess(0.5)).toBeLessThan(round);
  });
});

it('costs more of your cash to be caught the higher the signal is', () => {
  // no signal, then 1, 3, 8, 9 and 10
  expect([0, 1, 2, 3, 4, 5].map((level) => loss(1000, level))).toEqual([100, 100, 100, 250, 400, 400]);
});
it('never costs the rich more than $4,000, nor the poor anything', () => {
  expect(loss(5000, 4)).toBe(2000);
  expect(loss(20_000, 4)).toBe(4000);
  expect(loss(0, 5)).toBe(0);
});
