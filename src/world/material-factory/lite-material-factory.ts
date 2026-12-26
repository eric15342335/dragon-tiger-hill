/**
 * The phone renderer's material library.
 *
 * The desktop materials are physically based and finish in a post-processing chain. A phone cannot afford either at its
 * native resolution, so here each surface is lit, fogged and colour-graded in one short shader that writes straight to
 * the canvas. Nearly the whole city shares one material and one texture array.
 */
import {
  Discard,
  abs,
  attribute,
  cameraPosition,
  clamp,
  dot,
  float,
  floor,
  Fn,
  fract,
  fwidth,
  hash,
  max,
  mix,
  type Nd,
  normalize,
  normalWorld,
  type Num,
  oneMinus,
  positionLocal,
  positionWorld,
  reflect,
  saturate,
  select,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  type Material,
  MeshBasicNodeMaterial,
  type MeshBasicMaterialParameters,
  DataTexture,
  type Texture,
} from 'three/webgpu';

import { type GeometryPackingStrategy, type Part, plainPackingStrategy } from '../../core/geometry/geometry-builder';
import { presence, speckle } from '../../core/rendering/detail';
import { dress, type Suit } from '../../core/rendering/dress';
import { grade } from '../../core/rendering/grade';
import { PANES, paneTexture } from '../../core/rendering/panes';
import { U } from '../../core/rendering/shared-uniforms';
import { foliageAtlas, noiseTexture, surfaces } from '../../core/rendering/textures';
import { SHUTTER } from '../../logic/shops';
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
import { castShadows, type Lamps } from '../atmosphere/shadows';
import { signAtlas } from '../buildings/signs';
import { terrainY } from '../layout';
import {
  bodyGlow,
  puddleMask,
  roadMarkings,
  signGlow,
  openSky,
  skylineMirror,
  soakFactor,
  streetlight,
  swayed,
  waterDeep,
} from './shared';
import { nameVisible, trading } from './trading';

/** Sky colour in a direction, with the powers unrolled into multiplications. */
const skyLite = Fn(([d]: [Nd]) => {
  const h = saturate(d.y);
  const s = saturate(dot(d, U.orb));
  const s2 = s.mul(s).toVar();
  const s4 = s2.mul(s2).toVar();
  const s16 = s4.mul(s4).mul(s4).mul(s4).toVar();
  const band = oneMinus(saturate(h.mul(2.6)));
  return mix(U.horizon, U.zenith, sqrt(h)).add(
    U.glow.mul(s4.mul(s).mul(band.mul(band).add(0.25)).mul(0.55).add(s16.mul(s16).mul(s16).mul(0.7))),
  );
});
const away = positionWorld.sub(cameraPosition);
/** Same haze as the desktop version, with its colour taken from the horizon. */
const haze = Fn(([c]: [Nd]) => {
  const dist = away.length().toVar();
  const s = saturate(dot(away, U.orb).div(dist)).toVar();
  const s4 = s.mul(s).mul(s).mul(s);
  const low = oneMinus(saturate(positionWorld.y.div(160)))
    .mul(0.75)
    .add(0.4);
  const f = oneMinus(dist.mul(U.fogDensity).mul(low).negate().exp());
  const tint = mix(U.horizon, U.zenith, 0.2)
    .add(U.glow.mul(s4.mul(0.5)))
    .add(vec3(0.037, 0.024, 0.022).mul(U.night))
    .add(vec3(0.15, 0.18, 0.25).mul(U.flash));
  return mix(c, tint, f);
});

/** The far end of a shader: fog, grade, alpha. */
const done = (c: Nd, alpha: Num = 1) => vec4(grade(haze(c)), alpha);
/** Hong Kong's evergreens are duller and yellower than the leaf pictures. */
const LEAF = vec3(1.05, 0.86, 0.8);
/** The one movable light, falling off smoothly from its middle to its rim. */
const lantern = () => {
  const d = positionWorld.sub(U.lantern.xyz).toVar();
  const near = oneMinus(saturate(dot(d, d).mul(U.lantern.w))).toVar();
  return U.lanternCol.mul(near.mul(near));
};
/** Ambient light from the sky, by the direction a surface faces. */
const ambient = (n: Nd) =>
  mix(U.horizon, U.zenith, n.y.mul(0.3).add(0.42))
    .add(U.glow.mul(dot(n, U.orb).mul(0.09).add(0.09)))
    .add(vec3(0.4, 0.46, 0.6).mul(U.flash))
    .mul(U.ambient.mul(1.3))
    .add(vec3(0.125, 0.14, 0.175).mul(U.night))
    .add(lantern());
const pools = (wp: Nd, n: Nd, above: Nd) => {
  const fall = oneMinus(saturate(above.div(27))).toVar();
  return levelled(texture(glowTex, mapUV(wp.xz.add(n.xz.mul(2.2)))).rgb.toVar())
    .mul(fall.mul(fall).mul(fall))
    .mul(U.night);
};
/** Scenery never turns, so its normals need none of the usual matrix work. */
const still = varying(attribute('normal', 'vec4').xyz);
/** Unrolled fifth-power Schlick Fresnel, used for glass, wet roads and water. */
const fresnel5 = (c: Nd) => {
  const f = oneMinus(saturate(c)).toVar();
  const f2 = f.mul(f).toVar();
  return f2.mul(f2).mul(f);
};
/** Height above the ground below, worked out per vertex. */
const above = (bias: number) =>
  varying(max(positionWorld.y.sub(texture(heightTex, mapUV(positionWorld.xz)).level(0).r), 0).mul(bias));
const basic = (nodes: Record<string, Nd>, p: MeshBasicMaterialParameters = {}): Material =>
  Object.assign(new MeshBasicNodeMaterial({ fog: false, ...p }), nodes);
const sunlight = (n: Nd, wrap = 0) =>
  U.sunCol.mul(U.sunPower.mul(1 / Math.PI)).mul(
    saturate(
      dot(n, U.sunDir)
        .add(wrap)
        .div(1 + wrap),
    ),
  );
const soaked = (n: Nd) => mix(1, 0.62, soakFactor(n));

/**
 * Soft dark patch under anything that moves. It shows even where the sun does not reach. Each patch brings how far its
 * even middle reaches, 0 for an oval and towards 1 for a box, and how dark it is.
 */
export const createContactShadowMaterial = (): Material => {
  // a rounded box: nearly full strength at the sills of a car, which hide everything further in
  const form = attribute('form', 'vec2');
  const p = max(abs(uv().sub(0.5).mul(2)).sub(form.x), 0).div(oneMinus(form.x));
  const r = saturate(oneMinus(p.length()));
  return basic(
    {
      fragmentNode: vec4(
        vec3(0),
        r
          .mul(oneMinus(r).mul(2).add(1))
          .mul(r)
          .mul(form.y)
          .mul(oneMinus(saturate(away.length().div(70)))),
      ),
    },
    { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 },
  );
};

/** Where a picture's alpha passes `at`, as one sharp edge however far away. */
const edge = (a: Nd, at: number) =>
  saturate(
    a
      .sub(at)
      .div(max(fwidth(a), 0.02))
      .add(0.5),
  );

export async function createLiteMaterials(lamps: Lamps, size: number, soft: boolean) {
  /** Leaves and hair. Multisampling fades their edges, and without it they have to be cut out. */
  const cut = (c: Nd, alpha: Nd) =>
    soft
      ? done(c, alpha)
      : Fn(() => {
          Discard(alpha.lessThan(0.5));
          return done(c, alpha);
        })();
  const N = noiseTexture(256);
  const S = await surfaces(size);
  const signs = await signAtlas();
  const leaves = foliageAtlas();
  const panes = await paneTexture(S, size);
  // `panes` holds a copy, and a phone should not keep both
  const none = new Uint8Array(4);
  const blank = new DataTexture(none);
  for (const s of Object.values(S)) Object.assign(s, { map: blank, normal: blank, colour: none, bumps: none });
  const wp = positionWorld;
  const vc = attribute('color', 'vec4');
  const tag = attribute('tag', 'vec4');
  const nse = (p: Nd) => texture(N, p);
  // one hardware-filtered tap: four texels blended for the price of a texture read
  const single = {
    filterNode: Fn(([{ depthTexture, shadowCoord }]: [{ depthTexture: Texture; shadowCoord: Nd }]) =>
      texture(depthTexture, shadowCoord.xy).compare(shadowCoord.z),
    ),
  };
  for (const l of [lamps.sun, lamps.wide, lamps.movers]) if (l) Object.assign(l.shadow, single);
  const cast = castShadows(lamps, false);
  const lit = (n: Nd, h: Nd, ao: Num = 1, wrap = 0, poolN = n, poolScale = 1) =>
    sunlight(n, wrap)
      .mul(cast)
      .add(ambient(n).mul(ao))
      .add(pools(wp, poolN, h).mul(poolScale));

  // Everything built: walls, windows, shops, paving, street furniture and neon
  const city = () => {
    const n = still;
    const layer = floor(tag.x.mul(255).add(0.5));
    const looks = floor(tag.y.mul(255).add(0.5));
    const pane = step(1.5, looks);
    const shop = step(8.5, looks);
    const cell = floor(uv());
    const h = hash(
      cell.x
        .mul(17.13)
        .add(cell.y.mul(131.7))
        .add(floor(tag.w.mul(255).add(0.5)).mul(3.77)),
    ).toVar();
    const on = step(h, tag.z.mul(U.night.mul(0.85).add(0.1))).mul(oneMinus(shop));
    const look = select(
      shop.greaterThan(0.5),
      mix(float(PANES.shop.layer + PANES.shop.looks - 1).sub(layer), 0, trading(tag.w, tag.z).mul(nameVisible(tag.z))),
      floor(fract(h.mul(91.7)).mul(looks)).add(on.mul(looks)),
    );
    const t = texture(panes, uv())
      .depth(layer.add(look.mul(pane)))
      .toVar();
    const glassy = smoothstep(0.2, 0.5, t.a);
    const glow = max(t.a.mul(2).sub(1), 0);
    const grime = nse(vec2(wp.x.add(wp.z).mul(0.027), wp.y.mul(0.013).add(wp.z.mul(0.019)))).r;
    const paint = t.rgb
      .mul(mix(vc.rgb, vec3(1), glassy))
      .mul(mix(mix(0.72, 1.14, grime), 1, glassy))
      .toVar();
    const flicker = step(vc.a.oneMinus(), hash(floor(U.t.mul(14)).add(tag.w.mul(97))).add(0.001));
    const self = mix(
      paint
        .mul(tag.z.mul(12))
        .mul(mix(vc.a, 1, U.night))
        .mul(flicker.mul(0.85).add(0.15)),
      t.rgb
        .mul(glow)
        .mul(fract(h.mul(457.3)).mul(0.6).add(0.55))
        .mul(select(shop.greaterThan(0.5), U.night.mul(0.95).add(0.14), U.night.mul(0.75).add(0.25))),
      pane,
    );
    const light = lit(n, varying(normalAbove()), openness(n));
    const drops = ripples(wetness(n).mul(step(0.9, n.y)))
      .mul(0.4)
      .toVar();
    const facing = oneMinus(abs(dot(normalize(away), n.add(vec3(drops.x, 0, drops.y)))));
    const mirror = mix(U.horizon, U.zenith, 0.4)
      .mul(facing.mul(facing).mul(facing).add(0.05))
      .mul(
        glassy
          .mul(oneMinus(glow))
          .mul(0.6)
          .add(wetness(n).mul(saturate(n.y)).mul(0.45)),
      );
    return basic({ fragmentNode: done(paint.mul(soaked(n)).mul(light).mul(relief(drops)).add(self).add(mirror)) });
  };

  const road = () => {
    const b = nse(wp.xz.mul(0.043)).toVar();
    const grain = nse(wp.xz.mul(1.1)).toVar();
    const tar = texture(panes, wp.xz.div(S.asphalt.metres))
      .depth(float(PANES.asphalt.layer))
      .rgb.mul(mix(0.75, 1.25, b.r));
    const marked = roadMarkings(
      tar,
      uv().x,
      uv().y,
      tag.x.mul(24),
      step(0.5, tag.y),
      step(0.5, tag.z),
      tag.w,
      b,
      grain.b.mul(0.5).add(0.5),
    );
    const col = marked.col.toVar();
    const wet = wetness(still);
    const puddle = puddleMask(b.r, grain.b, wet);
    const rough = mix(0.09, 0.015, puddle);
    const drops = ripples(wet)
      .mul(mix(0.2, 0.28, puddle))
      .toVar();
    const n = normalize(
      still.add(vec3(grain.r.sub(0.5).mul(rough).add(drops.x), 0, grain.g.sub(0.5).mul(rough).add(drops.y))),
    ).toVar();
    const V = normalize(away);
    const R = reflect(V, n).toVar();
    const fres = fresnel5(dot(V, n).negate()).mul(0.95).add(0.05);
    const gloss = mix(wet.mul(0.4).add(0.03), 1, puddle.mul(wet));
    // two taps along the reflected ray instead of the desktop's march
    const slope = R.xz.div(max(R.y, 0.05)).toVar();
    const reach = slope.length().toVar();
    const tap = (high: number, power: number) =>
      texture(sparkTex, mapUV(wp.xz.add(slope.mul(high))))
        .level(clamp(reach.mul(high / 16).add(1.1), 1.1, 4))
        .rgb.mul(
          reach
            .mul(high / 18)
            .add(1)
            .min(3),
        )
        .mul(power);
    const neon = tap(3.2, 6).add(tap(8, 4.6)).mul(U.night);
    const light = lit(still, vc.a.mul(27), openness(still), 0, vec3(0, 1, 0));
    return basic({
      fragmentNode: done(
        col
          .mul(mix(1, 0.5, wet))
          .mul(light)
          .mul(relief(drops))
          .add(skyLite(R).mul(fres).mul(gloss).mul(0.8))
          .add(neon.mul(fres.add(0.1)).mul(gloss)),
      ),
    });
  };

  const terrain = () => {
    const n = still;
    const b = nse(wp.xz.mul(0.09)).toVar();
    const c = nse(wp.xz.mul(0.7)).toVar();
    // which photograph to use is decided per pixel, with noise along the seams, so it costs one texture read
    const wild = step(85, wp.y.add(b.r.sub(0.5).mul(60)));
    const flat = step(16, wp.y.add(b.b.mul(2)).add(c.g));
    const bare = step(n.y.add(b.b.sub(0.5).mul(0.4)).add(c.b.sub(0.5).mul(0.3)), 0.5);
    const layer = mix(PANES.concrete.layer, mix(PANES.grass.layer, PANES.forest.layer, max(wild, bare)), flat);
    const photo = texture(panes, wp.xz.add(vec2(wp.y.mul(0.6), 0)).div(2.6)).depth(floor(layer.add(0.5))).rgb;
    const col = photo
      .mul(mix(0.75, 1.25, b.g))
      .mul(mix(vec3(1), mix(vec3(0.62, 0.66, 0.6), vec3(1.25, 0.95, 0.72), bare), flat))
      .mul(mix(0.3, 1, flat));
    return basic({ fragmentNode: done(col.mul(soaked(n)).mul(lit(n, float(0), openness(n), 0, vec3(0, 1, 0)))) });
  };

  const leaf = () => {
    const t = texture(leaves, uv());
    const n = normalWorld;
    const col = t.rgb
      .mul(vc.rgb)
      .mul(LEAF)
      .mul(mix(0.75, 1.3, nse(wp.xz.mul(0.05)).r));
    const back = saturate(dot(normalize(away), U.sunDir)).toVar();
    const light = lit(n, above(0.6), 0.8, 0.4, vec3(0, 1, 0), 0.6).add(
      U.sunCol.mul(back.mul(back).mul(back).mul(back).mul(0.45)),
    );
    const alpha = edge(t.a, 0.42);
    return basic(
      {
        positionNode: swayed(attribute('aux', 'vec4').x),
        colorNode: vec4(t.rgb, t.a),
        fragmentNode: cut(col.mul(mix(1, 0.75, U.wet)).mul(light), alpha),
      },
      { side: DoubleSide, alphaTest: 0.42, alphaToCoverage: true },
    );
  };

  const sign = () => {
    const t = texture(signs, uv());
    const light = lit(normalWorld, varying(normalAbove()));
    const self = signGlow(t.rgb, tag.x, tag.y, tag.z.mul(12), tag.w);
    return basic(
      { fragmentNode: done(t.rgb.mul(0.55).mul(light).add(self).mul(nameVisible(tag.w))) },
      { side: DoubleSide },
    );
  };
  const decal = () => {
    const t = texture(signs, uv());
    const wear = nse(wp.xz.mul(0.7)).b.mul(0.7).add(0.35).min(1);
    return basic(
      {
        fragmentNode: done(
          mix(vc.rgb, t.rgb.mul(vc.rgb), tag.x).mul(lit(normalWorld, float(0))),
          mix(1, t.a, tag.x).mul(wear),
        ),
      },
      { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
    );
  };
  const glass = () => {
    const f = oneMinus(abs(dot(normalize(away), normalWorld))).toVar();
    const f4 = f.mul(f).mul(f).mul(f);
    const c = vc.rgb
      .mul(ambient(normalWorld).mul(0.35).add(tag.z.mul(12).mul(U.night)))
      .add(skyLite(reflect(normalize(away), normalWorld)).mul(f4.add(0.12)));
    return basic(
      { fragmentNode: done(c, saturate(f4.mul(0.75).add(tag.x))) },
      { transparent: true, depthWrite: false },
    );
  };

  /** Vehicles and hand props. Same lamp codes as the desktop material. */
  const body = () => {
    const [paint, aux] = [attribute('color', 'vec3'), attribute('aux', 'vec4')];
    const n = normalWorld;
    const shiny = saturate(aux.x.sub(0.5).mul(-3)).add(aux.y.mul(0.5));
    const light = lit(n, above(0.35), openness(vec3(0)), 0, n, 0.9);
    const V = normalize(away);
    const R = reflect(V, n).toVar();
    // metal colours what it mirrors, and shows less of its own colour
    const mirror = mix(vec3(0.05), paint, aux.y.mul(0.8)).add(fresnel5(dot(V, n).negate()).mul(0.6));
    const seen = skyLite(R).mul(openSky(R)).add(streetlight(R).mul(5));
    return basic({
      fragmentNode: done(
        paint
          .mul(light)
          .mul(oneMinus(aux.y.mul(0.45)))
          .add(bodyGlow(paint, aux))
          .add(seen.mul(mirror).mul(shiny)),
      ),
    });
  };
  /** Tree trunks: the same light without lamps or shine. */
  const wood = () => basic({ fragmentNode: done(attribute('color', 'vec3').mul(lit(normalWorld, above(1)))) });
  const person = (map: Texture, _normal: Texture, suit: Suit, layer: Nd): Material => {
    const t = dress(texture(map, uv()).depth(layer), suit);
    const light = lit(normalWorld, above(0.35), openness(vec3(0)), 0.15);
    const col = t.rgb
      .mul(1.12)
      .mul(mix(1, 0.8, wetness(vec3(0))))
      .mul(light);
    // hair and lashes are cards, cut at the same alpha as on the desktop
    return basic({ fragmentNode: cut(col, edge(t.a, 0.45)) }, { alphaToCoverage: true });
  };
  /** Distant trees: a picture of the tree that always faces the camera. */
  const impostor = (atlas: Texture): Material => {
    const [root, turn] = [attribute('root', 'vec4'), attribute('turn', 'vec4')];
    const to = root.xz.sub(cameraPosition.xz);
    const side = vec2(to.y.negate(), to.x).div(max(to.length(), 0.001));
    const p = positionLocal;
    const wide = p.x.mul(turn.z).mul(root.w);
    const tall = p.y.mul(turn.w).mul(root.w);
    // the real tree takes over pixel by pixel as you come closer
    const real = varying(presence(turn.y.mul(255), to.length()));
    const show = step(real, 0.999);
    const bend = p.y
      .mul(p.y)
      .mul(U.gust)
      .mul(sin(U.t.mul(1.7).add(turn.x.mul(91))))
      .mul(0.5);
    const at = vec3(
      root.x.add(side.x.mul(wide)).add(U.wind.x.mul(bend)),
      root.y.add(tall),
      root.z.add(side.y.mul(wide)).add(U.wind.y.mul(bend)),
    );
    const cell = vec2(
      uv()
        .x.add(floor(turn.x.mul(4.99)))
        .div(5),
      oneMinus(uv().y),
    );
    const t = texture(atlas, cell);
    const lean = varying(vec3(side.x.mul(p.x).mul(1.5), p.y.mul(0.9).add(0.15), side.y.mul(p.x).mul(1.5)));
    const n = normalize(lean);
    const light = sunlight(n, 0.4)
      .mul(oneMinus(saturate(oneMinus(varying(p.y)).mul(0.6))))
      .add(ambient(n).mul(0.8))
      .add(pools(wp, vec3(0, 1, 0), varying(tall)).mul(0.55));
    const alpha = saturate(
      t.a
        .sub(0.4)
        .div(max(fwidth(t.a), 0.05))
        .add(0.5),
    );
    const seen = t.rgb.div(max(t.a, 0.2));
    const col = seen
      .mul(seen)
      .mul(LEAF)
      .mul(mix(0.75, 1.3, varying(nse(root.xz.mul(0.05)).level(0).r)));
    return basic(
      {
        positionNode: mix(vec3(0, -900, 0), at, show),
        fragmentNode: cut(col.mul(mix(1, 0.75, U.wet)).mul(light), alpha.mul(step(real, speckle()))),
      },
      { side: DoubleSide, alphaToCoverage: true },
    );
  };
  const water = (skyline: Texture, plane: { far: number; span: number; tall: number }): Material => {
    const flow = U.wind.mul(U.t.mul(0.012));
    const a = nse(wp.xz.mul(0.011).add(flow.mul(0.7))).rg.sub(0.5);
    const b = nse(wp.xz.mul(0.06).add(flow.mul(1.4)))
      .rg.sub(0.5)
      .toVar();
    const calm = float(1).div(away.length().mul(0.0016).add(1));
    const tilt = a
      .mul(0.6)
      .add(b.mul(0.8))
      .mul(mix(0.34, 1.05, U.storm))
      .mul(calm);
    const n = normalize(vec3(tilt.x, 1, tilt.y)).toVar();
    const V = normalize(away);
    const R = reflect(V, n).toVar();
    const foam = smoothstep(0.3, 0.52, a.x.add(b.y).add(0.1)).mul(U.storm).mul(calm);
    const col = mix(waterDeep(), vec3(0.5).mul(oneMinus(U.night.mul(0.8))), foam.mul(0.55));
    return basic({
      fragmentNode: done(
        skylineMirror(skyline, plane, R, skyLite)
          .mul(fresnel5(dot(V, n).negate()).mul(0.94).add(0.04))
          .add(col.mul(ambient(vec3(0, 1, 0)).mul(0.6))),
      ),
    });
  };
  const mats: Record<string, Material> = {
    city: city(),
    road: road(),
    terrain: terrain(),
    leaf: leaf(),
    prop: wood(),
    sign: sign(),
    decal: decal(),
    glass: glass(),
    body: body(),
  };
  return { mats, noise: N, leaves, person, impostor, water, packingStrategy: createLitePackingStrategy(S) };
}
/** Distance to the ground is stored in the spare byte of each normal, 127 metres at full scale. */
const normalAbove = () => attribute('normal', 'vec4').w.mul(127);

const SURFACES = ['brick', 'stone', 'rubble', 'paver', 'tile', 'concrete', 'walk', 'roof'] as const;
type Surface = (typeof SURFACES)[number];
const surfaceNames = new Set<string>(SURFACES);
const isSurface = (s: string): s is Surface => surfaceNames.has(s);
const KINDS = [PANES.home, PANES.office, PANES.shop, PANES.campus];
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Rewrites desktop vertices (96 bytes each) into 32-byte ones that all point into the shared texture array. */
function createLitePackingStrategy(S: Record<Surface, { metres: number }>): GeometryPackingStrategy {
  const inCity = new Set<string>([...SURFACES, 'facade', 'prop', 'neon']);
  type Vertex = { layer: number; u: number; v: number; tag: number[]; alpha: number };
  const describe = (p: Part, i: number): Vertex => {
    const { t, a, d } = p.g;
    const [u, v] = [t[i * 2], t[i * 2 + 1]];
    if (isSurface(p.mat)) {
      const { metres } = S[p.mat];
      return { layer: PANES[p.mat].layer, u: u / metres, v: v / metres, tag: [0, 0, 0], alpha: 0 };
    }
    if (p.mat === 'prop') return { layer: 0, u, v, tag: [0, a[i * 4 + 2] / 12, 0], alpha: 0.35 };
    const aux = a.slice(i * 4, i * 4 + 4);
    if (p.mat === 'facade') {
      const kind = KINDS[Math.round(aux[2])] ?? PANES.home;
      if (kind === PANES.shop) {
        const card = aux[3];
        const corner = card === SHUTTER ? 0 : card % 4;
        return {
          layer: kind.layer + (card === SHUTTER ? kind.looks - 1 : Math.floor(card / 4)),
          u: ((corner % 2) + 0.012 + (u / d[i * 4]) * 0.976) / 2,
          v: (1 - Math.floor(corner / 2) + 0.012 + (v / d[i * 4 + 1]) * 0.976) / 2,
          tag: [kind.looks / 255, aux[1], aux[0]],
          alpha: 0,
        };
      }
      return {
        layer: kind.layer + aux[3],
        u: u / d[i * 4],
        v: v / d[i * 4 + 1],
        tag: [kind.looks / 255, aux[1], (aux[0] * 997) % 1],
        alpha: 0,
      };
    }
    if (p.mat === 'neon') return { layer: 0, u, v, tag: [0, aux[2] / 12, aux[0] % 1], alpha: 0.15 };
    if (p.mat === 'road')
      return { layer: (aux[0] / 24) * 255, u, v, tag: [aux[1] > 3.5 ? 1 : 0, aux[2], aux[3]], alpha: d[i * 4] };
    if (p.mat === 'sign') return { layer: (aux[0] % 1) * 255, u, v, tag: [aux[1], aux[2] / 12, aux[3]], alpha: 1 };
    return { layer: aux[0] * 255, u, v, tag: [aux[1], aux[2] / 12, aux[3]], alpha: 1 };
  };
  return {
    bucket: (mat) => (inCity.has(mat) ? 'city' : mat),
    build(parts, bucket) {
      // leaves use the same material as the trees, which sway by an attribute the packed layout leaves out
      if (bucket === 'leaf') return plainPackingStrategy.build(parts, bucket);
      const [pos, uvs, nor, col, tags, idx]: number[][] = [[], [], [], [], [], []];
      for (const p of parts) {
        const seen = new Map<number, number>();
        for (const i of p.tris) {
          let to = seen.get(i);
          if (to === undefined) {
            to = pos.length / 3;
            seen.set(i, to);
            const offset = i * 3;
            const { p: points, n, c } = p.g;
            const x = points[offset],
              y = points[offset + 1],
              z = points[offset + 2];
            const w = describe(p, i);
            pos.push(x, y, z);
            uvs.push(w.u, w.v);
            const high = Math.max(0, Math.min(127, y - terrainY(x, z)));
            nor.push(
              Math.round(n[offset] * 127),
              Math.round(n[offset + 1] * 127),
              Math.round(n[offset + 2] * 127),
              Math.round(high),
            );
            col.push(byte(c[offset]), byte(c[offset + 1]), byte(c[offset + 2]), byte(w.alpha));
            tags.push(Math.round(w.layer), byte(w.tag[0]), byte(w.tag[1]), byte(w.tag[2]));
          }
          idx.push(to);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
      g.setAttribute('normal', new BufferAttribute(new Int8Array(nor), 4, true));
      g.setAttribute('color', new BufferAttribute(new Uint8Array(col), 4, true));
      g.setAttribute('tag', new BufferAttribute(new Uint8Array(tags), 4, true));
      g.setIndex(new BufferAttribute(pos.length / 3 > 65_535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
      return g;
    },
  };
}
