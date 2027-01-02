import { expect, it, vi } from 'vitest';

import licences from '../../references/research/shops/licences.json';
import source from '../../references/research/shops/shops.json';
import { GeometryBuilder, type Style, type V3, type V4 } from '../../src/core/geometry/geometry-builder';
import { COURSES, TARGETS } from '../../src/game/story';
import {
  along,
  clearOfMarks,
  clearOfStory,
  displayFor,
  matchFronts,
  openAt,
  SHUTTER,
  SPECIALS,
} from '../../src/logic/shops';
import { buildCity } from '../../src/world/buildings/city';
import { bays, fronts as built } from '../../src/world/buildings/shopfronts';
import {
  HORIZONTAL,
  NEIGHBOURS,
  PLATES,
  PRICES,
  VERTICAL,
  signUV,
  TENANTS,
  verticalIndex,
} from '../../src/world/buildings/signs';
import { groundY, roadName, roadsNear, verge } from '../../src/world/layout';
import { roadsideBanks } from '../../src/world/streets/roads';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: vi.fn<() => void>() }));
vi.mock('../../src/i18n', () => ({ m: {} }));

it('uses addressed ground-floor survey entries with names, displays and valid quarter-hour schedules', () => {
  const surveyed = TENANTS.filter((s) => !s.osm.startsWith('licence/'));
  for (const s of surveyed) {
    const r = source.find((row) => row.osm === s.osm);
    expect(r?.roadFrom).toBe('address');
    expect([null, '0', 'G']).toContain(r?.level);
    expect(s.road).toBe(r?.street?.startsWith('般咸道') ? 'BON' : r?.road);
    expect(r?.hours !== '24/7' || s.duration === 96).toBe(true);
  }
  for (const s of TENANTS.filter((shop) => shop.osm.startsWith('licence/'))) {
    const record = licences.find((row) => 'licence/' + row.licence === s.osm);
    expect(record?.number).toBeGreaterThan(0);
    expect(record).toMatchObject({ road: s.road, side: s.side, at: s.at, zh: s.zh, en: s.en });
  }
  for (const s of TENANTS) {
    expect(s.zh || s.en).toBeTruthy();
    expect(s.zh).not.toMatch(/撚|永發冰室|港大影印/);
    expect(displayFor(s.category)).toBeLessThan(SHUTTER);
    expect(s.opens).toBeGreaterThanOrEqual(0);
    expect(s.opens).toBeLessThan(96);
    expect(s.duration).toBeGreaterThan(0);
    expect(s.duration).toBeLessThanOrEqual(96);
  }
  expect(TENANTS.find((s) => s.zh === '坤記煲仔小菜')).toMatchObject({ opens: 44, duration: 54 });
  expect(displayFor('vacant')).toBe(SHUTTER);
});

it('keeps branch IDs and invented names unique', () => {
  expect(new Set(TENANTS.map((s) => s.osm)).size).toBe(TENANTS.length);
  const names = new Set(NEIGHBOURS.map((s) => s.zh));
  expect(names.size).toBe(NEIGHBOURS.length);
  for (const s of [...source, ...licences]) expect(names.has(s.zh ?? '')).toBe(false);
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
  expect(matchFronts([bay(185)], [bay(183)]).size).toBe(0);
});

it('gives each featured shop its own window, including aliases at different addresses', () => {
  const displays = SPECIALS.map(([name, category]) => displayFor(category, name));
  expect(new Set(displays).size).toBe(SPECIALS.length);
  for (const id of displays) expect(id).toBeLessThan(SHUTTER);
  const branches = TENANTS.filter((s) => s.en === '759 Store');
  expect(branches).toHaveLength(2);
  expect(branches.map((s) => HORIZONTAL[s.id].mark)).toEqual([expect.any(Number), HORIZONTAL[branches[0].id].mark]);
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
    ...PLATES.map((_, i) => signUV('p', i)),
    signUV('look'),
    signUV('clock'),
    signUV('slow'),
    signUV('poster'),
    ...PRICES.map((_, i) => signUV('price', i)),
  ];
  for (const [i, [a, b, c, d]] of cells.entries()) {
    expect(a >= 0 && b <= 1 && c <= 1 && d >= 0 && a < c && d < b).toBe(true);
    expect(
      cells.slice(i + 1).some(([left, bottom, right, top]) => left < c && right > a && bottom > d && top < b),
    ).toBe(false);
  }
});

it('keeps the large board for The Westwood, however many signs are added', () => {
  const [left, , right] = signUV(
    'h',
    HORIZONTAL.findIndex((s) => s.zh === '西寶城'),
  );
  expect((right - left) * 4096).toBeGreaterThan(300);
});

it('installs the right signs on the built streets and retains the two fictional boards', () => {
  const signs = new Set<number>();
  const blades = new Set<number>();
  const order = new Map<string, { at: number; survey: number }[]>();
  const displays = new Map<string, { at: number; card: number }[]>();
  const clearances: number[] = [];
  const daytime = new Map<string, boolean[]>();
  class Survey extends GeometryBuilder {
    override quad(s: Style, a: V3, b: V3, _c: V3, _d: V3, uv?: V4) {
      if (s.mat === 'facade' && s.a?.[2] === 2) {
        const [x, , z] = this.world(0, 0, 0);
        const slot = bays.find((p) => p.x === x && p.z === z);
        if (!slot) throw new Error('Shop outside a bay');
        if (!s.d) throw new Error('Missing shop window dimensions');
        const [, height, width, glass] = s.d;
        const sill = a[1] + 0.45 * height - glass / 2;
        for (const dx of [-width / 2, 0, width / 2]) {
          const [px, py, pz] = this.world(dx, sill, 0.4);
          clearances.push(py - groundY(px, pz));
        }
        const [opens, duration, , card] = s.a;
        const row = daytime.get(slot.road) ?? [];
        row.push(card !== SHUTTER && (52 + 96 - Math.round(opens * 255)) % 96 < Math.round(duration * 255));
        daytime.set(slot.road, row);
        const key = slot.road + slot.side;
        const fronts = displays.get(key) ?? [];
        fronts.push({ at: slot.at, card });
        displays.set(key, fronts);
      }
      if (s.mat !== 'sign' || !uv) return;
      const id = HORIZONTAL.findIndex((_, i) => signUV('h', i)[0] === uv[0] && signUV('h', i)[1] === uv[1]);
      if (id < 0) {
        const blade = VERTICAL.findIndex((_, i) => signUV('v', i)[0] === uv[0] && signUV('v', i)[1] === uv[1]);
        if (blade >= 0) blades.add(blade);
        return;
      }
      expect(signs.has(id)).toBe(false);
      signs.add(id);
      if (id < 2) return;
      const store = TENANTS[id - 2];
      expect(s.a?.[3]).toBe((store?.duration ?? 0) / 255);
      if (!store) return;
      const [x, , z] = this.world((a[0] + b[0]) / 2, 0, 0);
      const near = roadsNear(x, z, 20).find((n) => roadName(n.road, n.i).id === store.road);
      expect(near?.side, store.osm).toBe(store.side);
      expect(clearOfStory(x, z)).toBe(true);
      expect(s.a).toMatchObject({ 0: store.opens / 255, 3: store.duration / 255 });
      const key = store.road + store.side;
      const row = order.get(key) ?? [];
      const at = along(store.road, x, z);
      row.push({ at, survey: store.at });
      order.set(key, row);
    }
    override add() {}
  }
  buildCity(new Survey(), 1);
  expect(Math.min(...clearances)).toBeGreaterThan(0.25);
  for (const street of ['QRW', 'DVR', 'CEN', 'WAT']) {
    const row = daytime.get(street) ?? [];
    expect(row.length, street).toBeGreaterThan(0);
    expect(row.filter((open) => !open).length * 8, street).toBeLessThanOrEqual(row.length);
  }
  for (const [street, fronts] of displays) {
    fronts.sort((a, b) => a.at - b.at);
    for (const [i, front] of fronts.entries()) {
      expect(front.card, street + ' at ' + front.at).not.toBe(fronts[i - 1]?.card);
    }
  }
  for (const id of [...signs].filter((i) => HORIZONTAL[i].mark !== undefined)) {
    expect(blades.has(verticalIndex(id))).toBe(true);
    expect(VERTICAL[verticalIndex(id)].mark).toBe(HORIZONTAL[id].mark);
  }
  expect(signs.size).toBeGreaterThan(120);
  expect(signs.has(0) && signs.has(1)).toBe(true);
  // Each profile covers a whole side of the road, often shared by dozens of shopfronts.
  const banks = new Map<string, ReturnType<typeof roadsideBanks>>();
  const walled = built.filter(({ x, z }) => {
    const [{ road, i, side, d }] = roadsNear(x, z, 22);
    if (d <= verge(road) + 0.3) return false;
    const key = road.id + ':' + side;
    let profile = banks.get(key);
    if (!profile) {
      profile = roadsideBanks(road, side);
      banks.set(key, profile);
    }
    return profile[i]?.kind === 'wall';
  });
  expect(walled.map((f) => f.name)).toEqual([]);
  for (const row of order.values()) {
    const positions = row.toSorted((a, b) => a.at - b.at).map((s) => s.survey);
    expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  }
});

it('knows the hours of a shop across midnight', () => {
  // opens at 22:00 for eight hours
  expect([21, 22, 3, 6].map((h) => openAt(88, 32, h * 60))).toEqual([false, true, true, false]);
  expect(openAt(0, 96, 1500)).toBe(true);
});
it('names no real shop beside crime or an invented business', () => {
  const till = [{ x: 0, z: 0 }];
  expect([10, 24, 25, 60].map((x) => clearOfMarks({ x, z: 0 }, till, [], 2))).toEqual([false, false, true, true]);
  // a gang marker is judged on the screen, so zooming out keeps names further from it
  expect([1, 3].map((scale) => clearOfMarks({ x: 30, z: 0 }, [], till, scale))).toEqual([false, true]);
});
