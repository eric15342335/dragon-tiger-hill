/** What the player has done: the events the game announces, and the reducer that counts them. Plain data, to store or send. */
import type { Gun } from './arms';
import type { Boss, Haul } from './economy';
import type { Signal } from './heat';

/** What can be driven, in the order in which it is listed. */
export const RIDES = [
  'scooter',
  'taxi',
  'sedan',
  'bmw',
  'coupe',
  'patrol',
  'ambulance',
  'van',
  'minibus',
  'bus',
  'tram',
  'cow',
] as const;
type Ride = (typeof RIDES)[number];
export type Travel = 'foot' | 'umbrella' | Ride;
/** Whoever can be killed. `crew` is anybody who works for one of the bosses. */
export const VICTIMS = ['officer', 'wat', 'sung', 'crew', 'bystander'] as const satisfies (
  | 'officer'
  | 'crew'
  | 'bystander'
  | Boss
)[];
type Victim = (typeof VICTIMS)[number];
export type Blow = 'kick' | 'umbrella';
type Weapon = Gun | Blow | 'vehicle';
export const SOURCES = ['mission', 'job', 'robbery', 'loot', 'tiger', 'photo'] as const;
export type Source = (typeof SOURCES)[number];
export const EXPENSES = ['arms', 'doctor', 'drugs', 'food', 'bribe', 'fine', 'claim', 'tram'] as const;
export type Expense = (typeof EXPENSES)[number];
type Errand = 'food' | 'race' | 'fare';

export type GameEvent =
  | { type: 'killed'; victim: Victim; weapon: Weapon; cause: 'shot' | 'blow' | 'blast' | 'fire' | 'impact' }
  /** One pull of the trigger, and whether any of it hit somebody. */
  | { type: 'fired'; gun: Gun; hit: boolean; head: boolean }
  | { type: 'threw'; gun: Gun }
  | { type: 'struck'; victim: Victim; weapon: Blow }
  /** Somebody was run into and lived. */
  | { type: 'knocked'; victim: Victim }
  | { type: 'boarded'; kind: Ride; stolen: boolean }
  | { type: 'crashed'; kind: Ride }
  | { type: 'wrecked'; kind: Ride }
  | { type: 'honked'; kind: Ride }
  /** A stretch of play spent on one way of getting about, however little of it was spent moving. `top` is in m/s. */
  | { type: 'travelled'; by: Travel; metres: number; seconds: number; top: number }
  | { type: 'fell'; damage: number }
  | { type: 'earned'; from: Source; amount: number }
  | { type: 'spent'; on: Expense; amount: number }
  | { type: 'bought'; what: 'gun' | 'rounds' | 'heal' | 'armour' | 'pill' }
  | { type: 'robbed'; shop: string; haul: Haul }
  | { type: 'bribed'; taken: boolean }
  | { type: 'signalled'; signal: Signal }
  | { type: 'arrested' }
  | { type: 'downed' }
  | { type: 'passed'; mission: string }
  | { type: 'worked'; job: Errand }
  /** `place` is the landmark in the picture, if there is one. */
  | { type: 'photographed'; place: string | null }
  | { type: 'found'; tiger: number };

type Counter =
  | `killed.${Victim}`
  | `weapon.${Weapon}`
  | `struck.${Blow}`
  | `metres.${Travel}`
  | `earned.${Source}`
  | `spent.${Expense}`
  | `signal.${Signal}`
  | `job.${Errand}`
  | 'fired'
  | 'hit'
  | 'head'
  | 'threw'
  | 'knocked'
  | 'boarded'
  | 'stolen'
  | 'crashed'
  | 'wrecked'
  | 'honked'
  | 'seconds'
  | 'top'
  | 'fell'
  | 'bought'
  | 'robbed'
  | 'bribe.taken'
  | 'bribe.refused'
  | 'arrested'
  | 'downed'
  | 'passed'
  | 'photographed'
  | 'found';
/** Only what has happened is in here. Everything else is zero. */
export type Records = Readonly<Partial<Record<Counter, number>>>;

/** What each event adds, and to which counters. */
function counts(e: GameEvent): Records {
  switch (e.type) {
    case 'killed':
      return { [`killed.${e.victim}`]: 1, [`weapon.${e.weapon}`]: 1 };
    case 'fired':
      return { fired: 1, hit: Number(e.hit), head: Number(e.head) };
    case 'struck':
      return { [`struck.${e.weapon}`]: 1 };
    case 'boarded':
      return { boarded: 1, stolen: Number(e.stolen) };
    case 'travelled':
      return { [`metres.${e.by}`]: e.metres, seconds: e.seconds };
    case 'earned':
      return { [`earned.${e.from}`]: e.amount };
    case 'spent':
      return { [`spent.${e.on}`]: e.amount };
    case 'bribed':
      return { [e.taken ? 'bribe.taken' : 'bribe.refused']: 1 };
    case 'signalled':
      return { [`signal.${e.signal}`]: 1 };
    case 'worked':
      return { [`job.${e.job}`]: 1 };
    case 'threw':
    case 'knocked':
    case 'crashed':
    case 'wrecked':
    case 'honked':
    case 'fell':
    case 'bought':
    case 'robbed':
    case 'arrested':
    case 'downed':
    case 'passed':
    case 'photographed':
    case 'found':
      break;
  }
  return { [e.type]: 1 };
}
export function tally(records: Records, e: GameEvent): Records {
  const next: Record<string, number> = { ...records };
  for (const [counter, n] of Object.entries(counts(e))) if (n) next[counter] = (next[counter] ?? 0) + n;
  if (e.type === 'travelled' && e.by !== 'foot' && e.by !== 'umbrella') next['top'] = Math.max(records.top ?? 0, e.top);
  return next;
}
/** All the counters of a group together, such as everyone killed. */
export const total = (records: Records, group: 'killed' | 'earned' | 'spent') =>
  Object.entries(records).reduce((sum, [counter, n]) => (counter.startsWith(`${group}.`) ? sum + n : sum), 0);
