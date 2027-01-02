/** Getting in and out of vehicles, and what happens to people who are in their way. */
import type { Page } from '@playwright/test';

import { MINIBUS_ALARM } from '../../src/logic/minibus';
import { expect, type Play, test } from './play';

/** Free roam on the forecourt, with a parked minibus and scooter, and helpers on `window` to try things with. */
async function forecourt(page: Page, play: Play, heading = 0) {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.chapter(5);
  await page.evaluate((angle) => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    const keys = { enter: false, gas: 0 };
    game.input.read = (riding) => {
      const intent = read(riding);
      intent.pressed.enter = keys.enter;
      intent.y = -keys.gas;
      keys.enter = false;
      return intent;
    };
    const run = (n: number) => {
      for (let i = 0; i < n; i++) game.tick(1 / 60);
    };
    const [x, y, z] = [1.5, 55.4, -60];
    game.player.teleport(x - 12, y, z);
    const bus = game.vehicleRegistry.spawn('minibus', x, y, z, angle, true);
    const lab = {
      keys,
      run,
      bus,
      scooter: (dx: number, dz: number) => {
        const v = game.vehicleRegistry.spawn('scooter', x + dx, y, z + dz, angle, true);
        run(40);
        game.player.board(v);
        run(3);
        return v;
      },
      stand: (dx: number, dz: number) => {
        game.player.teleport(x + dx, y, z + dz);
        run(30);
      },
      /** Presses the key once and says what the player is in afterwards. */
      press: () => {
        keys.enter = true;
        run(1);
        return game.player.vehicle?.kind ?? 'foot';
      },
    };
    run(30);
    Object.assign(window, { lab });
  }, heading);
}
interface Lab {
  keys: { enter: boolean; gas: number };
  run: (n: number) => void;
  bus: Window['game']['vehicleRegistry']['all'][number];
  scooter: (dx: number, dz: number) => Window['game']['vehicleRegistry']['all'][number];
  stand: (dx: number, dz: number) => void;
  press: () => string;
}
declare global {
  interface Window {
    lab: Lab;
  }
}

test('a hard crash makes the driver rest for a while before healing, and is no crime', async ({ page, play }) => {
  await forecourt(page, play);
  const health = await page.evaluate(() => {
    const { game, lab } = window;
    game.board(lab.bus);
    lab.bus.bump(29);
    return [30, 60, 144].map((fps) => {
      game.tick(1 / fps);
      return game.stats().health;
    });
  });
  expect(health).toEqual([62, 62, 62]);
  const after = await play.run(7);
  expect(after.health).toBe(62);
  expect(after.heat).toBe(0);
  expect((await play.run(2)).health).toBeGreaterThan(62);
});

test('a driver taken to the clinic leaves an empty vehicle', async ({ page, play }) => {
  await forecourt(page, play);
  const after = await page.evaluate(() => {
    const { game, lab } = window;
    game.board(lab.bus);
    game['harm'](100);
    lab.run(1);
    game.respawn();
    lab.run(60);
    return { phase: game.stats().phase, riding: !!game.player.vehicle, occupied: lab.bus.occupied };
  });
  expect(after).toEqual({ phase: 'playing', riding: false, occupied: false });
});

test('the wreck goes on burning in front of you before the screen says you are dead', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await page.evaluate(async () => {
    const { game, lab } = window;
    game.board(lab.bus);
    lab.bus.health = 0;
    lab.run(1);
    game['harm'](200);
    lab.run(1);
    const [from, phase] = [game.player.person.root.position.clone(), game.stats().phase];
    const wreck = lab.bus.position.y;
    await new Promise(requestAnimationFrame);
    const screen = document.querySelector('[role=alertdialog]');
    const hidden = screen && getComputedStyle(screen).visibility === 'hidden';
    lab.bus.body.setLinvel({ x: 0, y: 4, z: 0 }, true);
    let highest = wreck;
    for (let i = 0; i < 90; i++) {
      lab.run(1);
      highest = Math.max(highest, lab.bus.position.y);
    }
    const { x, y, z } = game.player.person.root.position;
    return { phase, hidden, moved: highest - wreck, floor: y, slid: Math.hypot(x - from.x, z - from.z) };
  });
  expect(seen.phase).toBe('down');
  expect(seen.hidden).toBe(true);
  expect(seen.moved).toBeGreaterThan(0.4);
  expect(seen.floor).toBeCloseTo(55.4, 0);
  expect(seen.slid).toBeLessThan(8);
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByRole('button', { name: '再嚟過' })).toBeFocused();
});

test('a scooter at full speed crashes into a police car, and does not pass through it', async ({ page, play }) => {
  await forecourt(page, play);
  const crashes = await page.evaluate(() => {
    const { game, lab } = window;
    // along Connaught Road West, into the side of the car and into its tail
    return [0, Math.PI / 2].map((heading) => {
      const patrol = game.vehicleRegistry.spawn('patrol', -60, 4, -309, heading, true);
      const scooter = game.vehicleRegistry.spawn('scooter', -67, 4, -309, Math.PI / 2, true);
      lab.run(40);
      game.player.board(scooter);
      scooter.body.setLinvel({ x: 28, y: 0, z: 0 }, true);
      let hardest = 0;
      for (let i = 0; i < 40; i++) {
        lab.run(1);
        hardest = Math.max(hardest, scooter.impact);
      }
      const ahead = scooter.position.x - patrol.position.x;
      game.player.leave(() => false);
      for (const v of [patrol, scooter]) v.place(-60, 200, -309, 0);
      return { hardest, ahead };
    });
  });
  for (const { hardest, ahead } of crashes) {
    expect(hardest).toBeGreaterThan(8);
    expect(ahead).toBeLessThan(0);
  }
});

test('crashing into a minibus never puts you behind its wheel', async ({ page, play }) => {
  // The 12 m run fits along the forecourt. Across it the scooter starts inside Hung Hing Ying.
  await forecourt(page, play, -Math.PI / 2);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    const scooter = lab.scooter(12, 0);
    lab.keys.gas = 1;
    const ridden = new Set<string>();
    let hardest = 0;
    for (let i = 0; i < 240; i++) {
      lab.run(1);
      hardest = Math.max(hardest, scooter.impact);
      ridden.add(game.player.vehicle?.kind ?? 'foot');
    }
    lab.keys.gas = 0;
    // the scooter gives out in the very moment the player reaches for the key to get off
    scooter.health = 0;
    return { ridden: [...ridden], hardest, thrown: lab.press() };
  });
  expect(seen.hardest).toBeGreaterThan(2);
  expect(seen.ridden).toEqual(['scooter']);
  expect(seen.thrown).toBe('foot');
});

test('jumping out at 20 m/s hurts, rolls you clear, and leaves the car to run out on its own', async ({
  page,
  play,
}) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    const { player } = game;
    // along Connaught Road West, clear of the planters in the middle
    const car = game.vehicleRegistry.spawn('sedan', -60, 4, -309, Math.PI / 2, true);
    player.board(car);
    lab.run(30);
    car.body.setLinvel({ x: 20, y: 0, z: 0 }, true);
    lab.run(1);
    const off = lab.press();
    const from = player.position.x;
    let gap = Infinity;
    const clips = new Set<string | null>();
    for (let i = 0; i < 160; i++) {
      lab.run(1);
      const { x, z } = player.position;
      clips.add(player.person['current']);
      const over = Math.abs(x - car.position.x) - car.model.half[2];
      gap = Math.min(gap, Math.max(over, Math.abs(z - car.position.z) - car.model.half[0]));
    }
    const { health } = game.stats();
    const [rolled, speed] = [player.position.x - from, car.speed];
    lab.run(600);
    const up = !player.thrown && player.busy === 0;
    return { off, gap, clips: [...clips], health, rolled, speed, later: car.speed, up };
  });
  expect(seen).toMatchObject({ off: 'foot', up: true });
  expect(seen.clips.slice(0, 2)).toEqual(['fallB', 'rise']);
  expect(seen.health).toBeGreaterThan(70);
  expect(seen.health).toBeLessThan(90);
  expect(seen.gap).toBeGreaterThan(0.2);
  expect(seen.rolled).toBeGreaterThan(2);
  // neither stopped dead nor driven on
  expect(seen.speed).toBeGreaterThan(5);
  expect(seen.speed).toBeLessThan(20);
  expect(seen.later).toBeLessThan(seen.speed);
});

test('getting off beside a minibus leaves you next to it, not inside', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    lab.scooter(-1.5, 0);
    const off = lab.press();
    const { x } = game.player.position;
    lab.run(30);
    return { off, gap: lab.bus.position.x - lab.bus.model.half[0] - x, again: lab.press() };
  });
  expect(seen.off).toBe('foot');
  expect(seen.gap).toBeGreaterThan(0.25);
  expect(seen.again).toBe('scooter');
});

test('getting off beside a railing leaves you on this side of it', async ({ page, play }) => {
  await forecourt(page, play);
  const z = await page.evaluate(() => {
    const { game, lab } = window;
    // the railing of the courtyard runs along z = -68.2, with a long drop behind it
    game.player.board(game.vehicleRegistry.spawn('scooter', -23, 55.6, -67.4, Math.PI / 2, true));
    lab.run(3);
    lab.press();
    lab.run(30);
    return game.player.position.z;
  });
  expect(z).toBeGreaterThan(-68.2);
});

test('only a vehicle within reach that has all but stopped can be taken', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    lab.stand(4.6, 0);
    const far = lab.press();
    lab.stand(1.9, 2);
    lab.bus.body.setLinvel({ x: 0, y: 0, z: 9 }, true);
    lab.run(1);
    const passing = lab.press();
    lab.bus.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const { x, z } = lab.bus.position;
    game.player.teleport(x + 1.9, 55.4, z);
    lab.run(30);
    return { far, passing, near: lab.press() };
  });
  expect(seen).toEqual({ far: 'foot', passing: 'foot', near: 'minibus' });
});

/** Drives a car along the forecourt at somebody standing there, and says what became of them and of the car. */
const drive = (page: Page, who: 'walker' | 'officer' | 'gunman', speed: number) =>
  page.evaluate(
    ([kind, fast]) => {
      const { game, lab } = window;
      const { crowd, police, gunmen, vehicleRegistry, player } = game;
      vehicleRegistry.remove(lab.bus);
      player.teleport(1.5, 55.4, -55.4);
      lab.run(240);
      if (kind === 'officer')
        for (let i = 0; !police.guards.length && i < 40; i++) {
          // low enough for one more crime to count
          game['heat'](12);
          lab.run(30);
        }
      if (kind === 'gunman') gunmen.post({ x: 1.5, y: 55, z: -61 }, 1, 2, ['pistol'], false);
      const [person] = { walker: crowd.walks, officer: police.guards, gunman: gunmen.standing }[kind];
      const { root } = person.person;
      const dead = () => 'dead' in person && person.dead >= 0;
      const car = vehicleRegistry.spawn('sedan', -10.5, 55.3, -62, Math.PI / 2, true);
      player.board(car);
      const crossing = { x: 3.5, y: 55, z: -62 };
      person.agent.teleport(crossing);
      lab.run(1);
      const { heat } = game.stats();
      let [down, inside, lost] = [false, 0, 0];
      // Keep the 24 m run on the forecourt, 14 m to the crossing and 10 m beyond it.
      while (car.position.x < crossing.x + 10 && !down) {
        // straight at them until the last moment, then it is up to them
        const { x } = car.body.translation();
        if (x < root.position.x - 4) car.body.setTranslation({ x, y: 55.3, z: root.position.z }, true);
        car.body.setLinvel({ x: fast, y: 0, z: 0 }, true);
        lab.run(1);
        down = kind === 'gunman' ? person.down >= 0 : person.down > 0 || dead();
        if (Math.abs(root.position.x - car.position.x) < 2.1 && Math.abs(root.position.z - car.position.z) < 0.7)
          inside += 1;
      }
      const hot = game.stats().heat;
      lab.run(1);
      lost = fast - car.speed;
      const lay = root.position.clone();
      player.leave(() => false);
      vehicleRegistry.remove(car);
      // out of reach of anyone who would shoot or arrest
      player.teleport(1.5, 61, -28.68);
      let up = false;
      for (let i = 0; i < 60 * 13 && !up; i++) {
        lab.run(1);
        up = person.down <= 0;
      }
      lab.run(120);
      return { down, up, dead: dead(), inside, lost, heat: hot - heat, ran: lay.distanceTo(root.position) };
    },
    [who, speed] as const,
  );

test('a car below a deadly speed knocks a pedestrian over, who gets up and runs', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await drive(page, 'walker', 8);
  expect(seen).toMatchObject({ down: true, up: true });
  expect(seen.ran).toBeGreaterThan(4);
  expect(seen.lost).toBeGreaterThan(1);
  expect(seen.heat).toBeGreaterThanOrEqual(8);
});

test('a car at speed kills a pedestrian, who stays down', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await drive(page, 'walker', 13);
  expect(seen.dead).toBe(true);
  expect(seen.lost).toBeGreaterThan(1);
  expect(seen.heat).toBeGreaterThan(8);
});

test('a car at walking pace pushes people aside and hurts nobody', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await drive(page, 'walker', 3);
  expect(seen).toMatchObject({ down: false, heat: 0 });
  expect(seen.inside).toBeLessThan(10);
});

test('nobody can push a car, a minibus or a tram along the road', async ({ page, play }) => {
  await forecourt(page, play);
  const moved = await page.evaluate(() => {
    const { game } = window;
    const { input, player, rig, vehicleRegistry } = game;
    const read = input.read.bind(input);
    let running = false;
    input.read = (riding) => {
      const intent = read(riding);
      if (running) {
        intent.y = -1;
        intent.held.sprint = true;
      }
      return intent;
    };
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 30; i++) game.tick(1 / 30);
    };
    return (['taxi', 'coupe', 'minibus', 'tram'] as const).map((kind) => {
      running = false;
      player.teleport(-25, 55.3, -61, 0);
      const car = vehicleRegistry.spawn(kind, 0, 55.6, -61, Math.PI / 2, true);
      run(1.5);
      const { x, z } = car.position;
      player.teleport(x - car.model.half[2] - 0.8, 55.3, z, Math.PI / 2);
      rig.snap(player.position, Math.PI / 2);
      running = true;
      run(4);
      const far = Math.hypot(car.position.x - x, car.position.z - z);
      vehicleRegistry.remove(car);
      return far;
    });
  });
  for (const far of moved) expect(far).toBeLessThan(0.5);
});

test('an officer is knocked over and gets up again', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await drive(page, 'officer', 8);
  expect(seen).toMatchObject({ down: true, up: true });
  expect(seen.lost).toBeGreaterThan(1);
  expect(seen.heat).toBeGreaterThan(8);
});

test('a gunman is knocked over', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await drive(page, 'gunman', 12);
  expect(seen.down).toBe(true);
  expect(seen.lost).toBeGreaterThan(1);
});

test("a rider's feet stay off the road in the hardest turn", async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const lowest = await page.evaluate(() => {
    const { game } = window;
    const scooter = game.vehicleRegistry.spawn('scooter', -21.5, 55.3, -61, Math.PI / 2, true);
    game.player.board(scooter);
    const read = game.input.read.bind(game.input);
    let least = Infinity;
    let most = 0;
    for (let i = 0; i < 100; i++) {
      game.input.read = (riding) => ({ ...read(riding), x: i > 60 ? 1 : 0, y: scooter.speed > 9 ? 0 : -1 });
      game.tick(1 / 60);
      if (i < 60) continue;
      most = Math.max(most, 1 - scooter.position.clone().set(0, 1, 0).applyQuaternion(scooter.rotation).y);
      for (const name of ['toeL', 'toeR'] as const) {
        const toe = game.player.person.bones.get(name);
        const at = toe?.getWorldPosition(scooter.position.clone());
        if (at) least = Math.min(least, at.y - game.navigation.floor({ x: at.x, y: at.y + 0.3, z: at.z }));
      }
    }
    return { least, most };
  });
  expect(lowest.most).toBeGreaterThan(0.1);
  expect(lowest.least).toBeGreaterThan(0.03);
});

for (const kind of ['scooter', 'taxi'] as const)
  test(`Space stops a ${kind}, also with the throttle still open`, async ({ page, play }) => {
    await play.open();
    await play.start();
    await play.skipScenes();
    const { metres, knock } = await page.evaluate((k) => {
      const { game, streets } = window;
      game.traffic.update = () => undefined;
      for (const c of game.vehicleRegistry.all.toReversed()) game.vehicleRegistry.remove(c);
      const at = streets.onRoad('CRW', 60, 3);
      const v = game.vehicleRegistry.spawn(k, at.x, at.y + 0.3, at.z, Math.PI / 2, true);
      game.player.board(v);
      const read = game.input.read.bind(game.input);
      let jump = false;
      game.input.read = (riding) => {
        const intent = read(riding);
        return { ...intent, y: -1, held: { ...intent.held, jump } };
      };
      for (let i = 0; i < 600 && v.speed < 14; i++) game.tick(1 / 60);
      const from = v.position.clone();
      jump = true;
      let most = 0;
      for (let i = 0; i < 600 && Math.abs(v.speed) > 0.5; i++) {
        game.tick(1 / 60);
        most = Math.max(most, v.impact);
      }
      return { metres: v.position.distanceTo(from), knock: most };
    }, kind);
    // the brakes did it, not something in the way
    expect(knock).toBeLessThan(1.5);
    expect(metres).toBeGreaterThan(5);
    expect(metres).toBeLessThan(25);
  });

test('a minibus stops at the upper floors that hang over a steep street, without leaping the kerb', async ({
  page,
  play,
}) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    const { bus } = lab;
    // Pokfield Road climbs to the first-floor bay of this tong lau. Measure both faces from the road.
    const [x, z] = [-407.5, -80];
    const y = window.streets.groundY(x, z) + 0.4;
    const face = (height: number) => {
      const hit = window.cast(game.physics, { x, y: height, z }, { x: -1, y: 0, z: 0 }, 12);
      if (hit === null) throw new Error('Missing tong lau frontage');
      return x - hit;
    };
    const wall = face(36.5);
    const bay = face(37.5);
    bus.place(x, y, z, -Math.PI / 2);
    lab.run(20);
    game.player.teleport(x + 2, y, z);
    game.player.board(bus);
    bus.body.setLinvel({ x: -10, y: 0, z: 0 }, true);
    lab.keys.gas = 1;
    let leap = 0;
    for (let i = 0; i < 150; i++) {
      lab.run(1);
      leap = Math.max(leap, bus.body.linvel().y);
    }
    return { front: bus.position.x - bus.model.half[2], leap, wall, bay };
  });
  expect(seen.bay - seen.wall).toBeCloseTo(1.2, 1);
  expect(seen.front).toBeGreaterThan(seen.wall);
  expect(seen.front).toBeCloseTo(seen.bay, 0);
  expect(seen.leap).toBeLessThan(1.2);
});

test('a street lamp stops a slow minibus and is knocked flat by a fast one', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    const { bus } = lab;
    bus.pinned = true;
    // the tall lamps beside Connaught Road West stand 8.55 m from its middle
    const stands = (x: number) => {
      let found = false;
      game.physics.forEachCollider((c) => {
        const p = c.translation();
        found ||= Math.abs(p.x - x) < 0.1 && Math.abs(p.z + 303.45) < 0.1 && Math.abs(p.y - 8.1) < 0.1;
      });
      return found;
    };
    const ram = (x: number, speed: number) => {
      const before = stands(x);
      bus.place(x, 4, -312.45, 0);
      game.player.teleport(x + 3, 4, -312.45);
      lab.run(30);
      bus.body.setLinvel({ x: 0, y: 0, z: speed }, true);
      lab.run(120);
      return { before, after: stands(x), past: bus.position.z + 303.45 };
    };
    return { fast: ram(72, 16), slow: ram(16, 5) };
  });
  expect(seen.slow).toMatchObject({ before: true, after: true });
  expect(seen.slow.past).toBeLessThan(-3);
  expect(seen.fast).toMatchObject({ before: true, after: false });
  // its nose, three metres ahead of its middle, went through where the lamp stood
  expect(seen.fast.past).toBeGreaterThan(-2);
  await play.draw('knocked-lamp');
});

test('pedestrians walk round a parked minibus and are never inside it, and getting in hurts nobody', async ({
  page,
  play,
}) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    const { bus } = lab;
    lab.stand(-14, 0);
    for (let i = 0; i < 1200 && !game.crowd.walks.length; i++) lab.run(1);
    const walk = game.crowd.walks[0];
    const { x, y, z } = bus.position;
    walk.agent.teleport({ x: x - 4, y, z });
    walk.still = 0;
    walk.agent.requestMoveTarget({ x: x + 4, y, z });
    let inside = 0;
    let across = false;
    for (let i = 0; i < 900 && !across; i++) {
      lab.run(1);
      const p = walk.person.root.position;
      if (Math.abs(p.x - x) < bus.model.half[0] && Math.abs(p.z - z) < bus.model.half[2]) inside += 1;
      across = p.x > x + 2.5;
    }
    // one of them stands against the door as it opens
    walk.agent.teleport({ x: x + 1.2, y, z: z + 1 });
    walk.agent.resetMoveTarget();
    walk.still = 30;
    lab.run(5);
    game.player.board(bus);
    lab.run(60);
    return { inside, across, down: game.crowd.walks.filter((w) => w.down > 0).length };
  });
  expect(seen).toEqual({ inside: 0, across: true, down: 0 });
});

test('the camera stays out of a minibus you stand beside', async ({ page, play }) => {
  await forecourt(page, play);
  const seen = await page.evaluate(() => {
    const { game, lab } = window;
    const { bus } = lab;
    lab.stand(-2, 0);
    // facing away from it, which puts the camera on its side of you
    game.rig.snap(game.player.position, -Math.PI / 2);
    lab.run(90);
    return { past: game.camera.position.x - bus.position.x, half: bus.model.half[0] };
  });
  expect(seen.past).toBeLessThan(-seen.half);
});

test('a minibus sounds its speed alarm above 80 km/h, stops when slowing down, and other vehicles stay quiet', async ({
  page,
  play,
}) => {
  await forecourt(page, play);
  const got = await page.evaluate((limitKmh) => {
    const { game, lab } = window;
    let beeps = 0;
    game.audio.speedAlarm = () => {
      beeps += 1;
    };
    const home = lab.bus.position.clone();
    const holdSpeed = (car: typeof lab.bus, speedMs: number, frames: number) => {
      const start = car.position.clone();
      beeps = 0;
      for (let i = 0; i < frames; i++) {
        car.body.setTranslation({ x: start.x, y: start.y, z: start.z }, true);
        car.body.setLinvel({ x: car.forward.x * speedMs, y: 0, z: car.forward.z * speedMs }, true);
        game.tick(1 / 60);
      }
      return beeps;
    };
    try {
      game.board(lab.bus);
      const below = holdSpeed(lab.bus, (limitKmh - 1) / 3.6, 60);
      const above = holdSpeed(lab.bus, (limitKmh + 10) / 3.6, 60);
      const slowed = holdSpeed(lab.bus, (limitKmh - 5) / 3.6, 60);
      const sedan = game.vehicleRegistry.spawn('sedan', home.x - 10, home.y, home.z, 0, true);
      game.board(sedan);
      const sedanFast = holdSpeed(sedan, (limitKmh + 20) / 3.6, 60);
      return { below, above, slowed, sedanFast };
    } finally {
      Reflect.deleteProperty(game.audio, 'speedAlarm');
    }
  }, MINIBUS_ALARM.limitKmh);
  expect(got.below).toBe(0);
  expect(got.above).toBeGreaterThanOrEqual(2);
  expect(got.slowed).toBe(0);
  expect(got.sedanFast).toBe(0);
});
