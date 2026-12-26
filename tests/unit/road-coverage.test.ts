import { expect, it } from 'vitest';

import { compareWay, type Trace } from '../../scripts/lib/road-coverage';

const bounds = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
const game: Trace = {
  kind: 'road',
  name: 'Water Street',
  zh: '水街',
  points: [
    { x: 0, z: -50 },
    { x: 0, z: 50 },
  ],
  tolerance: 3,
};
const name = { highway: 'primary', 'name:en': 'Water Street' };
function inspect(line: number[][], tags: Record<string, string> = name, traces = [game]) {
  return compareWay(
    line.map(([x, z]) => ({ x, z })),
    tags,
    traces,
    bounds,
  );
}
it('clips both ends and preserves a way passing through the map with no vertex inside', () => {
  expect(
    inspect([
      [0, 100],
      [0, -100],
    ]),
  ).toMatchObject({ status: 'covered', length: 100, matched: 100 });
  expect(
    inspect([
      [51, -10],
      [51, 15],
    ]),
  ).toBeNull();
  expect(
    inspect([
      [50, 51],
      [50, 50],
    ]),
  ).toBeNull();
});

it('does not bridge an off-map detour or count its distance', () => {
  expect(
    inspect([
      [0, 40],
      [0, 60],
      [30, 60],
      [30, 40],
    ]),
  ).toMatchObject({ status: 'partial', length: 20, matched: 10 });
});
it('detects bends lost to straightening even when the two ends match', () => {
  expect(
    inspect([
      [0, -50],
      [0, -35],
      [12, 0],
      [0, 35],
      [0, 50],
    ]),
  ).toMatchObject({ status: 'partial', maxOffset: 12, reason: 'interior deviation' });
});
it('a different street, sidewalk, elevated deck or perpendicular alignment does not cover a street', () => {
  const line = [
    [0, -25],
    [0, 25],
  ];
  expect(inspect(line, { highway: 'primary', name: 'Third Street' })).toMatchObject({ status: 'missing', matched: 0 });
  expect(inspect(line, { highway: 'footway', footway: 'sidewalk' })).toMatchObject({ status: 'missing', matched: 0 });
  expect(inspect(line, { ...name, bridge: 'yes' })).toMatchObject({ status: 'missing', matched: 0 });
  expect(
    inspect([
      [-1, 0],
      [1, 0],
    ]),
  ).toMatchObject({ status: 'missing', matched: 0 });
});
it('matches a bilingual name and reports a shifted alignment even with uneven sample spacing', () => {
  expect(
    inspect(
      [
        [2, -30],
        [2, -29],
        [2, 30],
      ],
      { highway: 'tertiary', name: '水街 Water Street' },
    ),
  ).toMatchObject({ status: 'covered', length: 60, meanOffset: 2 });
  expect(
    inspect([
      [9, -30],
      [9, 30],
    ]),
  ).toMatchObject({ status: 'missing', meanOffset: 9, reason: 'alignment displaced' });
});
it('recognises a separate crossing but gives no credit for an unmodelled staircase there', () => {
  const cross: Trace = { kind: 'crossing', points: game.points, tolerance: 1 };
  const line = [
    [0, -3],
    [0, 3],
  ];
  expect(inspect(line, { highway: 'footway', footway: 'crossing' }, [cross])).toMatchObject({ status: 'covered' });
  expect(inspect(line, { highway: 'steps' }, [cross])).toMatchObject({ status: 'missing' });
});
it('does not extend the end of a street by the width of its carriageway', () => {
  const short = {
    ...game,
    points: [
      { x: 0, z: 0 },
      { x: 0, z: 8 },
    ],
    tolerance: 10,
  };
  expect(
    inspect(
      [
        [0, 9],
        [0, 11],
      ],
      name,
      [short],
    ),
  ).toMatchObject({ status: 'missing', matched: 0, gap: { rejectedBy: ['beyond end'] } });
});

it('explains name and level conflicts even when the plan traces coincide', () => {
  const path = [
    [0, -8],
    [0, 8],
  ];
  expect(inspect(path, { highway: 'service' })).toMatchObject({
    status: 'missing',
    matched: 0,
    reason: 'unnamed road has no unnamed game alignment',
    gap: { nearest: 'Water Street', distance: 0, rejectedBy: ['name'] },
  });
  expect(inspect(path, { ...name, bridge: 'yes' })).toMatchObject({
    status: 'missing',
    reason: 'different level',
    gap: { level: 'raised', nearestLevel: 'ground', distance: 0, rejectedBy: ['level'] },
  });
  expect(inspect(path, { highway: 'steps' })).toMatchObject({
    status: 'missing',
    reason: 'no alignment of this type',
    gap: undefined,
  });
});

it('reports the first failed sample, even when only heading fails and another sample is farther away', () => {
  expect(
    inspect([
      [2, -10],
      [2, 0],
      [1, 0],
    ]),
  ).toMatchObject({
    status: 'partial',
    gap: { at: { x: 2, z: 0 }, distance: 2, rejectedBy: ['heading'] },
  });
  expect(
    inspect([
      [0, -10],
      [0, 10],
    ])?.gap,
  ).toBeUndefined();
});
