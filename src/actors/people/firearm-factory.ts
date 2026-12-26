/** Where hands go on each gun, and where the gun goes in front of the body. */
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  type Quaternion,
  TorusGeometry,
  Vector3,
} from 'three/webgpu';

import guns from '../../assets/guns.json';
import { unpack } from '../../core/geometry/baked';
import { GeometryBuilder, hex, type Style } from '../../core/geometry/geometry-builder';
import type { Gun } from '../../logic/arms';
import { FIST, type Side, turned } from './hand';

/** A place to hold on to: the middle of the closed fist and how the hand is turned, both in the gun's own space. */
interface Hold {
  at: Vector3;
  turn: Quaternion;
}
interface Tool {
  geometry: BufferGeometry;
  grip: Hold;
}
/** Something for one hand, which is never aimed. */
export interface Club extends Tool {
  stance: null;
}
export interface Firearm extends Tool {
  support: Hold;
  muzzle: Vector3;
  /** From the right shoulder to the grip while aiming. */
  ahead: Vector3;
  /** Which stance the legs and back take. */
  stance: 'photo' | 'rifle';
}
type V = readonly [x: number, y: number, z: number];
const hold = (side: Side, at: V, fingers: V, palm: V): Hold => ({
  at: new Vector3(...at),
  turn: turned(side, new Vector3(...fingers), new Vector3(...palm)),
});
/** The right hand behind a handle that leans back by `lean` radians, fingers forward and palm to the left. */
const handle = (at: V, lean: number) => hold('R', at, [0, -Math.sin(lean), Math.cos(lean)], [1, 0, 0]);
/** The left hand under the barrel, fingers to the right and palm up. */
const under = (at: V) => hold('L', at, [-0.85, 0, 0.5], [0, 1, 0]);

const firearm = (packed: Parameters<typeof unpack>[0], rest: Omit<Firearm, 'geometry'>): Firearm => ({
  geometry: unpack(packed),
  ...rest,
});
/** The sniper rifle is put together here from blocks and tubes: a wooden stock, a long barrel and a scope. */
function sniper(): BufferGeometry {
  const k = new GeometryBuilder(0);
  const steel: Style = { mat: 'body', c: hex('#3a3f41'), a: [0.42, 0.6, 0, 0] };
  const wood: Style = { mat: 'body', c: hex('#6b4a2c'), a: [0.6, 0, 0, 0] };
  const block = (style: Style, size: V, at: V, lean = 0) => {
    k.add(style, new BoxGeometry(...size), new Matrix4().makeRotationX(lean).setPosition(...at));
  };
  const tube = (style: Style, radius: number, from: number, to: number, y: number) => {
    const g = new CylinderGeometry(radius, radius, to - from, 8).rotateX(Math.PI / 2);
    k.add(style, g, new Matrix4().makeTranslation(0, y, (from + to) / 2));
  };
  block(steel, [0.04, 0.055, 0.24], [0, 0.092, 0.07]);
  block(wood, [0.042, 0.048, 0.27], [0, 0.09, 0.32]);
  block(wood, [0.036, 0.08, 0.17], [0, 0.065, -0.13]);
  block(wood, [0.032, 0.095, 0.036], [0, 0.018, -0.016], 0.3);
  block(steel, [0.028, 0.06, 0.055], [0, 0.045, 0.09]);
  tube(steel, 0.011, 0.19, 0.82, 0.113);
  tube(steel, 0.016, 0.8, 0.86, 0.113);
  tube(steel, 0.02, -0.02, 0.2, 0.165);
  tube(steel, 0.028, 0.18, 0.25, 0.165);
  tube(steel, 0.025, -0.045, -0.01, 0.165);
  for (const z of [0.03, 0.15]) block(steel, [0.012, 0.03, 0.018], [0, 0.135, z]);
  return k.geo('body', 0, 0).build();
}
function warheadCone(
  k: GeometryBuilder,
  style: Style,
  [back, front]: readonly [number, number],
  from: number,
  to: number,
  y: number,
) {
  const g = new CylinderGeometry(front, back, to - from, 10).rotateX(Math.PI / 2);
  k.add(style, g, new Matrix4().makeTranslation(0, y, (from + to) / 2));
}
/** The RPG-7 launcher: steel tube, flared exhaust bell, wooden heat shield, dual grips, top sight and PG-7V warhead. */
function rpg(): BufferGeometry {
  const k = new GeometryBuilder(0);
  const steel: Style = { mat: 'body', c: hex('#34393c'), a: [0.44, 0.58, 0, 0] };
  const wood: Style = { mat: 'body', c: hex('#7a4c28'), a: [0.62, 0, 0, 0] };
  const olive: Style = { mat: 'body', c: hex('#4c5b3c'), a: [0.6, 0.14, 0, 0] };
  const dark: Style = { mat: 'body', c: hex('#1e2120'), a: [0.68, 0.16, 0, 0] };
  const brass: Style = { mat: 'body', c: hex('#b89347'), a: [0.35, 0.72, 0, 0] };
  // Flared dark rear exhaust bell and steel launch tube.
  warheadCone(k, dark, [0.044, 0.025], -0.34, -0.24, 0.09);
  warheadCone(k, steel, [0.024, 0.024], -0.24, 0.04, 0.09);
  // Wooden heat shield (where the left hand cradles the tube).
  warheadCone(k, wood, [0.032, 0.032], 0.04, 0.38, 0.09);
  // Front steel tube and dark muzzle ring.
  warheadCone(k, steel, [0.025, 0.025], 0.38, 0.56, 0.09);
  warheadCone(k, dark, [0.03, 0.03], 0.54, 0.56, 0.09);
  // Rear pistol grip, trigger housing collar, forward secondary grip and top sight housing.
  k.add(dark, new BoxGeometry(0.032, 0.095, 0.036), new Matrix4().makeRotationX(0.3).setPosition(0, 0.018, -0.014));
  k.add(steel, new BoxGeometry(0.036, 0.03, 0.1), new Matrix4().makeTranslation(0, 0.06, 0.01));
  k.add(wood, new BoxGeometry(0.028, 0.06, 0.03), new Matrix4().makeTranslation(0, 0.04, 0.22));
  k.add(dark, new BoxGeometry(0.028, 0.045, 0.12), new Matrix4().makeTranslation(0, 0.145, 0.12));
  // Protruding PG-7V shaped-charge warhead along +Z.
  warheadCone(k, dark, [0.018, 0.018], 0.55, 0.64, 0.09);
  warheadCone(k, olive, [0.018, 0.056], 0.64, 0.73, 0.09);
  warheadCone(k, brass, [0.056, 0.056], 0.73, 0.75, 0.09);
  warheadCone(k, olive, [0.056, 0.011], 0.75, 0.89, 0.09);
  warheadCone(k, brass, [0.011, 0.005], 0.89, 0.93, 0.09);
  return k.geo('body', 0, 0).build();
}
/** The flying PG-7V warhead fired by the RPG, centred at the origin along +Z. */
export function createWarhead(): BufferGeometry {
  const k = new GeometryBuilder(0);
  const olive: Style = { mat: 'body', c: hex('#4c5b3c'), a: [0.6, 0.14, 0, 0] };
  const dark: Style = { mat: 'body', c: hex('#1e2120'), a: [0.68, 0.16, 0, 0] };
  const brass: Style = { mat: 'body', c: hex('#b89347'), a: [0.35, 0.72, 0, 0] };
  warheadCone(k, dark, [0.018, 0.018], -0.24, -0.1, 0);
  // Four thin stabiliser tail fins.
  for (const angle of [0, Math.PI / 2]) {
    k.add(dark, new BoxGeometry(0.006, 0.088, 0.08), new Matrix4().makeRotationZ(angle).setPosition(0, 0, -0.2));
  }
  warheadCone(k, olive, [0.018, 0.056], -0.1, -0.01, 0);
  warheadCone(k, brass, [0.056, 0.056], -0.01, 0.01, 0);
  warheadCone(k, olive, [0.056, 0.011], 0.01, 0.15, 0);
  warheadCone(k, brass, [0.011, 0.005], 0.15, 0.19, 0);
  return k.geo('body', 0, 0).build();
}
/** The umbrella rolled up: a wooden crook, eight panels wound round the shaft, a strap and a steel tip. */
export function createUmbrella(): Club {
  const k = new GeometryBuilder(0);
  const wood: Style = { mat: 'body', c: hex('#6b3f22'), a: [0.5, 0, 0, 0] };
  const steel: Style = { mat: 'body', c: hex('#3a3f41'), a: [0.4, 0.8, 0, 0] };
  const jade: Style = { mat: 'body', c: hex('#1f8f72'), a: [0.6, 0, 0.05, 0] };
  const cream: Style = { mat: 'body', c: hex('#e9dcbc'), a: [0.6, 0, 0.05, 0] };
  const cone = (style: Style, [back, front]: readonly [number, number], from: number, to: number) => {
    const g = new CylinderGeometry(front, back, to - from, 8).rotateX(Math.PI / 2);
    k.add(style, g, new Matrix4().makeTranslation(0, 0, (from + to) / 2));
  };
  cone(wood, [0.015, 0.015], -0.07, 0.07);
  // the crook hangs down behind the hand
  k.add(
    wood,
    new TorusGeometry(0.045, 0.014, 6, 10, Math.PI).rotateY(Math.PI / 2).rotateX(-Math.PI / 2),
    new Matrix4().makeTranslation(0, -0.045, -0.07),
  );
  cone(steel, [0.008, 0.008], 0.07, 0.13);
  cone(jade, [0.026, 0.04], 0.12, 0.2);
  cone(cream, [0.042, 0.04], 0.2, 0.235);
  cone(jade, [0.04, 0.014], 0.235, 0.8);
  cone(steel, [0.009, 0.004], 0.8, 0.9);
  // shaft across the palm, so that it slopes down ahead of an arm that hangs
  return {
    geometry: k.geo('body', 0, 0).build(),
    grip: hold('R', [0, 0, 0], [0, -0.85, 0.5], [1, 0, 0]),
    stance: null,
  };
}
/** The right hand around a ball: fingers forward and palm down. */
export const PALM = hold('R', [0, 0, 0], [0, 0, 1], [0, -1, 0]);
/** What is in the hand until a grenade is thrown. */
export function createGrenade(): Club {
  const k = new GeometryBuilder(0);
  k.add({ mat: 'body', c: hex('#304530'), a: [0.6, 0, 0, 0] }, new IcosahedronGeometry(0.055, 0));
  return { geometry: k.geo('body', 0, 0).build(), grip: PALM, stance: null };
}
export const createFirearms = (): ReadonlyMap<Gun, Firearm> =>
  new Map([
    [
      'pistol',
      firearm(guns.pistol, {
        grip: handle([0, 0.005, -0.016], 0.3),
        support: hold('L', [0.012, -0.012, 0.004], [0, -0.3, 0.95], [-1, 0, 0]),
        muzzle: new Vector3(0, 0.068, 0.174),
        ahead: new Vector3(0.15, 0.02, 0.44),
        stance: 'photo',
      }),
    ],
    [
      'smg',
      firearm(guns.smg, {
        grip: handle([0, -0.005, -0.016], 0.3),
        support: under([0, 0.085, 0.2]),
        muzzle: new Vector3(0, 0.084, 0.307),
        ahead: new Vector3(0.03, -0.06, 0.37),
        stance: 'rifle',
      }),
    ],
    [
      'shotgun',
      firearm(guns.shotgun, {
        grip: handle([0, -0.002, -0.012], 0.75),
        support: under([0, 0.012, 0.32]),
        muzzle: new Vector3(0, 0.045, 0.589),
        ahead: new Vector3(0, -0.03, 0.28),
        stance: 'rifle',
      }),
    ],
    [
      'rifle',
      firearm(guns.rifle, {
        grip: handle([0, -0.005, -0.012], 0.3),
        support: under([0, 0.09, 0.33]),
        muzzle: new Vector3(0, 0.111, 0.598),
        ahead: new Vector3(0.02, -0.08, 0.32),
        stance: 'rifle',
      }),
    ],
    [
      'sniper',
      {
        geometry: sniper(),
        grip: handle([0, -0.005, -0.012], 0.3),
        support: under([0, 0.09, 0.33]),
        muzzle: new Vector3(0, 0.113, 0.86),
        ahead: new Vector3(0.02, -0.08, 0.32),
        stance: 'rifle',
      },
    ],
    [
      'rpg',
      {
        geometry: rpg(),
        grip: handle([0, -0.005, -0.012], 0.3),
        support: under([0, 0.085, 0.3]),
        muzzle: new Vector3(0, 0.09, 0.93),
        ahead: new Vector3(-0.04, -0.05, 0.3),
        stance: 'rifle',
      },
    ],
  ]);

/** Where the wrist is when the fist closes around `at`. */
export const wristAt = (side: Side, at: Vector3, turn: Quaternion, out: Vector3) =>
  out.copy(FIST[side]).applyQuaternion(turn).negate().add(at);
