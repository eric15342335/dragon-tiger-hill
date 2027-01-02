/** Koota traits: the live state of the simulation. React reads the singletons, systems write them. */
import { createWorld, trait } from 'koota';

import { blank, m } from '../i18n';
import { COLD } from '../logic/heat';
import type { Text } from '../logic/mission-machine';

export const Vitals = trait({ health: 100, arrest: 0 });
export const HeatState = trait({ ...COLD, storm: 0 });
export const Clock = trait({ minutes: 17 * 60 + 38 });
export const Ride = trait<{
  name: string;
  zh: string;
  kind: string;
  speed: number;
  health: number;
  tuned: number;
  /** On its side, or the throttle held with nothing to show for it. */
  stuck: boolean;
  role: '' | 'driver' | 'passenger';
  at: string;
  stop: string;
}>({ name: '', zh: '', kind: '', speed: 0, health: 100, tuned: 0, stuck: false, role: '', at: '', stop: '' });
export const Whereabouts = trait({ id: '', name: '', zh: '' });
export const Objective = trait({
  text: () => blank,
  seconds: -1,
  /** Whether the clock counts up, so that a small number is no cause for alarm. */
  up: false,
  progress: 0,
  total: 0,
  metres: -1,
});
/** The weapon in hand. An empty name means bare hands. */
export const Weapon = trait({
  gun: '',
  owned: 0,
  loaded: 0,
  spare: 0,
  reloading: false,
  grenades: 0,
  smoke: 0,
  flashbang: 0,
  claypot: 0,
  scoped: false,
});
/** On your feet, off the ground long enough to open the umbrella, or hanging from it. */
export const Stance = trait<{ doing: 'stand' | 'air' | 'glide' }>({ doing: 'stand' });
/** What a button would do here. It is the one for getting in and using things, unless `kick` says otherwise. */
/** `take` is what the kick key does instead of kicking, next to what the use key does. */
export const Prompt = trait({ text: () => blank, kick: false, take: () => blank });
/** The large map over the game. `waits` holds the world still under it. */
export const Atlas = trait({ open: false, waits: false });
/** The interactive MTR system map and exit picker. */
export const Transit = trait({ open: false, from: '', station: '' });
export const Camera35 = trait({ active: false, hint: () => blank });
/** The open menu of a business. An empty id means none. `sold` changes with every purchase, to redraw it. */
export const Counter = trait({ id: '', at: 0, sold: 0 });
export const Notice = trait({ title: () => blank, body: () => blank, tone: 'info', seconds: 0 });
/** A newer version of the game: whether there is one, and whether the notice about it is up. */
export const Release = trait({ newer: false, shown: false });
export const Boot = trait({ label: () => m.load_signal, amount: 0 });
/** A loading message, which can be asked for in either language. */
export type Label = typeof m.load_signal;

export const world = createWorld(
  Vitals,
  HeatState,
  Clock,
  Ride,
  Whereabouts,
  Objective,
  Prompt,
  Weapon,
  Stance,
  Camera35,
  Atlas,
  Transit,
  Counter,
  Notice,
  Release,
  Boot,
);

/** Returns true when every key in `patch` already matches `current` by `Object.is`. */
export function unchanged(current: object | undefined, patch: object): boolean {
  if (!current) return false;
  for (const [k, v] of Object.entries(patch)) if (!Object.is(Reflect.get(current, k), v)) return false;
  return true;
}

/** The time left is not on screen, so it stays out of the state, which would have the page drawn again every frame. */
let left = 0;
/** Shows a message long enough to read it, then clears it on the game clock. */
export function notify(title: Text, body: Text = blank, tone: 'info' | 'good' | 'bad' = 'info') {
  left = 2.6 + body().length * 0.07;
  world.set(Notice, { title, body, tone, seconds: left });
}
export function fadeNotice(dt: number) {
  const n = world.get(Notice);
  if (!n || n.seconds <= 0) return;
  left -= dt;
  if (left <= 0) world.set(Notice, { title: blank, body: blank, seconds: 0 });
}
