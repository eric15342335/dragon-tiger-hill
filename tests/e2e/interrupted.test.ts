/** Things that happen at an awkward moment: a key, a pause, a reload or a full disk in the middle of something else. */
import { expect, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
};
/** One frame with a button pressed. */
const press = (play: Play, button: 'enter' | 'jump' | 'photo' | 'recover') =>
  play.page.evaluate((name) => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const i = read(riding);
      i.pressed[name] = true;
      return i;
    };
    game.tick(1 / 30);
    game.input.read = read;
  }, button);

test('with the camera raised, the shutter keys neither jump nor board a vehicle', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    game.vehicleRegistry.spawn('sedan', x + 2, y + 0.2, z, 0, true);
  });
  await play.run(1);
  await press(play, 'photo');
  const before = (await play.run(0)).y;
  await press(play, 'jump');
  expect((await play.run(0.2)).y - before).toBeLessThan(0.3);
  await press(play, 'enter');
  expect((await play.run(0.1)).mode).toBe('foot');
});

test('asking to be unstuck while a failed mission fades still restarts it', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    window.game.director.signal({ type: 'fail', reason: 'taken' });
  });
  await press(play, 'recover');
  await play.run(1.5);
  expect(await page.evaluate(() => window.game.director.run?.status)).toBe('active');
});

test('nothing is boarded on the frame that you go down', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    game.vehicleRegistry.spawn('sedan', x + 2, y + 0.2, z, 0, true);
  });
  await play.run(1);
  await page.evaluate(() => {
    window.game['harm'](1000);
  });
  await press(play, 'enter');
  expect(await play.run(0)).toMatchObject({ phase: 'down', mode: 'foot' });
});

/** Changes the graphics setting from the pause screen, which loads the page again, and carries on. */
const reload = async (play: Play, tier = '低') => {
  const { page } = play;
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await page.getByRole('tab', { name: '設定' }).click();
  const again = page.waitForEvent('load');
  await page.getByRole('radio', { name: tier }).click();
  await again;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  await page.getByRole('button', { name: '繼續' }).click();
};

test('changing graphics keeps the time spent out of police sight', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    // At signal 1 nobody comes on foot for a driver.
    game.player.teleport(98, 55.3, -40, 0);
    const car = game.vehicleRegistry.spawn('taxi', 98, 55.6, -40, 0, true);
    car.occupied = true;
    game.board(car);
  });
  expect((await play.run(11)).heat).toBe(9);
  await reload(play);
  expect((await play.run(0)).heat).toBe(9);
  expect((await play.run(2)).heat).toBeLessThan(8);
});

test("changing graphics in another car does not bring the President's car back early", async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    if (game.presidentCar) game.vehicleRegistry.remove(game.presidentCar);
    game.player.teleport(98, 55.3, -40, 0);
    game.board(game.vehicleRegistry.spawn('taxi', 98, 55.6, -40, 0, true));
  });
  await play.run(1);
  await reload(play);
  expect((await play.run(1)).mode).not.toBe('foot');
  expect(await page.evaluate(() => window.game.vehicleRegistry.all.some((c) => c.kind === 'bmw'))).toBe(false);
});

test('an update that has put a building where you stood puts you back in the open', async ({ page, play }) => {
  await ready(play);
  const inside = [6, 56, -45];
  const before = await page.evaluate(([x, y, z]) => {
    const { navigation, player } = window.game;
    player.teleport(x, y, z);
    return navigation.open({ x, y, z });
  }, inside);
  expect(before).toBe(false);
  // as if an older release had set it aside
  await page.addInitScript(() => {
    const key = 'dragon-tiger-hill-resume';
    const kept = sessionStorage.getItem(key);
    if (kept) sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(kept), release: 'older' }));
  });
  await reload(play);
  const after = await page.evaluate(() => {
    const { navigation, player } = window.game;
    return { open: navigation.open(player.position), at: player.position.toArray() };
  });
  expect(after.open).toBe(true);
  expect(Math.hypot(...after.at.map((v, i) => v - (inside[i] ?? 0)))).toBeGreaterThan(1);
});

test('changing graphics keeps the time since the last wound', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    window.game['harm'](60);
  });
  await play.run(5);
  await reload(play);
  expect((await play.run(1)).health).toBe(40);
  expect((await play.run(2)).health).toBeGreaterThan(40);
});

test('stacked pills survive a graphics change and end on knockout', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    window.game.trip = 40;
  });
  await play.run(5);
  await reload(play);
  expect((await play.run(34)).health).toBe(100);
  expect((await play.run(1.5)).health).toBe(80);
  await page.evaluate(() => {
    const { game } = window;
    game.trip = 10;
    game['harm'](100);
    game.tick(1 / 30);
    game.respawn();
  });
  expect((await play.run(12)).health).toBe(100);
});

test('changing graphics keeps an arrest and the signal going, and settles what cannot wait', async ({ page, play }) => {
  await ready(play);
  /** An officer who never lets go, for so many tenths of a second. */
  const hold = (tenths: number) =>
    page.evaluate((n) => {
      const { game } = window;
      game.police.update = () => {
        game.police.nearest = 0;
        return true;
      };
      for (let i = 0; i < n; i++) game.tick(0.1);
      return game.stats().phase;
    }, tenths);
  await page.evaluate(() => {
    const { game } = window;
    game['heat'](60);
    game['harm'](75);
  });
  expect(await hold(40)).toBe('playing');
  await page.evaluate(() => {
    const { game } = window;
    const [walk] = game.crowd.walks;
    // officers are bending down for your money, and somebody you have driven off from is on the phone
    game.police['deal'] = { left: 1, takers: [], got: new Set(), all: true };
    game.accidents.current = { walk, claim: { patience: 20, away: 5 }, seconds: 0 };
  });
  await reload(play);
  expect((await play.run(0)).heat).toBe(26 + 9);
  expect(await page.evaluate(() => window.game.risen)).toBeCloseTo(4);
  // most of the way there already
  expect(await hold(8)).toBe('down');
});

test('changing graphics keeps the help after a recent defeat', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    game['harm'](100);
    game.tick(1 / 30);
    game.respawn();
  });
  await play.run(2);
  const skill = () => page.evaluate(() => window.game.police['ballistics'].nerve());
  expect(await skill()).toBe(0.85);
  await reload(play);
  expect(await skill()).toBe(0.85);
});

test('the pause menu holds back a failed mission, and a reload from it does not lose the restart', async ({
  page,
  play,
}) => {
  await ready(play);
  const status = () => page.evaluate(() => window.game.director.run?.status);
  await page.evaluate(() => {
    const { game, flow } = window;
    game.player.teleport(17, 56, -59);
    game.director.signal({ type: 'fail', reason: 'taken' });
    flow.send({ type: 'PAUSE' });
  });
  await play.run(2);
  expect(await status()).toBe('failed');
  await page.evaluate(() => {
    window.flow.send({ type: 'RESUME' });
  });
  await reload(play);
  const off = await page.evaluate(() => {
    const { director, player } = window.game;
    return Math.hypot(player.position.x - director.savedCheckpoint.x, player.position.z - director.savedCheckpoint.z);
  });
  expect(off).toBeLessThan(2);
});

test('a crime that happens while the police move is not written over', async ({ page, play }) => {
  await ready(play);
  const heat = await page.evaluate(() => {
    const { game } = window;
    game.crime('shove');
    const update = game.police.update.bind(game.police);
    game.police.update = (...args) => {
      game.police.update = update;
      game.police.onShoved();
      return update(...args);
    };
    game.tick(1 / 30);
    return game.stats().heat;
  });
  expect(heat).toBe(14);
});

test('a browser that blocks session storage still starts, and can still change graphics', async ({ page, play }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await ready(play);
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await page.getByRole('tab', { name: '設定' }).click();
  const again = page.waitForEvent('load');
  await page.getByRole('radio', { name: '低' }).click();
  await again;
  // with nowhere to set your place aside, it is the title screen again
  await expect(page.getByRole('button', { name: '開始' })).toBeVisible({ timeout: 120_000 });
});

test('a full disk does not hold up the next chapter', async ({ page, play }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await ready(play);
  await page.evaluate(() => {
    const { director } = window.game;
    if (director.run && director.mission) director.run = { ...director.run, step: director.mission.steps.length - 1 };
    director.signal({ type: 'felled', left: 0 });
  });
  await play.skipScenes();
  expect(await play.run(0.1)).toMatchObject({ mission: 'm2' });
});

test('only the parked story vehicle counts, not another of its kind', async ({ page, play }) => {
  await ready(play);
  await play.chapter(4);
  const steps = await page.evaluate(() => {
    const { game } = window;
    const { director, player, vehicleRegistry } = game;
    const step = director.mission?.steps.findIndex((s) => s.kind === 'enter') ?? -1;
    if (director.run) director.run = { ...director.run, step };
    const { x, y, z } = player.position;
    game.board(vehicleRegistry.spawn('coupe', x + 3, y, z, 0, true));
    game.tick(1 / 30);
    const wrong = (director.run?.step ?? 0) - step;
    player.leave(() => false);
    const car = director.props.get('coupe');
    if (car) game.board(car);
    game.tick(1 / 30);
    return [wrong, (director.run?.step ?? 0) - step];
  });
  expect(steps).toEqual([0, 1]);
});

test('a chapter that asks for any vehicle takes the one you already sit in', async ({ page, play }) => {
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    game.board(game.vehicleRegistry.spawn('sedan', x + 3, y, z, 0, true));
  });
  await play.chapter(1);
  expect(await page.evaluate(() => window.game.director.step?.kind)).toBe('chase');
});

test('a story vehicle that is wrecked before you reach it is replaced', async ({ page, play }) => {
  await ready(play);
  await play.chapter(4);
  const wreck = () =>
    page.evaluate(() => {
      const { director, vehicleRegistry } = window.game;
      const step = director.mission?.steps.findIndex((s) => s.kind === 'enter') ?? -1;
      if (director.run) director.run = { ...director.run, step };
      const car = director.props.get('coupe');
      if (car) car.health = 0;
      window.game.tick(1 / 30);
      return { burnt: car?.burnt, coupes: vehicleRegistry.all.filter((v) => v.pinned && v.kind === 'coupe').length };
    });
  expect(await wreck()).toEqual({ burnt: true, coupes: 1 });
  await play.run(17);
  const now = await page.evaluate(() => {
    const { director, vehicleRegistry } = window.game;
    const coupes = vehicleRegistry.all.filter((v) => v.pinned && v.kind === 'coupe');
    return { coupes: coupes.length, whole: coupes[0] === director.props.get('coupe') && coupes[0].health > 90 };
  });
  expect(now).toEqual({ coupes: 1, whole: true });
});

test('a gamepad gets through the title, a talk, the menu, a defeat, the last choice and the ending', async ({
  page,
  play,
}) => {
  await page.addInitScript(() => {
    const pad = {
      id: 'pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.assign(window, { pad });
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
  });
  /** Holds the lower button, or pushes the stick to the right, for a frame. */
  const pad = (what: 'button' | 'stick') =>
    page.evaluate(async (which) => {
      const it: { axes: number[]; buttons: { pressed: boolean; value: number }[] } = Reflect.get(window, 'pad');
      const set = async (on: boolean) => {
        if (which === 'stick') it.axes[0] = Number(on);
        else Object.assign(it.buttons[0], { pressed: on, value: Number(on) });
        // the pad is read once a frame
        await new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        window.game.tick(1 / 30);
      };
      await set(true);
      await set(false);
      return window.game.stats().phase;
    }, what);
  await play.open();
  await expect(page.getByRole('button', { name: '開始' })).toBeFocused();
  expect(await pad('button')).toBe('scene');
  const next = page.getByRole('button', { name: '下一句' });
  await expect(next).toBeVisible();
  const line = () => page.getByRole('dialog').innerText();
  const said = await line();
  await pad('button');
  expect(await line()).not.toBe(said);
  await play.skipScenes();
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await expect(page.getByRole('button', { name: '繼續', exact: true })).toBeFocused();
  await pad('stick');
  await expect(page.getByRole('button', { name: '繼續', exact: true })).not.toBeFocused();
  await page.getByRole('button', { name: '繼續', exact: true }).focus();
  expect(await pad('button')).toBe('playing');
  await page.evaluate(() => {
    window.game['harm'](1000);
  });
  await play.run(0.1);
  expect(await pad('button'), 'its button cannot be seen yet').toBe('down');
  await expect(page.getByRole('alertdialog').getByRole('button')).toBeFocused();
  expect(await pad('button')).toBe('playing');
  await play.run(1.5);
  await play.reachChoice();
  expect(await pad('button'), 'nothing has been chosen yet').toBe('choice');
  await pad('stick');
  await pad('stick');
  await expect(page.getByRole('dialog').getByRole('button').last()).toBeFocused();
  await pad('button');
  await play.skipScenes();
  await expect(page.getByRole('button', { name: '繼續玩' })).toBeFocused();
  expect(await pad('button')).toBe('playing');
});

test('landing with only the last glide ring left starts the flight again', async ({ page, play }) => {
  await ready(play);
  await play.chapter(3);
  await page.evaluate(() => {
    const { game } = window;
    const { director, player, navigation } = game;
    const step = director.mission?.steps.findIndex((s) => s.kind === 'rings') ?? -1;
    if (director.run) director.run = { ...director.run, step, progress: 5 };
    const street = navigation.stand({ x: -150, y: 4, z: -250 });
    if (street) player.teleport(street.x, street.y + 0.2, street.z);
  });
  await play.run(0.5);
  expect(await page.evaluate(() => window.game.director.run?.reason)).toBe('early');
});

test('the last glide ring leads to the fight at the pier, with everybody still there', async ({ page, play }) => {
  await ready(play);
  await play.chapter(3);
  await page.evaluate(() => {
    const { director, player } = window.game;
    const step = director.mission?.steps.findIndex((s) => s.kind === 'rings') ?? -1;
    if (director.run) director.run = { ...director.run, step, progress: 5 };
    // twenty metres over the last ring, clear of its reach until the umbrella is open
    player.teleport(-261, 67, -292);
  });
  await play.run(0.3);
  await press(play, 'jump');
  expect((await play.run(0)).mode).toBe('glide');
  await play.run(8);
  await play.skipScenes();
  await play.run(4);
  const { mission, step } = await play.run(0);
  expect([mission, step]).toEqual(['m5', 0]);
  expect(await page.evaluate(() => window.game.gunmen.standing.length)).toBe(8);
});

test('a reload after the chase leaves the fight where the van stopped', async ({ page, play }) => {
  await ready(play);
  await play.chapter(1);
  await page.evaluate(() => {
    window.game.director.signal({ type: 'entered', vehicle: 'any' });
  });
  await play.skipScenes();
  await page.evaluate(() => {
    const { director, navigation, player } = window.game;
    const street = navigation.stand({ x: -200, y: 4, z: -250 });
    if (!street) throw new Error('no street');
    director.quarry?.car.place(street.x, street.y + 0.6, street.z, 0);
    player.teleport(street.x + 4, street.y + 0.2, street.z);
    director.signal({ type: 'hit', amount: 100 });
  });
  await play.skipScenes();
  await reload(play);
  await play.run(0.3);
  const far = await page.evaluate(() =>
    Math.max(...window.game.gunmen.standing.map((g) => Math.abs(g.person.root.position.x + 200))),
  );
  expect(far).toBeLessThan(60);
});

for (const [kind, street, s] of [
  ['scooter', 'QRW', 12],
  ['sedan', 'HIL', 44],
] as const)
  test(`a ${kind} still drives after a reload`, async ({ page, play }) => {
    await ready(play);
    await page.evaluate(
      ([k, road, at]) => {
        const { game, streets } = window;
        const { x, y, z, tx, tz } = streets.onRoad(road, at, 0);
        game.player.teleport(x, y, z);
        game.board(game.vehicleRegistry.spawn(k, x, y, z, Math.atan2(-tx, -tz), true));
      },
      [kind, street, s] as const,
    );
    await play.run(0.2);
    await reload(play);
    // nobody has a hand on the keys yet when the page comes back
    const from = await play.run(0.1);
    await page.keyboard.down('KeyW');
    const to = await play.run(2);
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(8);
  });

test('a reload keeps the umbrella in your hand, and a new start keeps it in reach', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.combat.draw('umbrella');
  });
  await play.run(0.3);
  await reload(play);
  expect((await play.run(0.1)).gun).toBe('umbrella');
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.game.combat.draw('umbrella');
  });
  expect((await play.run(0.1)).gun).toBe('umbrella');
});

test('a reload keeps the smoke grenades in your pockets, and you can still throw one', async ({ page, play }) => {
  await ready(play);
  const pocket = () =>
    page.evaluate(() => {
      const { arms } = window.game.combat;
      return {
        smoke: (arms.loaded.smoke ?? 0) + (arms.spare.smoke ?? 0),
        pistol: (arms.loaded.pistol ?? 0) + (arms.spare.pistol ?? 0),
        held: arms.held,
      };
    });
  await page.evaluate(() => {
    const { combat, player } = window.game;
    // the open forecourt: level ground with a clear line ahead for the throw
    player.teleport(1.5, 55.3, -61, 0);
    combat.give('pistol', 12);
    combat.give('smoke', 2);
  });
  expect(await pocket()).toEqual({ smoke: 2, pistol: 12, held: 'pistol' });
  await reload(play);
  expect((await play.run(0.3)).phase).toBe('playing');
  expect(await pocket()).toEqual({ smoke: 2, pistol: 12, held: 'pistol' });
  // smoke can also be drawn straight into the hand, which the snapshot has to carry as well
  await page.evaluate(() => window.game.combat.draw('smoke'));
  await reload(play, '中');
  expect((await play.run(0.3)).phase).toBe('playing');
  expect(await pocket()).toEqual({ smoke: 2, pistol: 12, held: 'smoke' });
  // one frame with the smoke button pressed, then time for the canister to leave the hand
  await page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    let first = true;
    game.input.read = (riding, seconds) => {
      const intent = read(riding, seconds);
      intent.pressed.smoke = first;
      first = false;
      return intent;
    };
    game.tick(1 / 30);
    game.input.read = read;
  });
  await play.run(0.6);
  const thrown = await page.evaluate(() => {
    const { arms, fire } = window.game.combat;
    return {
      smoke: (arms.loaded.smoke ?? 0) + (arms.spare.smoke ?? 0),
      inAir: fire.bombs.filter((b) => b.kind === 'smoke').length,
    };
  });
  expect(thrown).toEqual({ smoke: 1, inAir: 1 });
});

test('starting over from the title asks first, and keeps the records', async ({ page, play }) => {
  await page.addInitScript(() => {
    const save = { version: 2, cash: 5000, chapter: 3, trial: 70, records: { 'metres.foot': 4000 } };
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { save }, version: 0 }));
  });
  await play.open();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '').state.save);
  await page.getByRole('button', { name: '重新開始' }).click();
  await page.getByRole('button', { name: '唔好住' }).click();
  expect(await saved()).toMatchObject({ cash: 5000, chapter: 3 });
  await page.getByRole('button', { name: '重新開始' }).click();
  await page.getByRole('button', { name: '重新嚟過' }).click();
  const save = await saved();
  expect([save.cash, save.chapter, save.trial]).toEqual([120, 0, 70]);
  expect(save.records['metres.foot']).toBeGreaterThanOrEqual(4000);
});

test('a reload keeps the taxi fare you are on', async ({ page, play }) => {
  await ready(play);
  const before = await page.evaluate(() => {
    const { game } = window;
    const at = game.jobs.starts.taxi;
    game.board(game.vehicleRegistry.spawn('taxi', at.x + 4, at.y + 0.2, at.z, 0, true));
    game.tick(1 / 30);
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => {
      const i = read(riding);
      i.pressed.horn = true;
      return i;
    };
    game.tick(1 / 30);
    game.input.read = read;
    return game.jobs.running?.stops.map((s) => Math.round(s.x));
  });
  await reload(play);
  await play.run(0.3);
  const after = await page.evaluate(() => {
    const { jobs, extras } = window.game;
    return { stops: jobs.running?.stops.map((s) => Math.round(s.x)), waiting: extras.some((e) => e.root.visible) };
  });
  expect(after.stops).toEqual(before);
});

test('a reload does not bring back the ones you have beaten', async ({ page, play }) => {
  await ready(play);
  await play.chapter(4);
  await play.run(0.3);
  const left = () =>
    page.evaluate(() => {
      const { standing } = window.game.gunmen;
      return [standing.length, standing.filter((g) => g.boss).length];
    });
  await page.evaluate(() => {
    const { gunmen } = window.game;
    const [boss, thug] = gunmen.standing.toSorted((a, b) => Number(b.boss !== null) - Number(a.boss !== null));
    for (const g of [boss, thug]) if (g) gunmen.wound(g, 999);
  });
  await play.run(0.2);
  const before = await left();
  await reload(play);
  await play.run(0.3);
  expect(await left()).toEqual(before);
});

test('a reload in the middle of the fight with Max Hung leaves him and his men where they were', async ({
  page,
  play,
}) => {
  await play.speak('yue-HK', 120, 5);
  await play.open();
  await page.getByRole('button', { name: '繼續' }).click();
  await page.evaluate(() => {
    window.game.director['s'].heat(56);
  });
  await play.run(0.2);
  await page.evaluate(() => {
    const { game } = window;
    game.player.teleport(62, 3.6, -331);
    const thug = game.gunmen.standing.find((g) => !g.boss);
    if (thug) game.gunmen.wound(thug, 999);
  });
  await play.run(0.1);
  await play.skipScenes();
  const now = () => page.evaluate(() => [window.game.wat.stage, window.game.gunmen.standing.length]);
  const before = await now();
  expect(before).toEqual(['met', 5]);
  await reload(play);
  await play.run(0.2);
  expect(await now()).toEqual(before);
  expect(await page.evaluate(() => window.game.wat.boss !== undefined)).toBe(true);
});
