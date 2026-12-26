/** Where the city ends and what stands in the way: the edge of the map, railings, and trams at the end of the line. */
import type { Page } from '@playwright/test';

import { TRAM_STOPS } from '../../src/world/streets/tram-stops';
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
      [1.5, 20, -33],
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
 * Runs at every street closure, and looks along the whole edge of the map. Where the world stops there has to be
 * something to see: an edge with nothing drawn on it is an invisible wall.
 */
test('the world stops only where something can be seen to stop it', async ({ page, play }) => {
  await begin(play);
  const found = await page.evaluate(() => {
    const { game, streets } = window;
    const { CLOSURES, closed, EDGE } = streets;
    const { player, traffic, input } = game;
    // the sides on land, each with the way out of it
    const sides = [
      { axis: 0, at: EDGE.minX, out: -1, from: -342, to: EDGE.maxZ },
      { axis: 0, at: EDGE.maxX, out: 1, from: -342, to: EDGE.maxZ },
      { axis: 2, at: EDGE.maxZ, out: 1, from: EDGE.minX, to: EDGE.maxX },
    ];
    const near: number[][][] = [];
    for (const { position, index } of game.survey())
      for (let t = 0; t < index.length; t += 3) {
        const tri = [0, 1, 2].map((c) => [0, 1, 2].map((a) => position[index[t + c] * 3 + a]));
        const at = (p: number[]) =>
          sides.some((s) => Math.abs(p[s.axis] - s.at) < 4) ||
          CLOSURES.some((c) => Math.hypot(p[0] - c.x, p[2] - c.z) < c.half + 8);
        if (tri.some(at)) near.push(tri);
      }
    /**
     * Metres from a point on the ground to the first thing drawn, going level one way, at any height a body has. Each
     * triangle is cut by the upright plane through that line, so a rail of any thinness counts.
     */
    const gap = ([dx, dz]: number[], p: number[]) => {
      const [low, high] = [p[1] + 0.2, p[1] + 1.6];
      /** How far along the line, how far up, and how far to the side of it. */
      const flat = (q: number[]) => [
        (q[0] - p[0]) * dx + (q[2] - p[2]) * dz,
        q[1],
        (q[2] - p[2]) * dx - (q[0] - p[0]) * dz,
      ];
      let best = Infinity;
      for (const tri of near) {
        const points = tri.map(flat);
        const cut: number[][] = [];
        for (let e = 0; e < 3; e++) {
          const [a, b] = [points[e], points[(e + 1) % 3]];
          if (a[2] > 0 === b[2] > 0) continue;
          const t = a[2] / (a[2] - b[2]);
          cut.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
        if (cut.length < 2) continue;
        const [[f0, y0], [f1, y1]] = cut[0][1] < cut[1][1] ? cut : [cut[1], cut[0]];
        if (y1 < low || y0 > high) continue;
        for (const y of [Math.max(low, y0), Math.min(high, y1)]) {
          const far = y1 > y0 ? f0 + ((f1 - f0) * (y - y0)) / (y1 - y0) : Math.min(f0, f1);
          if (far >= 0 && far < best) best = far;
        }
      }
      return best;
    };
    const bare: string[] = [];
    for (const side of sides)
      for (let w = side.from + 0.5; w < side.to; w += 1) {
        const y = side.axis ? streets.groundY(w, side.at) : streets.groundY(side.at, w);
        /** A point `back` metres inside the edge. */
        const inside = (back: number) => {
          const u = side.at - side.out * back;
          return side.axis ? [w, y, u] : [u, y, w];
        };
        const [x, , z] = inside(8);
        const way = { x: side.axis ? 0 : side.out, y: 0, z: side.axis ? side.out : 0 };
        // where a body coming from inside is stopped, by the same solids that stop it
        // behind the barriers of a closure there is nowhere to come from
        if (closed(x, z) > 0) continue;
        const solid = streets.castWorld(game.physics, { x, y: y + 0.6, z }, way, 9, 0xffff);
        if (solid === null) bare.push(`nothing solid at ${x}, ${z}`);
        // stopped well short, it is by something in the city; at the edge itself, something there has to show it
        else if (8 - solid < 1 && gap([way.x, way.z], inside(1.5)) > 2.5) bare.push(`${x}, ${z}`);
      }
    traffic.update = () => undefined;
    const read = input.read.bind(input);
    input.read = (riding) => {
      const intent = read(riding);
      intent.y = -1;
      intent.held.sprint = true;
      return intent;
    };
    const stops: { where: string; along: number; gap: number }[] = [];
    for (const c of CLOSURES) {
      const { road, half, tx, tz } = c;
      for (const off of [1 - half, -road.hw / 2, 0, road.hw / 2, half - 1]) {
        const [x, z] = [c.x - tx * 12 - tz * off, c.z - tz * 12 + tx * off];
        const heading = Math.atan2(tx, tz);
        player.teleport(x, streets.groundY(x, z) + 0.4, z, heading);
        game.rig.snap(player.position, heading);
        for (let t = 0; t < 150; t++) game.tick(1 / 30);
        const p = player.position;
        const along = (p.x - c.x) * tx + (p.z - c.z) * tz;
        stops.push({ where: `${road.id} ${c.way} at ${off}`, along, gap: gap([tx, tz], [p.x, p.y, p.z]) });
      }
    }
    return { bare, stops };
  });
  expect(found.bare).toEqual([]);
  expect(found.stops.length).toBeGreaterThan(30);
  expect(found.stops.filter((s) => s.along < -3.5 || s.along > 0 || s.gap > 1)).toEqual([]);
});

/**
 * One of every fence, railing and low wall: where it stands, which way leads through it, and how far back to start. A low
 * one on a roof may be jumped, because gliding off roofs is part of the game. One marked `vault` has somewhere to stand
 * behind it, so a jump takes you over. A car at 20 m/s is meant to go through one marked `breaks`, a slower one not.
 */
const BARS: Record<
  string,
  {
    at: [x: number, y: number, z: number];
    way: number;
    back: number;
    cars?: boolean;
    low?: boolean;
    vault?: boolean;
    breaks?: boolean;
  }
> = {
  'pavement railing': { at: [-350, 4.6, -240.7], way: 0, back: 7, cars: true, vault: true, breaks: true },
  'flyover parapet': { at: [0, 0, 0], way: 0, back: 5, cars: true },
  'hillside railing': { at: [0, 0, 0], way: 0, back: 5, cars: true, vault: true },
  'forecourt wall': { at: [-23, 55.1, -68.2], way: Math.PI, back: 6, cars: true },
  // Halfway up the 14 m flight to Sun Yat-sen Place. The west rail faces open ground, the east rail faces James Lee.
  'stair railing': { at: [-46.06, 58.1, 70.9], way: -Math.PI / 2, back: 4, vault: true },
  'roof balustrade': { at: [8.9, 60.1, -68.5], way: 0, back: 3, low: true },
  'pavement beside a road closure': { at: [464, 3.8, -302.4], way: Math.PI / 2, back: 8, cars: true },
  'fence on the hill': { at: [464, 91, 250], way: Math.PI / 2, back: 8, cars: true },
};
for (const [name, bar] of Object.entries(BARS))
  test(`nobody gets through the ${name}`, async ({ page, play }) => {
    await begin(play);
    const through = await page.evaluate(
      ([kind, { at, way, back, cars, low, breaks }]) => {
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
          ...(cars ? (['scooter'] as const) : []),
          // before the fast one, which leaves a gap
          ...(breaks ? (['slow coupe'] as const) : []),
          ...(cars ? (['coupe'] as const) : []),
        ] as const) {
          const old = player.leave(() => false);
          if (old) vehicleRegistry.remove(old);
          // the slow one gets a short run, as full throttle would soon make it a fast one
          const [from, speed] = how === 'slow coupe' ? [3.5, 8] : [back, 20];
          const [x, z] = [spot.x - dx * from, spot.z - dz * from];
          leap = how === 'jump';
          if (how === 'run' || how === 'jump') player.teleport(x, spot.y + 0.3, z, heading);
          else {
            const kindOf = how === 'slow coupe' ? 'coupe' : how;
            const car = vehicleRegistry.spawn(kindOf, x, spot.y + 0.3, z, heading, true);
            car.body.setLinvel({ x: dx * speed, y: 0, z: dz * speed }, true);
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
    for (const [how, metres] of Object.entries(through))
      if ((how === 'jump' && bar.vault) || (how === 'coupe' && bar.breaks)) expect(metres, how).toBeGreaterThan(0.5);
      else expect(metres, how).toBeLessThan(0.5);
  });

test('a tram waits at the end of the line and never turns round in front of anyone', async ({ page, play }) => {
  await begin(play);
  const terminus = TRAM_STOPS.at(-1);
  if (!terminus) throw new Error('no eastbound terminus');
  const { turned, waited, back } = await page.evaluate((stop) => {
    const { game, streets } = window;
    const { player, traffic } = game;
    const tram = traffic.drivers.find((d) => d.tram && d.dir === 1);
    if (!tram) throw new Error('no tram');
    const berth = streets.onRoad('DVR', stop, 11);
    player.teleport(berth.x, berth.y + 0.2, berth.z, Math.PI / 2);
    game.rig.snap(player.position, Math.PI / 2);
    tram.s = stop - 14;
    const start = streets.onRoad('DVR', tram.s, tram.lane);
    [tram.x, tram.z, tram.heading] = [start.x, start.z, Math.PI / 2];
    let most = 0;
    for (let i = 0; i < 600; i++) {
      game.tick(1 / 30);
      most = Math.max(most, Math.abs(streets.wrapPi(tram.car.heading - Math.PI / 2)));
    }
    const speed = tram.v;
    player.teleport(1.5, 55.3, -61, 0);
    game.rig.snap(player.position, 0);
    for (let i = 0; i < 600; i++) game.tick(1 / 30);
    return { turned: most, waited: speed, back: { dir: tram.dir, heading: tram.car.heading } };
  }, terminus.s);
  expect(turned).toBeLessThan(0.3);
  expect(waited).toBeLessThan(0.5);
  expect(back.dir).toBe(-1);
  expect(back.heading).toBeCloseTo(-Math.PI / 2, 1);
});

test('the trees on Lung Fu Shan are solid', async ({ play }) => {
  await play.open();
  const trunks = await play.page.evaluate(() => {
    let found = 0;
    window.game.physics.forEachCollider((c) => {
      // only cylinders have both, out here
      if ('halfHeight' in c.shape && 'radius' in c.shape && c.translation().z > 150 && c.radius() > 0.2) found += 1;
    });
    return found;
  });
  expect(trunks).toBeGreaterThan(150);
});

test('the umbrella opens in any jump, and keeps coming down against a road closure', async ({ page, play }) => {
  await begin(play);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { player, input } = game;
    game.traffic.update = () => undefined;
    const read = input.read.bind(input);
    let [press, forward] = [false, 0];
    input.read = (riding) => {
      const intent = read(riding);
      intent.pressed.jump = press;
      intent.y = -forward;
      press = false;
      return intent;
    };
    const run = (n: number) => {
      for (let i = 0; i < n; i++) game.tick(1 / 30);
    };
    const jump = () => {
      press = true;
      run(1);
    };
    player.teleport(1.5, 55.4, -55, 0);
    run(20);
    jump();
    run(8);
    jump();
    const opened = player.mode === 'glide';
    player.teleport(458, 40, -308, Math.PI / 2);
    game.rig.snap(player.position, Math.PI / 2);
    run(10);
    jump();
    forward = 1;
    run(60);
    const from = player.position.y;
    run(60);
    return { opened, mode: player.mode, out: player.position.x, dropped: from - player.position.y };
  });
  expect(seen.opened).toBe(true);
  expect(seen.mode).toBe('glide');
  expect(seen.out).toBeGreaterThan(462);
  expect(seen.dropped).toBeGreaterThan(2.5);
});

test('Space takes you over a pavement railing, however you come at it', async ({ page, play }) => {
  await begin(play);
  const failed = await page.evaluate(() => {
    const { game, streets } = window;
    const { player } = game;
    game.traffic.update = () => undefined;
    let glided = false;
    const ticks = (n: number) => {
      for (let i = 0; i < n; i++) {
        game.tick(1 / 30);
        glided ||= player.mode === 'glide';
      }
    };
    // the keys themselves, through the game's own listeners, then time passes
    const hold = (code: string, down: boolean, n = 0) => {
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
      ticks(n);
    };
    const press = () => {
      hold('Space', true, 1);
      hold('Space', false);
    };
    const out: string[] = [];
    for (const [road, edgeAt] of [
      ['QRW', 5.8],
      ['CRW', 8.3],
    ] as const)
      for (const side of [1, -1])
        for (const [how, back, keys, presses] of [
          ['without Space', 0.9, ['KeyW'], 0],
          ['standing against it', 0.5, [], 1],
          ['pressed twice', 0.5, [], 2],
          ['walking', 0.9, ['KeyW'], 2],
          ['running', 2.2, ['KeyW', 'ShiftLeft'], 2],
          ['after a hop from too far off', 2, ['KeyW'], 2],
        ] as const) {
          // from the carriageway towards the pavement, or the other way about
          const [mid, edge] = [streets.onRoad(road, 70, 0), streets.onRoad(road, 70, side * edgeAt)];
          const heading = Math.atan2(edge.x - mid.x, edge.z - mid.z) + (side > 0 ? 0 : Math.PI);
          const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
          player.teleport(edge.x - dx * back, edge.y + 0.4, edge.z - dz * back, heading);
          game.rig.snap(player.position, heading);
          ticks(20);
          glided = false;
          for (const key of keys) hold(key, true);
          if (keys.length > 0) ticks(2);
          if (presses > 0) press();
          ticks(7);
          if (presses > 1) press();
          ticks(30);
          for (const key of keys) hold(key, false);
          const over = (player.position.x - edge.x) * dx + (player.position.z - edge.z) * dz;
          // without Space the rail has to stop you, or nothing here is being tested
          if ((presses ? over < 0.2 : over > 0) || glided)
            out.push(`${road} ${side} ${how}: ${over.toFixed(2)} m, glided ${glided}`);
        }
    return out;
  });
  expect(failed).toEqual([]);
});

test('an umbrella passes over the wall north of the Main Building, and a walker does not', async ({ play }) => {
  await begin(play);
  const reached = await play.page.evaluate(() => {
    const { game } = window;
    const { player, input } = game;
    game.traffic.update = () => undefined;
    const read = input.read.bind(input);
    input.read = (riding) => ({ ...read(riding), x: 0, y: -1 });
    return (['glide', 'foot'] as const).map((mode) => {
      // heading north, a little above the top of the wall or on the ground before it
      player.teleport(-14, mode === 'glide' ? 56.4 : 55.3, -65.2, Math.PI);
      game.rig.snap(player.position, Math.PI);
      player.mode = mode;
      if (mode === 'glide') player.velocity.set(0, 0, -9);
      for (let t = 0; t < 45; t++) game.tick(1 / 30);
      return player.position.z;
    });
  });
  expect(reached[0]).toBeLessThan(-69);
  expect(reached[1]).toBeGreaterThan(-68.2);
});
