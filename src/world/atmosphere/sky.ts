import * as SunCalc from 'suncalc';
import {
  cameraPosition,
  dot,
  exp,
  float,
  floor,
  Fn,
  fog,
  fract,
  hash,
  materialEnvIntensity,
  max,
  mix,
  type Nd,
  normalize,
  oneMinus,
  positionLocal,
  positionWorld,
  pow,
  renderGroup,
  saturate,
  smoothstep,
  step,
  texture,
  vec3,
} from 'three/tsl';
/** Sky dome, sun and moon, image-based light, fog and the hour of the day at 22.28°N 114.14°E. */
import type { Color } from 'three/webgpu';
import {
  BackSide,
  type DirectionalLight,
  Mesh,
  MeshBasicNodeMaterial,
  PMREMGenerator,
  type Renderer,
  Scene,
  SphereGeometry,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';

import type { Quality } from '../../core/rendering/quality';
import { U } from '../../core/rendering/shared-uniforms';
import { refreshScenery } from '../../core/rendering/still';
import { daylight, type Rgb } from '../../logic/daylight';
import { clamp } from '../../logic/math';
import { castShadows, type Lamps, Shadows } from './shadows';

/** Where the moon stands, all night. */
const MOON = new Vector3(0.45, 0.62, -0.42).normalize();
/** Sun altitude, in degrees, at which the moon takes over as the light that casts shadows. */
const SWAP = -2;
/** The lowest the light comes in, in radians: shadows never get longer than about five times the height. */
const LOWEST = 0.2;
const HKU = { lat: 22.2835, lng: 114.1371 };
/** Mid-September: peak typhoon season, sunset around 18:26. */
const DAY = '2026-09-12T00:00:00+08:00';

/** Clear-sky gradient with a sun glow — shared by the dome, the fog and the water. */
export const skyGradient = Fn(([d]: [Nd]) => {
  const h = saturate(d.y);
  const base = mix(U.horizon, U.zenith, pow(h, 0.52));
  const s = saturate(dot(d, U.orb));
  const band = exp(h.mul(-5.5));
  return base.add(U.glow.mul(pow(s, 5).mul(0.55).mul(band.add(0.25)))).add(U.glow.mul(pow(s, 48).mul(0.7)));
});

function domeColor(noise: Texture, full: boolean) {
  return Fn(() => {
    const d = normalize(positionLocal);
    const col = skyGradient(d).toVar();
    const cs = dot(d, U.orb);
    if (full) {
      const disc = smoothstep(0.99965, 0.99985, cs).mul(oneMinus(U.storm));
      col.addAssign(U.sunCol.mul(disc).mul(mix(16, 2.2, U.night)));
      const grid = d.mul(210);
      const star = step(0.9965, hash(dot(floor(grid), vec3(1, 157, 113)))).mul(
        oneMinus(smoothstep(0.1, 0.5, fract(grid).sub(0.5).length())),
      );
      col.addAssign(
        vec3(0.85, 0.9, 1)
          .mul(star)
          .mul(U.night)
          .mul(oneMinus(U.storm))
          .mul(saturate(d.y.mul(3)))
          .mul(0.9),
      );
    }
    // two cloud decks scrolling with the wind; the storm fills them in
    const p = d.xz.div(max(d.y, 0.045).add(0.12));
    const drift = U.wind.mul(U.t.mul(0.0011));
    const n1 = texture(noise, p.mul(0.055).add(drift)).r;
    const n2 = texture(noise, p.mul(0.19).add(drift.mul(1.8))).g;
    const n3 = texture(noise, p.mul(0.52).add(drift.mul(2.6))).b;
    const density = n1.mul(0.56).add(n2.mul(0.29)).add(n3.mul(0.15));
    const cover = smoothstep(mix(0.53, 0.2, U.storm), mix(0.74, 0.6, U.storm), density).mul(smoothstep(0.0, 0.14, d.y));
    const edge = oneMinus(smoothstep(0.3, 0.75, density));
    const silver = pow(saturate(cs), 7).mul(1.3).add(0.22);
    const litCloud = mix(U.horizon.mul(0.85), U.sunCol, 0.35).mul(silver.mul(edge).add(0.5));
    const dark = mix(litCloud, U.horizon.mul(0.42).add(vec3(0.012, 0.014, 0.02)), U.storm.mul(0.85));
    // city light bouncing off the cloud base
    const urban = vec3(0.5, 0.3, 0.2)
      .mul(U.night)
      .mul(exp(saturate(d.y).mul(-3.4)))
      .mul(0.17);
    col.assign(mix(col, dark.mul(mix(0.55, 1.15, n2)), cover.mul(0.92)).add(urban.mul(cover.add(0.25))));
    return col.add(vec3(0.62, 0.72, 1).mul(U.flash).mul(cover.mul(1.4).add(0.35)));
  })();
}

const set = (u: { value: Color }, c: Rgb) => u.value.setRGB(...c, 'srgb');

export class Sky {
  readonly dome: Mesh;
  /** Minutes since midnight, Hong Kong time. */
  minutes = 17 * 60 + 38;
  storm = 0;
  ambient = 1;
  private readonly probe = new Scene();
  private readonly pmrem: PMREMGenerator;
  private lastBake = { minutes: -99, storm: -9 };
  private envTarget: { texture: Texture; dispose(): void } | null = null;
  private readonly dir = new Vector3();
  readonly shadows: Shadows;
  readonly sun: DirectionalLight;

  constructor(
    renderer: WebGPURenderer,
    readonly lamps: Lamps,
    private readonly scene: Scene,
    noise: Texture,
    private readonly q: Quality,
  ) {
    this.sun = lamps.sun;
    this.shadows = new Shadows(lamps, q);
    // the desktop materials look their shadow up through the light, the phone ones ask for it themselves
    if (!q.lite) Object.assign(this.sun.shadow, { shadowNode: castShadows(lamps, true) });
    // it follows the hour, and is the same for everything
    materialEnvIntensity.setGroup(renderGroup);
    const make = (full: boolean) => {
      const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
      return Object.assign(m, { colorNode: domeColor(noise, full) });
    };
    this.dome = new Mesh(new SphereGeometry(2600, 48, 24), make(true));
    this.dome.frustumCulled = false;
    // drawn after everything solid, so hidden sky costs nothing
    this.dome.renderOrder = 10;
    scene.add(this.dome, this.sun, this.sun.target);
    this.probe.add(new Mesh(new SphereGeometry(50, 32, 16), make(false)));
    this.pmrem = new PMREMGenerator(renderer satisfies Renderer);
    const dist = positionWorld.sub(cameraPosition).length();
    const view = normalize(positionWorld.sub(cameraPosition));
    const low = exp(max(positionWorld.y, 0).mul(-0.0085)).mul(0.75).add(0.4);
    const amount = oneMinus(exp(dist.mul(U.fogDensity).mul(low).negate()));
    const tint = skyGradient(normalize(vec3(view.x, float(0.04).add(max(view.y, 0).mul(0.35)), view.z)));
    const urban = vec3(0.34, 0.22, 0.2).mul(U.night).mul(0.11);
    Object.assign(scene, { fogNode: fog(tint.add(urban).add(vec3(0.3, 0.36, 0.5).mul(U.flash).mul(0.5)), amount) });
  }

  /** Sun altitude in degrees for the current minute. */
  get altitude() {
    const when = new Date(Date.parse(DAY) + this.minutes * 60_000);
    return SunCalc.getPosition(when, HKU.lat, HKU.lng).altitude;
  }

  update(focus: Vector3, force = false) {
    const when = new Date(Date.parse(DAY) + this.minutes * 60_000);
    const pos = SunCalc.getPosition(when, HKU.lat, HKU.lng);
    const alt = pos.altitude;
    const [a, h] = [(pos.azimuth * Math.PI) / 180, (alt * Math.PI) / 180];
    const day = daylight(alt, this.storm);
    // SunCalc's azimuth runs clockwise from north; the world has north at -Z and east at +X.
    const from = (height: number) =>
      this.dir.set(Math.sin(a) * Math.cos(height), Math.sin(height), -Math.cos(a) * Math.cos(height));
    // the afterglow stays where the sun went down until the sky is dark
    U.orb.value.copy(alt < -5 ? MOON : from(Math.max(h, 0.05)));
    // a sun on the horizon reaches no street, so its light stops sinking early and the moon takes over soon after
    if (alt < SWAP) this.dir.copy(MOON);
    else from(Math.max(h, LOWEST));
    set(U.zenith, day.zenith);
    set(U.horizon, day.horizon);
    set(U.glow, day.glow);
    set(U.sunCol, day.key);
    U.sunDir.value.copy(this.dir);
    U.minutes.value = this.minutes;
    U.night.value = day.night;
    U.exposure.value = day.exposure;
    U.fogDensity.value = 0.00062 + this.storm * 0.0021;
    this.ambient = day.ambient;
    this.scene.environmentIntensity = day.ambient * 1.05 + day.night * 0.12;
    this.sun.color.copy(U.sunCol.value);
    const dip = clamp(Math.abs(alt - SWAP) / 0.7); // fade while the key swaps from sun to moon
    this.sun.intensity = day.keyIntensity * dip;
    U.sunPower.value = this.sun.intensity;
    U.ambient.value = day.ambient;
    this.shadows.update(focus, this.dir);
    // the sharp map has moved, and with it the place where the wide one takes over
    if (this.sun.shadow.needsUpdate) refreshScenery();
    if (this.q.lite) return;
    if (
      force ||
      Math.abs(this.minutes - this.lastBake.minutes) > 9 ||
      Math.abs(this.storm - this.lastBake.storm) > 0.16
    )
      this.bake();
  }

  private bake() {
    this.lastBake = { minutes: this.minutes, storm: this.storm };
    const next = this.pmrem.fromScene(this.probe, 0.02, 1, 100);
    this.scene.environment = next.texture;
    this.envTarget?.dispose();
    this.envTarget = next;
    refreshScenery();
  }
}
