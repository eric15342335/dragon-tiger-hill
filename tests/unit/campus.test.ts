import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { buildCampus, SPOTS } from '../../src/world/buildings/campus';
import { GALLERY, GRAND_STAIR, MAIN, STOREY, TILE } from '../../src/world/buildings/main-levels';
import { LIBRARY, READING_ROOM } from '../../src/world/buildings/main-library';
import { boxes, tri } from '../../src/world/colliders';
import { PLACES, roadsNear } from '../../src/world/layout';

// Survey the generated solids without a browser canvas or GPU.
vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(() => {
  buildCampus(new GeometryBuilder());
});

const solidAt = (x: number, y: number, z: number) =>
  boxes.some((b) => {
    const [dx, dz] = [x - b.x, z - b.z];
    const [c, s] = [Math.cos(b.ry), Math.sin(b.ry)];
    return Math.abs(dx * c - dz * s) < b.hx && Math.abs(y - b.y) < b.hy && Math.abs(dz * c + dx * s) < b.hz;
  });

it('puts the actual campus buildings at their map pins', () => {
  for (const id of ['hhy', 'library', 'museum']) {
    const p = PLACES.find((place) => place.id === id);
    if (!p) throw new Error(id);
    expect(
      boxes.some((b) => b.x === p.x && b.z === p.z && b.hy >= 2 && b.hx > 4),
      id,
    ).toBe(true);
  }
  expect(SPOTS.museum.z).toBeGreaterThan(0);
});

it('raises Loke Yew Hall above the lobby while leaving room for the two side aisles', () => {
  const landing = boxes.find(
    (b) => b.x === MAIN.x && Math.abs(b.z - b.hz - (MAIN.z - GRAND_STAIR.end)) < 1e-7 && b.hx > 2,
  );
  if (!landing) throw new Error('No raised hall landing');
  expect(landing.y + landing.hy).toBeCloseTo(GALLERY, 8);
  const top = tri.v.find(
    (_value, i) =>
      i % 3 === 1 && Math.abs(tri.v[i - 1] - 98) < 3 && Math.abs(tri.v[i + 1] - (landing.z - landing.hz)) < 1e-8,
  );
  expect(top).toBeCloseTo(landing.y + landing.hy, 10);
  for (const x of [94, 102]) expect(solidAt(x, 56, -19)).toBe(false);
});

it('joins the front stair landing to the hall, east side entrance and four courts on 1/F', () => {
  const floor = SPOTS.courtyard.y;
  expect(floor - SPOTS.forecourt.y).toBeGreaterThan(4);
  const clear = (x: number, z: number) => {
    expect(solidAt(x, floor - 0.04, z), 'unsupported floor at ' + x + ',' + z).toBe(true);
    for (const up of [0.1, 1.7]) expect(solidAt(x, floor + up, z), 'blocked at ' + x + ',' + z).toBe(false);
  };
  clear(SPOTS.courtyard.x, SPOTS.courtyard.z);
  clear(SPOTS.courtyard.x + 1.5, SPOTS.courtyard.z - 1.7);
  for (let z = -17; z <= 17.75; z += 0.25) clear(98, z);
  // Four risers onto the dais.
  for (let i = 0; i < 4; i++) {
    const z = 18.1 + i * 0.36;
    expect(solidAt(98, floor + 0.22 * (i + 1) - 0.05, z)).toBe(true);
    expect(solidAt(98, floor + 0.22 * (i + 1) + 0.05, z)).toBe(false);
  }
  for (let x = 79; x <= 117; x += 0.4) clear(x, -16);
  for (const x of [79, 117]) for (const z of [-9, 15]) clear(x, z);
  for (let x = 98; x <= 139; x += 0.4) clear(x, -1);
});

it('keeps the Centennial glass wall solid all the way to both end columns', () => {
  for (const x of [-276, -213, -150]) expect(solidAt(x, 59, 68)).toBe(true);
});

it('joins the library, Knowles and K.K. Leung terraces to the driveway with walkable stair ramps', () => {
  for (const [x, y, z] of [
    [92, 57.07, 56],
    [144, 59.07, 59],
    [178, 59.07, 59],
  ]) {
    const landing = boxes.find((b) => Math.abs(b.x - x) < b.hx && b.z - b.hz === z);
    if (!landing) throw new Error('Missing landing');
    expect(landing.y + landing.hy).toBeCloseTo(y);
    // the ramp runs half a tread ahead of the noses, from the driveway up to the landing
    const corner = (h: number, along: number) =>
      tri.v.some(
        (v, i) =>
          i % 3 === 0 &&
          Math.abs(v - x - 5) < 1e-6 &&
          Math.abs(tri.v[i + 1] - h) < 1e-6 &&
          Math.abs(tri.v[i + 2] - along) < 0.02,
      );
    const half = (z - 48) / Math.round((y - 55.07) / 0.17) / 2;
    expect(corner(55.07, 48 - half)).toBe(true);
    expect(corner(y, z)).toBe(true);
  }
});

it('ends the museum paving at the foot of the T.T. Tsui entrance stairs', () => {
  const slabs = boxes.filter((b) => b.hx >= 6 && Math.abs(b.y + b.hy - 55.07) < 1e-6);
  const paved = (x: number, z: number) => slabs.some((b) => Math.abs(x - b.x) <= b.hx && Math.abs(z - b.z) <= b.hz);
  expect(paved(SPOTS.museum.x, SPOTS.museum.z)).toBe(true);
  for (const x of [222, 226, 230]) {
    expect(paved(x, 0)).toBe(true);
    expect(paved(x, 3.8)).toBe(false);
  }
});

it('is stone all the way up under the hall stairs, and no higher than their ramp', () => {
  const landing = boxes.find(
    (b) => b.x === MAIN.x && Math.abs(b.z - b.hz - (MAIN.z - GRAND_STAIR.end)) < 1e-7 && b.hx > 2,
  );
  if (!landing) throw new Error('No raised hall landing');
  const [foot, head] = [MAIN.z - GRAND_STAIR.start, landing.z - landing.hz];
  const halfTread = (head - foot) / Math.round(STOREY / 0.17) / 2;
  for (const z of [-22, -20, -18]) {
    const ramp = MAIN.y + TILE + (STOREY * (z - foot + halfTread)) / (head - foot);
    for (const x of [96, 100]) {
      expect(solidAt(x, ramp - 0.25, z), `under ${z}`).toBe(true);
      expect(solidAt(x, ramp + 0.02, z), `over ${z}`).toBe(false);
    }
  }
  // and the panelled sides of the stair well above, which the camera must not get into
  for (const x of [95.52, 100.48]) expect(solidAt(x, 61, -20)).toBe(true);
});

it('joins the library entrances to the G/F Think Tank and 2/F lounge', () => {
  const { x, y, z } = LIBRARY;
  const threshold = (dx: number, dy: number, dz: number) => {
    const label = [dx, dy, dz].join(',');
    expect(solidAt(x + dx, y + dy - 0.04, z + dz), 'floor at ' + label).toBe(true);
    for (const up of [0.12, 1.7]) expect(solidAt(x + dx, y + dy + up, z + dz), 'open at ' + label).toBe(false);
  };
  for (let along = -19.93; along < 3; along += 0.25) threshold(0, 0, along);
  for (let along = -30.93; along < 7; along += 0.25) threshold(along, READING_ROOM, 2);
  for (const side of [-1, 1]) {
    for (let along = 2; along < 14; along += 0.25) threshold(side * 4, 0, along);
    expect(solidAt(x + side * 5, y + 1.5, z - 13.5)).toBe(true);
    expect(solidAt(x - 22.86, y + READING_ROOM + 1.5, z + 2 + side * 6)).toBe(true);
  }
  // The stairwell must stay open through 1/F and 2/F.
  for (let i = 0; i < 16; i++) {
    const h = (READING_ROOM * (i + 0.5)) / 16;
    expect(solidAt(x + 14, y + h + 1.65, z - 10 + i + 0.5)).toBe(false);
  }
});

it('carries the C1 bridge above the full width of Pok Fu Lam Road with bus clearance', () => {
  const dir = -0.23;
  let roadSamples = 0;
  for (let along = 0.3; along < 43; along += 0.33) {
    for (const across of [-4.1, -2.8, -1.5]) {
      const x = -195 + Math.cos(dir) * across + Math.sin(dir) * along;
      const z = -60 - Math.sin(dir) * across + Math.cos(dir) * along;
      expect(solidAt(x, 54.33, z), 'unsupported deck at ' + along).toBe(true);
      for (const h of [54.55, 56.15]) expect(solidAt(x, h, z), 'obstruction at ' + along).toBe(false);
      const street = roadsNear(x, z, 10).find((r) => r.road.id === 'PFL');
      if (!street || street.d > street.road.hw) continue;
      roadSamples++;
      for (let up = 0.4; up < 4.8; up += 0.25) expect(solidAt(x, street.y + up, z)).toBe(false);
      expect(54.35 - 0.58 - street.y).toBeGreaterThan(4.8);
    }
  }
  expect(roadSamples).toBeGreaterThan(60);
});

it('joins the top museum floor to the tower without blocking the covered passage', () => {
  const floor = 63.25;
  const clear = (x: number, z: number) => {
    expect(solidAt(x, floor - 0.03, z)).toBe(true);
    for (const y of [floor + 0.2, floor + 1.8]) expect(solidAt(x, y, z), 'obstruction at ' + x + ',' + z).toBe(false);
  };
  for (let x = 215.7; x < 220.4; x += 0.2) clear(x, 3.5);
  for (let z = 3.5; z < 7.7; z += 0.2) clear(215.7, z);
});
