/** Hong Kong public light bus over-speed alarm: beeps whenever a minibus exceeds 80 km/h. */

export const MINIBUS_ALARM = {
  /** Legal speed limit in km/h above which the alarm sounds. */
  limitKmh: 80,
  /** Seconds between warning beeps. */
  interval: 0.45,
} as const;

/** Whether a minibus moving at `speed` (in m/s) has exceeded its 80 km/h speed alarm limit. */
export const overSpeed = (speed: number): boolean => Math.abs(speed) * 3.6 > MINIBUS_ALARM.limitKmh;

/**
 * Advances the minibus speed alarm timer by `dt` seconds.
 * When `active` is false, resets the timer to 0 so the next over-speed crossing beeps immediately.
 * Otherwise returns whether a beep should play this frame and the remaining timer until the next beep.
 */
export function stepAlarm(timer: number, dt: number, active: boolean): { beep: boolean; timer: number } {
  if (!active) return { beep: false, timer: 0 };
  const next = timer - dt;
  if (next <= 0) return { beep: true, timer: MINIBUS_ALARM.interval };
  return { beep: false, timer: next };
}
