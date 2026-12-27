/** The menu of a business, on an enamel plate. Keys and pads drive it through the game; fingers and mice tap the rows. */
import { useTrait } from 'koota/react';

import { gunName, m, money } from '../i18n';
import { ammoFor, isThrowable } from '../logic/arms';
import type { Offer } from '../logic/economy';
import { Counter, world } from '../state/observable-traits';
import { BUSINESSES } from '../systems/economy/businesses';
import { useGame } from './context';
import { isTouch } from './fullscreen';
import { Key } from './key';

const label = (o: Offer) => {
  if (o.kind === 'heal') return m.counter_heal();
  if (o.kind === 'armour') return m.armour();
  if (o.kind === 'pill') return m.counter_pill();
  const what = { gun: gunName(o.kind === 'rounds' ? ammoFor(o.gun) : o.gun), count: o.count };
  // Throwables are sold one at a time.
  if (isThrowable(o.gun)) return `${what.gun} × ${what.count}`;
  return o.kind === 'gun' ? m.counter_gun(what) : m.counter_rounds(what);
};

const reveal = (row: HTMLElement | null) => {
  row?.scrollIntoView({ block: 'nearest' });
};

export function CounterMenu() {
  const game = useGame();
  const counter = useTrait(world, Counter);
  const b = BUSINESSES.find((o) => o.id === counter?.id);
  if (!b) return null;
  // fingers tap a row, so the one that is chosen only matters to keys and pads
  const chosen = !isTouch || navigator.getGamepads().some(Boolean);
  return (
    <section
      aria-label={b.name()}
      className="plate pointer-events-auto absolute top-1/2 left-1/2 flex max-h-[92dvh] w-[min(24rem,92vw)] flex-col -translate-1/2 overflow-auto p-3 short:pointer-coarse:landscape:grid short:pointer-coarse:landscape:w-[min(38rem,92vw)] short:pointer-coarse:landscape:grid-cols-[1fr_auto] short:pointer-coarse:landscape:grid-rows-[auto_minmax(0,1fr)] short:pointer-coarse:landscape:gap-2 short:pointer-coarse:landscape:py-1"
    >
      <h2 className="mb-2 flex shrink-0 items-center justify-between gap-4 text-xl font-bold short:pointer-coarse:landscape:mb-0">
        <span>{b.name()}</span>
        <span>{money(game.businesses.cash)}</span>
      </h2>
      {/* Two abreast on a sideways phone, with Leave up beside the balance. */}
      <ul className="min-h-0 overflow-y-auto short:pointer-coarse:landscape:col-span-2 short:pointer-coarse:landscape:row-start-2 short:pointer-coarse:landscape:grid short:pointer-coarse:landscape:grid-cols-2 short:pointer-coarse:landscape:gap-x-2">
        {game.businesses.list(counter).map((o, i) => (
          <li key={'gun' in o ? o.gun : o.kind}>
            <button
              type="button"
              ref={chosen && counter?.at === i ? reveal : null}
              aria-current={chosen && counter?.at === i}
              aria-disabled={!o.ok}
              onClick={() => {
                game.businesses.buy(i);
              }}
              className="flex min-h-12 w-full items-center justify-between gap-4 rounded-[3px] px-2 text-left font-bold aria-[current=true]:bg-sodium aria-disabled:text-soot/60 pointer-fine:min-h-[clamp(2rem,6.2dvh,3rem)]"
            >
              <span>{label(o)}</span>
              <span>{'full' in o && o.full ? m.pockets_full() : money(o.price)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex shrink-0 items-center justify-between gap-3 short:pointer-coarse:landscape:mt-0">
        <p className="flex items-center gap-2 text-sm font-semibold">
          {!isTouch && (
            <>
              <Key>W S</Key> {m.counter_choose()} <Key>E</Key> {m.counter_buy()}
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => {
            game.businesses.close();
          }}
          className="flex min-h-12 items-center gap-2 rounded-[3px] border-[3px] border-soot px-4 font-bold short:pointer-fine:min-h-9"
        >
          {m.counter_close()}
          {!isTouch && (
            <span aria-hidden="true">
              <Key>Q</Key>
            </span>
          )}
        </button>
      </div>
    </section>
  );
}
