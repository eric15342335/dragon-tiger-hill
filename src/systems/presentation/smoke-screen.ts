/** A smoke grenade's cloud: a dense, white-grey column of billboards that fills the canister's cylinder for its
 * whole life, swells out in the first moment, and thins away in the last. Every cloud gets a fixed share of one
 * instanced pool, so any number up to the limit costs a single draw. */
import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  type Quaternion,
  Vector3,
} from 'three/webgpu';

import { U } from '../../core/rendering/shared-uniforms';
import { rng } from '../../core/rng';
import { aged, cloudAt, density, intersects, SMOKE, type SmokeCloud } from '../../logic/smoke';
import { soft } from './blast';

/** Billboards for one cloud. */
const PER_CLOUD = 56;
/** Wide, opaque rolls down the middle: what makes the cloud solid and whites out a camera inside it. */
const HEART = 12;
/** Puffs spread over the footprint and height, from the ground to the top. */
const BODY = 36;
/** Smaller, faster, thinner puffs at the rim, for a ragged and billowing outline. */
const WISPS = PER_CLOUD - HEART - BODY;
const POOL = SMOKE.limit * PER_CLOUD;

/** Seconds for the cloud to reach its full footprint. */
const GROW = 1.5;
/** Seconds of thinning at the end of its life. */
const RECEDE = 1.5;
/** Seconds for the first smoke to show at the canister. */
const BURST = 0.25;
/** The golden angle, which spreads puffs evenly instead of stacking them in rows. */
const GOLDEN = 2.399963229728653;
/** Where a puff's climb starts and how much of the height it covers. Below ground the picture clips it. */
const LOW = 0.09;
const SPAN = 0.72;
/** The share of a puff's climb spent appearing at the bottom and dissolving at the top, so the wrap is unseen. */
const RISE_IN = 0.06;
const RISE_OUT = 0.08;

const fract = (v: number) => v - Math.floor(v);

interface Puff {
  /** Distance from the axis, as a fraction of the cloud's radius. */
  r: number;
  /** Where it starts round the axis, in radians. */
  a: number;
  /** Where it starts in its slow climb, 0 at the ground and 1 at the top. */
  h: number;
  /** Share of the climb per second. */
  rise: number;
  /** Radians per second round the axis; negative turns the other way. */
  spin: number;
  /** How far in and out it breathes, as a fraction of the radius. */
  orbit: number;
  /** Speed of that breathing and of its gentle bobbing, in radians per second. */
  orbitRate: number;
  /** Width of the billboard as a fraction of the radius. */
  size: number;
  /** Most opaque it ever gets, before the cloud's own fades. */
  alpha: number;
  /** Speed of its private billowing, in radians per second. */
  pulse: number;
  phase: number;
  /** -1 to 1: a little cooler or warmer than its neighbours. */
  warm: number;
}

/** Fixed puff shapes, laid out once with a seeded generator so every run and every cloud is repeatable. */
const PUFFS: readonly Puff[] = (() => {
  const rnd = rng(0x51f15e);
  const list: Puff[] = [];
  const phase = () => rnd() * Math.PI * 2;
  for (let i = 0; i < HEART; i++) {
    list.push({
      r: 0.36 * Math.sqrt((i + 0.5) / HEART) * (0.6 + 0.4 * rnd()),
      a: i * GOLDEN + (rnd() - 0.5) * 0.6,
      h: fract(i * 0.6180339887 + 0.13 + rnd() * 0.05),
      rise: 0.006 + rnd() * 0.006,
      spin: 0.03 + rnd() * 0.05,
      orbit: 0.02 + rnd() * 0.035,
      orbitRate: 0.25 + rnd() * 0.35,
      size: 0.82 + rnd() * 0.3,
      alpha: 0.39 + rnd() * 0.1,
      pulse: 0.35 + rnd() * 0.45,
      phase: phase(),
      warm: rnd() * 2 - 1,
    });
  }
  for (let i = 0; i < BODY; i++) {
    list.push({
      r: 0.78 * Math.sqrt((i + 0.5) / BODY) * (0.86 + 0.14 * rnd()),
      a: i * GOLDEN + (rnd() - 0.5) * 0.4,
      h: fract(i * 0.6180339887 + 0.41 + rnd() * 0.06),
      rise: 0.009 + rnd() * 0.011,
      spin: (rnd() < 0.28 ? -1 : 1) * (0.035 + rnd() * 0.075),
      orbit: 0.03 + rnd() * 0.05,
      orbitRate: 0.2 + rnd() * 0.4,
      size: 0.62 + rnd() * 0.28,
      alpha: 0.3 + rnd() * 0.12,
      pulse: 0.3 + rnd() * 0.55,
      phase: phase(),
      warm: rnd() * 2 - 1,
    });
  }
  for (let i = 0; i < WISPS; i++) {
    list.push({
      r: 0.66 + rnd() * 0.3,
      a: i * GOLDEN + rnd() * 0.5,
      h: fract(i * 0.6180339887 + 0.29 + rnd() * 0.08),
      rise: 0.016 + rnd() * 0.016,
      spin: (i % 2 === 0 ? 1 : -1) * (0.07 + rnd() * 0.09),
      orbit: 0.05 + rnd() * 0.06,
      orbitRate: 0.25 + rnd() * 0.45,
      size: 0.42 + rnd() * 0.26,
      alpha: 0.16 + rnd() * 0.1,
      pulse: 0.4 + rnd() * 0.6,
      phase: phase(),
      warm: rnd() * 2 - 1,
    });
  }
  return list;
})();

export class SmokeScreen {
  readonly group = new Group();
  /** The clouds the rules and NPC sight read. Always this same array, updated in place. */
  readonly clouds: SmokeCloud[] = [];
  /** The single draw: one quad per puff, positioned and tinted every update. Public so tests can see what is drawn. */
  readonly mesh: InstancedMesh;
  private readonly fade: InstancedBufferAttribute;
  private readonly m = new Matrix4();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly tint = new Color(1, 1, 1);

  constructor() {
    this.fade = new InstancedBufferAttribute(new Float32Array(POOL), 1);
    this.fade.setUsage(DynamicDrawUsage);
    const geometry = new PlaneGeometry(1, 1);
    geometry.setAttribute('fade', this.fade);
    this.mesh = new InstancedMesh(geometry, soft(), POOL);
    this.mesh.name = 'smoke-screen';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    // Over the world and its contact shadows, and over explosion smoke and fire: a bank of smoke is one body.
    this.mesh.renderOrder = 4;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    for (let i = 0; i < POOL; i++) this.mesh.setColorAt(i, this.tint);
    this.mesh.instanceColor?.setUsage(DynamicDrawUsage);
    this.group.add(this.mesh);
  }

  /** Lets a grenade's cloud go at the ground position of the canister. The oldest cloud gives way at the limit. */
  add(at: Vector3) {
    if (this.clouds.length === SMOKE.limit) this.clouds.shift();
    this.clouds.push(cloudAt(at.x, at.y, at.z));
  }

  /** A blast clears every bank of smoke containing it. The fireball must show on this very frame. */
  disperse(at: Vector3, facing: Quaternion) {
    let changed = false;
    for (const cloud of this.clouds) {
      if (density(cloud) === 0 || !intersects(cloud, at, at)) continue;
      cloud.recovery = SMOKE.dispersal + SMOKE.refill;
      changed = true;
    }
    if (changed) this.draw(facing);
    return changed;
  }

  /** Ages the clouds and redraws every puff facing the camera. `facing` is the camera's quaternion. */
  update(dt: number, facing: Quaternion) {
    if (!this.clouds.length) return;
    // Keep the array shared with NPC sight, including on the frame the last cloud clears.
    const next = aged(this.clouds, dt);
    this.clouds.length = 0;
    this.clouds.push(...next);
    this.draw(facing);
  }

  private draw(facing: Quaternion) {
    const night = U.night.value;
    const shade = 1 - 0.1 * U.storm.value;
    // Unlit smoke keeps its own colour: sunlit white in the day, a cooler moonlit grey at night, both readable.
    const red = (0.8 - 0.69 * night) * shade;
    const green = (0.815 - 0.695 * night) * shade;
    const blue = (0.84 - 0.69 * night) * shade;

    let drawn = 0;
    for (const cloud of this.clouds) {
      const strength = density(cloud);
      if (strength === 0) continue;
      const left = cloud.left;
      // The same canister keeps its orientation and tint as older clouds clear.
      const turn = cloud.x * 1.73 + cloud.z * 2.31;
      const warm = Math.sin(turn + cloud.y) * 0.035;
      const age = Math.max(0, SMOKE.seconds - left);
      // A quick first burst that keeps expanding, more gently, until the whole volume stands at 1.5 seconds.
      const grow = 1 - (1 - Math.min(1, age / GROW)) ** 2;
      const arrive = Math.min(1, age / BURST);
      // The last seconds thin the cloud while it swells a little, as if the smoke were dispersing on the air.
      const losing = Math.min(1, Math.max(0, 1 - left / RECEDE));
      const weight = strength * arrive * (1 - losing * losing);
      const radiusK = 0.22 + 0.78 * grow;
      const heightK = 0.24 + 0.76 * grow;
      // The returning wisps puff out as they thicken, keeping their original drift.
      const sizeK = (0.7 + 0.3 * strength) * (0.26 + 0.74 * grow) * (1 + 0.16 * losing);
      const { x: cx, y: cy, z: cz, radius, height } = cloud;

      for (let k = 0; k < PUFFS.length; k++) {
        const p = PUFFS[k];
        const rhythm = age * p.pulse;
        // Up through the column, wrapping unseen at the ends, so the cloud rises and keeps its shape.
        const q = fract(p.h + age * p.rise);
        const edge = Math.min(1, q / RISE_IN) * Math.min(1, (1 - q) / RISE_OUT);
        const opacity = weight * edge * p.alpha * (0.9 + 0.1 * Math.sin(rhythm + p.phase));
        if (opacity <= 0) continue;

        const angle = p.a + turn + p.spin * age;
        const reach = Math.max(0, p.r + p.orbit * Math.sin(age * p.orbitRate + p.phase)) * radiusK * radius;
        const size = radius * p.size * sizeK * (1 + 0.075 * Math.sin(rhythm + p.phase));
        this.at.set(
          cx + Math.cos(angle) * reach,
          // high enough for its soft edge to meet the ground, which would cut straight through a lower one
          cy + Math.max(size * 0.4, height * (LOW + SPAN * q) * heightK) + 0.08 * Math.sin(age * p.orbitRate + p.phase),
          cz + Math.sin(angle) * reach,
        );
        this.size.setScalar(size);
        this.mesh.setMatrixAt(drawn, this.m.compose(this.at, facing, this.size));
        // Light from above: higher rolls are paler, and each puff carries a little warm or cool variation.
        const tone = 0.78 + 0.28 * q + 0.11 * p.warm + warm;
        this.tint.setRGB(red * tone, green * tone, blue * tone);
        this.mesh.setColorAt(drawn, this.tint);
        this.fade.setX(drawn, opacity);
        drawn++;
      }
    }
    this.mesh.count = drawn;
    this.mesh.visible = drawn > 0;
    if (drawn > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
      this.fade.needsUpdate = true;
    }
  }

  /** Takes every cloud and every puff out of the picture at once. */
  clear() {
    this.clouds.length = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
