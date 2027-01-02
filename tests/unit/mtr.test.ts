import { describe, expect, it } from 'vitest';

import {
  builtStations,
  canBoard,
  findExit,
  MTR_STATIONS,
  MTR_VIEWBOX,
  mtrStation,
  stepSelection,
} from '../../src/logic/mtr';

describe('MTR system map data', () => {
  it('keeps every station unique, inside the official viewBox, and in Traditional Chinese', () => {
    expect(MTR_STATIONS).toHaveLength(99);
    const seen = new Set<string>();
    for (const s of MTR_STATIONS) {
      expect(seen.has(s.id), s.id).toBe(false);
      seen.add(s.id);
      expect(s.x, s.id).toBeGreaterThanOrEqual(40);
      expect(s.x, s.id).toBeLessThanOrEqual(MTR_VIEWBOX.width - 40);
      expect(s.y, s.id).toBeGreaterThanOrEqual(35);
      expect(s.y, s.id).toBeLessThanOrEqual(MTR_VIEWBOX.height - 35);
      expect(s.zh, s.id).not.toMatch(/[这们没车门边还过时间开关东龙岛产点务乐实处级样声觉员]/u);
      for (const exit of s.exits) {
        expect(exit.code.trim(), `${s.id}:${exit.code}`).not.toBe('');
        expect(exit.name.trim(), `${s.id}:${exit.code}`).not.toBe('');
        expect(exit.zh.trim(), `${s.id}:${exit.code}`).not.toBe('');
        expect(exit.zh, `${s.id}:${exit.code}`).not.toMatch(/[这们没车门边还过时间开关东龙岛产点务乐实处级样声觉员]/u);
      }
    }
    expect(MTR_STATIONS.filter((s) => !s.built).flatMap((s) => s.exits)).toEqual([]);
  });

  it('marks only Kennedy Town, HKU, Sai Ying Pun, and Sheung Wan as built', () => {
    expect(builtStations().map((s) => s.id)).toEqual(['KET', 'HKU', 'SYP', 'SHW']);
    expect(MTR_STATIONS.filter((s) => !s.built)).toHaveLength(95);
  });
});

describe('MTR lookup and selection helpers', () => {
  it('looks up stations by code and rejects unknown ones', () => {
    expect(mtrStation('HKU')?.name).toBe('HKU');
    expect(mtrStation('CEN')?.built).toBe(false);
    expect(mtrStation('NOPE')).toBeUndefined();
  });

  it('only allows boarding built stations with exits', () => {
    expect(canBoard('KET')).toBe(true);
    expect(canBoard('HKU')).toBe(true);
    expect(canBoard('SYP')).toBe(true);
    expect(canBoard('SHW')).toBe(true);
    expect(canBoard('CEN')).toBe(false);
    expect(canBoard('ADM')).toBe(false);
    expect(canBoard('NOPE')).toBe(false);
  });

  it('finds exits only on built stations', () => {
    expect(findExit('HKU', 'A2')?.name).toBe('The University of Hong Kong');
    expect(findExit('SYP', 'C')?.name).toBe('Bonham Road');
    expect(findExit('SHW', 'D')?.zh).toContain('信德中心');
    expect(findExit('HKU', 'Z')).toBeUndefined();
    expect(findExit('CEN', 'A')).toBeUndefined();
    expect(findExit('NOPE', 'A')).toBeUndefined();
  });

  it('steps selection with wrap-around and handles empty or missing items', () => {
    const items = ['KET', 'HKU', 'SYP', 'SHW'];
    expect(stepSelection('HKU', 1, [])).toBe('');
    expect(stepSelection('NOPE', 1, items)).toBe('KET');
    expect(stepSelection('KET', 1, items)).toBe('HKU');
    expect(stepSelection('SHW', 1, items)).toBe('KET');
    expect(stepSelection('KET', -1, items)).toBe('SHW');
    expect(stepSelection('SYP', -1, items)).toBe('HKU');
  });
});
