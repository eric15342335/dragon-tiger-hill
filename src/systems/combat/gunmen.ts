/**
 * Armed members of Max Hung's gang, most of them lent to Sung. They spread out, trade fire, back into cover to reload, and
 * press in when you hide.
 */
import type { CrowdAgent } from 'recast-navigation';
import { type Material, type Scene, Vector3 } from 'three/webgpu';

import type { Firearm } from '../../actors/people/firearm-factory';
import { type CharacterFlyweight, Person } from '../../actors/people/person';
import { rng } from '../../core/rng';
import { type Gun, GUNS, KICK } from '../../logic/arms';
import type { Boss } from '../../logic/economy';
import { damp, wrapPi } from '../../logic/math';
import type { NavigationFacade, Spot } from '../navigation/navigation-facade';
import type { Ballistics, Fighter, Mark, Shot } from './ballistics';

export interface Gunman extends Fighter {
  person: Person;
  agent: CrowdAgent;
  gun: Gun;
  health: number;
  most: number;
  heading: number;
  /** Whether they have you in view now, which is also whether no wall or smoke is between you. */
  sighted: boolean;
  /** Seconds until they look for you again. */
  glance: number;
  /** Seconds until the next shot. */
  wait: number;
  /** Shots left in this burst. */
  burst: number;
  plan: 'press' | 'hide' | 'hold';
  /** Seconds until the plan is looked at again. */
  think: number;
  /** Seconds since going down, or -1 while still on their feet. */
  down: number;
  looted: boolean;
  /** Which boss this is, or null for one of the men. */
  boss: Boss | null;
  /** Crouching behind something, which makes a smaller target. */
  low: boolean;
  /** How much better than the usual man he shoots. */
  aim: number;
}
const THUGS = ['p2', 'p4', 'p6', 'p8'];
/** How much each boss takes. */
export const BOSSES: Record<Boss, number> = { sung: 420, wat: 600 };
const EYES = 1.55;
/** Seconds between two looks at whether you are in view. */
const GLANCE = 0.1;
/** Metres beyond which a crew stays where it is, or it would follow you all over town. */
const BEAT = 100;

export class Gunmen {
  readonly list: Gunman[] = [];
  onShot: (s: Shot) => void = () => undefined;
  /** Whom they fight besides the player. */
  foes: () => readonly Mark[] = () => [];
  /** A boss has gone down. */
  onFall: (who: Boss, g: Gunman) => void = () => undefined;
  /** Whether the player would see someone there vanish. */
  watched: (at: Vector3) => boolean = () => false;
  private readonly r = rng(66);

  constructor(
    private readonly scene: Scene,
    private readonly ballistics: Ballistics,
    private readonly flyweights: ReadonlyMap<string, CharacterFlyweight>,
    private readonly navigation: NavigationFacade,
    private readonly guns: ReadonlyMap<Gun, Firearm>,
    private readonly material: Material,
  ) {}

  get standing() {
    return this.list.filter((g) => g.down < 0);
  }

  /** Posts a crew around a place. The boss, if there is one, brings a better gun and takes far more stopping. */
  post(
    at: Spot,
    count: number,
    radius: number,
    armed: readonly Gun[],
    boss: boolean,
    who: Boss = 'sung',
    posts: readonly Spot[] = [],
    aim = 1,
  ) {
    for (let i = 0; i < count; i++) {
      const lead = boss && i === 0;
      const flyweight = this.flyweights.get(lead ? who : THUGS[i % THUGS.length]);
      const spot = posts.at(i) ?? this.navigation.wander(at, radius) ?? this.navigation.rescue(at);
      const agent = flyweight && spot ? this.navigation.enter(spot, 3.4, 0.36) : null;
      if (!flyweight || !agent) continue;
      const person = new Person(
        lead ? flyweight : (this.flyweights.get(`${THUGS[i % THUGS.length]}-crew`) ?? flyweight),
      );
      const gun = lead ? 'rifle' : armed[i % armed.length];
      if (lead) person.root.name = who;
      person.hold(this.guns.get(gun) ?? null, this.material);
      const { x, y, z } = agent.position();
      person.root.position.set(x, this.navigation.floor({ x, y, z }), z);
      this.scene.add(person.root);
      const health = lead ? BOSSES[who] : 100;
      this.list.push({
        person,
        agent,
        gun,
        health,
        most: health,
        heading: this.r.range(0, 6.28),
        mark: { position: person.root.position, speed: 0, vehicle: null },
        foe: null,
        look: this.r.range(0, 0.3),
        seen: 0,
        sighted: false,
        glance: (this.list.length % 6) / 60,
        wait: this.r.range(0.8, 2),
        burst: 0,
        plan: 'hold',
        think: this.r.range(0, 1),
        down: -1,
        looted: false,
        boss: lead ? who : null,
        low: false,
        aim,
      });
    }
  }
  /** @returns whether this was the shot that put them down */
  wound(g: Gunman, amount: number): boolean {
    if (g.down >= 0) return false;
    g.health -= amount;
    g.think = Math.min(g.think, 0.2);
    // being hit spoils their aim
    if (!g.boss) g.wait = Math.max(g.wait, 0.35);
    if (g.health > 0) return false;
    g.down = 0;
    g.person.aim = 0;
    g.person.play(this.r.chance(0.5) ? 'fallA' : 'fallB', 1, 0.08);
    this.navigation.leave(g.agent);
    if (g.boss) this.onFall(g.boss, g);
    return true;
  }
  /** Whoever a kick would hit: the closest in reach. */
  kickable(from: Vector3): Gunman | undefined {
    const away = (g: Gunman) => g.person.root.position.distanceTo(from);
    // and not through a wall or a van
    const open = ({ person: { root } }: Gunman) =>
      this.ballistics.clear(
        root.position.clone().setY(root.position.y + 1.6),
        from.clone().setY(from.y + 1),
        0.3,
        null,
      );
    return this.standing
      .filter((o) => away(o) <= KICK.reach && open(o))
      .toSorted((a, b) => away(a) - away(b))
      .at(0);
  }
  clear() {
    for (const g of this.list) {
      if (g.down < 0) this.navigation.leave(g.agent);
      g.person.dispose();
    }
    this.list.length = 0;
  }

  private sees(g: Gunman, mark: Mark) {
    const eye = g.person.root.position.clone();
    eye.y += EYES;
    return eye.distanceTo(mark.position) < 75 && this.ballistics.seen(eye, mark).length > 0;
  }
  /** Tries a handful of nearby spots and keeps the one that suits the plan best. */
  private reposition(g: Gunman, mark: Mark) {
    const p = g.agent.position();
    let best: Spot | null = null;
    let top = -Infinity;
    for (let i = 0; i < 7; i++) {
      const q = this.navigation.wander(p, g.plan === 'press' ? 11 : 8);
      if (!q) continue;
      const d = mark.position.distanceTo(q);
      const open = this.ballistics.seen(new Vector3(q.x, q.y + 1.2, q.z), mark).length > 1;
      const range = -Math.abs(d - (g.gun === 'shotgun' ? 8 : 15)) * 0.08;
      const crowded = this.standing.some(
        (o) => o !== g && Math.hypot(o.agent.position().x - q.x, o.agent.position().z - q.z) < 2.4,
      );
      const score = range + (open ? 1 : 0) * (g.plan === 'hide' ? -2 : 1.6) - (crowded ? 1.5 : 0);
      if (score > top) {
        top = score;
        best = q;
      }
    }
    if (best) g.agent.requestMoveTarget(best);
  }

  update(dt: number, you: Mark, eye: Vector3) {
    const foes = this.foes();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      if (g.down >= 0) {
        g.down += dt;
        g.person.update(dt);
        const at = g.person.root.position;
        if (g.down > 40 && at.distanceTo(eye) > 30 && !this.watched(at)) {
          g.person.dispose();
          this.list.splice(i, 1);
        }
        continue;
      }
      if (g.stunned) {
        g.person.play('crouch', 1, 0.1);
        g.person.update(dt);
      } else this.step(g, dt, you, foes);
    }
  }
  private step(g: Gunman, dt: number, you: Mark, foes: readonly Mark[]) {
    const p = g.agent.position();
    const { root } = g.person;
    this.navigation.walk(g.person, p, dt);
    g.glance -= dt;
    if (g.glance <= 0) {
      g.glance = GLANCE;
      g.sighted = this.sees(g, you);
    }
    const eye = root.position.clone().setY(root.position.y + EYES);
    const foe = this.ballistics.seek(g, eye, foes, g.sighted ? you : null, dt);
    const mark = foe ?? you;
    const sees = foe !== null || g.sighted;
    g.seen = sees ? g.seen + dt : Math.max(0, g.seen - dt);
    g.think -= dt;
    if (g.think <= 0) {
      const hurt = g.health < g.most * 0.45;
      g.plan = !sees ? 'press' : hurt && this.r.chance(0.6) ? 'hide' : this.r.chance(0.35) ? 'hide' : 'hold';
      g.think = this.r.range(1.6, 3.4);
      if (mark.position.distanceTo(p) < BEAT) this.reposition(g, mark);
    }
    const v = g.agent.velocity();
    const speed = Math.hypot(v.x, v.z);
    g.mark.speed = speed;
    const [dx, dz] = [mark.position.x - p.x, mark.position.z - p.z];
    const face = sees || speed < 0.4 ? Math.atan2(dx, dz) : Math.atan2(v.x, v.z);
    g.heading += wrapPi(face - g.heading) * Math.min(1, dt * 8);
    root.rotation.y = g.heading;
    g.agent.maxSpeed = sees && g.plan === 'hold' ? 1.7 : g.boss ? 3.9 : 3.4;
    const distance = Math.hypot(dx, dz);
    g.person.aim = damp(g.person.aim, sees ? 1 : 0.35, 9, dt);
    g.person.pitch = damp(g.person.pitch, sees ? Math.atan2(mark.position.y - p.y, distance) : 0, 9, dt);
    const low = g.plan === 'hide' && speed < 0.4;
    if (low) g.person.play('crouch', 1, 0.25);
    else g.person.move(speed, wrapPi(Math.atan2(v.x, v.z) - g.heading));
    g.low = low;
    g.person.update(dt);
    this.fire(g, dt, mark, sees, distance);
  }
  private fire(g: Gunman, dt: number, mark: Mark, sees: boolean, distance: number) {
    g.wait -= dt;
    if (!sees || g.low || g.seen < 0.45 || g.wait > 0 || distance > GUNS[g.gun].range) return;
    if (g.burst <= 0) g.burst = g.gun === 'pistol' ? this.r.int(1, 3) : g.gun === 'shotgun' ? 1 : this.r.int(3, 6);
    const skill = ((g.boss ? 0.65 : 0.43) * g.aim) / (GUNS[g.gun].auto ? 1.7 : 1);
    const shot = this.ballistics.fire(
      g.person,
      mark,
      { gun: g.gun, seconds: g.seen, skill, mates: this.standing },
      this.r,
    );
    if (!shot) {
      g.wait = 0.25;
      return;
    }
    g.burst -= 1;
    g.wait = g.burst > 0 ? Math.max(GUNS[g.gun].interval, 0.13) : this.r.range(1.2, 2.6);
    this.onShot(shot);
  }
}
