/** Notices that a newer version has been released while the game is open. vite.release.ts writes the versions. */
import { heatLevel } from '../logic/heat';
import { phase } from '../state/flow-machine';
import { Atlas, Camera35, Counter, HeatState, Notice, Release, Transit, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import type { Game } from './game';

const EVERY = 60_000;
const SECONDS = 8;

/** Nothing going on that news about the game itself would get in the way of. */
const calm = ({ combat, director, gunmen }: Game) =>
  phase() === 'playing' &&
  !world.get(Notice)?.title() &&
  !world.get(Atlas)?.open &&
  !world.get(Transit)?.open &&
  !world.get(Camera35)?.active &&
  !world.get(Counter)?.id &&
  heatLevel(world.get(HeatState)?.points ?? 0) === 0 &&
  director.step?.kind !== 'chase' &&
  gunmen.standing.length === 0 &&
  combat.quiet > 9 &&
  !combat.scoped;

/** Which release this page is. The single file does not say. */
export const version = () => document.querySelector<HTMLMetaElement>('meta[name=version]')?.content;

export function watch(game: Game) {
  const own = version();
  // the single file has no version and nowhere to ask
  if (!own) return;
  let newest = own;
  let left = 0;
  let due = true;
  const check = async () => {
    if (!due || document.hidden) return;
    due = false;
    setTimeout(() => {
      due = true;
      void check();
    }, EVERY);
    try {
      const reply = await fetch('./version.txt', { cache: 'no-store' });
      const text = await reply.text();
      // a host may answer with a page of its own
      if (!reply.ok || !/^[0-9a-f]{10}$/u.test(text)) return;
      newest = text;
      const newer = newest !== own;
      world.set(Release, { newer });
      if (!newer) left = 0;
      else if (newest !== useStore.getState().settings.told) left = SECONDS;
    } catch {
      // no network: the next check may have one
    }
  };
  document.addEventListener('visibilitychange', () => void check());
  void check();
  game.onDisplay(() => {
    const shown = left > 0 && calm(game);
    if (shown) {
      if (left === SECONDS) useStore.getState().set({ told: newest });
      left -= 1;
    }
    if (shown !== world.get(Release)?.shown) world.set(Release, { shown });
  }, 1);
}
