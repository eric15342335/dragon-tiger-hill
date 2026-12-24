/** A school run on a Hong Kong yellow ox. The whole rig shares one vertex-colour mesh. */
import {
  Bone,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  type Material,
  Matrix4,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  Uint16BufferAttribute,
  Vector3,
} from 'three/webgpu';

import { GeometryBuilder, hex, MOVING, type Style, type V3 } from '../../core/geometry/geometry-builder';
import type { BoneName } from './skeleton';

const paint = (c: string, metal = 0): Style => ({ mat: 'body', c: hex(c), a: [0.77 - metal * 0.53, metal, 0, 0] });
const coat = paint('#bb6b32'),
  russet = paint('#994c26'),
  cream = paint('#f6d9a9'),
  buff = paint('#e7ab64'),
  black = paint('#2c2024'),
  pink = paint('#d98873'),
  white = paint('#fffbdf'),
  brass = paint('#ffc344', 0.5),
  leather = paint('#572c21'),
  red = paint('#cb2f26'),
  teal = paint('#117975'),
  navy = paint('#1b3450'),
  blue = paint('#32577c');
const SIDES = [-1, 1] as const;
const HIP = 0.93,
  LINK = 0.45,
  KNEE = HIP - LINK,
  HEEL = KNEE - LINK;
const TAU = 2 * Math.PI;

function joint(parent: Bone, x: number, y: number, z: number) {
  const b = new Bone();
  b.position.set(x, y, z);
  parent.add(b);
  return b;
}

/** Draw in the straight-legged bind pose, then pin each run of vertices to its joint. */
class Hide extends GeometryBuilder {
  private readonly ball = new SphereGeometry(1, 10, 7);
  private readonly bones: Bone[] = [];
  private readonly indices: number[] = [];
  private readonly weights: number[] = [];

  constructor() {
    super(0);
  }

  pin(bone: Bone) {
    const i = this.bones.push(bone) - 1,
      count = this.geo('body', 0, 0).count;
    while (this.indices.length < count * 4) {
      this.indices.push(i, 0, 0, 0);
      this.weights.push(1, 0, 0, 0);
    }
  }

  oval(s: Style, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    this.add(
      s,
      this.ball,
      new Matrix4()
        .makeRotationZ(tilt)
        .scale(new Vector3(w, h, d))
        .setPosition(x, y, z),
    );
  }

  taper(s: Style, a: V3, b: V3, start: number, end = start) {
    const axis = new Vector3().fromArray(b).sub(new Vector3().fromArray(a));
    const rod = new CylinderGeometry(end, start, axis.length(), 9);
    const mid = new Vector3().fromArray(a).addScaledVector(axis, 0.5);
    const rot = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
    this.add(s, rod, new Matrix4().makeRotationFromQuaternion(rot).setPosition(mid));
  }

  mesh(material: Material, body: Bone) {
    const geometry = this.geo('body', 0, 0).build();
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(this.indices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(this.weights, 4));
    const mesh = new SkinnedMesh(geometry, material);
    mesh.add(body);
    mesh.updateMatrixWorld(true);
    mesh.bind(new Skeleton(this.bones));
    mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.enable(MOVING);
    return mesh;
  }
}

function saddle(k: Hide) {
  k.oval(teal, 0, 1.13, -0.22, 0.332, 0.163, 0.39);
  k.oval(leather, 0, 1.255, -0.21, 0.21, 0.074, 0.24);
  k.oval(leather, 0, 1.293, -0.394, 0.218, 0.092, 0.068);
  for (const s of SIDES) {
    // Stirrup leathers, brass footplates and the raised reins.
    k.taper(leather, [s * 0.165, 1.27, -0.21], [s * 0.32, 1.03, 0], 0.029);
    k.taper(brass, [s * 0.32, 1.04, 0], [s * 0.328, 0.89, 0.096], 0.013);
    k.box(brass, s * 0.403, 0.868, 0.096, 0.179, 0.026, 0.078);
    k.taper(red, [s * 0.182, 1.31, 0.34], [s * 0.282, 1.65, 0.558], 0.023);
    k.taper(red, [s * 0.282, 1.65, 0.558], [s * 0.265, 1.26, 0.84], 0.019);
    k.taper(leather, [s * 0.225, 1.65, 0.558], [s * 0.355, 1.65, 0.558], 0.029);
    // Twin satchels with exercise books, a flap, straps and a name card.
    k.box(teal, s * 0.293, 0.91, -0.41, 0.079, 0.29, 0.488);
    k.box(buff, s * 0.324, 0.92, -0.41, 0.03, 0.031, 0.484);
    k.box(navy, s * 0.358, 0.856, -0.46, 0.164, 0.318, 0.382);
    k.box(blue, s * 0.435, 1.033, -0.46, 0.049, 0.148, 0.379);
    k.box(cream, s * 0.46, 1.075, -0.46, 0.008, 0.055, 0.108);
    for (const z of [-0.577, -0.343]) {
      k.box(leather, s * 0.456, 0.91, z, 0.021, 0.266, 0.042);
      k.box(brass, s * 0.467, 0.97, z, 0.008, 0.044, 0.059);
    }
    k.box(s > 0 ? red : teal, s * 0.38, 1.165, -0.45, 0.047, 0.086, 0.241);
    k.box(white, s * 0.38, 1.235, -0.45, 0.035, 0.019, 0.235);
  }
}

function face(k: Hide) {
  k.oval(coat, 0, 1.389, 0.992, 0.293, 0.312, 0.299);
  k.oval(coat, 0, 1.264, 1.139, 0.225, 0.226, 0.215);
  k.oval(cream, 0, 1.161, 1.228, 0.231, 0.154, 0.184);
  k.oval(leather, 0, 1.122, 1.346, 0.123, 0.028, 0.063);
  k.oval(pink, 0, 1.191, 1.347, 0.186, 0.105, 0.091);
  k.add(brass, new TorusGeometry(0.066, 0.012, 6, 18), new Matrix4().makeTranslation(0, 1.104, 1.426));
  k.oval(cream, 0, 1.495, 1.237, 0.063, 0.128, 0.058);
  for (const s of SIDES) {
    k.oval(black, s * 0.091, 1.204, 1.422, 0.039, 0.025, 0.012, s * 0.34);
    k.oval(cream, s * 0.21, 1.415, 1.18, 0.075, 0.084, 0.059);
    k.oval(black, s * 0.217, 1.416, 1.206, 0.056, 0.067, 0.054);
    k.oval(white, s * 0.239, 1.445, 1.247, 0.016, 0.018, 0.014);
    k.oval(leather, s * 0.202, 1.521, 1.18, 0.06, 0.017, 0.018, -s * 0.23);
    k.oval(russet, s * 0.06, 1.663, 1.101, 0.076, 0.06, 0.131, -s * 0.33);
    // Sweep the horns outwards and then back in to a dark tip.
    k.taper(cream, [s * 0.177, 1.562, 0.951], [s * 0.399, 1.622, 0.953], 0.092, 0.062);
    k.taper(cream, [s * 0.376, 1.603, 0.95], [s * 0.508, 1.761, 0.99], 0.064, 0.031);
    k.taper(black, [s * 0.499, 1.746, 0.987], [s * 0.508, 1.865, 1.068], 0.035, 0.002);
    k.taper(red, [s * 0.274, 1.589, 0.951], [s * 0.339, 1.606, 0.952], 0.086, 0.077);
    k.taper(brass, [s * 0.323, 1.602, 0.952], [s * 0.342, 1.607, 0.952], 0.081, 0.079);
  }
}

interface Leg {
  upper: Bone;
  lower: Bone;
  hoof: Bone;
  front: number;
  offset: number;
}

function leg(k: Hide, body: Bone, side: number, front: number): Leg {
  const x = side * 0.183,
    z = front * 0.473;
  const upper = joint(body, x, HIP, z),
    lower = joint(upper, 0, -LINK, 0),
    hoof = joint(lower, 0, -LINK, 0);
  k.oval(coat, x, 0.849, z, 0.139, 0.242, 0.157);
  k.taper(coat, [x, 0.85, z], [x, KNEE, z], 0.121, 0.072);
  k.oval(coat, x, KNEE, z, 0.079, 0.087, 0.081);
  k.pin(upper);
  k.taper(russet, [x, KNEE, z], [x, HEEL + 0.11, z], 0.076, 0.045);
  k.taper(buff, [x, HEEL + 0.127, z], [x, HEEL, z], 0.05, 0.062);
  k.pin(lower);
  k.oval(buff, x, HEEL, z, 0.064, 0.06, 0.07);
  for (const s of SIDES) {
    const toe = x + s * 0.038;
    k.taper(black, [toe, HEEL - 0.097, z + 0.019], [toe, HEEL - 0.018, z + 0.019], 0.052, 0.036);
    k.oval(black, toe, HEEL - 0.059, z + 0.059, 0.036, 0.039, 0.084);
  }
  k.pin(hoof);
  return { upper, lower, hoof, front, offset: side === front ? 0 : 0.5 };
}

export class SchoolOx {
  readonly root = new Group();
  private readonly body = new Bone();
  private readonly head = joint(this.body, 0, 1.227, 0.762);
  private readonly bell = joint(this.body, 0, 0.939, 0.842);
  private readonly tail = joint(this.body, 0, 1.135, -0.719);
  private readonly brush = joint(this.tail, 0, -0.378, -0.165);
  private readonly ears: Bone[] = [];
  private readonly legs: Leg[] = [];
  private readonly mesh: SkinnedMesh;
  private time = 0;
  private stride = 0;

  constructor(material: Material) {
    const k = new Hide();
    k.oval(coat, 0, 0.935, -0.035, 0.308, 0.335, 0.749);
    k.oval(coat, 0, 0.958, -0.425, 0.329, 0.321, 0.374);
    k.oval(coat, 0, 1.002, 0.416, 0.326, 0.369, 0.377);
    k.oval(russet, 0, 1.235, 0.464, 0.237, 0.225, 0.239);
    k.taper(coat, [0, 1.014, 0.478], [0, 1.358, 0.952], 0.291, 0.218);
    k.taper(red, [0, 1.145, 0.659], [0, 1.203, 0.739], 0.287, 0.277);
    saddle(k);
    k.pin(this.body);
    face(k);
    k.pin(this.head);
    for (const s of SIDES) {
      const ear = joint(this.head, s * 0.245, 0.23, 0.183);
      k.oval(coat, s * 0.361, 1.409, 0.953, 0.163, 0.079, 0.051, -s * 0.38);
      k.oval(pink, s * 0.373, 1.408, 0.986, 0.12, 0.052, 0.026, -s * 0.38);
      k.pin(ear);
      this.ears.push(ear);
      for (const front of SIDES) this.legs.push(leg(k, this.body, s, front));
    }
    k.taper(leather, [0, 0.96, 0.836], [0, 0.883, 0.882], 0.021);
    k.taper(brass, [0, 0.784, 0.882], [0, 0.896, 0.882], 0.091, 0.044);
    k.taper(brass, [0, 0.77, 0.882], [0, 0.793, 0.882], 0.098, 0.093);
    k.oval(leather, 0, 0.769, 0.882, 0.032, 0.032, 0.032);
    k.pin(this.bell);
    k.taper(russet, [0, 1.14, -0.695], [0, 1.022, -0.853], 0.046, 0.029);
    k.taper(russet, [0, 1.042, -0.849], [0, 0.757, -0.884], 0.031, 0.022);
    k.pin(this.tail);
    k.taper(russet, [0, 0.78, -0.88], [0, 0.502, -0.934], 0.024, 0.016);
    k.oval(black, 0, 0.435, -0.937, 0.058, 0.14, 0.053);
    k.pin(this.brush);
    this.mesh = k.mesh(material, this.body);
    this.root.add(this.mesh);
    this.update(0, 0);
  }

  /** After the rider mixer runs, splay the scooter pose's knees and level the boots over the stirrups. */
  straddle(bones: ReadonlyMap<BoneName, Bone>) {
    for (const s of SIDES) {
      const side = s === 1 ? 'L' : 'R';
      bones.get(`leg${side}`)?.quaternion.set(-0.519355, s * 0.032532, s * 0.407465, 0.750456);
      bones.get(`shin${side}`)?.quaternion.set(0.656653, s * 0.320757, s * 0.004483, 0.68257);
      bones.get(`foot${side}`)?.quaternion.set(-0.003501, -s * 0.494442, -s * 0.093776, 0.86413);
    }
  }

  /** Returns the local rider height. His hips sit 20 cm behind the centre of the ox. */
  update(dt: number, speed: number): number {
    this.time += dt;
    const v = Math.abs(speed),
      move = Math.min(1, v / 1.2),
      trot = Math.min(1, v / 5);
    const length = 1.25 + 1.12 * trot;
    this.stride = (this.stride + (dt * v) / length) % 1;
    const time = this.time,
      beat = 2 * TAU * this.stride;
    const stance = 0.5 - 0.212 * trot;
    const bounce = 0.006 * Math.sin(time * 2.4) - move * (0.012 + 0.023 * trot) * Math.cos(beat - TAU * stance);
    this.body.position.y = bounce;
    this.head.rotation.x = 0.04 * Math.sin(time * 2.4) + move * 0.064 * Math.sin(beat);
    this.head.rotation.y = (1 - move) * 0.131 * Math.sin(time * 1.17);
    this.bell.rotation.x = 0.041 * Math.sin(time * 2.1) + move * 0.357 * Math.cos(beat - 0.4);
    this.tail.rotation.x = 0.361 * trot;
    this.tail.rotation.z = 0.329 * Math.sin(time * 2.53);
    this.brush.rotation.z = 0.435 * Math.sin(time * 2.53 - 1);
    for (const [i, ear] of this.ears.entries()) {
      const flick = Math.max(0, Math.cos(time * 2.1 + i * 1.7)) ** 16;
      ear.rotation.z = SIDES[i] * (0.29 * flick + 0.076 * move * Math.sin(beat - 1));
    }

    // Diagonal pairs converge into a trot. During stance the hoof travels backwards at ground speed.
    for (const l of this.legs) {
      const phase = (this.stride + l.offset + (l.front < 0 ? 0.175 * (1 - trot) : 0)) % 1;
      const swing = Math.max(0, (phase - stance) / (1 - stance));
      const lift = move * (0.088 + 0.073 * trot) * Math.sin(Math.PI * swing) ** 2;
      const reach = move * length * stance;
      const z = reach * (phase < stance ? 0.5 - phase / stance : -0.5 * Math.cos(Math.PI * swing));
      l.upper.position.y = HIP + 0.046 * (1 - move) - 0.022 * trot;
      const drop = l.upper.position.y + bounce - 0.098 - lift;
      // Equal length links, carpus folds forward and hock folds back.
      const bend = l.front * Math.acos(Math.min(1, Math.hypot(z, drop) / (2 * LINK)));
      l.upper.rotation.x = -Math.atan2(z, drop) - bend;
      l.lower.rotation.x = 2 * bend;
      l.hoof.rotation.x = 1.5 * lift - l.upper.rotation.x - l.lower.rotation.x;
    }
    return 0.55 + bounce;
  }

  dispose() {
    this.root.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.mesh.dispose();
  }
}
