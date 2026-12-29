import { describe, expect, it } from 'vitest';

import { take, UNARMED } from '../../src/logic/arms';
import { begun, collect, completion, FRESH, parseSave, restock, saveArms } from '../../src/logic/save';

describe('saves', () => {
  it('can be carried on once anything has been done, but not for the records alone', () => {
    expect([FRESH, { ...FRESH, records: { kills: 3 }, trial: 70 }].map(begun)).toEqual([false, false]);
    const some = [{ chapter: 1 }, { cash: 0 }, { heat: 95 }, { guns: ['pistol' as const] }, { tigers: [2] }];
    expect(some.every((patch) => begun({ ...FRESH, ...patch }))).toBe(true);
  });
  it('round-trips', () => {
    const save = {
      ...FRESH,
      cash: 900,
      chapter: 3,
      tigers: [1, 4],
      photos: ['lily'],
      guns: ['pistol' as const],
      smoke: 3,
      armour: 32,
      ending: 'court' as const,
      records: { 'killed.officer': 2, fired: 31 },
    };
    expect(parseSave(JSON.stringify(save))).toEqual(save);
  });
  it('fills in collections missing from older saves', () => {
    expect(parseSave('{"version":2,"cash":5,"chapter":1}')).toEqual({ ...FRESH, cash: 5, chapter: 1 });
  });
  it('gives back the grenades you had left, and four to a save from before they were counted', () => {
    const old = parseSave('{"version":2,"cash":5,"chapter":1,"guns":["pistol","grenade"]}');
    expect(restock(old, 'grenade')).toBe(4);
    expect(restock({ ...old, grenades: 0 }, 'grenade')).toBe(0);
    expect(restock(parseSave(JSON.stringify({ ...old, grenades: 2 })), 'grenade')).toBe(2);
    expect(restock(old, 'pistol')).toBeGreaterThan(4);
  });
  it('saves flashbangs separately and gives old saves none', () => {
    const old = parseSave('{"version":2,"cash":5,"chapter":1,"smoke":2}');
    expect(restock(old, 'flashbang')).toBe(0);
    expect(restock(old, 'claypot')).toBe(0);
    const arms = take(take(take(UNARMED, 'smoke', 2), 'flashbang', 3), 'claypot', 2);
    const back = parseSave(JSON.stringify({ ...old, ...saveArms(arms) }));
    expect(restock(back, 'flashbang')).toBe(3);
    expect(restock(back, 'claypot')).toBe(2);
    expect(restock(back, 'smoke')).toBe(2);
    expect(back.guns).toEqual([]);
  });
  it('gives back the smoke grenades you had left, and none to a save from before they were sold', () => {
    expect(FRESH.version).toBe(2);
    expect(FRESH.smoke).toBe(0);
    const old = parseSave('{"version":2,"cash":5,"chapter":1,"guns":["pistol","grenade"]}');
    expect(old.smoke).toBe(0);
    expect(restock(old, 'smoke')).toBe(0);
    expect(restock(old, 'grenade')).toBe(4);
    expect(restock(old, 'pistol')).toBeGreaterThan(4);
    const newer = parseSave(JSON.stringify({ ...old, smoke: 3 }));
    expect(newer.smoke).toBe(3);
    expect(restock(newer, 'smoke')).toBe(3);
    expect(restock({ ...newer, smoke: 0 }, 'smoke')).toBe(0);
    // smoke has its own count and never goes into the rounds record or the guns list
    const back = parseSave(JSON.stringify({ ...FRESH, smoke: 2, rounds: { pistol: 5 }, guns: ['pistol'] }));
    expect(back).toMatchObject({ smoke: 2, rounds: { pistol: 5 }, guns: ['pistol'] });
    expect(back.rounds).not.toHaveProperty('smoke');
    expect(back.guns).not.toContain('smoke');
    expect(restock(back, 'pistol')).toBe(5);
    expect(restock(back, 'smoke')).toBe(2);
    expect(restock(back, 'smg')).toBeGreaterThan(4);
  });
  it('keeps the Tec-9 and counts shared pistol rounds exactly once', () => {
    const tec = take(UNARMED, 'tec9', 36);
    for (const arms of [tec, take(tec, 'pistol', 24)]) {
      const back = parseSave(JSON.stringify({ ...FRESH, ...saveArms(arms) }));
      const restored = back.guns.reduce((a, gun) => take(a, gun, restock(back, gun)), UNARMED);
      expect(restored.loaded).toEqual(arms.loaded);
      expect(restored.spare).toEqual(arms.spare);
    }
  });
  it('keeps the signal, the shut shops and your rounds across a reload', () => {
    const save = { ...FRESH, guns: ['pistol' as const], heat: 70, shut: { exchange: 600 }, rounds: { pistol: 3 } };
    const back = parseSave(JSON.stringify(save));
    expect(back).toEqual(save);
    expect(restock(back, 'pistol')).toBe(3);
    expect(restock({ ...back, rounds: { pistol: 0 } }, 'pistol')).toBe(0);
    // a broken value costs only itself
    const broken = { ...save, heat: 'hot', shut: { exchange: -1 }, rounds: 7 };
    expect(parseSave(JSON.stringify(broken))).toEqual({ ...save, heat: 0, shut: {}, rounds: {} });
  });
  it('goes without armour, and loses nothing else, when an older or broken save has none it can use', () => {
    for (const armour of [undefined, 101, -1, 'steel'])
      expect(parseSave(JSON.stringify({ ...FRESH, cash: 900, armour }))).toEqual({ ...FRESH, cash: 900 });
  });
  it('starts a broken count from zero and keeps the rest, and never loses the story to it', () => {
    const played = { ...FRESH, chapter: 3, cash: 900 };
    const kept = (records: unknown) => parseSave(JSON.stringify({ ...played, records }));
    expect(kept({ fired: 'many', hit: 4, head: -1 })).toEqual({ ...played, records: { fired: 0, hit: 4, head: 0 } });
    for (const broken of [null, 7, 'x', [1]]) expect(kept(broken)).toEqual(played);
    // from another version of the game, and nothing here has to know it
    expect(kept({ juggled: 3 }).records).toEqual({ juggled: 3 });
  });
  it.each([
    null,
    '',
    'not json',
    '{}',
    '{"version":1,"cash":1,"chapter":0}',
    '{"version":2,"cash":-5,"chapter":0}',
    '{"version":2,"cash":1,"chapter":1.5}',
    '{"version":2,"cash":1,"chapter":1,"guns":["cannon"]}',
  ])('starts afresh from %s', (text) => {
    expect(parseSave(text)).toEqual(FRESH);
  });
  it('collects each thing once without touching the original', () => {
    const list = [1, 2];
    expect(collect(list, 3)).toEqual([1, 2, 3]);
    expect(collect(list, 2)).toEqual([1, 2]);
    expect(collect(list, 2)).not.toBe(list);
  });
  it('weighs story 60, tigers 24, photos 16', () => {
    const totals = { chapters: 5, tigers: 12, photos: 8 };
    expect(completion(FRESH, totals)).toBe(0);
    expect(completion({ ...FRESH, chapter: 5 }, totals)).toBe(60);
    expect(completion({ ...FRESH, tigers: [1, 2, 3] }, totals)).toBe(6);
    expect(completion({ ...FRESH, photos: ['a', 'b'] }, totals)).toBe(4);
    const all = {
      ...FRESH,
      chapter: 9,
      tigers: Array.from({ length: 20 }, (_, i) => i),
      photos: Array.from({ length: 9 }, String),
    };
    expect(completion(all, totals)).toBe(100);
  });
});
