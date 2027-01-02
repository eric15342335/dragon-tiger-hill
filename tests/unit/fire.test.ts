import { describe, expect, it } from 'vitest';

import { burnt, inMolotov, MOLOTOV, molotovDamage, smothered } from '../../src/logic/fire';
import { cloudAt, SMOKE } from '../../src/logic/smoke';
import { BOSSES } from '../../src/systems/combat/gunmen';

const at = (x: number, y: number, z: number) => ({ x, y, z });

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

describe('smothered', () => {
  const cloud = cloudAt(10, 4, -5);
  const reach = cloud.radius + MOLOTOV.radius;

  it('returns false when there is no smoke', () => {
    expect(smothered(at(10, 4, -5), MOLOTOV.radius, [])).toBe(false);
  });

  it('covers a fire up to the combined cloud and fire radius inclusively', () => {
    expect(smothered(at(10 + reach, 4, -5), MOLOTOV.radius, [cloud])).toBe(true);
    expect(smothered(at(10 + reach + 0.01, 4, -5), MOLOTOV.radius, [cloud])).toBe(false);
    expect(smothered(at(10, 4, -5 - reach), MOLOTOV.radius, [cloud])).toBe(true);
    expect(smothered(at(10, 4, -5 - reach - 0.01), MOLOTOV.radius, [cloud])).toBe(false);
    expect(smothered(at(10 + cloud.radius, 4, -5), 0, [cloud])).toBe(true);
    expect(smothered(at(10 + cloud.radius + 0.01, 4, -5), 0, [cloud])).toBe(false);
  });

  it('checks vertical bounds inclusively', () => {
    expect(smothered(at(10, cloud.y - MOLOTOV.height, -5), 0, [cloud])).toBe(true);
    expect(smothered(at(10, cloud.y - MOLOTOV.height - 0.01, -5), 0, [cloud])).toBe(false);
    expect(smothered(at(10, cloud.y + cloud.height, -5), 0, [cloud])).toBe(true);
    expect(smothered(at(10, cloud.y + cloud.height + 0.01, -5), 0, [cloud])).toBe(false);
  });

  it('only smothers in half-density smoke or thicker', () => {
    const dispersed = { ...cloud, recovery: SMOKE.dispersal + SMOKE.refill };
    const wisps = { ...cloud, recovery: SMOKE.refill / 2 + 0.01 };
    const returning = { ...cloud, recovery: SMOKE.refill / 2 };
    expect(smothered(at(10, 4, -5), 0, [cloud])).toBe(true);
    expect(smothered(at(10, 4, -5), 0, [dispersed])).toBe(false);
    expect(smothered(at(10, 4, -5), 0, [wisps])).toBe(false);
    expect(smothered(at(10, 4, -5), 0, [returning])).toBe(true);
  });

  it('checks every cloud in the list', () => {
    const far = cloudAt(100, 4, 100);
    expect(smothered(at(10, 4, -5), 0, [far, cloud])).toBe(true);
    expect(smothered(at(50, 4, 50), 0, [far, cloud])).toBe(false);
  });
});

describe('inMolotov', () => {
  const fire = at(-8, 12, 6);

  it('matches horizontal radius inclusively', () => {
    expect(inMolotov(at(-8 + MOLOTOV.radius, 12, 6), fire, MOLOTOV.radius)).toBe(true);
    expect(inMolotov(at(-8 + MOLOTOV.radius + 0.01, 12, 6), fire, MOLOTOV.radius)).toBe(false);
    expect(inMolotov(at(-8, 12, 6 - MOLOTOV.radius), fire, MOLOTOV.radius)).toBe(true);
    expect(inMolotov(at(-8, 12, 6 - MOLOTOV.radius - 0.01), fire, MOLOTOV.radius)).toBe(false);
  });

  it('matches vertical height inclusively', () => {
    expect(inMolotov(at(-8, 12 + MOLOTOV.height, 6), fire, MOLOTOV.radius)).toBe(true);
    expect(inMolotov(at(-8, 12 + MOLOTOV.height + 0.01, 6), fire, MOLOTOV.radius)).toBe(false);
    expect(inMolotov(at(-8, 12 - MOLOTOV.height, 6), fire, MOLOTOV.radius)).toBe(true);
    expect(inMolotov(at(-8, 12 - MOLOTOV.height - 0.01, 6), fire, MOLOTOV.radius)).toBe(false);
  });
});
