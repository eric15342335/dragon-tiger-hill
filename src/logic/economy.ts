/** Prices, what each invented counter will sell you, and how long a hold-up takes. No rendering. */
import { type Arms, type Gun, GUNS, ORDER, room } from './arms';
import { clamp } from './math';
import { ARMOUR } from './vitals';

export type Trade = 'dealer' | 'clinic' | 'shop';
/** One lot of rounds, which is a magazine, and a gun, which comes with two of them. */
const ROUNDS: Record<Gun, number> = {
  pistol: 80,
  smg: 150,
  shotgun: 150,
  rifle: 220,
  sniper: 250,
  rpg: 1500,
  grenade: 200,
};
const PIECE: Record<Gun, number> = {
  pistol: 600,
  smg: 2500,
  shotgun: 3000,
  rifle: 6000,
  sniper: 9000,
  rpg: 9000,
  grenade: 200,
};
export const HEAL = 200;
export const VEST = 800;
/** What a ride on a tram costs, however far. */
export const FARE = 5;
/** One ecstasy pill, sold over the counter at the night clinic. */
export const PILL = 300;

export type Offer = { price: number; ok: boolean } & (
  | { kind: 'rounds' | 'gun'; gun: Gun; count: number; full: boolean }
  | { kind: 'heal' }
  | { kind: 'armour' }
  | { kind: 'pill' }
);
/** What a counter lists. `ok` is false for what you cannot pay for or have no use or room for. */
export function offers(trade: Trade, how: { arms: Arms; health: number; armour: number; cash: number }): Offer[] {
  const { arms, health, armour, cash } = how;
  if (trade === 'clinic')
    return [
      { kind: 'heal', price: HEAL, ok: cash >= HEAL && health < 100 },
      { kind: 'pill', price: PILL, ok: cash >= PILL },
    ];
  if (trade === 'shop') return [];
  const guns = ORDER.map((gun): Offer => {
    // grenades are sold one at a time, whether or not you have had one before
    const owned = gun === 'grenade' || arms.loaded[gun] !== undefined;
    const price = owned ? ROUNDS[gun] : PIECE[gun];
    const count = GUNS[gun].magazine * (owned ? 1 : 2);
    const full = room(arms, gun) < count;
    return { kind: owned ? 'rounds' : 'gun', gun, count, price, full, ok: cash >= price && !full };
  });
  return [...guns, { kind: 'armour', price: VEST, ok: cash >= VEST && armour < ARMOUR }];
}

/** Seconds a counter has to be threatened before the till is handed over. */
export const HOLDUP = 3;
/** Real seconds a robbed shop stays shut: six hours on the game's clock. */
export const SHUT = (6 * 60) / 0.42;
/** What a pedestrian has on them, $5 to $30 for a chance from 0 to 1: even without a miss, killing pays less than a side job. */
export const purse = (chance: number) => 5 + Math.floor(chance * 6) * 5;
/** Who leads a crew. */
export const LEADERS = ['sung', 'wat'] as const;
export type Boss = (typeof LEADERS)[number];
/** What each of them usually has on him. The wait for Max Hung pays less a minute than side jobs, let alone robberies. */
const PURSES: Record<Boss, number> = { sung: 2000, wat: 1500 };
/** What a fallen boss leaves: money, up to a quarter more or less, and arms. A sniper rifle you already have is $300 more and rounds. */
export function spoils(who: Boss, sniper: boolean, chance: number): { cash: number; arms: [Gun, number][] } {
  const sum = PURSES[who] + (who === 'wat' && sniper ? 300 : 0);
  return {
    cash: Math.round((sum * (0.75 + chance * 0.5)) / 10) * 10,
    arms:
      who === 'wat'
        ? [
            ['sniper', GUNS.sniper.magazine * 2],
            ['grenade', 2],
          ]
        : [['grenade', 2]],
  };
}
const LOSSES = [0.1, 0.1, 0.1, 0.25, 0.4, 0.4];
/** However rich you are, it costs no more than this. */
const MOST = 4000;
/** What being caught or knocked out costs: a share of your cash, by how many notches the signal is up. */
export const loss = (cash: number, level: number) => Math.min(MOST, Math.round(cash * LOSSES[level]));
/** What each kind of robbery is worth on a calm day. The names are also its crimes: more money, more trouble. */
const HAULS = { till: 800, safe: 1300, vault: 2000 } as const;
export type Haul = keyof typeof HAULS;
/** What a robbery usually brings. Every notch the signal is already up adds a quarter, up to double. */
export const expected = (haul: Haul, level: number) => HAULS[haul] * (1 + Math.min(level, 4) * 0.25);
/** What this one brings: on a bell curve around the usual sum, at most a third off. `a` and `b` are chances from 0 to 1. */
export function takings(haul: Haul, level: number, a: number, b: number): number {
  const bell = clamp(Math.sqrt(-2 * Math.log(1 - a)) * Math.cos(2 * Math.PI * b), -2, 2);
  return Math.round((expected(haul, level) * (1 + bell / 6)) / 10) * 10;
}
