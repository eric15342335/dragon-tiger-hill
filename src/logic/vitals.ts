/** What time gives back of your health, and what armour keeps. */

/** Health comes back by itself only this far. The clinic, a respawn and a new chapter give all of it. */
export const MENDS = 80;

/** Seconds without a wound before health comes back: once out of the fight, and while still in it. */
const REST = { calm: 7.5, fighting: 15 };
/** Health a second. Past this much it comes ever more slowly, so that a doctor is worth paying. */
const QUICK = 50;
const rate = (health: number) => 3.6 * Math.exp(-Math.max(0, health - QUICK) / 10);
/** Health after resting for `dt` more seconds, when the last wound was `unhurt` seconds ago. */
export const mend = (health: number, unhurt: number, dt: number, fighting: boolean) =>
  unhurt > (fighting ? REST.fighting : REST.calm) && health < MENDS
    ? Math.min(MENDS, health + dt * rate(health))
    : health;

/** What new body armour stops before it is worn out. */
export const ARMOUR = 100;
/** The share of a wound that armour stops. The rest goes through. */
const STOPS = 0.8;
/** What a bullet or a blast leaves of the armour and of the health behind it. */
export function absorb(armour: number, health: number, amount: number) {
  const stopped = Math.min(armour, amount * STOPS);
  return { armour: armour - stopped, health: Math.max(0, health - (amount - stopped)) };
}
