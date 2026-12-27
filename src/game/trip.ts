/** The picture swims while a pill from the clinic lasts. The interface over it stays level. */
import { tripStrength } from '../logic/trip';
import { phase } from '../state/flow-machine';
import { useStore } from '../state/settings';
import type { Game } from './game';

export function swim(game: Game) {
  const canvas = game.gfx.renderer.domElement;
  game.onDisplay(() => {
    const elapsed = game.played - game.tripStarted;
    const strength = phase() === 'playing' ? tripStrength(elapsed, game.trip) : 0;
    if (strength > 0) {
      canvas.className = useStore.getState().settings.shake ? 'trip swim' : 'trip';
      canvas.style.setProperty('--trip', String(strength));
      canvas.style.animationDelay = `${-elapsed}s`;
    } else if (canvas.className) {
      canvas.className = '';
      canvas.style.removeProperty('--trip');
      canvas.style.animationDelay = '';
    }
  });
}
