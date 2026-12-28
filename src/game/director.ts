/** Runs the story: feeds events to the mission reducer and stages whatever each step needs. */
import { Vector3 } from 'three/webgpu';

import type { Player } from '../actors/people/player';
import { Runner } from '../actors/vehicles/runner';
import type { Controls, Vehicle } from '../actors/vehicles/vehicle';
import type { Kind } from '../actors/vehicles/vehicle-model-factory';
import type { VehicleRegistry } from '../actors/vehicles/vehicle-registry';
import { U } from '../core/rendering/shared-uniforms';
import { blank, m, money } from '../i18n';
import type { Gun } from '../logic/arms';
import { heatLevel } from '../logic/heat';
import {
  advance,
  begin,
  isCheckpoint,
  type Failure,
  type Mission,
  remaining,
  type Run,
  type Signal,
  type Step,
  type Text,
} from '../logic/mission-machine';
import { gap, ramDamage } from '../logic/ram';
import { announce } from '../state/events';
import { flow, phase } from '../state/flow-machine';
import { Camera35, HeatState, notify, Objective, Prompt, unchanged, Vitals, world } from '../state/observable-traits';
import { earn } from '../state/purse';
import { useStore } from '../state/settings';
import type { Gunman, Gunmen } from '../systems/combat/gunmen';
import type { Effects } from '../systems/presentation/effects';
import { SPOTS } from '../world/buildings/campus';
import { road } from '../world/layout';
import { COURSES, MISSIONS, SCENES, TARGETS } from './story';

export interface Stage {
  vehicleRegistry: VehicleRegistry;
  player: Player;
  effects: Effects;
  setMinutes(m: number): void;
  heat(points: number): void;
  fade(then: () => void): void;
  clearPolice(): void;
  clearFire(): void;
  gunmen: Gunmen;
  /** Up to `count` places within `radius` metres to come from without being seen to. */
  hidden(at: { x: number; y: number; z: number }, radius: number, count: number): { x: number; y: number; z: number }[];
  /** Hands the player a gun with some ammunition. */
  arm(gun: Gun): void;
  /** Stops the storm at once, as when the eye arrives. */
  calm(): void;
}
interface Prop {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  heading: number;
}
const PROPS: Record<string, Prop> = {
  scooter: { kind: 'scooter', x: 0, y: 12.4, z: 0, heading: Math.PI / 2 },
  minibus: { kind: 'minibus', x: 78, y: 11.9, z: -197, heading: -Math.PI + 0.2 },
  coupe: { kind: 'coupe', x: 62, y: 3.4, z: -331, heading: Math.PI / 2 },
};

const REASONS: Record<Failure, Text> = {
  time: m.fail_time,
  van: m.fail_van,
  early: m.fail_early,
  taken: m.fail_taken,
};

/** Seconds a won fight stays on screen before the picture fades into what comes next. */
const LULL = 1.1;
/** Seconds of standing over the van until its driver gives up. */
const HOLD = 4;
/** Seconds until the first men come up to a roof you will not leave, between one wave and the next, and the most at once. */
const SWARM = { first: 4, next: 14, most: 8 };
/** Seconds until a lost vehicle is replaced. By then its fire is out, which would burn the next one too. */
const REPLACE = 15;

export class Director {
  run: Run | null = null;
  mission: Mission | null = null;
  /** Storm strength demanded by the story. */
  forecast = 0;
  target: { x: number; y: number; z: number } | null = null;
  quarry: Runner | null = null;
  /** The van of the chase, also once it has stopped. It is not for driving. */
  van: Vehicle | null = null;
  /** How you stand with the van: whether you are against it, how fast you were closing, and seconds since. */
  private readonly contact = { touching: false, closing: 0, since: 9, held: 0 };
  props = new Map<string, Vehicle>();
  private queue: string[] = [];
  private spoken = -1;
  /** The step whose crew is already in place. */
  private posted = -1;
  /** Seconds since the last of the crew fell. */
  private calm = 0;
  /** Seconds since the vehicle that the story waits for was lost. */
  private lost = 0;
  /** The waves that come up to the roof: how many so far, and seconds until the next. */
  private readonly swarm = { waves: 0, wait: 0 };
  /** Whether the ending is due once the last scene is over. */
  private finale = false;
  /** Where a failed attempt starts again. */
  private checkpoint = { step: 0, x: 0, y: 0, z: 0 };

  constructor(private readonly s: Stage) {
    const cafe = TARGETS['cafe'];
    Object.assign(PROPS['scooter'], { x: cafe.x + 5.2, y: cafe.y, z: cafe.z + 0.5 });
    flow.subscribe((snap) => {
      if (snap.value === 'playing' && this.queue.length) this.nextScene();
      else if (snap.value === 'playing' && this.finale) {
        this.finale = false;
        flow.send({ type: 'ENDING' });
      } else if (snap.value === 'playing' && this.step?.kind === 'choose') flow.send({ type: 'CHOOSE' });
    });
  }

  private prop(name: string): Vehicle {
    const old = this.props.get(name);
    if (old && old === this.s.player.vehicle) return old;
    if (old && this.s.vehicleRegistry.has(old) && old.health > 20 && old.position.y > 0) return old;
    if (old) this.s.vehicleRegistry.remove(old);
    const p = PROPS[name];
    const v = this.s.vehicleRegistry.spawn(p.kind, p.x, p.y, p.z, p.heading, true);
    v.pinned = true;
    this.props.set(name, v);
    return v;
  }
  /** Parks the story vehicles that belong to the current chapter. */
  dress() {
    this.prop('scooter');
    if (this.mission?.id === 'm3') this.prop('minibus');
    if (this.mission?.id === 'm5') this.prop('coupe');
  }

  /** Lines up the next chapter after a pause for breath. */
  start(index: number) {
    U.vanStop.value.set(10000, 10000);
    const next = MISSIONS.at(index);
    if (!next) {
      this.mission = null;
      this.run = null;
      this.show();
      return;
    }
    world.set(Vitals, { health: 100 });
    this.mission = next;
    this.run = begin();
    this.spoken = -1;
    this.posted = -1;
    this.left = null;
    this.checkpoint = { step: 0, ...this.doorstep(index) };
    this.dress();
    notify(next.title);
    this.say(next.intro);
    this.enter();
  }
  /** Where a failed attempt would start again. */
  get savedCheckpoint() {
    return this.checkpoint;
  }
  /** Picks a chapter up in the middle, with nothing said again. */
  resume(
    index: number,
    run: Run,
    checkpoint: Director['checkpoint'],
    van: Director['target'],
    fight: Director['fight'],
  ) {
    const mission = MISSIONS.at(index);
    if (!mission) return;
    this.mission = mission;
    this.run = run;
    this.spoken = run.step;
    this.posted = -1;
    this.left = fight;
    this.checkpoint = checkpoint;
    if (van) this.park(van);
    this.dress();
    this.enter();
  }
  say(id: string) {
    if (!SCENES[id]) return;
    this.queue.push(id);
    if (flow.getSnapshot().value === 'playing') this.nextScene();
  }
  private nextScene() {
    const id = this.queue.shift();
    if (id) flow.send({ type: 'SCENE', id, lines: SCENES[id].length });
  }
  get step(): Step | null {
    return this.mission && this.run ? (this.mission.steps.at(this.run.step) ?? null) : null;
  }

  signal(e: Signal) {
    if (!this.mission || !this.run) return;
    const before = this.run;
    this.run = advance(this.mission, before, e);
    if (this.run === before) return;
    if (this.run.status === 'failed') this.fail(this.run.reason ?? 'time');
    else if (this.run.status === 'passed') this.pass();
    else if (this.run.step !== before.step) this.enter();
    else if (this.run.progress !== before.progress) this.show();
  }

  private enter() {
    const step = this.step;
    if (!step || !this.run || !this.mission) return;
    if (this.run.step > this.checkpoint.step && isCheckpoint(step)) {
      const { x, y, z } = this.s.player.position;
      this.checkpoint = { step: this.run.step, x, y: y + 0.3, z };
    }
    if (step.storm !== undefined) this.forecast = step.storm;
    if (step.minutes !== undefined) this.s.setMinutes(step.minutes);
    if (step.say && this.spoken !== this.run.step) this.say(step.say);
    this.spoken = this.run.step;
    if (step.kind === 'enter' && step.vehicle in PROPS) this.prop(step.vehicle);
    if (step.kind === 'chase') {
      const q = road('PFL');
      let i = 0;
      // Start on the downhill side of Bonham’s bend, in sight of Western Street.
      while (q.x[i] > 194) i++;
      const v = this.s.vehicleRegistry.spawn('van', q.x[i], q.y[i], q.z[i], Math.atan2(q.tx[i], q.tz[i]), true);
      Object.assign(v, { pinned: true, occupied: true });
      this.van = v;
      this.quarry = new Runner(v, 'PFL', i);
    } else if (this.quarry) {
      const { x, y, z } = this.quarry.car.position;
      this.park({ x, y, z });
      // held still until the driver gave up, it is left whole
      if (this.contact.held <= HOLD) this.quarry.car.health = 0;
      Object.assign(this.quarry.car, { pinned: false, occupied: false });
      this.quarry = null;
    }
    if (step.kind === 'cool') this.s.heat(44);
    Object.assign(this.swarm, { waves: 0, wait: SWARM.first });
    if (step.gives) this.s.arm(step.gives);
    if (step.kind === 'clear') this.crew(step);
    if (this.mission.id === 'm5' && step.kind === 'reach') this.s.heat(62);
    if (this.mission.id === 'm5' && step.kind === 'clear' && step.boss) {
      this.s.heat(0);
      this.s.clearPolice();
    }
    if (step.kind === 'choose') {
      this.s.heat(0);
      this.s.clearPolice();
      this.s.fade(() => {
        this.s.player.leave(() => false);
        this.s.player.teleport(-80.4, 162.5, 402.6, Math.PI);
        this.s.calm();
      });
    }
    world.set(Camera35, { active: false, hint: step.kind === 'photo' ? m.photo_raise : blank });
    this.show();
  }

  /** Makes where the van stopped the scene of everything that follows. */
  private park({ x, y, z }: { x: number; y: number; z: number }) {
    Object.assign(TARGETS['van'], { x, y, z });
    U.vanStop.value.set(x, z);
  }
  /** Puts the crew of a step in place, once. If there is no room for all of them it is tried again on the next frame. */
  private crew(step: Extract<Step, { kind: 'clear' }>) {
    if (!this.run || this.posted === this.run.step) return;
    const { gunmen } = this.s;
    gunmen.clear();
    const count = this.left?.left ?? step.count;
    const boss = this.left?.boss ?? step.boss === true;
    gunmen.post(TARGETS[step.at], count, step.radius, step.armed, boss, 'sung', step.posts, step.aim);
    if (gunmen.standing.length !== count) return;
    this.posted = this.run.step;
    this.left = null;
  }
  /** Who is left of the crew in front of you, or null when there is none in place. */
  get fight() {
    if (this.step?.kind !== 'clear' || this.posted !== this.run?.step) return null;
    const { standing } = this.s.gunmen;
    return { left: standing.length, boss: standing.some((g) => g.boss !== null) };
  }
  /** The crew a reload left standing, until they are back in place. */
  private left: Director['fight'] = null;
  /** Puts the story objective on the screen and the map, or the invitation to roam once it is over. */
  show() {
    const step = this.step;
    if (!step || !this.run || !this.mission) {
      world.set(Objective, { text: m.roam, seconds: -1, up: false, total: 0, progress: 0, metres: -1 });
      this.target = null;
      this.s.effects.mark(null, 1);
      this.s.effects.course([], 0, 1);
      return;
    }
    const total = step.kind === 'rings' || step.kind === 'clear' ? step.count : step.kind === 'chase' ? step.health : 0;
    world.set(Objective, {
      text: step.text,
      progress: this.run.progress,
      total,
      seconds: remaining(this.mission, this.run) ?? -1,
      up: false,
    });
    const { effects } = this.s;
    if (step.kind === 'rings') {
      effects.course(COURSES[step.course], this.run.progress, step.by === 'glide' ? 6.5 : 4.4);
      const p = COURSES[step.course][this.run.progress];
      this.target = { x: p[0], y: p[1], z: p[2] };
      effects.mark(step.by === 'glide' ? null : this.target, 2.4);
    } else {
      effects.course([], 0, 1);
      const at = step.kind === 'reach' || step.kind === 'use' ? TARGETS[step.at] : null;
      this.target = at ?? null;
      if (step.kind === 'clear') this.target = TARGETS[step.at];
      effects.mark(at, step.kind === 'reach' ? Math.min(step.radius * 0.5, 5) : 1.6);
      if (step.kind === 'photo') this.target = TARGETS[step.at];
      if (step.kind === 'enter') this.target = this.props.get(step.vehicle)?.position ?? null;
    }
    if (step.kind === 'choose') flow.send({ type: 'CHOOSE' });
  }

  private pass() {
    const { mission, run } = this;
    if (!mission || !run) return;
    const chapter = MISSIONS.indexOf(mission) + 1;
    earn(mission.reward, 'mission', {
      chapter: Math.max(useStore.getState().save.chapter, chapter),
      // saved with the chapter, so that closing the page during the last scene does not lose it
      ...(run.choice && { ending: run.choice === 'harbour' ? 'harbour' : 'court' }),
    });
    announce({ type: 'passed', mission: mission.id });
    notify(m.mission_passed, () => m.mission_reward({ title: mission.title(), cash: money(mission.reward) }), 'good');
    this.quarry = null;
    if (run.choice) {
      this.finale = true;
      this.say(run.choice);
    } else if (mission.outro) this.say(mission.outro);
    this.start(chapter);
  }
  /** Where each chapter puts you if you have to start it again. */
  doorstep(index: number) {
    if (index === 0) return TARGETS['cafe'];
    if (index === 2) return TARGETS['minibus'];
    if (index === 3) return SPOTS.liftApproach;
    return index === 4 ? { x: -10, y: 3.6, z: -322 } : SPOTS.forecourt;
  }
  private fail(reason: Failure) {
    notify(m.mission_failed, REASONS[reason], 'bad');
    const index = this.mission ? MISSIONS.indexOf(this.mission) : 0;
    this.s.fade(() => {
      if (this.quarry) this.s.vehicleRegistry.remove(this.quarry.car);
      this.quarry = null;
      this.s.gunmen.clear();
      this.posted = -1;
      this.left = null;
      this.s.heat(0);
      this.s.clearPolice();
      this.s.clearFire();
      this.queue = [];
      const { player } = this.s;
      player.leave(() => false);
      const { step, x, y, z } = this.checkpoint;
      player.teleport(x, y, z);
      for (const v of this.props.values()) if (v !== player.vehicle) this.s.vehicleRegistry.remove(v);
      this.props.clear();
      const again = MISSIONS.at(index);
      if (again) {
        this.mission = again;
        this.run = begin(step);
        this.dress();
        this.enter();
        // whatever was in the magazine went on the last attempt
        if (this.step?.kind === 'clear' && !this.step.gives) this.s.arm(this.step.armed[0]);
      }
    });
  }
  choose(option: string) {
    // settle the mission first, or returning to play would offer the same choice again
    this.signal({ type: 'choose', option });
    flow.send({ type: 'PICKED' });
  }

  /**
   * Counts a ram once, by how fast you closed, and the van being sent into a wall by one. Returns whether what you just
   * hit was the van, which is no crime.
   */
  ram(dt: number): boolean {
    const q = this.quarry?.car;
    const k = this.contact;
    k.since += dt;
    if (!q) return false;
    const car = this.s.player.driving;
    let pain = 0;
    let apart = true;
    if (car && Math.abs(car.position.y - q.position.y) < 2) {
      const d = gap(car, q);
      apart = d > (k.touching ? 0.8 : 0.35);
      const way = new Vector3().subVectors(q.position, car.position).setY(0).normalize();
      const closing = new Vector3().subVectors(car.velocity, q.velocity).dot(way);
      // by the first frame of a contact the physics has already taken the speed off, so the frame before counts too
      if (!apart && !k.touching && k.since > 0.6) pain = ramDamage(Math.max(closing, k.closing));
      k.closing = apart ? closing : 0;
      if (!apart) k.since = pain ? 0 : Math.min(k.since, 0.6);
    }
    k.touching = !apart;
    // shoved, and then stopped short by something else
    if (apart && k.since > 0.3 && k.since < 1.5 && q.impact > 2.4) {
      pain = ramDamage(q.impact);
      k.since = 1.5;
    }
    if (pain) this.signal({ type: 'hit', amount: pain });
    return !apart || k.since < 0.6;
  }

  /** Per-frame checks that turn positions into mission signals. */
  update(dt: number, inputs: Map<Vehicle, Controls>) {
    const step = this.step;
    const { player } = this.s;
    if (!step) return;
    const p: Vector3 = player.position;
    this.signal({ type: 'tick', dt });
    if (this.quarry) {
      const v = this.quarry.car;
      const away = v.position.distanceTo(p);
      this.quarry.update(dt, inputs, away);
      this.target = v.position;
      this.s.effects.hover(v.position, 3.4);
      // boxed in, or stood over until the driver gives up: nobody need get hurt
      this.contact.held = Math.abs(v.speed) < 1.2 && away < 6 ? this.contact.held + dt : 0;
      if (this.contact.held > HOLD) this.signal({ type: 'hit', amount: 100 });
      if (away > 260) this.signal({ type: 'fail', reason: 'van' });
      else if (v.position.y < -2) this.signal({ type: 'hit', amount: 100 });
    }
    if (step.kind === 'enter') {
      if (this.target) this.s.effects.hover(this.target, step.vehicle === 'minibus' ? 3.4 : 2.3);
      const own = this.props.get(step.vehicle);
      this.lost = own && (own.burnt || own.position.y < 0) ? this.lost + dt : 0;
      const car = player.driving;
      // a named vehicle is the one parked for the story, not any other of its kind, unless that one has been wrecked
      if (car && car.kind !== 'tram' && (!own || own === car || own.health <= 0))
        this.signal({ type: 'entered', vehicle: car.kind });
      else if (this.lost > REPLACE && this.run?.status === 'active')
        this.s.fade(() => {
          this.prop(step.vehicle);
          this.show();
        });
    }
    if (step.kind === 'reach') {
      const t = TARGETS[step.at];
      if (Math.hypot(p.x - t.x, p.z - t.z) < step.radius && Math.abs(p.y - t.y) < 6)
        this.signal({ type: 'at', place: step.at, by: player.mode });
    } else if (step.kind === 'rings' && this.run) {
      const c = COURSES[step.course][this.run.progress];
      const reach = step.by === 'glide' ? 11 : 7.5;
      if (Math.hypot(p.x - c[0], (p.y - c[1]) * 0.6, p.z - c[2]) < reach && player.mode === step.by)
        this.signal({ type: 'ring', index: this.run.progress });
      else if (step.by === 'glide' && player.mode === 'foot' && player.grounded && p.y < 60)
        this.signal({ type: 'fail', reason: 'early' });
      // the last ring starts the next chapter, whose fight is none of this one's business
      if (step.swarm && this.step === step) this.swarmed(step.swarm, dt);
    } else if (step.kind === 'clear') {
      this.crew(step);
      const { standing } = this.s.gunmen;
      this.target = this.nearest(standing, p) ?? TARGETS[step.at];
      // the crew only counts as beaten once it has had the chance to arrive
      if (this.posted === this.run?.step && this.run.status === 'active') {
        this.calm = standing.length ? 0 : this.calm + dt;
        if (standing.length) this.signal({ type: 'felled', left: standing.length });
        else if (this.calm > LULL) {
          // starts over, in case something else fades the picture first
          this.calm = -1;
          this.s.fade(() => {
            // somebody taken down in the meantime has not won
            if (phase() !== 'down') this.signal({ type: 'felled', left: 0 });
          });
        }
      }
    } else if (step.kind === 'cool') this.signal({ type: 'heat', level: heatLevel(world.get(HeatState)?.points ?? 0) });
    const left = this.mission && this.run ? remaining(this.mission, this.run) : null;
    const t = this.target;
    const nextObj = {
      seconds: left === null ? -1 : Math.ceil(left),
      metres: t ? Math.round(Math.hypot(t.x - p.x, t.z - p.z)) : -1,
    };
    if (!unchanged(world.get(Objective), nextObj)) world.set(Objective, nextObj);
  }
  /** Sends up ever bigger waves while you stay, two men and then one more each time, and has them gone once you jump. */
  private swarmed({ at, armed }: { at: string; armed: readonly Gun[] }, dt: number) {
    const { gunmen, player } = this.s;
    const roof = TARGETS[at];
    if (player.position.y < roof.y - 8) {
      if (gunmen.list.length) gunmen.clear();
      return;
    }
    const { swarm } = this;
    swarm.wait -= dt;
    if (swarm.wait > 0 || player.mode !== 'foot') return;
    swarm.wait = SWARM.next;
    const count = Math.min(swarm.waves + 2, SWARM.most - gunmen.standing.length);
    const spots = this.s.hidden(roof, 14, count);
    gunmen.post(roof, spots.length, 14, armed, false, 'sung', spots, 1 + swarm.waves * 0.15);
    swarm.waves += 1;
  }
  private nearest(list: readonly Gunman[], p: Vector3) {
    return list
      .map((g) => g.person.root.position)
      .toSorted((a, b) => a.distanceToSquared(p) - b.distanceToSquared(p))
      .at(0);
  }
  /** Prompt for a `use` step when the player is standing in the right place. */
  offer(p: Vector3): boolean {
    const step = this.step;
    if (step?.kind !== 'use') return false;
    const t = TARGETS[step.at];
    if (Math.hypot(p.x - t.x, p.z - t.z) > 6) return false;
    world.set(Prompt, { text: step.prompt, kick: false, take: blank });
    return true;
  }
}
