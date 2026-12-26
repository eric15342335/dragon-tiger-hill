/** Full-screen moments: loading, title, dialogue, the choice, setbacks and endings. */
import { useSelector } from '@xstate/react';
import { useTrait } from 'koota/react';
import { Phone } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { CAST, SCENES, TIGERS } from '../game/story';
import { m, money, nameOf, TITLE } from '../i18n';
import { loss } from '../logic/economy';
import { heatLevel, SIGNALS } from '../logic/heat';
import { flow } from '../state/flow-machine';
import { Boot, HeatState, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import { useGame } from './context';
import { canFill, fill, isTouch, needsHomeScreen } from './fullscreen';
import { Key } from './key';
import { LanguageButton } from './language-button';
import { Sheet, UpdateButton } from './pause';
import { ProblemReport } from './problem';

/** Puts the keyboard on the main action when a screen opens. */
const focus = (el: HTMLElement | null) => {
  el?.focus({ preventScroll: true });
};
const send = (type: 'NEXT' | 'SKIP' | 'RESUME') => () => {
  flow.send({ type });
};

/** The title: a small street nameplate over the three big characters. */
function Nameplate() {
  return (
    <h1 translate="no">
      <span className="nametag text-sm md:text-base short:text-xs">{TITLE.name}</span>
      <span
        lang="zh-Hant-HK"
        className="over mt-2 block font-title text-7xl leading-none md:text-9xl short:mt-1 short:text-6xl"
      >
        {TITLE.zh}
      </span>
    </h1>
  );
}

function Curtain({ children }: { readonly children: ReactNode }) {
  return (
    <main className="marquee clear pointer-events-auto absolute inset-0 flex flex-col overflow-y-auto p-5 pb-8 md:p-12 short:py-4">
      <div className="mt-auto w-full max-w-[36rem] shrink-0 short:max-w-[25rem]">
        <Nameplate />
        {children}
      </div>
    </main>
  );
}
/** Nobody can pick a language before the game arrives, so what loads is named in both. */
const ZH = { locale: 'yue-HK' } as const;
const EN = { locale: 'en-HK' } as const;
export function Loading() {
  const boot = useTrait(world, Boot);
  const amount = boot?.amount ?? 0;
  return (
    <Curtain>
      <progress aria-label={`${m.loading({}, ZH)} ${m.loading({}, EN)}`} max={1} value={amount} className="sr-only" />
      <div className="over mt-6 flex items-end justify-between gap-4 short:mt-3">
        <p className="text-lg leading-snug font-semibold short:text-base">
          <span lang="zh-Hant-HK" className="block short:inline">
            {boot?.label({}, ZH)}…
          </span>{' '}
          <span lang="en" className="block text-base short:inline short:text-sm">
            {boot?.label({}, EN)}…
          </span>
        </p>
        <span aria-hidden="true" className="text-2xl font-bold text-sodium tabular-nums short:text-xl">
          {Math.round(amount * 100)}%
        </span>
      </div>
      {/* each step says where it will end, and the slow glide there goes on while the step holds up the page */}
      <div aria-hidden data-loading-bar className="meter mt-3 w-full short:mt-2">
        <div
          className="h-full origin-left bg-sodium motion-safe:transition-transform motion-safe:duration-[8s] motion-safe:ease-out"
          style={{ transform: `scaleX(${amount})` }}
        />
      </div>
      {/* the typhoon coming in: each signal goes up as the bar passes under it */}
      <div
        aria-hidden="true"
        className="over mt-1.5 flex justify-between text-base font-bold tabular-nums short:text-sm"
      >
        {SIGNALS.slice(1).map((signal, i, all) => (
          <span
            key={signal}
            className={`motion-safe:transition-colors ${amount >= i / (all.length - 1) ? 'text-sodium' : 'text-enamel/70'}`}
          >
            {signal}
          </span>
        ))}
      </div>
      <LanguageButton className="corner" />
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
    <aside className="plate mt-5 flex max-w-lg items-center gap-4 px-3 py-1 text-base leading-snug short:mt-3 short:text-sm">
      <p>{m.home_tip()}</p>
      <button
        type="button"
        className="min-h-12 min-w-12 shrink-0 font-bold underline"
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
    game.begin();
  };
  return (
    <main className="marquee clear pointer-events-auto absolute inset-0 flex flex-col overflow-y-auto p-5 pb-8 md:p-12 short:py-4 [&>:first-child]:mt-auto">
      <Nameplate />
      <p className="arrive over mt-4 max-w-lg text-xl font-semibold short:mt-2 short:max-w-lg short:text-base short:leading-snug">
        {m.title_pitch()}
      </p>
      <div className="arrive mt-5 flex flex-wrap items-center gap-3 short:mt-3 short:gap-2">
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
        <UpdateButton />
      </div>
      <HomeTip />
      <LanguageButton className="corner" />
    </main>
  );
}

export function Scene() {
  const { scene, line } = useSelector(flow, (s) => s.context);
  const said = SCENES[scene]?.at(line);
  if (!said) return null;
  const who = CAST[said.who];
  return (
    <div className="absolute inset-0 flex flex-col justify-between">
      {/* a click anywhere moves on, and the button below does the same for everyone else */}
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0" onClick={send('NEXT')} />
      <div className="h-[8%] bg-black short:hidden" />
      <div className="subtitles clear relative mt-auto bg-black px-5 pt-4 pb-5 md:px-12 short:flex short:items-end short:gap-6 short:px-6 short:py-2 short:max-[720px]:gap-2 short:max-[720px]:px-4">
        <div aria-live="polite" className="mx-auto min-h-28 w-full max-w-3xl short:min-h-20">
          <p className="text-lg font-bold short:mr-3 short:inline" style={{ color: who.color }}>
            {said.phone && (
              <>
                <Phone aria-hidden="true" className="mr-2 inline size-4" />
                <span className="sr-only">{m.on_phone()} </span>
              </>
            )}
            {nameOf(who)}
          </p>
          <p className="mt-1 text-xl leading-snug font-medium md:text-2xl short:inline short:text-lg short:max-[600px]:text-base">
            {said.text()}
          </p>
        </div>
        <div className="mx-auto mt-2 flex max-w-3xl shrink-0 justify-end gap-3 short:max-[720px]:gap-2">
          <button
            type="button"
            className="flex min-h-13 items-center gap-2 px-4 text-lg font-semibold underline-offset-4 hover:underline short:max-[720px]:px-1"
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
  const id = useId();
  if (step?.kind !== 'choose') return null;
  return (
    // the question takes the keyboard rather than an answer, or a key still held from the talk would give one
    <dialog
      ref={focus}
      open
      aria-labelledby={id}
      tabIndex={-1}
      className="clear absolute inset-0 m-0 flex size-full max-h-none max-w-none flex-col items-center justify-end gap-6 border-0 bg-transparent p-6 pb-14 text-inherit outline-none"
    >
      <h2 id={id} className="over font-display text-3xl text-balance md:text-5xl">
        {step.text()}
      </h2>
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
    </dialog>
  );
}

const FATES = {
  nicked: { title: m.nicked, cost: m.nicked_cost },
  wiped: { title: m.wiped, cost: m.wiped_cost },
} as const;
export function Down() {
  const game = useGame();
  const fate = FATES[useSelector(flow, (s) => s.context.how)];
  const cash = useStore((s) => s.save.cash);
  const cost = loss(cash, heatLevel(useTrait(world, HeatState)?.points ?? 0));
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="fate"
      aria-describedby="cost"
      className="clear absolute inset-0 grid place-items-center bg-soot/65 p-6 text-center backdrop-grayscale"
    >
      <div>
        <h2 id="fate" className="over font-display text-[min(3.75rem,13vw)] md:text-8xl">
          {fate.title()}
        </h2>
        <p id="cost" className="mt-4 text-xl font-semibold">
          {fate.cost({ sum: money(cost) })}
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
      <button ref={focus} type="button" className="arrow mt-5 text-xl" onClick={send('RESUME')}>
        {m.keep_riding()}
      </button>
    </main>
  );
}
