/** Faults that players saw rather than ran into. Pictures are read back and measured, on both renderers. */
import type { Page } from '@playwright/test';
import type { DataArrayTexture } from 'three/webgpu';

import { expect, type Play, test } from './play';

const TIERS = ['medium', 'high'];
const SCENES = 'm1a m1b m1c m1d m2a m2b m2c m2d m3a m3b m3c m4a m4b m4c m5a m5b m5c m5d court harbour'.split(' ');

/** Starts the game at one quality, with no story running. */
const roam = async (page: Page, play: Play, tier: string) => {
  await page.addInitScript((t) => {
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { settings: { tier: t } }, version: 0 }));
  }, tier);
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    const { game } = window;
    game.director.start(99);
    game.traffic.onBell = () => undefined;
    Object.assign(window, {
      /** Draws a frame and returns a small copy of its pixels. */
      snap: async () => {
        await new Promise((done) => {
          requestAnimationFrame(done);
        });
        game.gfx.render();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [480, 270];
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g?.drawImage(game.gfx.renderer.domElement, 0, 0, 480, 270);
        return g?.getImageData(0, 0, 480, 270).data ?? new Uint8ClampedArray();
      },
    });
  });
};

for (const tier of TIERS) {
  test(`a scene never keeps a muzzle flash or a headlight burning, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const lit = await page.evaluate((scenes) => {
      const { game, flow } = window;
      return scenes.flatMap((id) =>
        [false, true].map((riding) => {
          game.player.teleport(60, 12.4, -187, 1.57);
          const { x, y, z } = game.player.position;
          const ride = riding ? game.vehicleRegistry.spawn('scooter', x + 3, y, z, 1.57, true) : null;
          if (ride) game.player.board(ride);
          game.world.sky.minutes = 23 * 60;
          for (let i = 0; i < 4; i++) game.tick(1 / 30);
          game.player.leave(() => false);
          const { position } = game.player;
          game.effects.shot(position.clone().setY(y + 1.3), position.clone().setX(x + 9));
          flow.send({ type: 'SCENE', id, lines: 1 });
          for (let i = 0; i < 9; i++) game.tick(1 / 30);
          let most = 0;
          // the soft light that keeps faces readable never gets past 5
          for (const o of game.effects.group.children) if ('intensity' in o) most = Math.max(most, Number(o.intensity));
          flow.send({ type: 'SKIP' });
          if (ride) game.vehicleRegistry.remove(ride);
          return { id, riding, most };
        }),
      );
    }, SCENES);
    expect(lit).toHaveLength(SCENES.length * 2);
    expect(lit.filter((l) => l.most > 5)).toEqual([]);
  });

  test(`lightning does not stay behind once it is over, nor under the pause menu, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const got = await page.evaluate(async () => {
      const { game, flow } = window;
      const { sky, weather } = game.world;
      /** One frame of a storm at night, with lightning that has this many seconds left, in which the sky's light is stored. */
      const frame = (left: number) => {
        sky.minutes = 23 * 60;
        sky.storm = 1;
        weather['next'] = 99;
        weather['life'] = left + 1 / 30;
        sky['lastBake'].minutes = -99;
        game.tick(1 / 30);
      };
      /** The brightest moment of a flash. */
      const PEAK = (4.5 * Math.PI) / 38;
      frame(-1);
      const calm = await window.snap();
      frame(PEAK);
      const struck = await window.snap();
      weather['life'] = 0;
      game.tick(1 / 30);
      const over = await window.snap();
      frame(PEAK);
      flow.send({ type: 'PAUSE' });
      sky['lastBake'].minutes = sky.minutes;
      game.tick(1 / 30);
      return [calm, struck, over, await window.snap()].map((shot) => shot.reduce((sum, c) => sum + c, 0) / shot.length);
    });
    const [calm, struck, over, paused] = got;
    expect(struck).toBeGreaterThan(calm * 1.05);
    expect(over).toBeLessThan(calm * 1.03);
    expect(paused).toBeLessThan(calm * 1.03);
  });

  test(`nobody burns out in front of a headlight, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const burnt = await page.evaluate(async () => {
      const { game } = window;
      const ride = game.vehicleRegistry.spawn('scooter', 60, 12.6, -190, 1.57, true);
      game.player.board(ride);
      game.world.sky.minutes = 23 * 60;
      for (let i = 0; i < 40; i++) game.tick(1 / 30);
      const { position: p, forward: f } = ride;
      const { root } = game.extras[0];
      root.position.set(p.x + f.x * 2.4, p.y - 0.4, p.z + f.z * 2.4);
      root.rotation.y = Math.atan2(-f.x, -f.z);
      game.tick(1 / 30);
      game.camera.position.set(p.x + f.x * 1.2 + f.z * 2, p.y + 1, p.z + f.z * 1.2 - f.x * 2);
      game.camera.fov = 40;
      game.camera.updateProjectionMatrix();
      game.camera.lookAt(root.position.x, root.position.y + 0.9, root.position.z);
      game.camera.updateMatrixWorld();
      const data = await window.snap();
      let white = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) > 244) white += 4;
      return white / data.length;
    });
    await page.screenshot({ path: test.info().outputPath('headlight.jpg'), timeout: 90_000 });
    expect(burnt).toBeLessThan(0.01);
  });

  test(`it rains in the street and not under a roof, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const rain = (place: readonly [number, number, number, number]) =>
      page.evaluate(async ([x, y, z, heading]) => {
        const { game } = window;
        let heard = 0;
        const update = game.audio.update.bind(game.audio);
        game.audio.update = (s) => {
          heard = s.rain;
          update(s);
        };
        game.director.forecast = 0.9;
        game.player.teleport(x, y, z, heading);
        game.rig.snap(game.player.position, heading);
        for (let i = 0; i < 90; i++) {
          game.world.sky.storm = 0.9;
          game.tick(1 / 30);
        }
        // only the middle third counts, because there are courtyards with real rain on both sides of the hall
        const { group } = game.world.weather;
        const wet = await window.snap();
        group.visible = false;
        const dry = await window.snap();
        group.visible = true;
        return {
          pixels: wet.filter((v, i) => Math.abs(((i / 4) % 480) - 240) < 80 && Math.abs(v - dry[i]) > 8).length,
          heard,
        };
      }, place);
    const street = await rain([60, 12.4, -187, 1.57]);
    expect(street.pixels).toBeGreaterThan(50);
    expect(street.heard).toBeGreaterThan(0.5);
    expect(await rain([1.5, 60, -47.24, 0])).toEqual({ pixels: 0, heard: 0 });
  });

  test(`drops burst on the paving, not in the air above it, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const burst = await page.evaluate(async () => {
      const { game } = window;
      game.player.teleport(1.5, 55.3, -65, 0);
      game.rig.snap(game.player.position, 0);
      game.director.forecast = 0.9;
      for (let i = 0; i < 90; i++) {
        game.world.sky.storm = 0.9;
        game.tick(1 / 30);
      }
      // a level look from just above the tallest splash: anything over the horizon is floating
      const [x, z] = [1.5, -61];
      const y = game.navigation.floor({ x, y: 55.5, z }) + 0.16;
      game.camera.position.set(x, y, z);
      game.camera.lookAt(x + 1, y, z);
      game.camera.updateMatrixWorld();
      const { children } = game.world.weather.group;
      for (const [i, c] of children.entries()) c.visible = i === 1;
      const wet = await window.snap();
      children[1].visible = false;
      const dry = await window.snap();
      const changed = [...wet.keys()].filter((i) => Math.abs(wet[i] - dry[i]) > 8);
      const horizon = 480 * 4 * 135;
      return {
        above: changed.filter((i) => i < horizon - 480 * 4 * 3).length,
        below: changed.filter((i) => i >= horizon).length,
      };
    });
    expect(burst.below).toBeGreaterThan(50);
    expect(burst.above).toBe(0);
  });
}

for (const tier of TIERS) {
  test(`cars and people never come or go in plain view, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const seen = await page.evaluate(() => {
      const { game } = window;
      const lane = game.lanes().find((l) => l.name === 'QRW lane')?.points ?? [];
      const found: string[] = [];
      let last = new Map<object, number>();
      // 100 km/h for twenty seconds
      for (let i = 0; i < 600; i++) {
        let [k, left] = [30, (i / 30) * 28];
        const long = () => Math.hypot(lane[k + 1][0] - lane[k][0], lane[k + 1][2] - lane[k][2]);
        for (; left > long(); k++) left -= long();
        const [a, b, f] = [lane[k], lane[k + 1], left / long()];
        const heading = Math.atan2(b[0] - a[0], b[2] - a[2]);
        game.player.teleport(a[0] + (b[0] - a[0]) * f, a[1] + 0.4, a[2] + (b[2] - a[2]) * f, heading);
        game.rig.snap(game.player.position, heading);
        game.tick(1 / 30);
        game.camera.updateMatrixWorld();
        const now = new Map<object, number>();
        /** How much nearer something on screen is than the place where it has faded away. */
        const note = (o: object, p: typeof game.player.position, reach: number) => {
          const { x, y, z } = p
            .clone()
            .setY(p.y + 0.8)
            .project(game.camera);
          const shown = Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1;
          now.set(o, shown ? reach - p.distanceTo(game.camera.position) : 0);
        };
        for (const v of game.vehicleRegistry.all) note(v, v.position, 200);
        for (const w of game.crowd.walks) note(w, w.person.root.position, 95);
        if (i > 60) {
          for (const [o, near] of now) if (!last.has(o) && near > 0) found.push(`came ${Math.round(near)} m too near`);
          for (const [o, near] of last) if (!now.has(o) && near > 0) found.push(`went ${Math.round(near)} m too near`);
        }
        last = now;
      }
      return found;
    });
    expect(seen).toEqual([]);
  });
}

test('trees and street furniture do not pop up as you walk', async ({ page, play }) => {
  await roam(page, play, 'medium');
  const worst = await page.evaluate(async () => {
    const { game } = window;
    game.world.sky.minutes = 1050;
    const lane = game.lanes().find((l) => l.name === 'PFL lane')?.points ?? [];
    const [a, b] = [lane[90], lane[91]];
    const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
    let most = 0;
    const walk = async (step: number): Promise<void> => {
      if (step === 16) return;
      const at = (i: 0 | 1 | 2) => a[i] + ((b[i] - a[i]) / long) * step;
      game.camera.position.set(at(0), at(1) + 2.2, at(2));
      game.camera.lookAt(at(0) + b[0] - a[0], at(1) + 2.2, at(2) + b[2] - a[2]);
      game.camera.updateMatrixWorld();
      // the same view before and after the world picks what to draw from here
      const before = step ? await window.snap() : null;
      game.world.focus(game.camera.position);
      const after = before && (await window.snap());
      if (after) most = Math.max(most, after.filter((v, i) => Math.abs(v - before[i]) > 16).length / after.length);
      await walk(step + 1);
    };
    await walk(0);
    return most;
  });
  // leaves glitter a little from one frame to the next; a single tree popping up is more than 1% of the picture
  expect(worst).toBeLessThan(0.001);
});

test('people stand on the ground, also on steep streets', async ({ page, play }) => {
  await roam(page, play, 'medium');
  const floating = await page.evaluate(() => {
    const { game } = window;
    const found: string[] = [];
    let people = 0;
    for (const [x, y, z] of [
      [-214, 4, -289],
      [254, 44, -60],
      [272, 12, -198],
    ] as const) {
      game.player.teleport(x, y, z, 0);
      for (let i = 0; i < 120; i++) game.tick(1 / 30);
      for (const w of game.crowd.walks) {
        const p = w.person.root.position;
        const above = p.y - game.navigation.floor(p);
        people += 1;
        if (Math.abs(above) > 0.12) found.push(`${above.toFixed(2)} m at ${p.x.toFixed()}, ${p.z.toFixed()}`);
        // between two looks the ground is worked out from its slope, which has to come to the same height
        const spot = w.agent.position();
        const off = game.navigation.footing(w.person, spot).y - game.navigation.floor(spot);
        if (Math.abs(off) > 0.01) found.push(`ground ${off.toFixed(3)} m off at ${p.x.toFixed()}, ${p.z.toFixed()}`);
      }
    }
    return { found, people };
  });
  expect(floating.people).toBeGreaterThan(20);
  expect(floating.found).toEqual([]);
});

test('there are people in view on most streets', async ({ page, play }) => {
  await roam(page, play, 'medium');
  const inView = await page.evaluate(() => {
    const { game } = window;
    const streets = game.lanes().filter((l) => l.points.length > 30);
    return streets.map(({ points }) => {
      const i = Math.floor(points.length / 2);
      const [a, b] = [points[i], points[i + 1]];
      const heading = Math.atan2(b[0] - a[0], b[2] - a[2]);
      game.player.teleport(a[0], a[1] + 0.3, a[2], heading);
      game.rig.snap(game.player.position, heading);
      for (let k = 0; k < 150; k++) game.tick(1 / 12);
      game.camera.updateMatrixWorld();
      return game.crowd.walks.filter(({ person }) => {
        const at = person.root.position.clone();
        const near = at.distanceTo(game.camera.position) < 80;
        const { x, y, z } = at.setY(at.y + 1).project(game.camera);
        return near && Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1;
      }).length;
    });
  });
  const mean = inView.reduce((sum, n) => sum + n, 0) / inView.length;
  expect(mean, `people in view per street: ${inView.join(', ')}`).toBeGreaterThan(2);
});

for (const tier of TIERS) {
  test(`the sky clouds over before it rains, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const [fair, wet] = await page.evaluate(async () => {
      const { game } = window;
      const blue = async (storm: number) => {
        game.world.sky.minutes = 14 * 60 + 40;
        game.director.forecast = storm;
        game.world.sky.storm = storm;
        for (let i = 0; i < 30; i++) game.tick(1 / 30);
        const { x, y, z } = game.player.position;
        game.camera.position.set(x, y + 200, z);
        game.camera.lookAt(x, y + 320, z - 100);
        game.camera.updateMatrixWorld();
        game.world.sky.dome.position.copy(game.camera.position);
        const data = await window.snap();
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += data[i + 2] - data[i];
        return (sum * 4) / data.length;
      };
      return [await blue(0.03), await blue(0.4)];
    });
    expect(fair).toBeGreaterThan(40);
    expect(wet).toBeLessThan(fair / 3);
  });
}

for (const tier of TIERS)
  test(`a street lamp is dimmer than daylight, and dimmer still on wet paving, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const [noon, dry, wet] = await page.evaluate(async () => {
      const { game } = window;
      const { sky } = game.world;
      const run = (storm: number, seconds: number) => {
        for (let i = 0; i < seconds * 30; i++) {
          game.director.forecast = storm;
          sky.storm = storm;
          game.tick(1 / 30);
        }
      };
      /** How bright the paving under a lamp on the pier is, seen from straight above. */
      const paving = async () => {
        game.camera.position.set(24, 9, -331);
        game.camera.lookAt(24, 3, -331.01);
        game.camera.updateMatrixWorld();
        const data = await window.snap();
        return data.filter((_, i) => i % 4 === 1).reduce((sum, v) => sum + v, 0) / (data.length / 4);
      };
      game.player.teleport(50, 3.6, -326, 1.57);
      sky.minutes = 12 * 60;
      run(0, 1);
      const day = await paving();
      sky.minutes = 23 * 60;
      run(0, 1);
      const night = await paving();
      // paving stays wet for a while after the rain has stopped
      run(0.9, 6);
      run(0, 0.2);
      return [day, night, await paving()];
    });
    expect(dry).toBeLessThan(noon * 0.9);
    expect(wet).toBeLessThan(dry * 0.9);
  });

test('lamps on a wet night do not burn the walls out, high', async ({ page, play }) => {
  await roam(page, play, 'high');
  const shares = await page.evaluate(async () => {
    const { game } = window;
    /** Share of the picture that is all but white, at a spot on a stormy evening. */
    const bright = async (x: number, y: number, z: number, heading: number) => {
      game.world.sky.minutes = 20 * 60;
      game.director.forecast = 0.7;
      game.world.sky.storm = 0.7;
      game.player.teleport(x, y, z, heading);
      game.rig.snap(game.player.position, heading);
      for (let i = 0; i < 60; i++) game.tick(1 / 30);
      const data = await window.snap();
      let white = 0;
      for (let i = 0; i < data.length; i += 4)
        if (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] > 225) white += 4;
      return white / data.length;
    };
    // the Main Building entrance, and the white wall beside Bonham Road
    return [await bright(1.5, 55.3, -65, 0), await bright(120, 48, -48, 1.57)];
  });
  expect(shares[0]).toBeLessThan(0.04);
  expect(shares[1]).toBeLessThan(0.025);
});

test('everyone keeps the gaps in their own hair', async ({ page, play }) => {
  // the desktop material is the one whose picture can be reached from outside
  await roam(page, play, 'high');
  const lowest = await page.evaluate(async () => {
    const { cast, gfx } = window.game;
    const material = cast.get('kit')?.material;
    const colour: unknown = material && 'colorNode' in material ? material.colorNode : null;
    if (!(colour instanceof Object) || !('traverse' in colour) || typeof colour.traverse !== 'function') return [255];
    let picture: DataArrayTexture | null = null;
    colour.traverse((node: object) => {
      const value: DataArrayTexture | undefined = Reflect.get(node, 'value');
      if (value?.isDataArrayTexture) picture = value;
    });
    if (!picture) return [255];
    const { width, height } = Reflect.get(picture, 'image');
    // the graphics card has the only copy; one layer to a person, and the cards sit in the right three eighths of it
    const [left, top] = [Math.ceil(width * 0.625), Math.ceil(height * 0.6)];
    const read = Reflect.get(gfx.renderer.backend, 'copyTextureToBuffer').bind(gfx.renderer.backend);
    return Promise.all(
      ['kit', 'dot'].map(async (name) => {
        const data: Uint8Array = await read(picture, left, top, width / 4, height - top, cast.get(name)?.layer);
        return data.reduce((low, value, i) => (i % 4 === 3 ? Math.min(low, value) : low), 255);
      }),
    );
  });
  expect(Math.max(...lowest)).toBeLessThan(115);
});

test('the Main Building plate does not read backwards from inside its arcade', async ({ page, play }) => {
  await roam(page, play, 'medium');
  const black = await page.evaluate(async () => {
    const { game } = window;
    game.camera.position.set(1.5, 56.7, -53.4);
    game.camera.lookAt(1.5, 59.9, -55.24);
    game.camera.updateMatrixWorld();
    const data = await window.snap();
    // the middle of the arch top, where the black board and its mirrored name showed against the sky
    return [...data.keys()].filter(
      (i) =>
        i % 4 === 0 &&
        Math.abs(((i / 4) % 480) - 240) < 40 &&
        Math.abs(i / 4 / 480 - 140) < 6 &&
        Math.max(data[i], data[i + 1], data[i + 2]) < 40,
    ).length;
  });
  expect(black).toBe(0);
});

test('a moon shadow on an unlit slope is dark but not black', async ({ page, play }) => {
  await roam(page, play, 'medium');
  const seen = await page.evaluate(async () => {
    const { game } = window;
    const look = (minutes: number) => {
      game.player.teleport(80, 4.5, -252, 0);
      game.rig.snap(game.player.position, 0);
      for (let i = 0; i < 60; i++) {
        game.world.sky.minutes = minutes;
        game.world.sky.storm = 0;
        game.tick(1 / 30);
      }
    };
    look(12 * 60);
    const noon = game.world.sky.sun.shadow.intensity;
    look(22 * 60);
    const data = await window.snap();
    // the green of one pixel on the slope, in the shadow of the towers
    return { noon, green: data[(95 * 480 + 127) * 4 + 1] };
  });
  expect(seen.noon).toBe(1);
  expect(seen.green).toBeGreaterThan(13);
});

for (const tier of TIERS)
  test(`the game centre shows its poster of Salt, ${tier}`, async ({ page, play }) => {
    await roam(page, play, tier);
    const violet = await page.evaluate(async () => {
      const { game } = window;
      // GAMEZONE, on the north pavement of Queen's Road West.
      game.player.teleport(-415.9, 12.3, -200.6, 3.14);
      for (let i = 0; i < 9; i++) {
        game.world.sky.minutes = 22 * 60;
        game.tick(1 / 30);
      }
      game.camera.position.set(-417.74, 13.96, -201.1);
      game.camera.lookAt(-417.68, 13.96, -203.5);
      game.camera.updateMatrixWorld();
      const data = await window.snap();
      // the hair, in the middle of the poster, is the only violet on the street
      const middle = [...data.keys()].filter(
        (i) => i % 4 === 0 && Math.abs(((i / 4) % 480) - 240) < 30 && Math.abs(i / 4 / 480 - 135) < 30,
      );
      return middle.filter((i) => data[i] > data[i + 1] + 8 && data[i + 2] > data[i] + 8).length / middle.length;
    });
    await page.screenshot({ path: `reports/salt-${tier}.png` });
    expect(violet).toBeGreaterThan(0.1);
  });
