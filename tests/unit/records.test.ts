import { describe, expect, it } from 'vitest';

import { type GameEvent, type Records, tally, total, type Travel } from '../../src/logic/records';

const after = (...events: GameEvent[]) => events.reduce<Records>(tally, {});
const go = (by: Travel, metres: number, top: number): GameEvent => ({ type: 'travelled', by, metres, seconds: 5, top });

describe('records', () => {
  it.each<[GameEvent, Records]>([
    [
      { type: 'killed', victim: 'wat', weapon: 'sniper', cause: 'shot' },
      { 'killed.wat': 1, 'weapon.sniper': 1 },
    ],
    [
      { type: 'killed', victim: 'crew', weapon: 'claypot', cause: 'fire' },
      { 'killed.crew': 1, 'weapon.claypot': 1 },
    ],
    [
      { type: 'fired', gun: 'smg', hit: true, head: true },
      { fired: 1, hit: 1, head: 1 },
    ],
    [{ type: 'fired', gun: 'smg', hit: false, head: false }, { fired: 1 }],
    [{ type: 'threw', gun: 'grenade' }, { threw: 1 }],
    [{ type: 'struck', victim: 'crew', weapon: 'umbrella' }, { 'struck.umbrella': 1 }],
    [{ type: 'knocked', victim: 'bystander' }, { knocked: 1 }],
    [
      { type: 'boarded', kind: 'taxi', stolen: true },
      { boarded: 1, stolen: 1 },
    ],
    [{ type: 'boarded', kind: 'taxi', stolen: false }, { boarded: 1 }],
    [{ type: 'crashed', kind: 'van' }, { crashed: 1 }],
    [{ type: 'wrecked', kind: 'van' }, { wrecked: 1 }],
    [{ type: 'honked', kind: 'bus' }, { honked: 1 }],
    [{ type: 'fell', damage: 12 }, { fell: 1 }],
    [{ type: 'earned', from: 'tiger', amount: 150 }, { 'earned.tiger': 150 }],
    [{ type: 'spent', on: 'doctor', amount: 300 }, { 'spent.doctor': 300 }],
    [{ type: 'spent', on: 'drugs', amount: 300 }, { 'spent.drugs': 300 }],
    [{ type: 'spent', on: 'food', amount: 400 }, { 'spent.food': 400 }],
    [{ type: 'bought', what: 'heal' }, { bought: 1 }],
    [{ type: 'robbed', shop: 'pawn', haul: 'safe' }, { robbed: 1 }],
    [{ type: 'bribed', taken: true }, { 'bribe.taken': 1 }],
    [{ type: 'bribed', taken: false }, { 'bribe.refused': 1 }],
    [{ type: 'signalled', signal: 8 }, { 'signal.8': 1 }],
    [{ type: 'arrested' }, { arrested: 1 }],
    [{ type: 'downed' }, { downed: 1 }],
    [{ type: 'passed', mission: 'm1' }, { passed: 1 }],
    [{ type: 'worked', job: 'fare' }, { 'job.fare': 1 }],
    [{ type: 'photographed', place: null }, { photographed: 1 }],
    [{ type: 'found', tiger: 0 }, { found: 1 }],
  ])('counts %o', (e, records) => {
    expect(after(e)).toEqual(records);
  });
  it('adds to what is there without changing it', () => {
    const before: Records = { 'killed.officer': 2, honked: 5 };
    const next = tally(before, { type: 'killed', victim: 'officer', weapon: 'vehicle', cause: 'impact' });
    expect(next).toEqual({ 'killed.officer': 3, 'weapon.vehicle': 1, honked: 5 });
    expect(before).toEqual({ 'killed.officer': 2, honked: 5 });
  });
  it('measures each way of getting about, and keeps the top speed of vehicles only', () => {
    expect(after(go('foot', 10, 7), go('umbrella', 40, 30))).toEqual({
      'metres.foot': 10,
      'metres.umbrella': 40,
      seconds: 10,
    });
    expect(after(go('taxi', 90, 20), go('taxi', 50, 11))).toEqual({ 'metres.taxi': 140, seconds: 10, top: 20 });
  });
  it('totals one group and leaves the others out', () => {
    const records: Records = {
      'killed.officer': 2,
      'killed.crew': 3,
      'weapon.rifle': 5,
      'earned.job': 400,
      'spent.fine': 9,
    };
    expect(total(records, 'killed')).toBe(5);
    expect(total(records, 'earned')).toBe(400);
    expect(total({}, 'spent')).toBe(0);
  });
});
