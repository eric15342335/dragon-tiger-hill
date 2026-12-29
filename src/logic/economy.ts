/** Prices, what each invented counter will sell you, and how long a hold-up takes. No rendering. */
import { type Ammo, ammoFor, type Arms, CARRIED, type Gun, GUNS, isThrowable, ORDER, room } from './arms';
import { clamp } from './math';
import { ARMOUR } from './vitals';

export type Trade = 'dealer' | 'clinic' | 'shop' | 'claypot';
/** One smoke grenade, sold over the gun dealer's counter. */
export const SMOKE_GRENADE = 300;
/** One takeaway clay pot rice, sold outside Fairwood at Whitty Street. */
export const CLAYPOT = 400;
/** One lot of rounds, which is a magazine, and a gun, which comes with two of them. */
const ROUNDS: Record<Ammo, number> = {
  pistol: 50,
  smg: 100,
  shotgun: 100,
  rifle: 220,
  sniper: 280,
  rpg: 400,
  grenade: 200,
  smoke: SMOKE_GRENADE,
  flashbang: 200,
  claypot: CLAYPOT,
};
const PIECE: Record<Gun, number> = {
  pistol: 400,
  tec9: 450,
  smg: 1500,
  shotgun: 1800,
  rifle: 3600,
  sniper: 5500,
  rpg: 4500,
  grenade: ROUNDS.grenade,
  smoke: ROUNDS.smoke,
  flashbang: ROUNDS.flashbang,
  claypot: ROUNDS.claypot,
};
export const HEAL = 120;
export const VEST = 500;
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
  if (trade === 'claypot') {
    const full = room(arms, 'claypot') < 1;
    return [{ kind: 'rounds', gun: 'claypot', count: 1, price: CLAYPOT, full, ok: cash >= CLAYPOT && !full }];
  }
  const guns = CARRIED.filter((gun) => gun !== 'claypot').map((gun): Offer => {
    // ordnance is sold one at a time, whether or not you have had one before
    const owned = isThrowable(gun) || arms.loaded[gun] !== undefined;
    const ammo = ammoFor(gun);
    const price = owned ? ROUNDS[ammo] : PIECE[gun];
    // A new gun is always loaded, even if the shared pocket has no room for the extra magazine.
    const space = room(arms, gun);
    const size = GUNS[gun].magazine;
    const count = owned ? GUNS[ammo].magazine : size + Math.min(size, space);
    const full = owned && space < count;
    return { kind: owned ? 'rounds' : 'gun', gun, count, price, full, ok: cash >= price && !full };
  });
  return [...guns, { kind: 'armour', price: VEST, ok: cash >= VEST && armour < ARMOUR }];
}

/** Seconds a counter has to be threatened before the till is handed over. */
export const HOLDUP = 3;
/** Real seconds a robbed shop stays shut: six hours on the game's clock. */
export const SHUT = (6 * 60) / 0.42;
/** What a dead pedestrian or officer has on them, $20 to $100 for a chance from 0 to 1. One pays less than a side job. */
export const purse = (chance: number) => 20 + Math.floor(chance * 9) * 10;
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
/** The chances that officers who search you take a gun, most rounds for another and some for a third, by the notches of the signal. */
const SEIZED = {
  gun: [0, 0.2, 0.4, 0.65, 0.85, 1],
  most: [0, 0.3, 0.5, 0.8, 0.9, 1],
  some: [0, 0, 0.1, 0.4, 0.6, 0.8],
};
/**
 * What officers take from you once you are down: at worst one of your guns, but never the only one, all spare rounds for
 * another and half of those for a third. The cheaper the gun, the sooner it is that one, and no more than half goes of
 * the rounds for a dear one. What is loaded stays. `random` gives chances from 0 to 1.
 */
export function search(arms: Arms, level: number, random: () => number) {
  const own = ORDER.filter((g) => !isThrowable(g) && arms.loaded[g] !== undefined);
  const pick = (from: readonly Gun[]) => {
    let left = random() * from.reduce((sum, g) => sum + PIECE[g] ** -0.7, 0);
    return from.find((g) => (left -= PIECE[g] ** -0.7) < 0) ?? from[0];
  };
  const loaded = { ...arms.loaded };
  const spare = { ...arms.spare };
  const gun = own.length > 1 && random() < SEIZED.gun[level] ? pick(own) : null;
  if (gun) {
    delete loaded[gun];
    const ammo = ammoFor(gun);
    if (!own.some((g) => g !== gun && ammoFor(g) === ammo)) delete spare[ammo];
  }
  const rounds: [Gun, number][] = [];
  for (const how of ['most', 'some'] as const) {
    const left = own.filter(
      (g) => g !== gun && spare[ammoFor(g)] && rounds.every(([taken]) => ammoFor(taken) !== ammoFor(g)),
    );
    if (!left.length || random() >= SEIZED[how][level]) continue;
    const from = pick(left);
    const ammo = ammoFor(from);
    const share = how === 'most' && PIECE[from] <= 3000 ? Math.min(1, 0.5 + random() * 0.6) : 0.2 + random() * 0.3;
    const count = Math.ceil((spare[ammo] ?? 0) * share);
    spare[ammo] = (spare[ammo] ?? 0) - count;
    rounds.push([from, count]);
  }
  if (!gun && !rounds.length) return null;
  return { gun, rounds, arms: { ...arms, loaded, spare, held: arms.held === gun ? null : arms.held, reloading: 0 } };
}
/** What rounds are worth that you have no gun or no room for: half of what the dealer asks. */
export const scrap = (gun: Gun, count: number) => {
  const ammo = ammoFor(gun);
  return Math.round((ROUNDS[ammo] / GUNS[ammo].magazine) * count * 0.5);
};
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
