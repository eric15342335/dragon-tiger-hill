import { ColliderDesc, init, World } from '@dimforge/rapier3d-compat';
import { BufferGeometry, MeshBasicNodeMaterial } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';

import { Vehicle } from '../../src/actors/vehicles/vehicle';
import { EVERYTHING, GROUP, groups } from '../../src/core/physics';

const STEP = 1 / 60;
const geometry = new BufferGeometry();
const SCOOTER: ConstructorParameters<typeof Vehicle>[1] = {
  geometry,
  far: geometry,
  name: '',
  zh: '',
  seat: [0, 0, 0],
  tyres: 'road' as const,
  wheels: [
    { x: 0, y: 0.27, z: 0.74, r: 0.27, w: 0.12 },
    { x: 0, y: 0.27, z: -0.62, r: 0.27, w: 0.12 },
  ],
  half: [0.3, 0.34, 0.95],
  centre: 0.62,
  mass: 260,
  power: 2000,
  top: 29,
  grip: 2.4,
};

const SALOON: typeof SCOOTER = {
  ...SCOOTER,
  wheels: [-0.75, 0.75].flatMap((x) => [1.35, -1.35].map((z) => ({ x, y: 0.32, z, r: 0.32, w: 0.2 }))),
  half: [0.85, 0.6, 2.2],
  centre: 0.85,
  mass: 1400,
  power: 9000,
  top: 44,
  grip: 2.1,
};

/** Endless flat ground with one vehicle on it. */
function track(kind: 'scooter' | 'sedan') {
  const world = new World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  world.createCollider(
    ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0).setCollisionGroups(groups(GROUP.world, EVERYTHING)),
  );
  const model = kind === 'scooter' ? SCOOTER : SALOON;
  return { world, v: new Vehicle(kind, model, world, new MeshBasicNodeMaterial(), 0, 0.1, 0, 0, true) };
}
/** Metres to come to rest from 15 m/s, and how far it tips on the way, as the cosine of the angle. */
function stop(kind: 'scooter' | 'sedan', input: { throttle: number; handbrake: boolean }, wet: number) {
  const { world, v } = track(kind);
  let upright = 1;
  const run = (hands: Parameters<typeof v.drive>[0]) => {
    v.drive(hands, wet, STEP);
    world.step();
    v.remember();
    v.sync();
    const { x, z } = v.body.rotation();
    upright = Math.min(upright, 1 - 2 * (x * x + z * z));
  };
  for (let i = 0; i < 60; i++) run({ throttle: 0, steer: 0, handbrake: false });
  v.body.setLinvel({ x: 0, y: 0, z: 15 }, true);
  const from = v.position.z;
  do run({ ...input, steer: 0 });
  while (v.speed > 1.2);
  return { metres: v.position.z - from, upright };
}

describe('the body of a scooter', () => {
  beforeAll(() => init());
  it.each([0, 1, -1])('is drawn up on its wheels, not sunk into the road, steering %d', (steer) => {
    const { world, v } = track('scooter');
    for (let i = 0; i < 240; i++) {
      v.drive({ throttle: v.speed < 8 ? 1 : 0, steer: i < 120 ? 0 : steer, handbrake: false }, 0, STEP);
      world.step();
      v.remember();
      v.sync();
    }
    // the ground is at nought, and so should the model's own floor be, however far it leans
    expect(Math.abs(v.mesh.position.y)).toBeLessThan(0.04);
  });
});

/** Holds a speed with the bars hard over, and reports the circle it really rides. */
function circle(speed: number) {
  const { world, v } = track('scooter');
  const ride = (steer: number, seconds: number) => {
    let turned = 0;
    let upright = 1;
    for (let t = 0; t < seconds; t += STEP) {
      const before = v.heading;
      v.drive({ throttle: v.speed < speed ? 1 : 0, steer, handbrake: false }, 0, STEP);
      world.step();
      v.remember();
      v.sync();
      const by = v.heading - before;
      turned += Math.abs(Math.atan2(Math.sin(by), Math.cos(by)));
      const { x, z } = v.body.rotation();
      upright = Math.min(upright, 1 - 2 * (x * x + z * z));
    }
    return { rate: turned / seconds, tilt: Math.acos(upright) };
  };
  ride(0, 1);
  v.body.setLinvel({ x: 0, y: 0, z: speed }, true);
  ride(1, 1);
  const { rate, tilt } = ride(1, 1);
  return { radius: v.speed / rate, tilt };
}

describe('riding a scooter', () => {
  beforeAll(() => init());
  it.each([
    [8, 4],
    [12, 8.5],
    [20, 21.5],
  ])('at %i m/s it turns within %f metres without falling over', (speed, most) => {
    const { radius, tilt } = circle(speed);
    expect(radius).toBeLessThan(most);
    expect(radius).toBeGreaterThan(most / 2);
    expect(tilt).toBeLessThan(0.85);
  });
});

describe('braking from 54 km/h', () => {
  beforeAll(() => init());
  it.each([
    ['sedan', 11.5],
    ['scooter', 23],
  ] as const)('stops a %s within %f metres, upright, with either brake and in the rain', (kind, most) => {
    const pedal = stop(kind, { throttle: -1, handbrake: false }, 0);
    const lever = stop(kind, { throttle: 0, handbrake: true }, 0);
    const wet = stop(kind, { throttle: -1, handbrake: false }, 1);
    for (const { metres, upright } of [pedal, lever, wet]) {
      expect(metres).toBeLessThan(most);
      expect(upright).toBeGreaterThan(0.97);
    }
  });
});

describe('several physics steps in one drawn frame', () => {
  beforeAll(() => init());
  it('counts the hardest knock of any step, not only what is left of it at the end', () => {
    const { v } = track('sedan');
    const speed = (z: number) => {
      v.body.setLinvel({ x: 0, y: 0, z }, true);
      v.remember();
    };
    speed(20);
    v.sync();
    speed(5);
    speed(12);
    v.sync();
    expect(v.impact).toBeCloseTo(15, 3);
    // and only once
    v.remember();
    v.sync();
    expect(v.impact).toBe(0);
  });
  it('knows at every step where it has got to and how fast', () => {
    const { world, v } = track('sedan');
    v.body.setLinvel({ x: 0, y: 0, z: 45 }, true);
    for (let i = 0; i < 6; i++) {
      v.remember();
      world.step();
    }
    v.remember();
    expect(v.position.z).toBeCloseTo(v.body.translation().z, 3);
    expect(v.position.z).toBeGreaterThan(4);
    expect(v.speed).toBeGreaterThan(40);
  });
});

it('takes half the damage from a shot when it is a double-decker', () => {
  const left = (['bus', 'scooter', 'sedan'] as const).map((kind) => {
    const world = new World({ x: 0, y: -9.81, z: 0 });
    const v = new Vehicle(kind, SALOON, world, new MeshBasicNodeMaterial(), 0, 0.1, 0, 0, true);
    v.shot(10);
    const health = v.health;
    v.shot(1000);
    world.free();
    return [health, v.health];
  });
  expect(left).toEqual([
    [95, 0],
    [90, 0],
    [90, 0],
  ]);
});

it('finds the same place beside it again on a steep street', () => {
  const { world, v } = track('sedan');
  // Western Street climbs 41% in places
  v.body.setRotation({ x: Math.sin(-0.2), y: 0, z: 0, w: Math.cos(0.2) }, true);
  v.remember();
  v.sync();
  const place = { x: 1.1, z: 2.9 };
  expect(v.local(place).along).toBeCloseTo(2.9);
  expect(v.beside(v.local(place), 0)).toMatchObject({ x: expect.closeTo(1.1), z: expect.closeTo(2.9) });
  world.free();
});
