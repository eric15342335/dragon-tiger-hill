import { floor, type Nd, positionWorld, step, varying } from 'three/tsl';

import { U } from '../../core/rendering/shared-uniforms';

// Both renderers carry opening time and duration in quarter-hours as normalised bytes.
// Compare elapsed time modulo one day so a shop can stay open after midnight.
export function trading(opens: Nd, duration: Nd) {
  const start = floor(opens.mul(255).add(0.5));
  const span = floor(duration.mul(255).add(0.5));
  const elapsed = U.minutes.div(15).add(96).sub(start).mod(96);
  return step(span, elapsed).oneMinus();
}

// The chase can end anywhere. Remove shop names from the immediate scene of the stop.
// Test at vertices so the cost is proportional to the number of boards, not the number of pixels.
export function nameVisible(duration: Nd) {
  const away = varying(positionWorld.xz.sub(U.vanStop).length());
  return step(0.001, duration).mul(step(35, away).oneMinus()).oneMinus();
}
