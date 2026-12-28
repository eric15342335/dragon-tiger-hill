import {
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraWorldMatrix,
  cos,
  cross,
  float,
  floor,
  Fn,
  fract,
  hash,
  instanceIndex,
  max,
  type Nd,
  normalize,
  oneMinus,
  positionGeometry,
  pow,
  renderGroup,
  screenSize,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
/** The typhoon itself: rain sheets, splashes, wind-blown debris and lightning, all simulated in the vertex stage. */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LineBasicNodeMaterial,
  LineSegments,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Vector2,
} from 'three/webgpu';

import { U } from '../../core/rendering/shared-uniforms';
import { overcastFor, rainFor } from '../../logic/daylight';
import { damp } from '../../logic/math';
import { exposed, glowTex, landing, mapUV } from './lightmap';

const id = float(instanceIndex);
const rnd = (k: number) => hash(id.mul(3.17).add(k * 71.3));
const identity = new Matrix4();
/** How far the wind has carried things so far. Multiplying today's wind by the time would fling the rain about in a gust. */
export const drift = uniform(new Vector2()).setGroup(renderGroup);

function swarm(count: number, geometry: BufferGeometry, material: MeshBasicNodeMaterial) {
  const mesh = new InstancedMesh(geometry, material, count);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, identity);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  return mesh;
}
/** Wraps a drifting point into a box that follows the camera. */
const wrap = Fn(([p, size]: [Nd, Nd]) => fract(p.div(size)).sub(0.5).mul(size));

/** Middle of a box that lies mostly in front of the camera, where drops are seen. The drops in it stay put in the world. */
const ahead = (wide: Nd) => cameraPosition.sub(cameraWorldMatrix.element(2).xyz.mul(wide.mul(0.3)));
/** Height of one pixel at a distance, in metres. Anything thinner is drawn this wide and fainter, so it cannot flicker. */
const pixel = (far: Nd) => far.mul(2).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y));
/** Water shows what is around it: the sky, the lamps and signs near it, and lightning. */
const lit = (at: Nd, sky: number) =>
  U.horizon
    .mul(sky)
    .add(vec3(0.03, 0.035, 0.045))
    .add(texture(glowTex, mapUV(at.xz)).level(0).rgb.mul(U.night).mul(1.6))
    .add(vec3(1, 1, 1).mul(U.flash));

function rain(count: number) {
  // a small box, a middle one and a large one round the camera, so drops are dense close by and still there far away
  const wide = float(12).mul(pow(2, floor(sqrt(rnd(7)).mul(3))));
  const box = vec3(wide, wide.mul(0.75), wide);
  const start = vec3(rnd(1), rnd(2), rnd(3)).mul(box);
  const blown = vec3(drift.x.mul(15), U.t.mul(-25), drift.y.mul(15));
  const middle = ahead(wide);
  const p = wrap(start.add(blown.mul(rnd(4).mul(0.25).add(0.9))).sub(middle), box);
  const at = middle.add(p);
  const to = at.sub(cameraPosition);
  const dir = normalize(vec3(U.wind.x.mul(U.gust.mul(15)), -25, U.wind.y.mul(U.gust.mul(15))));
  const side = normalize(cross(dir, normalize(to)));
  const far = to.length();
  const thin = float(0.006);
  const thick = max(thin, pixel(far));
  const m = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: AdditiveBlending,
  });
  const visible = step(rnd(6), U.rain.mul(1.25)).mul(exposed(at.xz, at.y));
  return swarm(
    count,
    new PlaneGeometry(1, 1),
    Object.assign(m, {
      positionNode: at
        .add(dir.mul(positionGeometry.y.mul(rnd(5).mul(0.2).add(0.3))))
        .add(side.mul(positionGeometry.x.mul(thick).mul(visible))),
      colorNode: varying(lit(at, 1.1)),
      opacityNode: varying(
        visible
          .mul(sqrt(thin.div(thick)))
          .mul(0.35)
          .mul(smoothstep(1.5, 7, far))
          .mul(oneMinus(smoothstep(0.35, 0.5, p.length().div(wide)))),
      ).mul(oneMinus(smoothstep(0.1, 0.5, uv().y.sub(0.5).abs()))),
      fog: false,
    }),
  );
}

/** A drop bursting on whatever is highest: a little crown of water that jumps up and falls back within a tenth of a second. */
function splashes(count: number) {
  const beat = U.t.mul(7).add(rnd(9).mul(7));
  const n = floor(beat);
  const age = fract(beat);
  const wide = float(7).mul(pow(2, floor(rnd(7).mul(3))));
  const spot = vec2(hash(id.mul(7.1).add(n.mul(13.7))), hash(id.mul(5.3).add(n.mul(29.1)))).mul(wide);
  // fixed to the ground: the box follows the camera, the splash does not
  const middle = ahead(wide).xz;
  const p = wrap(spot.sub(middle), wide);
  const xz = middle.add(p);
  const at = vec3(xz.x, landing(xz), xz.y);
  const to = at.sub(cameraPosition);
  const far = to.length();
  const side = normalize(vec3(to.z.negate(), 0, to.x));
  const size = rnd(10).mul(0.07).add(0.06);
  const drawn = max(size, pixel(far).mul(2));
  // The roof grid only samples the centre of a cell. On a narrow coping it
  // can place a whole crown of spray off the edge. Both sides need support.
  const extent = side.xz.mul(drawn.add(0.35));
  const base = at.y.sub(0.32);
  const supported = step(base, landing(xz.add(extent))).mul(step(base, landing(xz.sub(extent))));
  const visible = step(rnd(8), U.rain.mul(1.2)).mul(supported);
  const m = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: AdditiveBlending,
  });
  // a low burst of spray at the foot, and a few faint beads thrown up out of it, different every time
  const q = uv().sub(vec2(0.5, 0));
  const bead = (k: number) => {
    const place = vec2(
      fract(n.mul(0.37).add(rnd(k)))
        .sub(0.5)
        .mul(0.9),
      rnd(k + 1)
        .mul(0.6)
        .add(0.2),
    );
    return oneMinus(smoothstep(0, 0.09, q.sub(place).length()));
  };
  const crown = oneMinus(smoothstep(0, 0.5, q.mul(vec2(1, 1.3)).length()))
    .add(bead(20), bead(22), bead(24))
    .mul(0.6);
  return swarm(
    count,
    new PlaneGeometry(1, 1).translate(0, 0.5, 0),
    Object.assign(m, {
      positionNode: at
        .add(side.mul(positionGeometry.x.mul(drawn).mul(age.mul(0.8).add(0.5)).mul(visible)))
        .add(vec3(0, positionGeometry.y.mul(drawn).mul(age.mul(oneMinus(age)).mul(3).add(0.25)), 0)),
      colorNode: varying(lit(at, 1.3)),
      opacityNode: crown.mul(
        varying(
          visible
            .mul(size.div(drawn))
            .mul(oneMinus(age))
            .mul(oneMinus(smoothstep(0.35, 0.5, p.length().div(wide)))),
        ),
      ),
      fog: false,
    }),
  );
}

function debris(count: number) {
  const box = vec3(60, 16, 60);
  const start = vec3(rnd(11), rnd(12), rnd(13)).mul(box);
  const speed = rnd(14).mul(9).add(6);
  const p = wrap(
    start.add(vec3(drift.x.mul(speed), rnd(15).sub(0.55).mul(1.4).mul(U.t), drift.y.mul(speed))).sub(cameraPosition),
    box,
  );
  const spin = U.t.mul(rnd(16).mul(6).add(2)).add(rnd(17).mul(6.28));
  const g = positionGeometry;
  const flat = vec3(
    g.x.mul(cos(spin)),
    g.y.mul(sin(spin.mul(0.7))),
    g.y.mul(cos(spin.mul(0.7))).add(g.x.mul(sin(spin))),
  );
  const at = cameraPosition.add(p);
  const leaf = step(rnd(18), 0.7);
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  const green = vec3(0.09, 0.13, 0.05);
  return swarm(
    count,
    new PlaneGeometry(0.16, 0.1),
    Object.assign(m, {
      positionNode: at
        .add(vec3(0, sin(spin).mul(0.4), 0))
        .add(flat.mul(step(rnd(19), U.gust.mul(1.1).sub(0.12))).mul(exposed(at.xz, at.y))),
      colorNode: green
        .mul(leaf)
        .add(vec3(0.5, 0.48, 0.42).mul(oneMinus(leaf)))
        .mul(U.horizon.add(0.15)),
    }),
  );
}

export class Weather {
  readonly group = new Group();
  /** Fires with a 0–1 loudness when thunder should be heard. */
  onThunder: (power: number) => void = () => undefined;
  private readonly bolt: LineSegments<BufferGeometry, LineBasicNodeMaterial>;
  private readonly verts = new Float32Array(3 * 2 * 90);
  private next = 6;
  private life = 0;
  private windAngle = 0.4;

  constructor(quality: { rain: number; splash: number; debris: number }) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.verts, 3));
    const m = Object.assign(new LineBasicNodeMaterial({ fog: false, transparent: true, blending: AdditiveBlending }), {
      colorNode: vec3(5, 6, 9).mul(U.flash).mul(attribute('position', 'vec3').y.mul(0).add(1)),
    });
    this.bolt = new LineSegments(g, m);
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.group.add(rain(quality.rain), splashes(quality.splash), debris(quality.debris), this.bolt);
  }

  update(dt: number, storm: number, t: number, eye: { x: number; z: number }) {
    U.storm.value = storm;
    U.overcast.value = overcastFor(storm);
    const falling = rainFor(storm);
    U.rain.value = falling;
    U.wet.value = damp(U.wet.value, Math.min(1, falling * 1.6), falling > 0.04 ? 0.35 : 0.06, dt);
    const gustiness = 0.12 + storm * (0.75 + 0.3 * Math.sin(t * 0.37) + 0.22 * Math.sin(t * 1.13 + 2));
    U.gust.value = damp(U.gust.value, gustiness, 1.4, dt);
    this.windAngle += dt * 0.01 * (1 + storm);
    U.wind.value.set(Math.cos(this.windAngle), Math.sin(this.windAngle));
    drift.value.addScaledVector(U.wind.value, U.gust.value * dt);
    for (const [i, need] of [0, 0, 0.35].entries()) this.group.children[i].visible = (i < 2 ? falling : storm) > need;
    this.life -= dt;
    U.flash.value = this.life > 0 ? Math.max(0, Math.sin(this.life * 38)) * this.life * 2.4 : 0;
    this.bolt.visible = this.life > 0.05;
    if (storm > 0.55) this.next -= dt * storm;
    if (this.next < 0) this.strike(eye, storm);
  }

  private strike(eye: { x: number; z: number }, storm: number) {
    this.next = 5 + Math.random() * 12;
    this.life = 0.42;
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const far = 500 + Math.random() * 600;
    let [x, y, z] = [eye.x + Math.cos(a) * far, 620, eye.z + Math.sin(a) * far];
    let n = 0;
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      if (n + 6 <= this.verts.length) this.verts.set([ax, ay, az, bx, by, bz], n);
      n += 6;
    };
    while (y > 0 && n < this.verts.length) {
      const [nx, ny, nz] = [
        x + (Math.random() - 0.5) * 46,
        y - 16 - Math.random() * 18,
        z + (Math.random() - 0.5) * 46,
      ];
      seg(x, y, z, nx, ny, nz);
      if (Math.random() < 0.3)
        seg(nx, ny, nz, nx + (Math.random() - 0.5) * 120, ny - 50, nz + (Math.random() - 0.5) * 60);
      [x, y, z] = [nx, ny, nz];
    }
    this.verts.fill(0, n);
    U.bolt.value.set(Math.cos(a) * far, 260, Math.sin(a) * far).normalize();
    this.bolt.geometry.attributes['position'].needsUpdate = true;
    this.onThunder(storm * (1.2 - far / 1400));
  }
}
