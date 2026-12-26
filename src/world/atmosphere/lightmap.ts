/**
 * City light without a thousand lamps.
 *
 * Every street lamp, shopfront and neon tube is splatted into two top-down maps:
 *  - `glow`  – broad pools of light, added to anything near street level (road, walls, cars, people)
 *  - `spark` – tight emitters, which wet surfaces re-trace along the reflected view ray to grow
 *              those long vertical neon streaks you only get on a rainy night in Hong Kong.
 * Cost: a few texture reads per pixel, regardless of how many lights exist.
 */
import {
  dot,
  floor,
  Fn,
  fract,
  fwidth,
  If,
  max,
  type Nd,
  oneMinus,
  positionWorld,
  saturate,
  select,
  smoothstep,
  texture,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import {
  CanvasTexture,
  DataTexture,
  HalfFloatType,
  DataUtils,
  LinearFilter,
  NearestFilter,
  RedFormat,
  RGBAFormat,
  ClampToEdgeWrapping,
  SRGBColorSpace,
} from 'three/webgpu';

import type { Geo } from '../../core/geometry/geometry-builder';
import { context2d } from '../../core/rendering/canvas';
import { U } from '../../core/rendering/shared-uniforms';
import { cover, HEADROOM, lay } from '../../logic/shelter';
import type { Footprint } from '../buildings/city';
import { BOUNDS, HEIGHTS, HNX, HNZ, SEA_Y, SIZE } from '../layout';
import { lampOutline, skyMask } from './occlusion';

const G = 1024,
  S = 2048;
const mk = (n: number) => {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = context2d(c);
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  g.globalCompositeOperation = 'lighter';
  return g;
};
const glow = mk(G),
  spark = mk(S);
const px = (x: number, n: number) => ((x - BOUNDS.minX) / SIZE.x) * n,
  pz = (z: number, n: number) => ((z - BOUNDS.minZ) / SIZE.z) * n;

// Deferred until commitRoofs has rasterised all the buildings. No extra texture or draw per frame.
const lamps: (() => void)[] = [];
export function addLight(
  x: number,
  z: number,
  radius: number,
  color: string,
  power = 1,
  tube?: { dx: number; dz: number; w: number },
  lampY?: number,
) {
  const blob = (g: CanvasRenderingContext2D, n: number, r: number, a: number, tint = color) => {
    const X = px(x, n),
      Y = pz(z, n),
      rx = (r / SIZE.x) * n,
      ry = (r / SIZE.z) * n;
    g.save();
    g.translate(X, Y);
    g.scale(1, ry / rx);
    if (lampY !== undefined && g === glow) {
      g.beginPath();
      for (const [dx, dz] of lampOutline(ROOFS, x, lampY, z, r)) g.lineTo((dx * rx) / r, (dz * rx) / r);
      g.closePath();
      g.clip();
    }
    const q = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.globalAlpha = Math.min(1, a);
    q.addColorStop(0, tint);
    q.addColorStop(0.35, tint + '88');
    q.addColorStop(1, tint + '00');
    g.fillStyle = q;
    g.fillRect(-rx, -rx, rx * 2, rx * 2);
    g.restore();
  };
  const pool = () => blob(glow, G, radius, 0.42 * power);
  if (lampY === undefined) pool();
  else lamps.push(pool);
  if (tube) {
    spark.save();
    spark.globalAlpha = Math.min(1, power);
    spark.strokeStyle = color;
    spark.lineWidth = 1.6;
    spark.beginPath();
    spark.moveTo(px(x - tube.dx * tube.w, S), pz(z - tube.dz * tube.w, S));
    spark.lineTo(px(x + tube.dx * tube.w, S), pz(z + tube.dz * tube.w, S));
    spark.stroke();
    spark.restore();
  } else blob(spark, S, 1.5, power);
  /** Paints the pool out again, for a lamp that has been knocked down. */
  return () => {
    for (const [g, n, r] of [
      [glow, G, radius],
      [spark, S, 1.5],
    ] as const) {
      g.save();
      g.globalCompositeOperation = 'source-over';
      blob(g, n, r, 1, '#000000');
      g.restore();
    }
    glowTex.needsUpdate = sparkTex.needsUpdate = true;
  };
}
const tex = (g: CanvasRenderingContext2D, mips: boolean) => {
  const t = new CanvasTexture(g.canvas);
  t.flipY = false;
  // painted in screen colours, and light has to be linear, or every pool is a pale, even wash
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = mips;
  if (!mips) t.minFilter = LinearFilter;
  return t;
};
export const glowTex = tex(glow, false),
  sparkTex = tex(spark, true);

const heights = new Uint16Array(HNX * HNZ * 4);
export const heightTex = new DataTexture(heights, HNX, HNZ, RGBAFormat, HalfFloatType);
heightTex.minFilter = heightTex.magFilter = LinearFilter;

/**
 * How much of the sky the buildings hide from each spot on the ground, 0 to 1. The sun is behind something for most of
 * the story, and this is what still gives streets, doorways and corners their shade.
 */
function hidden(houses: readonly Footprint[]) {
  const out = new Float32Array(HNX * HNZ);
  const [sx, sz] = [SIZE.x / (HNX - 1), SIZE.z / (HNZ - 1)];
  const FAR = 30;
  for (const h of houses) {
    const [c, s] = [Math.cos(h.ry), Math.sin(h.ry)];
    const reach = Math.hypot(h.w, h.d) / 2 + FAR;
    const from = (v: number, min: number, step: number) => Math.max(0, Math.ceil((v - reach - min) / step));
    const to = (v: number, min: number, step: number, n: number) =>
      Math.min(n - 1, Math.floor((v + reach - min) / step));
    for (let j = from(h.z, BOUNDS.minZ, sz); j <= to(h.z, BOUNDS.minZ, sz, HNZ); j++)
      for (let i = from(h.x, BOUNDS.minX, sx); i <= to(h.x, BOUNDS.minX, sx, HNX); i++) {
        const [dx, dz] = [BOUNDS.minX + i * sx - h.x, BOUNDS.minZ + j * sz - h.z];
        const [a, b] = [Math.abs(dx * c - dz * s) - h.w / 2, Math.abs(dx * s + dz * c) - h.d / 2];
        const gap = Math.hypot(Math.max(a, 0), Math.max(b, 0));
        // the taller and wider the wall seems from here, the more sky it takes away
        const tall = h.h / Math.hypot(h.h, gap * 1.6);
        const wide = Math.atan2(Math.max(h.w, h.d) / 2, gap + 1) / (Math.PI / 2);
        out[j * HNX + i] += 0.6 * tall * wide * Math.max(0, 1 - gap / FAR);
      }
  }
  return out;
}

/** Uploads the finished light maps and ground heights once every lamp and building site is placed. */
export function commitLights(houses: readonly Footprint[]) {
  for (const paint of lamps) paint();
  lamps.length = 0;
  const shade = hidden(houses);
  for (const [i, h] of HEIGHTS.entries()) {
    heights[i * 4] = DataUtils.toHalfFloat(h);
    const x = BOUNDS.minX + ((i % HNX) * SIZE.x) / (HNX - 1);
    const z = BOUNDS.minZ + (Math.floor(i / HNX) * SIZE.z) / (HNZ - 1);
    const blocked = skyMask(ROOFS, x, h, z);
    heights[i * 4 + 1] = DataUtils.toHalfFloat(Math.min(0.84, 0.45 * shade[i] + 0.64 * blocked));
    heights[i * 4 + 3] = DataUtils.toHalfFloat(1);
  }
  heightTex.needsUpdate = true;
  glowTex.needsUpdate = true;
  sparkTex.needsUpdate = true;
}

/** What a street lamp may add to a surface. Where pools overlap they level off, well below daylight, and keep their hue. */
export const levelled = (pool: Nd) => pool.mul(18).div(max(pool.r, pool.g, pool.b).mul(18).add(1));

export const mapUV = (xz: Nd) => vec2(xz.x.sub(BOUNDS.minX).div(SIZE.x), xz.y.sub(BOUNDS.minZ).div(SIZE.z));
/**
 * Share of the sky's light that reaches a surface between buildings. Looked up per vertex, a little way out along the
 * normal, and fading with height above the ground.
 */
export const openness = (normal: Nd) => {
  const ground = varying(texture(heightTex, mapUV(positionWorld.xz.add(normal.xz.mul(1.6)))).level(0));
  const high = saturate(max(positionWorld.y.sub(ground.r), 0).div(22));
  const low = oneMinus(high);
  return oneMinus(ground.g.mul(low.mul(low)).mul(0.75));
};

/** Everything that keeps the rain off, half a metre to a cell. */
export const ROOFS = cover(BOUNDS.minX, BOUNDS.minZ, SIZE.x, SIZE.z, SIZE.x / 2048);
const tops = new Uint16Array(ROOFS.top.length);
const roofTex = new DataTexture(tops, ROOFS.wide, ROOFS.deep, RedFormat, HalfFloatType);
roofTex.minFilter = roofTex.magFilter = NearestFilter;
const LEAKY = new Set(['leaf', 'decal', 'neon']);

/** Looks down on the finished town once and remembers what is on top. */
export function commitRoofs(town: Iterable<[material: string, geometry: Geo]>) {
  for (const [material, g] of town) if (!LEAKY.has(material)) lay(ROOFS, g.p, g.idx);
  for (const [i, y] of ROOFS.top.entries()) tops[i] = DataUtils.toHalfFloat(y);
  roofTex.needsUpdate = true;
}
/** 1 where rain can fall, 0 under a roof. Read in the vertex stage. */
export const exposed = (xz: Nd, y: Nd) => select(texture(roofTex, mapUV(xz)).level(0).r.lessThan(y), 1, 0);
/** Where a falling drop stops: the highest of the roofs, the paving, the hillside and the sea. Read in the vertex stage. */
export const landing = (xz: Nd) =>
  max(texture(roofTex, mapUV(xz)).level(0).r, texture(heightTex, mapUV(xz)).level(0).r, SEA_Y);
/** How wet a surface is: walls count as outside if the air in front of them is. */
export const wetness = (normal: Nd) =>
  U.wet.mul(varying(exposed(positionWorld.xz.add(normal.xz.mul(0.8)), positionWorld.y.add(HEADROOM))));

/** One drop per cell and beat, each in a new place. Gives the slope of the ring it leaves. */
const ring = (p: Nd, t: Nd) => {
  const cell = floor(p);
  const a = fract(vec3(cell.x, cell.y, cell.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  const b = a.add(dot(a, a.yzx.add(33.33))).toVar();
  const k = fract(b.xxy.add(b.yzz).mul(b.zyx)).toVar();
  const beat = t.add(k.z.mul(17)).toVar();
  const age = fract(beat).toVar();
  const centre = fract(k.xy.add(floor(beat).mul(vec2(0.7549, 0.5698))))
    .mul(0.4)
    .add(0.3);
  const d = fract(p).sub(centre).toVar();
  const r = max(d.length(), 0.001).toVar();
  const x = r.sub(age.mul(0.3)).div(0.06).toVar();
  const crest = saturate(oneMinus(x.mul(x)));
  return d
    .div(r)
    .mul(x.mul(crest).mul(oneMinus(age)))
    .mul(select(fract(k.x.mul(91.7)).lessThan(U.rain.mul(1.2)), 1, 0));
};
/** Slope of the rings that drops leave in standing water. Nothing in dry weather, or where a ring is under a pixel wide. */
export const ripples = Fn(([wet]: [Nd]) => {
  const p = positionWorld.xz;
  const fine = fwidth(p).length().toVar();
  const out = vec2(0).toVar();
  If(wet.mul(U.rain).greaterThan(0.05).and(fine.lessThan(0.08)), () => {
    const t = U.t.mul(1.7);
    const q = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6)));
    out.assign(
      ring(p.mul(2.6), t)
        .add(ring(q.mul(4.1), t.mul(1.27)))
        .mul(wet)
        .mul(oneMinus(smoothstep(0.02, 0.08, fine))),
    );
  });
  return out;
});
/** Rings of water catch the light on one side and lose it on the other. */
export const relief = (slope: Nd) => slope.x.add(slope.y).mul(0.6).add(1);
