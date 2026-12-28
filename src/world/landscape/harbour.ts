import { createNoise2D } from 'simplex-noise';
import {
  cameraPosition,
  dot,
  exp,
  float,
  max,
  mix,
  normalize,
  oneMinus,
  positionWorld,
  pow,
  reflect,
  saturate,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
/** Victoria Harbour: animated water, the Kowloon skyline, ferries, and the hills that close the horizon. */
import {
  BufferAttribute,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type Texture,
} from 'three/webgpu';

import {
  Geo,
  hex,
  GeometryBuilder,
  type GeometryPackingStrategy,
  type Style,
} from '../../core/geometry/geometry-builder';
import { U } from '../../core/rendering/shared-uniforms';
import { canvas } from '../../core/rendering/textures';
import { rng } from '../../core/rng';
import { skyGradient } from '../atmosphere/sky';
import { fac } from '../buildings/facade';
import { BOUNDS, SEA_Y, terrainY } from '../layout';
import { skylineMirror, waterDeep } from '../material-factory/shared';

const FAR_Z = -1650;
const SPAN = 4400;
const TALL = 560;

/** Red channel: mass, green: window light, blue: crown neon hue. Painted once at boot. */
function skylineTexture() {
  return canvas(4096, 512, (g, w, h) => {
    const r = rng(852);
    const noise = createNoise2D(rng(1041));
    g.clearRect(0, 0, w, h);
    const ridge = (base: number, amp: number, f: number, seed: number, alpha: number) => {
      g.fillStyle = `rgba(58,74,92,${alpha})`;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8)
        g.lineTo(x, h - base - amp * (0.5 + 0.5 * noise(x * f, seed)) - amp * 0.18 * noise(x * f * 5, seed));
      g.lineTo(w, h);
      g.fill();
    };
    ridge(120, 190, 0.0011, 1, 0.55);
    ridge(60, 150, 0.0017, 7, 0.75);
    const tower = (x: number, bw: number, bh: number, tone: number) => {
      const y = h - bh;
      const grad = g.createLinearGradient(x, 0, x + bw, 0);
      grad.addColorStop(0, `rgb(${40 + tone},${50 + tone},${62 + tone})`);
      grad.addColorStop(1, `rgb(${24 + tone},${32 + tone},${44 + tone})`);
      g.fillStyle = grad;
      g.fillRect(x, y, bw, bh);
      const warm = r.chance(0.6);
      for (let q = y + 3; q < h - 6; q += 4)
        for (let p = x + 2; p < x + bw - 2; p += 3)
          if (r.chance(0.34)) {
            g.fillStyle = warm
              ? `rgba(255,${190 + r.int(0, 40)},${110 + r.int(0, 60)},${r.range(0.35, 1)})`
              : `rgba(${190 + r.int(0, 40)},225,255,${r.range(0.3, 0.95)})`;
            g.fillRect(p, q, 1.6, 1.8);
          }
      if (r.chance(0.3)) {
        g.fillStyle = r.pick(['#ff3b5c', '#35e0ff', '#ffb02e', '#b45cff', '#4dff9d', '#ffffff']);
        if (r.chance(0.5)) g.fillRect(x, y, bw, 5);
        else g.fillRect(x + bw / 2 - 1.5, y, 3, bh * 0.7);
      }
    };
    for (let x = -20; x < w; x += r.range(9, 24))
      tower(x, r.range(14, 34), r.range(40, 130) * (0.7 + 0.5 * noise(x * 0.003, 3)), r.int(0, 26));
    for (let i = 0; i < 46; i++) tower(r.range(900, 3300), r.range(16, 30), r.range(110, 215), r.int(4, 30));
    // one fictional supertall for the eye to rest on
    g.fillStyle = '#34434f';
    g.beginPath();
    g.moveTo(1846, h);
    g.lineTo(1852, h - 372);
    g.lineTo(1862, h - 398);
    g.lineTo(1882, h - 398);
    g.lineTo(1892, h - 372);
    g.lineTo(1898, h);
    g.fill();
    for (let y = h - 366; y < h - 10; y += 5) {
      g.fillStyle = `rgba(150,235,255,${0.25 + 0.6 * r()})`;
      g.fillRect(1853, y, 38, 1.6);
    }
    g.fillStyle = '#7ff5ff';
    g.fillRect(1854, h - 376, 36, 5);
  });
}

function farSkyline(tex: Texture) {
  const t = texture(tex, vec2(uv().x, oneMinus(uv().y)));
  const lum = max(t.r, max(t.g, t.b));
  const windows = smoothstep(0.06, 0.24, lum);
  const m = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide, depthWrite: false });
  const silhouette = mix(U.horizon.mul(0.5), U.zenith.mul(0.55), 0.4).mul(mix(0.55, 1, t.g.mul(3)));
  return Object.assign(m, {
    colorNode: mix(silhouette, t.rgb.mul(1.9), windows.mul(U.night.mul(0.95).add(0.04))),
    opacityNode: t.a,
  });
}

const PLANE = { far: FAR_Z, span: SPAN, tall: TALL };
function waterMaterial(noise: Texture, sky: Texture) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  const p = positionWorld.xz;
  // how far the wind has pushed the water: it turns steadily, so this is its sum over time without keeping one
  const flow = U.wind.yx.mul(vec2(-1.2, 1.2));
  const a = texture(noise, p.mul(0.0065).add(flow.mul(0.6))).rg.sub(0.5);
  const b = texture(noise, p.mul(0.027).add(flow)).rg.sub(0.5);
  const c = texture(noise, p.mul(0.11).add(flow.mul(2.1))).rg.sub(0.5);
  const dist = positionWorld.sub(cameraPosition).length();
  const calm = exp(dist.mul(-0.0011)).mul(0.8).add(0.2);
  const tilt = a
    .mul(0.5)
    .add(b.mul(0.6))
    .add(c.mul(0.34))
    .mul(mix(0.34, 1.05, U.storm))
    .mul(calm);
  const n = normalize(vec3(tilt.x, 1, tilt.y));
  const V = normalize(positionWorld.sub(cameraPosition));
  const R = reflect(V, n);
  const fresnel = pow(oneMinus(saturate(dot(V.negate(), n))), 5)
    .mul(0.94)
    .add(0.04);
  const mirrored = skylineMirror(sky, PLANE, R, skyGradient);
  const crest = smoothstep(0.3, 0.52, a.x.add(b.y).add(c.x.mul(0.5)))
    .mul(U.storm)
    .mul(calm);
  const shore = smoothstep(-352, -343, positionWorld.z).mul(0.35);
  const body = mix(waterDeep(), vec3(0.55, 0.6, 0.6).mul(oneMinus(U.night.mul(0.8))), crest.add(shore).mul(0.55));
  return Object.assign(m, {
    colorNode: body.mul(0.6),
    roughnessNode: float(0.16),
    normalNode: transformNormalToView(n),
    emissiveNode: mirrored.mul(fresnel).add(body.mul(U.horizon).mul(0.12)),
    envMapIntensity: 0.35,
  });
}

const paint = (c: string, glow = 0): Style => ({ mat: 'prop', c: hex(c), a: [0.5, 0.1, glow, 0] });

function boat(k: GeometryBuilder, long: number, color: string, decks: number) {
  k.box(paint('#1d2b2e'), 0, -0.6, 0, long, 1.6, 6.4);
  k.box(paint(color), 0, 1, 0, long * 0.96, 0.9, 6.5);
  for (let d = 0; d < decks; d++) {
    k.box(
      fac(hex('#e9e6da'), 0.4 + d, 0.98, 1, 1.8, 2.3, 1.5, 1.4),
      0,
      1.9 + d * 2.4,
      0,
      long * (0.78 - d * 0.16),
      2.3,
      5.4 - d * 0.6,
      'tb',
    );
    k.box(paint('#dfe3da'), 0, 4.2 + d * 2.4, 0, long * (0.82 - d * 0.16), 0.14, 6);
  }
  k.box(paint(color), 0, 2 + decks * 2.4, 0, 2.4, 2.6, 1.8);
  k.box({ mat: 'neon', c: hex('#fff0c8'), a: [0, 0, 8, 0] }, long * 0.2, 5 + decks * 2.4, 0, 0.3, 0.3, 0.3);
}

/** Hills behind Lung Fu Shan and suburbs either side, so no view ever runs out of world. */
function horizonLand(k: GeometryBuilder) {
  const n = createNoise2D(rng(552));
  const height = (x: number, z: number) => {
    const edge = terrainY(
      Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x)),
      Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, z)),
    );
    const out = Math.max(Math.abs(x) - BOUNDS.maxX, z - BOUNDS.maxZ, 0);
    const rise = Math.min(1, out / 420);
    const south = Math.max(0, Math.min(1, (z - 80) / 500));
    // coarse cells overlap the playable ground, so they dive under it the further in they reach
    const within = Math.max(0, Math.min(BOUNDS.maxX - Math.abs(x), BOUNDS.maxZ - z));
    return (
      edge -
      0.6 -
      Math.min(24, within * 0.4) +
      rise * south * (190 + 130 * n(x * 0.0016, z * 0.0016) + 34 * n(x * 0.008, z * 0.008))
    );
  };
  const g = new Geo();
  const [nx, nz, S] = [58, 40, 52];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const [x, z] = [(i - nx / 2) * S, -342 + j * S * 0.82];
      const y = height(x, z);
      const [dx, dz] = [height(x + 8, z) - y, height(x, z + 8) - y];
      const l = Math.hypot(dx, 8, dz);
      g.vert(x, y, z, -dx / l, 8 / l, -dz / l, 0, 0, [1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]);
      const inside = Math.abs(x + S / 2) < BOUNDS.maxX - S && z + S < BOUNDS.maxZ - S;
      if (i < nx && j < nz && !inside) {
        const o = j * (nx + 1) + i;
        g.idx.push(o, o + nx + 1, o + 1, o + 1, o + nx + 1, o + nx + 2);
      }
    }
  const r = rng(31);
  const walls = ['#cdbfa8', '#bcc7bd', '#d3b29c', '#d9d4c6', '#a8b6b3'].map((c) => hex(c));
  for (let i = 0; i < 210; i++) {
    const side = r.pick([-1, 1]);
    const [x, z] = [side * r.range(535, 1250), r.range(-330, 60)];
    const tall = r.range(35, 120);
    k.box(
      fac(r.pick(walls), r(), 0.5, 0, 3.2, 3.1, 1.8, 1.5),
      x,
      height(x, z) - 4,
      z,
      r.range(18, 34),
      tall,
      r.range(18, 28),
      'b',
    );
  }
  return g.build();
}

export class Harbour {
  readonly group = new Group();
  private readonly boats: { mesh: Group; z: number; speed: number; phase: number }[] = [];

  constructor(
    mats: Record<string, Material>,
    noise: Texture,
    lite: { packingStrategy: GeometryPackingStrategy; water: (sky: Texture, plane: typeof PLANE) => Material } | null,
  ) {
    const sky = skylineTexture();
    const water = new Mesh(
      new PlaneGeometry(5200, 2600, 1, 1).rotateX(-Math.PI / 2),
      lite ? lite.water(sky, PLANE) : waterMaterial(noise, sky),
    );
    const how = { cast: () => false, ...(lite ? { packingStrategy: lite.packingStrategy } : {}) };
    water.position.set(0, SEA_Y, -342 - 1300);
    water.receiveShadow = false;
    const far = new Mesh(new PlaneGeometry(SPAN, TALL), farSkyline(sky));
    far.position.set(0, TALL / 2 - 2, FAR_Z);
    const east = new Mesh(new PlaneGeometry(SPAN * 0.6, TALL * 0.8), far.material);
    east.position.set(1650, TALL * 0.4 - 2, -700);
    east.rotation.y = -Math.PI / 2.3;
    const builder = new GeometryBuilder(0);
    const land = new Mesh(horizonLand(builder), mats['terrain']);
    this.group.add(water, far, east, land, builder.finish(mats, how));
    const fleet: [number, string, number, number, number][] = [
      [30, '#1c5f4a', 2, -430, 5],
      [30, '#1c5f4a', 2, -520, -4.4],
      [64, '#7a2f24', 1, -760, 2.6],
      [18, '#b8862b', 1, -388, -3],
    ];
    for (const [i, [long, color, decks, z, speed]] of fleet.entries()) {
      const bk = new GeometryBuilder(0);
      boat(bk, long, color, decks);
      const mesh = bk.finish(mats, how);
      this.boats.push({ mesh, z, speed, phase: i * 230 });
      this.group.add(mesh);
    }
    this.group.traverse((o) => {
      if (o instanceof Mesh && o.geometry.attributes['position'] instanceof BufferAttribute)
        o.geometry.computeBoundingSphere();
    });
  }

  update(t: number, storm: number) {
    for (const b of this.boats) {
      const x = ((((b.phase + t * b.speed + 900) % 1800) + 1800) % 1800) - 900;
      const swell = 0.25 + storm * 1.3;
      b.mesh.position.set(x, SEA_Y + Math.sin(t * 0.9 + b.phase) * swell * 0.6, b.z);
      b.mesh.rotation.set(
        Math.sin(t * 0.7 + b.phase) * 0.05 * swell,
        b.speed < 0 ? Math.PI : 0,
        Math.sin(t * 0.8 + b.phase * 2) * 0.05 * swell,
      );
    }
  }
}
