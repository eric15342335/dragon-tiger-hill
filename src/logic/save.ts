/** Versioned, validated save data. A corrupt or foreign save simply starts a new game. */
import { z } from 'zod';

import { ammoFor, type Arms, type Gun, GUNS, ORDER, rounds } from './arms';
import { SHUT } from './economy';
import type { Records } from './records';
import { ARMOUR } from './vitals';

const schema = z.object({
  version: z.literal(2),
  cash: z.number().min(0),
  chapter: z.int().min(0),
  // what a reload of the page must not undo: the signal, the shops still shut and the rounds left for each gun
  heat: z.number().min(0).max(100).default(0).catch(0),
  shut: z.record(z.string(), z.number().positive().max(SHUT)).default({}).catch({}),
  rounds: z.partialRecord(z.enum(ORDER), z.int().min(0)).default({}).catch({}),
  tigers: z.array(z.int().min(0)).default([]),
  photos: z.array(z.string()).default([]),
  guns: z.array(z.enum(ORDER)).default([]),
  // saves from before the count was kept go on getting four
  grenades: z.int().min(0).default(4),
  /** Canisters left in the pockets. Older saves get none. */
  smoke: z.int().min(0).default(0),
  flashbang: z.int().min(0).default(0),
  claypot: z.int().min(0).default(0),
  /** What is left of your body armour. */
  armour: z.number().min(0).max(ARMOUR).catch(0),
  ending: z.enum(['court', 'harbour']).nullable().default(null),
  /** Best time for the scooter time trial, in seconds. */
  trial: z.number().positive().nullable().default(null),
  /** Counts of what you have done. One that is broken starts again from zero, and costs nothing else. */
  records: z.record(z.string(), z.number().min(0).catch(0)).catch({}),
});
export type Save = z.infer<typeof schema> & { records: Records };
export const FRESH: Save = {
  version: 2,
  cash: 120,
  chapter: 0,
  heat: 0,
  shut: {},
  rounds: {},
  tigers: [],
  photos: [],
  guns: [],
  grenades: 4,
  smoke: 0,
  flashbang: 0,
  claypot: 0,
  armour: 0,
  ending: null,
  trial: null,
  records: {},
};

export function parseSave(text: string | null): Save {
  if (text === null) return FRESH;
  try {
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : FRESH;
  } catch {
    return FRESH;
  }
}
/** Save the reserve with the first gun that uses it, so carrying both pistols never doubles it. */
export function saveArms(arms: Arms) {
  const guns = ORDER.filter((gun) => arms.loaded[gun] !== undefined);
  const spare = { ...arms.spare };
  const left: Save['rounds'] = {};
  for (const gun of guns) {
    const ammo = ammoFor(gun);
    left[gun] = (arms.loaded[gun] ?? 0) + (spare[ammo] ?? 0);
    delete spare[ammo];
  }
  return {
    guns,
    rounds: left,
    grenades: rounds(arms, 'grenade'),
    smoke: rounds(arms, 'smoke'),
    flashbang: rounds(arms, 'flashbang'),
    claypot: rounds(arms, 'claypot'),
  };
}
/** Whether there is anything to carry on with. The records alone are not, because they outlive the story. */
export const begun = (s: Save) =>
  s.chapter > 0 || s.cash !== FRESH.cash || s.heat > 0 || s.guns.length + s.tigers.length + s.photos.length > 0;
/** What a gun comes with when you carry on: what you had left. A save from before rounds were kept gets a fresh supply. */
export const restock = (s: Save, gun: Gun): number => {
  if (gun === 'grenade') return s.grenades;
  if (gun === 'smoke' || gun === 'flashbang' || gun === 'claypot') return s[gun];
  return s.rounds[gun] ?? GUNS[gun].magazine * 4;
};
/** Adds an item to a collection once. */
export const collect = <T>(list: readonly T[], item: T): T[] => (list.includes(item) ? [...list] : [...list, item]);
/** Completion percentage shown on the pause screen. */
export function completion(s: Save, totals: { chapters: number; tigers: number; photos: number }): number {
  const story = Math.min(1, s.chapter / totals.chapters) * 60;
  const tigers = Math.min(1, s.tigers.length / totals.tigers) * 24;
  const photos = Math.min(1, s.photos.length / totals.photos) * 16;
  return Math.round(story + tigers + photos);
}
