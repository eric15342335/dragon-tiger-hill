/** A flash lasts a second on the screen. Each person caught in it needs five seconds to recover. */
import { smooth } from './math';

export interface FlashTarget {
  stunned?: boolean;
}

export class Flashbang {
  private left = 0;
  private readonly recovering = new Map<FlashTarget, number>();

  burst() {
    this.left = 1;
  }
  /** A quick rise, half a second of solid white and a slower return to the street. */
  get opacity() {
    return smooth(1, 0.9, this.left) * smooth(0, 0.4, this.left);
  }
  stun(target: FlashTarget) {
    target.stunned = true;
    this.recovering.set(target, 5);
  }
  update(dt: number) {
    this.left = Math.max(0, this.left - dt);
    for (const [target, left] of this.recovering) {
      // Ignore the rounding error after 150 steps of 1/30 second.
      if (left - dt > 1e-9) this.recovering.set(target, left - dt);
      else {
        target.stunned = false;
        this.recovering.delete(target);
      }
    }
  }
  clear() {
    this.left = 0;
    for (const target of this.recovering.keys()) target.stunned = false;
    this.recovering.clear();
  }
}
