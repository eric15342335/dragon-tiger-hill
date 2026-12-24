import { expect, it } from 'vitest';

import { PaperChase } from '../../src/game/paper-chase';

it('waits beside a missed plan and closes the print edition without a delivery', () => {
  const race = new PaperChase();
  for (let i = 0; i < 1200; i++) race.advance(1 / 30, 0, 0);
  expect(race.index).toBe(0);
  expect(race.x).toBe(race.target.x);
  expect(race.seconds).toBe(0);
});
it('collects three drawings before Dot and stops the timer on delivery', () => {
  const race = new PaperChase();
  for (let i = 0; i < 1200; i++) race.advance(1 / 30, race.target.z - race.z, 0);
  expect(race.index).toBe(4);
  expect(race.seconds).toBeGreaterThan(0);
  expect(race.done).toBe(true);
});
