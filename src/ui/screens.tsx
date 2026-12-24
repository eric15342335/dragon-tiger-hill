/** Full-screen moments: loading, title, dialogue, the choice, setbacks and endings. */
import { useSelector } from '@xstate/react';
import { useTrait } from 'koota/react';
import type { ReactNode } from 'react';

import { CAST, SCENES, TIGERS } from '../game/story';
import { m, nameOf, TITLE } from '../i18n';
import { flow } from '../state/flow-machine';
import { Boot, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import { useGame } from './context';
import { canFill, fill, isTouch, needsHomeScreen } from './fullscreen';
import { Key } from './key';
import { Sheet } from './pause';
import { ProblemReport } from './problem';

/** Puts the keyboard on the main action when a screen opens. */
const focus = (el: HTMLButtonElement | null) => {
  el?.focus({ preventScroll: true });
};
const send = (type: 'NEXT' | 'SKIP' | 'RESUME') => () => {
  flow.send({ type });
};

/** The title as a pair of junction nameplates. */
function Nameplate() {
  return (
    <h1 className="plate w-fit px-5 pt-2 pb-3 md:px-8 md:pt-3 md:pb-5 short:px-4 short:pt-1 short:pb-2" translate="no">
      <span className="block text-center text-2xl font-bold md:text-4xl short:text-xl">{TITLE.name}</span>
      <span lang="zh-Hant-HK" className="block font-title text-7xl leading-[1.05] md:text-9xl short:text-6xl">
        {TITLE.zh}
      </span>
    </h1>
  );
}

function Curtain({ children }: { readonly children: ReactNode }) {
  return (
    <main className="clear pointer-events-auto absolute inset-0 grid overflow-y-auto bg-soot p-6 short:py-4">
      <div className="m-auto w-[min(30rem,84vw)]">
        <Nameplate />
        {children}
      </div>
    </main>
  );
}
export function Loading() {
  const boot = useTrait(world, Boot);
  return (
    <Curtain>
      <progress aria-label={m.loading()} max={1} value={boot?.amount ?? 0} className="meter mt-8 block w-full" />
      <p className="mt-3 text-lg">{boot?.label()}…</p>
    </Curtain>
  );
}
export function Lost() {
  return <Halt title={m.lost_title()} body={m.lost_body()} />;
}
export function Stopped({ reason }: { readonly reason: string }) {
  return <Halt title={m.stopped_title()} body={m.stopped_body()} reason={reason} />;
}
function Halt({
  title,
  body,
  reason = '',
}: {
  readonly title: string;
  readonly body: string;
  readonly reason?: string;
}) {
  return (
    <Curtain>
      <div role="alert" className="mt-8 text-lg short:mt-3 short:leading-snug">
        <p className="font-bold">{title}</p>
        <p>{body}</p>
        {reason && <p className="mt-2 break-words opacity-80">{reason}</p>}
      </div>
      <div className="mt-6 flex flex-wrap items-start gap-3 short:mt-3 short:flex-nowrap">
        <button
          type="button"
          className="arrow shrink-0 text-lg"
          onClick={() => {
            location.reload();
          }}
        >
          {m.reload()}
        </button>
        <ProblemReport />
      </div>
    </Curtain>
  );
}

/** iPhones only give the whole screen to a game that was opened from the home screen. Said once. */
function HomeTip() {
  const shown = useStore((s) => s.settings.tip);
  const set = useStore((s) => s.set);
  if (!needsHomeScreen || !shown) return null;
  return (
    <aside className="plate absolute top-3 right-4 max-w-72 p-3 pb-0 text-base leading-snug portrait:left-4">
      <p>{m.home_tip()}</p>
      <button
        type="button"
        className="min-h-12 font-bold underline"
        onClick={() => {
          set({ tip: false });
        }}
      >
        {m.home_tip_close()}
      </button>
    </aside>
  );
}

export function Title() {
  const game = useGame();
  const started = useStore((s) => s.save.chapter > 0);
  const reset = useStore((s) => s.reset);
  const play = () => {
    if (isTouch && canFill) void fill();
    void game.begin();
  };
  return (
    <main className="clear absolute inset-0 flex flex-col justify-end bg-linear-to-t from-soot/85 to-transparent to-60% p-5 pb-8 md:p-12 short:py-4">
      <Nameplate />
      <p className="over mt-4 max-w-lg text-xl font-semibold short:mt-2 short:text-lg short:leading-snug">
        {m.title_pitch()}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button ref={focus} type="button" data-cuelume-tap="success" className="arrow text-xl" onClick={play}>
          {started ? m.continue_game() : m.start()}
        </button>
        {started && (
          <button
            type="button"
            data-cuelume-tap
            className="plate plain text-lg"
            onClick={() => {
              reset();
              play();
            }}
          >
            {m.start_over()}
          </button>
        )}
        <Sheet page="controls" />
        <Sheet page="options" />
        <button type="button" className="plate plain text-lg" onClick={() => game.startSchool()}>
          {m.ox_title()}
        </button>
      </div>
      <HomeTip />
    </main>
  );
}

export function Scene() {
  const game = useGame();
  const { scene, line } = useSelector(flow, (s) => s.context);
  const said = SCENES[scene]?.at(line);
  if (!said) return null;
  const who = CAST[said.who];
  return (
    <div className="absolute inset-0 flex flex-col justify-between">
      {scene === 'm4c' && (
        <button
          type="button"
          className="plate plain absolute top-4 right-4 z-10 min-h-12"
          onClick={() => game.startSchool()}
        >
          {m.ox_title()}
        </button>
      )}
      {/* a click anywhere moves on, and the button below does the same for everyone else */}
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0" onClick={send('NEXT')} />
      <div className="h-[8%] bg-black short:hidden" />
      <div className="clear relative bg-black px-5 pt-4 pb-5 md:px-12 short:flex short:items-end short:gap-6 short:px-6 short:py-3">
        <div aria-live="polite" className="mx-auto min-h-28 w-full max-w-3xl short:min-h-20">
          <p className="text-lg font-bold" style={{ color: who.color }}>
            {nameOf(who)}
          </p>
          <p className="mt-1 text-xl leading-snug font-medium md:text-2xl short:text-xl">{said.text()}</p>
        </div>
        <div className="mx-auto mt-2 flex max-w-3xl shrink-0 justify-end gap-3">
          <button
            type="button"
            className="flex min-h-13 items-center gap-2 px-4 text-lg font-semibold underline-offset-4 hover:underline"
            onClick={send('SKIP')}
          >
            <span aria-hidden="true">
              <Key>X</Key>
            </span>
            {m.skip_scene()}
          </button>
          <button ref={focus} type="button" data-cuelume-tap="tap" className="arrow text-lg" onClick={send('NEXT')}>
            <span aria-hidden="true">
              <Key>E</Key>
            </span>
            {m.next()}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Choice() {
  const { director } = useGame();
  const { step } = director;
  if (step?.kind !== 'choose') return null;
  return (
    <div className="clear absolute inset-0 flex flex-col items-center justify-end gap-6 p-6 pb-14">
      <h2 className="over font-display text-3xl text-balance md:text-5xl">{step.text()}</h2>
      <div className="flex flex-wrap justify-center gap-4">
        {step.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="plate plain min-w-64 text-xl"
            onClick={() => {
              director.choose(o.id);
            }}
          >
            {o.label()}
          </button>
        ))}
      </div>
    </div>
  );
}

const FATES = {
  nicked: { title: m.nicked, cost: m.nicked_cost },
  wiped: { title: m.wiped, cost: m.wiped_cost },
} as const;
export function Down() {
  const game = useGame();
  const fate = FATES[useSelector(flow, (s) => s.context.how)];
  return (
    <div
      role="alertdialog"
      aria-labelledby="fate"
      aria-describedby="cost"
      className="clear absolute inset-0 grid place-items-center bg-soot/65 p-6 text-center backdrop-grayscale"
    >
      <div>
        <h2 id="fate" className="over font-display text-6xl md:text-8xl">
          {fate.title()}
        </h2>
        <p id="cost" className="mt-4 text-xl font-semibold">
          {fate.cost()}
        </p>
        <button
          ref={focus}
          type="button"
          className="arrow mt-6 text-xl"
          onClick={() => {
            game.respawn();
          }}
        >
          {m.try_again()}
        </button>
      </div>
    </div>
  );
}

export function Ending() {
  const save = useStore((s) => s.save);
  const left = TIGERS.length - save.tigers.length;
  return (
    <main className="clear absolute inset-0 flex flex-col items-start justify-end bg-linear-to-t from-soot/85 to-transparent to-60% p-5 pb-8 md:p-12">
      <h2 className="over font-display text-4xl text-balance md:text-6xl">
        {save.ending === 'harbour' ? m.end_harbour() : m.end_court()}
      </h2>
      <p className="over mt-3 max-w-xl text-xl font-semibold">{left > 0 ? m.end_left({ count: left }) : m.end_all()}</p>
      {save.school && (
        <p className="over mt-2 max-w-xl text-lg">{save.ending === 'harbour' ? m.ox_harbour() : m.ox_court()}</p>
      )}
      <button ref={focus} type="button" className="arrow mt-5 text-xl" onClick={send('RESUME')}>
        {m.keep_riding()}
      </button>
    </main>
  );
}
