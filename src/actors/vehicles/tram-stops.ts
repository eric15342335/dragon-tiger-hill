/** Where the trams call, and where a passenger waits for one. Des Voeux Road West only. */
import { KERB, road } from '../../world/layout';
import { TRAM_PLATFORM_AHEAD, TRAM_PLATFORM_REACH, TRAM_STOPS, type TramStop } from '../../world/streets/tram-stops';
import { onRoad } from './road-network';

export {
  TRAM_DWELL,
  TRAM_PLATFORM_REACH,
  TRAM_STOPS,
  tramTerminalS,
  type TramStop,
} from '../../world/streets/tram-stops';

const MARGIN = 0.35;
const ROAD = 'DVR';

/** The next stop strictly ahead of `s` in route direction, skipping one we have only just passed. */
export function nextTramStop(s: number, dir: 1 | -1, margin = MARGIN): TramStop | null {
  const ahead = TRAM_STOPS.filter((stop) => (stop.s - s) * dir > margin);
  return dir > 0 ? (ahead[0] ?? null) : (ahead.at(-1) ?? null);
}

/** The stop whose berth covers `s`, if any. */
export function tramStopAt(s: number, margin = MARGIN): TramStop | null {
  return TRAM_STOPS.find((stop) => Math.abs(stop.s - s) <= margin) ?? null;
}

/** The pavement beside a stop's berth on the side trams in `dir` stop on. */
export function tramPlatform(stop: TramStop, dir: 1 | -1): { x: number; y: number; z: number } {
  const r = road(ROAD);
  const side = dir > 0 ? -1 : 1;
  const p = onRoad(ROAD, stop.s + (stop.along ?? TRAM_PLATFORM_AHEAD), side * (r.hw + 0.92));
  return { x: p.x, y: p.y + KERB, z: p.z };
}

/** Whether a person at `point` is standing close enough to the platform to wait for or board this tram. */
export function nearTramPlatform(
  point: { x: number; y: number; z: number },
  stop: TramStop,
  dir: 1 | -1,
  reach = TRAM_PLATFORM_REACH,
): boolean {
  const p = tramPlatform(stop, dir);
  return Math.hypot(point.x - p.x, point.y - p.y, point.z - p.z) <= reach;
}
