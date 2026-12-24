import { expect, it, vi } from 'vitest';

import source from '../../references/research/shops/shops.json';
import { GeometryBuilder, type Style, type V3, type V4 } from '../../src/core/geometry/geometry-builder';
import { COURSES, TARGETS } from '../../src/game/story';
import { clearOfStory, displayFor, matchFronts, SHUTTER } from '../../src/logic/shops';
import { buildCity } from '../../src/world/buildings/city';
import { HORIZONTAL, VERTICAL, signUV, TENANTS } from '../../src/world/buildings/signs';
import { roadName, roadsNear } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: vi.fn<() => void>() }));
vi.mock('../../src/i18n', () => ({ m: {} }));

it('uses addressed ground-floor survey entries with names, displays and valid quarter-hour schedules', () => {
  for (const s of TENANTS) {
    const r = source.find((row) => row.osm === s.osm);
    expect(r?.roadFrom).toBe('address');
    expect([null, '0', 'G']).toContain(r?.level);
    expect(s.road).toBe(r?.street?.startsWith('般咸道') ? 'BON' : r?.road);
    expect(s.zh || s.en).toBeTruthy();
    expect(s.zh).not.toMatch(/撚|永發冰室|港大影印/);
    expect(displayFor(s.category)).toBeLessThan(SHUTTER);
    expect(s.opens).toBeGreaterThanOrEqual(0);
    expect(s.opens).toBeLessThan(96);
    expect(s.duration).toBeGreaterThan(0);
    expect(s.duration).toBeLessThanOrEqual(96);
    expect(r?.hours !== '24/7' || s.duration === 96).toBe(true);
  }
  expect(TENANTS.find((s) => s.zh === '坤記煲仔小菜')).toMatchObject({ opens: 44, duration: 54 });
  expect(displayFor('vacant')).toBe(SHUTTER);
});

const bay = (at: number, side = 1, road = 'DVR') => ({ at, side, road });
it('matches on the same side and block, keeps order and leaves excess bays vacant', () => {
  const slots = [bay(110), bay(20), bay(-23), bay(35), bay(130, -1), bay(95, 1, 'PFL')];
  const stores = [bay(108), bay(24), bay(149, -1), bay(-130), bay(160), bay(97, 1, 'PFL')];
  const placed = matchFronts(slots, stores);
  expect(placed.size).toBe(4);
  expect(placed.get(slots[0])).toBe(stores[0]);
  expect(placed.get(slots[1])).toBe(stores[1]);
  expect(placed.get(slots[4])).toBe(stores[2]);
  expect(placed.get(slots[5])).toBe(stores[5]);
  expect(matchFronts([bay(151)], [bay(149)]).size).toBe(0);
});

it('keeps the story and every checkpoint clear of real names', () => {
  for (const { x, z } of Object.values(TARGETS)) expect(clearOfStory(x, z)).toBe(false);
  for (const [x, , z] of Object.values(COURSES).flat()) expect(clearOfStory(x, z)).toBe(false);
  expect(clearOfStory(73, -200)).toBe(false);
  expect(clearOfStory(-300, -193)).toBe(true);
});

it('keeps neon, fascia, transport and road lettering in separate atlas cells', () => {
  const cells = [
    ...HORIZONTAL.map((_, i) => signUV('h', i)),
    ...VERTICAL.map((_, i) => signUV('v', i)),
    ...Array.from({ length: 10 }, (_, i) => signUV('p', i)),
    signUV('look'),
    signUV('look', 1),
    signUV('clock'),
    signUV('slow'),
  ];
  for (const [i, [a, b, c, d]] of cells.entries()) {
    expect(a >= 0 && b <= 1 && c <= 1 && d >= 0 && a < c && d < b).toBe(true);
    expect(
      cells.slice(i + 1).some(([left, bottom, right, top]) => left < c && right > a && bottom > d && top < b),
    ).toBe(false);
  }
});

it('installs the right signs on the built streets and retains the two fictional boards', () => {
  const signs = new Set<number>();
  const order = new Map<string, { at: number; survey: number }[]>();
  class Survey extends GeometryBuilder {
    override quad(s: Style, a: V3, b: V3, _c: V3, _d: V3, uv?: V4) {
      if (s.mat !== 'sign' || !uv) return;
      const id = HORIZONTAL.findIndex((_, i) => signUV('h', i)[0] === uv[0] && signUV('h', i)[1] === uv[1]);
      if (id < 0) return;
      expect(signs.has(id)).toBe(false);
      signs.add(id);
      if (id < 2) return;
      const store = TENANTS[id - 2];
      const [x, , z] = this.world((a[0] + b[0]) / 2, 0, 0);
      const near = roadsNear(x, z, 20).find((n) => roadName(n.road, n.i).id === store.road);
      expect(near?.side, store.osm).toBe(store.side);
      expect(clearOfStory(x, z)).toBe(true);
      expect(s.a).toMatchObject({ 0: store.opens / 255, 3: store.duration / 255 });
      const key = store.road + store.side;
      const row = order.get(key) ?? [];
      const at = ['CEN', 'WAT', 'WES', 'HIL'].includes(store.road) ? z : x;
      row.push({ at, survey: store.at });
      order.set(key, row);
    }
    override add() {}
  }
  buildCity(new Survey(), 1);
  expect(signs.size).toBeGreaterThan(120);
  expect(signs.has(0) && signs.has(1)).toBe(true);
  for (const row of order.values()) {
    const positions = row.toSorted((a, b) => a.at - b.at).map((s) => s.survey);
    expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  }
});
