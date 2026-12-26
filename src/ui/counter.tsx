/** The menu of a business, on an enamel plate. Keys and pads drive it through the game; fingers and mice tap the rows. */
import { useTrait } from 'koota/react';

import { gunName, m, money } from '../i18n';
import type { Offer } from '../logic/economy';
import { Counter, world } from '../state/observable-traits';
import { BUSINESSES } from '../systems/economy/businesses';
import { useGame } from './context';
import { isTouch } from './fullscreen';

const label = (o: Offer) => {
  if (o.kind === 'heal') return m.counter_heal();
  if (o.kind === 'armour') return m.armour();
  const what = { gun: gunName(o.gun), count: o.count };
  if (o.gun === 'grenade') return `${what.gun} × ${what.count}`;
  return o.kind === 'gun' ? m.counter_gun(what) : m.counter_rounds(what);
};

export function CounterMenu() {
  const game = useGame();
  const counter = useTrait(world, Counter);
  const b = BUSINESSES.find((o) => o.id === counter?.id);
  if (!b) return null;
  return (
    <section
      aria-label={b.name()}
      className="plate pointer-events-auto absolute top-1/2 left-1/2 max-h-[92dvh] w-[min(24rem,92vw)] -translate-1/2 overflow-auto p-3 short:pointer-coarse:landscape:w-[min(38rem,92vw)]"
    >
      <h2 className="mb-2 flex justify-between gap-4 text-xl font-bold">
        <span>{b.name()}</span>
        <span>{money(game.businesses.cash)}</span>
      </h2>
      {/* two abreast on a sideways phone, so the way out needs no scrolling */}
      <ul className="short:pointer-coarse:landscape:grid short:pointer-coarse:landscape:grid-cols-2 short:pointer-coarse:landscape:gap-x-2">
        {game.businesses.list(counter).map((o, i) => (
          <li key={'gun' in o ? o.gun : o.kind}>
            <button
              type="button"
              aria-current={counter?.at === i}
              aria-disabled={!o.ok}
              onClick={() => {
                game.businesses.buy(i);
              }}
              className="flex min-h-12 w-full items-center justify-between gap-4 rounded-[3px] px-2 text-left font-bold aria-[current=true]:bg-sodium aria-disabled:opacity-50 short:pointer-fine:min-h-9"
            >
              <span>{label(o)}</span>
              <span>{'full' in o && o.full ? m.pockets_full() : money(o.price)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">{isTouch ? '' : m.counter_keys()}</p>
        <button
          type="button"
          onClick={() => {
            game.businesses.close();
          }}
          className="min-h-12 rounded-[3px] border-[3px] border-soot px-4 font-bold short:pointer-fine:min-h-9"
        >
          {m.counter_close()}
        </button>
      </div>
    </section>
  );
}
