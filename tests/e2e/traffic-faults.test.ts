/** Faults between people, vehicles and what is drawn on them, each set up directly. */
import type { Page } from '@playwright/test';

import { CROSSINGS, JUNCTIONS } from '../../src/world/streets/junctions';
import { expect, type Play, test } from './play';

/** Free roam on the forecourt, with one pedestrian standing beside the player and the traffic out of the way. */
async function bystander(page: Page, play: Play) {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(5);
  await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(-10.5, 55.4, -60);
    for (let i = 0; i < 1200 && !game.crowd.walks.length; i++) game.tick(1 / 60);
    const walk = game.crowd.walks[0];
    walk.agent.teleport({ x: 1.5, y: 55.4, z: -60 });
    walk.agent.resetMoveTarget();
    walk.still = 30;
    walk.scared = 0;
    for (let i = 0; i < 30; i++) game.tick(1 / 60);
  });
}

test('nothing is asked of the walking crowd for somebody who has just been run over', async ({ page, play }) => {
  await bystander(page, play);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const walk = game.crowd.walks[0];
    const { x, y, z } = walk.person.root.position;
    const car = game.vehicleRegistry.spawn('taxi', x, y, z - 2.5, 0, true);
    car.body.setLinvel({ x: 0, y: 0, z: 14 }, true);
    let after = 0;
    for (const name of ['position', 'teleport', 'requestMoveTarget'] as const) {
      const real = walk.agent[name].bind(walk.agent);
      Object.assign(walk.agent, {
        [name]: (to: { x: number; y: number; z: number }) => {
          if (walk.dead >= 0) after += 1;
          return real(to);
        },
      });
    }
    for (let i = 0; i < 30; i++) game.tick(1 / 60);
    return { dead: walk.dead >= 0, after };
  });
  expect(seen).toEqual({ dead: true, after: 0 });
});

test('a detour round a vehicle is given up once the vehicle has gone', async ({ page, play }) => {
  await bystander(page, play);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const walk = game.crowd.walks[0];
    const at = walk.agent.position();
    // at the corner of a car that has since driven away
    walk.still = 0;
    walk.resume = { x: at.x + 6, y: at.y, z: at.z };
    walk.agent.requestMoveTarget(at);
    game.crowd.update(1 / 60, game.player.position, [], null, 0);
    return { resume: walk.resume, onward: walk.agent.target().x - at.x };
  });
  expect(seen.resume).toBeNull();
  expect(seen.onward).toBeGreaterThan(4);
});

test('where somebody stands is read once, however many vehicles are about', async ({ page, play }) => {
  await bystander(page, play);
  const reads = await page.evaluate(() => {
    const { game } = window;
    const walk = game.crowd.walks[0];
    const { x, y, z } = walk.agent.position();
    const cars = [-4, 4].flatMap((dx) =>
      [-5, 0, 5].map((dz) => game.vehicleRegistry.spawn('taxi', x + dx, y, z + dz, 0, false)),
    );
    let count = 0;
    const real = walk.agent.position.bind(walk.agent);
    walk.agent.position = () => {
      count += 1;
      return real();
    };
    game.crowd.update(1 / 60, game.player.position, cars, null, 0);
    return count;
  });
  expect(reads).toBe(1);
});

test('through a scope nobody far down the street disappears', async ({ page, play }) => {
  await bystander(page, play);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { camera, crowd, player } = game;
    const walk = crowd.walks[0];
    crowd.wound(walk, Infinity);
    walk.dead = 31;
    camera.position.copy(player.position);
    camera.lookAt(player.position.x + 1, player.position.y, player.position.z);
    camera.updateMatrixWorld();
    const kept = (away: number, scoped: boolean) => {
      walk.person.root.position.set(player.position.x + away, player.position.y, player.position.z);
      crowd.scoped = scoped;
      crowd.update(1 / 60, player.position, [], null, 0);
      return crowd.walks.includes(walk);
    };
    return { far: kept(140, true), farther: kept(210, true), lowered: kept(140, false) };
  });
  expect(seen).toEqual({ far: true, farther: true, lowered: false });
});

test('being put somewhere else folds the umbrella', async ({ page, play }) => {
  await bystander(page, play);
  const open = await page.evaluate(() => {
    const { player } = window.game;
    player.mode = 'glide';
    player['canopy'].visible = true;
    player.teleport(-10.5, 55.4, -60);
    return player['canopy'].visible;
  });
  expect(open).toBe(false);
});

test('a kick cut short by getting into a car does not hold you when you get out', async ({ page, play }) => {
  await bystander(page, play);
  const busy = await page.evaluate(() => {
    const { game } = window;
    const car = game.vehicleRegistry.spawn('taxi', -10.5, 55.4, -56, 0, true);
    game.player.act('kick', 0.6);
    game.player.board(car);
    for (let i = 0; i < 120; i++) game.tick(1 / 60);
    game.player.leave(() => false);
    return game.player.busy;
  });
  expect(busy).toBe(0);
});

test('the lettering on a scooter rides with its body', async ({ page, play }) => {
  await bystander(page, play);
  const rose = await page.evaluate(() => {
    const { vehicleRegistry } = window.game;
    const scooter = vehicleRegistry.spawn('scooter', -10.5, 55.4, -56, 0, true);
    const lettering = vehicleRegistry['lettering'];
    if (!lettering) throw new Error('nothing is lettered');
    const height = () => {
      lettering.clear();
      lettering.add(scooter);
      return lettering['pos'].getY(0);
    };
    const before = height();
    // as when the springs settle and the body is drawn higher than the vehicle's own origin
    scooter.mesh.position.y += 0.5;
    return height() - before;
  });
  expect(rose).toBeCloseTo(0.5, 3);
});

test('a vehicle in traffic carries whoever stands on its roof, not whoever stands beside it', async ({
  page,
  play,
}) => {
  await bystander(page, play);
  const went = await page.evaluate(() => {
    const { game } = window;
    const { player, rig, vehicleRegistry } = game;
    const read = game.input.read.bind(game.input);
    const [y, z] = [player.position.y, -33];
    let x = 86;
    const bus = vehicleRegistry.spawn('minibus', x, y, z, Math.PI / 2, false);
    const [side, , end] = bus.model.half;
    /** Walks for a while, with the bus driving along x, and says how far that got. */
    const go = (seconds: number, walk: [number, number], speed = 0) => {
      const from = player.position.clone();
      game.input.read = (riding) => Object.assign(read(riding), { x: -walk[0], y: -walk[1] });
      for (let t = 0; t < seconds; t += 1 / 60) {
        rig.snap(player.position, 0);
        x += speed / 60;
        bus.follow(x, y, z, Math.PI / 2, 0, speed);
        game.tick(1 / 60);
      }
      return player.position.clone().sub(from);
    };
    const stand = (dx: number, dy: number, dz: number) => {
      player.teleport(x + dx, y + dy, z + dz);
      go(0.3, [0, 0]);
    };
    stand(0, 0, -side - 0.35);
    const dragged = go(1, [0, 0], 4).x;
    stand(0, 0, -side - 0.35);
    go(0.5, [0, 1]);
    const away = -go(1, [0, -1]).z;
    stand(-1, bus.model.centre + bus.model.half[1], 0);
    const roof = go(0.6, [1, 0]).x;
    const carried = go(1, [0, 0], 4).x;
    x = 86;
    stand(end + 0.4, 0, 0);
    const pushed = go(1, [0, 0], 4).x;
    return { dragged, away, roof, carried, pushed };
  });
  expect(went.dragged).toBeCloseTo(0, 1);
  expect(went.away).toBeGreaterThan(3);
  expect(went.roof).toBeGreaterThan(1.8);
  expect(went.carried).toBeCloseTo(4, 0);
  expect(went.pushed).toBeGreaterThan(3);
});

test('somebody on a crossing gets past a bus that stands on it', async ({ page, play }) => {
  await bystander(page, play);
  const junction = JUNCTIONS.find((j) => ['DVR', 'WAT'].every((id) => j.links.some((link) => link.road.id === id)));
  const dvr = junction?.links.find((link) => link.road.id === 'DVR');
  const crossing = CROSSINGS.find(({ road, i, dir }) => road === dvr?.road && i === dvr.i && dir === 1);
  if (!crossing) throw new Error('no east zebra at Water Street');
  const seconds = await page.evaluate((zebra) => {
    const { game, streets } = window;
    const { crowd, navigation, player, traffic, vehicleRegistry } = game;
    traffic.update = () => undefined;
    // the zebra over Des Voeux Road West at Water Street, with the nose of the bus just past its edge
    const [from, to] = [-11, 11].map((side) => navigation.stand(streets.onRoad('DVR', zebra, side)));
    const walk = crowd.walks[0];
    if (!from || !to) throw new Error('no crossing');
    const bus = streets.onRoad('DVR', zebra - 1.5, -5.7);
    vehicleRegistry.spawn('bus', bus.x, bus.y, bus.z, Math.atan2(bus.tx, bus.tz), false);
    const watch = () => {
      const at = streets.onRoad('DVR', zebra + 9, -12);
      player.teleport(at.x, at.y, at.z);
      game.rig.snap(player.position, -1);
      game.tick(1 / 30);
    };
    walk.agent.teleport(from);
    watch();
    walk.still = 0;
    walk.agent.requestMoveTarget(to);
    let t = 0;
    while (t < 40 && Math.hypot(walk.agent.position().x - to.x, walk.agent.position().z - to.z) > 2.2) {
      watch();
      t += 1 / 30;
    }
    return t;
  }, crossing.c);
  expect(seconds).toBeLessThan(30);
});

test('police arrive from outside the view down Des Voeux Road', async ({ page, play }) => {
  await bystander(page, play);
  const seen = await page.evaluate(() => {
    const { game } = window;
    const { camera, player, police } = game;
    player.teleport(30, 4.6, -250);
    camera.position.set(25, 6.5, -250);
    camera.lookAt(90, 6, -250);
    camera.updateMatrixWorld();
    let guards = 0;
    let cars = 0;
    for (let i = 0; i < 120; i++) {
      police['addGuard'](player.position);
      police['addUnit'](player.position);
      guards += police.guards.length;
      cars += police.units.length;
      const people = police.guards.map((g) => g.person.root.position);
      for (const at of [...people, ...police.units.map((u) => u.car.position)]) {
        const chest = at.clone().setY(at.y + 1);
        const { x, y, z } = chest.clone().project(camera);
        if (Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1 && police['ballistics'].open(camera.position, chest))
          return { x: at.x, z: at.z };
      }
      police.clear();
    }
    return { guards: guards > 0, cars: cars > 0 };
  });
  expect(seen).toEqual({ guards: true, cars: true });
});

test('a burnt patrol car leaves a wreck on the road', async ({ page, play }) => {
  await bystander(page, play);
  const wreck = await page.evaluate(() => {
    const { game } = window;
    const { police, vehicleRegistry } = game;
    const car = vehicleRegistry.spawn('patrol', 98, 55.4, -30, 0, true);
    police.enlist(car);
    car.shot(100);
    game.tick(1 / 30);
    return { burnt: car.burnt, present: vehicleRegistry.has(car), pursuing: police.units.some((u) => u.car === car) };
  });
  expect(wreck).toEqual({ burnt: true, present: true, pursuing: false });
});

test('a patrol car pulls up short of somebody standing in the road', async ({ page, play }) => {
  await bystander(page, play);
  const nearest = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, police, traffic, vehicleRegistry } = game;
    traffic.update = () => undefined;
    for (const v of vehicleRegistry.all.slice()) vehicleRegistry.remove(v);
    police['addGuard'] = police['addUnit'] = () => undefined;
    const [from, to] = [streets.onRoad('CRW', 300, 3), streets.onRoad('CRW', 325, 3)];
    player.teleport(to.x, to.y + 0.3, to.z);
    const car = vehicleRegistry.spawn('patrol', from.x, from.y, from.z, Math.atan2(from.tx, from.tz), true);
    car.body.setLinvel({ x: from.tx * 20, y: 0, z: from.tz * 20 }, true);
    police.enlist(car);
    return [30, 100].map((points) => {
      let near = Infinity;
      for (let i = 0; i < 240; i++) {
        game['heat'](points);
        game.tick(1 / 30);
        near = Math.min(near, car.position.distanceTo(player.position));
      }
      return near;
    });
  });
  for (const near of nearest) {
    expect(near).toBeGreaterThan(5);
    expect(near).toBeLessThan(14);
  }
});

test('the crew of a patrol car get out and arrest you, on foot and at your car door', async ({ page, play }) => {
  await bystander(page, play);
  const got = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, police, traffic, vehicleRegistry } = game;
    traffic.update = () => undefined;
    return [false, true].map((riding) => {
      for (const v of vehicleRegistry.all.slice()) vehicleRegistry.remove(v);
      police.clear();
      police['addGuard'] = police['addUnit'] = () => undefined;
      const [from, to] = [streets.onRoad('CRW', 300, 3), streets.onRoad('CRW', 330, 3)];
      const heading = Math.atan2(from.tx, from.tz);
      player.teleport(to.x, to.y + 0.3, to.z);
      if (riding) game.board(vehicleRegistry.spawn('taxi', to.x, to.y + 0.3, to.z, heading, true));
      const { car } = police.enlist(vehicleRegistry.spawn('patrol', from.x, from.y, from.z, heading, true));
      let [out, held, most, shouts] = [Infinity, Infinity, 0, ''];
      for (let t = 0; t < 30 && t < held + 3; t += 1 / 30) {
        game['heat'](30);
        game.tick(1 / 30);
        most = Math.max(most, police.guards.length);
        if (police.guards.length === 2) out = Math.min(out, t);
        if (police.shout && !shouts.includes(police.shout.line)) shouts += `${police.shout.line} `;
        if (police.nearest < 1.9) held = Math.min(held, t);
      }
      return { out, held, most, empty: !car.occupied, shouts };
    });
  });
  for (const { out, held, most, empty } of got) {
    expect(out).toBeLessThan(8);
    expect(held).toBeLessThan(15);
    expect({ most, empty }).toEqual({ most: 2, empty: true });
  }
  expect(got.map((g) => g.shouts)).toEqual(['out freeze ', 'out engine ']);
});

test('a patrol car waits beside a railing that somebody stands behind', async ({ page, play }) => {
  await bystander(page, play);
  const seen = await page.evaluate(() => {
    const { game, streets } = window;
    const { player, police, traffic, vehicleRegistry } = game;
    traffic.update = () => undefined;
    const [road, pavement] = [streets.onRoad('QRW', 60, 2.6), streets.onRoad('QRW', 70, 8)];
    const at = () => player.teleport(pavement.x, pavement.y + 0.3, pavement.z);
    at();
    game.tick(1 / 30);
    const car = vehicleRegistry.spawn('patrol', road.x, road.y, road.z, Math.atan2(road.tx, road.tz), true);
    police.enlist(car);
    let [hits, nearest] = [0, Infinity];
    for (let i = 0; i < 300; i++) {
      if (i % 30 === 0) game.crime('murder');
      at();
      game.tick(1 / 30);
      if (car.impact > 1.5) hits += 1;
      nearest = Math.min(nearest, car.position.distanceTo(player.position));
    }
    return { hits, nearest };
  });
  expect(seen.hits).toBe(0);
  expect(seen.nearest).toBeLessThan(14);
});
