import { abs, float, fract, fwidth, max, mix, type Nd, oneMinus, smoothstep, vec3 } from 'three/tsl';

/** Recessed running groove and expansion joints in the concrete between the tram rails.
 * Fade fine marks when they are smaller than a pixel. Shared by the phone and desktop shaders. */
export function roadFinish(base: Nd, x: Nd, s: Nd, hw: Nd, tram: Nd, clear: Nd) {
  const rail = abs(abs(x).sub(1.5)).sub(0.53);
  const near = oneMinus(smoothstep(0.07, 0.24, max(fwidth(s), fwidth(x))));
  const groove = oneMinus(smoothstep(0.065, 0.105, abs(rail))).mul(tram);
  const joint = abs(fract(s.div(2.4)).sub(0.5)).mul(2.4);
  const seam = oneMinus(smoothstep(0.012, 0.045, joint))
    .mul(oneMinus(smoothstep(2.7, 2.82, abs(x))))
    .mul(tram);
  const gutter = oneMinus(smoothstep(0.14, 0.23, hw.sub(abs(x)))).mul(clear);
  const concrete = mix(base, vec3(0.18, 0.165, 0.14), gutter.mul(0.66));
  return concrete.mul(float(1).sub(near.mul(max(groove.mul(0.67), seam.mul(0.46)))));
}
