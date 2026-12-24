/** Chooses what covers the game. Phases come from the statechart and live values from koota. */
import { useSelector } from '@xstate/react';
import { type ComponentType, Suspense, use } from 'react';
import { ErrorBoundary, type FallbackProps } from 'react-error-boundary';

import type { Game } from '../game/game';
import { flow, type Phase } from '../state/flow-machine';
import { useStore } from '../state/settings';
import { GameContext, useGame } from './context';
import { isTouch } from './fullscreen';
import { DesktopHud } from './hud';
import { PauseMenu } from './pause';
import { School } from './school';
import { Choice, Down, Ending, Loading, Lost, Scene, Stopped, Title } from './screens';
import { TouchPlay } from './touch';

const SCREENS: Record<Phase, ComponentType> = {
  loading: Loading,
  title: Title,
  school: School,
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

function Playing({ starting }: { readonly starting: Promise<Game> }) {
  const game = use(starting);
  const locale = useStore((s) => s.settings.locale);
  const Screen = SCREENS[useSelector(flow, (s) => s.value)];
  return (
    <GameContext value={game}>
      <Veil />
      <Screen key={locale} />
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
    <ErrorBoundary FallbackComponent={Crash}>
      <Suspense fallback={<Loading />}>
        <Playing starting={starting} />
      </Suspense>
    </ErrorBoundary>
  );
}
