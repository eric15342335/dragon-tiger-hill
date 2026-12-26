import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { buildCampus, SPOTS } from '../../src/world/buildings/campus';
import { GALLERY, GRAND_STAIR, MAIN, MAIN_PLAN, MUSEUM, STOREY, TILE } from '../../src/world/buildings/main-levels';
import { LIBRARY, LIBRARY_PLAN, READING_ROOM } from '../../src/world/buildings/main-library';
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
    // Adjacent slabs share a closed edge. Rotation by π introduces machine round-off at the seam.
    return (
      Math.abs(dx * c - dz * s) <= b.hx + 1e-12 &&
      Math.abs(y - b.y) <= b.hy &&
      Math.abs(dz * c + dx * s) <= b.hz + 1e-12
    );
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
  expect(SPOTS.museum.z).toBeGreaterThan(MAIN.z + 31 * MAIN_PLAN);
  expect(SPOTS.museum.z).toBeLessThan(MUSEUM.z);
});

it('keeps both Main entrance stairs within the walking mesh slope limit', () => {
  const { v, i } = tri;
  const stairs = new Set<string>();
  for (let k = 0; k < i.length; k += 3) {
    const a = i[k] * 3,
      b = i[k + 1] * 3,
      c = i[k + 2] * 3;
    if (Math.abs(v[a + 1] - MAIN.y - TILE) > 1e-6 || Math.abs(v[c + 1] - GALLERY) > 1e-6) continue;
    if (Math.abs(v[b + 1] - v[a + 1]) > 1e-6) continue;
    const dx = v[c] - v[b],
      dz = v[c + 2] - v[b + 2];
    // First triangle of a ramp has a horizontal bottom edge and one long side.
    const run = Math.hypot(dx, dz);
    const flight = Math.abs(dx) > Math.abs(dz) ? 'East Wing' : 'lobby';
    expect((Math.atan2(STOREY, run) * 180) / Math.PI, flight).toBeLessThan(40);
    stairs.add(flight);
  }
  expect(stairs).toEqual(new Set(['East Wing', 'lobby']));
});

it('raises Loke Yew Hall above the lobby while leaving room for the two side aisles', () => {
  const landing = boxes.find(
    (b) =>
      Math.abs(b.x - MAIN.x) < 1e-12 &&
      Math.abs(b.z - b.hz - (MAIN.z - GRAND_STAIR.end * MAIN_PLAN)) < 1e-7 &&
      b.hx > 2,
  );
  if (!landing) throw new Error('No raised hall landing');
  expect(landing.y + landing.hy).toBeCloseTo(GALLERY, 8);
  const top = tri.v.find(
    (_value, i) =>
      i % 3 === 1 && Math.abs(tri.v[i - 1] - MAIN.x) < 3 && Math.abs(tri.v[i + 1] - (landing.z - landing.hz)) < 1e-8,
  );
  expect(top).toBeCloseTo(landing.y + landing.hy, 10);
  for (const side of [-1, 1])
    expect(solidAt(MAIN.x + side * 4 * MAIN_PLAN, MAIN.y + 1, MAIN.z + 9 * MAIN_PLAN)).toBe(false);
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
  const walk = (x: number, z: number) => clear(MAIN.x + x * MAIN_PLAN, MAIN.z + z * MAIN_PLAN);
  for (let z = 11; z <= 45.75; z += 0.25) walk(0, z);
  // Four risers onto the dais.
  for (let i = 0; i < 4; i++) {
    const z = MAIN.z + (46.1 + i * 0.36) * MAIN_PLAN;
    expect(solidAt(MAIN.x, floor + 0.22 * (i + 1) - 0.05, z)).toBe(true);
    expect(solidAt(MAIN.x, floor + 0.22 * (i + 1) + 0.05, z)).toBe(false);
  }
  for (let x = -19; x <= 19; x += 0.4) walk(x, 12);
  for (const x of [-19, 19]) for (const z of [19, 43]) walk(x, z);
  for (let x = 0; x <= 41; x += 0.4) walk(x, 27);
});

it('puts the three Centennial towers around the podium with Shaw spanning the C1 approach', () => {
  for (const [x, z] of [
    [-207.5, -9],
    [-193.64, 22.61],
    [-248.91, 17.49],
  ]) {
    expect(boxes.some((b) => Math.abs(b.x - x) < 0.2 && Math.abs(b.z - z) < 0.2 && b.hy > 15)).toBe(true);
  }
  const { liftRoof, farm } = SPOTS;
  expect(solidAt(liftRoof.x, liftRoof.y - 0.04, liftRoof.z)).toBe(true);
  expect(solidAt(farm.x, farm.y - 0.04, farm.z)).toBe(true);
  // The centreline of the C1 bridge under Shaw, 2.8m left of the station origin.
  for (let d = 39; d <= 66; d += 0.5) {
    const x = -195 - 2.8 * Math.cos(0.23) - Math.sin(0.23) * d;
    const z = -60 - 2.8 * Math.sin(0.23) + Math.cos(0.23) * d;
    expect(solidAt(x, 57.3, z)).toBe(false);
  }
});

it('keeps the Centennial glass wall solid all the way to both end columns', () => {
  for (const x of [-276, -213, -156]) expect(solidAt(x, 59, 18)).toBe(true);
});

it('provides two covered street entrances per Centennial tower and an open approach to the lift', () => {
  for (const x of [-249, -213, -193.64]) {
    for (const floor of [56.07, 59.3]) {
      expect(solidAt(x, floor - 0.04, 11.8)).toBe(true);
      for (const height of [0.2, 1.8]) {
        expect(solidAt(x, floor + height, 11.8)).toBe(false);
        expect(solidAt(x, floor + height, 12.31)).toBe(true);
      }
      expect(solidAt(x, floor + 2.9, 11.8)).toBe(true);
    }
  }
  for (let z = 6.7; z < 10.3; z += 0.1) {
    expect(solidAt(-204, 56.03, z)).toBe(true);
    expect(solidAt(-204, 57.92, z)).toBe(false);
  }
});

it('joins the library, Knowles and K.K. Leung terraces to the driveway with walkable stair ramps', () => {
  for (const [x, y, z, toe] of [
    [LIBRARY.x, LIBRARY.y, -3.4, -10],
    [39, 59.07, 0, -10],
    [75, 59.07, 8, -2],
  ]) {
    const landing = boxes.find((b) => Math.abs(b.x - x) < b.hx && Math.abs(b.z - b.hz - z) < 1e-6);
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
    const half = (z - toe) / Math.round((y - 55.07) / 0.17) / 2;
    expect(corner(55.07, toe - half)).toBe(true);
    expect(corner(y, z)).toBe(true);
  }
});

it('ends the museum paving at the foot of the T.T. Tsui entrance stairs', () => {
  const slabs = boxes.filter((b) => b.hx >= 6 && Math.abs(b.y + b.hy - 55.07) < 1e-6);
  const paved = (x: number, z: number) => slabs.some((b) => Math.abs(x - b.x) <= b.hx && Math.abs(z - b.z) <= b.hz);
  expect(paved(SPOTS.museum.x, SPOTS.museum.z)).toBe(true);
  for (const x of [92, 96, 100]) {
    expect(paved(x, -31)).toBe(true);
    expect(paved(x, -27.2)).toBe(false);
  }
});

it('is stone all the way up under the hall stairs, and no higher than their ramp', () => {
  const landing = boxes.find(
    (b) =>
      Math.abs(b.x - MAIN.x) < 1e-12 &&
      Math.abs(b.z - b.hz - (MAIN.z - GRAND_STAIR.end * MAIN_PLAN)) < 1e-7 &&
      b.hx > 2,
  );
  if (!landing) throw new Error('No raised hall landing');
  const [foot, head] = [MAIN.z - GRAND_STAIR.start * MAIN_PLAN, landing.z - landing.hz];
  const halfTread = (head - foot) / Math.round(STOREY / 0.17) / 2;
  for (const distance of [6, 8, 10]) {
    const z = MAIN.z + distance * MAIN_PLAN;
    const ramp = MAIN.y + TILE + (STOREY * (z - foot + halfTread)) / (head - foot);
    for (const side of [-1, 1]) {
      const x = MAIN.x + side * 2 * MAIN_PLAN;
      expect(solidAt(x, ramp - 0.25, z), `under ${z}`).toBe(true);
      expect(solidAt(x, ramp + 0.02, z), `over ${z}`).toBe(false);
    }
  }
  // and the panelled sides of the stair well above, which the camera must not get into
  for (const side of [-1, 1])
    expect(solidAt(MAIN.x + side * 2.48 * MAIN_PLAN, GALLERY + 0.33, MAIN.z + 8 * MAIN_PLAN)).toBe(true);
});

it('joins the library entrances to the G/F Think Tank and 2/F lounge', () => {
  const { x, y, z } = LIBRARY;
  const threshold = (dx: number, dy: number, dz: number) => {
    const label = [dx, dy, dz].join(',');
    expect(solidAt(x + dx * LIBRARY_PLAN, y + dy - 0.04, z + dz * LIBRARY_PLAN), 'floor at ' + label).toBe(true);
    for (const up of [0.12, 1.7])
      expect(solidAt(x + dx * LIBRARY_PLAN, y + dy + up, z + dz * LIBRARY_PLAN), 'open at ' + label).toBe(false);
  };
  for (let along = -19.93; along < 3; along += 0.25) threshold(0, 0, along);
  for (let along = -30.93; along < 7; along += 0.25) threshold(along, READING_ROOM, 2);
  for (const side of [-1, 1]) {
    for (let along = 2; along < 14; along += 0.25) threshold(side * 4, 0, along);
    expect(solidAt(x + side * 5 * LIBRARY_PLAN, y + 1.5, z - 13.5 * LIBRARY_PLAN)).toBe(true);
    expect(solidAt(x - 22.86 * LIBRARY_PLAN, y + READING_ROOM + 1.5, z + (2 + side * 6) * LIBRARY_PLAN)).toBe(true);
  }
  // The stairwell must stay open through 1/F and 2/F.
  for (let i = 0; i < 16; i++) {
    const h = (READING_ROOM * (i + 0.5)) / 16;
    expect(solidAt(x + 14 * LIBRARY_PLAN, y + h + 1.65, z + (i - 9.5) * LIBRARY_PLAN)).toBe(false);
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
  for (let x = 85.7; x < 90.4; x += 0.2) clear(x, -27.5);
  for (let z = -27.5; z < -23.3; z += 0.2) clear(85.7, z);
});
