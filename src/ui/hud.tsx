/** In-game display. The touch layout in touch.tsx composes the same parts differently. */
import { useTrait } from 'koota/react';
import type { ReactNode } from 'react';

import type { Game } from '../game/game';
import { CAST } from '../game/story';
import { distance as far, m, money, nameOf, percent } from '../i18n';
import { clock } from '../logic/daylight';
import { LEADERS } from '../logic/economy';
import { heatLevel, signalFor } from '../logic/heat';
import type { Text } from '../logic/mission-machine';
import { ARMOUR, MENDS } from '../logic/vitals';
import {
  Atlas,
  Counter,
  Camera35,
  Clock,
  HeatState,
  Notice,
  Objective,
  Prompt,
  Release,
  Ride,
  Vitals,
  Weapon,
  Whereabouts,
  world,
} from '../state/observable-traits';
import { useStore } from '../state/settings';
import type { Gunman } from '../systems/combat/gunmen';
import { type Shout, SHOUTS } from '../systems/combat/police';
import { useGame } from './context';
import { isTouch } from './fullscreen';
import { Key } from './key';
import { OpenMap, QuickMap } from './minimap';
import { SignalMark } from './signal';

const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const distance = (metres: number) => (metres >= 1000 ? far(metres) : m.metres({ n: metres }));

export function Goal() {
  const o = useTrait(world, Objective);
  const text = o?.text();
  if (!o || !text) return null;
  const urgent = !o.up && o.seconds >= 0 && o.seconds < 20;
  return (
    <section aria-label={m.objective()} className="over max-w-[min(22rem,58vw)]">
      <p className="text-lg leading-tight font-bold md:text-xl">{text}</p>
      {(o.seconds >= 0 || o.metres >= 0) && (
        <p className="mt-1 flex gap-4 text-lg font-bold text-sodium">
          {o.seconds >= 0 && <span className={urgent ? 'text-[#ff9a86]' : undefined}>{duration(o.seconds)}</span>}
          {o.metres >= 0 && <span>{distance(o.metres)}</span>}
        </p>
      )}
      {o.total > 0 && (
        <progress
          aria-label={m.objective_progress()}
          max={o.total}
          value={o.progress}
          className="meter mt-1.5 block w-40"
        />
      )}
    </section>
  );
}

export function Wallet() {
  const cash = useStore((s) => s.save.cash);
  const minutes = useTrait(world, Clock)?.minutes ?? 0;
  return (
    <p className="over flex justify-end gap-4 text-xl font-bold max-[380px]:gap-2 max-[380px]:text-base max-[340px]:flex-col max-[340px]:items-end max-[340px]:gap-0 max-[340px]:leading-none">
      <time>{clock(minutes)}</time>
      <span className="text-sodium">{money(cash)}</span>
    </p>
  );
}

export function Trouble() {
  const signal = signalFor(useTrait(world, HeatState)?.points ?? 0);
  if (signal === 0) return null;
  return (
    <output className="flex flex-col items-end gap-1.5">
      <span
        key={signal}
        className="hoist flex items-center gap-2 rounded-[3px] border-[3px] border-soot bg-taxi px-2.5 py-0.5 text-white max-[640px]:gap-1 max-[640px]:px-1"
      >
        <SignalMark signal={signal} size={32} />
        <span className="font-display text-3xl leading-none max-[640px]:text-xl">{signal}</span>
      </span>
    </output>
  );
}

/** An officer has hold of you: what is happening, how long is left, and above the prompt that says what to press. */
export function Arrest() {
  const arrest = useTrait(world, Vitals)?.arrest ?? 0;
  const ride = useTrait(world, Ride);
  if (arrest <= 0.02) return null;
  return (
    <div className="over flex flex-col items-center gap-1.5 text-center">
      <p role="alert" className="font-display text-2xl text-[#ff9a86] md:text-3xl">
        {ride?.kind && ride.role !== 'passenger' ? m.arrest_riding() : m.arrest_held()}
      </p>
      <progress
        aria-label={m.arrest()}
        max={1}
        value={arrest}
        className="meter h-3 w-64 border-2 border-soot [--fill:#ff6b57]"
      />
    </div>
  );
}

export function Compass({ size, children }: { readonly size: string; readonly children?: ReactNode }) {
  const health = useTrait(world, Vitals)?.health ?? 100;
  const armour = useStore((s) => s.save.armour);
  const ring = health < 35 ? 'var(--color-taxi)' : '#39b98c';
  return (
    <div className="flex items-end gap-4">
      <div className="relative">
        {armour > 0 && (
          <div
            className="absolute -inset-1.5 rounded-full"
            style={{
              // dark towards the middle, to keep the two rings apart
              background: `radial-gradient(closest-side, var(--color-soot) calc(100% - 4px), transparent 0), conic-gradient(#8fc1ea ${(armour / ARMOUR) * 360}deg, var(--color-soot) 0)`,
            }}
          />
        )}
        <div
          className={`${size} relative rounded-full p-[5px]`}
          style={{
            // the light notch is as far as health comes back by itself
            background: `conic-gradient(transparent ${MENDS * 3.6 - 2}deg, var(--color-enamel) 0 ${MENDS * 3.6 + 2}deg, transparent 0), conic-gradient(${ring} ${health * 3.6}deg, var(--color-soot) 0)`,
          }}
        >
          <OpenMap />
          <span className="sr-only">{m.health({ percent: percent(health / 100) })}</span>
          {armour > 0 && <span className="sr-only">{`${m.armour()} ${percent(armour / ARMOUR)}`}</span>}
        </div>
      </div>
      {children}
    </div>
  );
}

function StreetPlate() {
  const w = useTrait(world, Whereabouts);
  // on a short screen the plate would stand in the view through a scope
  const scoped = useTrait(world, Weapon)?.scoped;
  if (!w?.name || scoped) return null;
  return (
    <p className="plate px-3 py-0.5 text-center leading-tight" translate="no">
      <span className="block font-semibold">{w.name}</span>
      <span lang="zh-Hant-HK" className="block text-lg font-black">
        {w.zh}
      </span>
    </p>
  );
}

/** The red speed display fitted to every green minibus. */
export function Speedometer() {
  const ride = useTrait(world, Ride);
  if (!ride?.kind || ride.role === 'passenger') return null;
  return (
    <div className="flex items-end gap-3">
      <div className="over text-right leading-tight whitespace-nowrap max-[640px]:hidden">
        <p className="text-lg font-bold">{nameOf(ride)}</p>
        <progress
          aria-label={m.condition()}
          max={100}
          value={ride.health}
          className={`meter mt-1 ml-auto block w-24 ${ride.health < 35 ? '[--fill:#ff6b57]' : '[--fill:#39b98c]'}`}
        />
      </div>
      <p className="rounded-[3px] border-[3px] border-soot bg-[#1a0604] whitespace-nowrap px-3 py-1 font-display text-4xl leading-none text-led [text-shadow:0_0_7px_#ff3b2288]">
        <span className="inline-block min-w-[3ch] text-right">{ride.speed}</span>
        <span className="ml-1.5 font-sans text-base font-bold">km/h</span>
      </p>
    </div>
  );
}

/** A passenger's place on the tram: where it is now, and where it is heading next. */
export function TramCard() {
  const ride = useTrait(world, Ride);
  if (ride?.role !== 'passenger') return null;
  const at = ride.at.trim();
  const next = ride.stop.trim();
  // At the terminus the game puts the end-of-line instruction in `stop` instead of a stop name.
  const end = next === m.tram_end();
  const following = next && next !== at && !end ? next : '';
  return (
    <section
      aria-label={m.tram_ride()}
      aria-live="polite"
      className="plate max-w-full overflow-hidden text-left leading-tight"
    >
      <p className="bg-tram px-3 py-1 text-xs font-bold tracking-wider text-enamel">{m.tram_ride()}</p>
      {(at || following || end) && (
        <div className="space-y-0.5 px-3 py-1.5">
          {at && <p className="text-lg font-bold">{m.tram_at({ stop: at })}</p>}
          {end && <p className="text-base font-semibold text-tram">{next}</p>}
          {following && <p className="text-base font-semibold text-tram">{m.tram_next({ stop: following })}</p>}
        </div>
      )}
    </section>
  );
}

export const NAMES: Record<string, Text> = {
  pistol: m.gun_pistol,
  tec9: m.gun_tec9,
  smg: m.gun_smg,
  shotgun: m.gun_shotgun,
  rifle: m.gun_rifle,
  sniper: m.gun_sniper,
  rpg: m.gun_rpg,
  grenade: m.gun_grenade,
  smoke: m.gun_smoke,
  flashbang: m.gun_flashbang,
  claypot: m.gun_claypot,
  umbrella: m.gun_umbrella,
};
/** What is in your hand and how many rounds are left. */
function Ammunition() {
  const w = useTrait(world, Weapon);
  const riding = useTrait(world, Ride)?.kind;
  if (!w?.gun) return null;
  if (w.gun === 'umbrella') return <p className="over text-lg font-bold">{NAMES[w.gun]()}</p>;
  // the reload key tunes the radio in a vehicle, including the tram
  const low = !riding && !w.reloading && w.loaded <= 3 && w.spare > 0;
  return (
    <div className="over text-right leading-tight">
      <p className="text-lg font-bold">{w.reloading ? m.reloading() : NAMES[w.gun]()}</p>
      <p aria-label={m.ammo({ loaded: w.loaded, spare: w.spare })} className="font-display text-3xl leading-none">
        <span className={w.loaded <= 3 ? 'text-[#ff9a86]' : undefined}>{w.loaded}</span>
        <span className="ml-1.5 font-sans text-lg font-bold">{w.spare}</span>
      </p>
      {low && (
        <p className="mt-1 flex items-center justify-end gap-2 text-base font-bold">
          <Key>R</Key>
          {m.pad_reload()}
        </p>
      )}
      {w.loaded + w.spare === 0 && <p className="mt-1 text-base font-bold text-[#ff9a86]">{m.ammo_out()}</p>}
    </div>
  );
}

/** The sights. Moved straight from the game clock, because React has no business re-rendering on every frame. */
const track = (game: Game) => (el: HTMLDivElement) => {
  const mark = el.querySelector('[data-hit]');
  return game.onDisplay(() => {
    const s = game.combat.sight;
    el.style.opacity = s.shown ? '1' : '0';
    el.style.transform = `translate(${(s.x * innerWidth) / 2}px, ${(-s.y * innerHeight) / 2}px)`;
    el.style.setProperty('--gap', `${4 + (s.wide * innerHeight) / 2}px`);
    el.style.color = s.foe ? '#ff6b57' : '#f3f3ee';
    if (mark instanceof HTMLElement) {
      mark.style.opacity = s.hit > 0 || s.down > 0 ? '1' : '0';
      mark.style.color = s.down > 0 ? '#ff6b57' : '#f3f3ee';
    }
  });
};
export function Crosshair() {
  const weapon = useTrait(world, Weapon);
  const game = useGame();
  if (!weapon?.gun) return null;
  return (
    <>
      {weapon.scoped && <div aria-hidden="true" className="scope" />}
      <div ref={track(game)} aria-hidden="true" className="sights absolute top-1/2 left-1/2 size-0 opacity-0">
        <i />
        <i />
        <i />
        <i />
        <span data-hit="" className="absolute -translate-1/2 font-sans text-4xl leading-none font-black opacity-0">
          ×
        </span>
      </div>
    </>
  );
}

type Labelled = Pick<Gunman, 'person' | 'low' | 'sighted' | 'health' | 'most'>;
/** Keeps words over somebody's head, above the sights, and out of sight where they would cover anything else on screen. */
const hang = (game: Game, find: () => Labelled | undefined, within?: number) => (el: HTMLParagraphElement) => {
  const line = el.querySelector('span');
  const bar = el.querySelector('i');
  let [half, tall] = [0, 0];
  let taken: DOMRect[] = [];
  // reading the page can lay it out again, so that is done ten times a second rather than every frame
  const measure = game.onDisplay(() => {
    if (!find()) return;
    [half, tall] = [el.offsetWidth / 2, el.offsetHeight];
    taken = Array.from(
      document.querySelectorAll('#ui :is(.over, .plate, output, button):not([data-boss], [data-shout])'),
      (other) => other.getBoundingClientRect(),
    );
  }, 10);
  const follow = game.onDisplay(() => {
    const boss = find();
    const at = boss ? game.nameplate(boss, within) : null;
    if (!boss || !at?.clear) {
      el.style.opacity = '0';
      return;
    }
    const middle = ((1 + at.x) * innerWidth) / 2;
    const head = ((1 - at.y) * innerHeight) / 2;
    let foot = Math.max(tall + 8, head - 6);
    const s = game.combat.sight;
    const [across, down] = [((1 + s.x) * innerWidth) / 2, ((1 - s.y) * innerHeight) / 2];
    const aimed = s.shown && Math.hypot(middle - across, head - down) < innerHeight * 0.15;
    if (s.shown && Math.abs(middle - across) < half + 20 && foot > down - 20 && foot - tall < down + 20)
      foot = down - 20;
    const covers = taken.some((b) => {
      const level = b.left < middle + half && b.right > middle - half;
      return b.width > 0 && level && b.top < foot && b.bottom > foot - tall;
    });
    el.style.opacity = covers || !(at.near || aimed) ? '0' : String(at.clear);
    el.style.transform = `translate(${middle - half}px, ${foot - tall}px)`;
    if (line) line.style.visibility = boss.health < boss.most ? 'visible' : 'hidden';
    if (bar) bar.style.transform = `scaleX(${boss.health / boss.most})`;
  });
  return () => {
    measure();
    follow();
  };
};
/** Who the boss is, and once he is hurt how much he has left. A photograph is taken without it. */
export function BossTags() {
  const game = useGame();
  if (useTrait(world, Camera35)?.active) return null;
  return LEADERS.map((who) => (
    <p
      key={who}
      ref={hang(game, () => game.gunmen.standing.find((g) => g.boss === who))}
      aria-hidden="true"
      data-boss={who}
      translate="no"
      className="over fixed top-0 left-0 text-center text-sm leading-tight font-semibold whitespace-nowrap opacity-0 transition-opacity duration-150"
    >
      {nameOf(CAST[who])}
      <span className="invisible mx-auto mt-0.5 block h-1.5 w-12 border border-soot bg-soot/70">
        <i className="block h-full origin-left bg-taxi" />
      </span>
    </p>
  ));
}

const WORDS: Record<Shout, () => string> = {
  out: m.shout_out,
  freeze: m.shout_freeze,
  engine: m.shout_engine,
  gun: m.shout_gun,
  lost: m.shout_lost,
  alone: m.shout_alone,
};
/** What an officer shouts, over their head. */
export function Shouts() {
  const game = useGame();
  if (useTrait(world, Camera35)?.active) return null;
  const find = (line: Shout) => () => {
    const { shout } = game.police;
    // a shout is heard round a corner too
    return shout?.line === line
      ? { person: shout.who.person, low: false, sighted: true, health: 1, most: 1 }
      : undefined;
  };
  return SHOUTS.map((line) => (
    <p
      key={line}
      ref={hang(game, find(line), 35)}
      aria-hidden="true"
      data-shout={line}
      className="over fixed top-0 left-0 text-center text-sm leading-tight font-semibold whitespace-nowrap opacity-0 transition-opacity duration-150"
    >
      {WORDS[line]()}
    </p>
  ));
}

export function Announcement() {
  const n = useTrait(world, Notice);
  const update = useTrait(world, Release)?.shown;
  // it would lie across the reticle
  const scoped = useTrait(world, Weapon)?.scoped;
  const tone = n?.tone === 'good' ? 'text-[#7fe3bb]' : n?.tone === 'bad' ? 'text-[#ff9a86]' : 'text-sodium';
  return (
    <div aria-live="polite" className={`flex justify-center ${scoped ? 'opacity-0' : ''}`}>
      {n?.title() && (
        <div className="over max-w-md text-center pointer-fine:max-w-[min(28rem,36vw)]">
          <p className={`font-display text-2xl text-balance md:text-4xl ${tone}`}>{n.title()}</p>
          <p className="mt-1 text-lg font-semibold text-balance">{n.body()}</p>
        </div>
      )}
      {update && !n?.title() && (
        <p className="plate max-w-md px-3 py-1 text-center text-lg leading-tight font-bold text-balance">
          {m.update_notice()}
        </p>
      )}
    </div>
  );
}

function KeyPrompt() {
  const prompt = useTrait(world, Prompt);
  const text = prompt?.text();
  const take = prompt?.take();
  // the camera has the screen, and its own keys sit where this would
  if (useTrait(world, Camera35)?.active || !text) return null;
  return (
    <div className="absolute bottom-28 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-lg font-bold">
      <p className="plate flex items-center gap-3 px-3 py-1.5">
        <kbd className="rounded-[2px] bg-soot px-2.5 font-sans font-bold text-enamel">{prompt?.kick ? 'Q' : 'E'}</kbd>
        {text}
      </p>
      {take && (
        <p className="plate flex items-center gap-3 px-3 py-1.5">
          <kbd className="rounded-[2px] bg-taxi px-2.5 font-sans font-bold text-white">Q</kbd>
          {take}
        </p>
      )}
    </div>
  );
}

/** Asks for the camera when there is something to photograph. */
export function PhotoHint() {
  const lens = useTrait(world, Camera35);
  if (!lens || lens.active || !lens.hint()) return null;
  return (
    <p className="over flex items-center justify-center gap-3 text-center text-lg font-bold">
      <Key>C</Key>
      {lens.hint()}
    </p>
  );
}
const SHUTTER: readonly (readonly [string, Text])[] = [
  ['Space', m.pad_shutter],
  ['C', m.pad_lower],
];
export function Viewfinder() {
  const lens = useTrait(world, Camera35);
  if (!lens?.active) return null;
  return (
    <div className="viewfinder absolute inset-[9%] border-2 border-enamel pointer-coarse:landscape:inset-x-36">
      <div className="over absolute inset-x-0 bottom-12 text-center text-lg font-bold pointer-coarse:landscape:bottom-3">
        <p>{lens.hint()}</p>
        {isTouch ? (
          <p>{m.photo_tap()}</p>
        ) : (
          <p className="mt-1 flex items-center justify-center gap-3">
            {SHUTTER.map(([key, label]) => (
              <span key={key}>
                <Key>{key}</Key> {label()}
              </span>
            ))}
          </p>
        )}
      </div>
      <span className="absolute top-1/2 left-1/2 h-8 w-px -translate-1/2 bg-enamel" />
      <span className="absolute top-1/2 left-1/2 h-px w-8 -translate-1/2 bg-enamel" />
    </div>
  );
}

/** How fast the game runs here. The numbers are written straight into the page, like the sights. */
const measure = (game: Game) => (el: HTMLParagraphElement) =>
  game.onDisplay(() => {
    const { fps, ms, worst } = game.gfx.pace;
    if (!fps) return;
    el.textContent = el.dataset['short']
      ? m.pace_short({ fps })
      : m.pace({ fps, ms: ms.toFixed(1), worst: worst.toFixed(0) });
  }, 2);
/** A phone only has room for the first of the numbers. The problem report has the rest. */
export function Pace({ short = false }: { readonly short?: boolean }) {
  const shown = useStore((s) => s.settings.stats);
  const game = useGame();
  if (!shown) return null;
  return (
    <p
      ref={measure(game)}
      data-short={short || undefined}
      className={`over text-sm font-semibold ${short ? '' : 'absolute inset-x-0 top-1.5 text-center'}`}
    />
  );
}

const WALKING: readonly (readonly [string, Text])[] = [
  ['W A S D', m.do_move],
  ['Shift', m.do_sprint],
  ['Space', m.do_jump],
  ['E', m.do_enter],
  ['Q', m.do_kick],
  ['C', m.do_camera],
];
const RIDING: readonly (readonly [string, Text])[] = [
  ['W S', m.do_drive],
  ['A D', m.do_move],
  ['Space', m.pad_brake],
  ['E', m.pad_exit],
  ['H', m.do_horn],
  ['R', m.do_radio],
  ['T', m.do_recover],
];
/** A cow has no radio. */
const COWBOY = RIDING.filter(([key]) => key !== 'R');
const MOTORMAN: readonly (readonly [string, Text])[] = [
  ['W S', m.do_drive],
  ['E', m.pad_exit],
  ['H', m.do_bell],
  ['R', m.do_radio],
];
const PASSENGER: readonly (readonly [string, Text])[] = [
  ['E', m.pad_exit],
  ['Q', m.tram_take],
  ['H', m.do_bell],
  ['R', m.do_radio],
];
/** What the keys do right now, until the player puts it away. The way to the menu always stays on screen. */
function Guide() {
  const open = useStore((s) => s.settings.guide);
  const ride = useTrait(world, Ride);
  const role = ride?.role;
  const weapon = useTrait(world, Weapon);
  const owned = weapon?.owned ?? 0;
  // empty hands need the key too, to get something back out
  const armed: readonly (readonly [string, Text])[] = [
    ...(weapon?.gun === 'umbrella' ? ([[m.key_click(), m.do_swing]] as const) : []),
    ...(weapon?.gun && weapon.gun !== 'umbrella'
      ? ([
          [m.key_click(), m.do_fire],
          [m.key_rclick(), m.do_aim],
          // at the wheel that key is the radio's, and an empty gun reloads by itself
          ...(role ? [] : ([['R', m.pad_reload]] as const)),
        ] as const)
      : []),
    ...(owned > 1 || (owned === 1 && !weapon?.gun) ? ([['X', m.do_swap]] as const) : []),
    ...(weapon?.grenades && !role ? ([['B', m.pad_grenade]] as const) : []),
    ...(weapon?.smoke && !role ? ([['N', m.pad_smoke]] as const) : []),
    ...(weapon?.flashbang && !role ? ([['Z', m.pad_flashbang]] as const) : []),
    ...(weapon?.claypot && !role ? ([['Y', m.pad_claypot]] as const) : []),
  ];
  const hunted = heatLevel(useTrait(world, HeatState)?.points ?? 0) > 0;
  const paying: readonly (readonly [string, Text])[] = hunted ? [['V', m.do_bribe]] : [];
  const prompt = useTrait(world, Prompt);
  const asking = prompt?.text();
  // a counter's menu takes the same side of the screen
  // nor anything bright over the black round a scope
  const lens = useTrait(world, Camera35)?.active;
  // and it would stick out from under the large map
  const atlas = useTrait(world, Atlas)?.open;
  // on a short screen the news reaches the two-column guide, so the guide folds into one column beside it until it has gone
  const news = Boolean(useTrait(world, Notice)?.title());
  if (useTrait(world, Counter)?.id || weapon?.scoped || lens || atlas) return null;
  const list = open
    ? role
      ? [
          ...(role === 'passenger'
            ? PASSENGER
            : ride?.kind === 'tram'
              ? MOTORMAN
              : ride?.kind === 'cow'
                ? COWBOY
                : RIDING),
          ...armed,
        ]
      : [...WALKING.filter(([key]) => key !== 'Q' || !prompt?.take()), ...armed, ...paying]
    : [];
  const all = [...list, ['M', m.tab_map], ['G', open ? m.guide_hide : m.hud_guide], ['Esc', m.hud_menu]] as const;
  return (
    <dl
      aria-label={m.guide()}
      // a short screen has no room for the guide and a use prompt at once, so the guide gives way.
      // a low one has no room for all of it beside the news, which leaves the ways to the map, the guide and the menu
      className={`over absolute top-1/2 right-6 -translate-y-1/2 space-y-1.5 text-base font-semibold [@media(max-height:760px)]:space-y-0.5 [@media(max-height:760px)]:text-sm [@media(min-height:481px)_and_(max-height:600px)]:grid-cols-2 [@media(min-height:481px)_and_(max-height:600px)]:gap-x-4 [@media(min-height:481px)_and_(max-height:600px)]:gap-y-0.5 [@media(min-height:481px)_and_(max-height:600px)]:space-y-0 short:top-28 short:right-36 short:translate-y-0 short:gap-x-4 short:gap-y-1.5 short:space-y-0 short:grid-cols-2 ${asking ? 'short:hidden' : 'short:grid'} ${news ? '' : '[@media(min-height:481px)_and_(max-height:600px)]:grid'}`}
    >
      {all.map(([key, label], i) => (
        <div
          key={key}
          className={`flex flex-row-reverse items-center gap-3 ${news && i < list.length ? '[@media(min-height:481px)_and_(max-height:600px)]:hidden' : ''}`}
        >
          <dt className="flex min-w-20 [text-shadow:none]">
            <Key>{key}</Key>
          </dt>
          <dd>{label()}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DesktopHud() {
  return (
    <div className="absolute inset-0">
      <div className="absolute top-5 left-6">
        <Goal />
      </div>
      <div className="absolute top-5 right-6">
        <Wallet />
        <div className="mt-2">
          <Trouble />
        </div>
      </div>
      <div className="absolute bottom-6 left-6">
        <Compass size="size-48">
          <StreetPlate />
        </Compass>
      </div>
      <div className="absolute right-6 bottom-6 flex flex-col items-end gap-3">
        <Ammunition />
        <TramCard />
        <Speedometer />
      </div>
      <BossTags />
      <Shouts />
      <Crosshair />
      <div className="absolute inset-x-0 top-[18%] px-6">
        <Announcement />
      </div>
      <div className="absolute inset-x-0 bottom-44 flex flex-col items-center gap-1.5">
        <PhotoHint />
        <Arrest />
      </div>
      <KeyPrompt />
      <Viewfinder />
      <Guide />
      <Pace />
      <QuickMap />
    </div>
  );
}
