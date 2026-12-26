// @vitest-environment happy-dom
import { Vector3 } from 'three/webgpu';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Player } from '../../src/actors/people/player';
import { Runner } from '../../src/actors/vehicles/runner';
import type { Vehicle } from '../../src/actors/vehicles/vehicle';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { Director, type Stage } from '../../src/game/director';
import { addLocalTestCash, ensureLocalTestCash } from '../../src/game/local-test';
import { MISSIONS } from '../../src/game/story';
import { m } from '../../src/i18n';
import {
  clearLocalTestBonusFlag,
  isLocalTest,
  LOCAL_TEST_BONUS_KEY,
  LOCAL_TEST_CASH,
} from '../../src/logic/local-test';
import { flow } from '../../src/state/flow-machine';
import { Objective, world } from '../../src/state/observable-traits';
import { useStore } from '../../src/state/settings';
import { Gunmen } from '../../src/systems/combat/gunmen';
import { Effects } from '../../src/systems/presentation/effects';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: vi.fn<() => void>() }));

function createStage() {
  const remove = vi.fn<(v: Vehicle) => void>();
  const spawn = vi.fn<() => Vehicle>(() =>
    Object.assign(Object.create(Object.prototype), {
      pinned: false,
      occupied: false,
      health: 100,
      position: new Vector3(),
    }),
  );
  const heat = vi.fn<(points: number) => void>();
  const clearPolice = vi.fn<() => void>();
  const clearGunmen = vi.fn<() => void>();
  const arm = vi.fn<(gun: Parameters<Stage['arm']>[0]) => void>();
  const vehicleRegistry: VehicleRegistry = Object.assign(Object.create(VehicleRegistry.prototype), {
    spawn,
    has: () => true,
    remove,
  });
  const player: Player = Object.assign(Object.create(Player.prototype), {
    vehicle: null,
    position: new Vector3(),
    leave: vi.fn<() => void>(),
    teleport: vi.fn<() => void>(),
  });
  const effects: Effects = Object.assign(Object.create(Effects.prototype), {
    mark: vi.fn<() => void>(),
    course: vi.fn<() => void>(),
    hover: vi.fn<() => void>(),
  });
  const gunmen: Gunmen = Object.assign(Object.create(Gunmen.prototype), {
    clear: clearGunmen,
    post: vi.fn<() => void>(),
    list: [],
  });
  const stage: Stage = {
    vehicleRegistry,
    player,
    effects,
    setMinutes: vi.fn<(minutes: number) => void>(),
    heat,
    fade: (then: () => void) => {
      then();
    },
    clearPolice,
    gunmen,
    arm,
    calm: vi.fn<() => void>(),
  };
  return { stage, remove, heat, clearPolice, clearGunmen, arm };
}

describe('local test helpers', () => {
  beforeEach(() => {
    clearLocalTestBonusFlag();
    useStore.getState().reset();
    vi.stubGlobal('location', { hostname: 'localhost', search: '' });
  });

  it('detects local test server hosts and excludes e2e runs', () => {
    expect(isLocalTest()).toBe(true);
    expect(isLocalTest('localhost', '')).toBe(true);
    expect(isLocalTest('127.0.0.1', '')).toBe(true);
    expect(isLocalTest('[::1]', '')).toBe(true);
    expect(isLocalTest('example.com', '?local-test')).toBe(true);
    expect(isLocalTest('localhost', '?e2e')).toBe(false);
    expect(isLocalTest('127.0.0.1', '?webgl&e2e')).toBe(false);
    expect(isLocalTest('dragon-tiger-hill.example.com', '')).toBe(false);
  });

  it('grants +100,000 HKD once per session and re-grants after clearing the flag', () => {
    const startCash = useStore.getState().save.cash;
    expect(ensureLocalTestCash()).toBe(true);
    expect(useStore.getState().save.cash).toBe(startCash + LOCAL_TEST_CASH);
    expect(sessionStorage.getItem(LOCAL_TEST_BONUS_KEY)).toBe('1');
    expect(ensureLocalTestCash()).toBe(false);
    expect(useStore.getState().save.cash).toBe(startCash + LOCAL_TEST_CASH);

    clearLocalTestBonusFlag();
    expect(ensureLocalTestCash()).toBe(true);
    expect(useStore.getState().save.cash).toBe(startCash + LOCAL_TEST_CASH * 2);
  });

  it('adds cash on demand', () => {
    const before = useStore.getState().save.cash;
    addLocalTestCash();
    expect(useStore.getState().save.cash).toBe(before + LOCAL_TEST_CASH);
  });

  it('skips cleanly through every mission into free roam', () => {
    const { stage, remove, heat, clearPolice, clearGunmen, arm } = createStage();
    const director = new Director(stage);
    flow.start();
    director.start(0, true);

    const quarryCar: Vehicle = Object.assign(Object.create(Object.prototype), {
      pinned: true,
      occupied: true,
      health: 100,
      position: new Vector3(),
    });
    for (let i = 0; i < MISSIONS.length; i++) {
      expect(director.mission?.id).toBe(MISSIONS[i].id);
      if (i === 0) {
        const quarry: Runner = Object.assign(Object.create(Runner.prototype), { car: quarryCar });
        director.quarry = quarry;
      }
      expect(director.skip()).toBe(true);
      expect(useStore.getState().save.chapter).toBe(i + 1);
    }

    expect(remove).toHaveBeenCalledWith(quarryCar);
    expect(clearGunmen).toHaveBeenCalled();
    expect(heat).toHaveBeenCalledWith(0);
    expect(clearPolice).toHaveBeenCalled();
    expect(arm).toHaveBeenCalledWith('pistol');
    expect(director.mission).toBeNull();
    expect(director.run).toBeNull();
    expect(world.get(Objective)?.text).toBe(m.roam);
    expect(director.skip()).toBe(false);
  });
});
