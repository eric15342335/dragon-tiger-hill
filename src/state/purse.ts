/** The only way that money changes hands, so that all of it is counted. */
import type { Expense, Source } from '../logic/records';
import type { Save } from '../logic/save';
import { announce } from './events';
import { useStore } from './settings';

/** `patch` is anything that has to be saved in the same moment as the money. */
function change(amount: number, patch: Partial<Save> = {}) {
  const { save, record } = useStore.getState();
  record({ ...patch, cash: save.cash + amount });
}
export function earn(amount: number, from: Source, patch?: Partial<Save>) {
  change(amount, patch);
  announce({ type: 'earned', from, amount });
}
export function spend(amount: number, on: Expense) {
  change(-amount);
  announce({ type: 'spent', on, amount });
}
