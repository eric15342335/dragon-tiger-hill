/** World positions for every built MTR station entrance and exit. */
import { SPOTS } from '../world/buildings/campus';
import { KET_EXITS } from '../world/smithfield';
import { HKU_EXITS } from '../world/streets/stations';

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface WorldStation {
  readonly id: string;
  readonly exits: Readonly<Record<string, Point>>;
  readonly extra: readonly Point[];
}

const WORLD_STATIONS: readonly WorldStation[] = [
  {
    id: 'KET',
    exits: {
      A: KET_EXITS.A,
      B: KET_EXITS.B,
      C: KET_EXITS.C,
    },
    extra: [],
  },
  {
    id: 'HKU',
    exits: {
      A1: HKU_EXITS.A1,
      A2: HKU_EXITS.A2,
      C1: { x: -198.06, y: 54.35, z: -59.23 },
    },
    extra: [SPOTS.mtr, { x: -194.14, y: 48.5, z: -59.28 }],
  },
  {
    id: 'SYP',
    exits: {
      A: SPOTS.mtrSaiYingPun,
      B1: { x: 242.1, y: 11.96, z: -192.2 },
      B2: { x: 240.8, y: 17.16, z: -178.5 },
      C: { x: 334.5, y: 38.16, z: -75.9 },
    },
    extra: [{ x: 242.1, y: 11.16, z: -196.5 }],
  },
  {
    id: 'SHW',
    exits: {
      D: { x: 774.93, y: 3.6, z: -326.98 },
    },
    extra: [],
  },
];

const BY_ID = new Map(WORLD_STATIONS.map((s) => [s.id, s]));

const atExit = (p: Point, at: Point) => Math.hypot(p.x - at.x, p.z - at.z) < 4.5 && Math.abs(p.y - at.y) < 4;

/** The built MTR station whose entrance `p` is standing at, or null. */
export function nearestMtrStation(p: Point): string | null {
  for (const station of WORLD_STATIONS) {
    if (Object.values(station.exits).some((at) => atExit(p, at)) || station.extra.some((at) => atExit(p, at)))
      return station.id;
  }
  return null;
}

/** The world coordinate outside a built station exit, or null. */
export function exitSpot(stationId: string, code: string): Point | null {
  return BY_ID.get(stationId)?.exits[code] ?? null;
}
