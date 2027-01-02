/** The player's side of a gunfight: aiming, shooting, what each shot meets, and what it does there. */
import { type Material, type PerspectiveCamera, Vector3 } from 'three/webgpu';

import {
  createCanister,
  createClayPot,
  createGrenade,
  createUmbrella,
  type Firearm,
} from '../../actors/people/firearm-factory';
import type { Person } from '../../actors/people/person';
import type { Player } from '../../actors/people/player';
import type { Traffic } from '../../actors/vehicles/traffic';
import type { Vehicle } from '../../actors/vehicles/vehicle';
import type { VehicleRegistry } from '../../actors/vehicles/vehicle-registry';
import { noticed } from '../../core/rendering/detail';
import { U } from '../../core/rendering/shared-uniforms';
import {
  ammoFor,
  type Arms,
  blastHuman,
  blastVehicle,
  damage,
  type Gun,
  fallBack,
  GRAZE,
  GUNS,
  type Held,
  isThrowable,
  lean,
  lob,
  ORDER,
  pull,
  recoil,
  reload,
  rounds,
  RPG,
  settle,
  spread,
  strike,
  swap,
  take,
  THROW,
  THROWABLES,
  type Throwable,
  UMBRELLA,
  UNARMED,
} from '../../logic/arms';
import { MOLOTOV, molotovDamage, smothered } from '../../logic/fire';
import type { Crime } from '../../logic/heat';
import { damp } from '../../logic/math';
import type { Blow } from '../../logic/records';
import { ENEMIES, type Side } from '../../logic/sides';
import { announce } from '../../state/events';
import { unchanged, Vitals, Weapon, world as state } from '../../state/observable-traits';
import type { InputAdapter, Intent } from '../input/input-adapter';
import type { Crowd, Walk } from '../navigation/crowd';
import type { Cue, AudioFacade } from '../presentation/audio-facade';
import type { CameraRig } from '../presentation/camera';
import type { Effects } from '../presentation/effects';
import type { Gore } from '../presentation/gore';
import { type Ballistics, BODY, type Mark, type Shot } from './ballistics';
import { BEAT, Explosives, type Patch } from './explosives';
import type { Gunman, Gunmen } from './gunmen';
import type { Guard, Police } from './police';

const SOUNDS: Record<Gun, readonly Cue[]> = {
  pistol: ['pistol-1', 'pistol-2'],
  tec9: ['pistol-1', 'pistol-2'],
  smg: ['smg-1', 'smg-2'],
  shotgun: ['shotgun-1'],
  rifle: ['rifle-1', 'rifle-2'],
  sniper: ['shotgun-1'],
  rpg: ['shotgun-1'],
  grenade: ['rack'],
  smoke: ['rack'],
  flashbang: ['rack'],
  claypot: ['rack'],
};
export function gunshot(gun: Gun): Cue {
  const [a, b] = SOUNDS[gun];
  return b && Math.random() < 0.5 ? b : a;
}
export interface Field {
  ballistics: Ballistics;
  camera: PerspectiveCamera;
  rig: CameraRig;
  player: Player;
  gunmen: Gunmen;
  police: Police;
  crowd: Crowd;
  traffic: Traffic;
  cars: VehicleRegistry;
  effects: Effects;
  gore: Gore;
  audio: AudioFacade;
  input: InputAdapter;
  material: Material;
  guns: ReadonlyMap<Gun, Firearm>;
  crime(c: Crime): void;
  /** Tells the story that a vehicle was hit. */
  struck(v: Vehicle, amount: number): void;
  hurt(amount: number): void;
  /** A throwable has left your hand. */
  threw(gun: Throwable): void;
  /** Something has blown up there. */
  blasted(at: Vector3): void;
}
type Foe = { kind: 'gunman'; who: Gunman } | { kind: 'guard'; who: Guard } | { kind: 'bystander'; who: Walk };
type Meeting =
  | (Foe & { distance: number; head: boolean })
  | { kind: 'car'; who: Vehicle; distance: number }
  | { kind: 'wall'; distance: number };

const victim = (foe: Foe) =>
  foe.kind === 'gunman' ? (foe.who.boss ?? 'crew') : foe.kind === 'guard' ? 'officer' : 'bystander';

/** How far off, in radians, the sights may be and still count, with and without aiming. */
const SLACK = { aiming: 0.04, hip: 0.022, scope: 0.003 };

export class Combat {
  arms: Arms = UNARMED;
  aiming = false;
  /** Whether the view is through the sniper rifle's sight. */
  scoped = false;
  /** Where the sights are on screen, from -1 to 1, and what is under them. Read by the crosshair. */
  readonly sight = { shown: false, x: 0, y: 0, wide: 0, foe: false, hit: 0, down: 0 };
  /** Seconds since anyone last fired. */
  quiet = 99;
  /** Seconds since you last fired, or kept kicking officers. */
  fired = 99;
  private target: Foe | null = null;
  /** Vehicles the player has put holes in, whose blast is the player's doing. */
  private readonly holed = new WeakSet<Vehicle>();
  private raised = 0;
  private noise = 0;
  readonly fire: Explosives;

  constructor(private readonly f: Field) {
    // however far off, for they are drawn however far off, and a scope brings them near
    f.gunmen.watched = f.police.watched = ({ x, y, z }) =>
      noticed(f.camera, x, y, z, 0, Infinity) && f.ballistics.open(f.camera.position, new Vector3(x, y + 1, z));
    const armed: Record<Side, () => readonly Mark[]> = {
      officer: () => f.police.guards.filter((g) => g.down <= 0).map((g) => g.mark),
      crew: () => f.gunmen.standing.map((g) => g.mark),
    };
    f.police.foes = () => ENEMIES.officer.flatMap((side) => armed[side]());
    f.gunmen.foes = () => ENEMIES.crew.flatMap((side) => armed[side]());
    this.fire = new Explosives(f.ballistics, f.effects, f.material);
    f.effects.group.add(this.fire.group);
    // Everyone checks sight against the clouds that are drawn.
    f.ballistics.smoke = this.fire.smoke.clouds;
    f.crowd.smoke = this.fire.smoke.clouds;
    this.fire.onSmoke = (at) => {
      this.fire.smoke.add(at.setY(f.ballistics.floor(at)));
      // a canister cracking open: a little metal, no bang, and nobody's crime
      this.f.audio.cue('metal-2', 0.3);
    };
    this.fire.onFlash = (at) => this.flashbang(at);
    this.fire.onThrowHit = (from, dir, range) => this.person(from, dir, range)?.distance ?? null;
    this.fire.onMolotov = (at) => this.molotov(at);
    this.fire.onExtinguish = (at) => {
      const d = f.player.position.distanceTo(at);
      this.f.audio.hiss(1 - Math.min(1, d / 50));
    };
    this.fire.onBoom = (at) => {
      this.explode(at);
      this.fire.ignite(at, 1.8, 7, true);
      this.f.crime('gunfire');
    };
    this.fire.onRocketCheck = (from, dir, range) => this.person(from, dir, range)?.distance ?? null;
    this.fire.onRocketBoom = (at, car) => {
      this.explode(at, null, false, 'rpg', car);
      this.fire.ignite(at, 2.4, 9, true, 0, 'rpg');
      this.f.crime('gunfire');
    };
    this.fire.onBeat = (patch) => {
      this.scorch(patch);
    };
  }

  give(gun: Gun, count: number) {
    this.arms = take(this.arms, gun, count);
  }
  /** Brings out a gun you already own, or the umbrella. */
  draw(gun: Held) {
    if (gun === 'umbrella' || this.arms.loaded[gun] !== undefined)
      this.arms = { ...this.arms, held: gun, reloading: 0 };
  }
  shape(held: Held) {
    return held === 'umbrella' ? this.umbrella : this.f.guns.get(held);
  }
  private readonly umbrella = createUmbrella();
  private readonly throwable = {
    grenade: createGrenade(),
    smoke: createCanister('smoke'),
    flashbang: createCanister('flashbang'),
    claypot: createClayPot(),
  };

  private foes(): Foe[] {
    return [
      ...this.f.gunmen.standing.map((who): Foe => ({ kind: 'gunman', who })),
      ...this.f.police.guards.filter((g) => g.dead < 0).map((who): Foe => ({ kind: 'guard', who })),
      ...this.f.crowd.walks.filter((w) => w.dead < 0).map((who): Foe => ({ kind: 'bystander', who })),
    ];
  }
  private body(foe: Foe) {
    const { x, y, z } = foe.who.person.root.position;
    const head = foe.who.down > 0 && foe.who.person.bones.get('head')?.getWorldPosition(new Vector3());
    // on their knees or flat on the ground: as high as the head is now, and as wide as it lies from the feet
    if (head)
      return {
        x,
        y,
        z,
        height: Math.max(0.5, head.y - y + 0.2),
        radius: Math.max(BODY.radius, Math.hypot(head.x - x, head.z - z)),
      };
    const low = foe.who.stunned || (foe.kind === 'gunman' && foe.who.low);
    return { x, y, z, ...BODY, ...(low && { height: 1.2 }) };
  }
  private chest(foe: Foe) {
    const { x, y, z } = foe.who.person.root.position;
    const low = foe.who.stunned || (foe.kind === 'gunman' && foe.who.low);
    return new Vector3(x, y + (low ? 0.85 : 1.25), z);
  }
  /** Without a mouse, the sights settle on whoever is closest to the middle of the view. */
  private seek(from: Vector3, range: number): Foe | null {
    const view = this.f.camera.getWorldDirection(new Vector3());
    let best: Foe | null = null;
    let top = 0.8;
    for (const foe of this.foes()) {
      // officers are only picked out once they are after you, and bystanders never: nobody shoots one by accident
      if (foe.kind === 'bystander' || (foe.kind === 'guard' && (!foe.who.sees || foe.who.down > 0))) continue;
      const chest = this.chest(foe);
      const to = chest.clone().sub(from);
      const d = to.length();
      if (d > range || this.f.ballistics.smoked(from, chest)) continue;
      to.divideScalar(d);
      const score = to.dot(view) - d * 0.0016 + (foe.who === this.target?.who ? 0.05 : 0);
      if (score > top && this.f.ballistics.obstacle(from, to, d - 0.5, this.f.player.vehicle) === null) {
        top = score;
        best = foe;
      }
    }
    return best;
  }

  update(dt: number, intent: Intent, busy: boolean) {
    const { player, input, camera, audio } = this.f;
    this.quiet += dt;
    this.fired += dt;
    this.noise -= dt;
    const was = this.arms;
    const before = was.reloading;
    this.arms = settle(this.arms, dt);
    if (before > 0 && this.arms.reloading === 0) audio.cue('rack', 0.6);
    const riding = player.vehicle !== null;
    if (intent.pressed.swap || (!riding && intent.pressed.horn)) {
      this.arms = swap(this.arms);
      audio.cue('empty', 0.7);
    }
    if ((!riding && intent.pressed.radio) || (this.arms.held && !this.arms.loaded[this.arms.held])) this.refill();
    const free = !riding && !busy && player.mode !== 'glide';
    if (!free) this.fumble();
    else if (this.windup > 0) this.wind(dt);
    this.fire.update(dt, U.storm.value, camera.quaternion, player.position, player.vehicle);
    if (free) for (const kind of THROWABLES) if (intent.pressed[kind]) this.pitch(kind);
    const held = busy || player.mode === 'glide' ? null : this.arms.held;
    const gun = held === 'umbrella' ? null : held;
    const shape = held ? (this.shape(held) ?? null) : null;
    const inHand = player.person.toss > 0 ? null : shape;
    player.person.hold(riding ? null : this.windup > 0 ? this.throwable[this.kind] : inHand, this.f.material);
    this.sight.hit = Math.max(0, this.sight.hit - dt);
    this.sight.down = Math.max(0, this.sight.down - dt);
    const scoped = gun === 'sniper' && !riding && intent.held.aim;
    // the usual view looks down at the street, which through a scope is nothing but tarmac
    if (scoped && !this.scoped) this.f.rig.level();
    this.scoped = scoped;
    if (!gun) {
      this.aiming = false;
      this.target = null;
      this.sight.shown = false;
      this.raised = 0;
      player.person.aim = damp(player.person.aim, 0, 10, dt);
      if (held && !riding) this.brandish(intent.pressed.fire, dt);
      else this.blow = 0;
      this.report();
      return;
    }
    const firing = intent.held.fire || intent.pressed.fire;
    // a finger on the trigger steadies every gun but this one, which has to be put to the eye
    this.aiming = intent.held.aim || (firing && !input.precise && gun !== 'sniper');
    this.raised = firing || this.aiming ? 1.1 : this.raised - dt;
    const shoulder = player.position.clone().setY(player.position.y + (riding ? 1.3 : 1.5));
    // through the scope the player does the aiming
    this.target = input.precise || this.scoped ? null : this.seek(shoulder, GUNS[gun].range);
    const at = this.target ? this.chest(this.target) : this.gaze(Math.max(160, GUNS[gun].range));
    if (this.raised > 0 && !riding) {
      player.face(Math.atan2(at.x - player.position.x, at.z - player.position.z), dt);
      player.person.pitch = damp(
        player.person.pitch,
        Math.atan2(at.y - shoulder.y, Math.hypot(at.x - shoulder.x, at.z - shoulder.z)),
        14,
        dt,
      );
    }
    player.person.aim = damp(player.person.aim, this.raised > 0 && !riding && inHand ? 1 : 0, 12, dt);
    if (firing) {
      // A held trigger fires as soon as the wait ends, even partway through a frame.
      const late = was.wait > 0 && !before ? Math.max(0, dt - was.wait) : 0;
      this.trigger(gun, shoulder, at, intent.pressed.fire, late);
    }
    this.arms = fallBack(was, this.arms);
    this.frame(gun, at, camera);
    this.report();
  }
  /** Seconds until the swing under way lands, or 0. */
  private blow = 0;
  /** Swings the umbrella at whoever is in front, turning to them. */
  private brandish(fresh: boolean, dt: number) {
    const { player, camera, audio, rig } = this.f;
    if (fresh && this.arms.wait <= 0 && player.busy <= 0) {
      this.arms = { ...this.arms, wait: UMBRELLA.interval };
      this.blow = UMBRELLA.lands;
      player.person.swing = UMBRELLA.interval;
      audio.cue('step-3', 0.5, 2.2);
    }
    if (this.blow <= 0) return;
    const view = camera.getWorldDirection(new Vector3()).setY(0).normalize();
    const foe = this.facing(view, UMBRELLA.reach);
    const way = foe ? foe.who.person.root.position.clone().sub(player.position) : view;
    player.face(Math.atan2(way.x, way.z), dt);
    this.blow -= dt;
    if (this.blow > 0 || !foe) return;
    rig.jolt(0.25);
    this.batter(foe, UMBRELLA.pain, 'umbrella');
  }
  /** Who is in reach on the side you look: whoever is after you first, then whoever is still standing, then the closest. */
  private facing(view: Vector3, reach: number): Foe | null {
    const { player, ballistics } = this.f;
    const chest = player.position.clone().setY(player.position.y + 1);
    const rank = (foe: Foe) => {
      const innocent = foe.kind === 'bystander' || (foe.kind === 'guard' && !foe.who.sees);
      return (
        (innocent ? 20 : 0) + (foe.who.down > 0 ? 10 : 0) + foe.who.person.root.position.distanceTo(player.position)
      );
    };
    return (
      this.foes()
        .filter((foe) => {
          const at = foe.who.person.root.position;
          const to = at.clone().sub(player.position);
          const ahead = to.lengthSq() < 0.5 || to.clone().setY(0).normalize().dot(view) > 0.4;
          return to.length() < reach && ahead && ballistics.clear(chest, at.clone().setY(at.y + 1), 0.3, null);
        })
        .toSorted((a, b) => rank(a) - rank(b))
        .at(0) ?? null
    );
  }
  /** Seconds until the throwable in the hand leaves it, or 0. */
  private windup = 0;
  /** Which throwable is being wound up for. */
  private kind: Throwable = 'grenade';
  /** The throwable is only taken from the pocket once it leaves the hand. */
  private pitch(kind: Throwable) {
    if (this.windup > 0 || !lob(this.arms, kind)) return;
    this.kind = kind;
    this.arms = { ...this.arms, wait: GUNS[kind].interval };
    this.windup = THROW.lands;
    this.f.player.person.toss = THROW.interval;
    this.f.audio.cue('rack', 0.8);
  }
  /** Turns the way you are looking, and lets go when the arm is far enough forward. */
  private wind(dt: number) {
    const { player, camera, ballistics } = this.f;
    const way = camera.getWorldDirection(new Vector3());
    player.face(Math.atan2(way.x, way.z), dt);
    this.windup = Math.max(0, this.windup - dt);
    const kind = this.kind;
    const next = lob({ ...this.arms, wait: 0 }, kind);
    if (this.windup > 0 || !next) return;
    this.arms = { ...next, wait: this.arms.wait };
    const shoulder = player.position.clone().setY(player.position.y + 1.5);
    if (kind === 'grenade' && this.arms.held === kind && this.target)
      way.copy(this.chest(this.target)).sub(shoulder).normalize();
    const hand = player.person.grasp('R', new Vector3());
    // a hand poked through a wall is not a way through it
    this.fire.throw(ballistics.clear(shoulder, hand, 0, null) ? hand : shoulder, way, kind);
    this.f.threw(kind);
  }
  /** Gives up a throw that is cut short. The throwable never left the pocket. */
  fumble() {
    const { person } = this.f.player;
    if (this.windup > 0) person.hold(null, this.f.material);
    this.windup = 0;
    person.toss = 0;
  }
  private refill() {
    const next = reload(this.arms);
    if (next !== this.arms) this.f.audio.cue('reload', 0.8);
    this.arms = next;
  }
  private onTarget = false;
  /** What the middle of the view is pointing at. Sights that are only just beside someone count as on them. */
  private gaze(reach: number) {
    const { camera, player, ballistics } = this.f;
    const dir = camera.getWorldDirection(new Vector3());
    // start level with the player, so nothing between them and the camera gets in the way
    const skip = camera.position.distanceTo(player.position.clone().setY(player.position.y + 1.4)) * 0.92;
    const from = camera.position.clone().addScaledVector(dir, skip);
    const wall = ballistics.obstacle(from, dir, reach, player.vehicle)?.distance ?? reach;
    const line = { x: from.x, y: from.y, z: from.z, dx: dir.x, dy: dir.y, dz: dir.z };
    const slack = this.scoped ? SLACK.scope : this.aiming ? SLACK.aiming : SLACK.hip;
    const best = this.foes()
      // officers only count once they are after you, so nobody shoots one by accident
      .filter((foe) => foe.kind === 'gunman' || (foe.kind === 'guard' && foe.who.sees))
      .filter((foe) => this.chest(foe).distanceTo(from) < wall && !ballistics.smoked(from, this.chest(foe)))
      .flatMap((foe) => lean(line, this.body(foe), slack) ?? [])
      .toSorted((a, b) => a.off - b.off)
      .at(0);
    this.onTarget = best !== undefined;
    return best ? new Vector3(best.x, best.y, best.z) : from.addScaledVector(dir, wall);
  }
  private trigger(gun: Gun, from: Vector3, at: Vector3, fresh: boolean, late = 0) {
    const { arms, result } = pull(this.arms, fresh);
    if (isThrowable(gun) && result === 'fire') {
      this.quiet = this.fired = 0;
      this.pitch(gun);
      return;
    }
    this.arms = arms;
    if (result === 'empty') this.f.audio.cue('empty', 0.8);
    if (result !== 'fire') return;
    if (!fresh) arms.wait = Math.max(0, arms.wait - late);
    const { player, audio, effects, rig, crowd, ballistics } = this.f;
    this.quiet = this.fired = 0;
    if (gun === 'rpg') {
      audio.cue('shotgun-1', 1, 0.62);
      rig.jolt(0.7);
      const { up, side } = recoil(gun, { aiming: this.aiming, kick: arms.kick }, Math.random() * 2 - 1);
      if (!player.vehicle) rig.recoil(up, side);
      const muzzle = player.vehicle ? from.clone() : player.person.muzzle(new Vector3());
      const origin = ballistics.clear(from, muzzle, 0.2, player.vehicle) ? muzzle : from;
      const cone = spread(gun, { aiming: this.aiming, speed: player.vehicle ? 3 : player.speed, kick: arms.kick });
      // Aim directly from the muzzle when the target is far enough away to eliminate parallax.
      const dir = at
        .clone()
        .sub(at.distanceTo(origin) > 1.5 ? origin : from)
        .normalize();
      dir.x += (Math.random() - 0.5) * 2 * cone;
      dir.y += (Math.random() - 0.5) * 2 * cone;
      dir.z += (Math.random() - 0.5) * 2 * cone;
      dir.normalize();
      this.fire.launch(origin, dir);
      effects.puff(origin.clone().addScaledVector(dir, -1.0), 0.95);
      effects.puff(origin.clone().addScaledVector(dir, -1.4), 1.3);
      effects.blaze(origin, 26);
      announce({ type: 'fired', gun, hit: false, head: false });
      crowd.scare(player.position.x, player.position.y, player.position.z, 80);
      if (this.noise <= 0) {
        this.noise = 1.6;
        this.f.crime('gunfire');
      }
      return;
    }
    audio.cue(gunshot(gun));
    rig.jolt(gun === 'shotgun' ? 0.5 : 0.16);
    const { up, side } = recoil(gun, { aiming: this.aiming, kick: arms.kick }, Math.random() * 2 - 1);
    if (!player.vehicle) rig.recoil(up, side);
    const muzzle = player.vehicle ? from.clone() : player.person.muzzle(new Vector3());
    const cone = spread(gun, { aiming: this.aiming, speed: player.vehicle ? 3 : player.speed, kick: arms.kick });
    let [hit, head] = [false, false];
    for (let i = 0; i < GUNS[gun].pellets; i++) {
      const dir = at.clone().sub(from).normalize();
      dir.x += (Math.random() - 0.5) * 2 * cone;
      dir.y += (Math.random() - 0.5) * 2 * cone;
      dir.z += (Math.random() - 0.5) * 2 * cone;
      dir.normalize();
      const met = this.meet(from, dir, GUNS[gun].range);
      const end = from.clone().addScaledVector(dir, met?.distance ?? GUNS[gun].range);
      // the bullet leaves from the shoulder, so beside a corner the muzzle may not see where it went
      if (i < 3) effects.shot(ballistics.clear(muzzle, end, 0.25, player.vehicle) ? muzzle : from, end);
      if (met) this.land(gun, met, end);
      if (!met || met.kind === 'wall' || met.kind === 'car') continue;
      hit = true;
      head ||= met.head;
    }
    announce({ type: 'fired', gun, hit, head });
    crowd.scare(player.position.x, player.position.y, player.position.z, 60);
    if (this.noise <= 0) {
      this.noise = 1.6;
      this.f.crime('gunfire');
    }
  }

  /** The first thing along a line: a person, a vehicle or the scenery. */
  private meet(from: Vector3, dir: Vector3, range: number): Meeting | null {
    const solid = this.f.ballistics.obstacle(from, dir, range, this.f.player.vehicle);
    let best: Meeting | null = null;
    if (solid)
      best = solid.car ? { kind: 'car', who: solid.car, distance: solid.distance } : { ...solid, kind: 'wall' };
    return this.person(from, dir, best?.distance ?? range) ?? best;
  }
  /** The first person along a line, other than the player and whoever is shooting. */
  private person(from: Vector3, dir: Vector3, range: number, by?: Person) {
    const line = { x: from.x, y: from.y, z: from.z, dx: dir.x, dy: dir.y, dz: dir.z };
    let best: (Foe & { distance: number; head: boolean }) | null = null;
    const near = () => best?.distance ?? range;
    for (const foe of this.foes()) {
      const hit = foe.who.person === by ? null : strike(line, this.body(foe), near());
      if (hit) best = { ...foe, ...hit };
    }
    return best;
  }
  /**
   * Somebody else has fired. It wounds the first person in its way, whoever that is, and none of it is your doing.
   *
   * @returns whom it met, or null when it met nobody
   */
  receive({ from, to, hit, gun, by, mark }: Shot): 'player' | 'other' | null {
    const { player, gore } = this.f;
    const dir = to.clone().sub(from);
    const reach = dir.length();
    dir.divideScalar(reach);
    const met = this.person(from, dir, reach, by);
    const { x, y, z } = player.position;
    const line = { x: from.x, y: from.y, z: from.z, dx: dir.x, dy: dir.y, dz: dir.z };
    if (!player.vehicle && strike(line, { x, y, z, ...BODY }, met?.distance ?? reach)) return 'player';
    if (!met) return hit && mark === player ? 'player' : null;
    to.copy(from).addScaledVector(dir, met.distance);
    gore.spray(to, dir.setY(0).normalize(), 7);
    const pain = met.kind === 'bystander' ? damage(gun, met.distance, met.head) : GRAZE[gun];
    if (this.wound(met, pain) && met.kind !== 'bystander') this.bled(met.who.person);
    return 'other';
  }
  private land(gun: Gun, met: Meeting, at: Vector3) {
    const { effects, audio } = this.f;
    if (met.kind === 'wall') {
      effects.puff(at, 0.28);
      return;
    }
    if (met.kind === 'car') {
      effects.puff(at, 0.22);
      audio.cue(Math.random() < 0.5 ? 'metal-1' : 'metal-2', 0.5);
      this.holed.add(met.who);
      met.who.shot(damage(gun, met.distance, false) * 0.24);
      this.f.struck(met.who, damage(gun, met.distance, false) * 0.3);
      return;
    }
    this.sight.hit = 0.22;
    audio.cue('hit', 0.3, 1.7);
    // a boss wears a helmet, which takes three shots to the head
    const helmet = met.head && met.kind === 'gunman' && met.who.boss;
    const pain = helmet ? met.who.most / (2.9 * GUNS[gun].pellets) : damage(gun, met.distance, met.head);
    const push = at.clone().sub(this.f.player.position).setY(0).normalize();
    this.f.gore.spray(at, push, met.head ? 14 : 7);
    // a shotgun close up takes things off
    const tear = (person: Person) => {
      if (gun === 'shotgun' && met.distance < 8 && Math.random() < 0.6) this.f.gore.sever(person, push);
    };
    if (this.injure(met, pain, gun)) tear(met.who.person);
  }
  /** Takes health away. @returns whether it killed them */
  private wound(foe: Foe, pain: number, bleeds = true) {
    const { gunmen, police, crowd } = this.f;
    if (foe.kind === 'gunman') return gunmen.wound(foe.who, pain);
    return foe.kind === 'guard' ? police.wound(foe.who, pain) : crowd.wound(foe.who, pain, bleeds);
  }
  /** The same by your hand, with all that follows for you. */
  private injure(
    foe: Foe,
    pain: number,
    weapon: Gun | Blow,
    lesser: Crime = foe.kind === 'guard' ? 'officer' : 'assault',
  ) {
    const blow = weapon === 'kick' || weapon === 'umbrella';
    const killed = this.wound(foe, pain, !blow);
    if (killed) {
      announce({ type: 'killed', victim: victim(foe), weapon, cause: blow ? 'blow' : 'shot' });
      this.sight.down = 0.6;
      if (foe.kind === 'bystander') foe.who.purse = true;
      else this.bled(foe.who.person);
    }
    if (foe.kind !== 'gunman') this.f.crime(killed ? 'murder' : lesser);
    return killed;
  }
  /** A blow without a bullet: it hurts, and knocks them down or off their aim. */
  batter(foe: Foe, pain: number, weapon: Blow, lesser?: Crime) {
    this.f.audio.cue('hit', 0.7);
    announce({ type: 'struck', victim: victim(foe), weapon });
    if (foe.kind === 'guard') state.set(Vitals, { arrest: 0 });
    if (this.injure(foe, pain, weapon, lesser)) return;
    if (foe.kind === 'gunman') {
      // a boss is not put off by an umbrella
      const firm = foe.who.boss !== null && weapon === 'umbrella';
      if (!firm) foe.who.seen = 0;
      foe.who.wait = firm ? 0.4 : 1.2;
    } else if (foe.kind === 'guard') this.f.police.knock(foe.who);
    else {
      foe.who.down = 4.6;
      foe.who.person.play('fallA', 1.2, 0.08);
    }
  }
  /** The pool that spreads under someone who has died. */
  bled({ root }: Person) {
    this.f.gore.stain(root.position, 1.5);
  }
  /** Only those in reach and clear of walls are caught: the player sees white, and everybody else is stunned. */
  private flashbang(at: Vector3) {
    const { audio, ballistics, crowd, police, traffic } = this.f;
    const { flash } = this.fire;
    audio.cue('blast', 0.65, 1.8);
    const source = at.clone().setY(at.y + 0.4);
    const caught = (p: Vector3) => p.distanceTo(at) <= 12 && ballistics.open(source, p.clone().setY(p.y + 1.4));
    if (caught(this.f.player.position)) flash.burst();
    for (const foe of this.foes()) {
      const { person, agent } = foe.who;
      if (!caught(person.root.position)) continue;
      flash.stun(foe.who);
      // Stop the navigation agent as well as its animation, or it walks away under the pose.
      agent.teleport(agent.position());
      agent.maxSpeed = 0.01;
      if (foe.kind === 'bystander') continue;
      const g = foe.who;
      person.aim = g.seen = g.look = g.mark.speed = 0;
      g.foe = null;
      if (foe.kind === 'gunman') {
        foe.who.sighted = false;
        foe.who.glance = foe.who.think = foe.who.burst = 0;
      } else {
        foe.who.sees = false;
        foe.who.replan = foe.who.taking = 0;
      }
    }
    crowd.scare(at.x, at.y, at.z, 30);
    for (const unit of police.units) {
      if (!caught(unit.car.position)) continue;
      flash.stun(unit);
      unit.sees = false;
      unit.replan = unit.reverse = unit.stuck = 0;
    }
    for (const driver of traffic.drivers) if (caught(driver.car.position)) flash.stun(driver);
  }

  /** Blast damage around a burning vehicle or explosive. `car` is the one that went up, and `own` whether the player was in it. */
  explode(
    at: Vector3,
    car: Vehicle | null = null,
    own = false,
    source: 'grenade' | 'rpg' = 'grenade',
    direct: Vehicle | null = null,
  ) {
    const { gunmen, police, player, audio, rig, crowd } = this.f;
    const d = player.position.distanceTo(at);
    audio.cue('blast', 1 - Math.min(0.95, d / 140));
    // falls off with distance; the camera leaves it out where shaking is turned off
    rig.jolt(3 * Math.max(0, 1 - d / 45), 3);
    crowd.scare(at.x, at.y, at.z, 70);
    this.f.blasted(at);
    const dispersed = car === null && this.fire.smoke.disperse(at, this.f.camera.quaternion);
    this.fire.fireball(at, dispersed);
    this.f.gore.scorch(at.clone().setY(this.f.ballistics.floor(at) + 0.2), car ? 10 : 6);
    // from a little above where it went off, so that a kerb is not a wall
    const heart = at.clone().setY(at.y + 0.4);
    const reached = (p: Vector3, up: number) => this.f.ballistics.open(heart, p.clone().setY(p.y + up));
    const rocket = source === 'rpg';
    const force = (p: Vector3) => Math.max(0, 1 - p.distanceTo(at) / 8.5) * 150;
    /** Whether the blast killed them. */
    const caught = (person: Person, wound: (amount: number) => boolean, max: number) => {
      const pain = rocket ? blastHuman(person.root.position.distanceTo(at), max) : force(person.root.position);
      if (pain <= 0 || !reached(person.root.position, 1.1)) return false;
      const chest = person.root.position.clone().setY(person.root.position.y + 1.1);
      const out = chest.clone().sub(at).normalize();
      this.f.gore.spray(chest, out, 10);
      if (!wound(pain)) return false;
      this.bled(person);
      if (Math.random() < 0.8) this.f.gore.sever(person, out);
      return true;
    };
    const mine = car === null || this.holed.has(car) || own;
    const blast = { type: 'killed', weapon: car ? 'vehicle' : source, cause: 'blast' } as const;
    for (const g of gunmen.standing)
      // no rocket ends the fight with a boss at once
      if (caught(g.person, (n) => gunmen.wound(g, g.boss ? Math.min(n, g.most / 2) : n), g.most) && mine)
        announce({ ...blast, victim: g.boss ?? 'crew' });
    if (car && mine) announce({ type: 'wrecked', kind: car.kind });
    if (car) {
      const { half, centre } = car.model;
      this.fire.ignite(car.position, half[0] + 1.2, 14, mine, centre + half[1]);
      const wheel = this.f.cars.wreck(car);
      car.topple(at, 4);
      if (wheel) this.fire.blast.wheel(wheel.at, wheel.radius, this.f.ballistics.floor(wheel.at));
    }
    for (const v of this.f.cars.all) {
      if (v === car) continue;
      if (rocket) {
        const hit = v === direct;
        const dmg = blastVehicle(v.position.distanceTo(at), hit);
        if (dmg <= 0 || (!hit && !reached(v.position, v.model.centre))) continue;
        if (mine) this.holed.add(v);
        v.shot(dmg);
        if (v.simulated) v.topple(at, hit ? 5 : dmg / 25);
        this.f.struck(v, dmg);
        continue;
      }
      const pain = force(v.position);
      if (pain <= 0 || !v.simulated || !reached(v.position, v.model.centre)) continue;
      if (mine) this.holed.add(v);
      v.health = Math.max(0, v.health - pain * 0.4);
      v.topple(at, pain / 25);
      this.f.struck(v, pain * 0.2);
    }
    for (const g of police.guards)
      if (caught(g.person, (n) => police.wound(g, n), 100) && mine) {
        announce({ ...blast, victim: 'officer' });
        this.f.crime('murder');
      }
    for (const w of crowd.walks)
      if (caught(w.person, (n) => crowd.wound(w, n), 60) && mine) {
        w.purse = true;
        announce({ ...blast, victim: 'bystander' });
        this.f.crime('murder');
      }
    const playerDist = player.position.distanceTo(at);
    const pain = player.vehicle
      ? 0
      : rocket
        ? playerDist <= RPG.radius
          ? 1000
          : blastHuman(playerDist, 100)
        : force(player.position) * 0.6;
    if (pain > 0 && reached(player.position, 1.1)) this.f.hurt(pain);
  }

  /** A takeaway clay pot rice shatters into an oil fire burning for 10s at 20% max HP/s. */
  private molotov(at: Vector3) {
    const { audio, ballistics, crowd, effects, gore } = this.f;
    audio.cue('metal-2', 0.7);
    const ground = at.clone().setY(ballistics.floor(at));
    if (smothered(ground, MOLOTOV.radius, this.fire.smoke.clouds)) {
      this.fire.douse(ground, MOLOTOV.radius);
      return;
    }
    audio.cue('blast', 0.45, 1.6);
    crowd.scare(at.x, at.y, at.z, 45);
    const floor = ground.clone().setY(ground.y + 0.2);
    gore.scorch(floor, 4.5);
    this.fire.blast.plume(floor, 0, 1.8);
    effects.blaze(at, 28);
    this.fire.ignite(at, MOLOTOV.radius, MOLOTOV.seconds, true, 0, 'claypot');
    this.f.crime('gunfire');
  }

  /** What a patch of fire does to everything standing in it. */
  private scorch({ p, radius, mine, over, source }: Patch) {
    const { gunmen, police, player, crowd } = this.f;
    const inside = (at: Vector3, reach = radius) =>
      Math.abs(at.y - p.y) < 2 && Math.hypot(at.x - p.x, at.z - p.z) < reach;
    const heart = p.clone().setY(p.y + 0.5);
    const reached = (to: Vector3, up: number) => this.f.ballistics.open(heart, to.clone().setY(to.y + up));
    const weapon = over ? 'vehicle' : (source ?? 'grenade');
    const molotov = source === 'claypot' && over === 0;
    const murder = (killed: boolean, whom: 'officer' | 'bystander') => {
      if (!killed || !mine) return;
      announce({ type: 'killed', victim: whom, weapon, cause: 'fire' });
      this.f.crime('murder');
    };
    const catches = (person: Person, hurt: () => void) => {
      if (!inside(person.root.position) || !reached(person.root.position, 1.1)) return;
      hurt();
      this.fire.burn(person, hurt, molotov ? MOLOTOV.seconds : 2.5, molotov, molotov);
    };
    for (const g of gunmen.standing) {
      const pain = molotov ? molotovDamage(g.most, BEAT) : 6;
      catches(g.person, () => {
        if (gunmen.wound(g, pain) && mine)
          announce({ type: 'killed', victim: g.boss ?? 'crew', weapon, cause: 'fire' });
      });
    }
    for (const g of police.guards) {
      const pain = molotov ? molotovDamage(100, BEAT) : 6;
      catches(g.person, () => {
        murder(police.wound(g, pain), 'officer');
      });
    }
    for (const w of crowd.walks) {
      const pain = molotov ? molotovDamage(60, BEAT) : 6;
      catches(w.person, () => {
        const killed = crowd.wound(w, pain, false);
        if (killed && mine) w.purse = true;
        murder(killed, 'bystander');
      });
    }
    for (const v of this.f.cars.all) {
      const pain = molotov ? molotovDamage(100, BEAT) : 2;
      if (v.simulated && inside(v.position, radius + v.model.half[2] * 0.5) && reached(v.position, v.model.centre)) {
        if (molotov && mine) this.holed.add(v);
        v.health = Math.max(0, v.health - pain);
      }
    }
    const playerPain = molotov ? molotovDamage(100, BEAT) : 5;
    if (!player.vehicle && inside(player.position) && reached(player.position, 1.1)) this.f.hurt(playerPain);
  }

  private frame(gun: Gun, at: Vector3, camera: PerspectiveCamera) {
    const p = at.clone().project(camera);
    const { sight } = this;
    sight.shown = p.z < 1;
    [sight.x, sight.y] = this.target ? [p.x, p.y] : [0, 0];
    // as wide on screen as the shots really scatter
    const cone = spread(gun, { aiming: this.aiming, speed: this.f.player.speed, kick: this.arms.kick });
    sight.wide = cone / Math.tan((camera.fov * Math.PI) / 360);
    sight.foe = this.target !== null || ((this.f.input.precise || this.scoped) && this.onTarget);
  }
  private report() {
    const { loaded, spare, reloading } = this.arms;
    // there is no swinging it from a seat
    const stowed = this.f.player.vehicle !== null;
    const held = stowed && this.arms.held === 'umbrella' ? null : this.arms.held;
    // Count the same weapons that swap() cycles through. Canisters have their own buttons.
    const drawable = ORDER.filter((g) => loaded[g] !== undefined).length;
    const now = {
      gun: held ?? '',
      owned: drawable + (stowed ? 0 : 1),
      loaded: held ? (loaded[held] ?? 0) : 0,
      spare: held && held !== 'umbrella' ? (spare[ammoFor(held)] ?? 0) : 0,
      reloading: reloading > 0,
      grenades: rounds(this.arms, 'grenade'),
      smoke: rounds(this.arms, 'smoke'),
      flashbang: rounds(this.arms, 'flashbang'),
      claypot: rounds(this.arms, 'claypot'),
      scoped: this.scoped,
    } as const;
    if (!unchanged(state.get(Weapon), now)) state.set(Weapon, now);
  }
}
