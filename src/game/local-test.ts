/** Local test server actions: repeatable +100,000 HKD grant and keyboard shortcuts. */
import { blank, m, money } from '../i18n';
import { isLocalTest, LOCAL_TEST_BONUS_KEY, LOCAL_TEST_CASH } from '../logic/local-test';
import { phase } from '../state/flow-machine';
import { notify } from '../state/observable-traits';
import { useStore } from '../state/settings';
import type { Game } from './game';

export function addLocalTestCash(amount = LOCAL_TEST_CASH, announceToast = true): void {
  const { save, record } = useStore.getState();
  record({ cash: save.cash + amount });
  if (announceToast) notify(() => m.local_test_cash_added({ cash: money(amount) }), blank, 'good');
}

/** Grants the standing +100,000 HKD local-test bonus once per session (and again after a reset). */
export function ensureLocalTestCash(): boolean {
  if (!isLocalTest()) return false;
  try {
    if (sessionStorage.getItem(LOCAL_TEST_BONUS_KEY) === '1') return false;
    sessionStorage.setItem(LOCAL_TEST_BONUS_KEY, '1');
  } catch {
    // storage unavailable or blocked; avoid blocking play
  }
  addLocalTestCash(LOCAL_TEST_CASH, false);
  return true;
}

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLElement && target.isContentEditable);

/** Binds `=` (+100,000 HKD) and `N` (Skip Mission) on the local test server. */
export function bindLocalTestKeys(game: Pick<Game, 'director'>): () => void {
  if (!isLocalTest()) return () => undefined;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
    const now = phase();
    if (now !== 'playing' && now !== 'paused' && now !== 'scene' && now !== 'choice') return;
    if (e.code === 'Equal') {
      e.preventDefault();
      addLocalTestCash();
    } else if (e.code === 'KeyN') {
      e.preventDefault();
      game.director.skip();
    }
  };
  window.addEventListener('keydown', onKeyDown);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
  };
}
