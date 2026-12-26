import { expect, it } from 'vitest';

import guns from '../../src/assets/guns.json';
import { unpack } from '../../src/core/geometry/baked';

it.each(Object.entries(guns))('draws the %s with distinct matte and metal surfaces in one mesh', (_, packed) => {
  const body = unpack(packed);
  const finish = body.getAttribute('aux');
  const colour = body.getAttribute('color');
  const used = new Set(body.index?.array);
  let matte = false,
    metal = false;
  for (const i of used) {
    matte ||= finish.getX(i) > 0.5 && finish.getY(i) < 0.1;
    metal ||= finish.getX(i) < 0.5 && finish.getY(i) > 0.5;
  }
  expect(matte && metal).toBe(true);
  expect(colour.array.every((v) => v > 0 && v <= 1)).toBe(true);
  expect(body.groups).toHaveLength(0);
});
