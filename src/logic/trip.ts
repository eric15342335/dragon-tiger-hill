/** What a pill from the night clinic does, second by second. No rendering. */

/** Seconds one pill lasts. */
export const TRIP = 30;
/** Health it takes when it wears off. */
export const COMEDOWN = 20;
/** Seconds the picture takes to start swimming, and to settle again. */
const RISE = 0.8;
const FALL = 2;

/** The picture fades in with the first pill and settles as the last one wears off. */
export const tripStrength = (elapsed: number, left: number) => Math.max(0, Math.min(1, elapsed / RISE, left / FALL));
