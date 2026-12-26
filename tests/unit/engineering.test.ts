import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { clearOfStory } from '../../src/logic/shops';
import { buildEngineering, engineeringSites } from '../../src/world/buildings/engineering';
import { boxes } from '../../src/world/colliders';
import { placeAt } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
const scene = new GeometryBuilder();
beforeAll(() => buildEngineering(scene));

it('passes Haking Wong, Lee Hall and Chow Yei Ching in order walking west from A2', () => {
  const ordered = engineeringSites.toSorted((a, b) => b.x - a.x);
  expect(ordered.map((site) => site.name)).toEqual([
    'Haking Wong Building',
    'Simon K.Y. Lee Hall',
    'Chow Yei Ching Building',
  ]);
  for (const site of ordered) {
    expect(placeAt(site.x, site.z - 10)?.name).toBe(site.name);
    expect(boxes.some((b) => b.x === site.x && b.hy > 6 && b.z > 23.5)).toBe(true);
  }
});
it('carries a continuous upper and lower walk past all three front doors', () => {
  const approach = boxes.filter((b) => b.x === -60 && b.hx >= 2);
  for (let z = -25; z <= 7; z++)
    expect(approach.some((b) => Math.abs(z - b.z) < b.hz && Math.abs(b.y + b.hy - 56.02) < 0.01)).toBe(true);
  for (let x = -151; x <= -60; x += 0.5) {
    const sections = boxes.filter((b) => Math.abs(x - b.x) < b.hx && Math.abs(20 - b.z) < b.hz && b.ry === 0);
    for (const y of [56.07, 59.6]) {
      expect(sections.some((b) => Math.abs(b.y + b.hy - y) < 0.01)).toBe(true);
      expect(sections.some((b) => Math.abs(b.y - y - 1) < b.hy + 0.86)).toBe(false);
    }
  }
  for (const [, mesh] of scene.drawn())
    for (let i = 0; i < mesh.p.length; i += 3) {
      if (!clearOfStory(mesh.p[i], mesh.p[i + 2])) throw new Error('University Street obstructs a checkpoint');
    }
});
