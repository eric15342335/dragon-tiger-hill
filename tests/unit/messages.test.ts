import { describe, expect, it } from 'vitest';

import en from '../../messages/en-HK.json';
import yue from '../../messages/yue-HK.json';

const entries = Object.entries(yue).filter(([k]) => !k.startsWith('$'));
const spoken = entries.filter(([k]) => /^(?:m\d[a-d]|court|harbour|wat)_\d$/u.test(k));
// the landmark facts are read out by the game too, in the same voice
const facts = entries.filter(([k]) => /^(?:fact|credits)_/u.test(k));
const holes = (s: string) => (s.match(/\{\w+\}/gu) ?? []).toSorted();

describe('messages', () => {
  it('has the same keys and placeholders in every language', () => {
    expect(Object.keys(yue)).toEqual(Object.keys(en));
    const other = new Map<string, string>(Object.entries(yue));
    for (const [k, v] of Object.entries(en)) expect(holes(other.get(k) ?? ''), k).toEqual(holes(v));
  });
  it('has no blank lines', () => {
    for (const [k, v] of [...entries, ...Object.entries(en)]) expect(v.trim(), k).not.toBe('');
  });
  it('speaks Cantonese, not written Chinese, in dialogue and facts', () => {
    expect(spoken.length).toBeGreaterThan(45);
    expect(facts.length).toBeGreaterThan(8);
    // common function words that written Chinese uses and spoken Cantonese does not
    // 是但 is Cantonese for "whatever", so only a 是 on its own counts
    for (const [k, v] of [...spoken, ...facts])
      expect(v, k).not.toMatch(/[這那們沒吃喝]|(?<!其)他|她|什麼|怎麼|現在|的(?!士)|是(?!但)/u);
  });
  it('uses Hong Kong characters, not simplified ones', () => {
    for (const [k, v] of entries) expect(v, k).not.toMatch(/[这们没车门边还过时间开关东龙岛产点务乐实处级样声觉员]/u);
  });
  it('avoids prose habits the style guide bans', () => {
    for (const [k, v] of [...entries, ...Object.entries(en)]) {
      expect(v, k).not.toMatch(/—|\.\.\.|\s-\s/u);
      expect(v, k).not.toMatch(/\b(?:seamless|vibrant|delve|testament|embark|unleash|nestled|breathtaking)\b/iu);
    }
  });
});
