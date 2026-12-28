/** Pursuit. Guards run you down on foot; patrol cars route over the street graph, close in by sight and let their crews out. */
import type { World } from '@dimforge/rapier3d-compat';
import type { CrowdAgent } from 'recast-navigation';
import { BoxGeometry, type Material, Matrix4, Mesh, type Scene, Vector3 } from 'three/webgpu';

import type { Firearm } from '../../actors/people/firearm-factory';
import { type CharacterFlyweight, OFFICERS, Person } from '../../actors/people/person';
import type { Player } from '../../actors/people/player';
import { laneOf, overlap } from '../../actors/vehicles/crossings';
import { directions, NET, onRoad } from '../../actors/vehicles/road-network';
import type { Controls, Vehicle } from '../../actors/vehicles/vehicle';
import type { VehicleRegistry } from '../../actors/vehicles/vehicle-registry';
import { GeometryBuilder, hex } from '../../core/geometry/geometry-builder';
import { castWorld, GROUP } from '../../core/physics';
import { rng } from '../../core/rng';
import { KICK } from '../../logic/arms';
import { AGAIN, bought, COUNT, honest, SEE } from '../../logic/bribe';
import { cornerRound, shove } from '../../logic/collision';
import type { FlashTarget } from '../../logic/flashbang';
import { clamp, damp, wrapPi } from '../../logic/math';
import type { Stretch } from '../../logic/network';
import { swerve } from '../../logic/swerve';
import { roadsNear, STEP } from '../../world/layout';
import type { NavigationFacade, Spot } from '../navigation/navigation-facade';
import type { Ballistics, Fighter, Mark, Shot } from './ballistics';

export interface Force {
  foot: number;
  cars: number;
  armed: boolean;
  /** How well they shoot, from 0 to 1. At 0 they shoot at nobody. */
  skill: number;
  /** Whether those on foot try to take hold of you, rather than shoot. */
  grabs: boolean;
  /** Seconds for which they look for you after losing you, and between two reports of where you are in that time. */
  search: number;
  tips: number;
  /** Seconds after the last loss until the dead and the cars you took or wrecked are replaced. */
  rest: number;
}

/** What officers shout, shown over their heads. */
export const SHOUTS = ['out', 'freeze', 'engine', 'gun', 'lost', 'alone'] as const;
export type Shout = (typeof SHOUTS)[number];

export interface Guard extends Fighter {
  person: Person;
  agent: CrowdAgent;
  heading: number;
  /** Whether they have the player in view, and are looking for them. */
  sees: boolean;
  /** Seconds until they get back up, if they have been knocked down. The dead never do. */
  down: number;
  /** Seconds since dying, or -1 while alive. */
  dead: number;
  health: number;
  /** Seconds until the next shot. */
  wait: number;
  /** Seconds left of giving up on a blocked shot and coming closer instead. */
  blocked: number;
  replan: number;
  /** Their round once the search is over, or null while there is somebody to look for. */
  beat: { beat: [number, number]; to: { x: number; y: number; z: number } } | null;
  /** Seconds left of picking up notes, with no eyes for anything else. */
  taking: number;
  /** Seconds left of standing clear of you, and how long you have kept shoving. */
  aside: number;
  shoved: number;
  /** The patrol car they got out of, and seconds spent on the way back to it. */
  from: Unit | null;
  boarding: number;
  /** Whether they are back in it. */
  aboard: boolean;
  /** The last thing they shouted. */
  said: Shout | null;
}
interface Unit extends FlashTarget {
  car: Vehicle;
  /** How many officers sit in it. */
  crew: number;
  /** Seconds since it was sent, and until its crew may try the doors again after finding no way to you. */
  age: number;
  shut: number;
  /** Whether it is stopping to let them out. */
  halting: boolean;
  path: Stretch[];
  replan: number;
  stuck: number;
  sees: boolean;
  reverse: number;
  /** Which way and how fast the driver believes you are going. A sharp turn takes them a moment to notice. */
  guess: { x: number; z: number };
}

/** Metres from which a patrol car has been shaken off, and another one nearer to you takes over. */
const LEFT_BEHIND = 150;
/** Seconds before it does, one car after another, or there would be no point in outrunning them. */
const RELIEF = 4;
/** Seconds from the first crime until anybody turns up, and between one arrival and the next. */
const RESPONSE = 3;
const PACE = 1.5;
/** Officers in a patrol car, and seconds for which others on foot leave them room when one is on its way. They do too while its crew see you. */
const CREW = 2;
const EXPECTED = 20;
/** Metres from which they still get out when they cannot drive any closer. */
const WALK = 36;
/** Metres from their car within which officers get back in when you drive off, and seconds after which they give up on it. */
const HOME = 12;
const BOARDING = 5;
/** Seconds between two shouts, seconds one is shown, and metres from which you hear it. */
const BREATH = 2.5;
const SHOWN = 2;
const EARSHOT = 35;

/** A thrown wad, gone to pieces: a few flat notes in the colours of Hong Kong's. */
function notes(material: Material): Mesh {
  const k = new GeometryBuilder(0);
  const inks = ['#b8453a', '#8a6a3b', '#c99b2e'];
  for (let i = 0; i < 14; i++) {
    const [turn, far] = [i * 2.4, 0.12 + (i % 5) * 0.14];
    k.add(
      { mat: 'body', c: hex(inks[i % 3]), a: [0.8, 0, 0, 0] },
      new BoxGeometry(0.22, 0.008, 0.11),
      new Matrix4().makeRotationY(turn * 1.7).setPosition(Math.sin(turn) * far, 0.02 + i * 0.002, Math.cos(turn) * far),
    );
  }
  const mesh = new Mesh(k.geo('body', 0, 0).build(), material);
  mesh.visible = false;
  return mesh;
}

const body = ({ position, forward, speed, model }: Vehicle) => ({
  x: position.x,
  z: position.z,
  fx: forward.x,
  fz: forward.z,
  speed,
  hx: model.half[0],
  hz: model.half[2],
});

export class Police {
  readonly guards: Guard[] = [];
  readonly units: Unit[] = [];
  /** Closest officer who could take hold of you, metres. In a vehicle they have to get to your door. */
  nearest = Infinity;
  onShot: (s: Shot) => void = () => undefined;
  /** Whom they fight besides the player. */
  foes: () => readonly Mark[] = () => [];
  /** Whether the player would see someone there vanish. */
  watched: (at: Vector3) => boolean = () => false;
  /** Where an officer with nobody to look for goes next. */
  round: (at: Vector3, beat: [number, number] | null) => NonNullable<Guard['beat']> = (at) => ({
    beat: [0, 0],
    to: at,
  });
  /** Nobody is left to come back to a patrol car. */
  onAbandoned: (car: Vehicle) => void = () => undefined;
  /** Whether the player holds a gun. */
  gun: () => boolean = () => false;
  /** What is being shouted right now. */
  shout: { who: Guard; line: Shout; left: number } | null = null;
  private breath = 0;
  private spotted = false;
  /** Fires when you will not stop walking into an officer. */
  onShoved: () => void = () => undefined;
  /** Seconds before notes can be thrown again. */
  wait = 0;
  /** True for the one update in which the officers who were paid look the other way. */
  paid = false;
  private deal: { left: number; takers: Guard[]; got: Set<Guard>; all: boolean } | null = null;
  private readonly wad: Mesh;
  private readonly r = rng(999);
  private timer = 0;
  /** What patrol cars never go faster than, in m/s. */
  private most = Infinity;
  /** How far from where you were last seen patrol cars look for you, in metres. */
  private stray = 90;
  /** How far from you they stop to let their crew out, in metres, and how many officers may get out. */
  private halt = 13;
  private room = 0;
  /** What you run slower than, in m/s, when they get out for you: without guns they would never catch up. */
  private sprint = 6;
  /** Seconds since your vehicle came nearly to a stop. */
  private parked = 0;
  /** Officers and cars lost, and seconds until they are replaced. */
  private readonly fallen = { foot: 0, cars: 0 };
  private rest = 0;
  private pause = 0;

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly vehicleRegistry: VehicleRegistry,
    private readonly ballistics: Ballistics,
    private readonly flyweights: ReadonlyMap<string, CharacterFlyweight>,
    private readonly navigation: NavigationFacade,
    private readonly sidearm: Firearm | null,
    private readonly material: Material,
  ) {
    this.wad = notes(material);
    scene.add(this.wad);
  }

  /** Throws notes down at `at`. Money is only worth throwing when an officer on foot is close enough to see it. */
  bribe(at: Vector3, chance: number): 'taken' | 'honest' | 'nobody' {
    const seeing = this.guards.filter((g) => {
      return g.dead < 0 && !g.stunned && g.down <= 0 && this.spots(g, at, SEE, null);
    });
    if (!seeing.length) return 'nobody';
    const straight = honest(chance);
    const takers = straight ? seeing.slice(1) : seeing;
    for (const g of takers) {
      Object.assign(g, { taking: COUNT, seen: 0, sees: false });
      g.agent.maxSpeed = 3;
      g.agent.requestMoveTarget(at);
    }
    this.deal = { left: COUNT, takers, got: new Set(), all: bought(seeing.length, takers.length) };
    this.wait = AGAIN;
    this.wad.position.copy(at);
    this.wad.visible = true;
    return straight ? 'honest' : 'taken';
  }
  /** Whether the notes thrown down are enough for all of them, and nobody was hurt or left before getting to theirs. */
  get agreed() {
    if (!this.deal?.all) return false;
    const { takers, got } = this.deal;
    return takers.every((g) => g.dead < 0 && !g.stunned && g.down <= 0 && (got.has(g) || this.guards.includes(g)));
  }
  /** Once the notes are gone, whether that was enough for all of them. */
  private settle(dt: number) {
    this.wait -= dt;
    this.paid = false;
    if (!this.deal || (this.deal.left -= dt) > 0) return;
    this.paid = this.agreed;
    this.deal = null;
    this.wad.visible = false;
  }
  private pocket(g: Guard, dt: number) {
    g.taking -= dt;
    g.replan = 0;
    const v = g.agent.velocity();
    const speed = Math.hypot(v.x, v.z);
    if (speed > 0.3) g.heading += wrapPi(Math.atan2(v.x, v.z) - g.heading) * Math.min(1, dt * 7);
    g.person.root.rotation.y = g.heading;
    g.person.hold(null, this.material);
    g.person.aim = 0;
    const there = g.person.root.position.distanceTo(this.wad.position) < 2;
    if (there) this.deal?.got.add(g);
    if (speed < 0.4 && there) g.person.play('crouch', 1, 0.25);
    else g.person.move(speed);
    g.person.update(dt);
  }

  /** Where you were last seen, which is where they look for you. */
  private readonly known = new Vector3();
  /** Seconds since anyone last had eyes on you. */
  private lost = 0;
  /** Seconds since they last heard where you are, while they look for you. */
  private tip = 0;
  /** Seconds before anyone can turn up where a train has left you. */
  private away = 0;
  /** Whether anybody has been sent after you yet. */
  private called = false;
  /** Seconds until each of the cars that you have shaken off is replaced. */
  private late: number[] = [];
  /** Somebody has just reported you, so more of them are sent to where you are. */
  alert() {
    this.lost = 0;
  }
  /** Leaves everyone behind, to catch up later. */
  outrun(seconds: number) {
    this.clear();
    this.away = seconds;
  }

  /** Whether the scenery leaves a straight line from an eye to the point 1 m up at `p`. No smoke is asked about. */
  private line(x: number, y: number, z: number, p: Vector3, range: number, what: number = GROUP.world) {
    const [dx, dy, dz] = [p.x - x, p.y + 1 - y, p.z - z];
    const d = Math.hypot(dx, dy, dz);
    if (d > range) return false;
    if (d < 0.8) return true;
    const hit = castWorld(this.world, { x, y, z }, { x: dx / d, y: dy / d, z: dz / d }, d - 0.8, what);
    return hit === null;
  }

  /** Whether a patrol car can see the point 1 m up at `p`: a clear line, and no smoke over it. */
  private sight(x: number, y: number, z: number, p: Vector3, range: number, what: number = GROUP.world) {
    // smoke hides even somebody close enough not to need a line of sight through the scenery
    if (this.ballistics.smoke.length && this.ballistics.smoked(new Vector3(x, y, z), new Vector3(p.x, p.y + 1, p.z)))
      return false;
    return this.line(x, y, z, p, range, what);
  }

  /** Whether the scenery leaves an officer on foot a clear line to the point 1 m up at `p`. No smoke is asked about. */
  private open(g: Guard, p: Vector3, range: number, own: Vehicle | null) {
    const { x, y, z } = g.agent.position();
    const eye = new Vector3(x, y + 1.6, z);
    const to = p.clone().setY(p.y + 1);
    return eye.distanceTo(to) <= range && this.ballistics.clear(eye, to, 0.3, own);
  }

  /** The same for an officer on foot, who cannot see through a van or a cloud of smoke either. */
  private spots(g: Guard, p: Vector3, range: number, own: Vehicle | null) {
    if (!this.open(g, p, range, own)) return false;
    if (!this.ballistics.smoke.length) return true;
    const { x, y, z } = g.agent.position();
    return !this.ballistics.smoked(new Vector3(x, y + 1.6, z), p.clone().setY(p.y + 1));
  }

  /** The flyover, if that is where you are. */
  private flyover(p: Spot) {
    return roadsNear(p.x, p.z, 8, true).find((n) => Math.abs(n.y - p.y) < 3);
  }
  /** Whether you are where people pass: not on a roof, in a closed courtyard or on an elevated road with no way up. */
  private outside(p: Vector3) {
    if (this.flyover(p)) return true;
    const [{ road, i }] = roadsNear(p.x, p.z, 2000);
    return this.navigation.reaches(p, { x: road.x[i], y: road.y[i], z: road.z[i] });
  }
  /** A pavement out of your view to come from. Between large buildings most places are inside one of them. */
  private approach(p: Vector3): Spot | null {
    if (!this.outside(p)) return null;
    const deck = this.flyover(p);
    for (let tries = 0; tries < 8; tries++) {
      const a = this.r.range(0, 6.28);
      const d = this.r.range(30, 55);
      if (deck) {
        const way = onRoad(deck.road.id, deck.i + (Math.sign(a - 3.14) * d) / STEP, 2);
        const at = this.navigation.stand(way);
        if (at && !this.watched(new Vector3().copy(at)) && this.navigation.reaches(at, p, 90)) return at;
        continue;
      }
      const [x, z] = [p.x + Math.sin(a) * d, p.z + Math.cos(a) * d];
      // a steep street is well above or below you that far on
      const [street] = roadsNear(x, z, 30);
      const at =
        this.navigation.stand({ x, y: p.y, z }, true) ?? this.navigation.stand({ x, y: street?.y ?? p.y, z }, true);
      if (at && !this.watched(new Vector3().copy(at)) && this.navigation.reaches(at, p, 90)) return at;
    }
    return null;
  }
  private addGuard(p: Vector3, seen = p) {
    const at = this.approach(this.lost > 0 ? seen : p);
    if (at) this.post(at, p);
  }
  /** Puts an officer on foot somewhere, facing `p`. */
  private post(at: Spot, p: Vector3, from: Unit | null = null): Guard | undefined {
    const flyweight = this.flyweights.get(this.r.pick(OFFICERS));
    if (!flyweight) return undefined;
    const agent = this.navigation.enter(at, 5.9, 0.36);
    if (!agent) return undefined;
    const person = new Person(flyweight);
    person.root.position.set(at.x, this.navigation.floor(at), at.z);
    this.scene.add(person.root);
    const g: Guard = {
      person,
      agent,
      heading: Math.atan2(p.x - at.x, p.z - at.z),
      sees: false,
      down: 0,
      dead: -1,
      health: 100,
      wait: 1.5,
      mark: { position: person.root.position, speed: 0, vehicle: null },
      foe: null,
      look: this.r.range(0, 0.3),
      seen: 0,
      blocked: 0,
      replan: 0,
      beat: null,
      taking: 0,
      aside: 0,
      shoved: 0,
      from,
      boarding: 0,
      aboard: false,
      said: null,
    };
    this.guards.push(g);
    return g;
  }
  /** Sends a car after you, from around `seen`. */
  private addUnit(p: Vector3, seen = p) {
    // the flyover runs one way, and from anywhere else it is a long way round
    const deck = this.flyover(p);
    // most streets are too far off or in view
    for (let tries = 0; tries < 12; tries++) {
      const edge = this.r.pick(
        tries < 8 && deck ? NET.edges().filter((k) => NET.getEdgeAttributes(k).road === deck.road.id) : NET.edges(),
      );
      const e = NET.getEdgeAttributes(edge);
      if (e.road === 'HAT' || e.road === 'EGD') continue;
      const s = this.r.range(e.from, e.to);
      if (deck?.road.id === e.road && (deck.i - s) * (e.to - e.from) <= 0) continue;
      const q = onRoad(e.road, s, laneOf(edge));
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      const off = Math.hypot(q.x - seen.x, q.z - seen.z);
      if (d < 70 || Math.max(d, off) > LEFT_BEHIND || this.watched(new Vector3().copy(q))) continue;
      const dir = e.to > e.from ? 1 : -1;
      const at = { ...q, heading: Math.atan2(q.tx * dir, q.tz * dir) };
      const { half } = this.vehicleRegistry.models.patrol;
      const taken = ({ position: { x, y, z }, heading, model }: Vehicle) =>
        overlap(at, half, { x, y, z, heading }, model.half);
      if (this.vehicleRegistry.all.some(taken)) continue;
      const car = this.vehicleRegistry.spawn('patrol', at.x, at.y, at.z, at.heading, true);
      car.occupied = true;
      this.enlist(car);
      return;
    }
  }
  /** Has a full crew take a patrol car after you. */
  enlist(car: Vehicle): Unit {
    const u: Unit = {
      car,
      crew: CREW,
      age: 0,
      shut: 0,
      halting: false,
      path: [],
      replan: 0,
      stuck: 0,
      sees: false,
      reverse: 0,
      guess: { x: 0, z: 0 },
    };
    this.units.push(u);
    return u;
  }
  /** Places to stand beside the front doors of a vehicle, the one closest to `at` first. */
  private doors(car: Vehicle, at: Spot): Spot[] {
    const across = car.model.half[0] + 0.6;
    return [-across, across]
      .map((side) => car.beside({ along: car.model.seat[2], across: side }, at.y))
      .toSorted((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
  }
  /** Lets out as many of the crew as there is room for, unless there is no way to you from the doors. */
  private unload(u: Unit, p: Vector3) {
    const { car } = u;
    const free = this.doors(car, car.position).filter(
      (q) => this.navigation.open(q) && this.navigation.reaches(q, p, 90),
    );
    for (let i = 0; free.length && u.crew > 0 && this.room > 0; i++) {
      const [door, back] = [free[i % free.length], i < free.length ? 0 : 1];
      const at = { ...door, x: door.x - car.forward.x * back, z: door.z - car.forward.z * back };
      const g = this.post(at, p, u);
      if (!g) break;
      u.crew -= 1;
      this.room -= 1;
      this.say(g, 'out', p);
    }
    car.occupied = u.crew > 0;
    // they stay in for a while then, and drive on
    if (car.occupied) u.shut = 3;
  }
  private say(g: Guard, line: Shout, p: Vector3) {
    if (this.breath > 0 || g.said === line || g.person.root.position.distanceTo(p) > EARSHOT) return;
    g.said = line;
    this.shout = { who: g, line, left: SHOWN };
    this.breath = BREATH;
  }

  /** @returns whether anyone currently has eyes on the player */
  update(dt: number, player: Player, force: Force, inputs: Map<Vehicle, Controls>): boolean {
    this.timer -= dt;
    this.away -= dt;
    this.late = this.late.map((left) => left - dt).filter((left) => left > 0);
    if (force.foot > 0 && !this.called) this.away = Math.max(this.away, RESPONSE);
    this.called = force.foot > 0;
    this.pause = force.rest;
    this.rest -= dt;
    if (this.rest <= 0 || force.foot === 0) this.fallen.foot = this.fallen.cars = 0;
    this.breath -= dt;
    if (this.shout && ((this.shout.left -= dt) <= 0 || this.shout.who.dead >= 0)) this.shout = null;
    if (force.foot === 0) this.spotted = false;
    this.parked = player.vehicle && Math.abs(player.vehicle.speed) < 2 ? this.parked + dt : 0;
    const crewed = this.units.some((u) => u.crew > 0 && (u.sees || u.age < EXPECTED));
    if (this.timer < 0) {
      this.timer = 0.4;
      const before = this.guards.length + this.units.length;
      // nobody new turns up once they have lost you, and officers on foot only come for a vehicle when they can shoot at it
      const fresh = this.lost < (force.armed ? force.search : 4) && this.away <= 0;
      const due = this.living + this.fallen.foot + (crewed && player.mode === 'foot' ? CREW : 0);
      if (fresh && due < force.foot && (player.mode === 'foot' || (force.armed && player.vehicle)))
        this.addGuard(player.position, this.known);
      // cars are called in a little longer for a driver, or one fast corner would shake them all off
      const called = this.lost < (force.armed ? force.search : player.vehicle ? 6 : 4) && this.away <= 0;
      if (called && this.units.length + this.late.length + this.fallen.cars < force.cars)
        this.addUnit(player.position, this.known);
      if (this.guards.length + this.units.length > before) this.timer = PACE;
    }
    this.settle(dt);
    this.nearest = Infinity;
    this.most = force.armed ? 17 : Infinity;
    this.stray = force.armed ? 45 : 90;
    this.halt = force.armed ? 22 : 13;
    this.sprint = force.armed ? Infinity : 6;
    // a car that is there already does not wait for the dead to be replaced
    this.room = force.foot - this.living;
    if (force.foot === 0) this.lost = 0;
    // with guns out, they also radio which way you went
    if (this.lost < (force.armed ? 4 : 1.5)) this.known.copy(player.position);
    this.tip = this.lost < 4 ? 0 : this.tip + dt;
    if (this.tip > force.tips && this.lost < force.search && this.outside(player.position)) {
      this.tip = 0;
      this.known.copy(player.position);
      for (const o of [...this.guards, ...this.units]) o.replan = 0;
    }
    const foes = force.skill > 0 ? this.foes() : [];
    const seen = [
      ...this.guards.map((g) => this.stepGuard(g, dt, player, force, foes)),
      ...this.units.map((u) => this.stepUnit(u, dt, player, force.cars > 0, inputs)),
    ].some(Boolean);
    this.cull(player.position, force);
    if (force.foot > 0 && this.lost < 3 && this.lost + dt >= 3) {
      const [near] = this.standing(player.position);
      if (near) this.say(near, 'lost', player.position);
    }
    // the search does not go cold while they are still on their way
    this.lost = seen || this.away > 0 ? 0 : this.lost + dt;
    return seen;
  }

  private stepGuard(g: Guard, dt: number, player: Player, force: Force, foes: readonly Mark[]) {
    const active = force.foot > 0;
    const { root } = g.person;
    if (g.dead >= 0) {
      g.dead += dt;
      g.person.update(dt);
      return false;
    }
    if (g.down > 0) {
      g.down -= dt;
      if (g.down < 1.6) g.person.play('rise', 1, 0.1);
      g.person.update(dt);
      return false;
    }
    if (g.stunned) {
      g.person.play('crouch', 1, 0.1);
      g.person.update(dt);
      return false;
    }
    this.keepOut(g, dt);
    const at = g.agent.position();
    this.navigation.walk(g.person, at, dt);
    if (g.taking > 0) {
      this.pocket(g, dt);
      return false;
    }
    g.sees = active && this.spots(g, player.position, 48, player.vehicle);
    const eye = new Vector3(at.x, at.y + 1.6, at.z);
    const foe = this.ballistics.seek(g, eye, foes, g.sees ? player : null, dt);
    const p = (foe ?? player).position;
    const [dx, dz] = [p.x - at.x, p.z - at.z];
    const d = Math.hypot(dx, dz);
    // on duty again for as long as there is somebody to fight, and never without a gun then
    const [busy, armed, sees] = [active || foe !== null, force.armed || foe !== null, g.sees || foe !== null];
    g.seen = sees ? g.seen + dt : 0;
    g.blocked -= dt;
    const willing = foe !== null || !force.grabs || (player.vehicle !== null && d > 3.5);
    const home = this.returning(g, dt, player);
    const shooting = armed && sees && willing && !home && d < 34 && g.blocked <= 0;
    // a passenger sits nowhere near the driver's door
    const doors = player.driving && !foe ? this.doors(player.driving, at) : [];
    if (!busy) this.giveWay(g, dt, d < 1 ? [dx / (d || 1), dz / (d || 1)] : null);
    g.replan -= dt;
    if (g.replan < 0) {
      // right behind you they would else run to where you no longer are, and never quite reach you
      g.replan = sees && d < 5 ? 0.1 : 0.35;
      const close = shooting && d < 13;
      if (busy) g.beat = null;
      if (home) g.agent.requestMoveTarget(this.skirt(at, home, null));
      else if (!busy) this.patrol(g);
      else if (!close) {
        if (sees) {
          const door = doors.find((q) => this.navigation.open(q));
          g.agent.requestMoveTarget(door ? this.skirt(at, door, null) : this.skirt(at, p, player.vehicle));
        } else {
          // to the last place you were seen, then spread out and search around it
          const fresh = this.lost < 3;
          if (!fresh) g.replan = this.r.range(1.2, 2.6);
          const spot = fresh ? this.navigation.stand(this.known) : this.navigation.wander(this.known, 16);
          if (spot) g.agent.requestMoveTarget(this.skirt(at, spot, player.vehicle));
        }
      } else g.agent.resetMoveTarget();
      g.agent.maxSpeed = busy ? (shooting ? 3 : armed ? 5.9 : 6.8) : 1.4;
    }
    const v = g.agent.velocity();
    const speed = Math.hypot(v.x, v.z);
    g.mark.speed = speed;
    // somebody who has just been bumped into looks to see who it was
    const watching = (sees && (shooting || speed < 0.4)) || (!busy && g.aside > 0);
    const face = watching ? Math.atan2(dx, dz) : speed > 0.3 ? Math.atan2(v.x, v.z) : g.heading;
    g.heading += wrapPi(face - g.heading) * Math.min(1, dt * 7);
    root.rotation.y = g.heading;
    g.person.hold(armed ? this.sidearm : null, this.material);
    g.person.aim = damp(g.person.aim, shooting ? 1 : 0, 9, dt);
    g.person.pitch = Math.atan2(p.y - at.y, Math.max(1, d));
    g.person.move(speed);
    g.person.update(dt);
    g.wait -= dt;
    if (shooting && g.seen > 0.9 && g.wait < 0) {
      g.wait = this.r.range(0.75, 1.58);
      this.shoot(g, foe ?? player, force.skill);
      if (!foe && !this.spotted && this.gun()) {
        this.spotted = true;
        this.say(g, 'gun', p);
      }
    }
    if (g.sees && Math.abs(at.y - player.position.y) < 2.4) {
      const [to = player.position] = doors;
      // at the door they are as close as an arm's length to you
      const reach = Math.hypot(to.x - at.x, to.z - at.z) + (doors.length ? 0.9 : 0);
      this.nearest = Math.min(this.nearest, reach);
      if (active && !foe && force.grabs && reach < 6 && (!doors.length || this.parked > 0))
        this.say(g, doors.length ? 'engine' : 'freeze', p);
    }
    return g.sees;
  }
  /** The door of their own patrol car, if they are on the way back to it because you are driving off. */
  private returning(g: Guard, dt: number, player: Player): Spot | null {
    const { from } = g;
    const off = player.vehicle !== null && Math.abs(player.vehicle.speed) > 4;
    const at = g.person.root.position;
    if (!off || !from || !this.units.includes(from) || from.car.position.distanceTo(at) > HOME) {
      g.boarding = 0;
      return null;
    }
    if (g.boarding > BOARDING) return null;
    // also when they only turned round this moment
    if (g.boarding === 0) g.replan = 0;
    g.boarding += dt;
    const doors = this.doors(from.car, at);
    g.aboard = Math.hypot(doors[0].x - at.x, doors[0].z - at.z) < 1;
    return doors.find((q) => this.navigation.open(q)) ?? null;
  }
  /** Keeps an officer out of every vehicle. */
  private keepOut(g: Guard, dt: number) {
    const at = g.agent.position();
    for (const c of this.vehicleRegistry.all) {
      if (Math.abs(c.position.y - at.y) > 3 || Math.hypot(c.position.x - at.x, c.position.z - at.z) > 8) continue;
      const { along, across } = c.local(at);
      const open = (q: { along: number; across: number }) => this.navigation.open(c.beside(q, at.y));
      const out = shove(along, across, c.speed, c.model.half, 0.4, dt, open);
      if (!out) continue;
      g.agent.teleport(c.beside(out, at.y));
      // that also makes them forget where they were going
      g.replan = 0;
      g.beat = null;
      return;
    }
  }
  /** Where to go first on the way to `goal`: the corner of a vehicle that stands in between, other than your own. */
  private skirt(at: Spot, goal: Spot, own: Vehicle | null): Spot {
    for (const c of this.vehicleRegistry.all) {
      if (c === own || Math.abs(c.position.y - at.y) > 3 || c.position.distanceTo(new Vector3().copy(at)) > 12)
        continue;
      const corner = cornerRound(c.local(at), c.local(goal), c.model.half, (q) =>
        this.navigation.open(c.beside(q, at.y)),
      );
      const via = corner && this.navigation.stand(c.beside(corner, at.y));
      if (via) return via;
    }
    return goal;
  }
  /** Walks the pavements. */
  private patrol(g: Guard) {
    if (g.aside > 0) return;
    const at = g.agent.position();
    if (g.beat && Math.hypot(at.x - g.beat.to.x, at.z - g.beat.to.z) > 1.2) return;
    g.beat = this.round(g.person.root.position, g.beat?.beat ?? null);
    g.agent.requestMoveTarget(g.beat.to);
  }
  /** Steps out of your way. `toward` points at you while you are up against them. */
  private giveWay(g: Guard, dt: number, toward: [number, number] | null) {
    g.aside -= dt;
    g.shoved = toward ? g.shoved + dt : Math.max(0, g.shoved - dt);
    if (g.shoved > 3) {
      g.shoved = 0;
      this.onShoved();
    }
    if (!toward || g.aside > 0.5) return;
    const [x, z] = toward;
    const at = g.agent.position();
    const to = this.navigation.stand({ x: at.x - x * 1.2 + z, y: at.y, z: at.z - z * 1.2 - x });
    if (to) g.agent.requestMoveTarget(to);
    g.aside = 2;
    g.beat = null;
  }
  private shoot(g: Guard, mark: Mark, skill: number) {
    const mates = this.guards.filter((o) => o.down <= 0);
    const shot = this.ballistics.fire(g.person, mark, { gun: 'pistol', seconds: g.seen, skill, mates }, this.r);
    if (shot) this.onShot(shot);
    else g.blocked = 1.5;
  }
  /** Officers who are on their feet, the one closest to `p` first. */
  private standing(p: Vector3) {
    const away = (g: Guard) => g.person.root.position.distanceTo(p);
    return this.guards.filter((g) => g.dead < 0 && g.down <= 0).toSorted((a, b) => away(a) - away(b));
  }
  private get living() {
    return this.guards.filter((g) => g.dead < 0).length;
  }
  /** @returns whether this killed the officer */
  wound(g: Guard, amount: number): boolean {
    if (g.dead >= 0) return false;
    g.health -= amount;
    if (g.health > 0) return false;
    this.fell(g, Infinity);
    g.dead = 0;
    this.navigation.leave(g.agent);
    this.fallen.foot += 1;
    this.rest = this.pause;
    const left = this.standing(g.person.root.position);
    if (left.length === 1 && this.living === 1) this.say(left[0], 'alone', g.person.root.position);
    return true;
  }
  /** Knocks an officer over for a while. They get up again. */
  knock(g: Guard) {
    if (g.dead < 0) this.fell(g, KICK.seconds);
  }
  /** Knocks down every officer in reach, so that one kick is always enough to get free. @returns the closest, or one who is down already */
  kick(from: Vector3): Guard | null {
    // measured like `nearest`, so whoever can grab you can be kicked, on stairs too
    const away = ({ person: { root } }: Guard) =>
      Math.abs(root.position.y - from.y) < 2.4
        ? Math.hypot(root.position.x - from.x, root.position.z - from.z)
        : Infinity;
    // and not through a wall or a van; being in smoke is no reason for a foot to miss
    const near = this.guards
      .filter((g) => g.dead < 0 && away(g) < KICK.reach && this.open(g, from, Infinity, null))
      .toSorted((a, b) => Number(a.down > 0) - Number(b.down > 0) || away(a) - away(b));
    for (const g of near) if (g.down <= 0) this.fell(g, KICK.seconds);
    return near.at(0) ?? null;
  }
  private fell(g: Guard, seconds: number) {
    g.down = seconds;
    g.seen = 0;
    g.taking = 0;
    g.person.aim = 0;
    g.agent.resetMoveTarget();
    g.person.play('fallB', 1, 0.08);
  }

  private stepUnit(u: Unit, dt: number, player: Player, active: boolean, inputs: Map<Vehicle, Controls>) {
    const { car } = u;
    u.age += dt;
    u.shut -= dt;
    if (!u.crew) {
      u.sees = u.halting = false;
      inputs.delete(car);
      return false;
    }
    if (u.stunned) {
      inputs.set(car, { throttle: 0, steer: 0, handbrake: true });
      return false;
    }
    const p = player.position;
    const d = Math.hypot(p.x - car.position.x, p.z - car.position.z);
    u.sees = active && this.sight(car.position.x, car.position.y + 1.9, car.position.z, p, 75);
    u.replan -= dt;
    if (u.replan < 0) {
      u.replan = this.lost < 5 ? 2.2 : 9;
      const stray = this.lost < 5 ? 0 : this.stray;
      // with nobody left to look for, they drive off the way they are from you
      const far = 200 / (d || 1);
      const goal = !active
        ? {
            x: car.position.x + (car.position.x - p.x) * far,
            y: car.position.y,
            z: car.position.z + (car.position.z - p.z) * far,
          }
        : u.sees
          ? p
          : {
              x: this.known.x + this.r.range(-stray, stray),
              y: this.known.y,
              z: this.known.z + this.r.range(-stray, stray),
            };
      u.path = directions(car.position, goal);
    }
    const { x: gx = 0, z: gz = 0 } = player.vehicle?.forward ?? {};
    // negative in reverse
    const going = player.vehicle?.speed ?? 0;
    u.guess = { x: damp(u.guess.x, gx * going, 2.5, dt), z: damp(u.guess.z, gz * going, 2.5, dt) };
    const [fx, fz] = u.sees ? [p.x + u.guess.x * 0.35, p.z + u.guess.z * 0.35] : [this.known.x, this.known.z];
    // follow the planned streets, always aiming a little ahead of the nearest point on them
    const clear = (to: Vector3) =>
      this.line(car.position.x, car.position.y + 0.9, car.position.z, to, 75, GROUP.world | GROUP.prop);
    // a railing does not hide you, but it stops a car; smoke is no obstacle to steering round one
    const direct = u.sees && d < 48 && clear(p);
    const ahead = !direct && u.path.length ? this.ahead(car.position, u.path) : null;
    const others = this.vehicleRegistry.all.filter(
      (o) => o !== car && o !== player.vehicle && Math.abs(o.position.y - car.position.y) < 3,
    );
    const {
      x: tx,
      z: tz,
      most,
    } = swerve(body(car), ahead ?? [fx, fz], others.map(body), (x, z) => clear(new Vector3(x, car.position.y, z)));
    const aim = wrapPi(Math.atan2(tx - car.position.x, tz - car.position.z) - car.heading);
    const steer = clamp(aim * 1.7, -1, 1);
    // a steep street costs your car about this much, and theirs has engine to spare
    const climb = 1 - 1.2 * clamp(car.forward.y, 0, 0.33);
    const standing = !player.vehicle && u.sees && player.speed < 2;
    const willing = active && direct && this.room > 0 && u.shut <= 0 && Math.abs(car.position.y - p.y) < 6;
    const landing =
      willing && (player.vehicle ? this.parked > 1 : player.mode === 'foot' && player.speed < this.sprint);
    // whoever runs on while they brake is still worth getting out for, and so is walking past what holds them up
    u.halting = landing && d < (u.halting || u.stuck > 1 ? WALK : this.halt);
    // with room to stop short of somebody on foot
    const near = landing
      ? clamp((d - this.halt + 2) * 0.7, standing ? 1 : player.speed + 3, 20)
      : standing
        ? Math.min(20, Math.max(1, (d - 7) * 0.7))
        : u.sees && d < 14
          ? Math.max(4, player.speed + 3)
          : 20;
    const fast = climb * Math.min(most, this.most, Math.abs(aim) > 0.7 ? 7 : near);
    // and wait rather than drive into you, or beside a railing that you stand behind
    const waiting = this.guards.some((g) => g.from === u && g.boarding > 0 && g.boarding <= BOARDING && g.dead < 0);
    const blocked = active
      ? u.halting || waiting || (standing && d < (direct ? 9 : 14))
      : d < 9 && (p.x - car.position.x) * car.forward.x + (p.z - car.position.z) * car.forward.z > 0;
    let throttle = clamp(((blocked ? 0 : active ? fast : Math.min(most, 8)) - car.speed) * 0.35, -1, 1);
    u.stuck = !blocked && Math.abs(car.speed) < 0.8 && d > 7 ? u.stuck + dt : 0;
    if (u.stuck > 1.6) {
      u.reverse = 1.3;
      u.stuck = 0;
    }
    u.reverse -= dt;
    if (u.reverse > 0) throttle = -1;
    inputs.set(car, {
      throttle,
      steer: u.reverse > 0 ? -steer : steer,
      handbrake: u.halting || (Math.abs(aim) > 1.1 && car.speed > 9),
    });
    if (u.halting && Math.abs(car.speed) < 0.5) this.unload(u, p);
    return u.sees;
  }
  private ahead(at: Vector3, path: readonly Stretch[]): [number, number] | null {
    let best: [number, number] | null = null;
    let near = Infinity;
    for (const s of path.slice(0, 3)) {
      const dir = s.to > s.from ? 1 : -1;
      for (let i = s.from; (s.to - i) * dir >= 0; i += dir * 3) {
        const q = onRoad(s.road, i, 0);
        const d = Math.hypot(q.x - at.x, q.z - at.z);
        if (d < near) {
          near = d;
          const t = onRoad(s.road, i + (dir * 11) / STEP, -dir * 1.6);
          best = [t.x, t.z];
        }
      }
    }
    return best;
  }

  private cull(p: Vector3, force: Force) {
    for (let i = this.guards.length - 1; i >= 0; i--) {
      const g = this.guards[i];
      if (g.aboard && g.dead < 0 && g.from) {
        g.from.crew += 1;
        g.from.car.occupied = true;
        this.navigation.leave(g.agent);
        g.person.dispose();
        this.guards.splice(i, 1);
        continue;
      }
      const d = g.person.root.position.distanceTo(p);
      const over = g.dead < 0 ? this.living > force.foot : g.dead > 40;
      const gone = (d > 85 || (over && d > 30)) && !this.watched(g.person.root.position);
      if (gone) {
        if (g.dead < 0) this.navigation.leave(g.agent);
        g.person.dispose();
        this.guards.splice(i, 1);
      }
    }
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const d = u.car.position.distanceTo(p);
      const behind = force.cars > 0 && d > LEFT_BEHIND && !u.sees;
      const over = this.units.length > force.cars && d > 60;
      if (d > 260 || u.car.position.y < -4 || ((behind || over) && !this.watched(u.car.position))) {
        if (d > LEFT_BEHIND) this.late.push((this.late.at(-1) ?? 0) + RELIEF);
        this.vehicleRegistry.remove(u.car);
        this.units.splice(i, 1);
      } else if (!u.crew && !this.guards.some((g) => g.from === u && g.dead < 0)) {
        this.surrender(u.car);
        this.onAbandoned(u.car);
      }
    }
  }
  /** Forgets a patrol car that was stolen or destroyed. */
  surrender(car: Vehicle) {
    const i = this.units.findIndex((u) => u.car === car);
    if (i < 0) return;
    this.units.splice(i, 1);
    this.fallen.cars += 1;
    this.rest = this.pause;
  }
  clear() {
    for (const g of this.guards) {
      if (g.dead < 0) this.navigation.leave(g.agent);
      g.person.dispose();
    }
    for (const u of this.units) this.vehicleRegistry.remove(u.car);
    this.guards.length = this.units.length = this.late.length = 0;
    this.fallen.foot = this.fallen.cars = this.rest = 0;
    this.shout = null;
    this.spotted = false;
    this.deal = null;
    this.wait = 0;
    this.wad.visible = false;
  }
}
