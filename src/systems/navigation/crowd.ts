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
import { meet } from '../../logic/collision';
import { damp, wrapPi } from '../../logic/math';
import { stroll, type Way, ways } from '../../logic/stroll';
import { KERB, ROADS, roadsNear } from '../../world/layout';
import type { NavigationFacade, Spot } from './navigation-facade';

/** Places on campus worth walking to. Streets are added from the road survey. */
const CAMPUS: readonly Spot[] = [
  [62, 55, -34],
  [80, 55, -38],
  [98, 55, -34],
  [116, 55, -38],
  [134, 55, -34],
  [98, 55, -24],
  [79, 55, -19],
  [117, 55, -19],
  [79, 55, -9],
  [117, 55, -9],
  [69, 55, -9],
  [127, 55, -9],
  [79, 55, 4],
  [117, 55, 4],
  [79, 55, 15],
  [117, 55, 15],
  [154, 55, -20],
  [154, 55, 4],
  [154, 55, 28],
  [130, 55, 42],
  [98, 55, 42],
  [66, 55, 42],
  [40, 56, 40],
  [10, 56, 44],
  [-20, 56, 36],
  [-50, 56, 44],
  [-80, 56, 37],
  [-110, 56, 44],
  [-140, 56, 40],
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
  [-55, 162, 372],
  [-35, 162, 380],
  [-65, 162, 384],
].map(([x, y, z]) => ({ x, y, z }));

const pavements = (): Spot[][] =>
  ROADS.filter((r) => r.walk > 1.8 && !r.elevated).flatMap((r) =>
    [-1, 1].map((side) =>
      Array.from({ length: Math.floor((r.n - 8) / 10) }, (_, q) => {
        const i = 4 + q * 10;
        const o = side * (r.hw + r.walk * 0.55);
        return { x: r.x[i] - r.tz[i] * o, y: r.y[i] + KERB, z: r.z[i] + r.tx[i] * o };
      }).filter((p) => roadsNear(p.x, p.z, 12).every((n) => n.road.id === r.id || n.d > n.road.hw + 0.6)),
    ),
  );

interface Walk {
  person: Person;
  agent: CrowdAgent;
  at: number;
  from: number;
  heading: number;
  /** Seconds left standing about. */
  still: number;
  down: number;
  scared: number;
  pace: number;
}
const NEAR = 42;
/** People appear up to here, far beyond where they are drawn, so that a street ahead is busy before it comes into view. */
const FAR = PERSON_REACH + 60;
/** Someone who covers this much ground in one frame has not walked there: the street around them has to be filled anew. */
const ELSEWHERE = 30;

export class Crowd {
  readonly walks: Walk[] = [];
  /** Fires when the player's vehicle knocks someone over. */
  onBump: () => void = () => undefined;
  private readonly map: readonly Way[];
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
    this.map = ways([placed(CAMPUS), ...pavements().map(placed)], (a, b) => navigation.reaches(a, b));
  }

  /** Whether a place is on screen and close enough for someone popping up there to be noticed. */
  private noticed(x: number, y: number, z: number) {
    return noticed(this.camera, x, y, z, NEAR * 0.6, PERSON_REACH - 5);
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
    const flyweight = this.flyweights.get(this.r.pick(CROWD));
    const from = this.navigation.wander({ x, y, z }, 1.6);
    const pace = this.r.range(1.05, 1.55);
    // two people in the same spot are shoved apart in a single frame, which looks like a jump
    if (!from || this.walks.some((w) => Math.hypot(w.agent.position().x - from.x, w.agent.position().z - from.z) < 1))
      return;
    const agent = flyweight ? this.navigation.enter(from, pace) : null;
    if (!flyweight || !agent) return;
    const person = new Person(flyweight);
    person.root.position.set(from.x, this.navigation.floor(from), from.z);
    const w: Walk = { person, agent, at, from: at, heading: this.r.range(0, 6.28), still: 0, down: 0, scared: 0, pace };
    this.walks.push(w);
    this.go(w);
  }
  private remove(i: number) {
    const [w] = this.walks.splice(i, 1);
    this.navigation.leave(w.agent);
    w.person.dispose();
  }
  /** Sets off for the next place along. */
  private go(w: Walk) {
    const to = stroll(this.map, w.at, w.from, this.r());
    w.from = w.at;
    w.at = to;
    const way = this.map[to];
    w.agent.requestMoveTarget(this.navigation.wander(way, 1.4) ?? way);
  }
  /** Everyone within earshot of a gunshot or crash runs the other way. */
  scare(x: number, y: number, z: number, radius: number) {
    for (const w of this.walks) {
      const p = w.agent.position();
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > radius || Math.abs(p.y - y) > 12) continue;
      w.scared = 7 + this.r.range(0, 4);
      w.still = 0;
      const k = 26 / Math.max(d, 1);
      const away =
        this.navigation.wander({ x: p.x + (p.x - x) * k, y: p.y, z: p.z + (p.z - z) * k }, 5) ??
        this.navigation.wander(p, 22);
      if (away) w.agent.requestMoveTarget(away);
    }
  }

  update(dt: number, player: Vector3, cars: Iterable<Vehicle>, driven: Vehicle | null, storm: number) {
    this.frame += 1;
    this.timer -= dt;
    this.settling = this.last.distanceTo(player) > ELSEWHERE ? 0.5 : this.settling - dt;
    this.last.copy(player);
    if (this.timer < 0) {
      this.timer = 0.08;
      for (let i = 0; i < 10 && this.walks.length < this.max * (1 - storm * 0.7); i++) this.spawn(player);
    }
    this.shadow = this.navigation.shadow(this.shadow, player);
    this.navigation.update(dt);
    const threats = Array.from(cars).filter((c) => Math.abs(c.speed) > 0.3 && (c.simulated || c === driven));
    for (let i = this.walks.length - 1; i >= 0; i--) {
      const w = this.walks[i];
      const p = w.agent.position();
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (
        d > FAR + 25 ||
        // Let someone knocked over finish getting up and running away, even out of shot.
        (w.down <= 0 &&
          w.scared <= 0 &&
          d > NEAR &&
          !this.noticed(p.x, p.y, p.z) &&
          this.r.chance(dt * (Math.abs(p.y - player.y) > 6 ? 0.4 : 0.12)))
      ) {
        this.remove(i);
        continue;
      }
      this.step(w, dt, p, threats, driven, storm, i);
    }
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
    for (const c of threats) {
      const [dx, dz] = [p.x - c.position.x, p.z - c.position.z];
      if (Math.abs(c.position.y - p.y) > 3) continue;
      const along = dx * c.forward.x + dz * c.forward.z;
      const across = dx * c.forward.z - dz * c.forward.x;
      const met = w.down <= 0 ? meet(along, across, c.speed, c.model.half) : null;
      if (met === 'hit') {
        w.down = 4.6;
        w.person.play('fallA', 1.2, 0.05);
        // whoever saw it runs, and so does the victim once back up
        this.scare(c.position.x, c.position.y, c.position.z, 12);
        if (c === driven) this.onBump();
      } else if (met && w.scared < 1.5) {
        // jump sideways, out of the car's path
        w.scared = 2.4;
        w.still = 0;
        const side = Math.sign(across) || 1;
        const safe = this.navigation.wander(
          { x: p.x + c.forward.z * side * 6, y: p.y, z: p.z - c.forward.x * side * 6 },
          2,
        );
        if (safe) w.agent.requestMoveTarget(safe);
      }
    }
    const goal = this.map[w.at];
    const there = w.agent.target();
    const arrived = Math.hypot(p.x - there.x, p.z - there.z) < 0.9;
    if (w.still > 0) {
      w.still -= dt;
      if (w.still <= 0) this.go(w);
    } else if (arrived && w.scared <= 0) {
      // most people walk straight on; some stop first
      if (goal && this.r.chance(0.3 * (1 - storm))) {
        w.still = this.r.range(4, 13);
        w.agent.resetMoveTarget();
      } else this.go(w);
    }
    const running = w.scared > 0;
    w.agent.maxSpeed = w.down > 0 || w.still > 0 ? 0.01 : running ? 5.2 : w.pace + storm * 1.5;
    const v = w.agent.velocity();
    const speed = Math.hypot(v.x, v.z);
    if (speed > 0.25) w.heading += wrapPi(Math.atan2(v.x, v.z) - w.heading) * Math.min(1, dt * 6);
    const { root } = w.person;
    const floor = this.navigation.footing(w.person, p).y;
    root.position.set(p.x, damp(root.position.y || floor, floor, 14, dt), p.z);
    root.rotation.y = w.heading;
    if (w.down > 0 && w.down < 1.6) w.person.play('rise', 1, 0.1);
    if (w.down <= 0) {
      if (w.still > 0) w.person.play(w.person.flyweight.female ? 'talkF' : i % 2 ? 'phone' : 'look', 1, 0.3);
      else w.person.move(speed);
    }
    const from = root.position.distanceTo(this.camera.position);
    // beyond their reach nobody is drawn; they take up a pose just before they come into it
    if (from < 45 || (from < PERSON_REACH + 5 && i % 3 === this.frame % 3)) w.person.update(from < 45 ? dt : dt * 3);
  }
}
