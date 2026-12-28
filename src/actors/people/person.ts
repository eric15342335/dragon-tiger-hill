/** Loads the baked cast and drives them with three.js' AnimationMixer. */
import { type Nd, uniform } from 'three/tsl';
import {
  AnimationClip,
  AnimationMixer,
  type AnimationAction,
  Bone,
  BufferAttribute,
  BufferGeometry,
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  LoopOnce,
  Mesh,
  NoColorSpace,
  type Material,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Sphere,
  SRGBColorSpace,
  Texture,
  Vector3,
  VectorKeyframeTrack,
} from 'three/webgpu';

import motion from '../../assets/people/motion.json';
import { attachment } from '../../core/attachment';
import { bytes } from '../../core/geometry/baked';
import { MOVING } from '../../core/geometry/geometry-builder';
import { simplifierReady, simplify } from '../../core/geometry/lod';
import { fading } from '../../core/rendering/detail';
import type { Suit } from '../../core/rendering/dress';
import { once } from '../../core/rendering/textures';
import { THROW, UMBRELLA } from '../../logic/arms';
import { inPlace } from '../../logic/gait';
import { clamp, lerp } from '../../logic/math';
import { type Arm, orient, reach } from './arm-solver';
import { type Club, type Firearm, PALM, wristAt } from './firearm-factory';
import { clenched, FIST, type Side } from './hand';
import { BONES, type BoneName, PARENT } from './skeleton';

export type ClipName = keyof typeof motion;
interface BakedBody {
  rest: number[];
  p: string;
  n: string;
  t: string;
  si: string;
  sw: string;
  i: string;
}

const files = import.meta.glob<BakedBody>(
  '../../assets/people/{kit,dot,lin,bing,sung,guard1,guard2,p1,p2,p3,p4,p5,p6,p7,p8}.json',
  { eager: true, import: 'default' },
);
/** People have dissolved into the distance by here, in metres. */
export const PERSON_REACH = 110;
const PATH = '../../assets/people/';
const CAST_NAMES = Object.keys(files).map((f) => f.slice(PATH.length, -5));
export const CROWD = CAST_NAMES.filter((n) => /^p\d/.test(n));
export const OFFICERS = ['guard1', 'guard2'];
/** Whose body Max Hung has, in a suit of his own. */
const OLDER = 'bing';
const WOMEN = new Set(['dot', 'lin', 'guard2', 'p1', 'p3', 'p5', 'p7']);

function decode(b: BakedBody): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(
      Float32Array.from(new Int16Array(bytes(b.p)), (v) => v / 10_000),
      3,
    ),
  );
  g.setAttribute(
    'normal',
    new BufferAttribute(
      Float32Array.from(new Int8Array(bytes(b.n)), (v) => v / 127),
      3,
    ),
  );
  g.setAttribute(
    'uv',
    new BufferAttribute(
      Float32Array.from(new Uint16Array(bytes(b.t)), (v) => v / 65_535),
      2,
    ),
  );
  g.setAttribute('skinIndex', new BufferAttribute(Uint16Array.from(new Uint8Array(bytes(b.si))), 4));
  g.setAttribute(
    'skinWeight',
    new BufferAttribute(
      Float32Array.from(new Uint8Array(bytes(b.sw)), (v) => v / 255),
      4,
    ),
  );
  g.setIndex(new BufferAttribute(new Uint16Array(bytes(b.i)), 1));
  return g;
}

/**
 * Leaning forward with both hands on the handlebar and both feet on the footboard. The recorded pose sits upright, stops
 * 40 cm short of the bar and lets the legs hang down wide on either side, where they went into the road in a turn.
 * Rotations are x, y, z, w; the ones for the arms are for the left side.
 */
const RIDING: Partial<Record<BoneName, readonly number[]>> = {
  spine: [0.258819, 0, 0, 0.965926],
  chest: [0, 0, 0, 1],
  ribs: [0, 0, 0, 1],
  neck: [-0.258819, 0, 0, 0.965926],
  head: [0, 0, 0, 1],
  clavL: [0, -0.300706, 0, 0.953717],
  armL: [-0.46486, -0.012562, 0.118545, 0.877322],
  foreL: [-0.095716, -0.130931, 0.067959, 0.984417],
  handL: [0.082947, -0.485986, 0.086177, 0.865743],
  clavR: [0, 0.300706, 0, 0.953717],
  armR: [-0.46486, 0.012562, -0.118545, 0.877322],
  foreR: [-0.095716, 0.130931, -0.067959, 0.984417],
  handR: [0.082947, 0.485986, -0.086177, 0.865743],
  legL: [-0.62004, -0.201572, 0.226512, 0.72361],
  shinL: [0.716181, 0.347038, -0.087093, 0.599219],
  footL: [-0.085347, -0.180122, -0.007018, 0.97991],
  toeL: [0, 0, 0, 1],
  legR: [-0.62004, 0.201572, -0.226512, 0.72361],
  shinR: [0.716181, -0.347038, 0.087093, 0.599219],
  footR: [-0.085347, 0.180122, 0.007018, 0.97991],
  toeR: [0, 0, 0, 1],
};
/**
 * In the seat of a car: leaning back, legs out in front and hands on a wheel. The recorded pose sits on a chair, with the
 * lower legs straight down, and in a car they came out through the floor.
 */
const DRIVING: typeof RIDING = {
  hips: [-0.237703, 0, 0, 0.971338],
  neck: [0.039989, 0, 0, 0.9992],
  head: [-0.01, 0, 0, 0.99995],
  armL: [0.075927, 0.633094, 0.273015, -0.72034],
  armR: [-0.137293, 0.709933, 0.217957, 0.65547],
  legL: [-0.723757, 0.108847, -0.010328, 0.681338],
  shinL: [0.556789, 0.021478, 0.013922, 0.83026],
  footL: [0.185853, -0.111897, 0.071368, 0.973573],
  toeL: [0, 0, 0, 1],
  legR: [-0.723757, -0.108847, 0.010328, 0.681338],
  shinR: [0.556789, -0.021478, -0.013922, 0.83026],
  footR: [0.185853, 0.111897, -0.071368, 0.973573],
  toeR: [0, 0, 0, 1],
};
const RECAST: Partial<Record<ClipName, typeof RIDING>> = { ride: RIDING, drive: DRIVING };

function buildClip(name: ClipName): AnimationClip {
  const c = motion[name];
  const rot = Float32Array.from(new Int16Array(bytes(c.rot)), (v) => v / 32_767);
  const baked = Float32Array.from(new Int16Array(bytes(c.hip)), (v) => v / 10_000);
  const hip = c.loop ? inPlace(baked) : baked;
  const times = Array.from({ length: c.frames }, (_, f) => (f / (c.frames - 1)) * c.duration);
  const tracks = BONES.map(
    (b, i) =>
      new QuaternionKeyframeTrack(
        `${b}.quaternion`,
        times,
        times.flatMap(
          (_, f) =>
            RECAST[name]?.[b] || Array.from(rot.subarray((f * BONES.length + i) * 4, (f * BONES.length + i) * 4 + 4)),
        ),
      ),
  );
  return new AnimationClip(name, c.duration, [...tracks, new VectorKeyframeTrack('sway.position', times, hip)]);
}
const clips = new Map<ClipName, AnimationClip>();
const isClip = (k: string): k is ClipName => k in motion;
const clip = (name: ClipName) => {
  const known = clips.get(name);
  if (known) return known;
  const made = buildClip(name);
  clips.set(name, made);
  return made;
};

export interface CharacterFlyweight {
  geometry: BufferGeometry;
  /** The same body for when it is a few dozen pixels tall. */
  far: BufferGeometry;
  /** Which of the pictures is theirs. */
  layer: number;
  material: Material;
  rest: number[];
  female: boolean;
}
/** Keep the eyelids and lips of the near body intact. On the phone these small folds collapsed first.
 * Rocketbox uses the same head layout for the whole cast, in the top right cell of the atlas. */
function portrait(body: BufferGeometry) {
  const uv = body.getAttribute('uv');
  const lock = Uint8Array.from({ length: uv.count }, (_, i) => {
    const x = (uv.getX(i) - 0.625) / 0.375;
    const y = uv.getY(i) / 0.6;
    const eyes = x > 0.39 && x < 0.61 && y > 0.265 && y < 0.32;
    const mouth = x > 0.44 && x < 0.56 && y > 0.38 && y < 0.43;
    // 1 locks the point, 2 permits movement only along seams. Crossing the split between
    // head and body pulled triangles up into the throat and split the shirt collar.
    return eyes || mouth ? 1 : 2;
  });
  return simplify(body, 0.45, 0.01, lock);
}

/** One 8 by 5 atlas to each layer, in the order the batch draws them. */
async function pictures(names: readonly string[], kind: 'color' | 'normal', wide: number) {
  const high = (wide * 5) / 8;
  const page = wide * high * 4;
  const data = new Uint8Array(page * names.length);
  const g = new OffscreenCanvas(wide, high).getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('No 2D canvas');
  // every picture is drawn here in turn, and the gaps in one must not show the one before
  g.globalCompositeOperation = 'copy';
  await Promise.all(
    names.map(async (name, i) => {
      const image = await createImageBitmap(await attachment(`people/${name}-${kind}.webp`), {
        resizeWidth: wide,
        resizeHeight: high,
        resizeQuality: 'high',
      });
      g.drawImage(image, 0, 0);
      data.set(g.getImageData(0, 0, wide, high).data, i * page);
      image.close();
    }),
  );
  return Object.assign(new DataArrayTexture(data, wide, high, names.length), {
    colorSpace: kind === 'color' ? SRGBColorSpace : NoColorSpace,
    generateMipmaps: true,
    anisotropy: 8,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    needsUpdate: true,
  });
}
/** Decodes every body and texture once; individual people are cheap clones afterwards. */
export async function loadCharacterFlyweights(
  material: (map: Texture, normal: Texture, suit: Suit, layer: Nd) => Material,
  lite: boolean,
): Promise<{ cast: Map<string, CharacterFlyweight>; clothe: (layer: Nd) => Material }> {
  // Kit and Dot fill the screen in conversations. Keep their original colour on High, paid for
  // with slightly smaller bumps on the rest. The entire street crowd still shares one draw.
  const leads = ['kit', 'dot'];
  const street = CAST_NAMES.filter((name) => !leads.includes(name));
  const [map, normal, colour, bumps] = await Promise.all([
    pictures(street, 'color', lite ? 640 : 1280),
    lite ? new Texture() : pictures(street, 'normal', 1088),
    pictures(leads, 'color', lite ? 1024 : 2048),
    lite ? new Texture() : pictures(leads, 'normal', 1280),
    simplifierReady,
  ]);
  for (const t of lite ? [map, colour] : [map, normal, colour, bumps]) once(t);
  const flyweights = CAST_NAMES.map((name): [string, CharacterFlyweight][] => {
    const lead = leads.includes(name);
    const layer = (lead ? leads : street).indexOf(name);
    const body = files[`${PATH}${name}.json`];
    const whole = decode(body);
    const geometry = lite ? portrait(whole) : whole;
    const flyweight = {
      geometry,
      far: simplify(whole, 0.14, 0.04),
      layer,
      material: fading(material(lead ? colour : map, lead ? bumps : normal, null, uniform(layer))),
      rest: body.rest,
      female: WOMEN.has(name),
    };
    // Pre-bake clenched hands at load time so first weapon draw or handlebar grip never hitches a frame.
    clenched(geometry, body.rest);
    // the men in the crowd double as Sung's crew, dressed in black
    return CROWD.includes(name) && !flyweight.female
      ? [
          [name, flyweight],
          [`${name}-crew`, { ...flyweight, material: fading(material(map, normal, 'black', uniform(layer))) }],
        ]
      : name === OLDER
        ? [
            [name, flyweight],
            ['wat', { ...flyweight, material: fading(material(map, normal, 'tweed', uniform(layer))) }],
          ]
        : [[name, flyweight]];
  });
  // Pre-decode all animation clips and upper-body stances at boot so first-use clip playback never hitches.
  for (const name of Object.keys(motion)) if (isClip(name)) clip(name);
  stance('photo');
  stance('rifle');
  return { cast: new Map(flyweights.flat()), clothe: (layer) => material(map, normal, null, layer) };
}

const at = (b: BoneName) => BONES.indexOf(b) * 3;

/** Everything above the belt, which takes up the shooting stance while the legs keep walking. */
const UPPER = [
  'spine',
  'chest',
  'ribs',
  'neck',
  'head',
  'clavL',
  'armL',
  'foreL',
  'handL',
  'clavR',
  'armR',
  'foreR',
  'handR',
] as const;
const STANCES = new Map<ClipName, Map<BoneName, Quaternion>>();
/** An arms-forward pose, read once from the first frame of its clip. */
function stance(clipName: 'photo' | 'rifle') {
  const known = STANCES.get(clipName);
  if (known) return known;
  const rot = new Int16Array(bytes(motion[clipName].rot));
  const pose = new Map<BoneName, Quaternion>();
  const read = (b: BoneName) => new Quaternion().fromArray(rot, BONES.indexOf(b) * 4).normalize();
  for (const b of UPPER) pose.set(b, read(b));
  // seen from the ground and not from the hips, so the back stays straight when the legs crouch or run
  pose.set('spine', read('hips').multiply(read('spine')));
  STANCES.set(clipName, pose);
  return pose;
}
/** Which way the elbows point while aiming: down, and a little out. */
const ELBOW = { L: new Vector3(0.5, -1, 0), R: new Vector3(-0.6, -1, 0) } as const;
const tilt = new Quaternion();
const SIDEWAYS = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
/** A blow from over the right shoulder down across the body: the fist, seen from that shoulder, where the shaft points and how far the back turns. */
const SWING = [
  { at: 0, fist: [-0.32, 0.02, 0.24], shaft: [-0.5, 0.75, 0.4], twist: -0.2 },
  { at: 0.08, fist: [-0.32, 0.26, 0.08], shaft: [-0.6, 0.75, -0.3], twist: -0.5 },
  { at: UMBRELLA.lands, fist: [0.04, 0.04, 0.5], shaft: [0.1, 0.05, 1], twist: 0.15 },
  { at: 0.26, fist: [0.4, -0.12, 0.32], shaft: [1, -0.15, 0.1], twist: 0.7 },
  { at: UMBRELLA.interval, fist: [0.2, -0.45, 0.25], shaft: [0.5, -0.7, 0.5], twist: 0 },
] as const;
/** An overhand throw, told the same way. The shaft is where the fingers point. */
const TOSS = [
  { at: 0, fist: [-0.18, -0.15, 0.15], shaft: [-0.1, 0.5, 0.8], twist: -0.2 },
  { at: 0.1, fist: [-0.22, 0.2, -0.14], shaft: [-0.1, 1, -0.3], twist: -0.55 },
  { at: THROW.lands, fist: [-0.08, 0.3, 0.38], shaft: [0, 0.6, 0.8], twist: 0.15 },
  { at: 0.32, fist: [0.14, -0.06, 0.45], shaft: [0.2, -0.5, 0.85], twist: 0.45 },
  { at: THROW.interval, fist: [0.1, -0.45, 0.25], shaft: [0.2, -0.9, 0.4], twist: 0 },
] as const;

export class Person {
  readonly root = new Object3D();
  readonly bones: ReadonlyMap<BoneName, Bone>;
  private readonly arms: Record<Side, Arm>;
  readonly mesh: SkinnedMesh;
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<ClipName, AnimationAction>();
  private current: ClipName | null = null;

  constructor(readonly flyweight: CharacterFlyweight) {
    const { rest } = flyweight;
    const bones = BONES.map((name) => Object.assign(new Bone(), { name }));
    this.bones = new Map(BONES.map((b, i) => [b, bones[i]]));
    const arm = (side: Side): Arm => {
      const [upper, fore, hand] = [`arm${side}`, `fore${side}`, `hand${side}`].map(
        (n) => bones[BONES.findIndex((b) => b === n)],
      );
      return { upper, fore, hand };
    };
    this.arms = { L: arm('L'), R: arm('R') };
    const sway = Object.assign(new Object3D(), { name: 'sway' });
    for (const [i, b] of BONES.entries()) {
      const p = PARENT[b];
      const from = p ? at(p) : -1;
      const [x, y, z] = from < 0 ? [0, 0, 0] : [rest[from], rest[from + 1], rest[from + 2]];
      bones[i].position.set(rest[i * 3] - x, rest[i * 3 + 1] - y, rest[i * 3 + 2] - z);
      (p ? bones[BONES.indexOf(p)] : sway).add(bones[i]);
    }
    const mesh = new SkinnedMesh(flyweight.geometry, flyweight.material);
    mesh.add(sway);
    mesh.updateMatrixWorld(true);
    mesh.bind(new Skeleton(bones));
    mesh.castShadow = true;
    mesh.layers.enable(MOVING);
    mesh.receiveShadow = true;
    // generous enough for someone lying down, and far cheaper than measuring the bones every frame
    mesh.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 2);
    this.root.add(mesh);
    this.mesh = mesh;
    this.mixer = new AnimationMixer(mesh);
  }

  /** Cross-fades to a clip. Calling it again with the same clip only updates its speed. */
  play(name: ClipName, speed = 1, fade = 0.18) {
    const known = this.actions.get(name);
    const action = known ?? this.mixer.clipAction(clip(name));
    if (!known) {
      this.actions.set(name, action);
      if (!motion[name].loop) {
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
      }
    }
    action.timeScale = speed;
    if (this.current === name) return;
    const previous = this.current ? this.actions.get(this.current) : undefined;
    action
      .reset()
      .setEffectiveWeight(1)
      .fadeIn(previous ? fade : 0)
      .play();
    previous?.fadeOut(fade);
    this.current = name;
  }

  /**
   * Picks and paces the gait that matches a ground speed in m/s, so feet stay planted. `turn` is the direction of travel
   * relative to where the body faces, in radians.
   */
  move(speed: number, turn = 0) {
    if (speed > 0.3 && Math.abs(turn) > 0.9) {
      const clipName = Math.abs(turn) > 2.3 ? 'back' : turn > 0 ? 'left' : 'right';
      this.play(clipName, speed / 1.5, 0.15);
    } else if (speed < 0.12) this.play('idle', 1, 0.25);
    else if (speed < 2.6) this.play(this.flyweight.female ? 'walkF' : 'walk', speed / 1.42, 0.2);
    else if (speed < 7) this.play('jog', speed / 4.1, 0.2);
    else this.play('sprint', speed / 7.6, 0.2);
  }

  /** 0 with arms by the side, 1 in a full shooting stance. */
  aim = 0;
  /** How far up or down the gun points, in radians. */
  pitch = 0;
  private gun: Mesh | null = null;
  private held: Firearm | Club | null = null;
  /** Seconds left of a swing of what is in the right hand. */
  swing = 0;
  /** Seconds left of a throw with the right hand. */
  toss = 0;
  /** 0 with the right hand by the side, 1 with it at the mouth. */
  drag = 0;

  private clasping = false;
  /** Closes both hands on something that is not a gun, or opens them. */
  clasp(on: boolean) {
    if (this.clasping === on) return;
    this.clasping = on;
    this.shape();
  }
  /** Where the middle of a closed fist is, in world space. */
  grasp(side: Side, out: Vector3): Vector3 {
    const { hand } = this.arms[side];
    hand.updateWorldMatrix(true, false);
    return out.copy(FIST[side]).applyMatrix4(hand.matrixWorld);
  }
  /** Puts a gun or the umbrella in the right hand, or empties it. */
  hold(held: Firearm | Club | null, material: Material) {
    if (this.held === held) return;
    this.held = held;
    this.shape();
    this.gun?.removeFromParent();
    this.gun?.dispose();
    this.gun = null;
    if (!held) return;
    const gun = new Mesh(held.geometry, material);
    gun.quaternion.copy(held.grip.turn).invert();
    gun.position.copy(held.grip.at).applyQuaternion(gun.quaternion).negate().add(FIST.R);
    gun.castShadow = true;
    gun.layers.enable(MOVING);
    this.bones.get('handR')?.add(gun);
    this.gun = gun;
  }
  /** Where the muzzle is, in world space. */
  muzzle(out: Vector3): Vector3 {
    if (!this.gun || !this.held?.stance) return out.copy(this.root.position).setY(this.root.position.y + 1.4);
    this.gun.updateWorldMatrix(true, false);
    return out.copy(this.held.muzzle).applyMatrix4(this.gun.matrixWorld);
  }

  /** The back as it was before the last swing or throw turned it. */
  private readonly unturned = new Quaternion();
  private turned = false;

  update(dt: number) {
    // the mixer leaves a bone alone while its clip holds it still, as in the air, and every turn would add to the last
    if (this.turned) this.bones.get('spine')?.quaternion.copy(this.unturned);
    this.turned = false;
    this.mixer.update(dt);
    this.swing = Math.max(0, this.swing - dt);
    if (this.swing > 0 && this.held) this.sweep(SWING, this.swing, this.held.grip.turn);
    if (this.drag > 0) this.toMouth();
    if (this.aim >= 0.01) this.brace();
    this.toss = Math.max(0, this.toss - dt);
    if (this.toss > 0) this.sweep(TOSS, this.toss, PALM.turn);
  }
  /** Takes up the shooting stance above the belt. */
  private brace() {
    const hips = this.bones.get('hips')?.quaternion ?? new Quaternion();
    for (const [name, pose] of stance(this.held?.stance ?? 'photo'))
      this.bones
        .get(name)
        ?.quaternion.slerp(name === 'spine' ? tilt.copy(hips).invert().multiply(pose) : pose, this.aim);
    this.bones.get('ribs')?.quaternion.premultiply(tilt.setFromAxisAngle(SIDEWAYS, -this.pitch * this.aim));
    if (this.held?.stance) this.shoulder(this.held);
  }
  /** Brings the right hand up to the face. */
  private toMouth() {
    this.root.updateWorldMatrix(true, true);
    const head = this.bones.get('head');
    if (!head) return;
    const facing = this.root.getWorldQuaternion(new Quaternion());
    const wrist = new Vector3(-0.05, -0.07, 0.15).applyQuaternion(facing);
    wrist.add(new Vector3().setFromMatrixPosition(head.matrixWorld));
    const hand = this.arms.R.hand.getWorldQuaternion(new Quaternion());
    reach(this.arms.R, wrist, hand, ELBOW.R.clone().applyQuaternion(facing), this.drag);
  }
  /** Takes the right arm and the back through a swing or a throw with `left` seconds to go. */
  private sweep(keys: typeof SWING | typeof TOSS, left: number, grip: Quaternion) {
    const t = keys[keys.length - 1].at - left;
    const next = Math.max(
      1,
      keys.findIndex((k) => k.at > t),
    );
    const [a, b] = [keys[next - 1], keys[next]];
    const part = (t - a.at) / (b.at - a.at);
    const amount = clamp(Math.min(t / 0.06, left / 0.18));
    const spine = this.bones.get('spine');
    if (spine) this.unturned.copy(spine.quaternion);
    this.turned = true;
    spine?.quaternion.premultiply(tilt.setFromAxisAngle(UP, lerp(a.twist, b.twist, part) * amount));
    this.root.updateWorldMatrix(true, true);
    const facing = this.root.getWorldQuaternion(new Quaternion());
    const between = (from: readonly number[], to: readonly number[]) =>
      new Vector3().fromArray(from).lerp(new Vector3().fromArray(to), part);
    const fist = between(a.fist, b.fist).applyQuaternion(facing);
    fist.add(new Vector3().setFromMatrixPosition(this.arms.R.upper.matrixWorld));
    const shaft = between(a.shaft, b.shaft).normalize();
    const turn = facing.clone().multiply(tilt.setFromUnitVectors(AHEAD, shaft)).multiply(grip);
    const pole = ELBOW.R.clone().applyQuaternion(facing);
    reach(this.arms.R, wristAt('R', fist, turn, new Vector3()), turn, pole, amount);
  }
  /** Points the gun where the body faces, whatever the legs are doing, and closes both hands on it. */
  private shoulder({ grip, support, ahead }: Firearm) {
    this.root.updateWorldMatrix(true, true);
    const facing = this.root
      .getWorldQuaternion(new Quaternion())
      .multiply(tilt.setFromAxisAngle(SIDEWAYS, -this.pitch));
    const head = this.bones.get('head');
    if (head) orient(head, facing, this.aim);
    const palm = new Vector3().setFromMatrixPosition(this.arms.R.upper.matrixWorld);
    palm.add(ahead.clone().applyQuaternion(facing));
    const turn = facing.clone().multiply(grip.turn);
    const wrist = new Vector3();
    reach(this.arms.R, wristAt('R', palm, turn, wrist), turn, ELBOW.R.clone().applyQuaternion(facing), this.aim);
    palm.add(support.at.clone().sub(grip.at).applyQuaternion(facing));
    turn.copy(facing).multiply(support.turn);
    reach(this.arms.L, wristAt('L', palm, turn, wrist), turn, ELBOW.L.clone().applyQuaternion(facing), this.aim);
  }
  /** Where the hands, the head and the gun are, in world space, for scripts/poses.ts to measure. */
  survey() {
    this.root.updateMatrixWorld(true);
    const { geometry } = this.mesh;
    const [index, weight] = [geometry.getAttribute('skinIndex'), geometry.getAttribute('skinWeight')];
    const v = new Vector3();
    // Levels share their vertex buffers. A fingertip left out of the current index cannot touch a prop.
    const drawn = new Set(geometry.index?.array);
    const points = (bone: BoneName) => {
      const out: number[] = [];
      for (const i of drawn)
        if (BONES[index.getX(i)] === bone && weight.getX(i) > 0.8)
          out.push(...this.mesh.getVertexPosition(i, v).applyMatrix4(this.mesh.matrixWorld).toArray());
      return out;
    };
    const gun: { position: number[]; index: number[] } = { position: [], index: [] };
    const barrel = new Vector3(0, 0, 1);
    if (this.gun) {
      const p = this.gun.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++)
        gun.position.push(...v.fromBufferAttribute(p, i).applyMatrix4(this.gun.matrixWorld).toArray());
      gun.index.push(...(this.gun.geometry.index?.array ?? []));
      barrel.transformDirection(this.gun.matrixWorld);
    }
    const wanted = new Vector3(0, Math.sin(this.pitch), Math.cos(this.pitch)).transformDirection(this.root.matrixWorld);
    return {
      hands: { L: points('handL'), R: points('handR') },
      head: points('head'),
      gun: this.gun ? gun : null,
      aim: { barrel: barrel.toArray(), wanted: wanted.toArray() },
    };
  }
  private near = true;
  private shape() {
    const { geometry, far, rest } = this.flyweight;
    this.mesh.geometry = this.near ? (this.held || this.clasping ? clenched(geometry, rest) : geometry) : far;
  }
  /** Picks how much detail to draw, given the distance to the camera in metres. Anyone who can shoot stays in sight. */
  seen(from: number, share: number, armed: boolean) {
    this.near = from <= 22 * share;
    this.shape();
    Object.assign(this.mesh.userData, { reach: armed ? undefined : PERSON_REACH, living: true });
    this.mesh.visible = armed || from < PERSON_REACH * share + 1;
  }

  /** Whether they have been taken out of the world. */
  gone = false;
  dispose() {
    this.gone = true;
    this.mixer.stopAllAction();
    this.mesh.skeleton.dispose();
    // the renderer keeps a record of every mesh it has drawn until it is told to drop it
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.dispose();
    });
    this.root.removeFromParent();
  }
}
