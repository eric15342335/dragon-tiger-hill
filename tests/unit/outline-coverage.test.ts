import { expect, it } from 'vitest';

import { coverage, type Model } from '../../scripts/lib/outline-match';
import { areaInside, measure, type Outline } from '../../scripts/lib/outlines';

const rect = (left: number, top: number, w: number, d: number) => [
  { x: left, z: top },
  { x: left + w, z: top },
  { x: left + w, z: top + d },
  { x: left, z: top + d },
];
const model: Model = { x: 0, z: 0, w: 10, d: 6, ry: 0, source: 'city' };
function surveyed(id: string, x = 0, z = 0, w = 10, d = 6): Outline {
  const rings = [rect(x - w / 2, z - d / 2, w, d)];
  return { id, name: '', kind: 'Tower', base: null, top: null, storeys: null, rings, ...measure(rings) };
}

it('keeps a long crossing with every corner outside and ignores mere edge contact', () => {
  const box = { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
  expect(areaInside([rect(-20, -1, 40, 2)], box)).toBeCloseTo(20);
  expect(areaInside([rect(5, -1, 1, 2)], box)).toBe(0);
});

it('subtracts a courtyard regardless of winding and does not place a tower inside it', () => {
  const outside = rect(0, 0, 10, 10),
    hole = rect(1, 1, 2, 2);
  const { area, x, z } = measure([outside, hole]);
  expect(area).toBe(96);
  expect(x).toBeCloseTo((500 - 8) / 96);
  expect(x).toBe(z);
  expect(measure([outside, hole.toReversed()])).toEqual({ area, x, z });
  expect(areaInside([outside, hole], { minX: 1, maxX: 3, minZ: 1, maxZ: 3 })).toBe(0);
});

it('preserves a known building identity even after a bad move, with measured displacement', () => {
  const rows = coverage([surveyed('A', 3, 4), surveyed('B')], [{ ...model, surveyId: 'A' }]);
  expect(rows[0]).toMatchObject({ status: 'identified', distance: 5 });
  expect(rows[1].status).toBe('missing');
});

it('uses rotated geometry and assigns each anonymous model to at most one outline', () => {
  const rows = coverage(
    [surveyed('A', 1, 0, 6, 10), surveyed('B', 0, 0, 6, 10), surveyed('C', 50)],
    [{ ...model, ry: Math.PI / 2 }],
  );
  expect(rows.map((r) => r.status)).toEqual(['missing', 'proxy', 'missing']);
  expect(rows[1].iou).toBeCloseTo(1);
  expect(rows[0].reason).toContain('already assigned to outline B');
  expect(rows[1].reason).toContain('no survey identifier');
  expect(rows[2].reason).toContain('No anonymous building overlaps');
});

it('does not promote a partial overlap or replace a recorded omission with an unrelated block', () => {
  const rows = coverage([surveyed('A', 7), surveyed('B')], [model], new Map([['B', 'Keeps the stairs open']]));
  expect(rows.map((r) => r.status)).toEqual(['missing', 'missing']);
  expect(rows[0].reason).toContain('below 0.25');
  expect(rows[1].reason).toBe('Keeps the stairs open');
});

it('rejects duplicate source tags instead of inflating coverage', () => {
  const tower = { ...model, surveyId: 'A' };
  expect(() => coverage([surveyed('A')], [tower, tower])).toThrow('A');
});
