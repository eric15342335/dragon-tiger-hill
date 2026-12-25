/** How a tram answers its lever while the player drives it. All in metres and seconds. */
import { clamp } from './math';

const PULL = 2.2;
/** Steel wheels on steel rails: a tram at full speed needs some 25 m to stop. */
const BRAKE = 3.2;
const COAST = 0.8;
/** What the emergency brake does by itself, in front of another tram or the end of the line. */
const EMERGENCY = 6;

/** The next speed. `lever` goes from -1, full brake, to 1, and `room` is how far it can go at all. */
export function tramSpeed(v: number, lever: number, top: number, room: number, dt: number): number {
  const change = lever > 0 ? lever * PULL * (1 - (v / top) ** 2) : lever < 0 ? lever * BRAKE : -COAST;
  return Math.min(clamp(v + change * dt, 0, top), Math.sqrt(2 * EMERGENCY * Math.max(0, room)), Math.max(0, room) / dt);
}
