/** Invented registrations. Each vehicle holds one of a fixed number of slots, and a slot always has the same number. */
import type { Kind } from './vehicle-model-factory';

/** Enough for the traffic, trams, parked cars, mission vehicles and police that can be out at the same time. */
export const PLATE_COUNT = 64;
/** Hong Kong uses neither I, O nor Q. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
/** Official prefixes withheld from ordinary civilian plates. */
const RESERVED_PREFIXES = new Set(['AM', 'LC', 'ZG', 'FU', 'FV']);

/**
 * What a vehicle's plate says, with a line break where a scooter's has one. The multipliers have no factor in common with
 * the range they wrap around in, so neighbouring slots look unrelated and no two are the same.
 */
export function registration(kind: Kind, slot: number): string {
  if (kind === 'bmw') return 'HKU1';
  if (kind === 'tram') return `${11 + ((slot * 47) % 151)}`;
  if (kind === 'ambulance') return `A ${1 + ((slot * 13 + 7) % 599)}`;
  const digits = 1 + ((slot * 7919 + 173) % 9999);
  if (kind === 'patrol') return `AM ${digits}`;
  // never an A in front, because A belongs to ambulances and AM to the government and police
  const first = LETTERS[1 + ((slot * 13 + 5) % (LETTERS.length - 1))];
  let secondIndex = (slot * 17 + 9) % LETTERS.length;
  while (RESERVED_PREFIXES.has(`${first}${LETTERS[secondIndex]}`)) secondIndex = (secondIndex + 1) % LETTERS.length;
  const second = LETTERS[secondIndex];
  return `${first}${second}${kind === 'scooter' ? '\n' : ' '}${digits}`;
}

/** The first slot from `start` that no vehicle holds, so nobody's number changes while traffic comes and goes. */
export function nextPlate(cars: readonly { plateIndex: number }[], start: number) {
  const taken = new Set(cars.map((car) => car.plateIndex));
  const slots = Array.from({ length: PLATE_COUNT }, (_, i) => (start + i) % PLATE_COUNT);
  return slots.find((slot) => !taken.has(slot)) ?? start;
}
