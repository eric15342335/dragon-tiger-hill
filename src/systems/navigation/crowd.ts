/**
 * Pedestrians. Each one strolls from landmark to landmark or along the pavement, stops now and then for a chat or a look
 * at the phone, and runs from cars and gunfire. They come and go out of sight, never in front of you.
 */
import type { CrowdAgent } from 'recast-navigation';
import { type PerspectiveCamera, Vector3 } from 'three/webgpu';

import { CROWD, type CharacterFlyweight, Person, PERSON_REACH } from '../../actors/people/person';
import type { Vehicle } from '../../actors/vehicles/vehicle';
import { noticed } from '../../core/rendering/detail';
import { rng } from '../../core/rng';
import { cornerRound, DEADLY, dreads, meet, shove } from '../../logic/collision';
import type { FlashTarget } from '../../logic/flashbang';
import { heard } from '../../logic/horn';
import { wrapPi } from '../../logic/math';
import { BEAT, type Oddity, oddity, ROUTINES } from '../../logic/oddity';
import { obscured, type SmokeCloud } from '../../logic/smoke';
import { stroll, type Way, ways } from '../../logic/stroll';
import { COURT, GALLERY, MAIN, MAIN_PLAN } from '../../world/buildings/main-levels';
import { closed, KERB, ROADS, roadsNear } from '../../world/layout';
import { JUNCTIONS } from '../../world/streets/junctions';
import { SMOKING, type SmokingSpot } from '../../world/streets/litter';
import { ANYWHERE, type NavigationFacade, ON_FOOT, type Spot } from './navigation-facade';

const gallery = (x: number, z: number) => [MAIN.x + x * MAIN_PLAN, GALLERY, MAIN.z + z * MAIN_PLAN];
/** Places on campus worth walking to. Streets are added from the road survey. */
const CAMPUS: readonly Spot[] = [
  [-23, 55, -59],
  [-10, 55, -63],
  [COURT.x, COURT.y, COURT.z + 2],
  [11, 55, -63],
  [25, 55, -59],
  [MAIN.x, MAIN.y, MAIN.z - 2.8],
  gallery(-19, 12),
  gallery(19, 12),
  gallery(-19, 22.5),
  gallery(19, 22.5),
  gallery(-29, 19),
  gallery(29, 19),
  gallery(-19, 32),
  gallery(19, 32),
  gallery(-19, 45.5),
  gallery(19, 45.5),
  [38, 55, -30],
  [38, 55, -17],
  [76, 55, -29],
  [24, 55, -11],
  [0, 55, -11],
  [-20, 55, -11],
  [40, 56, 40],
  [10, 56, 44],
  [-20, 56, 36],
  [-50, 56, 44],
  [-80, 56.07, 20],
  [-110, 56, 44],
  [-140, 59.6, 20],
  [-170, 56, 44],
  [-200, 58, 62],
  [-170, 58, 63],
  [-235, 58, 62],
  [-265, 58, 63],
  [-30, 60, 84],
  [-6, 60, 84],
  [2, 60, 94],
  [-20, 60, 98],
  [-45, 60, 92],
  [-100, 162, 387],
  [-80, 162, 395],
  [-110, 162, 399],
].map(([x, y, z]) => ({ x, y, z }));

const pavements = (): Spot[][] =>
  ROADS.filter((r) => r.walk > 1.8 && !r.elevated).flatMap((r) =>
    [-1, 1].map((side) =>
      Array.from({ length: Math.floor((r.n - 8) / 10) }, (_, q) => {
        const i = 4 + q * 10;
        const o = side * (r.hw + r.walk * 0.55);
        return { x: r.x[i] - r.tz[i] * o, y: r.y[i] + KERB, z: r.z[i] + r.tx[i] * o };
      }).filter(
        (p) =>
          // nobody walks behind the barriers that close the roads at the edge of the map
          closed(p.x, p.z) < -3 && roadsNear(p.x, p.z, 12).every((n) => n.road.id === r.id || n.d > n.road.hw + 0.6),
      ),
    ),
  );

/** Whether walking straight from one place to another keeps off the carriageway, or crosses it at a junction. */
function sensible(a: Spot, b: Spot) {
  for (let t = 0.1; t < 1; t += 0.1) {
    const [x, z] = [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
    const inRoad = roadsNear(x, z, 12).some((n) => n.d < n.road.hw - 0.3 && Math.abs(n.y - a.y) < 4);
    if (inRoad && !JUNCTIONS.some((j) => Math.hypot(j.x - x, j.z - z) < j.r + 7)) return false;
  }
  return true;
}

export interface Walk extends FlashTarget {
  person: Person;
  agent: CrowdAgent;
  at: number;
  from: number;
  heading: number;
  /** Seconds left standing about. */
  still: number;
  down: number;
  scared: number;
  /** Seconds left of getting out of the way of a horn. */
  hurry?: number;
  /** Staging an accident: they go where that takes them, and stay until it is over. */
  claim?: boolean;
  pace: number;
  health: number;
  /** Seconds since dying, or -1 while alive. The dead have left the walking crowd. */
  dead: number;
  /** Whether the player killed them and has not been through their pockets yet. */
  purse?: boolean;
  /** Where they were going before a vehicle stood in the way. */
  resume?: Spot | null;
  /** Set for the few with something of their own to do. */
  odd?: Oddity | undefined;
  /** Set while they stand with a cigarette: seconds since it was lit. */
  smoke?: number | undefined;
}
const NEAR = 42;
/** People see from this far off that somebody has a gun, in metres, and nobody turns up within twice that. */
const WARY = 28;
/** Detour's DT_CROWD_OPTIMIZE_VIS checks for a straight route across adjacent navmesh polygons. */
const OPTIMIZE_VIS = 8;
/** No more than this many have a cigarette lit at once. */
export const SMOKERS = 4;
/** Seconds between two draws on a cigarette, and how long the hand takes over one. */
const DRAG = 7;
const PUFF = 2.2;
/** How far the hand is on its way to the mouth, from 0 to 1. */
const raised = (lit: number) => Math.max(0, Math.min(1, (PUFF / 2 - Math.abs((lit % DRAG) - PUFF / 2)) / 0.45));
/** Puts the cigarette out: whoever was frightened, hit or called away has other things to do. */
function stub(w: Walk) {
  if (w.smoke === undefined) return;
  w.smoke = undefined;
  w.person.drag = 0;
  w.still = 0;
}
/** People appear up to here, far beyond where they are drawn, so that a street ahead is busy before it comes into view. */
const FAR = PERSON_REACH + 60;
/** Someone who covers this much ground in one frame has not walked there: the street around them has to be filled anew. */
const ELSEWHERE = 30;

export class Crowd {
  readonly walks: Walk[] = [];
  /** Fires when the player's vehicle knocks someone over. */
  onBump: (w: Walk) => void = () => undefined;
  /** Fires when the player's vehicle runs somebody down hard enough to kill them. */
  onKill: (w: Walk) => void = () => undefined;
  /** Fires when somebody leaps for their life from your vehicle, or is knocked over and lives. */
  onCry: (w: Walk, hurt: boolean) => void = () => undefined;
  /** Fires whenever somebody is hurt. */
  onWound: (w: Walk, bleeds: boolean) => void = () => undefined;
  /** Places where the story happens, which nobody puts on a show at. */
  stages: readonly Spot[] = [];
  /** Where gunmen stand. Nobody comes near them, and whoever is there already runs. */
  armed: readonly Spot[] = [];
  smoke: readonly SmokeCloud[] = [];
  /** Set while somebody looks through a scope, when the far ones have to move too. */
  scoped = false;
  private readonly map: readonly Way[];
  private readonly corners: readonly SmokingSpot[];
  private readonly lighter = rng(11);
  private readonly r = rng(3);
  private timer = 0;
  private frame = 0;
  private shadow: CrowdAgent | null = null;
  private readonly ahead = new Vector3();
  private readonly last = new Vector3(1e6, 0, 0);
  /** Seconds left in which people may appear in view, because the view itself has only just appeared. */
  private settling = 0;

  constructor(
    private readonly flyweights: ReadonlyMap<string, CharacterFlyweight>,
    private readonly navigation: NavigationFacade,
    private readonly camera: PerspectiveCamera,
    private readonly max: number,
  ) {
    const placed = (list: readonly Spot[]) => list.flatMap((p) => navigation.stand(p) ?? []);
    this.map = ways([placed(CAMPUS), ...pavements().map(placed)], (a, b) => sensible(a, b) && navigation.reaches(a, b));
    this.corners = SMOKING.flatMap((s) => {
      const p = navigation.stand(s);
      return p && Math.hypot(p.x - s.x, p.z - s.z) < 0.8 ? [{ ...p, heading: s.heading }] : [];
    });
  }

  /** Whether a place is on screen and close enough for someone popping up there to be noticed. */
  private noticed(x: number, y: number, z: number) {
    // a scope shows people as far off as they ever are
    return noticed(this.camera, x, y, z, NEAR * 0.6, this.scoped ? Infinity : PERSON_REACH - 5);
  }
  /** Where the next person should come from. Mostly the street you are on and looking along, and not where others are. */
  private somewhere(focus: Vector3) {
    this.camera.getWorldDirection(this.ahead);
    const worth = (i: number) => {
      const { x, y, z } = this.map[i];
      const [dx, dz] = [x - focus.x, z - focus.z];
      const d = Math.hypot(dx, dz) || 1;
      if (d > FAR) return -9;
      const company = this.walks.filter(
        ({ person: { root } }) => Math.hypot(root.position.x - x, root.position.z - z) < 14,
      ).length;
      return ((dx * this.ahead.x + dz * this.ahead.z) / d) * 1.2 - Math.abs(y - focus.y) / 6 - d / FAR - company * 0.5;
    };
    const some = Array.from({ length: this.r.chance(0.75) ? 24 : 1 }, () => this.r.int(0, this.map.length - 1));
    return some.map((i) => [i, worth(i)]).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }
  private spawn(focus: Vector3) {
    const at = this.somewhere(focus);
    const { x, y, z, next } = this.map[at];
    const d = Math.hypot(x - focus.x, z - focus.z);
    if (
      d < NEAR * 0.5 ||
      d > FAR ||
      Math.abs(y - focus.y) > 24 ||
      !next.length ||
      (this.settling <= 0 && this.noticed(x, y, z))
    )
      return;
    const from = this.navigation.wander({ x, y, z }, 1.6, true);
    const pace = this.r.range(1.05, 1.55);
    const w = from && this.arrive(this.r, from, at, pace);
    if (!w) return;
    const out = new Set(this.walks.flatMap((o) => o.odd ?? []));
    w.odd = oddity(this.r(), this.r(), out);
    this.go(w);
  }
  /** Adds somebody at a place, unless it is taken. */
  private arrive(dice: typeof this.r, from: Spot, at: number, pace: number): Walk | null {
    if (this.gunman(from, WARY * 2)) return null;
    const flyweight = this.flyweights.get(dice.pick(CROWD));
    // two people in the same spot are shoved apart in a single frame, which looks like a jump
    if (this.walks.some(({ person: { root } }) => Math.hypot(root.position.x - from.x, root.position.z - from.z) < 1))
      return null;
    const agent = flyweight ? this.navigation.enter(from, pace, undefined, ON_FOOT) : null;
    if (!flyweight || !agent) return null;
    const person = new Person(flyweight);
    person.root.position.set(from.x, this.navigation.floor(from), from.z);
    const heading = dice.range(0, 6.28);
    const w: Walk = { person, agent, at, from: at, heading, still: 0, down: 0, scared: 0, pace, health: 60, dead: -1 };
    this.walks.push(w);
    return w;
  }
  /** Somebody thrown out of a vehicle gets up there and runs for it. */
  evict(at: Spot) {
    const from = this.navigation.stand(at);
    const near = (i: number) => Math.hypot(this.map[i].x - at.x, (this.map[i].y - at.y) * 4, this.map[i].z - at.z);
    const next = this.map.reduce((best, _, i) => (near(i) < near(best) ? i : best), 0);
    if (from) this.arrive(this.r, from, next, 1.3);
    this.scare(at.x, at.y, at.z, 12);
  }
  /** Has somebody stand and smoke by a bin or a wall not far off, while there are only a few doing it. */
  private lightUp(focus: Vector3) {
    const smokers = this.walks.filter((w) => w.smoke !== undefined);
    if (smokers.length >= SMOKERS) return;
    const free = this.corners.filter((s) => {
      const d = Math.hypot(s.x - focus.x, s.z - focus.z);
      if (d < NEAR * 0.5 || d > PERSON_REACH || Math.abs(s.y - focus.y) > 24) return false;
      if (this.stages.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 14)) return false;
      // two may share a bin, but the next few are further along
      return smokers.every(({ person: { root } }) => {
        const apart = Math.hypot(root.position.x - s.x, root.position.z - s.z);
        return apart < 2 || apart > 14;
      });
    });
    if (!free.length) return;
    const spot = this.lighter.pick(free);
    if (this.settling <= 0 && this.noticed(spot.x, spot.y, spot.z)) return;
    const near = (i: number) =>
      Math.hypot(this.map[i].x - spot.x, (this.map[i].y - spot.y) * 4, this.map[i].z - spot.z);
    const at = this.map.reduce((best, _, i) => (near(i) < near(best) ? i : best), 0);
    const w = this.arrive(this.lighter, spot, at, this.lighter.range(1.05, 1.55));
    if (!w) return;
    w.heading = spot.heading;
    w.still = Infinity;
    // not everybody draws at the same moment
    w.smoke = this.lighter.range(0, DRAG);
  }
  private remove(i: number) {
    const [w] = this.walks.splice(i, 1);
    if (w.dead < 0) this.navigation.leave(w.agent);
    w.person.dispose();
  }
  /** Shot, blown up or run down. @returns whether that killed them */
  wound(w: Walk, amount: number, bleeds = true): boolean {
    if (w.dead >= 0) return false;
    w.health -= amount;
    stub(w);
    const { x, y, z } = w.person.root.position;
    if (w.health <= 0) {
      w.dead = 0;
      w.person.play('fallA', 1.2, 0.05);
      this.navigation.leave(w.agent);
    }
    this.onWound(w, bleeds);
    if (w.scared <= 0 || w.dead === 0) this.scare(x, y, z, 40);
    return w.dead === 0;
  }
  /** Where anyone else on a stroll goes next: onto the nearest pavement first, and then along it. */
  round(p: Spot, beat: readonly [number, number] | null): { beat: [number, number]; to: Spot } {
    const away = (i: number) => Math.hypot(this.map[i].x - p.x, (this.map[i].y - p.y) * 4, this.map[i].z - p.z);
    const [from, at] = beat ?? [0, 0];
    const next = beat
      ? stroll(this.map, at, from, this.r())
      : this.map.reduce((best, _, i) => (away(i) < away(best) ? i : best), 0);
    return { beat: [beat ? at : next, next], to: this.map[next] };
  }
  /** Sets off for the next place along. */
  private go(w: Walk) {
    const to = stroll(this.map, w.at, w.from, this.r());
    w.from = w.at;
    w.at = to;
    const way = this.map[to];
    w.agent.requestMoveTarget(this.navigation.wander(way, 1.4, true) ?? way);
  }
  /** Smoke can hide a threat from a pedestrian, but they still hear a shot or a horn. */
  private hidden(p: Spot, threat: Spot) {
    return (
      this.smoke.length > 0 &&
      obscured({ x: p.x, y: p.y + 1.6, z: p.z }, { x: threat.x, y: threat.y + 1, z: threat.z }, this.smoke)
    );
  }
  private gunman(p: Spot, within: number, looking = false) {
    // Keep new arrivals away from fights even when smoke hides the gunmen.
    return this.armed.find(
      (a) => Math.hypot(a.x - p.x, a.z - p.z) < within && Math.abs(a.y - p.y) < 12 && (!looking || !this.hidden(p, a)),
    );
  }
  /** Everyone within earshot of a gunshot or crash runs the other way. */
  scare(x: number, y: number, z: number, radius: number) {
    for (const w of this.walks) {
      if (w.dead >= 0) continue;
      const p = w.agent.position();
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > radius || Math.abs(p.y - y) > 12) continue;
      this.flee(w, x, z);
    }
  }
  private flee(w: Walk, x: number, z: number) {
    const p = w.agent.position();
    stub(w);
    w.scared = 7 + this.r.range(0, 4);
    // whoever runs for their life runs straight across
    w.still = 0;
    const k = 26 / Math.max(Math.hypot(p.x - x, p.z - z), 1);
    w.resume = null;
    this.stray(w);
    const away =
      this.navigation.wander({ x: p.x + (p.x - x) * k, y: p.y, z: p.z + (p.z - z) * k }, 5) ??
      this.navigation.wander(p, 22);
    if (away) w.agent.requestMoveTarget(away);
  }

  /** Whoever is out on the road ahead of a horn makes for the nearest pavement, and waits there a moment. */
  honk(from: Vehicle) {
    const { x: fx, z: fz } = from.forward;
    for (const w of this.walks) {
      if (w.dead >= 0 || w.down > 0 || w.scared > 0 || (w.hurry ?? 0) > 0) continue;
      const p = w.agent.position();
      if (Math.abs(p.y - from.position.y) > 3 || !heard(p.x - from.position.x, p.z - from.position.z, fx, fz)) continue;
      const near = roadsNear(p.x, p.z, 12).find((n) => n.d < n.road.hw && Math.abs(n.y - p.y) < 3);
      if (!near) continue;
      const { road, i, side } = near;
      const [tx, tz] = [road.tx[i], road.tz[i]];
      // straight across to their side of the street, level with where they are
      const out = side * (road.hw + Math.max(road.walk * 0.55, 0.8)) - side * near.across;
      const kerb = this.navigation.stand({ x: p.x - tz * out, y: p.y, z: p.z + tx * out });
      if (!kerb) continue;
      w.hurry = 4;
      w.still = 0;
      w.resume = null;
      this.stray(w);
      w.agent.requestMoveTarget(kerb);
    }
  }

  /** Keeps a person out of every vehicle, and leads one whose way goes through one round its corners. */
  private clear(w: Walk, p: Spot, cars: readonly Vehicle[], dt: number) {
    let near = false;
    for (const c of cars) {
      const dx = p.x - c.position.x;
      const dz = p.z - c.position.z;
      if (Math.abs(c.position.y - p.y) > 3 || Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      near = true;
      const here = c.local(p);
      const open = (q: typeof here) => this.navigation.open(c.beside(q, p.y));
      const out = shove(here.along, here.across, c.speed, c.model.half, 0.4, dt, open);
      const there = w.agent.target();
      // at the corner it was making for, so on to the next one
      const rounded = w.resume && Math.hypot(p.x - there.x, p.z - there.z) < 0.5;
      if (!out && !rounded) continue;
      const goal = w.resume ?? { ...there };
      if (out) {
        const to = c.beside(out, p.y);
        w.agent.teleport(to);
        w.person.root.position.set(to.x, w.person.root.position.y, to.z);
        p = w.agent.position();
      }
      const corner = cornerRound(out ?? here, c.local(goal), c.model.half, open);
      const via = corner ? this.navigation.stand(c.beside(corner, p.y)) : null;
      // past the last corner too, or the zebra would lead them back under the bumper
      w.resume = goal;
      this.stray(w);
      w.agent.requestMoveTarget(via ?? goal);
    }
    if (!w.resume) return;
    // until they are there, or the vehicle is behind them or drove off while they were on their way round it
    const goal = w.resume;
    const there = w.agent.target();
    const arrived = Math.hypot(p.x - there.x, p.z - there.z) < 0.9;
    const onward = Math.hypot(goal.x - there.x, goal.z - there.z) < 0.9;
    if (near ? !arrived || !onward : !arrived && !onward) return;
    w.resume = null;
    this.stray(w);
    w.agent.requestMoveTarget(goal);
  }
  /** Only on the way round a vehicle may people step off the crossing, or the way would lead them back into it. */
  private stray(w: Walk) {
    w.agent.queryFilterType = w.resume || w.scared > 0 || w.claim ? ANYWHERE : ON_FOOT;
    // A turn along a zebra's polygon edge can steer the walker back under the
    // bumper. Take a visible shortcut to the next corner only during a detour.
    if (w.resume) w.agent.updateFlags |= OPTIMIZE_VIS;
    else w.agent.updateFlags &= ~OPTIMIZE_VIS;
  }

  update(dt: number, player: Vector3, cars: Iterable<Vehicle>, driven: Vehicle | null, storm: number) {
    this.frame += 1;
    this.timer -= dt;
    this.settling = this.last.distanceTo(player) > ELSEWHERE ? 0.5 : this.settling - dt;
    this.last.copy(player);
    if (this.timer < 0) {
      this.timer = 0.08;
      // over and above the passers-by, or a full street would leave no room for them
      this.lightUp(player);
      for (let i = 0; i < 10 && this.walks.length < this.max * (1 - storm * 0.7); i++) this.spawn(player);
    }
    this.shadow = this.navigation.shadow(this.shadow, player);
    this.navigation.update(dt);
    const near = Array.from(cars);
    const threats = near.filter((c) => Math.abs(c.speed) > 0.3);
    for (let i = this.walks.length - 1; i >= 0; i--) {
      const w = this.walks[i];
      if (w.dead >= 0) {
        this.rot(w, dt, player, i);
        continue;
      }
      const p = w.agent.position();
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (
        (d > FAR + 25 && !(this.scoped && this.noticed(p.x, p.y, p.z))) ||
        // Let someone knocked over finish getting up and running away, even out of shot.
        (w.down <= 0 &&
          !w.claim &&
          w.scared <= 0 &&
          d > NEAR &&
          !this.noticed(p.x, p.y, p.z) &&
          this.r.chance(dt * (Math.abs(p.y - player.y) > 6 ? 0.4 : 0.12)))
      ) {
        this.remove(i);
        continue;
      }
      this.step(w, dt, p, threats, driven, storm, i);
      // somebody step() has just killed has left the walking crowd
      if (w.dead < 0) this.clear(w, p, near, dt);
    }
  }

  /** One beat of an odd one's routine. */
  private perform(w: Walk, p: Spot) {
    const kind = w.odd ?? 'jogger';
    const beat = Math.floor(w.still / BEAT);
    const moves = ROUTINES[kind];
    const [clip, speed] = moves[beat % moves.length];
    w.person.play(clip, speed, 0.3);
    // the dancer spins, the tourist finds something new every time, and the prophet addresses the traffic
    if (kind === 'dancer') w.heading = w.still * 2.2;
    if (kind === 'tourist') w.heading = beat * 2.4;
    if (kind === 'prophet') {
      const off = (a: number) =>
        Math.min(99, ...roadsNear(p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3, 14).map((n) => n.d));
      w.heading = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).reduce((a, b) => (off(b) < off(a) ? b : a));
    }
    w.person.root.rotation.y = w.heading;
  }

  /** The dead lie where they fell until nobody is looking. */
  private rot(w: Walk, dt: number, player: Vector3, i: number) {
    w.dead += dt;
    const { x, y, z } = w.person.root.position;
    const d = Math.hypot(x - player.x, z - player.z);
    const lost = d > FAR + 25 && !(this.scoped && this.noticed(x, y, z));
    if (lost || (w.dead > 30 && d > 25 && !this.noticed(x, y, z))) this.remove(i);
    else if (this.scoped || d < PERSON_REACH + 5) w.person.update(dt);
  }

  private step(
    w: Walk,
    dt: number,
    p: Spot,
    threats: readonly Vehicle[],
    driven: Vehicle | null,
    storm: number,
    i: number,
  ) {
    w.down -= dt;
    w.scared -= dt;
    w.hurry = Math.max(0, (w.hurry ?? 0) - dt);
    for (const c of threats) {
      const dx = p.x - c.position.x;
      const dz = p.z - c.position.z;
      if (Math.abs(c.position.y - p.y) > 3) continue;
      const along = dx * c.forward.x + dz * c.forward.z;
      const across = dx * c.forward.z - dz * c.forward.x;
      // whoever means to be hit does not get out of the way, and only your own real speed makes it real
      if (w.claim && (c !== driven || Math.abs(c.speed) <= DEADLY)) continue;
      // the player's vehicle is noticed from further off than one that keeps to its lane, but nobody expects a cow
      const met = meet(along, across, c.speed, c.model.half, c === driven ? (c.cow ? 2 : 9) : undefined);
      // traffic keeps to its lane and never knocks anyone down
      const struck = met === 'hit' && (c.simulated || c === driven);
      if (struck && Math.abs(c.speed) > DEADLY) {
        this.wound(w, Infinity);
        if (c === driven) this.onKill(w);
        return;
      }
      // on the ground already, and in no state to jump
      if (w.down > 0) continue;
      if (struck) {
        w.down = 4.6;
        w.person.play('fallA', 1.2, 0.05);
        // whoever saw it runs, and so does the victim once back up
        this.scare(c.position.x, c.position.y, c.position.z, 12);
        this.onCry(w, true);
        if (c === driven) this.onBump(w);
      } else if (!w.stunned && met && w.scared < 1.5 && !this.hidden(p, c.position)) {
        // jump sideways, out of the car's path
        if (c === driven && dreads(across, c.speed, c.model.half)) this.onCry(w, false);
        stub(w);
        w.scared = 2.4;
        w.agent.queryFilterType = ANYWHERE;
        w.still = 0;
        const side = Math.sign(across) || 1;
        const safe = this.navigation.wander(
          { x: p.x + c.forward.z * side * 6, y: p.y, z: p.z - c.forward.x * side * 6 },
          2,
        );
        if (safe) w.agent.requestMoveTarget(safe);
      }
    }
    if (w.stunned && w.down <= 0) {
      w.person.play('crouch', 1, 0.1);
      w.person.update(dt);
      return;
    }
    const gunman = w.scared <= 0 && w.down <= 0 && this.gunman(p, WARY, true);
    if (gunman) this.flee(w, gunman.x, gunman.z);
    // staging an accident needs them to walk
    if (w.claim) stub(w);
    const goal = this.map[w.at];
    // the fright is over: off the road again, the way anyone would go
    if (w.scared <= 0 && !w.claim && !w.resume && w.agent.queryFilterType === ANYWHERE) {
      w.agent.queryFilterType = ON_FOOT;
      if (w.still <= 0) this.go(w);
    }
    const there = w.agent.target();
    const arrived = Math.hypot(p.x - there.x, p.z - there.z) < 0.9;
    if (w.still > 0) {
      w.still -= dt;
      if (w.still <= 0) this.go(w);
    } else if (arrived && !w.resume && w.scared <= 0 && !w.hurry && !w.claim) {
      // most people walk straight on; some stop first, and the odd ones whatever the weather
      const show = w.odd && w.odd !== 'jogger' && !this.stages.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 14);
      if (goal && this.r.chance(show ? 0.8 : 0.3 * (1 - storm))) {
        w.still = this.r.range(4, 13);
        w.agent.resetMoveTarget();
      } else this.go(w);
    }
    const running = w.scared > 0;
    // a jogger will not be overtaken
    const racing = w.odd === 'jogger' && threats.some((c) => Math.hypot(c.position.x - p.x, c.position.z - p.z) < 18);
    const stride = racing ? 6.5 : w.odd === 'jogger' ? 3.2 : w.pace + storm * 1.5;
    w.agent.maxSpeed = w.down > 0 || w.still > 0 ? 0.01 : running ? 5.2 : w.claim ? 4 : w.hurry ? 3.4 : stride;
    const v = w.agent.velocity();
    const speed = Math.hypot(v.x, v.z);
    if (speed > 0.25) w.heading += wrapPi(Math.atan2(v.x, v.z) - w.heading) * Math.min(1, dt * 6);
    const { root } = w.person;
    this.navigation.walk(w.person, p, dt);
    root.rotation.y = w.heading;
    if (w.down > 0 && w.down < 1.6) w.person.play('rise', 1, 0.1);
    if (w.down <= 0) {
      if (w.smoke !== undefined) {
        w.smoke += dt;
        w.person.drag = raised(w.smoke);
        w.person.play('idle', 1, 0.3);
      } else if (w.still > 0 && w.odd && w.odd !== 'jogger') this.perform(w, p);
      else if (w.still > 0) w.person.play(w.person.flyweight.female ? 'talkF' : i % 2 ? 'phone' : 'look', 1, 0.3);
      else w.person.move(speed);
    }
    const from = root.position.distanceTo(this.camera.position);
    // beyond their reach nobody is drawn; they take up a pose just before they come into it
    if (from < 45 || ((this.scoped || from < PERSON_REACH + 5) && i % 3 === this.frame % 3))
      w.person.update(from < 45 ? dt : dt * 3);
  }
}
