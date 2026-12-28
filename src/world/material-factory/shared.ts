/** Shader fragments shared by both material factories and the harbour. */
import {
  abs,
  float,
  floor,
  fract,
  fwidth,
  hash,
  max,
  min,
  mix,
  type Nd,
  normalize,
  oneMinus,
  positionLocal,
  positionWorld,
  saturate,
  select,
  sin,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type { Texture } from 'three/webgpu';

import { U } from '../../core/rendering/shared-uniforms';
import { glowTex, mapUV, wetness } from '../atmosphere/lightmap';
import { trading } from './trading';

/** How soaked a surface is, weighted towards upward-facing planes. */
export const soakFactor = (n: Nd) => saturate(n.y).mul(0.75).add(0.25).mul(wetness(n));

/** Standing-water mask from two noise samples and local wetness. */
export const puddleMask = (a: Nd, b: Nd, wet: Nd) =>
  oneMinus(smoothstep(0.42, 0.62, a.mul(0.75).add(b.mul(0.25)).add(oneMinus(wet).mul(0.55))));

/** Where the wind has pushed a leaf vertex. */
export const swayed = (weight: Nd) => {
  const push = sin(
    U.t
      // a beat that followed the gusts would jump by more with every minute played
      .mul(1.7)
      .add(positionLocal.x.mul(0.4))
      .add(positionLocal.y.mul(0.5))
      // where the leaf stands, not the tree's place in the list of near trees, which changes as you walk
      .add(positionLocal.z.mul(0.3)),
  );
  return positionLocal.add(
    vec3(U.wind.x, U.gust.mul(-0.12), U.wind.y)
      .mul(U.gust.mul(0.9).add(0.12))
      .mul(push.mul(0.45).add(U.gust.mul(0.6)))
      .mul(weight),
  );
};

/**
 * How much of the sky a mirror sees in a direction. In a street it meets the road below the horizon and buildings above
 * it. The step from one to the other is what makes paint look like paint.
 */
export const openSky = (r: Nd) => mix(mix(0.2, 0.42, smoothstep(-0.05, 0.03, r.y)), 1, smoothstep(0.16, 0.4, r.y));

/** The lamps and shopfronts that a mirror sees at night, by the direction it looks in. */
export const streetlight = (r: Nd) =>
  texture(glowTex, mapUV(positionWorld.xz.add(r.xz.mul(7))))
    .rgb.mul(
      smoothstep(-0.12, 0.12, r.y)
        .mul(oneMinus(smoothstep(0.35, 0.8, r.y)))
        .add(0.06),
    )
    .mul(U.night);

/** Self-illumination for vehicle and prop lamps: 1 brake, 2 siren red, 3 siren blue, 4 always on. */
export const bodyGlow = (paint: Nd, aux: Nd) => {
  const k = floor(aux.w.add(0.5));
  const beat = sin(U.t.mul(16));
  const lamp = select(
    k.equal(1),
    U.brake.mul(5).add(0.6),
    select(k.equal(2), step(0, beat).mul(9), select(k.equal(3), step(beat, 0).mul(11), 1)),
  );
  return (
    paint
      .mul(aux.z)
      .mul(lamp)
      // by day a headlight that is on is hardly brighter than its glass
      .mul(select(k.equal(4), U.night.mul(0.94).add(0.06), U.night.mul(0.7).add(0.3)))
  );
};

/** Shop sign self-illumination: trading hours, neon flicker and night boost. */
export const signGlow = (rgb: Nd, opens: Nd, flick: Nd, power: Nd, duration: Nd) => {
  const on = step(flick, hash(floor(U.t.mul(12)).add(opens.mul(41))));
  const open = select(duration.greaterThan(0), trading(opens, duration), 1);
  return rgb.mul(rgb).mul(open).mul(power).mul(on.mul(0.9).add(0.1)).mul(U.night.mul(0.95).add(0.05));
};

/** Metres from the centre line to the middle of a track, from there to each rail, and from the centre to the bed's edge. */
const TRACK = 1.5;
const RAIL = 0.53;
const BED = 2.7;
/** Metres between two joints in the bed. */
const SLAB = 2.4;

/** Road markings, tram rails, concrete track bed, slab joints and gutter dirt. */
export function roadMarkings(tar: Nd, x: Nd, s: Nd, hw: Nd, lanes: Nd, tram: Nd, clear: Nd, b: Nd, wear: Nd) {
  const off = abs(x);
  const px = fwidth(x).mul(0.9).add(0.004);
  const py = fwidth(s).mul(0.9).add(0.004);
  const line = (d: Nd, w: number) => oneMinus(smoothstep(float(w).sub(px), float(w).add(px), abs(d)));
  // Keep the dash and both antialiased ends in metres, even when the road recedes sharply.
  const d = abs(fract(s.div(6)).sub(0.5)).mul(6);
  const dash = oneMinus(smoothstep(float(1.25).sub(py), float(1.25).add(py), d));
  const centre = line(off.sub(0.16), 0.06).mul(oneMinus(tram));
  // On Des Voeux Road the dashed white divider runs along the outside of the tram bed.
  const lane = line(off.sub(mix(hw.mul(0.5), BED + 0.18, tram)), 0.055)
    .mul(dash)
    .mul(lanes);
  const kerb = max(line(off.sub(hw.sub(0.28)), 0.05), line(off.sub(hw.sub(0.52)), 0.05));
  const edge = abs(off.sub(TRACK)).sub(RAIL);
  const rails = line(edge, 0.04).mul(tram);
  const bed = oneMinus(smoothstep(2.75, 2.82, off)).mul(tram);
  // Wheel wear follows traffic. The tram road has one motor lane each way, centred at 5.7 m.
  const middle = mix(hw.mul(0.5), 5.7, tram);
  const side = abs(off.sub(middle)).sub(hw.mul(0.25).mul(lanes).mul(oneMinus(tram)));
  const rubber = oneMinus(smoothstep(0.06, 0.45, abs(abs(side).sub(0.8)))).mul(clear);
  const blacktop = tar.mul(oneMinus(rubber.mul(0.12)));
  // A little of the photographed grain breaks up the poured concrete without another texture read.
  const slab = mix(
    blacktop,
    vec3(0.2, 0.19, 0.177)
      .mul(mix(0.75, 1.1, b.g))
      .add(tar.mul(0.25)),
    bed,
  );
  // fine marks fade out before they are thinner than a pixel, or they would shimmer
  const near = oneMinus(smoothstep(0.07, 0.24, max(fwidth(s), fwidth(x))));
  const groove = oneMinus(smoothstep(0.065, 0.105, abs(edge))).mul(tram);
  const joint = abs(fract(s.div(SLAB)).sub(0.5)).mul(SLAB);
  const seam = oneMinus(smoothstep(0.012, 0.045, joint))
    .mul(oneMinus(smoothstep(BED, BED + 0.12, off)))
    .mul(tram);
  const gutter = oneMinus(smoothstep(0.14, 0.23, hw.sub(off))).mul(clear);
  const brushed = mix(slab, vec3(0.18, 0.165, 0.14), gutter.mul(0.66)).mul(oneMinus(near.mul(seam).mul(0.46)));
  const finished = mix(brushed, vec3(0.075, 0.046, 0.032), groove.mul(near));
  const white = max(centre, lane).mul(clear).mul(wear);
  const lined = mix(mix(finished, vec3(0.75, 0.74, 0.7), white), vec3(0.72, 0.5, 0.06), kerb.mul(clear).mul(wear));
  return { col: mix(lined, vec3(0.42, 0.4, 0.37), rails), rails };
}

/** Harbour reflection: sky gradient blended with the painted Kowloon skyline plane. */
export function skylineMirror(
  skyline: Texture,
  plane: { far: number; span: number; tall: number },
  R: Nd,
  skyFn: (dir: Nd) => Nd,
) {
  const k = float(plane.far).sub(positionWorld.z).div(min(R.z, -0.02)).toVar();
  const hy = max(R.y.mul(k), 0).div(plane.tall);
  const t = texture(skyline, vec2(positionWorld.x.add(R.x.mul(k)).div(plane.span).add(0.5), oneMinus(hy)));
  const mask = step(R.z, -0.02).mul(step(hy, 0.98)).mul(t.a);
  const towers = t.rgb
    .mul(t.rgb)
    .mul(U.night.mul(2.6))
    .add(U.horizon.mul(0.22).mul(oneMinus(U.night)));
  return mix(skyFn(normalize(vec3(R.x, max(R.y, 0.02), R.z))), towers, mask.mul(0.85));
}

export const waterDeep = () => mix(vec3(0.012, 0.05, 0.055), vec3(0.04, 0.09, 0.085), oneMinus(U.night));
