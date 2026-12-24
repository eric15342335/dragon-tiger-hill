import type { Kind } from './vehicle-model-factory';

// Over 32 traffic cars, four trams, parked cars, mission vehicles and pursuit.
export const PLATE_COUNT = 64;
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';

/** A stable fictional fleet. Vary the digits independently of the traffic RNG.
 * Road registrations omit I, O, Q and leading zeroes. AM is reserved for patrols. */
export function registration(kind: Kind, slot: number): string {
  if (kind === 'tram') return String(11 + ((slot * 47) % 151));
  const n = 1 + ((slot * 7919 + 173) % 9999);
  if (kind === 'patrol') return 'AM ' + n;
  const a = LETTERS[1 + ((slot * 13 + 5) % (LETTERS.length - 1))];
  const b = LETTERS[(slot * 17 + 9) % LETTERS.length];
  return a + b + (kind === 'scooter' ? '\n' : ' ') + n;
}

/** Keep registrations stable while recycling traffic. */
export function nextPlate(cars: readonly { plateIndex: number }[], start: number) {
  const occupied = new Set(cars.map((c) => c.plateIndex));
  for (let i = 0; i < PLATE_COUNT; i++) {
    const slot = (start + i) % PLATE_COUNT;
    if (!occupied.has(slot)) return slot;
  }
  return start;
}
