import { describe, expect, it } from 'vitest';

import { burnt, MOLOTOV, molotovDamage } from '../../src/logic/fire';
import { BOSSES } from '../../src/systems/combat/gunmen';

describe('fire', () => {
  it('dies sooner in rain', () => {
    expect(burnt(10, 1, 0)).toBe(9);
    expect(burnt(10, 1, 1)).toBe(6);
    expect(burnt(0.5, 1, 1)).toBe(0);
  });
  it('takes 20% of full health a second from ordinary people in a clay pot fire', () => {
    expect(molotovDamage(100, 0.25)).toBeCloseTo(5);
    expect(molotovDamage(100, 1)).toBeCloseTo(20);
    expect(molotovDamage(60, 0.25)).toBeCloseTo(3);
  });
  it('takes two clay pots to kill a boss', () => {
    for (const health of Object.values(BOSSES)) {
      expect(molotovDamage(health, MOLOTOV.seconds)).toBeLessThan(health);
      expect(2 * molotovDamage(health, MOLOTOV.seconds)).toBeGreaterThanOrEqual(health);
    }
  });
});
