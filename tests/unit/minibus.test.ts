import { describe, expect, it } from 'vitest';

import { MINIBUS_ALARM, overSpeed, stepAlarm } from '../../src/logic/minibus';

describe('minibus speed alarm', () => {
  it('sets the alarm threshold at 80 km/h with a positive beep interval', () => {
    expect(MINIBUS_ALARM.limitKmh).toBe(80);
    expect(MINIBUS_ALARM.interval).toBeGreaterThan(0);
  });

  it('triggers only strictly above 80 km/h regardless of direction', () => {
    expect(overSpeed(0)).toBe(false);
    expect(overSpeed(22)).toBe(false);
    expect(overSpeed(80 / 3.6)).toBe(false);
    expect(overSpeed(80.1 / 3.6)).toBe(true);
    expect(overSpeed(23)).toBe(true);
    expect(overSpeed(-22)).toBe(false);
    expect(overSpeed(-23)).toBe(true);
  });

  it('resets when inactive and beeps immediately upon crossing the limit', () => {
    expect(stepAlarm(0.3, 1 / 60, false)).toEqual({ beep: false, timer: 0 });
    expect(stepAlarm(0, 1 / 60, false)).toEqual({ beep: false, timer: 0 });
    expect(stepAlarm(0, 1 / 60, true)).toEqual({ beep: true, timer: MINIBUS_ALARM.interval });
  });

  it('counts down between beeps and fires again once the interval elapses', () => {
    expect(stepAlarm(MINIBUS_ALARM.interval, 0.1, true)).toEqual({
      beep: false,
      timer: MINIBUS_ALARM.interval - 0.1,
    });
    expect(stepAlarm(MINIBUS_ALARM.interval, MINIBUS_ALARM.interval, true)).toEqual({
      beep: true,
      timer: MINIBUS_ALARM.interval,
    });
    let timer = 0;
    let beeps = 0;
    for (let i = 0; i < 60; i++) {
      const next = stepAlarm(timer, 1 / 60, true);
      timer = next.timer;
      if (next.beep) beeps += 1;
    }
    expect(beeps).toBe(3);
  });
});
