/** Wires every system together and runs the frame loop. */
import { Mesh, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three/webgpu';

import { createFirearms } from '../actors/people/firearm-factory';
import { PedestrianBatch } from '../actors/people/pedestrian-batch';
import { loadCharacterFlyweights, type CharacterFlyweight, Person } from '../actors/people/person';
import { Player } from '../actors/people/player';
import { directions } from '../actors/vehicles/road-network';
import { Traffic } from '../actors/vehicles/traffic';
import type { Controls, Vehicle } from '../actors/vehicles/vehicle';
import { VehicleRegistry } from '../actors/vehicles/vehicle-registry';
import { castWorld, createPhysics, GROUP } from '../core/physics';
import { fading } from '../core/rendering/detail';
import { detectTier, type Quality, type Tier, TIERS } from '../core/rendering/quality';
import { Graphics } from '../core/rendering/renderer';
import { U } from '../core/rendering/shared-uniforms';
import { blank, gunName, m, nameOf } from '../i18n';
import { dry, type Gun, GUNS, KICK, ORDER, steady, UNARMED } from '../logic/arms';
import { meet } from '../logic/collision';
import { clearance } from '../logic/footprint';
import { arrest, cool, type Crime, forceFor, GRAB, heatLevel, offend, stormFor } from '../logic/heat';
import { clamp, damp } from '../logic/math';
import type { Text } from '../logic/mission-machine';
import type { Stretch } from '../logic/network';
import { collect } from '../logic/save';
import { exposure } from '../logic/shelter';
import { flow, phase } from '../state/flow-machine';
import {
  Camera35,
  Clock,
  fadeNotice,
  HeatState,
  Notice,
  notify,
  Prompt,
  Ride,
  Stance,
  Vitals,
  Whereabouts,
  world as state,
} from '../state/observable-traits';
import { useStore } from '../state/settings';
import { Ballistics, type Shot } from '../systems/combat/ballistics';
import { Combat } from '../systems/combat/combat';
import { Gunmen } from '../systems/combat/gunmen';
import { Police } from '../systems/combat/police';
import { InputAdapter, type Intent } from '../systems/input/input-adapter';
import { Crowd } from '../systems/navigation/crowd';
import { NavigationFacade } from '../systems/navigation/navigation-facade';
import { AudioFacade, STATIONS } from '../systems/presentation/audio-facade';
import { CameraRig } from '../systems/presentation/camera';
import { ContactShadowPool } from '../systems/presentation/contact-shadow-pool';
import { Effects, GROW_LAMP, PLAIN, tigerGeometry } from '../systems/presentation/effects';
import { ROOFS } from '../world/atmosphere/lightmap';
import { SPOTS } from '../world/buildings/campus';
import { FOOTPRINTS } from '../world/buildings/city';
import { beyond, groundY, placeAt, roadsNear, safeStreet, terrainY } from '../world/layout';
import { JUNCTIONS, lanes } from '../world/streets/roads';
import { breathe, buildWorld, type World } from '../world/world';
import { Director } from './director';
import { SchoolRun } from './school-run';
import { COURSES, LANDMARKS, SCENES, syncTargets, TARGETS, TIGERS } from './story';

const FIXED = 1 / 60;
/** A vehicle going faster than this, in m/s, cannot be got into. */
const SLOW = 3;
/** How far a spot is from the bodywork of a vehicle, in metres, or how far inside as a negative number. */
const beside = ({ position: { x, z }, heading: ry, model: { half } }: Vehicle, at: { x: number; z: number }) =>
  clearance({ x, z, ry, w: half[0] * 2, d: half[2] * 2 }, at.x, at.z);
const LIFTS = [
  { at: SPOTS.liftBase, to: { ...SPOTS.liftRoof, y: SPOTS.liftRoof.y + 0.2 }, text: m.lift_up },
  { at: SPOTS.liftRoof, to: { x: SPOTS.liftBase.x, y: 58.1, z: 57.4 }, text: m.lift_down },
];
const STOPS = [
  { at: SPOTS.mtr, name: 'HKU', zh: '香港大學' },
  { at: SPOTS.mtrSaiYingPun, name: 'Sai Ying Pun', zh: '西營盤' },
  { at: SPOTS.mtrPier, name: 'Harbourfront', zh: '西環海旁' },
];
export type Progress = (label: Text, amount: number) => void;

export class Game {
  readonly inputs = new Map<Vehicle, Controls>();
  gps: Stretch[] = [];
  private accumulator = 0;
  private last = performance.now();
  private time = 0;
  private bolted = 0;
  private saved = 0;
  private lift = 0;
  private fadeAt = 0;
  private afterFade: (() => void) | null = null;
  private readonly tigers: { mesh: Mesh; index: number }[] = [];
  private gpsTimer = 0;
  private tock = 0;
  /** Black-out amount for transitions, 0–1. */
  veil = 0;

  private constructor(
    readonly scene: Scene,
    readonly camera: PerspectiveCamera,
    readonly gfx: Graphics,
    readonly world: World,
    readonly vehicleRegistry: VehicleRegistry,
    readonly traffic: Traffic,
    readonly crowd: Crowd,
    readonly police: Police,
    readonly gunmen: Gunmen,
    readonly navigation: NavigationFacade,
    readonly player: Player,
    readonly rig: CameraRig,
    readonly effects: Effects,
    readonly audio: AudioFacade,
    readonly input: InputAdapter,
    readonly physics: Awaited<ReturnType<typeof createPhysics>>,
    readonly cast: Map<string, CharacterFlyweight>,
    private readonly pedestrians: PedestrianBatch,
    private readonly contactShadowPool: ContactShadowPool,
    ballistics: Ballistics,
    guns: ReturnType<typeof createFirearms>,
  ) {
    this.combat = new Combat({
      ballistics,
      camera,
      rig,
      player,
      gunmen,
      police,
      crowd,
      effects,
      audio,
      input,
      material: world.mats['body'],
      guns,
      crime: (c) => {
        // nobody calls the police on a fight the police already know about
        if (this.director.step?.kind !== 'clear') this.crime(c);
      },
      struck: (v, amount) => {
        if (this.director.quarry?.car === v) this.director.signal({ type: 'hit', amount });
      },
      hurt: (amount) => {
        this.harm(amount);
      },
    });
    const answer = (s: Shot) => {
      this.returned(s);
    };
    gunmen.onShot = answer;
    police.onShot = answer;
    this.director = new Director({
      vehicleRegistry: this.vehicleRegistry,
      player: this.player,
      effects: this.effects,
      setMinutes: (minutes) => {
        this.world.sky.minutes = minutes;
      },
      heat: (points) => {
        state.set(HeatState, { points, unseen: 0 });
      },
      fade: (then) => {
        this.fade(then);
      },
      clearPolice: () => {
        this.police.clear();
      },
      gunmen,
      arm: (gun) => {
        this.combat.give(gun, GUNS[gun].magazine * 4);
        this.keepGuns();
        const { save } = useStore.getState();
        if (this.combat.arms.held !== gun) this.combat.draw(gun);
        notify(() => m.picked_up({ gun: gunName(gun) }), blank, save.guns.length > 1 ? 'info' : 'good');
      },
      calm: () => {
        this.world.sky.storm = 0.03;
        state.set(HeatState, { points: 0, unseen: 0, storm: 0.03 });
      },
    });
  }

  static async create(stage: HTMLElement, tier: Tier | 'auto', forceWebGL: boolean, progress: Progress): Promise<Game> {
    progress(m.load_signal, 0.03);
    await Promise.all(
      ['900 40px "Chiron Hei HK"', '700 40px "Barlow Semi Condensed"', '600 40px "Barlow Semi Condensed"'].map((f) =>
        document.fonts.load(f, '龍A'),
      ),
    );
    const q: Quality = TIERS[tier === 'auto' ? detectTier() : tier];
    const gfx = await Graphics.create(stage, q, forceWebGL, () => {
      flow.send({ type: 'LOST' });
    });
    const scene = new Scene();
    const w = await buildWorld(scene, gfx, q, progress);
    syncTargets();
    progress(m.load_physics, 0.8);
    const physics = await createPhysics();
    progress(m.load_people, 0.88);
    const { cast, clothe } = await loadCharacterFlyweights(w.person, q.lite);
    const flyweight = (n: string): CharacterFlyweight => {
      const l = cast.get(n);
      if (!l) throw new Error(`No look ${n}`);
      return l;
    };
    const navigation = await NavigationFacade.load(physics);
    const guns = createFirearms();
    const vehicleRegistry = new VehicleRegistry(physics, fading(w.mats['body']), q.lite);
    const player = new Player(physics, flyweight('kit'), w.mats['body']);
    const effects = new Effects();
    scene.add(vehicleRegistry.group, player.group, effects.group);
    const contactShadowPool = new ContactShadowPool(w.mats['contactShadow']);
    const pedestrians = new PedestrianBatch(cast, clothe, q.people);
    scene.add(contactShadowPool.mesh, pedestrians.mesh);
    const camera = new PerspectiveCamera(60, 1, 0.3, 5200);
    const ballistics = new Ballistics(physics, vehicleRegistry);
    const game = new Game(
      scene,
      camera,
      gfx,
      w,
      vehicleRegistry,
      new Traffic(vehicleRegistry, camera, q.cars),
      new Crowd(cast, navigation, camera, q.people),
      new Police(
        scene,
        physics,
        vehicleRegistry,
        ballistics,
        cast,
        navigation,
        guns.get('pistol') ?? null,
        w.mats['body'],
      ),
      new Gunmen(scene, ballistics, cast, navigation, guns, w.mats['body']),
      navigation,
      player,
      new CameraRig(camera, physics),
      effects,
      new AudioFacade(),
      new InputAdapter(gfx.renderer.domElement),
      physics,
      cast,
      pedestrians,
      contactShadowPool,
      ballistics,
      guns,
    );
    game.populate(w.mats['body'], flyweight);
    gfx.compose(scene, camera);
    gfx.resize(camera);
    window.addEventListener('resize', () => {
      gfx.resize(camera);
    });
    // the mouse looks around during play and is free for buttons at every other moment
    flow.subscribe(({ value }) => {
      if (value === 'playing') game.input.capture();
      else game.input.release();
    });
    game.input.onLost = () => {
      flow.send({ type: 'PAUSE' });
    };
    progress(m.load_ready, 0.96);
    await breathe();
    // one of everybody, so that no face is new to the graphics chip when it comes round a corner
    const everyone = [...cast.values()].map((l) => new Person(l));
    for (const p of everyone) scene.add(p.root);
    game.tick(1 / 60);
    for (const p of everyone) pedestrians.add(p);
    pedestrians.commit();
    pedestrians.mesh.perObjectFrustumCulled = false;
    await gfx.warm(scene, camera);
    pedestrians.mesh.perObjectFrustumCulled = true;
    for (const p of everyone) p.dispose();
    progress(m.load_ready, 1);
    return game;
  }
  readonly director: Director;
  readonly combat: Combat;

  private populate(body: Parameters<typeof tigerMesh>[0], flyweight: (n: string) => CharacterFlyweight) {
    this.world.weather.onThunder = (p) => {
      this.audio.thunder(p);
    };
    this.traffic.onBell = (at) => {
      const d = at.distanceTo(this.player.position);
      if (d < 110) this.audio.dingDing(1 - d / 120);
    };
    this.crowd.onBump = () => {
      this.crime('bump');
      this.thump();
    };
    for (const [index, p] of TIGERS.entries()) {
      const mesh = tigerMesh(body);
      mesh.position.set(...p);
      this.scene.add(mesh);
      this.tigers.push({ mesh, index });
    }
    // the regulars: people with somewhere to be in the story
    const cafe = TARGETS['cafe'];
    for (const [name, x, y, z, ry, clip] of [
      ['lin', cafe.x - 1.6, cafe.y, cafe.z - 0.4, 0.3, 'talkF'],
      ['dot', SPOTS.courtyard.x + 1.5, 55.08, SPOTS.courtyard.z - 1.7, 0.9, 'talkF'],
      ['bing', -9.8, 11.6, -207.5, -0.8, 'phone'],
      ['dot', 203.4, 162.4, 386.5, 2.2, 'look'],
    ] as const) {
      const p = new Person(flyweight(name));
      p.root.position.set(x, this.navigation.floor({ x, y, z }), z);
      p.root.rotation.y = ry;
      p.play(clip);
      this.scene.add(p.root);
      this.extras.push(p);
    }
    for (const [x, z, a, kind] of [
      [128, -40.5, Math.PI / 2, 'taxi'],
      [70, -40.6, Math.PI / 2, 'sedan'],
      [160, 26, 0, 'sedan'],
      [157, 18, 0, 'coupe'],
      [30, -330, 0.3, 'van'],
      [178, 352, 1.4, 'sedan'],
    ] as const) {
      const v = this.vehicleRegistry.spawn(kind, x, groundY(x, z) + 0.2, z, a, true);
      v.pinned = true;
    }
    this.player.teleport(cafe.x + 0.2, cafe.y, cafe.z + 0.2, Math.PI / 2);
    this.rig.snap(this.player.position, 0.6);
    this.player.person.play('idle');
  }
  readonly extras: Person[] = [];

  fade(then: () => void) {
    // pressing the button again must not start the wait again
    if (this.fadeAt <= 0) this.fadeAt = 0.7;
    this.afterFade = then;
  }

  crime(c: Crime) {
    const h = state.get(HeatState);
    if (h) state.set(HeatState, offend(h, c));
  }

  school?: SchoolRun;
  private titleTime = 0;
  private savedStorm = 0;
  schoolFromScene = false;
  startSchool() {
    const scene = phase() === 'scene' && flow.getSnapshot().context.scene === 'm4c';
    if (phase() !== 'title' && !scene) return;
    this.schoolFromScene = scene;
    if (!this.school) {
      const kit = this.cast.get('kit');
      const dot = this.cast.get('dot');
      if (!kit || !dot) throw new Error('Missing student cast');
      this.school = new SchoolRun(this.world.mats['body'], kit, dot);
      this.scene.add(this.school.group);
    }
    this.titleTime = this.world.sky.minutes;
    this.savedStorm = this.world.sky.storm;
    this.world.sky.minutes = 8 * 60;
    this.school.reset();
    this.camera.position.set(-185.2, 57.65, 48);
    flow.send({ type: 'SCHOOL' });
  }
  exitSchool() {
    if (!this.school || phase() !== 'school') return;
    this.school.group.visible = false;
    this.world.sky.minutes = this.titleTime;
    this.world.sky.storm = this.savedStorm;
    flow.send(this.schoolFromScene ? { type: 'REJOIN' } : { type: 'TITLE' });
  }

  /** Begins (or continues) play from the title screen. */
  async begin() {
    await this.audio.start();
    // a double click asks twice
    if (phase() !== 'title') return;
    const { settings, save } = useStore.getState();
    this.audio.levels(settings.music, settings.effects);
    state.set(Vitals, { health: 100, arrest: 0, cash: save.cash });
    this.combat.arms = UNARMED;
    for (const t of this.tigers) t.mesh.visible = !save.tigers.includes(t.index);
    for (const gun of save.guns) this.combat.give(gun, GUNS[gun].magazine * 4);
    const start = Math.min(save.chapter, 5);
    if (start >= 1 && start < 5) {
      const at = this.director.doorstep(start);
      this.player.teleport(at.x, at.y, at.z, 0);
    }
    this.rig.snap(this.player.position, this.player.heading);
    flow.send({ type: 'START' });
    this.director.start(start);
  }

  /** Runs `draw` on the game clock, at most `hz` times a second, until the returned function is called. */
  onDisplay(draw: () => void, hz = Infinity) {
    const display = { draw, every: 1 / hz, wait: 0 };
    this.displays.add(display);
    return () => {
      this.displays.delete(display);
    };
  }
  private readonly displays = new Set<{ draw: () => void; every: number; wait: number }>();
  private paint(dt: number) {
    for (const d of this.displays) {
      d.wait -= dt;
      if (d.wait > 0) continue;
      d.wait = d.every;
      d.draw();
    }
  }

  loop() {
    this.last = performance.now();
    void this.gfx.renderer.setAnimationLoop(() => {
      const now = performance.now();
      const passed = (now - this.last) / 1000;
      this.last = now;
      this.tick(Math.min(0.1, passed));
      this.gfx.render();
      this.gfx.govern(passed, performance.now() - now, this.camera);
    });
  }

  /** Advances the whole game by `dt` seconds. Deterministic apart from input, so tests can call it directly. */
  tick(dt: number) {
    const mode = phase();
    if (this.talking && mode === 'playing') this.faceGoal();
    this.talking = mode === 'scene';
    this.time += dt;
    U.t.value = this.time;
    const intent = this.input.read(this.player.vehicle !== null, dt);
    if (mode === 'playing') this.play(dt, intent);
    else if (mode === 'school' && this.school) {
      const active = !this.school.course.done;
      this.school.update(dt, this.camera, intent.x, intent.y);
      if (active && this.school.course.index === 4) useStore.getState().record({ school: true });
      if (intent.pressed.map) this.exitSchool();
    } else if (mode === 'title' || mode === 'loading') this.attract(dt);
    else if (mode === 'scene' || mode === 'choice' || mode === 'ending') this.converse(dt);
    if (mode === 'scene' && intent.pressed.enter) flow.send({ type: 'NEXT' });
    if (mode === 'scene' && intent.pressed.swap) flow.send({ type: 'SKIP' });
    if (mode === 'paused' && intent.pressed.map) flow.send({ type: 'RESUME' });
    this.fadeStep(dt);
    this.paint(dt);
    if (mode !== 'paused') {
      this.ambient(dt);
      fadeNotice(dt);
    }
    const v = this.player.vehicle;
    const rpm = v ? clamp((Math.abs(v.speed) % 13) / 13) * 0.7 + clamp(Math.abs(v.speed) / v.model.top) * 0.3 : 0;
    const siren = this.police.units.reduce(
      (loudest, u) => Math.max(loudest, 1 - u.car.position.distanceTo(this.player.position) / 130),
      0,
    );
    const ear = this.player.position;
    this.audio.update({
      rpm,
      load: v ? Math.abs(this.inputs.get(v)?.throttle ?? 0) : 0,
      riding: v !== null,
      slip: v?.slip ?? 0,
      rain: U.storm.value * exposure(ROOFS, ear.x, ear.y, ear.z),
      gust: U.gust.value * U.storm.value,
      siren: Math.max(0, siren),
      t: this.time,
      paused: mode === 'paused',
    });
  }

  /** After a conversation, turn towards the next objective so the player starts out looking the right way. */
  private faceGoal() {
    const { player, director } = this;
    const { target } = director;
    if (target && !player.vehicle)
      player.heading = Math.atan2(target.x - player.position.x, target.z - player.position.z);
    this.rig.snap(player.position, player.heading);
  }
  private talking = false;

  private fadeStep(dt: number) {
    if (this.fadeAt > 0) {
      this.fadeAt -= dt;
      this.veil = Math.min(1, this.veil + dt * 2.6);
      if (this.fadeAt <= 0) {
        this.afterFade?.();
        this.afterFade = null;
        this.rig.snap(this.player.position, this.player.heading);
      }
    } else this.veil = Math.max(0, this.veil - dt * 1.7);
  }

  /** Slow helicopter move behind the title. On wide screens the subject sits right of the nameplate. */
  private attract(dt: number) {
    const a = 3.5 + Math.sin(this.time * 0.035) * 0.42;
    const { camera } = this;
    camera.position.set(98 + Math.sin(a) * 104, 80 + Math.sin(this.time * 0.05) * 7, 4 + Math.cos(a) * 104);
    camera.fov = 42;
    camera.updateProjectionMatrix();
    camera.lookAt(98, 66, 4);
    if (camera.aspect > 1.2) camera.rotateY(0.2);
    camera.updateMatrixWorld();
    this.simulate(dt);
  }
  /** Cuts between the two people talking. Someone on the phone gets a close shot of their own face. */
  private film() {
    const { player } = this;
    const { scene, line } = flow.getSnapshot().context;
    const said = SCENES[scene]?.at(line);
    if (!said || player.vehicle) return false;
    const kit = player.position;
    const other = this.extras
      .map((e) => e.root)
      .filter((r) => r.position.distanceTo(kit) < 7)
      .toSorted((a, b) => a.position.distanceToSquared(kit) - b.position.distanceToSquared(kit))
      .at(0);
    const face = new Vector3();
    const eye = new Vector3();
    if (!other) {
      const h = player.heading;
      face.set(kit.x, kit.y + 1.42, kit.z);
      eye.set(kit.x + Math.sin(h + 0.5) * 2.2, kit.y + 1.55, kit.z + Math.cos(h + 0.5) * 2.2);
      this.rig.film(eye, face, 38);
      return true;
    }
    const between = new Vector3().subVectors(other.position, kit).setY(0);
    player.heading = Math.atan2(between.x, between.z);
    other.rotation.y = player.heading + Math.PI;
    const [speaker, listener] = said.who === 'kit' ? [kit, other.position] : [other.position, kit];
    const toward = new Vector3().subVectors(speaker, listener).setY(0).normalize();
    face.copy(speaker).setY(speaker.y + 1.36);
    eye
      .copy(listener)
      .addScaledVector(toward, -0.95)
      .add(new Vector3(toward.z * 0.62, 1.66, -toward.x * 0.62));
    this.rig.film(eye, face, 36);
    return true;
  }
  /** The last shot: morning over the hill, the campus and the harbour. */
  private vista() {
    this.world.sky.minutes = 6 * 60 + 34;
    const drift = Math.sin(this.time * 0.04) * 26;
    this.camera.position.set(214 + drift, 214, 452);
    this.camera.lookAt(40 + drift * 0.4, 40, -330);
    this.camera.fov = 46;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  private converse(dt: number) {
    this.player.person.aim = 0;
    this.audio.score(phase() === 'ending' ? 'title' : 'stealth');
    const p = this.player.position;
    this.inputs.clear();
    if (this.player.vehicle) this.inputs.set(this.player.vehicle, { throttle: 0, steer: 0, handbrake: true });
    this.simulate(dt);
    // a scene often starts on the very frame of a shot, whose flash would otherwise burn until the last line
    this.effects.update(dt, this.player.vehicle, new Quaternion().copy(this.camera.quaternion));
    this.player.velocity.set(0, this.player.velocity.y, 0);
    this.player.animate(dt, false);
    if (phase() === 'ending') {
      this.vista();
      return;
    }
    if (this.film()) return;
    this.rig.update(
      dt,
      { x: -dt * 0.05, y: 0 },
      { target: p, distance: this.player.vehicle ? 6.4 : 3.4, height: 1.45, fov: 44, behind: null, speed: 0 },
      false,
    );
  }

  /** A press of jump that no physics step has seen yet. On a fast screen most frames have none. */
  private leap = false;

  private simulate(dt: number, step?: (h: number) => void) {
    this.accumulator = Math.min(this.accumulator + dt, FIXED * 6);
    while (this.accumulator >= FIXED) {
      step?.(FIXED);
      this.vehicleRegistry.step(FIXED, U.wet.value, this.inputs);
      this.physics.timestep = FIXED;
      this.physics.step();
      this.accumulator -= FIXED;
    }
    const part = this.accumulator / FIXED;
    this.vehicleRegistry.sync(dt, this.camera.position, U.reach.value, part);
    if (step) this.player.settle(part);
  }

  private play(dt: number, intent: Intent) {
    const { player, rig, director } = this;
    const { settings } = useStore.getState();
    if (intent.pressed.map) {
      flow.send({ type: 'PAUSE' });
      return;
    }
    if (intent.pressed.guide) useStore.getState().set({ guide: !settings.guide });
    const pace = settings.sensitivity * steady(this.combat.aiming, this.combat.sight.foe);
    const look = {
      x: intent.lookX * pace,
      y: intent.lookY * pace * (settings.invert ? -1 : 1),
    };
    const v = player.vehicle;
    // AI drivers wrote their inputs last frame; only drop entries whose driver has gone
    for (const car of this.inputs.keys())
      if (!this.vehicleRegistry.has(car) || (car !== v && !this.driven(car))) this.inputs.delete(car);
    if (v)
      this.inputs.set(v, {
        throttle: clamp(-intent.y + intent.gas, -1, 1),
        steer: -intent.x,
        handbrake: intent.held.jump,
      });
    let hurt = 0;
    const lift = this.updraft();
    this.leap ||= intent.pressed.jump;
    this.simulate(dt, (h) => {
      const once: Intent = { ...intent, pressed: { ...intent.pressed, jump: this.leap } };
      hurt += player.step(h, once, rig.yaw, {
        windX: U.wind.value.x * U.gust.value,
        windZ: U.wind.value.y * U.gust.value,
        storm: U.storm.value,
        lift,
      });
      this.leap = false;
    });
    const photo = state.get(Camera35)?.active ?? false;
    this.combat.update(dt, intent, photo);
    player.animate(dt, photo);
    this.gunmen.update(
      dt,
      { position: player.position, speed: player.speed, alive: true, vehicle: v },
      this.camera.position,
    );
    this.footsteps(dt);
    this.unwedge(dt, intent);
    this.loot(intent.pressed.fire);
    this.score();
    this.traffic.update(dt, player.position, v, U.storm.value);
    this.crowd.update(dt, player.position, this.vehicleRegistry.all, v, U.storm.value);
    this.ram(v);
    this.justice(dt, hurt);
    director.update(dt, this.inputs);
    this.interact(intent);
    this.collectables(intent, photo);
    U.brake.value = damp(U.brake.value, v && (intent.y > 0.1 || intent.held.jump) && v.speed > 1 ? 1 : 0, 14, dt);
    U.speed.value = clamp(player.speed / 45);
    const fast = clamp(player.speed / 42);
    const big = v ? Math.max(5.2, v.model.half[2] * 2.35) : 4.4;
    const eye = v ? v.model.half[1] * 1.5 + 0.55 : 1.52;
    const aiming = this.combat.aiming && !v;
    // a ceiling overhead means a corridor, where a closer and wider shot shows more of the room
    const indoors =
      !v &&
      castWorld(
        this.physics,
        new Vector3(player.position.x, player.position.y + 1.9, player.position.z),
        new Vector3(0, 1, 0),
        5,
      ) !== null;
    const front = photo
      ? { distance: 0.4, fov: 34, side: 0 }
      : aiming
        ? { distance: indoors ? 2 : 2.5, fov: 48, side: 0.55 }
        : {
            distance: (indoors ? 3.1 : big) + fast * 2.6 + (player.mode === 'glide' ? 3 : 0),
            fov: (indoors ? 67 : 58) + fast * 20,
            side: this.combat.arms.held && !v ? 0.4 : 0,
          };
    rig.update(
      dt,
      look,
      {
        target: player.position,
        height: eye,
        behind: v || player.mode === 'glide' ? player.heading : null,
        speed: player.speed,
        ...front,
      },
      settings.shake,
    );
    // a camera pressed against a wall would otherwise look through the back of your own head
    if (!v && !photo) player.person.root.visible = rig.reach > 0.85;
    this.effects.update(dt, player.vehicle, new Quaternion().copy(this.camera.quaternion));
    this.report(dt);
  }

  /** Takes health away and says so. */
  private harm(amount: number) {
    if (amount <= 0) return;
    const vit = state.get(Vitals);
    if (!vit) return;
    state.set(Vitals, { health: Math.max(0, vit.health - amount) });
    this.unhurt = 0;
    this.audio.cue('hit', clamp(0.4 + amount / 30));
    this.rig.jolt(clamp(amount / 40));
  }
  /** Seconds since the last wound. */
  private unhurt = 99;
  /** Someone shot back. */
  private returned(s: Shot) {
    const d = this.player.position.distanceTo(s.from);
    this.effects.shot(s.from, s.to);
    this.combat.quiet = 0;
    this.audio.cue(
      s.gun === 'shotgun' ? 'shotgun-1' : `${s.gun}-${Math.random() < 0.5 ? 1 : 2}`,
      clamp(1 - d / 90) * 0.75,
    );
    this.crowd.scare(s.from.x, s.from.y, s.from.z, 55);
    if (!s.hit) {
      if (s.from.distanceTo(s.to) < GUNS[s.gun].range - 1) this.effects.puff(s.to, 0.28);
      return;
    }
    const v = this.player.vehicle;
    if (v) {
      v.health = Math.max(0, v.health - 5);
      this.audio.cue('metal-1', 0.6);
      this.harm(3);
    } else this.harm({ pistol: 9, smg: 6, shotgun: 17, rifle: 12 }[s.gun]);
  }
  /** The player's vehicle has knocked somebody over, which costs it a little speed. */
  private thump() {
    this.audio.crash(0.4);
    const v = this.player.vehicle;
    if (!v) return;
    // less than what counts as a crash
    const lost = clamp(v.speed * 0.15, -1.8, 1.8) * v.body.mass();
    v.body.applyImpulse(v.forward.clone().multiplyScalar(-lost), true);
  }
  /** Officers and gunmen the player's vehicle is touching, so that one collision counts once. */
  private under = new Set<object>();
  /** Knocks over officers and gunmen, who do not jump out of the way. */
  private ram(v: Vehicle | null) {
    const { police, gunmen } = this;
    const met = <T extends { person: Person }>(list: readonly T[]) =>
      list.filter(({ person }) => {
        if (!v) return false;
        const d = person.root.position.clone().sub(v.position);
        const across = d.x * v.forward.z - d.z * v.forward.x;
        return (
          Math.abs(d.y) < 3 && meet(d.x * v.forward.x + d.z * v.forward.z, across, v.speed, v.model.half) === 'hit'
        );
      });
    const guards = met(police.guards.filter((g) => g.down <= 0));
    const crew = met(gunmen.standing);
    for (const g of guards) {
      police.wound(g, 100);
      this.crime('officer');
      this.thump();
    }
    for (const g of crew) {
      if (this.under.has(g)) continue;
      gunmen.wound(g, 100);
      this.thump();
    }
    this.under = new Set(crew);
  }
  private readonly trodden = new Vector3();
  private struggle = 0;
  /** Gets you, or your vehicle, out of a gap you have been pushing against for a few seconds, or at once with T. */
  private unwedge(dt: number, intent: Intent) {
    const { player } = this;
    if (player.mode === 'glide') return;
    if (player.vehicle) {
      this.struggle = Math.abs(intent.y) + Math.abs(intent.gas) > 0.5 ? this.struggle + dt : 0;
      if (player.position.distanceTo(this.trodden) > 2.5) {
        this.trodden.copy(player.position);
        this.struggle = 0;
      }
      if (this.struggle < 6) return;
      this.struggle = 0;
      this.recover(player.vehicle);
      return;
    }
    const pushing = Math.hypot(intent.x, intent.y) > 0.5;
    this.struggle = pushing && player.busy <= 0 ? this.struggle + dt : 0;
    if (player.position.distanceTo(this.trodden) > 0.8) {
      this.trodden.copy(player.position);
      this.struggle = 0;
    }
    if (!intent.pressed.recover && (this.struggle < 2.5 || this.navigation.stand(player.position))) return;
    this.struggle = 0;
    const out = this.navigation.rescue(player.position);
    if (out)
      this.fade(() => {
        player.teleport(out.x, out.y + 0.2, out.z);
      });
  }
  private paced = 0;
  private footsteps(dt: number) {
    const { player } = this;
    if (player.vehicle || !player.grounded || player.speed < 0.6) return;
    this.paced += player.speed * dt;
    if (this.paced < (player.speed > 5 ? 1.5 : 0.82)) return;
    this.paced = 0;
    this.audio.cue(this.stride, 0.28 + player.speed * 0.03);
    this.stride = this.stride === 'step-1' ? 'step-2' : this.stride === 'step-2' ? 'step-3' : 'step-1';
  }
  private stride: 'step-1' | 'step-2' | 'step-3' = 'step-1';
  /** Walk over someone you have beaten to take their ammunition and cash. */
  private loot(trying: boolean) {
    const p = this.player.position;
    for (const g of this.gunmen.list) {
      if (g.down < 0.6 || g.looted || this.player.vehicle || g.person.root.position.distanceTo(p) > 1.9) continue;
      g.looted = true;
      const had = this.combat.arms.loaded[g.gun] !== undefined;
      this.combat.give(g.gun, Math.round(GUNS[g.gun].magazine * 1.5));
      this.audio.cue('rack', 0.7);
      const { save, record } = useStore.getState();
      record({ cash: save.cash + (g.boss ? 2000 : 80) });
      if (!had) notify(() => m.picked_up({ gun: gunName(g.gun) }), blank, 'good');
      else notify(() => m.picked_rounds({ count: Math.round(GUNS[g.gun].magazine * 1.5) }), blank, 'good');
      this.keepGuns();
    }
    const out = dry(this.combat.arms);
    const left = this.gunmen.list.find((g) => g.down >= 0 && !g.looted);
    if (out && (!this.spent || (trying && !state.get(Notice)?.seconds)))
      notify(m.ammo_out, left ? m.ammo_loot : this.gunmen.standing.length ? m.ammo_kick : m.ammo_later, 'bad');
    this.spent = out;
    if (this.director.step?.kind !== 'clear') return;
    if (out && left) this.effects.hover(left.person.root.position, 0.9);
    else this.effects.mark(null, 0);
  }
  /** Whether you were out of bullets a moment ago. */
  private spent = false;
  private keepGuns() {
    const own: Gun[] = ORDER.filter((x) => this.combat.arms.loaded[x] !== undefined);
    useStore.getState().record({ guns: own });
  }
  /** Chooses the music. */
  private score() {
    const step = this.director.step?.kind;
    const level = heatLevel(state.get(HeatState)?.points ?? 0);
    const fight = this.combat.quiet < 9 && (this.gunmen.standing.length > 0 || level >= 3);
    if (fight) this.audio.score('fight');
    else if (step === 'chase' || level >= 3) this.audio.score('chase');
    else if (step === 'clear' || step === 'cool') this.audio.score('stealth');
    else this.audio.score('walk');
  }

  /** Rising air over the campus edge and in the flight rings, so a good line keeps you up. */
  private updraft() {
    const p = this.player.position;
    if (this.player.mode !== 'glide') return 0;
    const slope = p.z < 40 && p.z > -150 ? 0.9 : 0.2;
    const c = this.director.step?.kind === 'rings' ? 1.1 : 0;
    return slope + c;
  }

  private justice(dt: number, fall: number) {
    const { player } = this;
    const v = player.vehicle;
    const vit = state.get(Vitals);
    if (!vit) return;
    let { health } = vit;
    health -= fall;
    this.unhurt = fall > 0 ? 0 : this.unhurt + dt;
    if (fall > 0) {
      this.rig.jolt(0.6);
      this.audio.crash(0.5);
    }
    for (const c of this.vehicleRegistry.all) {
      if (c.impact < 2.4 || !c.simulated) continue;
      c.health = Math.max(0, c.health - (c.impact - 2) * 1.7);
      if (c !== v) continue;
      this.rig.jolt(c.impact / 13);
      this.audio.crash(c.impact / 14);
      health -= Math.max(0, c.impact - 9) * 1.9;
      const q = this.director.quarry?.car;
      if (q && q.position.distanceTo(c.position) < c.model.half[2] + q.model.half[2] + 1.2)
        this.director.signal({ type: 'hit', amount: Math.min(34, c.impact * 4.2) });
      if (this.police.units.some((u) => u.car.position.distanceTo(c.position) < 5.5)) this.crime('ram');
      else if (c.impact > 5 && this.bolted <= 0) {
        this.crime('wreck');
        this.bolted = 2;
      }
    }
    this.bolted -= dt;
    for (const c of this.vehicleRegistry.all) {
      if (!c.simulated || c.health > 0 || c.burnt || this.director.quarry?.car === c) continue;
      c.burnt = true;
      if (c === v) player.leave(() => false);
      this.combat.explode(c.position.clone().setY(c.position.y + 0.8));
    }
    for (const c of this.vehicleRegistry.all)
      if (c.simulated && c.health < 42 && Math.random() < dt * (c.health < 15 ? 16 : 7))
        this.effects.puff(
          new Vector3()
            .copy(c.position)
            .addScaledVector(c.forward, c.model.half[2] * 0.75)
            .setY(c.position.y + 1),
          1.5,
        );
    if (v && v.slip > 4.2 && Math.random() < dt * 26)
      this.effects.puff(
        new Vector3()
          .copy(v.position)
          .addScaledVector(v.forward, -v.model.half[2] * 0.7)
          .setY(v.position.y + 0.25),
        0.9,
      );
    // read this late, so that the crimes above count
    const heat = state.get(HeatState);
    if (!heat) return;
    const force = forceFor(heat.points);
    const seen = this.police.update(dt, player, force, this.inputs);
    const cooled = cool(heat, dt, seen);
    const storm = stormFor(cooled.points, this.director.forecast);
    state.set(HeatState, { ...cooled, storm });
    const held = arrest(vit.arrest, dt, {
      distance: heat.points > 0 ? this.police.nearest : Infinity,
      speed: player.speed,
      riding: v !== null,
    });
    const drowned = player.position.y < -1.2;
    // explosions and bullets have already been taken off the stored value
    health -= vit.health - (state.get(Vitals)?.health ?? vit.health);
    if (health < 100 && this.unhurt > 5) health = Math.min(100, health + dt * 9);
    U.hurt.value = damp(U.hurt.value, clamp((60 - health) / 60) + held * 0.4, 5, dt);
    state.set(Vitals, { health: Math.max(0, health), arrest: held });
    if (held >= 1) this.fall('nicked');
    else if (health <= 0 || drowned) this.fall('wiped');
  }

  private fall(how: 'nicked' | 'wiped') {
    flow.send({ type: 'DOWN', how });
  }
  /** Back on your feet: on campus if you were caught, by the pond if you were hurt. */
  respawn() {
    const { save, record } = useStore.getState();
    record({ cash: Math.round(save.cash * 0.9) });
    state.set(HeatState, { points: 0, unseen: 0 });
    state.set(Vitals, { health: 100, arrest: 0 });
    this.unhurt = 99;
    this.police.clear();
    flow.send({ type: 'RESPAWN' });
    if (this.director.step) this.director.signal({ type: 'fail', reason: 'taken' });
    else
      this.fade(() => {
        this.player.leave(() => false);
        this.player.teleport(SPOTS.lilyPond.x, SPOTS.lilyPond.y, 82, 0);
      });
  }

  private driven(car: Vehicle) {
    return this.director.quarry?.car === car || this.police.units.some((u) => u.car === car);
  }

  /** Whether a wall or a railing stands between a vehicle and a place beside it. */
  private fenced({ x, y, z }: Vector3, toX: number, toZ: number) {
    const [dx, dz] = [toX - x, toZ - z];
    const d = Math.hypot(dx, dz);
    const dir = { x: dx / d, y: 0, z: dz / d };
    return castWorld(this.physics, { x, y: y + 0.8, z }, dir, d + 0.35, GROUP.world | GROUP.prop) !== null;
  }

  private interact(intent: Intent) {
    // on the way somewhere already, perhaps back to a checkpoint
    if (this.afterFade) return;
    const { player, director } = this;
    const p = player.position;
    let prompt = blank;
    if (player.vehicle) {
      const v = player.vehicle;
      if (intent.pressed.enter && Math.abs(v.speed) < 9) {
        player.leave(
          (x, z) =>
            beyond(x, z) > -0.5 ||
            FOOTPRINTS.some((f) => clearance(f, x, z) < 0) ||
            this.fenced(v.position, x, z) ||
            this.vehicleRegistry.all.some(
              (c) => c !== v && Math.abs(c.position.y - p.y) < 3 && beside(c, { x, z }) < 0.3,
            ),
        );
        v.occupied = false;
      }
      if (intent.pressed.horn) this.audio.honk(v.model.mass > 2400);
      if (intent.pressed.radio) {
        this.audio.tune(this.audio.station + 1);
        const s = STATIONS[this.audio.station];
        const { onAir } = this.audio;
        notify(
          () => nameOf(s),
          () => (onAir ? nameOf(onAir) : blank()),
        );
      }
      if (intent.pressed.recover || v.position.y < -1) this.recover(v);
      state.set(Prompt, { text: blank });
      return;
    }
    if (intent.pressed.kick) this.kick();
    const held = this.police.nearest < GRAB;
    if (!held && director.offer(p)) {
      if (intent.pressed.enter)
        this.fade(() => {
          const to = LIFTS[0].to;
          player.teleport(to.x, to.y, to.z, Math.PI);
          director.signal({ type: 'use', place: 'lift' });
        });
      return;
    }
    const car = this.vehicleRegistry.all
      .filter((c) => c.kind !== 'tram' && c.health > 0 && c.position.distanceTo(p) < c.model.half[2] + 1.9)
      .filter((c) => Math.abs(c.speed) < SLOW && beside(c, p) < 1.9)
      .toSorted((a, b) => beside(a, p) - beside(b, p))
      .at(0);
    const door = LIFTS.find((l) => Math.hypot(p.x - l.at.x, p.z - l.at.z) < 4 && Math.abs(p.y - l.at.y) < 3);
    const stop = STOPS.findIndex((s) => Math.hypot(p.x - s.at.x, p.z - s.at.z) < 4.5 && Math.abs(p.y - s.at.y) < 4);
    if (car && player.mode === 'foot') {
      prompt = () => (car.occupied ? m.enter_borrow : m.enter_vehicle)({ vehicle: nameOf(car.model) });
      // the press that got you out, or one made while being thrown off, must not put you in the next vehicle
      if (intent.pressed.enter && player.grounded) this.board(car);
    } else if (door) {
      prompt = door.text;
      if (intent.pressed.enter)
        this.fade(() => {
          player.teleport(door.to.x, door.to.y, door.to.z);
        });
    } else if (stop >= 0) {
      const next = STOPS[(stop + 1) % STOPS.length];
      prompt = () => m.train_to({ station: nameOf(next) });
      if (intent.pressed.enter)
        this.fade(() => {
          player.teleport(next.at.x, next.at.y + 0.3, next.at.z);
        });
    }
    const unarmed = dry(this.combat.arms);
    if (held) state.set(Prompt, { text: m.kick_free, kick: true });
    else if (unarmed && this.gunmen.standing.some((g) => g.person.root.position.distanceTo(p) < KICK.reach))
      state.set(Prompt, { text: m.kick_him, kick: true });
    else state.set(Prompt, { text: prompt, kick: false });
  }
  /** Kicks an officer, one of the crew or a bystander, in that order. It always works on an officer close enough to grab you. */
  private kick() {
    const { player, police, gunmen } = this;
    const p = player.position;
    if (police.nearest > KICK.reach && (!player.grounded || player.busy > 0)) return;
    player.act('kick', 0.75);
    const officer = police.kick(p);
    const foe = officer ?? gunmen.kick(p);
    if (foe) {
      const at = foe.person.root.position;
      player.heading = Math.atan2(at.x - p.x, at.z - p.z);
      this.audio.cue('hit', 0.7);
      if (!officer) return;
      state.set(Vitals, { arrest: 0 });
      this.crime('shove');
      return;
    }
    const [fx, fz] = [Math.sin(player.heading), Math.cos(player.heading)];
    const hit = this.crowd.walks.find((w) => {
      const at = w.person.root.position;
      return w.down <= 0 && Math.abs(at.y - p.y) < 1.5 && Math.hypot(at.x - p.x - fx, at.z - p.z - fz) < 1.3;
    });
    if (hit) {
      hit.down = 4.6;
      hit.person.play('fallA', 1.2, 0.08);
      this.crime('shove');
    }
  }
  private board(car: Vehicle) {
    car.release();
    if (car.occupied) this.crime('joyride');
    car.occupied = true;
    this.police.surrender(car);
    this.traffic.adopt(car);
    this.player.board(car);
    this.director.signal({ type: 'entered', vehicle: car.kind });
    notify(() => nameOf(car.model));
  }
  /** Puts a stranded vehicle back on the nearest street. */
  private recover(v: Vehicle) {
    const s = safeStreet(v.position.x, v.position.z);
    v.place(s.x, s.y + 0.6, s.z, s.heading);
  }

  private collectables(intent: Intent, photo: boolean) {
    const p = this.player.position;
    const { save, record } = useStore.getState();
    for (const t of this.tigers) {
      if (!t.mesh.visible) continue;
      t.mesh.rotation.y = this.time * 1.4;
      if (t.mesh.position.distanceTo(p) > 2.2 + (this.player.vehicle ? 2 : 0)) continue;
      t.mesh.visible = false;
      const tigers = collect(save.tigers, t.index);
      record({ tigers, cash: save.cash + 150 });
      notify(m.tiger_title, () => m.tiger_body({ found: tigers.length, total: TIGERS.length }), 'good');
    }
    if (intent.pressed.photo && this.player.mode === 'foot') {
      if (!photo) this.rig.level();
      state.set(Camera35, { active: !photo, hint: photo ? blank : m.photo_hint });
    }
    if (photo && (intent.pressed.jump || intent.pressed.enter)) this.shoot();
  }
  private shoot() {
    U.flash.value = 1.4;
    this.audio.crash(0.05);
    const { save, record } = useStore.getState();
    const view = this.camera.getWorldDirection(new Vector3());
    const framed = (x: number, y: number, z: number, max: number) => {
      const d = new Vector3(x, y, z).sub(this.camera.position);
      return d.length() < max && d.normalize().dot(view) > 0.9;
    };
    const { step } = this.director;
    if (step?.kind === 'photo') {
      const at = TARGETS[step.at];
      if (framed(at.x, at.y + 1, at.z, 60)) {
        this.director.signal({ type: 'photo', place: step.at });
        state.set(Camera35, { active: false, hint: blank });
      } else notify(m.photo_missed, m.photo_missed_body, 'bad');
      return;
    }
    const mark = LANDMARKS.find((l) => framed(l.x, l.y, l.z, l.r * 1.9));
    if (!mark) return;
    if (!save.photos.includes(mark.id)) record({ photos: collect(save.photos, mark.id), cash: save.cash + 80 });
    notify(() => nameOf(mark), mark.fact, 'good');
  }

  private ambient(dt: number) {
    const { sky, weather, harbour } = this.world;
    if (phase() === 'playing') sky.minutes += dt * 0.42;
    const target =
      phase() === 'playing' || phase() === 'scene'
        ? (state.get(HeatState)?.storm ?? 0)
        : phase() === 'school'
          ? 0.32
          : phase() === 'title' || phase() === 'loading'
            ? 0.08
            : this.director.forecast;
    sky.storm = damp(sky.storm, target, target < sky.storm ? 0.16 : 0.32, dt);
    weather.update(dt, sky.storm, this.time, this.camera.position);
    harbour.update(this.time, sky.storm);
    sky.dome.position.copy(this.camera.position);
    this.world.focus(this.camera.position);
    sky.update(
      phase() === 'school' && this.school
        ? this.school.ox.root.position
        : phase() === 'title' || phase() === 'loading'
          ? new Vector3(98, 55, -20)
          : this.player.position,
    );
    U.player.value.copy(this.player.position);
    this.appear();
    const farm = SPOTS.farm;
    const inside =
      this.player.position.y > 100 && Math.hypot(this.player.position.x - farm.x, this.player.position.z - farm.z) < 26;
    this.effects.hue.lerp(inside ? GROW_LAMP : PLAIN, 1 - Math.exp(-3.7 * dt));
    this.effects.light(this.player.position, this.camera.position, this.player.vehicle === null);
    for (const e of this.extras) if (e.root.position.distanceToSquared(this.camera.position) < 8000) e.update(dt);
    if (phase() === 'title' || phase() === 'loading') this.vehicleRegistry.sync(0, this.camera.position, U.reach.value);
  }

  /** Level of detail for people, and contact shadows for everyone and everything that moves. */
  private appear() {
    const eye = this.camera.position;
    const { player, vehicleRegistry, crowd, police, contactShadowPool, pedestrians } = this;
    const armed = [...police.guards, ...this.gunmen.list].map((g) => g.person);
    const people = [...this.extras, ...crowd.walks.map((w) => w.person), ...armed];
    for (const [i, p] of people.entries()) {
      const from = p.root.position.distanceTo(eye);
      p.seen(from, U.reach.value, i >= people.length - armed.length);
      if (p.mesh.visible || from < 60) p.root.updateWorldMatrix(true, true);
      if (from < 60) contactShadowPool.person(p, p.root.position.y, from, this.navigation.footing(p, p.root.position));
    }
    for (const w of crowd.walks) pedestrians.add(w.person);
    pedestrians.commit();
    if (!player.vehicle) {
      player.person.root.updateWorldMatrix(true, true);
      const { x, y, z } = player.position;
      let ground = y;
      if (y - groundY(x, z) > 1.2) {
        // in the air, or on a bridge or a roof
        const drop = castWorld(this.physics, { x, y: y + 0.5, z }, { x: 0, y: -1, z: 0 }, 200);
        ground = drop === null ? groundY(x, z) : y + 0.5 - drop;
      }
      contactShadowPool.person(player.person, ground, 0, this.navigation.footing(player.person, { x, y: ground, z }));
    }
    for (const c of vehicleRegistry.all) {
      if (c.position.distanceTo(eye) > 75) continue;
      contactShadowPool.under(
        c.position,
        c.footing,
        c.model.half[0] * 2.5,
        c.model.half[2] * 2.35,
        c.sole,
        c.model.wheels.length === 2 ? 0 : 0.55,
      );
    }
    contactShadowPool.commit();
  }

  private aloft = 0;
  private report(dt: number) {
    const { player } = this;
    const v = player.vehicle;
    const p = player.position;
    state.set(Clock, { minutes: Math.floor(this.world.sky.minutes) });
    state.set(
      Ride,
      v
        ? {
            name: v.model.name,
            zh: v.model.zh,
            kind: v.kind,
            speed: Math.round(Math.abs(v.speed) * 3.6),
            health: Math.round(v.health),
            tuned: this.audio.station,
          }
        : { name: '', zh: '', kind: '', speed: 0, health: 100, tuned: this.audio.station },
    );
    this.aloft = v || player.grounded ? 0 : this.aloft + dt;
    // as long as the umbrella needs, and too long for a kerb
    state.set(Stance, { doing: player.mode === 'glide' ? 'glide' : this.aloft > 0.18 ? 'air' : 'stand' });
    const place = placeAt(p.x, p.z);
    const near = roadsNear(p.x, p.z, 14)[0];
    const here =
      place && place.r < 80 ? place : near ? { id: near.road.id, name: near.road.name, zh: near.road.zh } : place;
    if (here && here.id !== state.get(Whereabouts)?.id)
      state.set(Whereabouts, { id: here.id, name: here.name, zh: here.zh });
    this.saved += dt;
    if (this.saved > 1) {
      this.saved = 0;
      state.set(Vitals, { cash: useStore.getState().save.cash });
    }
    this.gpsTimer -= dt;
    if (this.gpsTimer < 0) {
      this.gpsTimer = 1.2;
      const t = this.director.target;
      this.gps = t && v ? directions(p, t) : [];
    }
    this.tock -= dt;
    if (
      this.tock < 0 &&
      !v &&
      JUNCTIONS.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < j.r + 7 && Math.abs(j.y - p.y) < 4)
    ) {
      this.tock = 0.42;
      this.audio.crossing();
    }
    this.lift = heatLevel(state.get(HeatState)?.points ?? 0);
    // nobody should get out or under the ground, but whoever does is put back once, on a street and not on the same spot
    if (beyond(p.x, p.z) < 3 && p.y > terrainY(p.x, p.z) - (v ? 5 : 6)) return;
    if (v) this.recover(v);
    else if (p.y > 0) {
      const s = safeStreet(p.x, p.z);
      player.teleport(s.x, s.y + 0.3, s.z, s.heading);
    }
  }
  /** Every path that has to stay clear: the streets, and the flight through the rings with a few metres to spare. */
  lanes() {
    const { farm } = SPOTS;
    const line = [[farm.x, 109, 88] as const, ...COURSES['sky']];
    const flight = [-4, 0, 4].map((off) => ({
      name: 'flight',
      heights: [1, 4.5, 8],
      points: line.map(([x, y, z]): [number, number, number] => [x + off, y, z]),
    }));
    return [...lanes(), ...flight];
  }
  /** Every solid triangle of the scenery, by material, for the clipping checker and the navigation bake. */
  survey() {
    return this.world.scenery().map((mesh) => {
      const { index } = mesh.geometry;
      const position = mesh.geometry.getAttribute('position');
      return {
        name: mesh.name.startsWith('terrain|') ? 'planter' : mesh.name.split('|')[0],
        position: Float32Array.from(position.array),
        index: index ? Uint32Array.from(index.array) : Uint32Array.from({ length: position.count }, (_, i) => i),
      };
    });
  }
  /** Diagnostics for the end-to-end tests. */
  stats() {
    return {
      backend: this.gfx.backend,
      phase: phase(),
      cars: this.vehicleRegistry.all.length,
      people: this.crowd.walks.length,
      police: this.police.guards.length + this.police.units.length,
      gunmen: this.gunmen.standing.length,
      gun: this.combat.arms.held,
      loaded: this.combat.arms.held ? (this.combat.arms.loaded[this.combat.arms.held] ?? 0) : 0,
      health: state.get(Vitals)?.health ?? 0,
      level: this.lift,
      heat: state.get(HeatState)?.points ?? 0,
      x: this.player.position.x,
      y: this.player.position.y,
      z: this.player.position.z,
      speed: this.player.speed,
      mode: this.player.mode,
      mission: this.director.mission?.id ?? null,
      step: this.director.run?.step ?? -1,
    };
  }
}
const TIGER = tigerGeometry();
function tigerMesh(material: ConstructorParameters<typeof Mesh>[1]) {
  const tiger = new Mesh(TIGER, material);
  tiger.scale.setScalar(1.5);
  tiger.castShadow = true;
  return tiger;
}
