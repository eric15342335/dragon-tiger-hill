import { Person } from '../actors/people/person';
/** Side jobs: offers them, stages the one running and pays for it. The story carries on underneath. */
import { directions } from '../actors/vehicles/road-network';
import type { Vehicle } from '../actors/vehicles/vehicle';
import { m, money, nameOf } from '../i18n';
import { heatLevel } from '../logic/heat';
import {
  busy,
  deliveryClock,
  deliveryPay,
  farePay,
  type Job,
  type Knock,
  medal,
  type Medal,
  medalTimes,
  racePay,
  take,
  work,
} from '../logic/jobs';
import type { Text } from '../logic/mission-machine';
import { announce } from '../state/events';
import { HeatState, notify, Objective, unchanged, world } from '../state/observable-traits';
import { earn } from '../state/purse';
import { useStore } from '../state/settings';
import type { Intent } from '../systems/input/input-adapter';
import { COURT, MUSEUM } from '../world/buildings/main-levels';
import { pickupKerb, safeStreet } from '../world/layout';
import type { Game } from './game';
import { CAST, TARGETS } from './story';

interface Place {
  name: string;
  zh: string;
  x: number;
  z: number;
}
/** Public places to deliver to and to be driven to. Nobody's shop. */
const ADDRESSES: readonly Place[] = [
  { name: 'Sai Ying Pun station', zh: '西營盤站', x: 405, z: -230 },
  { name: 'Western Cargo Pier', zh: '西環貨運碼頭', x: 40, z: -318 },
  { name: 'Shek Tong Tsui', zh: '石塘咀', x: -230, z: -220 },
  { name: 'the University Museum', zh: '美術博物館', x: MUSEUM.x, z: MUSEUM.z - 13 },
  { name: 'the Centennial Campus', zh: '百周年校園', x: -205, z: 20 },
  { name: 'the Main Building', zh: '本部大樓', x: COURT.x, z: COURT.z },
];
/** Where the rings of the time trial hang: along the streets and up the hill. */
const TRIAL: readonly (readonly [number, number, number])[] = [
  [-144, 4.4, -216],
  [-318, 4.4, -250],
  [-430, 6.5, -222],
  [-414, 40, -50],
  [-300, 50, 8],
  [-100, 47, -51],
  [160, 41.6, -41],
];
/** Where each job is found, for the maps. The taxi mark is the cab parked on the forecourt. */
export const JOB_STARTS = {
  delivery: { x: TARGETS['cafe'].x - 4.5, y: TARGETS['cafe'].y, z: TARGETS['cafe'].z },
  race: { x: 72, y: 6.9, z: -225 },
  taxi: { x: COURT.x + 20, y: COURT.y, z: COURT.z - 4.5 },
};
type Kind = 'food' | 'race' | 'fare';
export interface Running {
  kind: Kind;
  job: Job;
  stops: readonly { x: number; y: number; z: number; place?: Place }[];
  metres: number;
}
/** Metres from a counter or a start line at which a job is offered. */
const REACH = 2.5;

const street = (p: { x: number; z: number; place?: Place }) => ({ ...safeStreet(p.x, p.z, true), place: p.place });
const by = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  directions(a, b).reduce((sum, s) => sum + s.length, 0) || Math.hypot(a.x - b.x, a.z - b.z);
const along = (points: Running['stops']) => points.slice(1).reduce((sum, p, i) => sum + by(points[i], p), 0);

export class Jobs {
  readonly starts = JOB_STARTS;
  running: Running | null = null;
  private passenger: Person | null = null;
  private scooter: Vehicle | null = null;
  private cab: Vehicle | null = null;
  /** Whoever is on the way from the kerb to the back door. */
  private climbing: { person: Person; seconds: number } | null = null;
  /** Whether you have walked away from the counter since taking its order, so that the key may now call it off. */
  private left = false;

  constructor(private readonly game: Game) {
    // the café is put where the city built it after this module loads
    Object.assign(JOB_STARTS.delivery, { x: TARGETS['cafe'].x - 4.5, z: TARGETS['cafe'].z });
  }

  /** Not while the story has its hands full, nor while the police are after you. */
  private free() {
    const { director } = this.game;
    return !busy(director.mission, director.run?.step ?? 0) && heatLevel(world.get(HeatState)?.points ?? 0) === 0;
  }
  private near(at: { x: number; y: number; z: number }) {
    const p = this.game.player.position;
    return Math.hypot(p.x - at.x, p.z - at.z) < REACH && Math.abs(p.y - at.y) < 4;
  }

  /** What the key on screen would do on foot here, or null. */
  prompt(): Text | null {
    if (this.game.player.vehicle) return null;
    if (this.running) return this.mayCallOff() ? m.job_food_cancel : null;
    if (!this.free()) return null;
    if (this.near(JOB_STARTS.delivery)) return m.job_food_take;
    return this.near(JOB_STARTS.race) ? m.job_race_take : null;
  }

  /** At the counter again, with no vehicle there to get into. */
  private mayCallOff() {
    const { game, running } = this;
    const at = game.player.position;
    return (
      running?.kind === 'food' &&
      this.left &&
      this.near(JOB_STARTS.delivery) &&
      !game.boardable(at) &&
      !game.traffic.boardable(at)
    );
  }

  /** Three addresses, no two the same, then off the clock starts. */
  private deliver() {
    const left = [...ADDRESSES];
    const stops = [0, 1, 2].map(() => {
      const [place] = left.splice(Math.floor(Math.random() * left.length), 1);
      return street({ ...place, place });
    });
    const metres = along([street(JOB_STARTS.delivery), ...stops]);
    this.left = false;
    this.running = { kind: 'food', job: take(stops.length, deliveryClock(metres)), stops, metres };
  }
  private race() {
    const stops = TRIAL.map(([x, y, z]) => ({ x, y, z }));
    const at = safeStreet(JOB_STARTS.race.x, JOB_STARTS.race.z);
    const heading = Math.atan2(stops[0].x - at.x, stops[0].z - at.z);
    const { vehicleRegistry } = this.game;
    if (this.scooter && vehicleRegistry.has(this.scooter)) vehicleRegistry.remove(this.scooter);
    this.scooter = vehicleRegistry.spawn('scooter', at.x, at.y, at.z, heading, true);
    // not `game.board`: a lent scooter is not the one the story asks you to ride
    this.scooter.occupied = true;
    this.game.player.board(this.scooter);
    this.game.rig.snap(this.game.player.position, heading);
    this.running = { kind: 'race', job: take(stops.length), stops, metres: along([at, ...stops]) };
  }
  private hail(cab: Vehicle) {
    const p = this.game.player.position;
    // somewhere else, but not the far end of the district
    const [from] = ADDRESSES.toSorted((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
      .slice(1, 4)
      .toSorted(() => Math.random() - 0.5);
    const others = ADDRESSES.filter((a) => a !== from);
    const to = others[Math.floor(Math.random() * others.length)];
    const stops = [street({ ...from, place: from }), street({ ...to, place: to })];
    this.running = { kind: 'fare', job: take(2), stops, metres: by(stops[0], stops[1]) };
    this.cab = cab;
    this.wait(stops[0]);
  }
  /** Somebody from the street, standing on the kerb. */
  private wait(at: { x: number; y: number; z: number }) {
    const { cast, scene, extras, navigation } = this.game;
    const looks = [...cast].filter(([name]) => !(name in CAST));
    const [, look] = looks[Math.floor(Math.random() * looks.length)];
    const person = new Person(look);
    const out = pickupKerb(at.x, at.z);
    const kerb = navigation.stand(out) ?? out;
    person.root.position.set(kerb.x, navigation.floor(kerb), kerb.z);
    person.play('phone');
    scene.add(person.root);
    extras.push(person);
    this.passenger = person;
  }
  /** The passenger walks to the cab, and is gone once at its door. */
  private board() {
    if (!this.passenger) return;
    this.passenger.play('walk');
    this.climbing = { person: this.passenger, seconds: 0 };
    this.passenger = null;
  }
  private climb(dt: number) {
    const { climbing, cab } = this;
    if (!climbing || !cab) return;
    const { position, rotation } = climbing.person.root;
    const [dx, dz] = [cab.position.x - position.x, cab.position.z - position.z];
    const far = Math.hypot(dx, dz);
    const step = Math.min(far, dt * 2.2);
    rotation.y = Math.atan2(dx, dz);
    position.x += (dx / far) * step;
    position.z += (dz / far) * step;
    climbing.seconds += dt;
    // as far as the side of the cab, unless it drives off first
    if (far < 1.5 || climbing.seconds > 4 || Math.abs(cab.speed) > 3) {
      this.gone(climbing.person);
      this.climbing = null;
    }
  }
  private gone(person: Person) {
    const { extras } = this.game;
    extras.splice(extras.indexOf(person), 1);
    person.dispose();
  }

  /** Picks a job up after a reload, in whatever vehicle you were put back in. */
  restore(running: Running) {
    const v = this.game.player.vehicle;
    this.running = running;
    this.boarded = v;
    if (running.kind === 'race') this.scooter = v;
    if (running.kind === 'fare') {
      this.cab = v;
      if (running.job.at === 0) this.wait(running.stops[0]);
    }
    this.show();
  }

  /** Stops the job, with nothing paid, and brings the story objective back. */
  drop() {
    if (!this.running) return;
    notify(m.job_dropped);
    this.end();
  }
  private end() {
    this.running = null;
    if (this.passenger) this.gone(this.passenger);
    if (this.climbing) this.gone(this.climbing.person);
    this.passenger = this.climbing = null;
    this.game.director.show();
  }

  private boarded: Vehicle | null = null;
  update(dt: number, intent: Intent) {
    const v = this.game.player.vehicle;
    if (v !== this.boarded && v?.kind === 'taxi' && !this.running && this.free()) notify(m.job_taxi_offer);
    this.boarded = v;
    this.climb(dt);
    if (this.running) this.carry(dt, intent);
    else this.offer(intent);
  }
  /** E at a counter or a start line, or the horn of a taxi. */
  private offer(intent: Intent) {
    const v = this.game.player.vehicle;
    if (!this.free()) return;
    if (v) {
      if (v.kind !== 'taxi' || !intent.pressed.horn) return;
      this.hail(v);
    } else {
      if (!intent.pressed.enter) return;
      if (this.near(JOB_STARTS.delivery)) this.deliver();
      else if (this.near(JOB_STARTS.race)) this.race();
      else return;
      intent.pressed.enter = false;
    }
    this.show();
  }

  private carry(dt: number, intent: Intent) {
    const { running } = this;
    if (!running) return;
    const { director, player } = this.game;
    const v = player.vehicle;
    const off = running.kind === 'race' ? v !== this.scooter : running.kind === 'fare' && v !== this.cab;
    if (off || busy(director.mission, director.run?.step ?? 0)) {
      this.drop();
      return;
    }
    const start = JOB_STARTS.delivery;
    this.left ||= Math.hypot(player.position.x - start.x, player.position.z - start.z) > REACH * 3;
    // the horn lets a fare go, and E back at the counter calls off a delivery
    const calledOff = running.kind === 'fare' ? intent.pressed.horn : !v && intent.pressed.enter && this.mayCallOff();
    if (calledOff) {
      intent.pressed.enter = false;
      this.drop();
      return;
    }
    if (v && v.impact > 4) this.knock({ type: 'crash' });
    this.knock({ type: 'tick', dt });
    const stop = running.stops[running.job.at];
    const p = player.position;
    const flat = Math.hypot(p.x - stop.x, p.z - stop.z);
    const there =
      running.kind === 'race'
        ? Math.hypot(flat, (p.y - stop.y) * 0.6) < 7.5
        : flat < 9 && Math.abs(p.y - stop.y) < 5 && (running.kind === 'food' || Math.abs(v?.speed ?? 0) < 1.5);
    if (there && running.job.status === 'active') {
      if (running.kind === 'fare' && running.job.at === 0) {
        this.board();
        // the meter starts when they get in
        this.running = { ...running, job: { ...running.job, elapsed: 0, crashes: 0 } };
      }
      this.knock({ type: 'arrive' });
    }
    if (this.running?.job.status === 'active') this.show();
    else this.settle();
  }
  private knock(e: Knock) {
    if (this.running) this.running = { ...this.running, job: work(this.running.job, e) };
  }

  private settle() {
    const { running } = this;
    if (!running) return;
    const { kind, job, metres } = running;
    const roll = Math.random();
    const { save, record } = useStore.getState();
    let pay = 0;
    if (job.status === 'late') notify(m.job_late, undefined, 'bad');
    else if (kind === 'race') {
      const seconds = Math.round(job.elapsed * 10) / 10;
      const had: Medal = save.trial === null ? 0 : medal(save.trial, metres);
      const got = medal(seconds, metres);
      pay = racePay(got, had, roll);
      record({ trial: Math.min(seconds, save.trial ?? seconds) });
      const title = [m.job_race_none, m.job_race_medal_1, m.job_race_medal_2, m.job_race_medal_3][got];
      notify(title, () => m.job_race_done({ seconds, cash: money(pay) }), got ? 'good' : 'info');
    } else {
      pay = kind === 'food' ? deliveryPay(metres, job.crashes, roll) : farePay(metres, job.elapsed, job.crashes, roll);
      notify(m.job_done, () => m.job_paid({ cash: money(pay) }), 'good');
    }
    if (job.status === 'done') announce({ type: 'worked', job: kind });
    if (pay) earn(pay, 'job');
    this.end();
  }

  /** The stop that the objective line is about. */
  private told: object | null = null;
  /** The job takes the objective line, the marker and the route while it runs. */
  private show() {
    const { running } = this;
    if (!running) return;
    const { kind, job, stops, metres } = running;
    const { effects, director, player } = this.game;
    const stop = stops[job.at];
    const { place } = stop;
    const name = () => (place ? nameOf(place) : '');
    const gold = medalTimes(metres)[2];
    const text: Text =
      kind === 'race'
        ? () => m.job_race({ gold })
        : kind === 'food'
          ? () => m.job_food({ place: name(), n: job.at + 1 })
          : job.at === 0
            ? () => m.job_taxi_wait({ place: name() })
            : () => m.job_taxi_ride({ place: name() });
    const p = player.position;
    director.target = stop;
    effects.course(kind === 'race' ? TRIAL : [], job.at, 4.4);
    effects.mark(stop, kind === 'race' ? 2.4 : 3);
    const next = {
      seconds: job.limit === null ? Math.floor(job.elapsed) : Math.ceil(job.limit - job.elapsed),
      up: job.limit === null,
      metres: Math.round(Math.hypot(stop.x - p.x, stop.z - p.z)),
      progress: job.at,
      total: kind === 'fare' ? 0 : job.count,
    };
    // the words only change with the stop
    if (this.told === stop && unchanged(world.get(Objective), next)) return;
    this.told = stop;
    world.set(Objective, { text, ...next });
  }
}
