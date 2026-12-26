import { expect, it, vi } from 'vitest';

import { COURSES } from '../../src/game/story';
import { BUSINESSES } from '../../src/systems/economy/businesses';
import { groundY, roadsNear, verge } from '../../src/world/layout';

vi.mock('../../src/i18n', () => ({ m: {}, blank: () => '' }));
vi.mock('../../src/state/purse', () => ({}));
vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: vi.fn<() => void>() }));

it.each(BUSINESSES)('keeps the counter of $en on the pavement, facing the road', ({ x, y, z, ry }) => {
  const roads = roadsNear(x, z, 12);
  const street = roads.find((n) => n.d <= verge(n.road));
  expect(street).toBeDefined();
  for (const n of roads) expect(n.d).toBeGreaterThan(n.road.hw + 0.5);
  expect(Math.abs(groundY(x, z) - y)).toBeLessThan(0.5);
  const ahead = roadsNear(x + Math.sin(ry), z + Math.cos(ry), 12).find((n) => n.road === street?.road);
  expect(ahead?.d).toBeLessThan((street?.d ?? 0) - 0.9);
});

it('hangs the rings of the delivery round over the carriageway', () => {
  for (const [x, , z] of COURSES['drops']) expect(roadsNear(x, z, 12).some((n) => n.d < n.road.hw)).toBe(true);
});
