/** 碰瓷, played out on the street. What each choice leads to is in `logic/accident`. */
import { Vector3 } from 'three/webgpu';

import { blank, m, money } from '../i18n';
import { CLAIM, type Claim, COMPENSATION, due, waited } from '../logic/accident';
import { DEADLY } from '../logic/collision';
import { heatLevel } from '../logic/heat';
import type { Text } from '../logic/mission-machine';
import { HeatState, notify, world } from '../state/observable-traits';
import { spend } from '../state/purse';
import { useStore } from '../state/settings';
import type { InputAdapter } from '../systems/input/input-adapter';
import type { Walk } from '../systems/navigation/crowd';
import { JUNCTIONS } from '../world/streets/junctions';
import type { Game } from './game';

type Intent = ReturnType<InputAdapter['read']>;

export class Accidents {
  /** Whoever is stepping out or lying there, and what they are up to. No claim until they are down. */
  current: { walk: Walk; claim: Claim | null; seconds: number } | null = null;
  /** Seconds of driving since the last one. */
  rested = 0;
  private readonly last = new Vector3();

  constructor(private readonly game: Game) {}

  update(dt: number, intent: Intent) {
    const { player } = this.game;
    // a lift, a train or a fresh start: whatever it was is far behind
    if (this.last.distanceTo(player.position) > 40) this.drop();
    this.last.copy(player.position);
    const v = player.vehicle;
    // A tram passenger cannot swerve, stop the service or pay at the window, so nobody steps out in front of one.
    if (v?.kind === 'tram') {
      this.drop();
      this.rested = 0;
      return;
    }
    if (v && Math.abs(v.speed) > 1) this.rested += dt;
    const { current } = this;
    if (!current) {
      this.look(dt);
      return;
    }
    const { walk } = current;
    // shot at, blown up or really run over: that is another matter altogether
    if (walk.dead >= 0 || walk.scared > 0) this.drop();
    else if (current.claim) this.lie(dt, intent, current.claim);
    else this.approach(dt);
  }

  /** Picks an ordinary passer-by near the spot the vehicle is about to reach. */
  private look(dt: number) {
    const { director, jobs, player, police, crowd } = this.game;
    const v = player.vehicle;
    if (!v) return;
    const step = director.step?.kind;
    const moment = {
      rested: this.rested,
      speed: v.speed,
      junction: JUNCTIONS.some(
        (j) => Math.hypot(j.x - v.position.x, j.z - v.position.z) < j.r + 10 && Math.abs(j.y - v.position.y) < 4,
      ),
      level: heatLevel(world.get(HeatState)?.points ?? 0),
      busy: step === 'chase' || step === 'rings' || jobs.running !== null || police.units.length > 0,
    };
    if (!due(moment, dt, Math.random())) return;
    const reach = v.model.half[2] + v.speed * 1.2 + 5;
    const [x, z] = [v.position.x + v.forward.x * reach, v.position.z + v.forward.z * reach];
    const walk = crowd.walks.find((w) => {
      const at = w.person.root.position;
      return (
        !w.odd &&
        w.dead < 0 &&
        w.down <= 0 &&
        w.scared <= 0 &&
        Math.abs(at.y - v.position.y) < 2 &&
        Math.hypot(at.x - x, at.z - z) < 7
      );
    });
    if (walk) this.stepOut(walk, x, z);
  }

  stepOut(walk: Walk, x: number, z: number) {
    walk.claim = true;
    walk.still = 0;
    walk.resume = null;
    walk.agent.queryFilterType = 0;
    walk.agent.requestMoveTarget({ x, y: walk.agent.position().y, z });
    this.current = { walk, claim: null, seconds: 0 };
    this.rested = 0;
  }

  /** Down they go well before the bumper gets there: any closer, and the bonnet would hide them from the driver. */
  private approach(dt: number) {
    const { current } = this;
    const v = this.game.player.vehicle;
    if (!current || !v) {
      this.drop();
      return;
    }
    current.seconds += dt;
    const at = current.walk.person.root.position;
    const [dx, dz] = [at.x - v.position.x, at.z - v.position.z];
    const along = (dx * v.forward.x + dz * v.forward.z) * (v.speed < -0.5 ? -1 : 1);
    const across = Math.abs(dx * v.forward.z - dz * v.forward.x);
    const near = along > 0 && along < v.model.half[2] + 4 + Math.abs(v.speed) * 0.5 && across < v.model.half[0] + 1;
    // too fast to fake anything: the crowd deals with that as with anyone else
    if (near && Math.abs(v.speed) <= DEADLY) {
      current.claim = CLAIM;
      current.walk.down = Infinity;
      current.walk.agent.resetMoveTarget();
      current.walk.person.play('fallA', 1.2, 0.05);
      notify(m.claim_title, () => m.claim_body({ sum: money(COMPENSATION) }), 'bad');
    } else if (current.seconds > 4 || along < -v.model.half[2]) this.drop();
  }

  private lie(dt: number, intent: Intent, claim: Claim) {
    if (intent.pressed.enter && this.reachable()) {
      if (useStore.getState().save.cash >= COMPENSATION) {
        intent.pressed.enter = false;
        spend(COMPENSATION, 'claim');
        this.end('paid');
        return;
      }
      notify(m.claim_title, m.claim_poor, 'bad');
    }
    const { player } = this.game;
    const distance = player.position.distanceTo(this.current?.walk.person.root.position ?? player.position);
    const next = waited(claim, dt, intent.pressed.horn && player.vehicle !== null, distance);
    if (next.end) this.end(next.end);
    else if (this.current) this.current.claim = next.claim;
  }

  /** The one place where an accident is settled, one way or another. */
  private end(how: 'paid' | 'quit' | 'reported') {
    if (how === 'reported') this.game.crime('claim');
    const [title, body] = {
      paid: [m.claim_paid, blank],
      quit: [m.claim_quit, blank],
      reported: [m.claim_reported, m.claim_reported_body],
    }[how];
    notify(title, body, how === 'reported' ? 'bad' : 'info');
    this.drop();
  }

  /** Close enough to hand it over: on foot beside them, or stopped with them at the window. */
  private reachable() {
    const { player } = this.game;
    const at = this.current?.claim && this.current.walk.person.root.position;
    if (!at) return false;
    const v = player.vehicle;
    const far = player.position.distanceTo(at);
    return v ? Math.abs(v.speed) < 0.5 && far < v.model.half[2] + 9 : far < 2.5;
  }

  /** What the key on screen would do about it, or null. */
  prompt(): Text | null {
    const poor = useStore.getState().save.cash < COMPENSATION;
    return this.reachable() && !poor ? () => m.claim_pay({ sum: money(COMPENSATION) }) : null;
  }

  /** Lets them get up and be on their way. */
  drop() {
    const walk = this.current?.walk;
    this.current = null;
    if (!walk) return;
    walk.claim = false;
    if (walk.down > 0) walk.down = 1.5;
  }
}
