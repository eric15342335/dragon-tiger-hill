/** What an explosion throws about: a white core, rolling orange fire, a column of black smoke that lingers, burning
 * scraps and now and then a wheel. Everything comes from fixed pools, and nothing is drawn while they are empty. */
import { attribute, oneMinus, smoothstep, uv, vec3 } from 'three/tsl';
import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  TetrahedronGeometry,
  Vector3,
} from 'three/webgpu';

interface Bit {
  p: Vector3;
  v: Vector3;
  /** Below zero it has yet to appear. */
  age: number;
  life: number;
  size: number;
  floor: number;
}
const bit = (): Bit => ({ p: new Vector3(), v: new Vector3(), age: 1, life: 0, size: 0, floor: 0 });

class Pool {
  readonly bits: Bit[];
  readonly mesh: InstancedMesh;
  readonly fade: InstancedBufferAttribute;
  private next = 0;

  constructor(count: number, geometry: BufferGeometry, material: MeshBasicNodeMaterial) {
    this.bits = Array.from({ length: count }, bit);
    this.fade = new InstancedBufferAttribute(new Float32Array(count), 1);
    geometry.setAttribute('fade', this.fade);
    this.mesh = new InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, new Color());
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  take(at: Vector3, age: number, life: number, size: number) {
    const b = this.bits[this.next];
    this.next = (this.next + 1) % this.bits.length;
    b.p.copy(at);
    b.v.set(0, 0, 0);
    Object.assign(b, { age, life, size, floor: -Infinity });
    return b;
  }
  /** Draws whoever is alive. `look` says how big, what colour and how solid one is, `k` running from 0 to 1. */
  draw(dt: number, look: (b: Bit, k: number, i: number) => void) {
    let count = 0;
    const none = new Matrix4().makeScale(0, 0, 0);
    for (const [i, b] of this.bits.entries()) {
      b.age += dt;
      if (b.age < 0 || b.age >= b.life) {
        this.mesh.setMatrixAt(i, none);
        continue;
      }
      count = i + 1;
      look(b, b.age / b.life, i);
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.fade.needsUpdate = true;
  }
}

const white = () => new MeshBasicNodeMaterial({ fog: false });
/** A soft round billboard, coloured and faded one by one. */
export const soft = () => {
  const edge = uv().sub(0.5).length();
  return Object.assign(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), {
    colorNode: vec3(1, 1, 1),
    opacityNode: oneMinus(smoothstep(0.22, 0.5, edge)).mul(attribute('fade', 'float')),
  });
};
const spread = (x: number, y = x, z = x) =>
  new Vector3((Math.random() - 0.5) * x, (Math.random() - 0.5) * y, (Math.random() - 0.5) * z);

export class Blast {
  readonly group = new Group();
  private readonly smoke = new Pool(128, new PlaneGeometry(1, 1), soft());
  private readonly fire = new Pool(160, new PlaneGeometry(1, 1), soft());
  private readonly scraps = new Pool(64, new TetrahedronGeometry(1), white());
  private readonly wheels = new Pool(6, new CylinderGeometry(1, 1, 0.65, 14).rotateZ(Math.PI / 2), white());
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly colour = new Color();

  constructor() {
    // fire is drawn over its own smoke
    this.smoke.mesh.renderOrder = 1;
    this.fire.mesh.renderOrder = 2;
    this.group.add(this.smoke.mesh, this.fire.mesh, this.scraps.mesh, this.wheels.mesh);
  }

  /** `floor` is the height of the ground under the blast. */
  burst(at: Vector3, floor: number, dispersed: boolean) {
    this.fire.take(at, 0, 0.18, 4).floor = 1;
    for (let i = 0; i < 24; i++) {
      const b = this.fire.take(at.clone().add(spread(2.5, 1.5)), -Math.random() * 0.15, 0.7 + Math.random() * 0.7, 4.4);
      b.v.copy(spread(11, 5, 11)).y += 2 + Math.random() * 4;
      b.floor = 0;
    }
    // Don't fill the gap a grenade just opened with a second wall of smoke.
    if (!dispersed) {
      for (let i = 0; i < 28; i++) this.plume(at.clone().add(spread(2.4, 1, 2.4)), -0.2 - Math.random() * 1.6, 2.6);
    }
    for (let i = 0; i < 20; i++) {
      const b = this.scraps.take(at, 0, 3 + Math.random() * 3, 0.16 + Math.random() * 0.2);
      b.v.copy(spread(16, 0, 16)).y = 4 + Math.random() * 8;
      b.floor = floor + b.size * 0.4;
    }
  }
  /** One roll of black smoke, `delay` seconds from now if that is below zero. */
  plume(at: Vector3, delay = 0, size = 1.8) {
    const b = this.smoke.take(at, delay, 4.5 + Math.random() * 2.5, size);
    b.v.copy(spread(0.9, 0, 0.9)).y = 1.3 + Math.random() * 1.4;
  }
  /** A wheel torn off, which bounces away and lies where it stops. */
  wheel(at: Vector3, radius: number, floor: number) {
    const b = this.wheels.take(at, 0, 25, radius);
    b.v.copy(spread(9, 0, 9)).y = 6 + Math.random() * 3;
    b.floor = floor + radius;
  }

  private fall(b: Bit, dt: number) {
    b.v.y -= 9.8 * dt;
    b.p.addScaledVector(b.v, dt);
    if (b.p.y >= b.floor) return;
    b.p.y = b.floor;
    // bounces, losing most of its way, and soon lies still
    b.v.set(b.v.x * 0.6, -b.v.y * 0.35, b.v.z * 0.6);
    if (b.v.y < 1) b.v.set(0, 0, 0);
  }
  private place(pool: Pool, i: number, p: Vector3, turn: Quaternion, size: number) {
    pool.mesh.setMatrixAt(i, this.m.compose(p, turn, this.s.setScalar(size)));
  }

  update(dt: number, facing: Quaternion) {
    this.smoke.draw(dt, (b, k, i) => {
      b.p.addScaledVector(b.v, dt);
      b.v.multiplyScalar(1 - dt * 0.25);
      this.place(this.smoke, i, b.p, facing, b.size * (1 + k * 1.8));
      this.smoke.mesh.setColorAt(i, this.colour.setScalar(0.012 + k * 0.05));
      this.smoke.fade.setX(i, 0.85 * Math.min(1, k * 8) * (1 - k));
    });
    this.fire.draw(dt, (b, k, i) => {
      b.p.addScaledVector(b.v, dt);
      b.v.multiplyScalar(Math.max(0, 1 - dt * 3));
      this.place(this.fire, i, b.p, facing, b.size * (0.45 + Math.sqrt(k)));
      // the core is white hot; the rest cools from orange to a dull red
      if (b.floor === 1) this.colour.setRGB(3, 1.8, 0.7);
      else this.colour.setRGB(2.2 - k * 1.8, 0.55 * (1 - k) ** 2, 0.02);
      this.fire.mesh.setColorAt(i, this.colour);
      this.fire.fade.setX(i, Math.min(1, (1 - k) * 1.8));
    });
    this.scraps.draw(dt, (b, k, i) => {
      this.fall(b, dt);
      this.q.setFromAxisAngle(this.s.set(0.6, 0.64, 0.48), b.v.lengthSq() ? b.age * 9 + i : i);
      this.place(this.scraps, i, b.p, this.q, b.size * Math.min(1, (1 - k) * 5));
      const glow = Math.max(0, 1 - b.age / 2.2);
      this.scraps.mesh.setColorAt(i, this.colour.setRGB(0.015 + glow * 2.5, 0.012 + glow * 0.6, 0.01));
      // burning as it flies, trailing flame
      if (glow > 0.3 && b.v.lengthSq() > 4 && Math.random() < dt * 20) this.fire.take(b.p, 0, 0.2, b.size * 1.6);
    });
    this.wheels.draw(dt, (b, _, i) => {
      this.fall(b, dt);
      // rolls while it moves and falls flat when it stops
      this.q.setFromAxisAngle(this.s.set(0, 0, 1), b.v.lengthSq() ? b.age * 11 : Math.PI / 2);
      if (b.v.lengthSq() === 0) b.p.y = b.floor - b.size * 0.67;
      this.place(this.wheels, i, b.p, this.q, b.size);
      this.wheels.mesh.setColorAt(i, this.colour.setScalar(0.012));
    });
  }
}
