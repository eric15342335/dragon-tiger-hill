import { clamp, damp } from '../logic/math';

// University Street between the covered walk and the lamp posts. +X is forward, +Z is screen right.
const SHEETS = [
  [-144, 41.6],
  [-81, 46.2],
  [-19, 41.8],
  [31, 45],
];

export class PaperChase {
  x = -187;
  z = 44;
  seconds = 36;
  elapsed = 0;
  index = 0;
  speed = 0;
  sideways = 0;
  get done() {
    return this.index === SHEETS.length || this.seconds <= 0;
  }
  get target() {
    const [x, z] = SHEETS[Math.min(this.index, SHEETS.length - 1)];
    return { x, z: z + (this.index < 3 ? 0.32 * Math.sin(this.elapsed * 2.4) : 0) };
  }
  advance(dt: number, steer: number, pace: number) {
    if (this.done) return;
    this.elapsed += dt;
    this.seconds = Math.max(0, this.seconds - dt);
    if (this.done) return;
    const goal = this.target;
    // The ox waits by a missed page so a late turn can still save the story.
    const previous = this.z;
    this.z = clamp(this.z + dt * clamp(steer, -1, 1) * 4.8, 41.3, 46.6);
    this.sideways = damp(this.sideways, (this.z - previous) / Math.max(dt, 0.001), 9, dt);
    this.speed = damp(this.speed, 7.4 + clamp(pace, -1, 1) * 2.6, 4, dt);
    if (this.x + dt * this.speed >= goal.x) {
      this.x = goal.x;
      if (Math.abs(this.z - goal.z) < 1.05) this.index += 1;
      else this.speed = 0;
    } else this.x += dt * this.speed;
  }
}
