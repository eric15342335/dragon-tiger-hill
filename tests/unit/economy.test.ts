import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { rng } from '../../src/core/rng';
import { ammoFor, type Arms, GUNS, room, rounds as ammo, take, UNARMED } from '../../src/logic/arms';
import {
  CLAYPOT,
  expected,
  HEAL,
  loss,
  offers,
  PILL,
  purse,
  scrap,
  search,
  SMOKE_GRENADE,
  spoils,
  takings,
  VEST,
} from '../../src/logic/economy';
import { CRIMES, signalFor } from '../../src/logic/heat';
import { deliveryClock, deliveryPay } from '../../src/logic/jobs';
import { ARMOUR } from '../../src/logic/vitals';
import { recess } from '../../src/logic/wat';

const arms = take(UNARMED, 'pistol', 12);
const chance = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
const stock = (a: Arms, cash: number) => offers('dealer', { arms: a, health: 100, armour: 0, cash });
const smokeAt = (a: Arms, cash: number) => stock(a, cash).find((o) => 'gun' in o && o.gun === 'smoke');
const flash = (a: Arms, cash: number) => stock(a, cash).at(-2);

describe('counters', () => {
  it('sell rounds for guns you own and the other guns themselves', () => {
    const list = offers('dealer', { arms, health: 100, armour: 0, cash: 10_000 });
    expect(list.map((o) => o.kind)).toEqual([
      'rounds',
      'gun',
      'gun',
      'gun',
      'gun',
      'gun',
      'gun',
      'rounds',
      'rounds',
      'rounds',
      'armour',
    ]);
  });
  it('sell a gun with two magazines, and more rounds one magazine at a time', () => {
    const list = offers('dealer', { arms, health: 100, armour: 0, cash: 10_000 });
    expect(list.map((o) => ('count' in o ? o.count : 0))).toEqual([
      GUNS.pistol.magazine,
      GUNS.tec9.magazine * 2,
      GUNS.smg.magazine * 2,
      GUNS.shotgun.magazine * 2,
      GUNS.rifle.magazine * 2,
      GUNS.sniper.magazine * 2,
      GUNS.rpg.magazine * 2,
      GUNS.grenade.magazine,
      GUNS.smoke.magazine,
      GUNS.flashbang.magazine,
      0,
    ]);
    const [rounds] = list;
    expect(offers('dealer', { arms, health: 100, armour: 0, cash: rounds.price })[0].ok).toBe(true);
    expect(offers('dealer', { arms, health: 100, armour: 0, cash: rounds.price - 1 })[0].ok).toBe(false);
  });
  it('sell the Tec-9 for $450 and refill it with the same packs as the pistol', () => {
    expect(stock(UNARMED, 449)[1]).toMatchObject({ gun: 'tec9', ok: false });
    expect(stock(UNARMED, 450)[1]).toMatchObject({ kind: 'gun', gun: 'tec9', price: 450, count: 36, ok: true });
    const tec = take(UNARMED, 'tec9', 36);
    expect(stock(tec, 50)[1]).toMatchObject({ kind: 'rounds', gun: 'tec9', count: 12, price: 50, ok: true });
    const both = stock(take(tec, 'pistol', 24), 50);
    expect(both[0]).toMatchObject({ kind: 'rounds', gun: 'pistol', count: 12, price: 50, ok: true });
    expect(both[1]).toMatchObject({ kind: 'rounds', gun: 'tec9', count: 12, price: 50, ok: true });
    expect(stock(take(arms, 'pistol', 96), 450)[1]).toMatchObject({ gun: 'tec9', count: 18, ok: true });
    expect(stock(take(tec, 'tec9', 96), 50)[1]).toMatchObject({ kind: 'rounds', full: true, ok: false });
  });
  it('sell one flashbang for $200, subject to cash and its own pocket limit', () => {
    expect(flash(UNARMED, 200)).toEqual({
      kind: 'rounds',
      gun: 'flashbang',
      count: 1,
      price: 200,
      full: false,
      ok: true,
    });
    expect(flash(arms, 199)).toMatchObject({ ok: false, full: false });
    expect(flash(take(arms, 'smoke', 99), 200)).toMatchObject({ ok: true });
    expect(flash(take(arms, 'flashbang', 99), 200)).toMatchObject({ ok: false, full: true });
  });
  it('sell smoke grenades one at a time for $300, between grenades and flashbangs', () => {
    const list = offers('dealer', { arms, health: 100, armour: 0, cash: 10_000 });
    expect(SMOKE_GRENADE).toBe(300);
    expect(list).toHaveLength(11);
    expect(list.at(-4)).toMatchObject({ kind: 'rounds', gun: 'grenade', count: 1, price: 200, full: false, ok: true });
    expect(list.at(-3)).toEqual({
      kind: 'rounds',
      gun: 'smoke',
      count: 1,
      price: SMOKE_GRENADE,
      full: false,
      ok: true,
    });
    expect(list.at(-1)).toMatchObject({ kind: 'armour', price: VEST, ok: true });
  });
  it('keep selling smoke one at a time when you already own some, even alongside grenades', () => {
    const owned = take(take(arms, 'smoke', 3), 'grenade', 2);
    const list = offers('dealer', { arms: owned, health: 100, armour: 0, cash: 10_000 });
    expect(list.at(-3)).toEqual({
      kind: 'rounds',
      gun: 'smoke',
      count: 1,
      price: SMOKE_GRENADE,
      full: false,
      ok: true,
    });
    expect(list.at(-4)).toMatchObject({ kind: 'rounds', gun: 'grenade', count: 1, price: 200, full: false, ok: true });
    // one purchase puts one more smoke in the pocket and leaves the grenades alone
    const bought = take(owned, 'smoke', 1);
    expect(ammo(bought, 'smoke')).toBe(ammo(owned, 'smoke') + 1);
    expect(ammo(bought, 'grenade')).toBe(ammo(owned, 'grenade'));
  });
  it('refuse smoke when you cannot afford it', () => {
    expect(smokeAt(arms, SMOKE_GRENADE - 1)).toEqual({
      kind: 'rounds',
      gun: 'smoke',
      count: 1,
      price: SMOKE_GRENADE,
      full: false,
      ok: false,
    });
    expect(smokeAt(arms, SMOKE_GRENADE)?.ok).toBe(true);
    expect(smokeAt(arms, 0)).toMatchObject({ ok: false, full: false });
  });
  it('refuse smoke when the pockets are full, and only then', () => {
    const full = take(arms, 'smoke', 100);
    expect(room(full, 'smoke')).toBe(0);
    expect(smokeAt(full, 10_000)).toEqual({
      kind: 'rounds',
      gun: 'smoke',
      count: 1,
      price: SMOKE_GRENADE,
      full: true,
      ok: false,
    });
    // cash is not the issue: even rich, a full pocket is full
    expect(smokeAt(full, 0)).toMatchObject({ ok: false, full: true });
    // full smoke pockets do not block the grenade next to them
    const dealer = offers('dealer', { arms: full, health: 100, armour: 0, cash: 10_000 });
    expect(dealer.at(-4)).toMatchObject({
      kind: 'rounds',
      gun: 'grenade',
      count: 1,
      price: 200,
      full: false,
      ok: true,
    });
    // one slot free, with exactly the price, is enough
    const nearly = take(arms, 'smoke', 8);
    expect(room(nearly, 'smoke')).toBe(1);
    expect(smokeAt(nearly, SMOKE_GRENADE)).toMatchObject({ ok: true, full: false });
    expect(smokeAt(nearly, SMOKE_GRENADE - 1)).toMatchObject({ ok: false, full: false });
  });
  it('sell pills until the next one is out of reach', () => {
    const ok = [2 * PILL, PILL, PILL - 1].map((cash) => offers('clinic', { arms, health: 100, armour: 0, cash })[1].ok);
    expect(ok).toEqual([true, true, false]);
  });
  it('prices the RPG at 4,500 with two warheads and 400 per extra warhead until full', () => {
    const fresh = offers('dealer', { arms: UNARMED, health: 100, armour: 0, cash: 4_500 }).find(
      (o) => 'gun' in o && o.gun === 'rpg',
    );
    expect(fresh).toEqual({ kind: 'gun', gun: 'rpg', count: 2, price: 4_500, full: false, ok: true });
    const owned = offers('dealer', { arms: take(UNARMED, 'rpg', 1), health: 100, armour: 0, cash: 400 }).find(
      (o) => 'gun' in o && o.gun === 'rpg',
    );
    expect(owned).toEqual({ kind: 'rounds', gun: 'rpg', count: 1, price: 400, full: false, ok: true });
    const full = offers('dealer', { arms: take(UNARMED, 'rpg', 5), health: 100, armour: 0, cash: 20_000 }).find(
      (o) => 'gun' in o && o.gun === 'rpg',
    );
    expect(full).toEqual({ kind: 'rounds', gun: 'rpg', count: 1, price: 400, full: true, ok: false });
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
    expect(vest(0, 500)).toEqual({ kind: 'armour', price: VEST, ok: true });
    expect(vest(0, 499)?.ok).toBe(false);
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

describe('the dead', () => {
  it('have $20 to $100 on them, in tens', () => {
    expect([purse(0), purse(0.5), purse(0.999)]).toEqual([20, 60, 100]);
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

describe('officers who search you', () => {
  const all = (['pistol', 'smg', 'shotgun', 'rifle', 'sniper'] as const).reduce((a, g) => take(a, g, 40), UNARMED);
  /** A thousand searches with the same luck every time. */
  const often = (from: typeof all, level: number) => {
    const r = rng(7);
    return Array.from({ length: 1000 }, () => search(from, level, r));
  };
  it('find nothing on somebody they were not looking for, nor on somebody unarmed', () => {
    expect(search(all, 0, () => 0)).toBeNull();
    expect(search(take(UNARMED, 'grenade', 3), 5, () => 0)).toBeNull();
  });
  it('take guns and rounds more often the higher the signal', () => {
    const shares = [1, 2, 3, 4, 5].map((level) => {
      const found = often(all, level);
      return [
        found.filter((s) => s?.gun).length / 1000,
        found.filter((s) => s?.rounds.length).length / 1000,
        found.filter((s) => s?.rounds.length === 2).length / 1000,
      ];
    });
    for (const [i, now] of shares.entries())
      for (const [k, share] of now.entries())
        expect(share).toBeGreaterThanOrEqual(shares.at(Math.max(0, i - 1))?.[k] ?? 0);
    expect(shares[0][0]).toBeCloseTo(0.2, 1);
    expect(shares[4].slice(0, 2)).toEqual([1, 1]);
  });
  it('take at worst one gun, all spare rounds for a cheap one, and half of those for another', () => {
    for (const s of often(all, 5)) {
      if (!s) throw new Error('nothing was taken');
      expect(Object.keys(s.arms.loaded)).toHaveLength(4);
      expect(s.rounds.length).toBeLessThanOrEqual(2);
      for (const [i, [gun, count]] of s.rounds.entries()) {
        const had = all.spare[ammoFor(gun)] ?? 0;
        expect(gun).not.toBe(s.gun);
        expect(s.arms.spare[ammoFor(gun)]).toBe(had - count);
        expect(s.arms.loaded[gun]).toBe(all.loaded[gun]);
        const most = i > 0 || gun === 'rifle' || gun === 'sniper' ? Math.ceil(had / 2) : had;
        expect(count).toBeLessThanOrEqual(most);
      }
    }
    expect(
      often(all, 5).some((s) => s?.gun === 'smg' && s.arms.spare.pistol === 0 && s.rounds[1]?.[0] === 'rifle'),
    ).toBe(true);
  });
  it('take cheap guns more often than dear ones, but not nearly always the pistol', () => {
    const gone = often(all, 5).map((s) => s?.gun);
    const share = (gun: string) => gone.filter((g) => g === gun).length / 1000;
    expect(share('pistol')).toBeGreaterThan(0.35);
    expect(share('pistol')).toBeLessThan(0.6);
    expect(share('sniper')).toBeGreaterThan(0.03);
    expect(share('sniper')).toBeLessThan(0.12);
  });
  it('never take the only gun, nor what is loaded in it', () => {
    for (const s of often(take(UNARMED, 'pistol', 40), 5))
      expect(s).toMatchObject({ gun: null, arms: { loaded: { pistol: 12 } } });
  });
  it('leave the shared reserve when taking one of the two pistols', () => {
    const tec = take(UNARMED, 'tec9', 36);
    expect(search(tec, 5, () => 0)).toMatchObject({ gun: null, rounds: [['tec9', 9]], arms: { spare: { pistol: 9 } } });
    const both = take(tec, 'pistol', 12);
    for (const [pick, gun] of [
      [0, 'pistol'],
      [0.99, 'tec9'],
    ] as const) {
      const rolls = [0, pick];
      expect(search(both, 1, () => rolls.shift() ?? 0.99)).toMatchObject({
        gun,
        rounds: [],
        arms: { spare: { pistol: 18 } },
      });
    }
    expect(search(take(tec, 'smg', 30), 5, () => 0)?.arms.spare).toEqual({ smg: 0 });
  });
  it('search the shared reserve only once even when both guns stay', () => {
    const both = take(take(UNARMED, 'tec9', 36), 'pistol', 12);
    const rolls = [0.99];
    expect(search(both, 3, () => rolls.shift() ?? 0)).toMatchObject({
      gun: null,
      rounds: [['pistol', 9]],
      arms: { spare: { pistol: 9 } },
    });
  });
  it('sells takeaway clay pot rice exclusively at the clay pot stall for $400', () => {
    expect(CLAYPOT).toBe(400);
    expect(stock(UNARMED, 10_000).find((o) => 'gun' in o && o.gun === 'claypot')).toBeUndefined();
    expect(offers('claypot', { arms: UNARMED, health: 100, armour: 0, cash: 400 })).toEqual([
      { kind: 'rounds', gun: 'claypot', count: 1, price: 400, full: false, ok: true },
    ]);
    expect(offers('claypot', { arms: UNARMED, health: 100, armour: 0, cash: 399 })).toEqual([
      { kind: 'rounds', gun: 'claypot', count: 1, price: 400, full: false, ok: false },
    ]);
    expect(offers('claypot', { arms: take(UNARMED, 'claypot', 99), health: 100, armour: 0, cash: 10_000 })).toEqual([
      { kind: 'rounds', gun: 'claypot', count: 1, price: 400, full: true, ok: false },
    ]);
  });
  it('never seize throwables, including smoke and flashbangs', () => {
    const ordnance = take(take(take(take(UNARMED, 'smoke', 8), 'grenade', 4), 'flashbang', 2), 'claypot', 2);
    expect(search(ordnance, 5, () => 0)).toBeNull();
    const carrying = take(ordnance, 'pistol', 24);
    const seized = search(carrying, 5, () => 0);
    if (seized === null) throw new Error('expected rounds to be seized from the pistol');
    expect(seized).toMatchObject({ gun: null, rounds: [['pistol', 6]] });
    expect(seized.arms.spare).toEqual({ smoke: 7, grenade: 3, flashbang: 1, claypot: 1, pistol: 6 });
    expect(ammo(seized.arms, 'flashbang')).toBe(2);
    expect(ammo(seized.arms, 'claypot')).toBe(2);
    expect(ammo(seized.arms, 'smoke')).toBe(8);
    expect(ammo(seized.arms, 'grenade')).toBe(4);
  });
});

it('pays half the price for rounds of no use to you', () => {
  expect(scrap('pistol', GUNS.pistol.magazine)).toBe(25);
  expect(scrap('smg', GUNS.smg.magazine * 1.5)).toBe(75);
  expect(scrap('rifle', 0)).toBe(0);
});

it('pays half the dealer price for smoke grenades too', () => {
  expect(scrap('smoke', 1)).toBe(150);
  expect(scrap('smoke', GUNS.smoke.magazine)).toBe(150);
  expect(scrap('smoke', 2)).toBe(300);
  expect(scrap('grenade', 1)).toBe(100);
});
