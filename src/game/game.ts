import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
/** Wires every system together and runs the frame loop. */
import {
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
} from 'three/webgpu';

import { createFirearms } from '../actors/people/firearm-factory';
import { PedestrianBatch } from '../actors/people/pedestrian-batch';
import { loadCharacterFlyweights, type CharacterFlyweight, Person, PERSON_REACH } from '../actors/people/person';
import { Player } from '../actors/people/player';
import { Drivers } from '../actors/vehicles/drivers';
import { directions } from '../actors/vehicles/road-network';
import { outsideStarSeafood, Traffic } from '../actors/vehicles/traffic';
import { tramPlatform } from '../actors/vehicles/tram-stops';
import type { Controls, Vehicle } from '../actors/vehicles/vehicle';
import { VehicleRegistry } from '../actors/vehicles/vehicle-registry';
import { castWorld, createPhysics, GROUP } from '../core/physics';
import { fading, livingShare, noticed } from '../core/rendering/detail';
import { detectTier, type Quality, type Tier, TIERS } from '../core/rendering/quality';
import { Graphics } from '../core/rendering/renderer';
import { U } from '../core/rendering/shared-uniforms';
import { blank, gunName, m, money, nameOf } from '../i18n';
import {
  ammoFor,
  CANISTERS,
  dry,
  GRAZE,
  type Gun,
  GUNS,
  isThrowable,
  KICK,
  ORDER,
  room,
  steady,
  UNARMED,
  WRECKER,
} from '../logic/arms';
import { asking } from '../logic/bribe';
import { bruise, DEADLY, meet } from '../logic/collision';
import { nerve, RECENT } from '../logic/difficulty';
import { type Boss, FARE, LEADERS, loss, purse, scrap, search, spoils } from '../logic/economy';
import { clearance } from '../logic/footprint';
import { thumbDrive } from '../logic/gait';
import { jumpDamage } from '../logic/glide';
import {
  arrest,
  cool,
  type Crime,
  eased,
  forceFor,
  GRAB,
  grabs,
  heatLevel,
  offend,
  SIGNALS,
  stormFor,
} from '../logic/heat';
import { clamp, damp, ease } from '../logic/math';
import { canBoard, findExit } from '../logic/mtr';
import { STATIONS } from '../logic/music';
import type { Stretch } from '../logic/network';
import {
  INITIAL_PRESIDENT_BMW,
  isOnHkuPremise,
  onPresidentBmwBoarded,
  onPresidentBmwDestroyed,
  onPresidentBmwSpawned,
  type PresidentBmwState,
  shouldSpawnPresidentBmw,
} from '../logic/president-bmw';
import { gap } from '../logic/ram';
import { collect, restock, saveArms } from '../logic/save';
import { exposure } from '../logic/shelter';
import { blocks } from '../logic/smoke';
import { COMEDOWN, TRIP } from '../logic/trip';
import { absorb, ARMOUR, mend, PATCH, patch } from '../logic/vitals';
import { announce } from '../state/events';
import { flow, phase } from '../state/flow-machine';
import { keepRecords } from '../state/ledger';
import {
  Camera35,
  Clock,
  Counter,
  fadeNotice,
  HeatState,
  type Label,
  Notice,
  notify,
  Prompt,
  Ride,
  Stance,
  Transit,
  unchanged,
  Vitals,
  Whereabouts,
  Atlas,
  world as state,
} from '../state/observable-traits';
import { earn, spend } from '../state/purse';
import { useStore } from '../state/settings';
import { Ballistics, type Shot } from '../systems/combat/ballistics';
import { Combat, gunshot } from '../systems/combat/combat';
import { type Gunman, Gunmen } from '../systems/combat/gunmen';
import { Police } from '../systems/combat/police';
import { BUSINESSES, Businesses } from '../systems/economy/businesses';
import { atlas, closeAtlas } from '../systems/input/atlas';
import { BUTTONS, InputAdapter, type Intent } from '../systems/input/input-adapter';
import { pressButton } from '../systems/input/press-button';
import { Crowd } from '../systems/navigation/crowd';
import { NavigationFacade, type Spot } from '../systems/navigation/navigation-facade';
import { AudioFacade } from '../systems/presentation/audio-facade';
import { CameraRig } from '../systems/presentation/camera';
import { Cigarettes } from '../systems/presentation/cigarettes';
import { ContactShadowPool } from '../systems/presentation/contact-shadow-pool';
import {
  Effects,
  GROW_LAMP,
  holdallGeometry,
  PLAIN,
  tigerColumn,
  tigerGeometry,
} from '../systems/presentation/effects';
import { Gore } from '../systems/presentation/gore';
import { ROOFS } from '../world/atmosphere/lightmap';
import { SPOTS } from '../world/buildings/campus';
import { SHAW } from '../world/buildings/campus-centennial';
import { FOOTPRINTS } from '../world/buildings/city';
import { beyond, closed, groundY, placeAt, roadName, roadsNear, safeStreet, terrainY } from '../world/layout';
import { KET_EXITS } from '../world/smithfield';
import { blastBins, kickBin, shootBins, stepBins } from '../world/streets/bins';
import { blastFences, shootFences, stepFences } from '../world/streets/fences';
import { JUNCTIONS } from '../world/streets/junctions';
import { stepLamps } from '../world/streets/lamps';
import { lanes } from '../world/streets/roads';
import { breathe, buildWorld, type World } from '../world/world';
import { Accidents } from './accidents';
import { Director } from './director';
import { Herd } from './herd';
import { Jobs, JOB_STARTS } from './jobs';
import { exitSpot, nearestMtrStation } from './mtr';
import { Odometer } from './odometer';
import { COURSES, LANDMARKS, SCENES, syncTargets, TARGETS, TIGERS } from './story';
import { Wat } from './wat';

const FIXED = 1 / 60;
/** Seconds after a kick in which another one counts as fighting on. */
const PATIENCE = 6;
const UP = new Vector3(0, 1, 0);
/** Metres from Max Chung, or from the gang you have to beat, within which nobody calls the police about shots. */
const TOWN = 100;
/** Seconds a boss's bundle stays, and then for as long as you are within so many metres. */
const STAY = 300;
const BESIDE = 60;
/** A vehicle going faster than this, in m/s, cannot be got into. */
const SLOW = 3;
/** How far a spot is from the bodywork of a vehicle, in metres, or how far inside as a negative number. */
const beside = ({ position: { x, z }, heading: ry, model: { half } }: Vehicle, at: { x: number; z: number }) =>
  clearance({ x, z, ry, w: half[0] * 2, d: half[2] * 2 }, at.x, at.z);
const LIFTS = [
  // you step out on the roof facing the farm
  { at: SPOTS.liftBase, to: { ...SPOTS.liftRoof, y: SPOTS.liftRoof.y + 0.2 }, heading: SHAW.ry, text: m.lift_up },
  { at: SPOTS.liftRoof, to: SPOTS.liftApproach, text: m.lift_down },
];
/** Parked directly outside the HKU Main Building entrance, facing +Z towards the portico. */
const PRESIDENT_BMW_SPOT = { x: SPOTS.forecourt.x + 10.5, z: SPOTS.forecourt.z - 2, heading: 0 } as const;
export type Progress = (label: Label, amount: number) => void;

/** Every copy of an instanced mesh, where it stands, as one geometry. */
function placed(mesh: InstancedMesh) {
  const at = new Matrix4();
  return mergeGeometries(
    Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, at);
      return mesh.geometry.clone().applyMatrix4(at);
    }),
  );
}

/** Whether two vehicles are bumper to bumper. */
const touch = (a: Vehicle, b: Vehicle) => a !== b && Math.abs(a.position.y - b.position.y) < 2 && gap(a, b) < 0.35;

export class Game {
  readonly inputs = new Map<Vehicle, Controls>();
  gps: Stretch[] = [];
  /** The corners of the way to the target for someone on foot. */
  walk: Spot[] = [];
  private accumulator = 0;
  private last = performance.now();
  private time = 0;
  private bolted = 0;
  /** Seconds until another knock counts as a crash of its own. */
  private dazed = 0;
  private lift = 0;
  private fadeAt = 0;
  private afterFade: (() => void) | null = null;
  /** What each boss leaves beside him when he falls, and how long it has lain there. */
  readonly bundles = new Map<Boss, { mesh: Mesh; age: number }>();
  private readonly tigers: { mesh: Mesh; index: number }[] = [];
  private gpsTimer = 0;
  private tock = 0;
  /** Black-out amount for transitions, 0–1. */
  veil = 0;
  /** Persistent state for the President's BMW spawn, first-board T8 trigger and 2-hour cooldown. */
  presidentBmw: PresidentBmwState = INITIAL_PRESIDENT_BMW;
  presidentCar: Vehicle | null = null;
  /** Pending HKU-premise ambulance call triggered by hitting a pedestrian with the President's BMW. */
  private hkuCall: Vector3 | null = null;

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
    readonly pedestrians: PedestrianBatch,
    private readonly drivers: Drivers,
    private readonly contactShadowPool: ContactShadowPool,
    ballistics: Ballistics,
    guns: ReturnType<typeof createFirearms>,
  ) {
    this.gore = new Gore(navigation);
    effects.group.add(this.gore.group, this.cigarettes.mesh);
    this.combat = new Combat({
      gore: this.gore,
      ballistics,
      camera,
      rig,
      player,
      gunmen,
      police,
      crowd,
      traffic,
      cars: vehicleRegistry,
      effects,
      audio,
      input,
      material: world.mats['body'],
      guns,
      crime: (c) => {
        // nobody calls the police about the shots in a fight they already know about, nor over a stray one that hits a bystander
        const { step, target } = this.director;
        const near = step?.kind === 'clear' && target && this.player.position.distanceTo(target) <= TOWN;
        const known = near || this.wat.far <= TOWN;
        if (!known || (c !== 'gunfire' && (c !== 'assault' || !this.gunmen.standing.length))) this.crime(c);
      },
      blasted: (at) => {
        blastBins(this.physics, at, this.clatter);
        blastFences(at, this.clatter);
      },
      struck: (v, amount) => {
        if (this.director.quarry?.car === v) this.director.signal({ type: 'hit', amount });
      },
      hurt: (amount) => {
        this.harm(amount);
      },
      threw: (gun) => {
        announce({ type: 'threw', gun });
        this.keepGuns();
      },
    });
    this.businesses = new Businesses(world.mats['body'], {
      position: player.position,
      riding: () => player.vehicle !== null,
      arms: () => this.combat.arms,
      health: () => state.get(Vitals)?.health ?? 0,
      armour: () => useStore.getState().save.armour,
      cash: () => useStore.getState().save.cash,
      give: (gun, count) => {
        this.combat.give(gun, count);
        this.keepGuns();
      },
      heal: () => {
        state.set(Vitals, { health: 100 });
      },
      protect: () => {
        useStore.getState().record({ armour: ARMOUR });
      },
      dose: () => {
        if (this.trip === 0) this.tripStarted = this.played;
        this.trip += TRIP;
      },
      threatening: (at) => {
        const to = at.clone().sub(camera.position).normalize();
        return this.combat.aiming && to.dot(camera.getWorldDirection(new Vector3())) > 0.9;
      },
      browsing: () => {
        this.holdMouse();
      },
      level: () => heatLevel(state.get(HeatState)?.points ?? 0),
      robbery: (haul) => {
        this.crime(haul);
        this.keep();
        // whoever is behind the counter is not drawn as anybody, so either voice will do
        this.audio.scream(this.businesses, undefined, 1, false);
      },
    });
    scene.add(this.businesses.group);
    const answer = (s: Shot) => {
      this.returned(s);
    };
    effects.onShot = (from, to) => {
      shootBins(this.physics, from, to, this.clatter);
      shootFences(from, to, this.clatter);
    };
    gunmen.onShot = answer;
    gunmen.onFall = (who, { person: { root }, heading }) => {
      const { x, y, z } = root.position;
      const chest = new Vector3(x, y + 1, z);
      // on whichever side of him has room
      const side = [2, -2]
        .map((d) => navigation.stand({ x: x + Math.cos(heading) * d, y, z: z - Math.sin(heading) * d }))
        .find((s) => s && ballistics.open(chest, new Vector3(s.x, s.y + 1, s.z)));
      this.leave(who, side ?? { x, y, z });
    };
    police.onShot = answer;
    ballistics.nerve = () =>
      nerve(this.falls.filter((at) => this.played - at < RECENT).length, useStore.getState().save.chapter);
    this.crowd.stages = Object.values(TARGETS);
    police.round = (at, beat) => this.crowd.round(at, beat);
    police.onAbandoned = (car) => {
      this.traffic.adopt(car);
    };
    police.gun = () => this.combat.arms.held !== null;
    police.onShoved = () => {
      this.crime('shove');
    };
    this.director = new Director({
      vehicleRegistry: this.vehicleRegistry,
      player: this.player,
      effects: this.effects,
      setMinutes: (minutes) => {
        this.world.sky.minutes = minutes;
      },
      heat: (points) => {
        this.heat(points);
      },
      fade: (then) => {
        this.fade(then);
      },
      clearPolice: () => {
        this.police.clear();
      },
      clearFire: () => {
        this.combat.fire.clear();
      },
      gunmen,
      hidden: (at, radius, count) =>
        Array.from({ length: count * 8 }, () => navigation.wander(at, radius))
          .filter((q) => q !== null)
          .map(({ x, y, z }) => new Vector3(x, y, z))
          .filter((q) => q.distanceTo(this.player.position) > 7 && !gunmen.watched(q))
          .slice(0, count),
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
    progress(m.load_physics, 0.47);
    await breathe();
    const physics = await createPhysics();
    progress(m.load_people, 0.58);
    await breathe();
    const { cast, clothe } = await loadCharacterFlyweights(w.person, q.lite);
    const flyweight = (n: string): CharacterFlyweight => {
      const l = cast.get(n);
      if (!l) throw new Error(`No look ${n}`);
      return l;
    };
    await breathe();
    const navigation = await NavigationFacade.load(physics);
    await breathe();
    const guns = createFirearms();
    const vehicleRegistry = new VehicleRegistry(physics, fading(w.mats['body']), q.lite, fading(w.mats['window']));
    const player = new Player(physics, flyweight('kit'), w.mats['body']);
    const effects = new Effects();
    scene.add(vehicleRegistry.group, player.group, effects.group);
    const contactShadowPool = new ContactShadowPool(w.mats['contactShadow']);
    const pedestrians = new PedestrianBatch(cast, clothe, q.people + q.cars);
    const drivers = new Drivers(cast);
    scene.add(contactShadowPool.mesh, pedestrians.mesh);
    const camera = new PerspectiveCamera(60, 1, 0.3, 5200);
    const ballistics = new Ballistics(physics, vehicleRegistry);
    await breathe();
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
      drivers,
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
    // the mouse looks around during play and is free for buttons at every other moment, a counter's menu included
    flow.subscribe(() => {
      game.holdMouse();
    });
    state.onChange(Atlas, () => {
      game.holdMouse();
    });
    state.onChange(Transit, () => {
      game.holdMouse();
    });
    game.input.onLost = () => {
      flow.send({ type: 'PAUSE' });
    };
    // a phone has no captured mouse to lose, so switching to another app has to pause by itself
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      flow.send({ type: 'PAUSE' });
      game.keep();
    });
    window.addEventListener('pagehide', ({ persisted }) => {
      game.keep();
      if (!persisted) gfx.release();
    });
    progress(m.load_ready, 0.99);
    await breathe();
    // one of everybody, so that no face is new to the graphics chip when it comes round a corner
    const everyone = [...cast.values()].map((l) => new Person(l));
    for (const p of everyone) scene.add(p.root);
    game.tick(1 / 60);
    await breathe();
    for (const p of everyone) pedestrians.add(p);
    pedestrians.commit();
    pedestrians.mesh.perObjectFrustumCulled = false;
    await gfx.warm(
      scene,
      camera,
      () => {
        w.sky.shadows.redraw();
      },
      breathe,
    );
    pedestrians.mesh.perObjectFrustumCulled = true;
    for (const p of everyone) p.dispose();
    progress(m.load_ready, 1);
    return game;
  }
  readonly director: Director;
  readonly combat: Combat;
  readonly gore: Gore;
  readonly businesses: Businesses;
  readonly jobs = new Jobs(this);
  readonly wat = new Wat(this);
  readonly herd = new Herd(this);
  readonly accidents = new Accidents(this);
  private readonly odometer = new Odometer();
  private readonly cigarettes = new Cigarettes();

  private cry(person: Person, hurt: boolean) {
    const { root, flyweight } = person;
    const near = clamp(1 - root.position.distanceTo(this.player.position) / 45);
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const pan = root.position.clone().sub(this.camera.position).normalize().dot(right);
    this.audio.scream(person, flyweight.female, near, hurt, pan);
  }

  /** Whether a pedestrian hit by the player's President's BMW happened on HKU premises. */
  private presidentHkuHit(w: { person: Person }) {
    if (this.player.driving?.kind !== 'bmw') return false;
    const { x, y, z } = w.person.root.position;
    return isOnHkuPremise(x, y, z, placeAt(x, z)?.id ?? null);
  }

  /** Spawns the single President's BMW outside the HKU Main Building main entrance. */
  spawnPresidentBmw() {
    const { x, z, heading } = PRESIDENT_BMW_SPOT;
    const y = Math.max(groundY(x, z), SPOTS.forecourt.y + 0.05) + 0.15;
    const v = this.vehicleRegistry.spawn('bmw', x, y, z, heading, true);
    v.pinned = true;
    this.presidentCar = v;
    this.presidentBmw = onPresidentBmwSpawned();
    return v;
  }

  private populate(body: Parameters<typeof tigerMesh>[0], flyweight: (n: string) => CharacterFlyweight) {
    this.world.weather.onThunder = (p) => {
      this.audio.thunder(p);
    };
    this.traffic.onBell = (at) => {
      const d = at.distanceTo(this.player.position);
      if (d < 110) this.audio.dingDing(1 - d / 120);
    };
    this.crowd.onBump = (w) => {
      announce({ type: 'knocked', victim: 'bystander' });
      if (this.presidentHkuHit(w)) this.hkuCall = w.person.root.position.clone();
      else this.crime('bump');
      this.thump();
    };
    this.crowd.onCry = ({ person }, hurt) => {
      this.cry(person, hurt);
    };
    this.crowd.onWound = ({ person, dead }, bleeds) => {
      this.cry(person, true);
      const { x, y, z } = person.root.position;
      if (bleeds) this.gore.spray(new Vector3(x, y + 1.1, z), new Vector3(), 8);
      if (dead >= 0) this.combat.bled(person);
    };
    this.crowd.onKill = (w) => {
      w.purse = true;
      announce({ type: 'killed', victim: 'bystander', weapon: 'vehicle', cause: 'impact' });
      if (this.presidentHkuHit(w)) this.hkuCall = w.person.root.position.clone();
      else this.crime('murder');
      this.thump();
      this.maim(w.person, this.player.vehicle);
    };
    for (const [index, p] of TIGERS.entries()) {
      const mesh = tigerMesh(body);
      mesh.position.set(...p);
      this.scene.add(mesh);
      this.tigers.push({ mesh, index });
    }
    const holdall = holdallGeometry();
    for (const who of LEADERS) {
      const mesh = new Mesh(holdall, body);
      mesh.castShadow = true;
      const column = new CylinderGeometry(0.2, 0.4, 4.5, 12, 1, true).translate(0, 2.25, 0);
      mesh.add(new Mesh(column, this.effects.beacon.material));
      mesh.visible = false;
      this.scene.add(mesh);
      this.bundles.set(who, { mesh, age: 0 });
    }
    // the regulars: people with somewhere to be in the story
    const cafe = TARGETS['cafe'];
    // nothing can be asked of the physics before its first step, and they would stand at the heights written here
    this.physics.step();
    for (const [name, x, y, z, ry, clip] of [
      ['lin', cafe.x - 1.6, cafe.y, cafe.z - 0.4, 0.3, 'talkF'],
      ['dot', SPOTS.courtyard.x + 1.5, SPOTS.courtyard.y, SPOTS.courtyard.z - 1.7, 0.9, 'talkF'],
      ['bing', 71.6, 11.9, -200.4, Math.PI / 2, 'talkF'],
      ['dot', -81.6, 162.4, 401.5, 2.2, 'look'],
    ] as const) {
      const p = new Person(flyweight(name));
      p.root.position.set(x, this.navigation.floor({ x, y, z }), z);
      p.root.rotation.y = ry;
      p.play(clip);
      p.root.name = name;
      this.scene.add(p.root);
      this.extras.push(p);
    }
    for (const [x, z, a, kind] of [
      [JOB_STARTS.taxi.x, JOB_STARTS.taxi.z, Math.PI / 2, 'taxi'],
      [-15, -65.6, Math.PI / 2, 'sedan'],
      [43, -20, 0, 'sedan'],
      [43, -27, 0, 'sedan'],
      [30, -330, 0.3, 'van'],
      // at the doors of the wholesale market
      [-122, -366, 0, 'van'],
      [-50, -374, 0, 'van'],
      [-26, -374, 0, 'van'],
      [40, -383, 0, 'van'],
      [-103, 367, 1.4, 'sedan'],
    ] as const) {
      const v = this.vehicleRegistry.spawn(kind, x, groundY(x, z) + 0.2, z, a, true);
      v.pinned = true;
    }
    this.spawnPresidentBmw();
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
    if (c === 'murder') this.killings += 1;
    if (h) this.heat(offend(h, c, this.risen).points);
  }
  /** People and officers killed since the police last lost interest. */
  killings = 0;
  /** Seconds since the signal last went up. */
  risen = 99;
  /** Seconds since you last kicked an officer. */
  private kicked = 99;
  private heat(points: number) {
    const before = heatLevel(state.get(HeatState)?.points ?? 0);
    state.set(HeatState, { points, unseen: 0 });
    this.police.alert();
    this.keepHeat(before, points);
    if (heatLevel(points) <= before) return;
    this.risen = 0;
    announce({ type: 'signalled', signal: SIGNALS[heatLevel(points)] });
  }

  /** Saves the signal as it changes, because a browser that crashes never says goodbye. */
  private keepHeat(before: number, points: number) {
    if (heatLevel(points) !== before) useStore.getState().record({ heat: points });
  }

  /** Begins (or continues) play from the title screen. */
  begin() {
    // a double click asks twice
    if (phase() !== 'title') return;
    // not waited for: Firefox on a computer with no sound device never answers
    void this.audio.start();
    this.director.start(this.setOut());
  }

  /** Leaves the title screen with what the save says you have. Returns the chapter you are on. */
  setOut() {
    keepRecords();
    const { settings, save } = useStore.getState();
    this.audio.levels(settings.music, settings.effects);
    state.set(Vitals, { health: 100, arrest: 0 });
    this.closeMtr();
    this.combat.arms = UNARMED;
    // a new go starts with no old smoke, fire or bombs hanging about
    this.combat.fire.clear();
    for (const t of this.tigers) t.mesh.visible = !save.tigers.includes(t.index);
    for (const gun of save.guns) this.combat.give(gun, restock(save, gun));
    for (const gun of CANISTERS) if (save[gun] > 0) this.combat.give(gun, restock(save, gun));
    state.set(HeatState, { points: save.heat, unseen: 0 });
    for (const [id, left] of Object.entries(save.shut)) this.businesses.shut.set(id, left);
    const start = Math.min(save.chapter, 5);
    if (start >= 1 && start < 5) {
      const at = this.director.doorstep(start);
      this.player.teleport(at.x, at.y, at.z, 0);
    }
    this.rig.snap(this.player.position, this.player.heading);
    flow.send({ type: 'START' });
    return start;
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
      // a painting covers the title and the loading screen, so there is nothing to draw
      if (phase() === 'title' || phase() === 'loading') return;
      this.gfx.render();
      this.gfx.govern(passed, performance.now() - now, this.camera);
    });
  }

  /** Whether somebody has rung for an ambulance that has not found room to set out. */
  private called = false;
  /** Advances the whole game by `dt` seconds. Deterministic apart from input, so tests can call it directly. */
  tick(dt: number) {
    const mode = phase();
    if (this.talking && mode === 'playing') this.faceGoal();
    this.talking = mode === 'scene';
    this.effects.markers(!this.talking);
    this.time += dt;
    U.t.value = this.time;
    const intent = this.input.read(this.player.vehicle !== null, dt);
    const waiting = atlas(mode, intent);
    const clouds = this.combat.fire.smoke.clouds;
    const smoky = clouds.some(outsideStarSeafood);
    if (mode === 'playing') {
      if (!waiting) this.play(dt, intent);
    } else if (mode === 'title' || mode === 'loading') this.simulate(dt);
    else if (mode === 'scene' || mode === 'choice' || mode === 'ending') this.converse(dt);
    else if (mode === 'down') this.aftermath(dt, intent);
    if (smoky && !clouds.some(outsideStarSeafood)) this.called = true;
    if (this.called) this.called = !this.traffic.dispatchAmbulance(this.player.position);
    if (this.hkuCall && this.traffic.dispatchAmbulanceNear(this.hkuCall, this.player.position)) this.hkuCall = null;
    if (mode === 'scene' && (intent.pressed.enter || intent.confirm)) flow.send({ type: 'NEXT' });
    if (mode === 'scene' && intent.pressed.swap) flow.send({ type: 'SKIP' });
    if (mode !== 'playing' && mode !== 'loading' && mode !== 'scene') pressButton(intent);
    if (mode === 'paused' && (intent.pressed.map || intent.pressed.chart)) flow.send({ type: 'RESUME' });
    // what a fade ends in waits with the rest of the world
    if (mode !== 'paused' && !waiting) this.fadeStep(dt);
    this.paint(dt);
    if (mode !== 'paused') {
      this.ambient(dt);
      fadeNotice(dt);
    } else U.flash.value = 0; // or lightning would stand still, at its brightest, behind the menu
    const v = this.player.vehicle;
    const rails = v?.kind === 'tram';
    const pace = v ? clamp(Math.abs(v.speed) / v.model.top) : 0;
    // a tram has no gears to change
    const rpm = v && !rails ? clamp((Math.abs(v.speed) % 13) / 13) * 0.7 + pace * 0.3 : pace;
    const ear = this.player.position;
    let siren = 0;
    for (const { car } of this.police.units) siren = Math.max(siren, 1 - car.position.distanceTo(ear) / 130);
    // The ambulance keeps wailing even at rest or with the player at the wheel.
    for (const car of this.vehicleRegistry.all)
      if (car.kind === 'ambulance' && !car.burnt) siren = Math.max(siren, 1 - car.position.distanceTo(ear) / 130);
    this.audio.update({
      rpm,
      rails,
      load: v ? Math.abs(this.inputs.get(v)?.throttle ?? 0) : 0,
      // a cow has neither an engine nor a radio
      riding: v !== null && v.kind !== 'cow',
      slip: v?.slip ?? 0,
      rain: U.rain.value * exposure(ROOFS, ear.x, ear.y, ear.z),
      gust: U.gust.value * U.storm.value,
      siren,
      t: this.time,
      paused: mode === 'paused' || waiting,
    });
  }

  /** After a conversation, turn towards the next objective so the player starts out looking the right way. */
  private faceGoal() {
    const { player, director } = this;
    const target = this.wat.here ? this.wat.boss?.person.root.position : director.target;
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
        const then = this.afterFade;
        this.afterFade = null;
        then?.();
        this.rig.snap(this.player.position, this.player.heading);
      }
    } else this.veil = Math.max(0, this.veil - dt * 1.7);
  }

  /** Cuts between the two people talking. A caller is not there, so the shot stays on Kit. */
  private film() {
    const { player } = this;
    const { scene, line } = flow.getSnapshot().context;
    const lines = SCENES[scene];
    const said = lines?.at(line);
    if (!said || player.vehicle) return false;
    const kit = player.position;
    const people = [...this.extras, ...this.gunmen.standing.map((g) => g.person)];
    // the speaker's own body, or for Kit's lines the body of whoever in the scene is there with him
    const other = (said.who === 'kit' ? lines : [said])
      .filter((l) => !l.phone)
      .flatMap((l) => people.filter((e) => e.root.name === l.who))
      .map((e) => e.root)
      .find((r) => r.position.distanceTo(kit) < 30);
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
    const [speaker, hearer] = said.who === 'kit' ? [kit, other.position] : [other.position, kit];
    const toward = new Vector3().subVectors(speaker, hearer).setY(0).normalize();
    // from no more than a few metres away, so that a speaker across the yard still fills the shot
    const listener = new Vector3().subVectors(hearer, speaker).clampLength(0, 3).add(speaker);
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
    this.combat.fumble();
    if (phase() === 'ending') this.audio.score('title');
    else this.score(true);
    const p = this.player.position;
    this.inputs.clear();
    if (this.player.driving) this.inputs.set(this.player.driving, { throttle: 0, steer: 0, handbrake: true });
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

  /** The street goes on without you once you are down: wrecks burn, people run, and whoever fell stays there. */
  private aftermath(dt: number, intent: Intent) {
    const { player } = this;
    const wiped = flow.getSnapshot().context.how === 'wiped';
    const still: Intent = { ...intent, x: 0, y: 0, pressed: { ...intent.pressed, jump: false } };
    this.combat.fumble();
    this.inputs.clear();
    this.simulate(dt, (h) => {
      this.traffic.update(h, player.position, player.vehicle, U.storm.value, this.inputs);
      if (wiped) player.busy = 1;
      player.step(h, still, this.rig.yaw, { windX: 0, windZ: 0, storm: 0, lift: 0 });
    });
    this.combat.fire.update(dt, U.storm.value, this.camera.quaternion, player.position, player.vehicle);
    if (wiped && !player.vehicle) player.person.play('fallB', 1, 0.08);
    player.animate(dt, false);
    this.crowd.update(dt, player.position, this.vehicleRegistry.all, null, U.storm.value);
    this.rig.update(
      dt,
      { x: -dt * 0.05, y: 0 },
      { target: player.position, distance: 6.4, height: 1.45, fov: 58, behind: null, speed: 0 },
      useStore.getState().settings.shake,
    );
    this.effects.update(dt, player.vehicle, new Quaternion().copy(this.camera.quaternion));
  }

  private readonly clatter = (at: Vector3) => {
    this.audio.cue('metal-1', clamp(1 - at.distanceTo(this.player.position) / 60));
  };

  /** A press of jump that no physics step has seen yet. On a fast screen most frames have none. */
  private leap = false;

  private simulate(dt: number, step?: (h: number) => void) {
    this.accumulator = Math.min(this.accumulator + dt, FIXED * 6);
    while (this.accumulator >= FIXED) {
      step?.(FIXED);
      this.vehicleRegistry.step(FIXED, U.wet.value, this.inputs);
      const fell = stepLamps(FIXED, this.physics, this.vehicleRegistry.all, (at) => {
        this.effects.sparks(at);
        this.audio.cue('metal-2', clamp(1 - at.distanceTo(this.player.position) / 60));
      });
      if (fell) this.world.sky.shadows.expire(false);
      stepBins(FIXED, this.physics, this.vehicleRegistry.all, this.player.position, this.clatter);
      if (stepFences(FIXED, this.vehicleRegistry.all, this.camera, this.clatter)) this.world.sky.shadows.expire(false);
      this.physics.timestep = FIXED;
      this.physics.step();
      this.accumulator -= FIXED;
    }
    const part = this.accumulator / FIXED;
    this.vehicleRegistry.sync(dt, this.camera.position, livingShare(), part);
    if (step) this.player.settle(part);
  }

  private play(dt: number, intent: Intent) {
    const { player, rig, director } = this;
    const { settings } = useStore.getState();
    // a counter's menu or the MTR map takes Esc for itself, to close
    if (intent.pressed.map && !state.get(Counter)?.id && !state.get(Transit)?.open) {
      flow.send({ type: 'PAUSE' });
      return;
    }
    // with the camera up these two take the picture and nothing else, except that a jump in the air still opens the umbrella
    const photo = state.get(Camera35)?.active ?? false;
    const shutter = photo && (intent.pressed.jump || intent.pressed.enter);
    if (photo) {
      intent.pressed.enter = false;
      intent.pressed.kick = false;
      if (player.grounded) intent.pressed.jump = false;
    }
    this.wearOff(dt);
    this.steerMtr(intent);
    this.businesses.update(dt, intent);
    if (this.presidentCar && !this.vehicleRegistry.has(this.presidentCar)) {
      this.presidentCar = null;
      this.presidentBmw = onPresidentBmwDestroyed(this.presidentBmw, this.world.sky.minutes);
    }
    if (shouldSpawnPresidentBmw(this.presidentBmw, this.world.sky.minutes)) {
      const { x, z } = PRESIDENT_BMW_SPOT;
      const blocked =
        Math.hypot(player.position.x - x, player.position.z - z) < 4 ||
        this.vehicleRegistry.all.some((c) => Math.hypot(c.position.x - x, c.position.z - z) < 4);
      if (!blocked) this.spawnPresidentBmw();
    }
    if (intent.pressed.guide) useStore.getState().set({ guide: !settings.guide });
    // the scope magnifies about four times, so the view turns that much slower
    const zoom = this.combat.scoped ? 0.22 : 1;
    const pace = settings.sensitivity * steady(this.combat.aiming, this.combat.sight.foe) * zoom;
    const look = {
      x: intent.lookX * pace,
      y: intent.lookY * pace * (settings.invert ? -1 : 1),
      held: intent.steering,
    };
    const v = player.vehicle;
    const { driving } = player;
    // AI drivers wrote their inputs last frame; only drop entries whose driver has gone
    for (const car of this.inputs.keys())
      if (!this.vehicleRegistry.has(car) || (car !== v && !this.driven(car))) this.inputs.delete(car);
    const { x, y } = driving && intent.thumb && driving.kind !== 'tram' ? thumbDrive(intent, driving.speed) : intent;
    if (driving)
      this.inputs.set(driving, {
        throttle: clamp(-y + intent.gas, -1, 1),
        steer: -x,
        handbrake: intent.held.jump,
      });
    this.played += dt;
    let hurt = 0;
    const lift = this.updraft();
    this.leap ||= intent.pressed.jump;
    this.simulate(dt, (h) => {
      // with the physics and not with the frames, or whatever is on rails stops and leaps when the two do not match
      this.traffic.update(h, player.position, v, U.storm.value, this.inputs);
      const once: Intent = { ...intent, pressed: { ...intent.pressed, jump: this.leap } };
      hurt += player.step(h, once, rig.yaw, {
        windX: U.wind.value.x * U.gust.value,
        windZ: U.wind.value.y * U.gust.value,
        storm: U.storm.value,
        lift,
      });
      this.leap = false;
    });
    // the pad's button for this also changes weapon, which must not happen at the same time
    if (intent.pressed.bribe && !this.player.vehicle && heatLevel(state.get(HeatState)?.points ?? 0)) {
      this.bribe();
      intent.pressed.horn = false;
    }
    this.combat.update(dt, intent, photo || player.thrown);
    player.animate(dt, photo);
    this.gunmen.update(dt, player, this.camera.position);
    this.footsteps(dt);
    this.unwedge(dt, intent);
    this.loot(intent.pressed.fire);
    this.unpack(dt);
    this.score();
    this.crowd.armed = this.gunmen.standing.map((g) => g.person.root.position);
    this.crowd.update(dt, player.position, this.vehicleRegistry.all, driving, U.storm.value);
    this.ram(driving);
    this.bump(dt);
    this.justice(dt, hurt);
    // down or nicked: nothing more is paid, reached or boarded
    if (phase() === 'down') return;
    director.update(dt, this.inputs);
    this.accidents.update(dt, intent);
    this.jobs.update(dt, intent);
    this.wat.update(dt);
    this.herd.update(dt);
    this.interact(intent);
    this.collectables(intent, photo, shutter);
    U.brake.value = damp(
      U.brake.value,
      driving && (intent.y > 0.1 || intent.held.jump) && driving.speed > 1 ? 1 : 0,
      14,
      dt,
    );
    U.speed.value = clamp(player.speed / 45);
    const fast = clamp(player.speed / 42);
    const big = v ? Math.max(5.2, v.model.half[2] * 2.35) : 4.4;
    const scoped = this.combat.scoped && !v;
    const eye = v ? v.model.half[1] * 1.5 + 0.55 : scoped ? 1.62 : 1.52;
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
      : scoped
        ? { distance: 0.4, fov: 12.2, side: 0 }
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
        blocked: (from, dir, max) => this.vehicleRegistry.cast(from, dir, max, v),
        speed: player.speed,
        ...front,
      },
      settings.shake,
    );
    // a camera pressed against a wall would otherwise look through the back of your own head
    if (!v && !photo) player.person.root.visible = rig.reach > 0.85;
    this.effects.update(dt, player.vehicle, new Quaternion().copy(this.camera.quaternion));
    this.odometer.update(dt, player);
    this.report(dt);
  }

  /** Takes health away and says so. Armour goes first, except in a fall. */
  private harm(amount: number, worn = useStore.getState().save.armour) {
    if (amount <= 0) return;
    const vit = state.get(Vitals);
    if (!vit) return;
    const { armour, health } = absorb(worn, vit.health, amount);
    if (armour !== worn) useStore.getState().record({ armour });
    state.set(Vitals, { health });
    this.unhurt = 0;
    // whoever is being hurt needs to see what by
    closeAtlas();
    if (health <= 0) this.closeMtr();
    this.audio.cue('hit', clamp(0.4 + amount / 30));
    this.rig.jolt(clamp(amount / 40));
  }
  /** Seconds since the last wound. */
  unhurt = 99;
  /** Seconds since armour last recovered a point. */
  private sinceStitch = 0;
  /** Seconds left across all pills. Only play uses them up. */
  trip = 0;
  /** Play time when the first pill took effect. Buying another keeps the picture moving from there. */
  tripStarted = 0;
  private wearOff(dt: number) {
    if (this.trip <= 0) return;
    this.trip = Math.max(0, this.trip - dt);
    if (this.trip > 0) return;
    this.harm(Math.min(COMEDOWN, (state.get(Vitals)?.health ?? 0) - 1), 0);
    notify(m.pill_over, m.pill_over_body, 'bad');
  }
  /** Somebody else has fired, at you or at each other. */
  private returned(s: Shot) {
    const d = this.player.position.distanceTo(s.from);
    const met = this.combat.receive(s);
    this.effects.shot(s.from, s.to);
    if (d < 90) this.combat.quiet = 0;
    this.audio.cue(gunshot(s.gun), clamp(1 - d / 90) * 0.75);
    this.crowd.scare(s.from.x, s.from.y, s.from.z, 55);
    if (!met && !s.hit && s.from.distanceTo(s.to) < GUNS[s.gun].range - 1) this.effects.puff(s.to, 0.28);
    if (met !== 'player') return;
    const v = this.player.vehicle;
    if (v) {
      v.shot(5);
      this.audio.cue('metal-1', 0.6);
      this.harm(3);
    } else this.harm(GRAZE[s.gun]);
  }
  /** The player's vehicle has knocked somebody over, which costs it a little speed. */
  private thump() {
    this.audio.crash(0.4);
    const v = this.player.driving;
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
    const fast = v !== null && Math.abs(v.speed) > DEADLY;
    // whoever is down already can still be run over
    const guards = met(police.guards.filter((g) => g.down <= 0 || (fast && g.dead < 0)));
    const crew = met(gunmen.standing);
    for (const g of guards) {
      this.gore.spray(g.person.root.position.clone().setY(g.person.root.position.y + 0.9), v?.forward ?? UP, 10);
      if (fast && police.wound(g, Infinity)) {
        announce({ type: 'killed', victim: 'officer', weapon: 'vehicle', cause: 'impact' });
        this.combat.bled(g.person);
        this.maim(g.person, v);
      } else {
        announce({ type: 'knocked', victim: 'officer' });
        police.knock(g);
      }
      this.crime(fast ? 'murder' : 'officer');
      this.thump();
    }
    for (const g of crew) {
      if (this.under.has(g)) continue;
      this.gore.spray(g.person.root.position.clone().setY(g.person.root.position.y + 0.9), v?.forward ?? UP, 10);
      const whom = g.boss ?? 'crew';
      if (gunmen.wound(g, 100)) {
        announce({ type: 'killed', victim: whom, weapon: 'vehicle', cause: 'impact' });
        this.combat.bled(g.person);
        this.maim(g.person, v);
      } else announce({ type: 'knocked', victim: whom });
      this.thump();
    }
    this.under = new Set(crew);
  }
  /** Seconds until another vehicle can hurt you, so that one collision counts once. */
  private bruised = 0;
  /** Being run into by a vehicle costs you a little health. */
  private bump(dt: number) {
    const { player } = this;
    // nor by the one you have just got out of
    this.bruised = player.vehicle ? 1.5 : this.bruised - dt;
    if (this.bruised > 0) return;
    for (const c of this.vehicleRegistry.all) {
      const { along, across } = c.local(player.position);
      // running into you has already stopped it, so what it has just lost counts too
      const speed = Math.abs(c.speed) + c.impact;
      const toward = c.impact > 2 || along * c.speed > 0;
      if (!toward || Math.abs(c.position.y - player.position.y) > 2.5) continue;
      if (meet(along, across, speed, c.model.half) !== 'hit') continue;
      this.harm(bruise(speed));
      this.audio.crash(0.3);
      this.bruised = 1.5;
      return;
    }
  }
  /** A very fast vehicle can take something off whoever it kills. */
  private maim(person: Person, v: Vehicle | null) {
    if (v && Math.abs(v.speed) > 13 && Math.random() < 0.6) this.gore.sever(person, v.forward);
  }
  private readonly trodden = new Vector3();
  private struggle = 0;
  /** Gets you, or your vehicle, out of a gap you have been pushing against for a few seconds, or at once with T. */
  private unwedge(dt: number, intent: Intent) {
    const { player } = this;
    if (player.mode === 'glide') return;
    if (player.vehicle) {
      this.struggle = player.driving && Math.abs(intent.y) + Math.abs(intent.gas) > 0.5 ? this.struggle + dt : 0;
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
    // a fade already on its way, back to a checkpoint say, must not be replaced
    if (out && !this.afterFade)
      this.fade(() => {
        player.teleport(out.x, out.y + 0.2, out.z);
      });
  }
  private paced = 0;
  private footsteps(dt: number) {
    const { player } = this;
    const cow = player.vehicle?.kind === 'cow';
    if ((player.vehicle ? !cow : !player.grounded) || player.speed < 0.6) return;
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
      const what = this.gather(g.gun, Math.round(GUNS[g.gun].magazine * 1.5));
      this.audio.cue('rack', 0.7);
      this.pocket(80, [what]);
      this.keepGuns();
    }
    const out = dry(this.combat.arms);
    const left = this.gunmen.list.find((g) => g.down >= 0 && !g.looted);
    if (out && (!this.spent || (trying && !state.get(Notice)?.seconds)))
      notify(m.ammo_out, left ? m.ammo_loot : this.gunmen.standing.length ? m.ammo_kick : m.ammo_later, 'bad');
    this.spent = out;
    this.frisk();
    this.rob();
    if (this.director.step?.kind !== 'clear') return;
    if (out && left) this.effects.hover(left.person.root.position, 0.9);
    else this.effects.mark(null, 0);
  }
  /** Takes the rounds for a gun and says what you got, with what those of no use to you are worth. */
  private gather(gun: Gun, count: number, gift = false) {
    const { arms } = this.combat;
    const compatible = ORDER.find((g) => arms.loaded[g] !== undefined && ammoFor(g) === ammoFor(gun));
    const owned = compatible !== undefined;
    // guns are for sale: only a boss leaves you his, and somebody with none at all may help himself; throwables are
    // always worth picking up
    const takes = owned || gift || isThrowable(gun) || ORDER.every((g) => isThrowable(g) || !(g in arms.loaded));
    const fits = takes ? Math.min(count, room(arms, gun)) : 0;
    if (takes) this.combat.give(gift ? gun : (compatible ?? gun), count);
    const name = () =>
      isThrowable(gun)
        ? `${gunName(gun)} ×${fits}`
        : owned
          ? m.picked_rounds({ count: fits })
          : m.picked_up({ gun: gunName(gun) });
    return { got: fits > 0 ? [name] : [], worth: scrap(gun, count - fits) };
  }
  /** Banks the cash somebody had on him together with what his spare rounds are worth, and says so in one sum. */
  private pocket(cash: number, finds: ReturnType<Game['gather']>[]) {
    const sum = finds.reduce((total, { worth }) => total + worth, cash);
    earn(sum, 'loot');
    notify(
      () => m.picked_cash({ sum: money(sum) }),
      () => finds.flatMap(({ got }) => got.map((name) => name())).join(' + '),
      'good',
    );
  }
  /** Puts what a boss had on him on the ground. */
  leave(who: Boss, at: Spot) {
    const bundle = this.bundles.get(who);
    if (!bundle) return;
    bundle.mesh.position.set(at.x, this.navigation.floor(at), at.z);
    bundle.mesh.visible = true;
    bundle.age = 0;
  }
  /** Walk over what a boss left to take it. */
  private unpack(dt: number) {
    const p = this.player.position;
    for (const [who, bundle] of this.bundles) {
      const { mesh } = bundle;
      if (!mesh.visible) continue;
      bundle.age += dt;
      const away = mesh.position.distanceTo(p);
      if (bundle.age > STAY && away > BESIDE && !this.gunmen.watched(mesh.position)) mesh.visible = false;
      // left for a moment to be seen, however close you stood
      if (away > 1.3 || bundle.age < 1 || this.player.vehicle) continue;
      mesh.visible = false;
      const had = this.combat.arms.loaded.sniper !== undefined;
      const { cash, arms } = spoils(who, had, Math.random());
      const finds = arms.map(([gun, count]) => this.gather(gun, count, true));
      this.keepGuns();
      this.audio.cue('rack', 0.7);
      this.pocket(cash, finds);
    }
  }
  /** Where words over somebody's head go on screen, from -1 to 1, whether he is close, and how strongly they show: not behind a wall. */
  nameplate({ person: { root }, low, sighted }: Pick<Gunman, 'person' | 'low' | 'sighted'>, within = 25) {
    const { camera, player } = this;
    const top = root.position.clone().setY(root.position.y + (low ? 1.5 : 2.05));
    // a scope brings him closer
    const away = (top.distanceTo(camera.position) * camera.fov) / 58;
    const { x, y, z } = top.project(camera);
    const seen = sighted && z < 1 && Math.abs(x) < 1;
    const near = root.position.distanceTo(player.position) < within;
    return { x, y, near, clear: seen ? clamp(1 - (away - 12) / 60, 0.7, 1) : 0 };
  }
  /** Officers who have died drop money and rounds too. */
  private frisk() {
    for (const g of this.police.guards) {
      if (g.dead < 0.6 || this.frisked.has(g) || this.player.vehicle) continue;
      if (g.person.root.position.distanceTo(this.player.position) > 1.9) continue;
      this.frisked.add(g);
      const what = this.gather('pistol', GUNS.pistol.magazine);
      this.audio.cue('rack', 0.7);
      this.pocket(purse(Math.random()), [what]);
      this.keepGuns();
    }
  }
  /** Bystanders you have killed only have a little cash. */
  private rob() {
    if (this.player.vehicle) return;
    for (const w of this.crowd.walks) {
      if (!w.purse || w.dead < 0.6 || w.person.root.position.distanceTo(this.player.position) > 1.9) continue;
      w.purse = false;
      const cash = purse(Math.random());
      earn(cash, 'loot');
      notify(() => m.picked_cash({ sum: money(cash) }), blank, 'good');
    }
  }
  private readonly frisked = new WeakSet<object>();
  /** Whether you were out of bullets a moment ago. */
  private spent = false;
  private keepGuns() {
    useStore.getState().record(saveArms(this.combat.arms));
  }
  /** Saves what a reload of the page would otherwise undo. */
  private keep() {
    // at the title nothing has been taken out of the save yet
    if (phase() === 'title' || phase() === 'loading') return;
    this.keepGuns();
    // once you are down that is over, and has been paid for
    const heat = phase() === 'down' ? 0 : (state.get(HeatState)?.points ?? 0);
    useStore.getState().record({ heat, shut: Object.fromEntries(this.businesses.shut) });
  }
  /** Chooses the music. Talk is calm. */
  private score(talk = false) {
    const step = this.director.step?.kind;
    const level = heatLevel(state.get(HeatState)?.points ?? 0);
    const fight = this.combat.quiet < 9 && (this.gunmen.standing.length > 0 || level >= 3);
    if (fight && !talk) this.audio.score('fight');
    else if (!talk && (step === 'chase' || level >= 3)) this.audio.score('chase');
    else if (!talk && (step === 'clear' || step === 'cool')) this.audio.score('stealth');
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

  /** Whether officers on foot were after an arrest in the last update. */
  private grabbed = true;
  private justice(dt: number, fall: number) {
    const { player } = this;
    const v = player.vehicle;
    const vit = state.get(Vitals);
    if (!vit) return;
    let { health } = vit;
    health -= fall;
    this.unhurt = fall > 0 ? 0 : this.unhurt + dt;
    if (fall > 0) {
      announce({ type: 'fell', damage: fall });
      this.rig.jolt(0.6);
      this.audio.crash(0.5);
    }
    const onQuarry = this.director.ram(dt);
    for (const c of this.vehicleRegistry.all) {
      if (c.impact < 2.4) continue;
      const rammed = player.driving && touch(c, player.driving);
      c.health = Math.max(0, c.health - (c.impact - 2) * 1.7 * (rammed ? WRECKER : 1));
      if (c !== v) continue;
      this.rig.jolt(c.impact / 13);
      this.audio.crash(c.impact / 14);
      if (c.impact > 9) {
        health -= (c.impact - 9) * 1.9;
        this.unhurt = 0;
      }
      if (c !== player.driving) continue;
      if (c.impact > 5 && this.dazed <= 0) {
        announce({ type: 'crashed', kind: c.kind });
        this.dazed = 1.5;
      }
      // running the van down is the job, so it brings no trouble
      if (onQuarry) continue;
      if (this.bolted > 0) continue;
      if (this.police.units.some((u) => touch(u.car, c))) this.crime('ram');
      // a wall, a shop or a post is nobody's business, however hard you hit it
      else if (c.impact > 5 && this.vehicleRegistry.all.some((o) => touch(o, c))) this.crime('wreck');
      else continue;
      this.bolted = 2;
    }
    this.sinceStitch += dt;
    if (this.sinceStitch > PATCH) {
      this.sinceStitch = 0;
      const { record, save } = useStore.getState();
      const armour = patch(save.armour);
      if (armour !== save.armour) record({ armour });
    }
    this.bolted -= dt;
    this.risen += dt;
    this.kicked += dt;
    this.dazed -= dt;
    for (const c of this.vehicleRegistry.all) {
      if (!c.simulated || c.health > 0 || c.burnt || this.director.quarry?.car === c) continue;
      if (c.kind === 'cow') {
        if (c === v || !this.inputs.has(c)) this.herd.bolt(c);
        continue;
      }
      c.burnt = true;
      if (c === this.presidentCar) {
        c.pinned = false;
        // nobody may ever have got in, and a wreck left on its spot would keep the next one away
        this.traffic.adopt(c);
        this.presidentCar = null;
        this.presidentBmw = onPresidentBmwDestroyed(this.presidentBmw, this.world.sky.minutes);
      }
      if (c.kind === 'patrol') {
        this.police.surrender(c);
        this.traffic.adopt(c);
      }
      const { driving } = player;
      if (c === v) player.leave(() => false);
      this.combat.explode(c.position.clone().setY(c.position.y + 0.8), c, c === driving);
    }
    for (const c of this.vehicleRegistry.all)
      if (c.simulated && !c.burnt && c.kind !== 'cow' && c.health < 42 && Math.random() < dt * (c.health < 15 ? 16 : 7))
        this.effects.puff(
          new Vector3()
            .copy(c.position)
            .addScaledVector(c.forward, c.model.half[2] * 0.75)
            .setY(c.position.y + 1),
          1.5,
        );
    // the spinning umbrella throws air off its edge on the way up
    if (player.mode === 'glide' && player.velocity.y > 0 && Math.random() < dt * 24) {
      const a = Math.random() * Math.PI * 2;
      this.effects.puff(player.position.clone().add(new Vector3(Math.sin(a), 2.3, Math.cos(a))), 0.3);
    }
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
    const { armed, ...sent } = forceFor(heat.points);
    const { killings } = this;
    this.grabbed = grabs({ armed, health, killings, quiet: this.combat.fired, before: this.grabbed });
    const force = { ...sent, armed, grabs: this.grabbed };
    const seen = this.police.update(dt, player, force, this.inputs);
    if (this.police.paid) notify(m.bribe_done, m.bribe_done_body, 'good');
    // read again: the police add to it too, as when you shove one of them
    const now = state.get(HeatState) ?? heat;
    // whoever waits in a cloud is known to be in it, so the signal falls at half speed
    const chest = player.position.clone().setY(player.position.y + 1);
    const wrapped = this.combat.fire.smoke.clouds.some((c) => blocks(c, chest, chest));
    const cooled = cool(this.police.paid ? eased(now) : now, dt, seen, wrapped ? 0.5 : 1);
    if (cooled.points === 0) this.killings = 0;
    const storm = stormFor(cooled.points, this.director.forecast);
    const nextHeat = { ...cooled, storm };
    if (!unchanged(now, nextHeat)) state.set(HeatState, nextHeat);
    this.keepHeat(heatLevel(now.points), nextHeat.points);
    const held = arrest(vit.arrest, dt, {
      distance: now.points > 0 && (v || force.grabs) ? this.police.nearest : Infinity,
      speed: player.speed,
      riding: v !== null,
      armed: force.armed,
    });
    // not again while the picture fades on the way out of the water
    const drowned = player.position.y < -1.2 && !this.afterFade;
    // explosions and bullets have already been taken off the stored value
    health -= vit.health - (state.get(Vitals)?.health ?? vit.health);
    const fighting = seen || this.combat.quiet < 9 || this.gunmen.standing.some((g) => g.sighted);
    health = mend(health, this.unhurt, dt, fighting);
    U.hurt.value = damp(U.hurt.value, clamp((60 - health) / 60) + held * 0.4, 5, dt);
    const nextVitals = { health: Math.max(0, health), arrest: held };
    if (!unchanged(state.get(Vitals), nextVitals)) state.set(Vitals, nextVitals);
    if (health <= 0 || drowned) this.fall('wiped');
    else if (held >= 1) this.fall('nicked');
  }

  /** Throws a wad of notes at the officers after you, if there is a price for it and you have it. */
  private bribe() {
    const { save } = useStore.getState();
    const points = state.get(HeatState)?.points ?? 0;
    const ask = asking({ points, cash: save.cash, wait: this.police.wait });
    if (ask === 'calm') return;
    if (ask === 'storm') notify(m.bribe_title, m.bribe_storm, 'bad');
    else if (ask === 'soon') notify(m.bribe_title, m.bribe_soon, 'bad');
    else if (ask === 'poor') notify(m.bribe_title, m.bribe_poor, 'bad');
    if (typeof ask !== 'number') return;
    const how = this.police.bribe(this.player.position, Math.random());
    if (how === 'nobody') {
      notify(m.bribe_title, m.bribe_nobody);
      return;
    }
    spend(ask, 'bribe');
    announce({ type: 'bribed', taken: how === 'taken' });
    this.effects.puff(this.player.position, 0.5);
    this.audio.cue('rack', 0.5);
    if (how === 'honest') {
      this.crime('bribe');
      notify(m.bribe_honest, m.bribe_honest_body, 'bad');
    } else notify(() => m.bribe_thrown({ sum: money(ask) }), m.bribe_thrown_body, 'good');
  }

  /** Seconds played this session, and when in them you were killed or arrested. */
  played = 0;
  falls: number[] = [];
  /** What the last of those cost. */
  bill = 0;
  /** What officers took off you then. */
  seized: ReturnType<typeof search> = null;
  private fall(how: 'nicked' | 'wiped') {
    if (phase() !== 'playing') return;
    const level = heatLevel(state.get(HeatState)?.points ?? 0);
    this.bill = loss(useStore.getState().save.cash, level);
    this.seized = search(this.combat.arms, level, Math.random);
    flow.send({ type: 'DOWN', how });
    // at once, or loading the page again would get out of it
    spend(this.bill, how === 'nicked' ? 'fine' : 'doctor');
    if (this.seized) {
      this.combat.arms = this.seized.arms;
      this.keepGuns();
    }
    this.falls.push(this.played);
    announce({ type: how === 'nicked' ? 'arrested' : 'downed' });
  }
  /** Back on your feet: on campus if you were caught, by the pond if you were hurt. */
  respawn() {
    const { how } = flow.getSnapshot().context;
    this.businesses.close();
    this.closeMtr();
    this.combat.fumble();
    this.jobs.drop();
    this.accidents.drop();
    state.set(HeatState, { points: 0, unseen: 0 });
    this.keep();
    state.set(Vitals, { health: 100, arrest: 0 });
    this.unhurt = 99;
    // the clinic or the cells have seen it out
    this.trip = 0;
    this.killings = 0;
    flow.send({ type: 'RESPAWN' });
    if (this.director.step) this.director.signal({ type: 'fail', reason: 'taken' });
    else
      this.fade(() => {
        this.heat(0);
        this.police.clear();
        this.combat.fire.clear();
        this.player.leave(() => false);
        // the wounded come round at the clinic, the arrested by the pond
        const bed = how === 'wiped' ? BUSINESSES.find((b) => b.trade === 'clinic') : null;
        if (bed) this.player.teleport(bed.x + Math.sin(bed.ry), bed.y + 0.3, bed.z + Math.cos(bed.ry), bed.ry);
        else this.player.teleport(SPOTS.lilyPond.x, SPOTS.lilyPond.y, 82, 0);
      });
  }

  private driven(car: Vehicle) {
    const bolted = car.kind === 'cow' && car.health <= 0;
    return bolted || this.director.quarry?.car === car || this.police.units.some((u) => u.car === car);
  }

  /** Whether a wall or a railing stands between a vehicle and a place beside it. */
  private fenced({ x, y, z }: Vector3, toX: number, toZ: number) {
    const [dx, dz] = [toX - x, toZ - z];
    const d = Math.hypot(dx, dz);
    const dir = { x: dx / d, y: 0, z: dz / d };
    return castWorld(this.physics, { x, y: y + 0.8, z }, dir, d + 0.35, GROUP.world | GROUP.prop) !== null;
  }

  /** The vehicle within reach of someone on foot, if any. */
  boardable(p: Vector3) {
    return this.vehicleRegistry.all
      .filter((c) => c !== this.director.van && (c.kind !== 'tram' || (!c.occupied && !c.simulated)))
      .filter((c) => c.health > 0 && c.position.distanceTo(p) < c.model.half[2] + 1.9)
      .filter((c) => Math.abs(c.speed) < SLOW && beside(c, p) < 1.9)
      .toSorted((a, b) => beside(a, p) - beside(b, p))
      .at(0);
  }

  private interact(intent: Intent) {
    // on the way somewhere already, perhaps back to a checkpoint
    if (this.afterFade) return;
    const { player, director } = this;
    const p = player.position;
    let prompt = blank;
    if (player.vehicle) {
      const v = player.vehicle;
      const tram = this.traffic.tramStatus(v);
      if (intent.pressed.kick && tram && !player.driving) this.hijack(v);
      if (intent.pressed.enter) {
        const pain = jumpDamage(v.speed);
        player.leave(
          (x, z) =>
            closed(x, z) > -0.5 ||
            FOOTPRINTS.some((f) => clearance(f, x, z) < 0) ||
            this.fenced(v.position, x, z) ||
            this.vehicleRegistry.all.some(
              (c) => c !== v && Math.abs(c.position.y - p.y) < 3 && beside(c, { x, z }) < 0.3,
            ),
          (x, z) =>
            this.vehicleRegistry.all.some(
              (c) =>
                c !== v && Math.abs(c.position.y - p.y) < 3 && beside(c, { x, z }) < (v.kind === 'tram' ? 1.3 : 0.8),
            ),
        );
        if (tram?.at) {
          const { x, y, z } = tramPlatform(tram.at, v.forward.x >= 0 ? 1 : -1);
          player.teleport(x, y + 0.12, z, Math.atan2(v.position.x - x, v.position.z - z));
        }
        if (pain > 0) announce({ type: 'fell', damage: pain });
        this.harm(pain, 0);
      }
      if (intent.pressed.horn && player.driving) this.honk(v);
      else if (intent.pressed.horn) this.audio.dingDing(1);
      if (intent.pressed.radio && v.kind !== 'cow') {
        this.audio.tune(this.audio.station + 1);
        const s = STATIONS[this.audio.station];
        const { onAir } = this.audio;
        notify(
          () => nameOf(s),
          () => (onAir ? nameOf(onAir) : blank()),
        );
      }
      if ((intent.pressed.recover && player.driving) || v.position.y < -1) this.recover(v);
      if (tram?.at) {
        const { at } = tram;
        prompt = () => m.tram_off({ stop: nameOf(at) });
      } else if (tram?.terminus) prompt = m.tram_end;
      const riding = { text: this.accidents.prompt() ?? prompt, take: blank };
      if (!unchanged(state.get(Prompt), riding)) state.set(Prompt, riding);
      return;
    }
    prompt = this.businesses.notice();
    // held at a till, the key robs it, and must not also put you in the car beside it
    if (this.businesses.prompt()) intent.pressed.enter = false;
    const tram = this.traffic.boardable(p);
    // whoever is close enough to fight comes first
    const foe = this.police.nearest < KICK.reach || this.gunmen.kickable(p);
    const take = tram && !foe && player.mode === 'foot' && player.grounded && !player.thrown;
    if (intent.pressed.kick && take) {
      this.hijack(tram.car);
      return;
    }
    if (intent.pressed.kick) this.kick();
    const held = this.police.nearest < GRAB;
    if (!held && director.offer(p)) {
      if (intent.pressed.enter)
        this.fade(() => {
          const { to, heading } = LIFTS[0];
          player.teleport(to.x, to.y, to.z, heading);
          director.signal({ type: 'use', place: 'lift' });
        });
      return;
    }
    const car = this.boardable(p);
    const door = LIFTS.find((l) => Math.hypot(p.x - l.at.x, p.z - l.at.z) < 4 && Math.abs(p.y - l.at.y) < 3);
    const mtr = nearestMtrStation(p);
    const atPier =
      Math.hypot(p.x - SPOTS.mtrPier.x, p.z - SPOTS.mtrPier.z) < 4.5 && Math.abs(p.y - SPOTS.mtrPier.y) < 4;
    if (tram && player.mode === 'foot') {
      const destination = tram.next;
      const price = money(FARE);
      prompt = () => (destination ? m.board_tram({ stop: nameOf(destination), price }) : m.board_tram_here({ price }));
      if (intent.pressed.enter && player.grounded && !player.thrown) {
        if (useStore.getState().save.cash < FARE) notify(m.tram_ride, m.claim_poor, 'bad');
        else {
          spend(FARE, 'tram');
          announce({ type: 'boarded', kind: 'tram', stolen: false });
          this.board(tram.car);
        }
      }
    } else if (car && player.mode === 'foot') {
      prompt = () => (car.occupied ? m.enter_borrow : m.enter_vehicle)({ vehicle: nameOf(car.model) });
      // the press that got you out, or one made while being thrown off, must not put you in the next vehicle
      if (intent.pressed.enter && player.grounded && !player.thrown) {
        announce({ type: 'boarded', kind: car.kind, stolen: car.occupied });
        this.board(car);
      }
    } else if (door) {
      prompt = door.text;
      if (intent.pressed.enter)
        this.fade(() => {
          player.teleport(door.to.x, door.to.y, door.to.z, door.heading);
        });
    } else if (mtr) {
      prompt = m.mtr_open;
      if (intent.pressed.enter) this.openMtr(mtr);
    } else if (atPier) {
      prompt = () => m.shuttle_to({ station: nameOf({ name: 'Kennedy Town', zh: '堅尼地城' }) });
      if (intent.pressed.enter)
        this.fade(() => {
          player.teleport(KET_EXITS.A.x, KET_EXITS.A.y + 0.3, KET_EXITS.A.z);
          this.police.outrun(8);
        });
    }
    prompt = this.accidents.prompt() ?? this.jobs.prompt() ?? this.businesses.prompt() ?? prompt;
    if (state.get(Transit)?.open) prompt = blank;
    const unarmed = dry(this.combat.arms);
    const first = held
      ? { text: m.kick_free, kick: true }
      : unarmed && this.gunmen.kickable(p)
        ? { text: m.kick_him, kick: true }
        : { text: prompt, kick: false };
    const nextPrompt = { ...first, take: take ? m.tram_take : blank };
    if (!unchanged(state.get(Prompt), nextPrompt)) state.set(Prompt, nextPrompt);
  }
  /** Kicks an officer, one of the crew or a bystander, in that order. It always works on an officer close enough to grab you. */
  private kick() {
    const { player, police, gunmen } = this;
    const p = player.position;
    if (police.nearest > KICK.reach && (!player.grounded || player.busy > 0)) return;
    player.act('kick', 0.75);
    const officer = police.kick(p);
    // one kick gets you free, but whoever keeps kicking is not giving up, and those still standing draw their guns again
    if (officer) {
      if (this.kicked < PATIENCE) this.combat.fired = 2;
      this.kicked = 0;
    }
    const foe = officer ?? gunmen.kickable(p);
    if (foe) {
      const at = foe.person.root.position;
      player.heading = Math.atan2(at.x - p.x, at.z - p.z);
      this.combat.batter(
        'gun' in foe ? { kind: 'gunman', who: foe } : { kind: 'guard', who: foe },
        KICK.pain,
        'kick',
        'shove',
      );
      return;
    }
    if (kickBin(this.physics, p, player.heading, this.clatter)) return;
    const [fx, fz] = [Math.sin(player.heading), Math.cos(player.heading)];
    const near = this.crowd.walks.filter((w) => {
      const at = w.person.root.position;
      return w.dead < 0 && Math.abs(at.y - p.y) < 1.5 && Math.hypot(at.x - p.x - fx, at.z - p.z - fz) < 1.3;
    });
    const hit = near.find((w) => w.down <= 0) ?? near.at(0);
    if (hit) this.combat.batter({ kind: 'bystander', who: hit }, KICK.pain, 'kick', 'shove');
  }
  /** Throws the driver out of a tram, at the front door, and takes the controls. */
  private hijack(tram: Vehicle) {
    const { position, forward: f, model } = tram;
    const [side, front] = [model.half[0] + 0.8, model.half[2] - 1];
    announce({ type: 'boarded', kind: tram.kind, stolen: true });
    this.board(tram, true);
    this.crowd.evict({
      x: position.x + f.x * front + f.z * side,
      y: position.y,
      z: position.z + f.z * front - f.x * side,
    });
  }
  /** Gets into a vehicle to drive it, or into a tram that has a driver to ride along. */
  board(car: Vehicle, drive = car.kind !== 'tram' || !car.occupied) {
    if (!drive) {
      this.player.board(car, true);
      this.rig.snap(car.position, car.heading);
      const status = this.traffic.tramStatus(car);
      const next = status?.next;
      notify(
        () => m.tram_title(),
        () => (next ? m.tram_next({ stop: nameOf(next) }) : blank()),
        'good',
      );
      // A tram is a passenger ride, not the parked car a story enter step is waiting for.
      return;
    }
    const tram = car.kind === 'tram';
    if (tram) this.traffic.take(car);
    else car.release();
    if (car.occupied || car.kind === 'patrol') this.crime('joyride');
    car.occupied = true;
    this.police.surrender(car);
    if (!tram) this.traffic.adopt(car);
    else if (!this.player.vehicle) this.rig.snap(car.position, car.heading);
    this.player.board(car);
    if (car.kind === 'bmw' && car === this.presidentCar) {
      const result = onPresidentBmwBoarded(this.presidentBmw, state.get(HeatState)?.points ?? 0);
      this.presidentBmw = result.state;
      if (result.nextPoints !== null) this.heat(result.nextPoints);
    }
    notify(() => nameOf(car.model));
  }
  private honk(v: Vehicle) {
    announce({ type: 'honked', kind: v.kind });
    if (v.kind === 'tram') this.audio.dingDing(1);
    else if (v.kind === 'cow') this.audio.moo();
    else this.audio.honk(v.model.mass > 2400);
    this.crowd.honk(v);
    this.traffic.honk(v);
  }
  private holdMouse() {
    if (
      flow.getSnapshot().value === 'playing' &&
      !state.get(Counter)?.id &&
      !state.get(Atlas)?.open &&
      !state.get(Transit)?.open
    )
      this.input.capture();
    else this.input.release();
  }
  /** Opens the interactive MTR system map from the station the player is standing at. */
  openMtr(from: string) {
    closeAtlas();
    state.set(Transit, { open: true, from, station: '' });
    this.holdMouse();
  }
  /** Selects a built station on the MTR map, or clears the selection to return to the map view. */
  selectMtrStation(id: string) {
    if (id === '') state.set(Transit, { station: '' });
    else if (canBoard(id)) state.set(Transit, { station: id });
  }
  /** Closes the MTR system map and restores mouse look when playing. */
  closeMtr() {
    if (!state.get(Transit)?.open) return;
    state.set(Transit, { open: false, from: '', station: '' });
    this.holdMouse();
  }
  /** Travels to a built station exit and clears police pursuit briefly. */
  travelMtr(stationId: string, exitCode: string) {
    if (!findExit(stationId, exitCode)) return;
    const at = exitSpot(stationId, exitCode);
    if (!at) return;
    this.closeMtr();
    this.fade(() => {
      this.player.teleport(at.x, at.y + 0.3, at.z);
      this.police.outrun(8);
    });
  }
  private steerMtr(intent: Intent) {
    const t = state.get(Transit);
    if (!t?.open) return;
    const { pressed } = intent;
    if (pressed.kick || pressed.radio || pressed.map) {
      if (t.station) this.selectMtrStation('');
      else this.closeMtr();
    }
    Object.assign(intent, { x: 0, y: 0, lookX: 0, lookY: 0, gas: 0 });
    for (const key of BUTTONS) intent.held[key] = intent.pressed[key] = false;
  }
  /** Puts a stranded vehicle back on the nearest street. */
  private recover(v: Vehicle) {
    // nothing on rails is ever stranded
    if (!v.simulated) return;
    const s = safeStreet(v.position.x, v.position.z);
    v.place(s.x, s.y + 0.6, s.z, s.heading);
  }

  private collectables(intent: Intent, photo: boolean, shutter: boolean) {
    const p = this.player.position;
    const { save } = useStore.getState();
    for (const t of this.tigers) {
      if (!t.mesh.visible) continue;
      t.mesh.rotation.y = this.time * 1.4;
      if (t.mesh.position.distanceTo(p) > 3.4 + (this.player.vehicle ? 2 : 0)) continue;
      t.mesh.visible = false;
      const tigers = collect(save.tigers, t.index);
      earn(150, 'tiger', { tigers });
      announce({ type: 'found', tiger: t.index });
      notify(m.tiger_title, () => m.tiger_body({ found: tigers.length, total: TIGERS.length }), 'good');
    }
    if (intent.pressed.photo && this.player.mode === 'foot') {
      if (!photo) this.rig.level();
      const wanted = this.director.step?.kind === 'photo';
      const lowered = wanted ? m.photo_raise : blank;
      state.set(Camera35, { active: !photo, hint: photo ? lowered : wanted ? m.photo_farm : m.photo_hint });
    }
    if (shutter) this.shoot();
  }
  private shoot() {
    U.flash.value = 1.4;
    this.audio.crash(0.05);
    const { save } = useStore.getState();
    const view = this.camera.getWorldDirection(new Vector3());
    const framed = (x: number, y: number, z: number, max: number) => {
      const d = new Vector3(x, y, z).sub(this.camera.position);
      return d.length() < max && d.normalize().dot(view) > 0.9;
    };
    const mark = LANDMARKS.find((l) => framed(l.x, l.y, l.z, l.r * 1.9));
    announce({ type: 'photographed', place: mark?.id ?? null });
    const { step } = this.director;
    if (step?.kind === 'photo') {
      const at = TARGETS[step.at];
      if (framed(at.x, at.y + 1, at.z, 60)) {
        this.director.signal({ type: 'photo', place: step.at });
        state.set(Camera35, { active: false, hint: blank });
      } else notify(m.photo_missed, m.photo_missed_body, 'bad');
      return;
    }
    if (!mark) return;
    if (!save.photos.includes(mark.id)) earn(80, 'photo', { photos: collect(save.photos, mark.id) });
    notify(() => nameOf(mark), mark.fact, 'good');
  }

  private ambient(dt: number) {
    const { sky, weather, harbour } = this.world;
    if (phase() === 'playing') sky.minutes += dt * 0.42;
    const target =
      phase() === 'playing' || phase() === 'scene'
        ? (state.get(HeatState)?.storm ?? 0)
        : phase() === 'title' || phase() === 'loading'
          ? 0.08
          : this.director.forecast;
    // cloud covers the whole sky within the first fifth, so without a limit one crime would black it out in a second
    sky.storm = ease(sky.storm, target, target < sky.storm ? 0.16 : 0.32, 0.01, dt);
    weather.update(dt, sky.storm, this.time, this.camera.position);
    this.gore.update(dt, sky.storm);
    harbour.update(this.time, sky.storm);
    sky.dome.position.copy(this.camera.position);
    this.world.focus(this.camera.position);
    sky.update(
      phase() === 'title' || phase() === 'loading'
        ? new Vector3(SPOTS.forecourt.x, SPOTS.forecourt.y, SPOTS.forecourt.z)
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
    if (phase() === 'title' || phase() === 'loading') this.vehicleRegistry.sync(0, this.camera.position, livingShare());
  }

  /** Level of detail for people, and contact shadows for everyone and everything that moves. */
  private appear() {
    const eye = this.camera.position;
    const { player, vehicleRegistry, crowd, police, contactShadowPool, pedestrians } = this;
    const armed = [...police.guards, ...this.gunmen.list].map((g) => g.person);
    const people = [...this.extras, ...crowd.walks.map((w) => w.person), ...armed];
    for (const [i, p] of people.entries()) {
      const from = p.root.position.distanceTo(eye);
      // through a scope there is no such thing as too far to draw
      p.seen(from, livingShare(), this.combat.scoped || i >= people.length - armed.length);
      // out of the picture, and too far off to throw a shadow into it
      const { x, y, z } = p.root.position;
      if (!noticed(this.camera, x, y, z, 40, Infinity)) {
        p.mesh.visible = false;
        continue;
      }
      if (p.mesh.visible || from < 60) p.root.updateWorldMatrix(true, true);
      if (from < 60) contactShadowPool.person(p, p.root.position.y, from, this.navigation.footing(p, p.root.position));
    }
    crowd.scoped = this.combat.scoped;
    pedestrians.mesh.userData['reach'] = this.combat.scoped ? undefined : PERSON_REACH;
    for (const w of crowd.walks) pedestrians.add(w.person);
    this.drivers.show(vehicleRegistry.all, player.vehicle, eye, livingShare(), pedestrians);
    pedestrians.commit();
    this.cigarettes.draw(crowd.walks, this.camera);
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
    const nextClock = { minutes: Math.floor(this.world.sky.minutes) };
    if (!unchanged(state.get(Clock), nextClock)) state.set(Clock, nextClock);
    const tram = v?.kind === 'tram' ? this.traffic.tramStatus(v) : null;
    const at = tram?.at ? nameOf(tram.at) : '';
    const stop = tram ? (tram.next ? nameOf(tram.next) : m.tram_end()) : '';
    const nextRide = v
      ? {
          name: v.model.name,
          zh: v.model.zh,
          kind: v.kind,
          speed: Math.round(Math.abs(v.speed) * 3.6),
          health: Math.round(v.health),
          tuned: this.audio.station,
          // on its side, or the throttle held for a while with nothing to show for it
          stuck: v.kind !== 'tram' && (this.struggle > 1.5 || UP.clone().applyQuaternion(v.rotation).y < 0.5),
          role: player.driving ? ('driver' as const) : ('passenger' as const),
          at,
          stop,
        }
      : {
          name: '',
          zh: '',
          kind: '',
          speed: 0,
          health: 100,
          tuned: this.audio.station,
          stuck: false,
          role: '' as const,
          at: '',
          stop: '',
        };
    if (!unchanged(state.get(Ride), nextRide)) state.set(Ride, nextRide);
    this.aloft = v || player.grounded ? 0 : this.aloft + dt;
    // as long as the umbrella needs, and too long for a kerb
    const nextStance = { doing: player.mode === 'glide' ? 'glide' : this.aloft > 0.18 ? 'air' : 'stand' } as const;
    if (!unchanged(state.get(Stance), nextStance)) state.set(Stance, nextStance);
    const place = placeAt(p.x, p.z);
    const near = roadsNear(p.x, p.z, 14)[0];
    const here = place && place.r < 80 ? place : near ? roadName(near.road, near.i) : place;
    if (here && here.id !== state.get(Whereabouts)?.id)
      state.set(Whereabouts, { id: here.id, name: here.name, zh: here.zh });
    this.gpsTimer -= dt;
    if (this.gpsTimer < 0) {
      this.gpsTimer = 1.2;
      const t = this.director.target;
      this.gps = t && v ? directions(p, t) : [];
      // straight lines and distances lead into walls, so on foot show the way round them
      const close = t && !v && Math.hypot(t.x - p.x, t.z - p.z) < 150 && this.navigation.reaches(p, t);
      this.walk = close ? this.navigation.path(p, t) : [];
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
    const { liftRoof } = SPOTS;
    const line = [[liftRoof.x, 109, liftRoof.z] as const, ...COURSES['sky']];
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
      const geometry = mesh instanceof InstancedMesh ? placed(mesh) : mesh.geometry;
      const { index } = geometry;
      const position = geometry.getAttribute('position');
      const name = mesh.name.startsWith('terrain|') ? 'planter' : mesh.name.split('|')[0];
      // where the windows of a facade are: metres across and up it, the size of one bay, and what kind of wall
      const panes: Partial<Record<'uv' | 'dim' | 'aux', Float32Array<ArrayBuffer>>> = {};
      if (name === 'facade')
        for (const of of ['uv', 'dim', 'aux'] as const) panes[of] = Float32Array.from(geometry.getAttribute(of).array);
      const out = {
        name,
        position: Float32Array.from(position.array),
        index: index ? Uint32Array.from(index.array) : Uint32Array.from({ length: position.count }, (_, i) => i),
      };
      return Object.assign(out, panes);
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
  tiger.add(tigerColumn());
  return tiger;
}
