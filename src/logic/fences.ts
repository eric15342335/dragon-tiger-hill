/** How hard a section of roadside railing is to break. It stands until the damage done to it adds up to `health`. */
export const FENCE = {
  health: 50,
  /** Closing speed, in m/s, below which a vehicle does it no harm: parking. */
  from: 4,
  /** Damage for each m/s above that. A car breaks a section in one hit from 12 m/s, in two from 8. */
  perMetre: 6.5,
  /** A scooter hits much less hard. */
  twoWheels: 0.4,
  /** One bullet: it takes about half a magazine. */
  bullet: 3,
  /** An explosion this close, in metres, flattens it. */
  blast: 5,
} as const;

/** What a vehicle does to a section it drives into at `closing` m/s. */
export const rammed = (closing: number, wheels: number) =>
  Math.max(0, closing - FENCE.from) * FENCE.perMetre * (wheels === 2 ? FENCE.twoWheels : 1);
