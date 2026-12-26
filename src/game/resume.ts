/** Carries play across a reload of the page, so that a new graphics setting does not cost you your place. */
import { z } from 'zod';

import type { Kind } from '../actors/vehicles/vehicle-model-factory';
import { U } from '../core/rendering/shared-uniforms';
import { trace } from '../core/trace';
import { ORDER, UNARMED } from '../logic/arms';
import { LEADERS } from '../logic/economy';
import { PLACES, recess, STAGES } from '../logic/wat';
import { flow, phase } from '../state/flow-machine';
import { HeatState, Vitals, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import type { Spot } from '../systems/navigation/navigation-facade';
import type { Game } from './game';
import { version } from './release';
import { MISSIONS, TARGETS } from './story';

const KEY = 'dragon-tiger-hill-resume';
const spot = z.object({ x: z.number(), y: z.number(), z: z.number() });
const count = z.int().min(0);
const rounds = z.partialRecord(z.enum(ORDER), count);
const KINDS = [
  'sedan',
  'taxi',
  'minibus',
  'van',
  'patrol',
  'bus',
  'coupe',
  'scooter',
  'tram',
] as const satisfies Kind[];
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
      kind: z.enum(KINDS),
      heading: z.number(),
      health: z.number().positive(),
      prop: z.string().nullable(),
      /** On a tram, whether you drive it yourself. */
      taken: z.boolean().default(false),
    })
    .nullable(),
  health: z.number().positive().max(100),
  unhurt: z.number().min(0).default(99),
  killings: z.number().min(0).default(0),
  played: z.number().min(0).default(0),
  falls: z.array(z.number().min(0)).default([]),
  held: z.enum([...ORDER, 'umbrella']).nullable(),
  loaded: rounds,
  spare: rounds,
  points: z.number().min(0).max(100),
  unseen: z.number().min(0).default(0),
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
  /** AP Wat, and how many are left of him and his men. Not there when an older version set this aside. */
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
});
export type Snapshot = z.infer<typeof schema>;

function snapshot(game: Game): Snapshot {
  const { player, director, combat, world: scenery } = game;
  const { mission, run } = director;
  const v = player.vehicle;
  const prop = [...director.props].find(([, car]) => car === v)?.[0] ?? null;
  return schema.parse({
    release: version(),
    at: player.position,
    heading: player.heading,
    // a failed attempt still waiting on its fade goes back to the checkpoint too
    aloft: run?.status === 'failed' || (!v && (player.mode === 'glide' || !player.grounded)),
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
    health: world.get(Vitals)?.health,
    unhurt: game.unhurt,
    killings: game.killings,
    played: game.played,
    falls: game.falls,
    held: combat.arms.held,
    loaded: combat.arms.loaded,
    spare: combat.arms.spare,
    points: world.get(HeatState)?.points,
    unseen: world.get(HeatState)?.unseen,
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
    job: game.jobs.running,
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
  });
}

/** Loads the page again. Anything already played is set aside first, and picked up by `resume`. */
export function reload(game: Game) {
  const now = phase();
  // only these have a place to come back to; anywhere else the title screen is where you were
  if (now === 'playing' || now === 'paused')
    try {
      sessionStorage.setItem(KEY, JSON.stringify(snapshot(game)));
    } catch {
      // storage switched off or full: the new setting still applies, from the title screen
    }
  location.reload();
}

/** Reads what was set aside, once. */
function take(): Snapshot | null {
  try {
    const text = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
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

/** Goes straight back into play, if the last page set anything aside. */
export function resume(game: Game) {
  const kept = take();
  if (!kept) return;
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
      const v = game.vehicleRegistry.spawn(car.kind, car.x, car.y, car.z, car.heading, true);
      v.health = car.health;
      if (car.prop) director.props.set(car.prop, v);
      game.board(v);
    }
  }
  if (story && steps) {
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
  world.set(Vitals, { health: kept.health });
  game.unhurt = kept.unhurt;
  game.killings = kept.killings;
  game.played = kept.played;
  game.falls = kept.falls;
  game.world.sky.minutes = kept.minutes;
  game.world.sky.storm = kept.storm;
  director.forecast = kept.forecast;
  game.rig.snap(player.position, player.heading);
  soundOnNextInput(game);
  // a mouse can only be taken back after a click, so a mouse player is met by the pause screen and its Resume button
  if (game.input.precise) flow.send({ type: 'PAUSE' });
}
