/**
 * The large map over the running game. On a keyboard or a pad the world carries on, so you can walk or drive by the map.
 * Opened by a tap, the world waits, because the map covers the keys you would need to defend yourself.
 */
import type { Phase } from '../../state/flow-machine';
import { Atlas, Transit, world } from '../../state/observable-traits';
import type { Intent } from './input-adapter';

export function closeAtlas(): boolean {
  if (!world.get(Atlas)?.open) return false;
  world.set(Atlas, { open: false, waits: false });
  return true;
}

/** Acts on the map keys, and takes from the intent what must not reach a game behind a map. True if the world waits. */
export function atlas(mode: Phase, intent: Intent): boolean {
  if (mode !== 'playing' || world.get(Transit)?.open) {
    closeAtlas();
    return false;
  }
  if (intent.pressed.chart) {
    if (!closeAtlas()) world.set(Atlas, { open: true, waits: false });
  } else if (intent.pressed.map && closeAtlas()) intent.pressed.map = false;
  const at = world.get(Atlas);
  if (!at?.open) return false;
  // looking at a map is not aiming
  intent.lookX = intent.lookY = 0;
  intent.held.fire = intent.held.aim = intent.pressed.fire = false;
  return at.waits;
}
