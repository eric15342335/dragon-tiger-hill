/** Versioned, validated save data. A corrupt or foreign save simply starts a new game. */
import { z } from 'zod';

import { ORDER } from './arms';

const schema = z.object({
  version: z.literal(2),
  cash: z.number().min(0),
  chapter: z.int().min(0),
  tigers: z.array(z.int().min(0)).default([]),
  photos: z.array(z.string()).default([]),
  guns: z.array(z.enum(ORDER)).default([]),
  school: z.boolean().optional().catch(undefined),
  ending: z.enum(['court', 'harbour']).nullable().default(null),
});
export type Save = z.infer<typeof schema>;
export const FRESH: Save = { version: 2, cash: 120, chapter: 0, tigers: [], photos: [], guns: [], ending: null };

export function parseSave(text: string | null): Save {
  if (text === null) return FRESH;
  try {
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : FRESH;
  } catch {
    return FRESH;
  }
}
/** Adds an item to a collection once. */
export const collect = <T>(list: readonly T[], item: T): T[] => (list.includes(item) ? [...list] : [...list, item]);
/** Completion percentage shown on the pause screen. */
export function completion(s: Save, totals: { chapters: number; tigers: number; photos: number }): number {
  const story = Math.min(1, s.chapter / totals.chapters) * 60;
  const tigers = Math.min(1, s.tigers.length / totals.tigers) * 24;
  const photos = Math.min(1, s.photos.length / totals.photos) * 16;
  return Math.round(story + tigers + photos);
}
