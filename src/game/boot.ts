/** Starts loading as soon as the module runs, so React only has to read the result. */
import { bind } from 'cuelume';

import { directions, onRoad } from '../actors/vehicles/road-network';
import { TRAM_STOPS, tramPlatform } from '../actors/vehicles/tram-stops';
import { castWorld, collisionMesh } from '../core/physics';
import { m } from '../i18n';
import { isLocalTest } from '../logic/local-test';
import { clamp, wrapPi } from '../logic/math';
import { flow, phase } from '../state/flow-machine';
import { Boot, world } from '../state/observable-traits';
import { useStore } from '../state/settings';
import { closed, CLOSURES, EDGE, groundY } from '../world/layout';
import { Game } from './game';
import { bindLocalTestKeys, ensureLocalTestCash } from './local-test';
import { keep } from './offline';
import { watch } from './release';
import { follow, listen } from './report';
import { resume } from './resume';
import { swim } from './trip';

/** The street graph, for the bot that plays the story in the tests. */
const streets = {
  directions,
  onRoad,
  wrapPi,
  clamp,
  CLOSURES,
  closed,
  EDGE,
  groundY,
  castWorld,
  TRAM_STOPS,
  tramPlatform,
};
export type Streets = typeof streets;

export async function boot(stage: HTMLElement): Promise<Game> {
  listen();
  bind();
  const query = new URLSearchParams(location.search);
  const game = await Game.create(stage, useStore.getState().settings.tier, query.has('webgl'), (label, amount) => {
    world.set(Boot, { label, amount });
    // the navigation bake reads the collision shapes before the navigation mesh exists
    if (query.has('e2e') && label === m.load_people)
      Object.assign(window, { collision: collisionMesh, cast: castWorld });
  });
  ensureLocalTestCash();
  follow(game);
  swim(game);
  flow.send({ type: 'READY' });
  // kept for the next try if the graphics chip was lost on the way
  if (phase() !== 'lost') resume(game);
  if (isLocalTest()) bindLocalTestKeys(game);
  void keep();
  watch(game);
  if (query.has('e2e')) Object.assign(window, { game, flow, streets });
  else game.loop();
  return game;
}
