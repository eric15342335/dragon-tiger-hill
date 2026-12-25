/** Where trams call on Des Voeux Road West, in route order from the western end to the eastern end. */
import { openEnds, road } from '../layout';

export interface TramStop {
  id: string;
  name: string;
  zh: string;
  /** Position along Des Voeux Road West, in road samples. */
  s: number;
  /** Metres ahead of the berth where a platform stands. Only a stop beside street furniture needs its own. */
  along?: number;
}

export const TRAM_STOPS: readonly TramStop[] = [
  { id: 'kennedy-town', name: 'Kennedy Town', zh: '堅尼地城', s: 17 },
  { id: 'shek-tong-tsui', name: 'Shek Tong Tsui', zh: '石塘咀', s: 79, along: 2.8 },
  { id: 'sai-ying-pun', name: 'Sai Ying Pun', zh: '西營盤', s: 253 },
  { id: 'centre-street', name: 'Centre Street', zh: '正街', s: 389 },
  { id: 'sheung-wan', name: 'Sheung Wan', zh: '上環', s: 459 },
];

/** Seconds a tram stands at a stop while nobody is waiting on its platform. */
export const TRAM_DWELL = 5;
/** How near a platform a person must be to count as waiting there. */
export const TRAM_PLATFORM_REACH = 5.2;
/** How many road samples ahead of the berth the platform and its rail opening sit. */
export const TRAM_PLATFORM_AHEAD = 2.2;
/**
 * How far beyond the normal traffic limit a tram's centre may stand while it turns: enough to keep its nose clear of
 * the water barriers across the end of the road, while leaving the last berth room for a following tram.
 */
const TRAM_TERMINAL_INSET = 2;
/** Where a tram of each direction rests at the end of the line, beyond its last berth. */
export const tramTerminalS = (dir: 1 | -1): number => {
  const [first, last] = openEnds(road('DVR'));
  return dir > 0 ? last + TRAM_TERMINAL_INSET : first - TRAM_TERMINAL_INSET;
};
