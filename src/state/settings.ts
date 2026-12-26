/** Settings and progress: Zustand with persistence, validated by Zod on the way in. */
import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { clearLocalTestBonusFlag } from '../logic/local-test';
import { FRESH, parseSave, type Save } from '../logic/save';
import { baseLocale, locales } from '../paraglide/runtime';
import { phase } from './flow-machine';

/** Whatever is missing, broken or from an older version goes back to its default, and the rest is kept. */
const stored = z.object({
  tier: z.enum(['auto', 'low', 'medium', 'high', 'ultra']).catch('auto'),
  music: z.number().min(0).max(1).catch(0.6),
  effects: z.number().min(0).max(1).catch(0.8),
  sensitivity: z.number().positive().catch(1),
  invert: z.boolean().catch(false),
  locale: z.enum(locales).catch(baseLocale),
  shake: z.boolean().catch(!matchMedia('(prefers-reduced-motion: reduce)').matches),
  /** Frames per second at the top of the screen. */
  stats: z.boolean().catch(true),
  /** The list of keys beside the picture. */
  guide: z.boolean().catch(true),
  /** How to get full screen on an iPhone, until it has been read. */
  tip: z.boolean().catch(true),
  /** Whether the stick on a touch screen has been used. Until then the game says where it is. */
  walked: z.boolean().catch(false),
  /** The newer version the player has been told about. */
  told: z.string().catch(''),
});
export type Settings = z.infer<typeof stored>;
const DEFAULTS = stored.parse({});

interface Store {
  settings: Settings;
  save: Save;
  set: (patch: Partial<Settings>) => void;
  record: (patch: Partial<Save>) => void;
  reset: () => void;
}

/** Set once everything has been erased, because the game saves once more as the page closes. */
let erased = false;
const NAME = 'dragon-tiger-hill';
const RESET = 'dragon-tiger-hill-reset';
/** Tells the game in other tabs, which would put the old save back as they close. */
const tellOthers = () => {
  try {
    localStorage.setItem(RESET, String(Date.now()));
  } catch {
    // storage switched off or full: they cannot save either
  }
};
/** What was stored without the settings, which come first and may differ from tab to tab. */
const progress = (text: string | null) => text?.slice(text.indexOf('"save":'));
/** Only the game that saved last goes on. One in another tab would put its older save back as it closes, so it starts again. */
window.addEventListener('storage', ({ key, oldValue, newValue }) => {
  if (key !== RESET && (key !== NAME || progress(newValue) === progress(oldValue))) return;
  if (key === NAME && (phase() === 'title' || phase() === 'loading')) {
    void useStore.persist.rehydrate();
    return;
  }
  erased = true;
  location.reload();
});
// nor does a page that Back brings out of the browser's memory know what was saved in the meantime
window.addEventListener('pageshow', ({ persisted }) => {
  if (!persisted) return;
  erased = true;
  location.reload();
});
export const useStore = create<Store>()(
  persist(
    (set) => ({
      settings: DEFAULTS,
      save: FRESH,
      set: (patch) => {
        set((s) => ({ settings: { ...s.settings, ...patch } }));
      },
      record: (patch) => {
        set((s) => ({ save: { ...s.save, ...patch } }));
      },
      reset: () => {
        clearLocalTestBonusFlag();
        tellOthers();
        set({ save: afresh() });
      },
    }),
    {
      name: NAME,
      // a full or blocked store must not stop the game half way through: play goes on, unsaved
      storage: createJSONStorage(() => ({
        getItem: (name) => localStorage.getItem(name),
        setItem: (name, value) => {
          if (erased) return;
          try {
            localStorage.setItem(name, value);
          } catch {
            // nothing to be done
          }
        },
        removeItem: (name) => {
          localStorage.removeItem(name);
        },
      })),
      partialize: (s) => ({ settings: s.settings, save: s.save }),
      merge: (kept, current) => {
        if (typeof kept !== 'object' || kept === null) return current;
        const settings = stored.safeParse('settings' in kept ? kept.settings : {}).data ?? current.settings;
        const save = 'save' in kept ? parseSave(JSON.stringify(kept.save)) : FRESH;
        return { ...current, settings, save };
      },
    },
  ),
);
/** The story from the start. The records stay. */
const afresh = (): Save => {
  const { records, trial } = useStore.getState().save;
  return { ...FRESH, records, trial };
};
/** Forgets the story and the settings for good, but not the records. Only a new page can save again. */
export const erase = () => {
  clearLocalTestBonusFlag();
  tellOthers();
  useStore.setState({ settings: DEFAULTS, save: afresh() });
  erased = true;
};
