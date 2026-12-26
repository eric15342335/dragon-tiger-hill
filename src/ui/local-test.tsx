/** Local test server controls (+100,000 HKD and Skip Mission). Hidden outside local test servers. */
import { useTrait } from 'koota/react';

import { addLocalTestCash } from '../game/local-test';
import { MISSIONS } from '../game/story';
import { m, money } from '../i18n';
import { isLocalTest, LOCAL_TEST_CASH } from '../logic/local-test';
import { Objective, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import { useGame } from './context';
import { Key } from './key';

function useSkipState() {
  const game = useGame();
  const chapter = useStore((s) => s.save.chapter);
  useTrait(world, Objective);
  const done = !game.director.mission && chapter >= MISSIONS.length;
  return {
    done,
    label: done ? m.local_test_no_mission() : m.local_test_skip_mission(),
    skip: () => {
      game.director.skip();
    },
  };
}

export function LocalTestMenuActions() {
  if (!isLocalTest()) return null;
  return <MenuButtons />;
}

function MenuButtons() {
  const { done, label, skip } = useSkipState();
  return (
    <>
      <button
        type="button"
        className="plate plain shrink-0 text-lg"
        onClick={() => {
          addLocalTestCash();
        }}
      >
        {m.local_test_add_cash({ cash: money(LOCAL_TEST_CASH) })}
      </button>
      <button type="button" disabled={done} className="plate plain shrink-0 text-lg disabled:opacity-50" onClick={skip}>
        {label}
      </button>
    </>
  );
}

export function LocalTestHud({ compact = false }: { readonly compact?: boolean }) {
  if (!isLocalTest()) return null;
  return <HudButtons compact={compact} />;
}

function HudButtons({ compact }: { readonly compact: boolean }) {
  const { done, label, skip } = useSkipState();
  const size = compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-1 text-sm';
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        className={`plate flex items-center gap-1.5 font-bold hover:bg-sodium active:bg-sodium ${size}`}
        onClick={() => {
          addLocalTestCash();
        }}
      >
        {!compact && <Key>=</Key>}
        <span>{m.local_test_add_cash({ cash: money(LOCAL_TEST_CASH) })}</span>
      </button>
      <button
        type="button"
        disabled={done}
        className={`plate flex items-center gap-1.5 font-bold hover:bg-sodium active:bg-sodium disabled:cursor-default disabled:opacity-50 disabled:hover:bg-enamel ${size}`}
        onClick={skip}
      >
        {!compact && <Key>N</Key>}
        <span>{label}</span>
      </button>
    </div>
  );
}
