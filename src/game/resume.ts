/** Carries play across a reload or a closed page, so that neither costs you your place. */
import { z } from 'zod';

import { U } from '../core/rendering/shared-uniforms';
import { trace } from '../core/trace';
import { CARRIED, UNARMED } from '../logic/arms';
import { LEADERS } from '../logic/economy';
import { eased } from '../logic/heat';
import { RIDES } from '../logic/records';
import { PLACES, recess, STAGES } from '../logic/wat';
import { flow, phase } from '../state/flow-machine';
import { HeatState, Vitals, world } from '../state/observable-traits';
import { lastPlace, useStore } from '../state/settings';
import type { Spot } from '../systems/navigation/navigation-facade';
import type { Game } from './game';
import { version } from './release';
import { MISSIONS, TARGETS } from './story';

const KEY = 'dragon-tiger-hill-resume';
const spot = z.object({ x: z.number(), y: z.number(), z: z.number() });
const count = z.int().min(0);
const rounds = z.partialRecord(z.enum(CARRIED), count);
const place = z.object({ name: z.string(), zh: z.string(), x: z.number(), z: z.number() });
const job = z.object({
  kind: z.enum(['food', 'race', 'fare']),
  job: z.object({
    at: count,
    count,
    elapsed: z.number().min(0),
    limit: z.number().nullable(),
    crashes: count,
    dazed: z.number(),
    status: z.literal('active'),
  }),
  stops: z.array(spot.extend({ place: place.optional() })),
  metres: z.number(),
});
const schema = z.object({
  /** Which release set this aside. */
  release: z.string().optional(),
  at: spot,
  heading: z.number(),
  /** In the air, where nobody can be put back. */
  aloft: z.boolean(),
  car: spot
    .extend({
      kind: z.enum(RIDES),
      heading: z.number(),
      health: z.number().positive(),
      prop: z.string().nullable(),
      /** On a tram, whether you drive it yourself. */
      taken: z.boolean().default(false),
    })
    .nullable(),
  health: z.number().positive().max(100),
  arrest: z.number().min(0).max(1).default(0),
  unhurt: z.number().min(0).default(99),
  trip: z.number().min(0).default(0),
  tripStarted: z.number().min(0).default(0),
  killings: z.number().min(0).default(0),
  played: z.number().min(0).default(0),
  falls: z.array(z.number().min(0)).default([]),
  held: z.enum([...CARRIED, 'umbrella']).nullable(),
  loaded: rounds,
  spare: rounds,
  points: z.number().min(0).max(100),
  unseen: z.number().min(0).default(0),
  risen: z.number().min(0).default(99),
  minutes: z.number(),
  storm: z.number(),
  forecast: z.number(),
  story: z
    .object({
      chapter: count,
      run: z.object({ step: count, elapsed: z.number().min(0), progress: z.number().min(0) }),
      checkpoint: spot.extend({ step: count }),
      /** Who is left of the crew you are fighting, so that a reload does not stand the others up again. */
      fight: z.object({ left: count, boss: z.boolean() }).nullable(),
      /** Where the chase ended, once it has. */
      van: spot.nullable(),
    })
    .nullable(),
  job: job.nullable(),
  /** Max Hung, and how many are left of him and his men. Not there when an older version set this aside. */
  wat: z
    .object({
      stage: z.enum(STAGES),
      left: count,
      place: z.enum(PLACES).default('pier'),
      calm: z.boolean().default(false),
      clock: z.object({ wait: z.number(), alone: z.number() }).default(() => ({ wait: recess(0.5), alone: 0 })),
    })
    .prefault({ stage: 'due', left: 0 }),
  /** What fallen bosses have left lying about. */
  bundles: z.array(spot.extend({ who: z.enum(LEADERS) })).default([]),
  /** President's BMW spawn, first-board T8 trigger, and respawn cooldown. */
  bmw: z
    .object({
      spawned: z.boolean(),
      triggered: z.boolean(),
      respawnAt: z.number().nullable(),
    })
    .prefault({ spawned: true, triggered: false, respawnAt: null }),
});
export type Snapshot = z.infer<typeof schema>;

function snapshot(game: Game): Snapshot {
  const { player, director, combat, world: scenery } = game;
  const { mission, run } = director;
  // whoever is down has paid for it, and comes round without the car or the signal
  const down = phase() === 'down';
  const v = down ? null : player.vehicle;
  const prop = [...director.props].find(([, car]) => car === v)?.[0] ?? null;
  return schema.parse({
    release: version(),
    at: player.position,
    heading: player.heading,
    // a failed attempt still waiting on its fade goes back to the checkpoint too
    aloft: down || run?.status === 'failed' || (!v && (player.mode === 'glide' || !player.grounded)),
    car: v && {
      x: v.position.x,
      y: v.position.y,
      z: v.position.z,
      kind: v.kind,
      heading: v.heading,
      // A tram can be shot down to nothing while still holding its passenger; keep that ride recoverable.
      health: v.kind === 'tram' ? Math.max(1, v.health) : v.health,
      prop,
      taken: player.driving === v,
    },
    health: down ? 100 : world.get(Vitals)?.health,
    arrest: down ? 0 : world.get(Vitals)?.arrest,
    unhurt: game.unhurt,
    trip: down ? 0 : game.trip,
    tripStarted: down ? 0 : game.tripStarted,
    killings: down ? 0 : game.killings,
    played: game.played,
    falls: game.falls,
    held: combat.arms.held,
    loaded: combat.arms.loaded,
    spare: combat.arms.spare,
    points: down ? 0 : world.get(HeatState)?.points,
    unseen: world.get(HeatState)?.unseen,
    risen: game.risen,
    minutes: scenery.sky.minutes,
    storm: scenery.sky.storm,
    forecast: director.forecast,
    story: mission &&
      run && {
        chapter: MISSIONS.indexOf(mission),
        run,
        checkpoint: director.savedCheckpoint,
        fight: director.fight,
        van: U.vanStop.value.x < 10000 ? TARGETS['van'] : null,
      },
    job: down ? null : game.jobs.running,
    wat: {
      stage: game.wat.stage,
      left: game.gunmen.standing.length,
      place: game.wat.place,
      calm: game.wat.calm,
      clock: game.wat.clock,
    },
    bundles: [...game.bundles]
      .filter(([, b]) => b.mesh.visible)
      .map(([who, b]) => ({ who, x: b.mesh.position.x, y: b.mesh.position.y, z: b.mesh.position.z })),
    bmw: game.presidentBmw,
  });
}

/** Officers who are still picking up your money, and whoever is about to report you, will not be there after a reload. */
function settle({ police, accidents }: Game) {
  const heat = world.get(HeatState);
  if (heat && police.agreed) world.set(HeatState, eased(heat));
  accidents.settle();
}

/** Whether there is a place to come back to. A chapter that has only been talked about starts again, talk and all. */
function placed({ director: { mission, run } }: Game) {
  const now = phase();
  if (now === 'scene' || now === 'choice') return !mission || (run?.step ?? 0) > 0;
  return now === 'playing' || now === 'paused' || now === 'down';
}

/** Sets your place aside whenever the page may be about to close, until play goes on. */
export function remember(game: Game) {
  const keep = () => {
    if (placed(game)) lastPlace.write(JSON.stringify(snapshot(game)));
  };
  // a phone may close a page it has hidden without another word
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) keep();
  });
  window.addEventListener('pagehide', () => {
    if (placed(game)) settle(game);
    keep();
  });
  flow.subscribe(({ value }) => {
    if (value === 'playing') lastPlace.write(null);
  });
}

/** Loads the page again. Anything already played is set aside first, and picked up by `resume`. */
export function reload(game: Game) {
  const now = phase();
  // only these have a place to come back to; anywhere else the title screen is where you were
  if (now === 'playing' || now === 'paused')
    try {
      settle(game);
      sessionStorage.setItem(KEY, JSON.stringify(snapshot(game)));
    } catch {
      // storage switched off or full: the new setting still applies, from the title screen
    }
  location.reload();
}

/** Reads what was set aside. */
function take(read: () => string | null): Snapshot | null {
  try {
    const text = read();
    if (text === null) return null;
    const kept = schema.safeParse(JSON.parse(text));
    if (!kept.success) trace('resume refused', kept.error.message);
    return kept.data ?? null;
  } catch {
    return null;
  }
}

/** A browser only allows sound after a key or a click, and the reload has used up the last one. */
function soundOnNextInput(game: Game) {
  const once = new AbortController();
  const start = async () => {
    once.abort();
    await game.audio.start();
    const { music, effects } = useStore.getState().settings;
    game.audio.levels(music, effects);
  };
  // a finger counts once it is lifted, not when it comes down
  window.addEventListener('pointerup', () => void start(), { signal: once.signal });
  window.addEventListener('keydown', () => void start(), { signal: once.signal });
}

/** Goes straight back into play, if the last page asked for that. */
export function resume(game: Game) {
  const kept = take(() => {
    const text = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return text;
  });
  if (!kept) return;
  restore(game, kept);
  soundOnNextInput(game);
  // a mouse can only be taken back after a click, so a mouse player is met by the pause screen and its Resume button
  if (game.input.precise) flow.send({ type: 'PAUSE' });
}

/** Leaves the title screen for where you were when the page closed, or for the start of the chapter. */
export function carryOn(game: Game) {
  const kept = phase() === 'title' ? take(lastPlace.read) : null;
  if (!kept) {
    game.begin();
    return;
  }
  void game.audio.start();
  restore(game, kept);
}

function restore(game: Game, kept: Snapshot) {
  const { player, director, combat } = game;
  const chapter = game.setOut();
  const { story, car } = kept;
  // a chase or a flight cannot be picked up half way, so those go back to where they can be tried from
  const steps = story && MISSIONS[story.chapter]?.steps;
  const step = steps?.[story?.run.step ?? 0];
  // a newer release may have put a building there
  const clear = <T extends Spot>(q: T): T =>
    kept.release === version() || game.navigation.open(q) ? q : { ...q, ...game.navigation.rescue(q) };
  const built = clear(kept.at) !== kept.at;
  const again = story !== null && (step?.kind === 'chase' || kept.aloft || built);
  const at = again ? clear(story.checkpoint) : (kept.aloft && game.navigation.rescue(kept.at)) || clear(kept.at);
  player.teleport(at.x, at.y, at.z, kept.heading);
  game.presidentBmw = { ...kept.bmw };
  if (car && !again && !built) {
    if (car.kind === 'tram') {
      const tram = game.traffic.restoreTram(car, car.heading);
      if (tram) {
        tram.health = car.health;
        tram.occupied = !car.taken;
        game.board(tram);
      } else {
        // No tram left to put them back on: set the passenger down on the pavement instead of the rails.
        const safe = game.navigation.rescue(car);
        if (safe) player.teleport(safe.x, safe.y, safe.z, kept.heading);
      }
    } else {
      if (car.kind === 'bmw' && game.presidentCar) {
        game.vehicleRegistry.remove(game.presidentCar);
        game.presidentCar = null;
      }
      const v = game.vehicleRegistry.spawn(car.kind, car.x, car.y, car.z, car.heading, true);
      v.health = car.health;
      if (car.kind === 'bmw') {
        v.pinned = true;
        game.presidentCar = v;
        game.presidentBmw = { ...kept.bmw, spawned: true };
      }
      if (car.prop) director.props.set(car.prop, v);
      game.board(v);
    }
  } else if (!kept.bmw.spawned && kept.bmw.respawnAt !== null && game.presidentCar) {
    game.vehicleRegistry.remove(game.presidentCar);
    game.presidentCar = null;
  }
  // a newer release may have shortened the chapter
  if (story && step) {
    const run = again ? { step: story.checkpoint.step, elapsed: 0, progress: 0 } : story.run;
    director.resume(
      story.chapter,
      { ...run, status: 'active' },
      clear(story.checkpoint),
      story.van,
      again ? null : story.fight,
    );
  } else director.start(chapter);
  if (kept.job) game.jobs.restore(kept.job);
  const { left, ...wat } = kept.wat;
  Object.assign(game.wat, wat);
  if (game.wat.here) game.wat.post(left);
  for (const bundle of kept.bundles) game.leave(bundle.who, bundle);
  // after the step has been staged, which sets some of these itself
  combat.arms = { ...UNARMED, held: kept.held, loaded: kept.loaded, spare: kept.spare };
  world.set(HeatState, { points: kept.points, unseen: kept.unseen });
  world.set(Vitals, { health: kept.health, arrest: kept.arrest });
  game.risen = kept.risen;
  game.unhurt = kept.unhurt;
  game.trip = kept.trip;
  game.tripStarted = kept.tripStarted;
  game.killings = kept.killings;
  game.played = kept.played;
  game.falls = kept.falls;
  game.world.sky.minutes = kept.minutes;
  game.world.sky.storm = kept.storm;
  director.forecast = kept.forecast;
  game.rig.snap(player.position, player.heading);
}
