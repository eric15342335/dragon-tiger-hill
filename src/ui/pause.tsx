/** The pause menu: map, journal, options, controls and credits. */
import { useTrait } from 'koota/react';
import { Camera } from 'lucide-react';
import { AlertDialog, Dialog, Label, RadioGroup, Slider, Switch, Tabs } from 'radix-ui';
import { type ReactNode, useId, useState } from 'react';

import { forget } from '../game/offline';
import { reload } from '../game/resume';
import { LANDMARKS, MISSIONS, TIGERS } from '../game/story';
import { isLocale, LANGUAGES, locales, m, nameOf, percent } from '../i18n';
import type { Text } from '../logic/mission-machine';
import { completion } from '../logic/save';
import { flow } from '../state/flow-machine';
import { Objective, Release, world } from '../state/observable-traits';
import { erase, type Settings, useStore } from '../state/settings';
import { useGame } from './context';
import { canFill, fill, isTouch, unfill, useFullscreen } from './fullscreen';
import { MapSheet, ZoomKey } from './minimap';
import { ProblemReport } from './problem';
import { RecordsPage } from './records';
import { Rich } from './rich';

function Dial({
  name,
  min = 0,
  max,
  children,
}: {
  readonly name: 'music' | 'effects' | 'sensitivity';
  readonly min?: number;
  readonly max: number;
  readonly children: string;
}) {
  const { audio } = useGame();
  const value = useStore((s) => s.settings[name]);
  const set = useStore((s) => s.set);
  return (
    <div className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-4">
      <span aria-hidden="true">{children}</span>
      <Slider.Root
        className="relative flex h-13 touch-none items-center"
        min={min}
        max={max}
        step={0.05}
        value={[value]}
        onValueChange={([v]) => {
          set({ [name]: v });
          const { music, effects } = useStore.getState().settings;
          audio.levels(music, effects);
        }}
      >
        <Slider.Track className="relative h-1.5 grow bg-soot/25">
          <Slider.Range className="absolute h-full bg-tram" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={children}
          className="block h-9 w-5 rounded-[3px] border-[3px] border-soot bg-enamel"
        />
      </Slider.Root>
      <span className="text-right font-semibold">{percent(value)}</span>
    </div>
  );
}
function OnOff({
  value,
  onChange,
  children,
}: {
  readonly value: boolean;
  readonly onChange: (on: boolean) => void;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-h-13 items-center justify-between gap-4">
      <Label.Root htmlFor={id} className="grow cursor-pointer py-3">
        {children}
      </Label.Root>
      <Switch.Root
        id={id}
        checked={value}
        onCheckedChange={onChange}
        className="h-9 w-16 rounded-[3px] border-[3px] border-soot bg-soot/25 data-[state=checked]:bg-tram"
      >
        <Switch.Thumb className="block h-full w-7 bg-enamel shadow-[0_0_0_2px_var(--color-soot)] transition-transform duration-150 data-[state=checked]:translate-x-[1.9rem]" />
      </Switch.Root>
    </div>
  );
}
function Toggle({ name, children }: { readonly name: 'invert' | 'shake' | 'stats'; readonly children: ReactNode }) {
  const value = useStore((s) => s.settings[name]);
  const set = useStore((s) => s.set);
  return (
    <OnOff
      value={value}
      onChange={(on) => {
        set({ [name]: on });
      }}
    >
      {children}
    </OnOff>
  );
}
function FullScreen() {
  const full = useFullscreen();
  return (
    <OnOff
      value={full}
      onChange={(on) => {
        void (on ? fill() : unfill());
      }}
    >
      {m.full_on()}
    </OnOff>
  );
}

const QUALITY: Record<Settings['tier'], Text> = {
  auto: m.q_auto,
  low: m.q_low,
  medium: m.q_medium,
  high: m.q_high,
  ultra: m.q_ultra,
};
const isTier = (v: string): v is Settings['tier'] => v in QUALITY;
function Picker({
  title,
  value,
  options,
  onPick,
}: {
  readonly title: string;
  readonly value: string;
  readonly options: readonly (readonly [string, string])[];
  readonly onPick: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="pt-4">
      <h3 id={id} className="font-bold">
        {title}
      </h3>
      <RadioGroup.Root
        aria-labelledby={id}
        value={value}
        onValueChange={onPick}
        className="mt-2 flex flex-wrap gap-2.5"
      >
        {options.map(([v, label]) => (
          <RadioGroup.Item
            key={v}
            value={v}
            className="min-h-13 min-w-20 rounded-[3px] border-[3px] border-soot px-4 font-bold hover:bg-sodium data-[state=checked]:bg-soot data-[state=checked]:text-enamel"
          >
            {label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
function Language() {
  const locale = useStore((s) => s.settings.locale);
  const set = useStore((s) => s.set);
  return (
    <Picker
      title={m.language()}
      value={locale}
      options={locales.map((l) => [l, LANGUAGES[l]] as const)}
      onPick={(v) => {
        if (isLocale(v)) set({ locale: v });
      }}
    />
  );
}
/** The arrow keys choose as they move, so the page waits until the choosing has stopped. */
let settling = 0;
function Graphics() {
  const game = useGame();
  const tier = useStore((s) => s.settings.tier);
  const set = useStore((s) => s.set);
  return (
    <>
      <Picker
        title={m.graphics()}
        value={tier}
        options={Object.entries(QUALITY).map(([id, label]) => [id, label()] as const)}
        onPick={(v) => {
          if (!isTier(v)) return;
          set({ tier: v });
          clearTimeout(settling);
          settling = window.setTimeout(() => {
            reload(game);
          }, 600);
        }}
      />
      <p className="mt-3 text-base">{m.graphics_note({ backend: game.gfx.backend })}</p>
    </>
  );
}
const startOver = async () => {
  erase();
  await forget();
  location.reload();
};
/** Asks before it throws a game away. */
export function Reset({
  label,
  about,
  onYes,
  className = '',
}: {
  readonly label: string;
  readonly about: string;
  readonly onYes: () => void;
  readonly className?: string;
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger data-cuelume-tap className={`plate plain text-lg ${className}`}>
        {label}
      </AlertDialog.Trigger>
      <AlertDialog.Content className="clear fixed inset-0 grid place-items-center overflow-y-auto bg-soot/75 p-4 text-soot outline-none">
        <div className="max-w-lg rounded-[3px] border-[3px] border-soot bg-enamel p-6">
          <AlertDialog.Title className="font-display text-3xl">{m.reset_sure()}</AlertDialog.Title>
          <AlertDialog.Description className="mt-3">{about}</AlertDialog.Description>
          <div className="mt-6 flex flex-wrap gap-3">
            <AlertDialog.Cancel className="arrow text-lg">{m.reset_no()}</AlertDialog.Cancel>
            <AlertDialog.Action className="plate plain text-lg [&:hover]:border-enamel" onClick={onYes}>
              {m.reset_yes()}
            </AlertDialog.Action>
          </div>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}
function Options() {
  return (
    <div className="max-w-xl">
      <Dial name="music" max={1}>
        {m.music()}
      </Dial>
      <Dial name="effects" max={1}>
        {m.effects()}
      </Dial>
      <Dial name="sensitivity" min={0.1} max={2}>
        {m.look_speed()}
      </Dial>
      <Toggle name="invert">{m.invert()}</Toggle>
      <Toggle name="shake">{m.shake()}</Toggle>
      <Toggle name="stats">{m.stats()}</Toggle>
      {isTouch && canFill && <FullScreen />}
      <Language />
      <Graphics />
      <div className="mt-8">
        <ProblemReport />
      </div>
      <Reset
        label={m.reset_game()}
        about={m.reset_about()}
        onYes={() => {
          void startOver();
        }}
        className="mt-8 [&:hover]:border-enamel"
      />
    </div>
  );
}

function Chapters() {
  const chapter = useStore((s) => s.save.chapter);
  return (
    <ol className="space-y-1.5">
      {MISSIONS.slice(0, chapter + 1).map((mission, i) => (
        <li key={mission.id} className="flex items-baseline justify-between gap-4">
          <span className={i < chapter ? undefined : 'font-bold'}>{mission.title()}</span>
          <span className="shrink-0">{i < chapter ? m.chapter_done() : m.chapter_now()}</span>
        </li>
      ))}
    </ol>
  );
}
function Album() {
  const photos = useStore((s) => s.save.photos);
  return (
    <ul className="space-y-3">
      {LANDMARKS.map((l) => {
        const taken = photos.includes(l.id);
        return (
          <li key={l.id} className="grid grid-cols-[1.75rem_1fr]">
            {taken ? <Camera aria-label={m.photographed()} size={18} className="mt-1 text-tram" /> : <span />}
            <div>
              <p className={taken ? 'font-bold' : undefined}>{nameOf(l)}</p>
              {taken && <p className="text-base">{l.fact()}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
/** In the order of TIGERS in the story. */
const HINTS: readonly Text[] = [
  m.tiger_hint_1,
  m.tiger_hint_2,
  m.tiger_hint_3,
  m.tiger_hint_4,
  m.tiger_hint_5,
  m.tiger_hint_6,
  m.tiger_hint_7,
  m.tiger_hint_8,
  m.tiger_hint_9,
  m.tiger_hint_10,
  m.tiger_hint_11,
  m.tiger_hint_12,
];
function Hints() {
  const found = useStore((s) => s.save.tigers);
  const id = useId();
  return (
    <section className="md:col-span-2">
      <h3 id={id} className="mb-2 text-xl font-bold">
        {m.tiger_hints()}
      </h3>
      <ol aria-labelledby={id} className="list-decimal space-y-1 pl-6">
        {HINTS.map((hint, i) => (
          <li key={hint()}>
            {hint()} {found.includes(i) && <strong>{m.tiger_found()}</strong>}
          </li>
        ))}
      </ol>
    </section>
  );
}
function Journal() {
  const save = useStore((s) => s.save);
  const done = completion(save, { chapters: MISSIONS.length, tigers: TIGERS.length, photos: LANDMARKS.length });
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <section>
        <h3 className="mb-2 text-xl font-bold">{m.story()}</h3>
        <Chapters />
        <p className="mt-6">
          {m.journal_total({ found: save.tigers.length, total: TIGERS.length, percent: percent(done / 100) })}
        </p>
      </section>
      <section>
        <h3 className="mb-2 text-xl font-bold">{m.landmarks()}</h3>
        <Album />
      </section>
      <Hints />
    </div>
  );
}

const keys =
  (text: string): Text =>
  () =>
    text;
const KEYS: readonly (readonly [Text, Text, Text])[] = [
  [m.do_move, keys('W A S D'), m.gp_left],
  [m.do_look, m.key_mouse, m.gp_right],
  [m.do_drive, keys('W S'), m.gp_triggers],
  [m.do_sprint, keys('Shift'), m.gp_rb],
  [m.do_jump, keys('Space'), m.gp_a],
  [m.do_enter, keys('E'), m.gp_y],
  [m.do_kick, keys('Q'), m.gp_x],
  [m.do_fire, m.key_fire, m.gp_rt],
  [m.do_swing, m.key_fire, keys('RT')],
  [m.do_aim, m.key_aim, m.gp_lt],
  [m.do_reload, keys('R'), m.gp_b],
  [m.do_swap, m.key_swap, m.gp_up],
  [m.do_grenade, keys('B'), m.gp_dright],
  [m.do_smoke, keys('N'), m.gp_smoke],
  [m.do_flashbang, keys('Z'), m.gp_flashbang],
  [m.do_claypot, keys('Y'), m.gp_claypot],
  [m.do_bribe, keys('V'), m.gp_r3],
  [m.do_camera, keys('C'), m.gp_lb],
  [m.do_horn, keys('H'), m.gp_r3],
  [m.do_radio, keys('R'), m.gp_b],
  [m.do_recover, keys('T'), m.gp_select],
  [m.do_pause, keys('Esc'), m.gp_start],
  [m.do_map, keys('M'), m.gp_dleft],
  [m.do_guide, keys('G'), m.gp_down],
  [m.do_next, m.key_next, m.gp_y],
  [m.do_skip, keys('X'), m.gp_up],
];
const TOUCH: readonly (readonly [Text, Text])[] = [
  [m.do_move, m.touch_left],
  [m.do_look, m.touch_right],
  [m.do_fire, m.touch_fire],
  [m.do_swing, m.touch_swing],
  [m.do_jump, m.touch_jump],
  [m.do_enter, m.touch_plate],
  [m.do_swap, m.touch_swap],
  [m.do_map, m.touch_map],
  [m.do_pause, m.touch_pause],
  [m.do_kick, m.touch_key],
  [m.do_sprint, m.touch_key],
  [m.do_reload, m.touch_key],
  [m.do_grenade, m.touch_key],
  [m.do_smoke, m.touch_key],
  [m.do_flashbang, m.touch_key],
  [m.do_claypot, m.touch_key],
  [m.do_bribe, m.touch_key],
  [m.do_camera, m.touch_key],
];
function TouchControls() {
  return (
    <table className="mb-8 w-full max-w-2xl text-left">
      <thead>
        <tr className="border-b-[3px] border-soot">
          {[m.col_action(), m.col_touch()].map((h) => (
            <th key={h} scope="col" className="pb-1.5">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {TOUCH.map(([action, how]) => (
          <tr key={action()} className="border-b border-soot/20">
            <th scope="row" className="py-1.5 pr-4 font-medium">
              {action()}
            </th>
            <td className="font-bold">{how()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Controls() {
  const keyboard = (
    <table className="w-full max-w-2xl text-left">
      <thead>
        <tr className="border-b-[3px] border-soot">
          {[m.col_action(), m.col_keyboard(), m.col_gamepad()].map((h) => (
            <th key={h} scope="col" className="pb-1.5">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {KEYS.map(([action, key, pad]) => (
          <tr key={action()} className="border-b border-soot/20">
            <th scope="row" className="py-1.5 pr-4 font-medium">
              {action()}
            </th>
            <td className="pr-4 font-bold">{key()}</td>
            <td>{pad()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  // a finger's way of doing things comes first where there are fingers
  return (
    <>
      {isTouch && <TouchControls />}
      {keyboard}
    </>
  );
}

/** Path data copied from Simple Icons 16.41.0. */
const MARKS = {
  github:
    'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  cloudflare:
    'M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727',
};
function Outside({ mark, text }: { readonly mark: keyof typeof MARKS; readonly text: string }) {
  return (
    <p className="flex items-center gap-2.5">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 fill-current">
        <path d={MARKS[mark]} />
      </svg>
      <span>
        <Rich text={text} />
      </span>
    </p>
  );
}

const CREDITS: readonly Text[] = [
  m.credits_people,
  m.credits_motion,
  m.credits_car,
  m.credits_map,
  m.credits_trees,
  m.credits_poster,
  m.credits_cow,
  m.credits_surfaces,
  m.credits_music,
  m.credits_music_by,
  m.credits_sounds,
  m.credits_cries,
  m.credits_type,
  m.credits_icons,
];
function Credits() {
  return (
    <div className="max-w-2xl space-y-3">
      <p>{m.credits_about()}</p>
      <ul className="list-disc space-y-1 pl-5">
        {CREDITS.map((line) => (
          <li key={line()}>
            <Rich text={line()} />
          </li>
        ))}
      </ul>
      <p>
        <Rich text={m.credits_code()} />
      </p>
      <Outside mark="github" text={m.credits_source()} />
      <Outside mark="cloudflare" text={m.credits_hosting()} />
    </div>
  );
}

/** One page of the menu on its own, so settings and keys can be read before the game starts. */
export function Sheet({ page }: { readonly page: 'options' | 'controls' }) {
  const [label, Page] = page === 'options' ? [m.tab_options, Options] : [m.tab_controls, Controls];
  return (
    <Dialog.Root>
      <Dialog.Trigger data-cuelume-tap className="plate plain text-lg">
        {label()}
      </Dialog.Trigger>
      <Dialog.Content
        // without it the game's key reader keeps the arrow keys, and the page does not scroll
        aria-modal="true"
        aria-describedby={undefined}
        className="clear absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-enamel p-4 text-lg text-soot outline-none md:p-10"
      >
        <div className="mx-auto max-w-5xl">
          <header className="mb-5 flex items-start justify-between gap-4">
            <Dialog.Title className="font-display text-3xl md:text-4xl">{label()}</Dialog.Title>
            <Dialog.Close className="arrow shrink-0 text-lg">{m.close()}</Dialog.Close>
          </header>
          <Page />
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

function MapPage() {
  const [zoomed, setZoomed] = useState(false);
  return (
    <MapSheet
      zoomed={zoomed}
      className="h-[calc(100dvh-14.5rem)] min-h-[25rem] short:h-[calc(100dvh-9.25rem)] short:min-h-[14rem] portrait:h-auto"
    >
      <ZoomKey zoomed={zoomed} onZoom={setZoomed} />
    </MapSheet>
  );
}

const PAGES = [
  { id: 'map', label: m.tab_map, Page: MapPage },
  { id: 'journal', label: m.tab_journal, Page: Journal },
  { id: 'records', label: m.tab_records, Page: RecordsPage },
  { id: 'options', label: m.tab_options, Page: Options },
  { id: 'controls', label: m.tab_controls, Page: Controls },
  { id: 'credits', label: m.tab_credits, Page: Credits },
] as const;
const resume = () => {
  flow.send({ type: 'RESUME' });
};
/** The game's own key reader skips events that are already handled, so Escape is dealt with here and only here. */
const escape = (e: KeyboardEvent) => {
  e.preventDefault();
  resume();
};
/** The key reader leaves every key to an open menu, so M is dealt with here too. */
const chart = (e: React.KeyboardEvent) => {
  if (e.code !== 'KeyM' || e.repeat) return;
  e.preventDefault();
  resume();
};

/** Only while a newer version is known. The page never loads it by itself. */
export function UpdateButton() {
  const game = useGame();
  if (!useTrait(world, Release)?.newer) return null;
  return (
    <button
      type="button"
      data-cuelume-tap
      className="plate plain shrink-0 text-lg"
      onClick={() => {
        reload(game);
      }}
    >
      {m.update_now()}
    </button>
  );
}

export function PauseMenu() {
  const goal = useTrait(world, Objective)?.text();
  return (
    <Dialog.Root open onOpenChange={resume}>
      <Dialog.Content
        aria-describedby={undefined}
        aria-modal="true"
        onEscapeKeyDown={escape}
        onKeyDown={chart}
        className="clear absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-enamel p-4 text-lg text-soot outline-none md:p-10 short:px-6 short:py-2"
      >
        {/* wider on a big screen, or the map sits small in the middle of a tall box */}
        <div className="mx-auto max-w-[max(64rem,min(110rem,150dvh))]">
          <header className="flex items-start justify-between gap-4">
            <div className="short:flex short:flex-wrap short:items-baseline short:gap-x-4">
              <Dialog.Title className="font-display text-3xl md:text-4xl short:text-2xl">{m.paused()}</Dialog.Title>
              {goal && <p className="mt-1 font-semibold">{goal}</p>}
            </div>
            <div className="flex flex-row-reverse flex-wrap gap-3">
              <Dialog.Close className="arrow shrink-0 text-lg">{m.resume()}</Dialog.Close>
              <UpdateButton />
            </div>
          </header>
          <Tabs.Root defaultValue="map" className="mt-5 short:mt-2">
            <Tabs.List aria-label={m.menu()} className="flex overflow-x-auto border-b-[3px] border-soot">
              {PAGES.map(({ id, label }) => (
                <Tabs.Trigger
                  key={id}
                  value={id}
                  data-cuelume-tap="select"
                  className="min-h-13 shrink-0 px-4 font-bold hover:bg-soot/10 focus-visible:-outline-offset-4 data-[state=active]:bg-soot data-[state=active]:text-enamel"
                >
                  {label()}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            {PAGES.map(({ id, Page }) => (
              <Tabs.Content key={id} value={id} className="pt-6 pb-10 short:pt-3 short:pb-2">
                <Page />
              </Tabs.Content>
            ))}
          </Tabs.Root>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
