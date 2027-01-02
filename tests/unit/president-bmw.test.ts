import { init, World } from '@dimforge/rapier3d-compat';
import { MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';

import { Traffic } from '../../src/actors/vehicles/traffic';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { simplifierReady } from '../../src/core/geometry/lod';
import { pointsFor, signalFor } from '../../src/logic/heat';
import {
  INITIAL_PRESIDENT_BMW,
  isOnHkuPremise,
  onPresidentBmwBoarded,
  onPresidentBmwDestroyed,
  onPresidentBmwSpawned,
  PRESIDENT_BMW_COOLDOWN,
  PRESIDENT_BMW_HEALTH,
  shouldSpawnPresidentBmw,
} from '../../src/logic/president-bmw';
import { COURT, MAIN } from '../../src/world/buildings/main-levels';
import { placeAt } from '../../src/world/layout';

const onCampus = (x: number, y: number, z: number) => isOnHkuPremise(x, y, z, placeAt(x, z)?.id ?? null);

beforeAll(async () => {
  await Promise.all([init(), simplifierReady]);
});

describe("President's BMW rules", () => {
  it('spawns once, waits 2 in-game hours after destruction, and triggers T8 once per spawn', () => {
    expect(PRESIDENT_BMW_COOLDOWN).toBe(120);
    expect(PRESIDENT_BMW_HEALTH).toBe(115);
    expect(shouldSpawnPresidentBmw(INITIAL_PRESIDENT_BMW, 480)).toBe(true);

    // First spawn at 08:00 (480 minutes).
    let state = onPresidentBmwSpawned();
    expect(shouldSpawnPresidentBmw(state, 480)).toBe(false);

    // First board triggers Signal 8 immediately.
    const first = onPresidentBmwBoarded(state, 0);
    state = first.state;
    expect(first.nextPoints).toBe(pointsFor(8));
    expect(signalFor(first.nextPoints ?? 0)).toBe(8);

    // Re-boarding after dodging T8 on the same spawn does NOT re-trigger.
    const second = onPresidentBmwBoarded(state, 0);
    expect(second.nextPoints).toBeNull();

    // Destruction at 08:30 (510) starts a 2-hour (120 min) cooldown until 10:30 (630).
    state = onPresidentBmwDestroyed(state, 510);
    expect(shouldSpawnPresidentBmw(state, 510)).toBe(false);
    expect(shouldSpawnPresidentBmw(state, 629.9)).toBe(false);
    expect(shouldSpawnPresidentBmw(state, 630)).toBe(true);

    // A chapter that sets the clock back does not keep it away for the rest of the day.
    expect(shouldSpawnPresidentBmw(state, 394)).toBe(true);

    // New spawn resets first-board T8 trigger.
    state = onPresidentBmwSpawned();
    const nextSpawnBoard = onPresidentBmwBoarded(state, 0);
    expect(nextSpawnBoard.nextPoints).toBe(pointsFor(8));

    // Never lowers an already-higher signal (T9/T10).
    const high = onPresidentBmwBoarded(onPresidentBmwSpawned(), pointsFor(10));
    expect(high.nextPoints).toBe(pointsFor(10));
  });

  it('distinguishes HKU campus premises from off-campus Hong Kong districts', () => {
    expect(onCampus(COURT.x, COURT.y, COURT.z)).toBe(true);
    expect(onCampus(MAIN.x, MAIN.y, MAIN.z)).toBe(true);
    expect(onCampus(14, 60, 88)).toBe(true); // Lily Pond
    expect(onCampus(240, 8, -200)).toBe(false); // Sai Ying Pun
    expect(onCampus(40, 3.2, -334)).toBe(false); // Western Cargo Pier
    expect(onCampus(148, 42, -73)).toBe(false); // King's College
  });

  it('dispatches an ambulance near HKU Main Building on PFL/UD without altering Star Seafood dispatch', () => {
    const world = new World({ x: 0, y: 0, z: 0 });
    const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
    const traffic = new Traffic(registry, new PerspectiveCamera(), 0);
    const target = { x: COURT.x, y: COURT.y, z: COURT.z };
    const ok = traffic.dispatchAmbulanceNear(target, new Vector3(COURT.x, COURT.y, COURT.z));
    expect(ok).toBe(true);
    const hkuAmb = traffic.drivers.find((d) => d.callTarget !== undefined);
    if (!hkuAmb) throw new Error('Expected HKU ambulance driver');
    expect(hkuAmb.car.kind).toBe('ambulance');
    expect(hkuAmb.call).toBe(15);
    expect(hkuAmb.callTarget).toBeDefined();

    // Star Seafood ambulance dispatch remains independent.
    const starOk = traffic.dispatchAmbulance(new Vector3(COURT.x, COURT.y, COURT.z));
    expect(starOk).toBe(true);
    world.free();
  });
});
