import {
  type Nd,
  type Num,
  Fn,
  Loop,
  abs,
  attribute,
  cameraPosition,
  clamp,
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  hash,
  interleavedGradientNoise,
  max,
  min,
  mix,
  normalMap,
  normalWorld,
  normalize,
  oneMinus,
  positionWorld,
  pow,
  reflect,
  saturate,
  select,
  sin,
  smoothstep,
  step,
  texture,
  transformNormalToView,
  uv,
  vec2,
  vec3,
  normalGeometry,
} from 'three/tsl';
/** The material library: physically based TSL node materials that all share one weather and lighting model. */
import type { Material, MeshStandardMaterialParameters, Texture } from 'three/webgpu';
import { DoubleSide, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';

import { dress, type Suit } from '../../core/rendering/dress';
import { shopTexture } from '../../core/rendering/panes';
import { U } from '../../core/rendering/shared-uniforms';
import type { Surf } from '../../core/rendering/textures';
import { foliageAtlas, noiseTexture, surfaces } from '../../core/rendering/textures';
import { SHUTTER, SHOP_COLS, SHOP_ROWS } from '../../logic/shops';
import {
  glowTex,
  heightTex,
  levelled,
  mapUV,
  openness,
  relief,
  ripples,
  sparkTex,
  wetness,
} from '../atmosphere/lightmap';
import { signAtlas } from '../buildings/signs';
import { bodyGlow, puddleMask, roadMarkings, signGlow, openSky, soakFactor, streetlight, swayed } from './shared';
import { trading, nameVisible } from './trading';

export interface MatOptions {
  reflectSamples: number;
  interiors: boolean;
  texSize: number;
  /** Several samples per pixel, so hair and leaves can have soft edges. */
  smooth: boolean;
}

const FRESNEL = Fn(([c]: [Num]) => pow(oneMinus(saturate(c)), 5));

/** Pools of street light: sampled a little way out along the surface normal so walls catch what is in front of them. */
const cityGlow = Fn(([wp, n, floorBias]: [Nd, Nd, Num]) => {
  const q = mapUV(wp.xz.add(n.xz.mul(2.2)));
  const g = texture(heightTex, mapUV(wp.xz)).r;
  const h = max(wp.y.sub(g), 0).mul(floorBias);
  return levelled(texture(glowTex, q).rgb.toVar())
    .mul(exp(h.negate().div(9)))
    .mul(mix(1.0, 0.7, n.y.max(0)))
    .mul(U.night);
});

/** Wet-street neon: march the reflected ray through plausible lamp heights and read the emitter map. */
const neonStreaks = (samples: number) =>
  Fn(([wp, n]: [Nd, Nd]) => {
    const V = normalize(wp.sub(cameraPosition)),
      R = reflect(V, n).toVar(),
      sum = vec3(0).toVar();
    const slope = R.xz.div(max(R.y, 0.05));
    // interleaved gradient noise: even, low-amplitude jitter that reads as wet texture rather than static
    const g = wp.xz.mul(38);
    const jitter = interleavedGradientNoise(floor(g));
    Loop(samples, ({ i }) => {
      const h = float(i)
        .add(jitter.mul(0.8))
        .mul(13 / samples)
        .add(1);
      const reach = slope.mul(h);
      const d = reach.length();
      const tap = texture(sparkTex, mapUV(wp.xz.add(reach))).level(clamp(d.div(18).add(0.7), 0.7, 3.4));
      sum.addAssign(tap.rgb.mul(exp(d.div(-52))).mul(d.div(18).add(1).min(3)));
    });
    return sum.mul(9.5 / samples).mul(U.night);
  });

/** Shader graph slots, collected first and attached to the material in one step. */
type Slots = Partial<
  Record<
    | 'colorNode'
    | 'emissiveNode'
    | 'roughnessNode'
    | 'metalnessNode'
    | 'normalNode'
    | 'positionNode'
    | 'opacityNode'
    | 'clearcoatNode'
    | 'aoNode',
    Nd
  >
>;

const std = (p: MeshStandardMaterialParameters = {}) => new MeshStandardNodeMaterial({ metalness: 0, ...p });

/** Darkens and glosses upward-facing surfaces as the storm soaks them. */
function wetten(slots: Slots, col: Nd, rough: Num, amount = 1) {
  const up = soakFactor(normalWorld).mul(amount);
  slots.colorNode = col.mul(mix(1, 0.62, up));
  slots.roughnessNode = mix(rough, 0.32, up.mul(0.75));
}
/** Adds pooled street light (and optional self-illumination) to a surface in the colour it has by now, wet or dry. */
function lit(slots: Slots, extra: Nd = vec3(0), bias: Num = 1) {
  slots.emissiveNode = slots.colorNode?.mul(cityGlow(positionWorld, normalWorld, bias)).add(extra);
}

/** One material per person: their texture atlas, lit by the street around them. */
const person =
  (alphaToCoverage: boolean) =>
  (map: Texture, normal: Texture, suit: Suit, layer: Nd): Material => {
    const slots: Slots = {};
    // cloth and hair hardly mirror the sky. At full strength it drew a pale line round everybody in the shade.
    const m = new MeshPhysicalNodeMaterial({ metalness: 0, alphaTest: 0.45, alphaToCoverage, specularIntensity: 0.3 });
    const t = dress(texture(map, uv()).depth(layer), suit);
    const col = t.rgb.mul(1.12);
    const wet = wetness(vec3(0));
    slots.colorNode = col.mul(mix(1, 0.8, wet));
    slots.opacityNode = t.a;
    slots.normalNode = normalMap(texture(normal, uv()).depth(layer));
    slots.roughnessNode = mix(0.78, 0.5, wet);
    lit(slots, vec3(0), 0.35);
    return Object.assign(m, slots);
  };

export async function createStandardMaterials(o: MatOptions) {
  const N = noiseTexture(256),
    S = await surfaces(o.texSize),
    signs = await signAtlas(),
    shops = await shopTexture(),
    leaves = foliageAtlas(),
    streaks = neonStreaks(o.reflectSamples);
  // the graphics chip gets the only copy
  const none = new Uint8Array(4);
  for (const s of Object.values(S)) Object.assign(s, { colour: none, bumps: none });
  const wp = positionWorld,
    vc = attribute('color', 'vec3'),
    aux = attribute('aux', 'vec4'),
    dim = attribute('dim', 'vec4');
  const nse = (p: Nd) => texture(N, p);
  const surf = (s: Surf, bump = 1, wet = 1, tintAmt = 1) => {
    const slots: Slots = {};
    const m = std(),
      q = uv().div(s.metres),
      t = texture(s.map, q),
      g = nse(wp.xz.mul(0.017).add(wp.y.mul(0.023))).r;
    const streak = nse(vec2(wp.x.add(wp.z).mul(0.09), wp.y.mul(0.012))).b;
    const col = t.rgb
      .mul(mix(vec3(1), vc, tintAmt))
      .mul(mix(0.8, 1.1, g))
      .mul(mix(1, mix(0.82, 1.03, streak), oneMinus(normalWorld.y.abs())));
    wetten(slots, col, t.a, wet);
    const drops = ripples(wetness(normalWorld).mul(step(0.9, normalWorld.y)).mul(wet))
      .mul(0.3)
      .toVar();
    slots.normalNode = normalMap(texture(s.normal, q), vec2(bump, bump))
      .add(transformNormalToView(vec3(drops.x, 1, drops.y)))
      .sub(transformNormalToView(vec3(0, 1, 0)));
    slots.colorNode = slots.colorNode?.mul(relief(drops));
    lit(slots);
    return Object.assign(m, slots);
  };

  // Roads: markings, tram rails, puddles and neon reflections
  const roadMat = () => {
    const slots: Slots = {};
    const m = std(),
      x = uv().x,
      s = uv().y,
      hw = aux.x,
      lanes = floor(aux.y.add(0.5)),
      tram = floor(aux.z.add(0.5)),
      clear = aux.w; // clear: 0 inside junctions
    const a = nse(wp.xz.mul(0.35)),
      b = nse(wp.xz.mul(0.043)),
      grain = nse(wp.xz.mul(2.1)).g;
    const wear = smoothstep(0.25, 0.65, nse(wp.xz.mul(0.4)).b)
      .mul(0.45)
      .add(0.5);
    const patch = smoothstep(0.7, 0.72, nse(floor(wp.xz.div(vec2(3.4, 5.1))).mul(0.137)).a);
    const roadUV = wp.xz.div(S.asphalt.metres);
    const base = texture(S.asphalt.map, roadUV)
      .rgb.mul(mix(0.75, 1.25, b.r))
      .mul(mix(0.92, 1.08, grain))
      .add(a.b.mul(0.012))
      .mul(mix(1, 0.8, patch));
    const { col: body, rails } = roadMarkings(base, x, s, hw, step(3.5, lanes), tram, clear, b, wear);
    const wet = wetness(normalWorld),
      pud = puddleMask(nse(wp.xz.mul(0.031)).r, nse(wp.xz.mul(0.11)).g, wet),
      drops = ripples(wet)
        .mul(mix(0.2, 0.4, pud))
        .toVar(),
      rip = nse(wp.xz.mul(0.9).add(vec2(U.t.mul(0.22), U.t.mul(-0.17))))
        .rg.sub(0.5)
        .mul(U.storm.mul(0.06).add(0.012))
        .add(drops);
    // The embedded asphalt normal follows each stone in the colour map. A standing pool hides it.
    const micro = texture(S.asphalt.normal, roadUV)
        .rg.sub(0.5)
        .mul(mix(0.32, 0.0, pud)),
      nW = normalize(normalWorld.add(vec3(rip.x.add(micro.x), 0, rip.y.add(micro.y))));
    slots.colorNode = body.mul(mix(1, 0.5, wet)).mul(relief(drops));
    slots.metalnessNode = rails.mul(0.9);
    slots.roughnessNode = mix(mix(0.86, 0.5, wet), 0.05, pud)
      .sub(rails.mul(0.45))
      .max(0.04);
    slots.normalNode = transformNormalToView(nW);
    const V = normalize(cameraPosition.sub(wp)),
      F = FRESNEL(dot(V, nW)).mul(0.96).add(0.05),
      gloss = mix(wet.mul(0.42).add(0.05), 1.0, pud.mul(wet));
    const elev = attribute('dim', 'vec4').x;
    slots.emissiveNode = slots.colorNode
      .mul(cityGlow(wp, normalWorld, oneMinus(elev)))
      .add(streaks(wp, nW).mul(F.add(0.1)).mul(gloss));
    return Object.assign(m, slots);
  };

  // Facades: parametric windows with parallax interiors
  const facade = () => {
    const slots: Slots = {};
    const m = std(),
      q = uv(),
      cw = dim.x,
      ch = dim.y,
      ww = dim.z,
      wh = dim.w,
      seed = floor(aux.x.mul(997).add(0.5)).mul(0.013), // re-quantised: interpolation noise would make hashes flicker
      litP = aux.y,
      kind = floor(aux.z.add(0.5)); // kind 0 residential, 1 office, 2 shop, 3 campus
    const cell = floor(q.div(dim.xy)),
      f = fract(q.div(dim.xy)).mul(dim.xy),
      fw = fwidth(q),
      px = max(fw.x, fw.y).add(0.003);
    const h1 = hash(cell.x.mul(17.13).add(cell.y.mul(131.7)).add(seed.mul(977.3))),
      h2 = fract(h1.mul(91.7)),
      h3 = fract(h1.mul(457.3)),
      h4 = fract(h1.mul(1373.1));
    const c = vec2(cw.mul(0.5), ch.mul(select(kind.equal(2), 0.45, 0.55))),
      e = abs(f.sub(c)).sub(vec2(ww, wh).mul(0.5)),
      dBox = max(e.x, e.y),
      inside = oneMinus(smoothstep(px.negate(), px, dBox));
    const frame = oneMinus(smoothstep(float(0.05).sub(px), float(0.05).add(px), abs(dBox.add(0.02)))),
      mull = oneMinus(
        smoothstep(
          float(0.03).sub(px),
          float(0.03).add(px),
          min(abs(f.x.sub(c.x)), abs(f.y.sub(c.y).sub(wh.mul(0.2)))),
        ),
      );
    const lod = smoothstep(0.35, 1.1, max(fw.x.div(cw), fw.y.div(ch)));
    const n = normalWorld,
      T = normalize(cross(vec3(0, 1, 0), n).add(vec3(1e-4, 0, 0)));
    // interior mapping: intersect the view ray with an imaginary room behind each pane
    // The phone's painted window layers double as the back and side walls of a room on desktop.
    const card = floor(aux.w.add(0.5));
    const trade = (along: Nd, y: Nd) => {
      const tile = vec2(card.mod(SHOP_COLS), floor(card.div(SHOP_COLS)));
      const at = vec2(fract(along.div(cw)), oneMinus(saturate(y.sub(c.y).div(wh).add(0.5))))
        .mul(0.96)
        .add(0.02);
      return texture(shops, tile.add(at).div(vec2(SHOP_COLS, SHOP_ROWS))).rgb;
    };
    const room = Fn(() => {
      const v = normalize(wp.sub(cameraPosition)),
        dx = dot(v, T),
        dy = v.y,
        dz = max(dot(v, n).negate(), 0.03),
        depth = select(kind.equal(2), 1.45, 3.6);
      const tx = select(dx.greaterThan(0), cw.sub(f.x), f.x).div(max(abs(dx), 1e-3)),
        ty = select(dy.greaterThan(0), ch.sub(f.y), f.y).div(max(abs(dy), 1e-3)),
        tz = float(depth).div(dz),
        t = min(tx, min(ty, tz));
      const hit = vec3(f.x.add(dx.mul(t)), f.y.add(dy.mul(t)), dz.mul(t));
      const wallHue = mix(
        mix(vec3(0.92, 0.84, 0.7), vec3(0.66, 0.8, 0.78), step(0.5, h3)),
        vec3(0.85, 0.66, 0.6),
        step(0.82, h3),
      );
      const isC = step(ty, min(tx, tz)),
        up = step(0, dy),
        back = step(tz, min(tx, ty));
      const shelf = step(0.5, fract(hit.x.mul(1.7).add(h2.mul(5))))
        .mul(step(hit.y, ch.mul(0.32).add(h4.mul(1.2))))
        .mul(back);
      const goods = mix(
        vec3(0.3, 0.2, 0.14),
        hash(
          floor(hit.x.mul(5))
            .add(floor(hit.y.mul(4)).mul(31))
            .add(seed),
        )
          .mul(6.28)
          .add(vec3(0, 2.1, 4.2))
          .cos()
          .mul(0.4)
          .add(0.55),
        step(1.5, kind).mul(step(kind, 2.5)),
      );
      const base = mix(mix(wallHue, vec3(0.32, 0.23, 0.16), isC.mul(oneMinus(up))), vec3(0.95), isC.mul(up));
      const lamp = exp(
        vec2(hit.x.sub(cw.mul(0.5)), hit.z.sub(1.7))
          .length()
          .negate()
          .mul(0.8),
      )
        .mul(0.9)
        .add(0.28);
      const home = mix(base, goods, shelf)
        .mul(lamp)
        .mul(mix(1.05, 0.55, hit.z.div(depth)));
      const side = step(tx, min(ty, tz));
      const strip = step(abs(fract(hit.x.div(1.5)).sub(0.5)), 0.07)
        .mul(5)
        .add(0.75);
      const chequer = step(
        0.5,
        fract(
          floor(hit.x.mul(2))
            .add(floor(hit.z.mul(2)))
            .mul(0.5),
        ),
      );
      const tiles = mix(vec3(0.5, 0.48, 0.44), vec3(0.66, 0.64, 0.6), chequer);
      const shop = mix(trade(mix(hit.x, hit.z.add(9), side), hit.y), mix(tiles, vec3(strip), up), isC).mul(
        mix(1.0, 0.6, hit.z.div(depth)),
      );
      return select(kind.equal(2), shop, home);
    });
    const tone = mix(
      mix(vec3(1.0, 0.66, 0.34), vec3(0.92, 0.95, 1.0), step(0.52, h2)),
      vec3(0.45, 0.62, 1.1),
      step(0.93, h2),
    );
    const curtain = step(0.7, h4).mul(step(kind, 0.5)),
      cur = mix(vec3(0.72, 0.5, 0.36), vec3(0.42, 0.52, 0.56), h3).mul(fract(f.x.mul(7)).mul(0.25).add(0.75));
    const inner = o.interiors
      ? mix(room(), cur, curtain.mul(0.85))
      : select(
          kind.equal(2),
          trade(f.x, f.y).mul(0.62),
          mix(vec3(0.62, 0.55, 0.48), cur, curtain).mul(mix(0.6, 1.1, f.y.div(ch))),
        );
    const selling = trading(aux.x, aux.y)
      .mul(nameVisible(aux.y))
      .mul(step(SHUTTER - 0.5, card).oneMinus());
    const shutter = select(kind.equal(2), oneMinus(selling), 0),
      slats = sin(f.y.mul(62)).mul(0.16).add(0.62);
    const on = select(kind.equal(2), oneMinus(shutter), step(h1, litP.mul(U.night.mul(0.85).add(0.1)))),
      dimmer = h3.mul(0.75).add(0.4);
    const windowOn = inner.mul(select(kind.equal(2), vec3(1), tone.mul(dimmer))).mul(on),
      avg = tone
        .mul(on)
        .mul(ww.mul(wh).div(cw.mul(ch)))
        .mul(0.42)
        .mul(dimmer);
    // wall: floor bands, grime, and the inevitable air-conditioners
    const g = nse(vec2(q.x.mul(0.043).add(seed.mul(3.1)), q.y.mul(0.021))).r,
      st = nse(vec2(q.x.mul(0.31).add(seed), q.y.mul(0.018))).b;
    const band = oneMinus(
      smoothstep(0.1, 0.1 + 0.02, f.y).mul(oneMinus(smoothstep(px, px.mul(2), f.y.sub(ch.sub(0.03))))),
    ).mul(oneMinus(lod));
    const ac = max(
        abs(f.x.sub(c.x.add(h3.sub(0.5).mul(ww).mul(0.6)))).sub(0.36),
        abs(f.y.sub(c.y.sub(wh.mul(0.5)).sub(0.28))).sub(0.19),
      ),
      hasAC = step(0.42, h2).mul(step(kind, 0.5)),
      acM = oneMinus(smoothstep(px.negate(), px, ac))
        .mul(hasAC)
        .mul(oneMinus(lod));
    const acS = oneMinus(smoothstep(0, 0.5, abs(f.y.sub(c.y.sub(wh.mul(0.5)).sub(0.75)))))
      .mul(step(ac.sub(0.5), 0))
      .mul(hasAC)
      .mul(0.35)
      .mul(oneMinus(lod));
    const slab = select(kind.equal(1), 0.35, 0.72),
      wall = vc
        .mul(mix(0.72, 1.08, g))
        .mul(mix(0.82, 1.04, st))
        .mul(mix(1, slab, band))
        .mul(oneMinus(acS)),
      wall2 = mix(wall, vec3(0.62, 0.61, 0.57).mul(fract(f.y.mul(14)).mul(0.4).add(0.6)), acM);
    const glass = mix(vec3(0.03, 0.042, 0.05), vec3(0.055, 0.08, 0.085), h3),
      pane = mix(
        mix(glass, cur.mul(0.24), curtain.mul(0.7)),
        mix(vec3(0.42, 0.45, 0.46), vec3(0.2, 0.36, 0.32), h3).mul(slats),
        shutter,
      ),
      winCol = mix(pane, vec3(0.42, 0.41, 0.39), max(frame, mull.mul(0.9)));
    const M = mix(inside, ww.mul(wh).div(cw.mul(ch)), lod),
      notAC = oneMinus(acM);
    const wet = wetness(normalWorld);
    slots.colorNode = mix(wall2, winCol, M.mul(notAC)).mul(mix(1, 0.8, wet));
    slots.roughnessNode = mix(mix(0.88, 0.6, wet), mix(0.12, 0.5, shutter), M.mul(notAC).mul(oneMinus(frame)));
    slots.metalnessNode = float(0);
    const ground = smoothstep(0.0, 3.0, q.y).mul(0.4).add(0.6),
      em = mix(
        windowOn
          .mul(inside)
          .mul(oneMinus(max(frame, mull).mul(0.8)))
          .mul(notAC),
        avg,
        lod,
      );
    slots.emissiveNode = em
      .mul(select(kind.equal(2), U.night.mul(0.87).add(0.33), U.night.mul(0.79).add(0.26)))
      .add(slots.colorNode.mul(cityGlow(wp, normalWorld, 1)).mul(ground));
    return Object.assign(m, slots);
  };

  // Terrain
  const terrain = () => {
    const slots: Slots = {};
    const m = std(),
      a = nse(wp.xz.mul(0.021)),
      b = nse(wp.xz.mul(0.19)),
      c = nse(wp.xz.mul(1.3)),
      up = normalWorld.y;
    const wild = smoothstep(70, 100, wp.y.add(a.g.sub(0.5).mul(40)));
    const lawnAt = wp.xz.add(vec2(wp.y.mul(0.6), 0)).div(S.grass.metres);
    const woodsAt = wp.xz.add(vec2(wp.y.mul(0.6), 0)).div(S.forest.metres);
    const lawn = texture(S.grass.map, lawnAt).rgb.mul(mix(0.6, 1.15, a.r));
    const woods = texture(S.forest.map, woodsAt).rgb.mul(mix(0.55, 1.1, b.r));
    const soil = texture(S.forest.map, woodsAt).rgb.mul(vec3(1.5, 1.05, 0.8));
    const paved = texture(S.concrete.map, wp.xz.div(S.concrete.metres)).rgb.mul(mix(0.36, 0.52, b.b));
    const low = oneMinus(smoothstep(11, 16, wp.y)),
      mixG = smoothstep(0.42, 0.7, up.add(b.b.sub(0.5).mul(0.25)));
    const col = mix(mix(soil, mix(lawn, woods, wild), mixG), paved, low);
    wetten(slots, col, float(0.95));
    slots.normalNode = transformNormalToView(
      normalize(normalWorld.add(vec3(c.r.sub(0.5), 0, c.g.sub(0.5)).mul(up.mul(up).mul(0.5)))),
    );
    lit(slots);
    return Object.assign(m, slots);
  };

  // Foliage
  const foliage = () => {
    const slots: Slots = {};
    const m = std({ side: DoubleSide, alphaTest: 0.42, alphaToCoverage: o.smooth }),
      t = texture(leaves, uv()),
      ph = nse(wp.xz.mul(0.05)).r;
    slots.positionNode = swayed(aux.x);
    const col = t.rgb.mul(vc).mul(mix(0.7, 1.35, ph));
    slots.colorNode = col.mul(mix(1, 0.75, U.wet));
    slots.opacityNode = t.a;
    slots.roughnessNode = mix(0.75, 0.42, U.wet);
    slots.normalNode = transformNormalToView(normalize(normalGeometry.add(vec3(0, 0.25, 0))));
    const back = pow(saturate(dot(normalize(wp.sub(cameraPosition)), U.sunDir)), 4).mul(0.5); // leaves glow when the sun is behind them
    slots.emissiveNode = col
      .mul(cityGlow(wp, vec3(0, 1, 0), 0.6))
      .mul(0.6)
      .add(
        col
          .mul(U.sunCol)
          .mul(back)
          .mul(oneMinus(U.overcast.mul(0.92))),
      );
    return Object.assign(m, slots);
  };

  // The everything-else materials
  const prop = () => {
    const slots: Slots = {};
    const m = std();
    wetten(slots, vc, aux.x);
    slots.metalnessNode = aux.y;
    lit(slots, vc.mul(aux.z).mul(mix(0.35, 1, U.night)));
    return Object.assign(m, slots);
  }; // aux: rough, metal, emissive
  const neon = () => {
    const slots: Slots = {};
    const m = new MeshBasicNodeMaterial();
    const fl = step(aux.y, hash(floor(U.t.mul(14)).add(aux.x.mul(97))));
    slots.colorNode = vc.mul(aux.z).mul(fl.mul(0.85).add(0.15)).mul(U.night.mul(0.85).add(0.15));
    return Object.assign(m, slots);
  };
  const sign = () => {
    const slots: Slots = {};
    const m = std({ side: DoubleSide }),
      t = texture(signs, uv());
    const visible = nameVisible(aux.w);
    slots.colorNode = t.rgb.mul(0.55).mul(visible);
    slots.roughnessNode = float(0.35);
    slots.emissiveNode = signGlow(t.rgb, aux.x, aux.y, aux.z, aux.w)
      .add(t.rgb.mul(cityGlow(wp, normalWorld, 1)).mul(0.5))
      .mul(visible);
    return Object.assign(m, slots);
  };
  const decal = () => {
    const slots: Slots = {};
    const m = std({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      t = texture(signs, uv());
    const wear = smoothstep(0.2, 0.6, nse(wp.xz.mul(0.7)).b)
      .mul(0.5)
      .add(0.45);
    const col = mix(vc, t.rgb.mul(vc), aux.x);
    slots.colorNode = col;
    slots.opacityNode = mix(1, t.a, aux.x).mul(wear);
    slots.roughnessNode = mix(0.8, 0.4, wetness(normalWorld));
    lit(slots);
    return Object.assign(m, slots);
  };
  const glass = () => {
    const slots: Slots = {};
    const m = new MeshPhysicalNodeMaterial({
      transparent: true,
      roughness: 0.06,
      metalness: 0,
      depthWrite: false,
    });
    const V = normalize(cameraPosition.sub(wp)),
      F = FRESNEL(abs(dot(V, normalWorld)));
    slots.colorNode = vc.mul(0.35);
    slots.opacityNode = F.mul(0.75).add(aux.x);
    slots.emissiveNode = vc
      .mul(cityGlow(wp, normalWorld, 0.4))
      .mul(0.25)
      .add(vc.mul(aux.z).mul(U.night));
    return Object.assign(m, slots);
  };

  /** Vehicles and people: vertex-coloured, aux = (roughness, metalness, emissive, lampType: 1 brake, 2 siren red, 3 siren blue, 4 always on). */
  const body = () => {
    const slots: Slots = {};
    const m = new MeshPhysicalNodeMaterial({ clearcoatRoughness: 0.08 });
    slots.colorNode = vc;
    slots.roughnessNode = aux.x.mul(mix(1, 0.75, wetness(vec3(0))));
    slots.metalnessNode = aux.y;
    slots.clearcoatNode = saturate(aux.x.sub(0.45).mul(-6));
    const V = normalize(wp.sub(cameraPosition));
    const R = reflect(V, normalWorld).toVar();
    const polish = saturate(aux.x.sub(0.5).mul(-3));
    const mirror = mix(vec3(0.05), vc, aux.y)
      .add(FRESNEL(dot(V, normalWorld).negate()).mul(0.6))
      .mul(polish);
    slots.emissiveNode = bodyGlow(vc, aux)
      .add(vc.mul(cityGlow(wp, normalWorld, 0.35)).mul(0.9))
      .add(streetlight(R).mul(mirror).mul(5));
    slots.aoNode = openness(normalWorld).mul(mix(1, openSky(R), polish));
    return Object.assign(m, slots);
  };

  const mats: Record<string, Material> = {
    brick: surf(S.brick, 1, 0.8),
    stone: surf(S.stone),
    rubble: surf(S.rubble),
    paver: surf(S.paver),
    tile: surf(S.tile, 1, 0.3),
    concrete: surf(S.concrete),
    walk: surf(S.walk),
    roof: surf(S.roof),
    road: roadMat(),
    facade: facade(),
    terrain: terrain(),
    leaf: foliage(),
    prop: prop(),
    neon: neon(),
    sign: sign(),
    decal: decal(),
    glass: glass(),
    body: body(),
  };
  for (const m of Object.values(mats))
    if (m instanceof MeshStandardNodeMaterial && !m.aoNode) Object.assign(m, { aoNode: openness(normalWorld) });
  return { mats, noise: N, person: person(o.smooth) };
}
