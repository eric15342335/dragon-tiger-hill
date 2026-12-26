import { float, mix, oneMinus, positionLocal, sin, smoothstep, uv, vec3 } from 'three/tsl';
/** Mission beacons, flight rings, pickups, headlights and smoke. */
import {
  AdditiveBlending,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  SpotLight,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';

import type { Vehicle } from '../../actors/vehicles/vehicle';
import { hex, GeometryBuilder, type Style, type V3 } from '../../core/geometry/geometry-builder';
import { U } from '../../core/rendering/shared-uniforms';
import { softenLamps } from '../../core/rendering/soft-lamps';
import { tracer } from '../../logic/arms';

const glow = (color: [number, number, number], power: number) =>
  Object.assign(
    new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      fog: false,
    }),
    {
      colorNode: vec3(...color).mul(power),
      opacityNode: oneMinus(uv().y)
        .pow(2.2)
        .mul(
          sin(U.t.mul(3).add(positionLocal.y.mul(1.6)))
            .mul(0.12)
            .add(0.62),
        ),
    },
  );

/** A faint column of jade light, so that a hidden tiger can be spotted from down the street. */
export function tigerColumn() {
  return new Mesh(new CylinderGeometry(0.16, 0.3, 4.5, 12, 1, true).translate(0, 2.25, 0), glow([0.2, 1, 0.55], 1.2));
}

/** A jade seal: a crouching tiger carved on a square stamp, modelled from overlapping ellipsoids. */
export function tigerGeometry() {
  const k = new GeometryBuilder(0);
  const jade: Style = { mat: 'body', c: hex('#2fb07e'), a: [0.14, 0.05, 0.42, 4] };
  const dark: Style = { ...jade, c: hex('#0b4532') };
  const m = new Matrix4();
  const turn = new Quaternion();
  const lump = (style: Style, at: V3, size: V3, pitch = 0, detail = 18) => {
    turn.setFromEuler(new Euler(pitch, 0, 0));
    k.add(
      style,
      new SphereGeometry(1, detail, detail * 0.7),
      m.compose(new Vector3(...at), turn, new Vector3(...size)),
    );
  };
  k.box(jade, 0, 0, 0, 0.36, 0.13, 0.5);
  k.box(dark, 0, 0.015, 0, 0.368, 0.02, 0.508);
  lump(jade, [0, 0.27, -0.03], [0.115, 0.1, 0.2]);
  lump(jade, [0, 0.29, -0.13], [0.125, 0.12, 0.11]);
  lump(jade, [0, 0.3, 0.1], [0.12, 0.115, 0.1]);
  lump(jade, [0, 0.4, 0.2], [0.098, 0.09, 0.09]);
  lump(jade, [0, 0.375, 0.275], [0.055, 0.042, 0.04]);
  lump(dark, [0, 0.394, 0.31], [0.017, 0.012, 0.012], 0, 8);
  for (const s of [-1, 1]) {
    lump(jade, [s * 0.066, 0.48, 0.18], [0.03, 0.034, 0.016], -0.2, 10);
    lump(dark, [s * 0.036, 0.424, 0.279], [0.013, 0.014, 0.01], 0, 8);
    lump(jade, [s * 0.09, 0.2, -0.13], [0.045, 0.085, 0.09], 0.2);
    lump(jade, [s * 0.095, 0.155, -0.02], [0.038, 0.032, 0.075]);
    lump(jade, [s * 0.075, 0.2, 0.15], [0.036, 0.09, 0.042]);
    lump(jade, [s * 0.075, 0.153, 0.2], [0.04, 0.03, 0.055]);
  }
  const tail = new CatmullRomCurve3(
    [
      [0, 0.25, -0.22],
      [0.07, 0.19, -0.27],
      [0.14, 0.18, -0.17],
      [0.155, 0.23, -0.06],
      [0.13, 0.29, -0.02],
    ].map((p) => new Vector3(...p)),
  );
  k.add(jade, new TubeGeometry(tail, 24, 0.022, 8), new Matrix4());
  for (const [z, r] of [
    [-0.17, 0.118],
    [-0.1, 0.122],
    [-0.02, 0.105],
    [0.06, 0.114],
    [0.13, 0.112],
  ])
    k.add(
      dark,
      new TorusGeometry(r, 0.008, 6, 22, Math.PI * 0.86).rotateZ(Math.PI * 0.07),
      new Matrix4().makeTranslation(0, 0.292, z),
    );
  return k.geo('body', 0, 0).build();
}

/** A packed holdall, for what a boss leaves behind. */
export function holdallGeometry() {
  const k = new GeometryBuilder(0);
  const cloth: Style = { mat: 'body', c: hex('#8a5a24'), a: [0.7, 0, 0, 0] };
  const strap: Style = { ...cloth, c: hex('#15120f') };
  k.box(cloth, 0, 0, 0, 0.76, 0.32, 0.36);
  k.box(cloth, 0, 0.32, 0, 0.68, 0.05, 0.24);
  for (const s of [-0.2, 0.2]) k.box(strap, s, 0, 0, 0.05, 0.385, 0.375);
  k.box(strap, 0, 0.45, 0, 0.35, 0.03, 0.05);
  for (const s of [-0.16, 0.16]) k.box(strap, s, 0.36, 0, 0.03, 0.1, 0.05);
  return k.geo('body', 0, 0).build();
}

const PUFFS = 64;
const TRACERS = 28;
interface Puff {
  p: Vector3;
  v: Vector3;
  age: number;
  life: number;
  size: number;
}
export const PLAIN = new Color(0.07, 0.072, 0.08);
export const GROW_LAMP = new Color(0.62, 0.2, 0.52);
const HEADLIGHT = new Color(0.62, 0.56, 0.45);
export class Effects {
  readonly group = new Group();
  readonly beacon = new Mesh(
    new CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0),
    glow([1, 0.62, 0.2], 1.6),
  );
  private readonly pointer = new Mesh(
    new ConeGeometry(0.42, 0.85, 4, 1).rotateX(Math.PI),
    Object.assign(new MeshBasicNodeMaterial({ fog: false }), { colorNode: vec3(1.5, 0.72, 0.16) }),
  );
  readonly rings: InstancedMesh;
  readonly lamp = new SpotLight(0xfff0d4, 0, 60, 0.52, 0.55, 1.5);
  /** Keeps faces readable after dark, from just over the camera's shoulder. */
  private readonly fill = new PointLight(0xffe2c0, 0, 13, 1.4);
  /** Colour of the light around you on foot. The farm's lamps turn it pink. */
  readonly hue = PLAIN.clone();
  private readonly subject = new Vector3();
  private readonly smoke: InstancedMesh;
  private readonly size = new Vector3();
  private readonly puffPool: Puff[] = Array.from({ length: PUFFS }, () => ({
    p: new Vector3(),
    v: new Vector3(),
    age: 9,
    life: 1,
    size: 1,
  }));
  private next = 0;
  private readonly tracers: InstancedMesh;
  private readonly streakPool = Array.from({ length: TRACERS }, () => ({
    a: new Vector3(),
    b: new Vector3(),
    age: 99,
    life: 0,
    wide: 1,
  }));
  private streak = 0;
  private fired = 0;
  /** One real light, shared by whichever gun fired last. */
  private readonly burst = new PointLight(0xffc878, 0, 14, 1.6);
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();

  constructor() {
    softenLamps();
    this.rings = new InstancedMesh(
      new TorusGeometry(1, 0.055, 10, 56),
      Object.assign(new MeshBasicNodeMaterial({ fog: false }), {
        colorNode: mix(vec3(0.1, 1.6, 1.1), vec3(2.4, 1.3, 0.3), sin(U.t.mul(4)).mul(0.5).add(0.5)),
      }),
      16,
    );
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    const soft = oneMinus(smoothstep(0.05, 0.5, uv().sub(0.5).length()));
    this.smoke = new InstancedMesh(
      new PlaneGeometry(1, 1),
      Object.assign(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), {
        colorNode: U.horizon.mul(0.5).add(vec3(0.1, 0.1, 0.11)),
        opacityNode: soft.mul(float(0.3)),
      }),
      PUFFS,
    );
    this.smoke.frustumCulled = false;
    this.tracers = new InstancedMesh(
      new PlaneGeometry(1, 1),
      Object.assign(
        new MeshBasicNodeMaterial({
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          blending: AdditiveBlending,
          fog: false,
        }),
        {
          colorNode: vec3(3.6, 2.3, 1.1),
          opacityNode: oneMinus(smoothstep(0.1, 0.5, uv().y.sub(0.5).abs())).mul(smoothstep(0, 0.35, uv().x)),
        },
      ),
      TRACERS,
    );
    this.tracers.frustumCulled = false;
    this.group.add(this.tracers, this.burst);
    this.beacon.visible = false;
    this.pointer.visible = false;
    this.group.add(this.pointer, this.beacon, this.rings, this.smoke, this.fill, this.lamp, this.lamp.target);
  }
  /** Shows (or hides) the amber column over the current objective. */
  mark(at: { x: number; y: number; z: number } | null, radius: number) {
    this.beacon.visible = at !== null;
    this.pointer.visible = false;
    if (at) {
      this.beacon.position.set(at.x, at.y - 0.5, at.z);
      this.beacon.scale.set(radius, 9, radius);
    }
  }
  /** Takes the column and the pointer out of the picture while people talk, or a camera inside one sees only its glow. */
  markers(on: boolean) {
    this.beacon.material.visible = this.pointer.material.visible = on;
  }
  /** Floats a marker above a moving target, leaving the target itself in plain view. */
  hover(at: { x: number; y: number; z: number }, height: number) {
    this.beacon.visible = false;
    this.pointer.visible = true;
    this.pointer.position.set(at.x, at.y + height + Math.sin(performance.now() / 260) * 0.14, at.z);
    this.pointer.rotation.y = performance.now() / 700;
  }
  light(subject: Vector3, eye: Vector3, on: boolean) {
    this.subject.copy(subject);
    this.fill.intensity = on ? U.night.value * 4.5 : 0;
    this.fill.position.subVectors(eye, subject).setY(0).setLength(1.7);
    this.fill.position.add(subject).setY(subject.y + 2.5);
  }
  course(points: readonly (readonly [number, number, number])[], from: number, radius: number) {
    const rest = points.slice(from, from + 16);
    this.rings.count = rest.length;
    for (const [i, p] of rest.entries()) {
      const next = points[Math.min(points.length - 1, from + i + 1)];
      const prev = points[Math.max(0, from + i - 1)];
      const dir = new Vector3(next[0] - prev[0], 0, next[2] - prev[2]).normalize();
      this.q.setFromUnitVectors(new Vector3(0, 0, 1), dir.lengthSq() ? dir : new Vector3(0, 0, 1));
      const s = radius * (i === 0 ? 1.12 : 0.92);
      this.rings.setMatrixAt(
        i,
        this.m.compose(new Vector3(p[0], p[1] + radius * 0.7, p[2]), this.q, new Vector3(s, s, s)),
      );
    }
    this.rings.instanceMatrix.needsUpdate = true;
  }

  /** Colours the phone renderer's single light: a muzzle flash first, then headlights, then a little light to see by. */
  private kindle(ride: Vehicle | null) {
    const night = U.night.value;
    const flash = this.burst.intensity / 26;
    const [ahead, reach] = ride ? [ride.model.half[2] + 8, 17] : [0, 15];
    const at = U.lantern.value;
    at.set(this.subject.x, this.subject.y + 0.8, this.subject.z, 1 / (reach * reach));
    if (ride) {
      at.x += ride.forward.x * ahead;
      at.y += ride.forward.y * ahead;
      at.z += ride.forward.z * ahead;
    }
    const base = ride ? HEADLIGHT : this.hue;
    U.lanternCol.value.copy(base).multiplyScalar(night);
    U.lanternCol.value.r += flash * 0.9;
    U.lanternCol.value.g += flash * 0.62;
    U.lanternCol.value.b += flash * 0.26;
  }
  /** Hears the path of every bullet. */
  onShot?: (from: Vector3, to: Vector3) => void;
  /** The flash of a shot where it left the barrel and, on every third round, a tracer flying to where it lands. */
  shot(from: Vector3, to: Vector3) {
    this.onShot?.(from, to);
    this.fired += 1;
    if (this.fired % 3 === 0) this.line(from, to, 0.022, Infinity);
    const ahead = new Vector3().subVectors(to, from).setLength(0.34).add(from);
    this.line(from, ahead, 0.24, 0.05);
    this.burst.position.copy(from);
    this.burst.intensity = 26;
  }
  /** A streak that stands still for `life` seconds, or flies if that has no end. */
  private line(a: Vector3, b: Vector3, wide: number, life: number) {
    const s = this.streakPool[this.streak];
    this.streak = (this.streak + 1) % TRACERS;
    s.a.copy(a);
    s.b.copy(b);
    Object.assign(s, { wide, life, age: 0 });
  }
  /** A burst of sparks, as when steel is torn. */
  sparks(at: Vector3) {
    for (let i = 0; i < 10; i++) {
      const way = new Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).setLength(0.3 + Math.random());
      this.line(at, way.add(at), 0.04, 0.12 + Math.random() * 0.3);
    }
    this.burst.position.copy(at);
    this.burst.intensity = 26;
  }
  /** Firelight, borrowed from the muzzle flash while nothing brighter wants it. */
  blaze(at: Vector3, power: number) {
    if (this.burst.intensity > power) return;
    this.burst.position.copy(at).y += 1.2;
    this.burst.intensity = power;
  }
  puff(at: Vector3, size: number) {
    const p = this.puffPool[this.next];
    this.next = (this.next + 1) % PUFFS;
    p.p.copy(at);
    p.v.set((Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8);
    Object.assign(p, { age: 0, life: 0.8 + Math.random() * 0.7, size });
  }
  update(dt: number, ride: Vehicle | null, facing: Quaternion) {
    for (const [i, p] of this.puffPool.entries()) {
      p.age += dt;
      p.p.addScaledVector(p.v, dt);
      const k = p.age < p.life ? p.size * (0.5 + p.age * 1.7) * Math.min(1, (p.life - p.age) * 3) : 0;
      this.smoke.setMatrixAt(i, this.m.compose(p.p, facing, this.size.setScalar(k)));
    }
    this.smoke.instanceMatrix.needsUpdate = true;
    this.burst.intensity = Math.max(0, this.burst.intensity - dt * 420);
    this.kindle(ride);
    for (const [i, s] of this.streakPool.entries()) {
      s.age += dt;
      const span = s.a.distanceTo(s.b);
      const lit = s.life === Infinity ? tracer(s.age, span) : s.age < s.life ? { tail: 0, head: span } : null;
      if (!lit) {
        this.tracers.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      // a ribbon along the shot, turned to face the camera
      const x = new Vector3().subVectors(s.b, s.a).divideScalar(span || 1);
      const view = new Vector3(0, 0, 1).applyQuaternion(facing);
      const y = new Vector3().crossVectors(view, x).normalize();
      this.m
        .makeBasis(x.clone().multiplyScalar(lit.head - lit.tail), y.multiplyScalar(s.wide), view)
        .setPosition(s.a.clone().addScaledVector(x, (lit.head + lit.tail) / 2));
      this.tracers.setMatrixAt(i, this.m);
    }
    this.tracers.instanceMatrix.needsUpdate = true;
    const night = U.night.value;
    this.lamp.intensity = ride ? 420 * night : 0;
    if (ride) {
      const nose = ride.model.half[2];
      this.lamp.position
        .copy(ride.position)
        .addScaledVector(ride.forward, nose + 0.1)
        .add(new Vector3(0, ride.model.centre + 0.15, 0));
      this.lamp.target.position
        .copy(ride.position)
        .addScaledVector(ride.forward, nose + 16)
        .add(new Vector3(0, -0.4, 0));
    }
  }
}
