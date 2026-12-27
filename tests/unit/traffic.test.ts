import { World } from '@dimforge/rapier3d-compat';
import { MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { laneOf, LOCK, overlap, wayOver } from '../../src/actors/vehicles/crossings';
import { NET, onRoad } from '../../src/actors/vehicles/road-network';
import { type Driver, outsideStarSeafood, Traffic } from '../../src/actors/vehicles/traffic';
import { VehicleRegistry } from '../../src/actors/vehicles/vehicle-registry';
import { wrapPi } from '../../src/logic/math';
import { cloudAt } from '../../src/logic/smoke';
import { groundY, road, STEP } from '../../src/world/layout';
import { prepareFleet } from './traffic-fleet';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
beforeAll(prepareFleet);

it('only calls from the Star Seafood pavement and near lane, below the flyover', () => {
  expect(outsideStarSeafood(cloudAt(176, 4.56, -292.97))).toBe(true);
  expect(outsideStarSeafood(cloudAt(179.65, 4.4, -286.14))).toBe(true);
  expect(outsideStarSeafood(cloudAt(176, 12, -292.97))).toBe(false);
  expect(outsideStarSeafood(cloudAt(174, 4.4, -296))).toBe(false);
  expect(outsideStarSeafood(cloudAt(169, 4.4, -284))).toBe(false);
  expect(outsideStarSeafood(cloudAt(185, 4.4, -277))).toBe(false);
});

it('stops a car at the western end of Third Street and only recycles it out of sight', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  const traffic = new Traffic(registry, camera, 0);
  const last = 0;
  const edge = NET.edges().find((e) => {
    const a = NET.getEdgeAttributes(e);
    return a.road === 'THI' && a.to === last;
  });
  if (!edge) throw new Error('Missing westbound Third Street');
  const { car, x, z } = drive(traffic, registry, 'taxi', edge, 6 * STEP);
  camera.position.set(x + 115, car.position.y + 3, z - 44);
  camera.lookAt(car.position);
  for (let i = 0; i < 300; i++) {
    traffic.update(1 / 60, camera.position, null, 0);
    world.step();
    registry.sync(1 / 60, camera.position);
  }
  expect(registry.has(car)).toBe(true);
  // The west end curves uphill. Measure along the final lane up to the closure.
  const end = onRoad('THI', last, laneOf(edge));
  const beforeEnd = (p: { x: number; z: number }) => (p.x - end.x) * end.tx + (p.z - end.z) * end.tz;
  expect(beforeEnd(car.position)).toBeLessThan(beforeEnd({ x, z }) - 5);
  expect(beforeEnd(car.position)).toBeGreaterThanOrEqual(0);
  expect(car.speed).toBeLessThan(0.1);
  camera.lookAt(x + 200, car.position.y, z - 44);
  traffic.update(1 / 60, camera.position, null, 0);
  expect(registry.has(car)).toBe(false);
  world.free();
});

it('keeps a tram in the world but clears its interior when it encloses the camera', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const tram = registry.spawn('tram', 0, 4, 0, 0, false);
  const eye = tram.position.clone();
  eye.y += tram.model.centre;
  registry.sync(1 / 60, eye);
  expect(tram.mesh.visible).toBe(false);
  expect(registry.has(tram)).toBe(true);
  eye.x += 4;
  registry.sync(1 / 60, eye);
  expect(tram.mesh.visible).toBe(true);
  world.free();
});

it('goes round a minibus left standing in its lane', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const camera = new PerspectiveCamera();
  const traffic = new Traffic(registry, camera, 0);
  traffic.drivers.length = 0;
  for (const tram of registry.all.slice()) registry.remove(tram);
  const edge = NET.edges().find((e) => {
    const a = NET.getEdgeAttributes(e);
    return a.road === 'QRW' && a.to - a.from > 40;
  });
  if (!edge) throw new Error('Missing a long stretch of Queen’s Road West');
  const { from } = NET.getEdgeAttributes(edge);
  const [s, lane] = [from + 2, -road('QRW').hw * 0.48];
  const { x, y, z, tx, tz } = onRoad('QRW', s, lane);
  const heading = Math.atan2(tx, tz);
  const car = registry.spawn('taxi', x, y, z, heading, false);
  traffic.drivers.push({ car, edge, s, dir: 1, lane, x, z, heading, v: 8, want: 9, tram: false, bell: 0 });
  const there = onRoad('QRW', s + 12, lane);
  const bus = registry.spawn('minibus', there.x, there.y, there.z, heading, false);
  camera.position.set(x, y + 3, z);
  camera.lookAt(bus.position);
  const along = () => (car.position.x - bus.position.x) * tx + (car.position.z - bus.position.z) * tz;
  let nearest = Infinity;
  for (let i = 0; i < 900 && along() < 8; i++) {
    traffic.update(1 / 60, camera.position, null, 0);
    world.step();
    registry.sync(1 / 60, camera.position);
    const across = Math.abs((car.position.x - bus.position.x) * tz - (car.position.z - bus.position.z) * tx);
    if (Math.abs(along()) < bus.model.half[2] + car.model.half[2]) nearest = Math.min(nearest, across);
  }
  expect(along()).toBeGreaterThanOrEqual(8);
  expect(nearest).toBeGreaterThan(bus.model.half[0] + car.model.half[0]);
  world.free();
});

it('stops driving a car that has been shot to pieces', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const traffic = new Traffic(registry, new PerspectiveCamera(), 0);
  const car = registry.spawn('taxi', 0, 0, 0, 0, false);
  traffic.drivers.push({
    car,
    edge: '',
    s: 0,
    dir: 1,
    lane: 0,
    x: 0,
    z: 0,
    heading: 0,
    v: 8,
    want: 9,
    tram: false,
    bell: 0,
  });
  car.health = 0;
  traffic.update(1 / 60, car.position, null, 0);
  // simulated is what lets the game set it alight, and nobody drives it any more
  expect(car.simulated).toBe(true);
  expect(traffic.drivers.some((d) => d.car === car)).toBe(false);
  world.free();
});

it('leaves scooters at the kerb for anyone to take, never on a steep street, and puts another out for one that was taken', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const traffic = new Traffic(registry, new PerspectiveCamera(), 0);
  const wait = (x = 0, z = -200) => {
    for (let i = 0; i < 1200; i++) traffic.update(1 / 10, new Vector3(x, 12, z), null, 0);
    return registry.all.filter((v) => v.kind === 'scooter');
  };
  const parked = wait();
  expect(parked).toHaveLength(2);
  expect(parked.every((v) => v.simulated && !v.occupied)).toBe(true);
  traffic.adopt(parked[0]);
  expect(wait().filter((v) => v !== parked[0])).toHaveLength(2);
  // Western Street, Smithfield, Pokfield Road
  for (const [x, z] of [
    [180, -130],
    [-440, -100],
    [-430, 80],
  ])
    for (const { position: p, heading } of wait(x, z)) {
      const [ahead, behind] = [1, -1].map((d) => groundY(p.x + Math.sin(heading) * d, p.z + Math.cos(heading) * d));
      expect(Math.abs(ahead - behind) / 2).toBeLessThan(0.12);
    }
  world.free();
});

/** A sedan on rails at the origin, and another, simulated, that has it in mind. Says whether the first left its rails. */
function approach(registry: VehicleRegistry, x: number, z: number, heading: number, vx: number, vz: number) {
  const parked = registry.spawn('sedan', 0, 0, 0, 0, false);
  const car = registry.spawn('sedan', x, 0, z, heading, true);
  car.body.setLinvel({ x: vx, y: 0, z: vz }, true);
  registry.sync(0, car.position);
  registry.step(1 / 60, 0, new Map([[car, { throttle: 0, steer: 0, handbrake: false }]]));
  const released = parked.simulated;
  registry.remove(parked);
  registry.remove(car);
  return released;
}

it('turns traffic physical just before a car reaches it, and not for one passing alongside', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  // alongside, the same way and the other way
  expect(approach(registry, 2.8, 0, 0, 0, 15)).toBe(false);
  expect(approach(registry, 2.8, 0, Math.PI, 0, -15)).toBe(false);
  // from behind, nose first into its side, and sliding sideways into it
  expect(approach(registry, 0, -4.6, 0, 0, 15)).toBe(true);
  expect(approach(registry, -3.4, 0, Math.PI / 2, 8, 0)).toBe(true);
  expect(approach(registry, -2.3, 0, 0, 10, 0)).toBe(true);
  world.free();
});

/** Puts one vehicle of traffic on the street from one road's junction to the next, `before` metres short of it. */
function drive(traffic: Traffic, registry: VehicleRegistry, kind: 'taxi' | 'bus', edge: string, before: number) {
  const { road: id, from, to } = NET.getEdgeAttributes(edge);
  const dir = to > from ? 1 : -1;
  const [s, lane] = [to - (dir * before) / STEP, laneOf(edge)];
  const { x, y, z, tx, tz } = onRoad(id, s, lane);
  const heading = Math.atan2(tx * dir, tz * dir);
  const car = registry.spawn(kind, x, y, z, heading, false);
  const d: Driver = { car, edge, s, dir, lane, x, z, heading, v: 8, want: 9, tram: false, bell: 0 };
  traffic.drivers.push(d);
  return d;
}
const meets = (node: string, id: string) => NET.edges(node).some((e) => NET.getEdgeAttribute(e, 'road') === id);
/** The street from a junction with `other` to the one of `id` and `cross`. */
const street = (id: string, other: string, cross: string) => {
  const edge = NET.edges().find(
    (e) => NET.getEdgeAttribute(e, 'road') === id && meets(NET.source(e), other) && meets(NET.target(e), cross),
  );
  if (!edge) throw new Error(`No ${id} from ${other} to ${cross}`);
  return edge;
};

it.each([
  ['taxi', 6],
  ['bus', 5],
] as const)('slows a %s down for a corner and takes it in an arc', (kind, most) => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const traffic = new Traffic(registry, new PerspectiveCamera(), 0);
  const d = drive(traffic, registry, kind, street('WAT', 'QRW', 'DVR'), 50);
  // left into Des Voeux Road West
  d.turn = street('DVR', 'WAT', 'WHI');
  d.way = wayOver(d.car, d.edge, d.turn, d.lane);
  d.gone = (d.s - d.way.from) * d.dir * STEP;
  const start = d.heading;
  let [middle, sharpest] = [Infinity, 0];
  for (let i = 0; i < 1200 && d.way; i++) {
    const { x, z, heading } = d;
    traffic.update(1 / 60, d.car.position, d.car, 0);
    const turned = Math.abs(wrapPi(d.heading - heading));
    // nothing turns on the spot either
    sharpest = Math.max(sharpest, turned / Math.max(1e-6, Math.hypot(d.x - x, d.z - z)));
    if (Math.abs(wrapPi(d.heading - start)) < Math.PI / 4) middle = d.v;
  }
  expect(d.way).toBeNull();
  expect(Math.abs(wrapPi(d.heading - start))).toBeCloseTo(Math.PI / 2, 0);
  expect(middle).toBeLessThan(most);
  expect(middle).toBeGreaterThan(3);
  expect(1 / sharpest).toBeGreaterThan(d.car.wheelbase / Math.tan(LOCK));
  world.free();
});

it('drives on out of a short street with somebody queueing close behind', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const traffic = new Traffic(registry, new PerspectiveCamera(), 0);
  traffic.drivers.length = 0;
  for (const tram of registry.all.slice()) registry.remove(tram);
  // too short to stop before the next junction, so the way over that one begins behind the driver
  const edge = street('WES', 'CRW', 'DVR');
  const first = drive(traffic, registry, 'taxi', edge, 14);
  const second = drive(traffic, registry, 'taxi', edge, 14 + first.car.model.half[2] * 2 + 2);
  for (const d of [first, second]) d.v = 0;
  const focus = first.car.position.clone().setY(60);
  for (let i = 0; i < 60 * 12; i++) traffic.update(1 / 60, focus, null, 0);
  expect(first.edge).not.toBe(edge);
  world.free();
});

const place = (d: Driver) => ({ x: d.x, y: d.car.position.y, z: d.z, heading: d.heading });

it('lets one after the other over a junction, and the tram first', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  const traffic = new Traffic(registry, new PerspectiveCamera(), 0);
  const tram = traffic.drivers.find((d) => d.tram && d.dir === -1);
  if (!tram) throw new Error('No westbound tram');
  traffic.drivers.splice(0, traffic.drivers.length, tram);
  // Approach from the east so that the Water Street stop is beyond the junction.
  // Let the tram approach the same junction as the three cars, from 40 metres back.
  const crossing = NET.getEdgeAttribute(street('DVR', 'WHI', 'WAT'), 'to');
  Object.assign(tram, { s: crossing + 40 / STEP, v: 7.5 });
  const cars = [
    drive(traffic, registry, 'taxi', street('WAT', 'QRW', 'DVR'), 50),
    drive(traffic, registry, 'bus', street('WAT', 'CRW', 'DVR'), 50),
    drive(traffic, registry, 'taxi', street('DVR', 'WHI', 'WAT'), 60),
  ];
  // up in the air, or they would brake for whoever is there
  const focus = cars[0].car.position.clone().setY(60);
  let [touching, first] = [0, ''];
  const over = new Set<Driver>();
  for (let i = 0; i < 60 * 40; i++) {
    traffic.update(1 / 60, focus, null, 0);
    world.step();
    registry.sync(1 / 60, focus);
    for (const a of [tram, ...cars])
      for (const b of cars)
        if (a !== b && overlap(place(a), a.car.model.half, place(b), b.car.model.half)) touching += 1;
    for (const d of [tram, ...cars])
      if (d.claimed && !over.has(d)) {
        first ||= d.car.kind;
        over.add(d);
      }
  }
  expect(touching).toBe(0);
  expect(first).toBe('tram');
  expect(over.size).toBe(4);
  world.free();
});

it('goes on over a junction once a tram that somebody left standing there is gone', () => {
  const world = new World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 20;
  const registry = new VehicleRegistry(world, new MeshBasicNodeMaterial(), true);
  // just short of the middle of the junction with Water Street
  const spot = NET.getEdgeAttribute(street('DVR', 'WHI', 'WAT'), 'to') + 2;
  const p = onRoad('DVR', spot, -1.5);
  // from above, where every queue is in sight and nobody is cleared away
  const camera = new PerspectiveCamera();
  camera.position.set(p.x, p.y + 60, p.z);
  camera.lookAt(p.x, p.y, p.z + 0.1);
  const traffic = new Traffic(registry, camera, 25);
  const [tram] = traffic.drivers;
  traffic.take(tram.car);
  Object.assign(tram, { s: spot, v: 0 });
  const over = (seconds: number, throttle: number) => {
    const lever = new Map([[tram.car, { throttle, steer: 0, handbrake: false }]]);
    const [inside, through] = [new Set<Driver>(), new Set<Driver>()];
    for (let i = 0; i < 20 * seconds; i++) {
      traffic.update(1 / 20, camera.position, tram.car, 0, lever);
      world.step();
      registry.sync(1 / 20, camera.position);
      for (const d of traffic.drivers) {
        const far = Math.hypot(d.x - p.x, d.z - p.z);
        if (far < 12) inside.add(d);
        else if (far > 25 && inside.has(d)) through.add(d);
      }
    }
    return through.size;
  };
  over(15, 0);
  expect(over(40, 1)).toBeGreaterThan(4);
  world.free();
});
