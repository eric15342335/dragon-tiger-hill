/** Pure rules for the President's BMW (校長嘅寶馬, BMW i7 xDrive60, plate HKU1). */
import { pointsFor } from './heat';

/** Two in-game hours (120 minutes on the world clock) before a destroyed BMW respawns. */
export const PRESIDENT_BMW_COOLDOWN = 120;
/** +15% health over standard vehicle health (100). */
export const PRESIDENT_BMW_HEALTH = 115;

export interface PresidentBmwState {
  spawned: boolean;
  triggered: boolean;
  respawnAt: number | null;
}

export const INITIAL_PRESIDENT_BMW: PresidentBmwState = {
  spawned: false,
  triggered: false,
  respawnAt: null,
};

/** Whether the President's BMW should spawn now at the HKU Main Building forecourt. */
export function shouldSpawnPresidentBmw(state: PresidentBmwState, minutes: number): boolean {
  if (state.spawned) return false;
  // a new chapter can set the clock back to before the car was lost, and the wait ends there
  return state.respawnAt === null || minutes >= state.respawnAt || minutes < state.respawnAt - PRESIDENT_BMW_COOLDOWN;
}

/** State immediately after spawning a fresh President's BMW. */
export function onPresidentBmwSpawned(): PresidentBmwState {
  return { spawned: true, triggered: false, respawnAt: null };
}

/**
 * First-board handler per spawn: immediately triggers Typhoon Signal 8 without lowering T9/T10.
 * Subsequent boards of the same spawn leave heat untouched.
 */
export function onPresidentBmwBoarded(
  state: PresidentBmwState,
  currentHeatPoints: number,
): { state: PresidentBmwState; nextPoints: number | null } {
  if (state.triggered) return { state, nextPoints: null };
  return {
    state: { ...state, triggered: true },
    nextPoints: Math.max(currentHeatPoints, pointsFor(8)),
  };
}

/** State immediately after the active President's BMW is destroyed, starting the 2-hour cooldown. */
export function onPresidentBmwDestroyed(state: PresidentBmwState, minutes: number): PresidentBmwState {
  return {
    spawned: false,
    triggered: state.triggered,
    respawnAt: minutes + PRESIDENT_BMW_COOLDOWN,
  };
}

const HKU_PLACES = new Set([
  'main',
  'hhy',
  'museum',
  'library',
  'street',
  'lily',
  'centennial',
  'eliot',
  'may',
  'meng-wah',
  'lodge',
  'tang',
  'run-run',
  'runme',
  'shaw',
  'starr',
  'lady-ho-tung',
  'inno',
  'chow-yei-ching',
  'simon-lee',
  'haking-wong',
  'inno-two',
  'james-lee',
]);

/** Whether world coordinates `(x, y, z)` with nearest `placeId` lie within HKU campus premises. */
export function isOnHkuPremise(x: number, y: number, z: number, placeId: string | null): boolean {
  if (placeId) return HKU_PLACES.has(placeId);
  return y >= 46 && x >= -265 && x <= 145 && z >= -74 && z <= 152;
}
