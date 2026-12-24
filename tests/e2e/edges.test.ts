/** Where the city ends and what stands in the way: the edge of the map, railings, and trams at the end of the line. */
import type { Page } from '@playwright/test';

import { expect, type Play, test } from './play';

async function begin(play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
}
type Way = 'run' | 'glide' | 'scooter' | 'coupe' | 'bus';
/** Goes straight ahead as fast as possible, and tells how far out and how far under the ground that led. */
const charge = (page: Page, way: Way, from: [x: number, y: number, z: number, heading: number], seconds: number) =>
  page.evaluate(
    ([how, [x, y, z, heading], time]) => {
      const { game } = window;
      const { player, vehicleRegistry, traffic, input } = game;
      const old = player.leave(() => false);
      if (old) vehicleRegistry.remove(old);
      traffic.update = () => undefined;
      const read = input.read.bind(input);
      let open = how === 'glide';
      input.read = (riding) => {
        const intent = read(riding);
        intent.y = -1;
        intent.held.sprint = true;
        intent.pressed.jump = open && player.position.y < y + 34;
        if (intent.pressed.jump) open = false;
        return intent;
      };
      if (how === 'run' || how === 'glide') {
        player.teleport(x, y + (how === 'glide' ? 35 : 0.4), z, heading);
        game.rig.snap(player.position, heading);
      } else player.board(vehicleRegistry.spawn(how, x, y + 0.3, z, heading, true));
      if (player.vehicle) player.position.set(x, y, z);
      const far = { x: 0, south: -Infinity, north: Infinity, jumps: 0 };
      const last = player.position.clone();
      for (let t = 0; t < time * 30; t++) {
        game.tick(1 / 30);
        const p = player.position;
        far.x = Math.max(far.x, Math.abs(p.x));
        far.south = Math.max(far.south, p.z);
        far.north = Math.min(far.north, p.z);
        if (p.distanceTo(last) > 6) far.jumps += 1;
        last.copy(p);
      }
      input.read = read;
      return { ...far, phase: game.stats().phase };
    },
    [way, from, seconds] as const,
  );

const WEST = -Math.PI / 2;
const EAST = Math.PI / 2;
for (const [name, way, from] of [
  ['on foot over the hill', 'run', [40, 182, 425, 0]],
  ['on foot to the east', 'run', [430, 101, 250, EAST]],
  ['on foot to the west', 'run', [-420, 62, 300, WEST]],
  ['by umbrella over a road closure', 'glide', [440, 36.5, -98, EAST]],
  ['by umbrella over Pok Fu Lam Road', 'glide', [-377, 67, 425, 0]],
  ['by umbrella over the harbour', 'glide', [445, 60, -330, EAST]],
  ['by scooter down the hill', 'scooter', [430, 101, 250, EAST]],
  ['by car around a road closure', 'coupe', [-377, 67, 425, -0.5]],
  ['by bus through a road closure', 'bus', [420, 3.7, -308, EAST]],
] as const)
  test(`nobody leaves the map ${name}`, async ({ page, play }) => {
    await begin(play);
    const far = await charge(page, way, [...from], 9);
    expect(far.phase).toBe('playing');
    expect(far.x).toBeLessThan(464.5);
    expect(far.south).toBeLessThan(444.5);
    expect(far.north).toBeGreaterThan(-380.5);
    expect(far.jumps).toBeLessThanOrEqual(1);
  });

test('whoever is outside or under the city is put back on a street once', async ({ page, play }) => {
  await begin(play);
  const trips = await page.evaluate(() => {
    const { game } = window;
    const { player, vehicleRegistry } = game;
    const settle = () => {
      let jumps = 0;
      const last = player.position.clone();
      for (let i = 0; i < 180; i++) {
        game.tick(1 / 30);
        if (player.position.distanceTo(last) > 3) jumps += 1;
        last.copy(player.position);
      }
      const { x, z } = player.position;
      return { jumps, inside: Math.abs(x) < 464 && z < 444 };
    };
    const out = [];
    for (const [x, y, z] of [
      [-600, 40, 300],
      [0, 150, 700],
      [98, 20, 5],
    ]) {
      player.teleport(x, y, z);
      out.push(settle());
      const v = vehicleRegistry.spawn('scooter', x, y, z, 0, true);
      player.board(v);
      player.position.set(x, y, z);
      out.push(settle());
      player.leave(() => false);
      vehicleRegistry.remove(v);
    }
    return out;
  });
  for (const t of trips) {
    expect(t.jumps).toBe(1);
    expect(t.inside).toBe(true);
  }
});

/**
 * One of every fence, railing and low wall: where it stands, which way leads through it, and how far back to start. A low
 * one on a roof may be jumped, because gliding off roofs is part of the game.
 */
const BARS: Record<
  string,
  { at: [x: number, y: number, z: number]; way: number; back: number; cars?: boolean; low?: boolean }
> = {
  'pavement railing': { at: [-350, 4.6, -240.7], way: 0, back: 7, cars: true },
  'flyover parapet': { at: [0, 0, 0], way: 0, back: 5, cars: true },
  'hillside railing': { at: [0, 0, 0], way: 0, back: 5, cars: true },
  'forecourt wall': { at: [98, 55.1, -43.2], way: Math.PI, back: 6, cars: true },
  'stair railing': { at: [15.06, 58.1, 70.9], way: Math.PI / 2, back: 4 },
  'roof balustrade': { at: [106, 60.1, -44.5], way: 0, back: 3, low: true },
  'pavement beside a road closure': { at: [464, 3.8, -302.4], way: Math.PI / 2, back: 8, cars: true },
  'fence on the hill': { at: [464, 91, 250], way: Math.PI / 2, back: 8, cars: true },
};
for (const [name, bar] of Object.entries(BARS))
  test(`nobody gets through the ${name}`, async ({ page, play }) => {
    await begin(play);
    const through = await page.evaluate(
      ([kind, { at, way, back, cars, low }]) => {
        const { game, streets } = window;
        const { player, vehicleRegistry, traffic, input } = game;
        traffic.update = () => undefined;
        let [spot, heading] = [{ x: at[0], y: at[1], z: at[2] }, way];
        for (const [on, road, i, off] of [
          ['flyover parapet', 'FLY', 60, 4.35],
          ['hillside railing', 'HAT', 74, -4.95],
        ] as const)
          if (kind === on) {
            const [q, mid] = [streets.onRoad(road, i, off), streets.onRoad(road, i, 0)];
            spot = q;
            heading = Math.atan2(q.x - mid.x, q.z - mid.z);
          }
        const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
        const read = input.read.bind(input);
        let leap = false;
        input.read = (riding) => {
          const intent = read(riding);
          intent.y = -1;
          intent.held.sprint = true;
          // never while in the air, because that opens the umbrella
          intent.pressed.jump = leap && player.grounded;
          return intent;
        };
        const out: Record<string, number> = {};
        for (const how of [
          'run',
          ...(low ? [] : (['jump'] as const)),
          ...(cars ? (['scooter', 'coupe'] as const) : []),
        ] as const) {
          const old = player.leave(() => false);
          if (old) vehicleRegistry.remove(old);
          const [x, z] = [spot.x - dx * back, spot.z - dz * back];
          leap = how === 'jump';
          if (how === 'run' || how === 'jump') player.teleport(x, spot.y + 0.3, z, heading);
          else {
            const car = vehicleRegistry.spawn(how, x, spot.y + 0.3, z, heading, true);
            car.body.setLinvel({ x: dx * 20, y: 0, z: dz * 20 }, true);
            player.board(car);
          }
          game.rig.snap(player.position, heading);
          let most = -Infinity;
          for (let i = 0; i < 90; i++) {
            game.tick(1 / 30);
            const p = player.position;
            // a rail ends somewhere, so only what happens in front of this piece counts
            if (Math.abs((p.x - spot.x) * dz - (p.z - spot.z) * dx) > 3) break;
            most = Math.max(most, (p.x - spot.x) * dx + (p.z - spot.z) * dz);
          }
          out[how] = most;
        }
        return out;
      },
      [name, bar] as const,
    );
    for (const [how, metres] of Object.entries(through)) expect(metres, how).toBeLessThan(0.5);
  });

test('a tram waits at the end of the line and never turns round in front of anyone', async ({ page, play }) => {
  await begin(play);
  const { turned, waited, back } = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, traffic } = game;
    const tram = traffic.drivers.find((d) => d.tram && d.dir === 1);
    if (!tram) throw new Error('no tram');
    player.teleport(440, 4.6, -238, Math.PI / 2);
    game.rig.snap(player.position, Math.PI / 2);
    tram.s = 445;
    const start = streets.onRoad('DVR', tram.s, tram.lane);
    [tram.x, tram.z, tram.heading] = [start.x, start.z, Math.PI / 2];
    let most = 0;
    for (let i = 0; i < 600; i++) {
      game.tick(1 / 30);
      most = Math.max(most, Math.abs(streets.wrapPi(tram.car.heading - Math.PI / 2)));
    }
    const speed = tram.v;
    player.teleport(98, 55.3, -36, 0);
    game.rig.snap(player.position, 0);
    for (let i = 0; i < 600; i++) game.tick(1 / 30);
    return { turned: most, waited: speed, back: { dir: tram.dir, heading: tram.car.heading } };
  });
  expect(turned).toBeLessThan(0.3);
  expect(waited).toBeLessThan(0.5);
  expect(back.dir).toBe(-1);
  expect(back.heading).toBeCloseTo(-Math.PI / 2, 1);
});
