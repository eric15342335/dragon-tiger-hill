import { expect, it } from 'vitest';

import { cover } from '../../src/logic/shelter';
import { lampOutline, skyMask } from '../../src/world/atmosphere/occlusion';

it('clips the pool on the wall side only and integrates the same obstruction into the sky', () => {
  const c = cover(-10, -10, 20, 20, 0.5);
  expect(skyMask(c, 0, 0, 0)).toBe(0);
  for (let i = 0; i < c.deep; i++) c.top[i * c.wide + 26] = 12;
  const outline = lampOutline(c, 0, 7, 0, 8);
  expect(outline[0][0]).toBe(3);
  expect(outline[outline.length / 2][0]).toBe(-8);
  expect(skyMask(c, 0, 0, 0)).toBeGreaterThan(0.1);
  expect(skyMask(c, 0, 15, 0)).toBe(0);
});
it('keeps pools below a level flyover but still shades the road from the sky', () => {
  const c = cover(-10, -10, 20, 20, 0.5);
  c.top.fill(13);
  expect(lampOutline(c, 0, 7, 0, 8)[0][0]).toBe(8);
  expect(skyMask(c, 0, 0, 0)).toBeGreaterThan(0.9);
});
