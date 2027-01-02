/** Chooses what covers the game. Phases come from the statechart and live values from koota. */
import { useSelector } from '@xstate/react';
import { useTrait } from 'koota/react';
import { type ComponentType, Suspense, use } from 'react';
import { ErrorBoundary, type FallbackProps } from 'react-error-boundary';

import type { Game } from '../game/game';
import { flow, type Phase } from '../state/flow-machine';
import { Atlas, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import { Backdrop } from './backdrop';
import { GameContext, useGame } from './context';
import { CounterMenu } from './counter';
import { isTouch } from './fullscreen';
import { DesktopHud } from './hud';
import { MtrMap } from './mtr-map';
import { PauseMenu } from './pause';
import { Choice, Down, Ending, Loading, Lost, Scene, Stopped, Title } from './screens';
import { TouchPlay } from './touch';

const SCREENS: Record<Phase, ComponentType> = {
  loading: Loading,
  title: Title,
  playing: isTouch ? TouchPlay : DesktopHud,
  scene: Scene,
  choice: Choice,
  paused: PauseMenu,
  down: Down,
  ending: Ending,
  lost: Lost,
};

const cover = (game: Game) => (el: HTMLDivElement) =>
  game.onDisplay(() => {
    el.style.opacity = String(game.veil);
  });
function Veil() {
  return <div ref={cover(useGame())} aria-hidden="true" className="absolute inset-0 bg-black opacity-0" />;
}

const whiteout = (game: Game) => (el: HTMLDivElement) =>
  game.onDisplay(() => {
    el.style.opacity = String(game.combat.fire.flash.opacity);
  });

function Playing({ starting }: { readonly starting: Promise<Game> }) {
  const game = use(starting);
  const { locale, shake } = useStore((s) => s.settings);
  const phase = useSelector(flow, (s) => s.value);
  // Tapping the map freezes the game clock, including a flash already on screen.
  const mapPaused = useTrait(world, Atlas)?.waits;
  const Screen = SCREENS[phase];
  return (
    <GameContext value={game}>
      <Veil />
      <Screen key={locale} />
      {phase === 'playing' && !mapPaused && (
        <div
          ref={whiteout(game)}
          aria-hidden="true"
          className={`flashbang pointer-events-none absolute inset-0 z-50 opacity-0 ${shake ? 'bg-white motion-reduce:bg-white/35' : 'bg-white/35'}`}
        />
      )}
      {/* a counter's menu waits behind the pause page, which switching to another app opens */}
      {phase === 'playing' && <CounterMenu key={`counter-${locale}`} />}
      {phase === 'playing' && <MtrMap key={`mtr-${locale}`} />}
    </GameContext>
  );
}

function Crash({ error }: FallbackProps) {
  return <Stopped reason={error instanceof Error ? error.message : ''} />;
}

export function App({ starting }: { readonly starting: Promise<Game> }) {
  // the graphics chip can go while the game still loads, and then there is no game to wait for
  const lost = useSelector(flow, (s) => s.value === 'lost');
  if (lost) return <Lost />;
  return (
    <>
      <Backdrop />
      <ErrorBoundary FallbackComponent={Crash}>
        <Suspense fallback={<Loading />}>
          <Playing starting={starting} />
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
