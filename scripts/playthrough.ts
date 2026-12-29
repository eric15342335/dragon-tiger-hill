/**
 * Plays the whole story with a bot that uses the same controls as a person: it walks, drives, shoots, glides and presses
 * the buttons. Prints how each step went, puts a picture of every step on one sheet, and exits with an error when a step
 * cannot be finished.
 *
 *   bun run playthrough                         all five chapters, phone tier
 *   bun run playthrough --chapters 3 --verbose  only chapter 3, with a line every two seconds
 *
 * After a chapter it plays the first seconds of the next one, where faults between the two show up. A fight that is won
 * with nobody down is an error too.
 *
 * Every chapter gets a browser and a sheet of its own, all at once with 8 cores or more and in a row on fewer.
 */
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';

import { openGame } from './lib/game';
import { contactSheet } from './lib/sheet';

const { values } = parseArgs({
  options: {
    chapters: { type: 'string', default: '1,2,3,4,5' },
    page: { type: 'string', default: 'dist/index.html' },
    out: { type: 'string', default: 'reports/playthrough' },
    patience: { type: 'string', default: '420' },
    verbose: { type: 'boolean', default: false },
  },
});
const chapters = values.chapters.split(',');
if (chapters.length > 1) {
  const { page, patience, verbose, out } = values;
  const alone = (c: string) => {
    const options = ['--chapters', c, '--page', page, '--patience', patience, '--out', `${out}-${c}`];
    return Bun.spawn([process.execPath, import.meta.path, ...options, ...(verbose ? ['--verbose'] : [])], {
      stdio: ['ignore', 'inherit', 'inherit'],
    }).exited;
  };
  const codes = await (availableParallelism() >= 8
    ? Promise.all(chapters.map(alone))
    : Array.fromAsync(chapters, alone));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
const game = await openGame({ page: values.page, size: '640x360' });
const bot = await game.page.evaluateHandle(() => {
  const { game: g, flow } = window;
  type Point = [number, number];
  type Spot = { x: number; y: number; z: number };
  const { directions, onRoad, wrapPi, clamp } = window.streets;
  /** The way along the streets, on the left-hand side. */
  const drive = (from: Spot, to: Spot): Point[] => [
    ...directions(from, to).flatMap((s) => {
      const dir = s.to >= s.from ? 1 : -1;
      const points: Point[] = [];
      for (let i = s.from; (s.to - i) * dir >= 0; i += dir * 2) {
        // Use the outer lane under Route 4. A minibus 1.7 m from the centre line clips its piers.
        const q = onRoad(s.road, i, -dir * (s.road === 'CRW' ? 5.9 : 1.7));
        points.push([q.x, q.z]);
      }
      return points;
    }),
    [to.x, to.z],
  ];
  const read = g.input.read.bind(g.input);
  const state = {
    way: [] as Point[],
    t: 0,
    ticks: 0,
    stuck: 0,
    back: 0,
    pass: 0,
    tap: 0,
    downs: 0,
    last: '',
    hide: 0,
    corners: [] as Spot[],
    plan: 0,
    fought: false,
    skipped: '',
  };
  const hidden = () => ![...g.police.guards, ...g.police.units].some((o) => o.sees);
  const beside = ({ x, z }: Spot) => Math.hypot(g.player.position.x - x, g.player.position.z - z) < 13;
  const walk = (i: ReturnType<typeof read>, to: Spot, sprint: boolean, plan = 0.7) => {
    const p = g.player.position;
    state.plan -= 1 / 30;
    if (state.plan < 0) {
      state.plan = plan;
      state.corners = g.navigation.path(p, to).slice(1);
    }
    while (state.corners.length > 1 && Math.hypot(state.corners[0].x - p.x, state.corners[0].z - p.z) < 0.7)
      state.corners.shift();
    const c = state.corners[0] ?? to;
    const a = wrapPi(Math.atan2(c.x - p.x, c.z - p.z) - g.rig.yaw);
    i.x = Math.sin(a);
    i.y = Math.cos(a);
    i.held.sprint = sprint;
  };
  const look = (i: ReturnType<typeof read>, to: Spot) => {
    const p = g.player.position;
    i.lookX = -clamp(wrapPi(Math.atan2(to.x - p.x, to.z - p.z) + Math.PI - g.rig.yaw) * 0.5, -1, 1) * 0.4;
  };
  const steer = (i: ReturnType<typeof read>, to: Spot, ram: boolean) => {
    const v = g.player.vehicle;
    if (!v) return;
    const p = v.position;
    let [x, z] = [to.x, to.z];
    const gap = Math.hypot(x - p.x, z - p.z);
    if (state.way.length && !(ram && gap < 22)) {
      let near = 0;
      for (const [k, q] of state.way.entries())
        if (Math.hypot(q[0] - p.x, q[1] - p.z) < Math.hypot(state.way[near][0] - p.x, state.way[near][1] - p.z))
          near = k;
      const k = Math.min(state.way.length - 1, near + Math.ceil((6 + Math.abs(v.speed) * 0.5) / 4));
      [x, z] = state.way[k];
    }
    // round whatever blocks the lane, on the other side of the road, as a person would
    state.pass -= 1 / 30;
    if (state.pass > 0) [x, z] = [x - Math.cos(v.heading) * 3.4, z + Math.sin(v.heading) * 3.4];
    const aim = wrapPi(Math.atan2(x - p.x, z - p.z) - v.heading);
    const want =
      Math.abs(aim) > 0.5 ? 6 : Math.abs(aim) > 0.22 ? 12 : ram || g.director.step?.kind === 'cool' ? 24 : 19;
    state.stuck = Math.abs(v.speed) < 0.8 ? state.stuck + 1 / 30 : 0;
    if (state.stuck > 1.4) [state.stuck, state.back, state.pass] = [0, 1.8, 6];
    state.back -= 1 / 30;
    const turn = clamp(aim * 1.8, -1, 1);
    i.x = state.back > 0 ? turn : -turn;
    i.y = state.back > 0 ? 1 : -clamp((want - v.speed) * 0.6, -1, 1);
  };
  const hideouts: Spot[] = [
    { x: 269, y: 39, z: -69 },
    { x: 178, y: 24, z: -143 },
    { x: 73, y: 24, z: -145 },
    { x: -144, y: 4.4, z: -216 },
  ];
  /** Walks to the nearest vehicle that will do and gets in. */
  const fetch = (i: ReturnType<typeof read>, wanted: (kind: string, v: object) => boolean, tapped: boolean) => {
    const me = g.player.position;
    const car = g.vehicleRegistry.all
      .filter((c) => c.health > 0 && wanted(c.kind, c))
      .toSorted((a, b) => a.position.distanceTo(me) - b.position.distanceTo(me))
      .at(0);
    if (!car) return;
    walk(i, car.position, true);
    i.pressed.enter = tapped && car.position.distanceTo(me) < 5.6;
  };
  const cramped = new Set(['tram', 'scooter']);
  const roomy = (kind: string) => !cramped.has(kind);
  g.input.read = (riding) => {
    const i = read(riding);
    state.t += 1 / 30;
    state.ticks += 1;
    state.tap = (state.tap + 1) % 9;
    const tapped = state.tap === 0;
    const { player: me, director } = g;
    const { step, target } = director;
    if (!step || g.stats().phase !== 'playing') return i;
    const foe = g.gunmen.standing.toSorted(
      (a, b) => a.person.root.position.distanceTo(me.position) - b.person.root.position.distanceTo(me.position),
    )[0];
    if (step.kind === 'clear') {
      if (me.vehicle) {
        i.pressed.enter = tapped && Math.abs(me.vehicle.speed) < 8;
        i.held.jump = true;
      } else if (foe) {
        // out of bullets: do what the game says, take them from whoever is down, or kick the next one down
        const { loaded, spare } = g.combat.arms;
        const dry = !Object.values(loaded).some(Boolean) && !Object.values(spare).some(Boolean);
        const fallen = g.gunmen.list.find((f) => f.down >= 0 && !f.looted);
        const at = (dry && fallen ? fallen : foe).person.root.position;
        const d = at.distanceTo(me.position);
        look(i, at);
        g.input.precise = false;
        const hurt = g.stats().health < 45;
        // close in until there is a clear shot, then keep moving sideways while firing
        if (dry) {
          walk(i, at, true);
          i.pressed.kick = !fallen && d < 1.8 && tapped;
        } else if (g.combat.sight.foe && d < 26) {
          const side = Math.floor(state.t / 1.7) % 2 ? 1 : -1;
          i.x = side;
          i.y = hurt ? -0.7 : 0.1;
        } else walk(i, at, d > 30);
        i.held.fire = g.combat.sight.foe;
        i.pressed.fire = g.combat.sight.foe && state.tap % 4 === 0;
      }
    } else if (step.kind === 'enter' && !me.vehicle)
      fetch(i, step.vehicle === 'any' ? roomy : (_, v) => v === director.props.get(step.vehicle), tapped);
    else if (step.kind === 'enter') i.pressed.enter = tapped;
    else if (step.kind === 'reach' && step.by === 'foot' && me.vehicle) {
      i.held.jump = true;
      i.pressed.enter = tapped && Math.abs(me.vehicle.speed) < 2;
    } else if (step.kind === 'chase' && target) {
      steer(i, target, true);
      look(i, target);
      i.held.fire = me.position.distanceTo(g.player.position.clone().set(target.x, target.y, target.z)) < 40;
    } else if (step.kind === 'cool') {
      if (me.vehicle && target) steer(i, target, false);
      else if (me.vehicle && state.way.length) {
        const [x, z] = state.way[state.way.length - 1];
        steer(i, { x, y: 0, z }, false);
      } else {
        // The covered stairs are a useful escape on foot. Don't keep chasing passing cars,
        // especially a patrol car that is following the player.
        // Once there, stay for as long as nobody sees you, as a person would. A new plan every moment would
        // go back and forth between two ways of the same length.
        const hideout = hideouts[state.hide % hideouts.length];
        if (!beside(hideout) || !hidden()) walk(i, hideout, true, 3);
      }
    } else if (step.kind === 'use' && target) {
      walk(i, target, true);
      i.pressed.enter = tapped && Math.hypot(target.x - me.position.x, target.z - me.position.z) < 5;
    } else if (step.kind === 'photo' && target) {
      const d = Math.hypot(target.x - me.position.x, target.z - me.position.z);
      if (d > 14) walk(i, target, false);
      else {
        look(i, target);
        const n = state.ticks % 90;
        i.pressed.photo = n === 0;
        i.pressed.jump = n === 60;
      }
    } else if (step.kind === 'rings' && step.by === 'glide' && target) {
      look(i, target);
      const a = wrapPi(Math.atan2(target.x - me.position.x, target.z - me.position.z) - g.rig.yaw);
      i.x = Math.sin(a);
      i.y = Math.cos(a);
      if (me.mode === 'glide') {
        // ease off the dive when the ring is no longer below the way down
        const away = Math.hypot(target.x - me.position.x, target.z - me.position.z);
        const spare = (me.position.y - target.y) / Math.max(away, 8);
        const pull = Math.max(0.12, Math.min(1, spare * 4 + 0.1));
        [i.x, i.y] = [i.x * pull, i.y * pull];
      }
      // round the sheds on the roof to the open strip before the first ring, and only then straight at it
      if (
        me.mode === 'foot' &&
        me.grounded &&
        me.position.y > 60 &&
        (Math.abs(me.position.x + 213) > 4 || me.position.z > 0)
      ) {
        walk(i, { x: -213, y: me.position.y, z: -4 }, true);
      } else if (me.mode === 'foot') {
        i.held.sprint = true;
        i.pressed.jump = !me.grounded ? tapped : me.speed > 5 && me.position.y > 60 && state.ticks % 45 === 0;
      }
    } else if (target) {
      if (me.vehicle) steer(i, target, false);
      else if (step.kind === 'rings') fetch(i, roomy, tapped);
      else if (
        step.kind === 'reach' &&
        step.by !== 'foot' &&
        Math.hypot(target.x - me.position.x, target.z - me.position.z) > 80
      )
        fetch(i, roomy, tapped);
      else walk(i, target, true);
    }
    return i;
  };
  flow.subscribe((s) => {
    if (s.value !== 'down') return;
    state.downs += 1;
    state.last = s.context.how;
  });
  return {
    run(seconds: number) {
      for (let t = 0; t < seconds; t += 1 / 30) {
        const { phase } = g.stats();
        if (phase === 'scene') flow.send({ type: 'SKIP' });
        if (phase === 'down') g.respawn();
        if (phase === 'choice') g.director.choose('court');
        if (phase === 'ending') break;
        const { mission, run, step: before } = g.director;
        g.tick(1 / 30);
        // whoever shot them
        state.fought ||= g.gunmen.list.some((f) => f.down >= 0);
        if (g.director.step === before) continue;
        const onward = g.director.mission !== mission || (g.director.run?.step ?? 0) > (run?.step ?? 0);
        if (before?.kind === 'clear' && onward && !state.fought)
          state.skipped = `${mission?.id} step ${(run?.step ?? 0) + 1}`;
        state.fought = false;
      }
      const { director, player } = g;
      const { step, target } = director;
      const hideout = hideouts[state.hide % hideouts.length];
      const { x, z } = player.position;
      if (player.vehicle ? Math.hypot(x - hideout.x, z - hideout.z) < 35 : beside(hideout) && !hidden())
        state.hide += 1;
      const goal = step?.kind === 'cool' ? hideouts[state.hide % hideouts.length] : target;
      state.way = goal && player.vehicle ? drive(player.position, goal) : [];
      return {
        ...g.stats(),
        kind: director.step?.kind ?? '',
        progress: director.run?.progress ?? 0,
        car: player.vehicle?.kind ?? '',
        health: Math.round(g.stats().health),
        rounds: Object.values(g.combat.arms.loaded)
          .concat(Object.values(g.combat.arms.spare))
          .reduce((a, b) => a + b, 0),
        downs: state.downs,
        last: state.last,
        skipped: state.skipped,
      };
    },
  };
});

const shots: { image: Buffer; caption: string }[] = [];
const say = (text: string) => process.stdout.write(`${text}\n`);
interface Progress {
  step: number;
  /** Game seconds since the chapter began, and when this step did. */
  clock: number;
  since: number;
  falls: number;
}
/** Plays two seconds at a time until the chapter is over. @returns whether it could be finished */
const play = async (chapter: number, was: Progress): Promise<boolean> => {
  const now = await bot.evaluate((b) => b.run(2));
  const clock = was.clock + 2;
  const spent = clock - was.since;
  const over = now.mission !== `m${chapter}`;
  const name = `m${chapter} step ${was.step + 1}`;
  if (values.verbose) {
    const [x, y, z] = [now.x, now.y, now.z].map(Math.round);
    say(
      `  ${clock}s ${now.kind} ${now.progress} at ${x},${y},${z} ${now.car || now.mode} ${Math.round(now.speed)} m/s ` +
        `hp ${now.health} rounds ${now.rounds} foes ${now.gunmen} heat ${now.level} police ${now.police} cars ${now.cars}`,
    );
  }
  if (spent === 6 && !over)
    shots.push({ image: await game.picture(), caption: `m${chapter} step ${now.step + 1} ${now.kind}` });
  if (over || now.step !== was.step) {
    say(
      `${name} ${!over && now.step < was.step ? 'failed after' : 'done in'} ${spent} s, down ${now.downs - was.falls} times ${now.downs > was.falls ? now.last : ''}`,
    );
    if (!over) return play(chapter, { step: now.step, clock, since: clock, falls: now.downs });
    const { skipped } = await bot.evaluate((b) => b.run(6));
    if (skipped) say(`${skipped} was won with nobody down`);
    return !skipped;
  }
  if (spent <= Number(values.patience)) return play(chapter, { ...was, clock });
  say(`${name} (${now.kind}) could not be finished in ${values.patience} s`);
  shots.push({ image: await game.picture(), caption: `STUCK ${name} ${now.kind}` });
  return false;
};
const finished = await Array.fromAsync(chapters.map(Number), async (chapter) => {
  await game.page.evaluate((i) => {
    window.game.player.leave(() => false);
    window.game.director.start(i);
    const at = window.game.director.doorstep(i);
    window.game.player.teleport(at.x, at.y + 0.3, at.z);
  }, chapter - 1);
  const { step, downs } = await bot.evaluate((b) => b.run(0.5));
  return play(chapter, { step, clock: 0, since: 0, falls: downs });
});
await contactSheet(`${values.out}.jpg`, shots, [640, 360], 3);
const odd = [...new Set(game.complaints)].filter((c) => !/GPU stall|AudioContext|willReadFrequently/u.test(c));
for (const c of odd) say(`console: ${c}`);
await game.close();
if (finished.includes(false) || odd.length) process.exitCode = 1;
