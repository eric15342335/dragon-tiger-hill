/** Steps the game by hand, so tests run at the same speed on any machine. */
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

import { type Browser, expect, type Page, test as base } from '@playwright/test';

import { paint, scriptId } from '../../scripts/lib/coverage';

/** One page can only show one screen at a time, so these steps run strictly one after another. */
export const inOrder = <T>(items: readonly T[], step: (item: T) => Promise<void>) =>
  items.reduce((before, item) => before.then(() => step(item)), Promise.resolve());

export class Play {
  /** Exactly what the console has to complain about by the end of the test. */
  faults: unknown[] = [];
  constructor(readonly page: Page) {}

  async open(query = '?webgl&e2e') {
    await this.page.goto(`./${query}`);
    try {
      await this.page.waitForFunction(() => 'game' in window || document.querySelector('[role=alert]'), null, {
        timeout: 120_000,
      });
    } catch (error) {
      // how far it got tells a slow machine from a stuck one; a page too busy to say runs the test out of time instead
      const bar = await this.page.evaluate(() => document.querySelector('progress')?.value);
      throw new Error(`Still loading at ${bar}: ${await this.page.locator('#ui').innerText()}`, { cause: error });
    }
    // a game that could not start says why, which beats running out of time
    await expect(this.page.getByRole('alert')).toBeHidden();
  }
  /** Advances the simulation without drawing. */
  run(seconds: number) {
    return this.page.evaluate((s) => {
      for (let t = 0; t < s; t += 1 / 30) window.game.tick(1 / 30);
      return window.game.stats();
    }, seconds);
  }
  async draw(name: string) {
    await this.page.evaluate(() => {
      window.game.tick(1 / 60);
      window.game.gfx.render();
    });
    const image = await this.page.screenshot({ type: 'jpeg', quality: 80, timeout: 90_000 });
    await base.info().attach(name, { body: image, contentType: 'image/jpeg' });
  }
  async start() {
    await this.page.getByRole('button', { name: '開始' }).click();
    await expect.poll(() => this.page.evaluate(() => window.game.stats().phase)).not.toBe('title');
    await this.run(0.3);
  }
  async skipScenes() {
    await this.page.evaluate(() => {
      for (let i = 0; i < 8; i++) {
        if (window.game.stats().phase === 'scene') window.flow.send({ type: 'SKIP' });
        window.game.tick(1 / 30);
      }
    });
  }
  /** Chooses the language, and what is in your pocket, before the page opens. */
  speak(locale: 'yue-HK' | 'en-HK', cash = 120, chapter = 0, tier: 'auto' | 'low' | 'high' = 'auto') {
    return this.page.addInitScript(
      ([l, c, n, t]) => {
        const state = { settings: { locale: l, tier: t }, save: { version: 2, cash: c, chapter: n } };
        localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state, version: 0 }));
      },
      [locale, cash, chapter, tier] as const,
    );
  }
  /** Stands the player in front of a counter, looking at it. @returns whether the pavement there leads anywhere */
  visit(id: string) {
    return this.page.evaluate((who) => {
      const { game } = window;
      const stall = game.businesses.places.find((b) => b.id === who);
      if (!stall) throw new Error(who);
      const at = game.navigation.stand({
        x: stall.x + Math.sin(stall.ry),
        y: stall.y,
        z: stall.z + Math.cos(stall.ry),
      });
      if (!at) throw new Error(`${who} is off the pavement`);
      game.player.teleport(at.x, at.y + 0.2, at.z, stall.ry + Math.PI);
      game.rig.snap(game.player.position, stall.ry + Math.PI);
      for (let i = 0; i < 30; i++) game.tick(1 / 30);
      return game.navigation.reaches(at, { x: 60, y: 12.2, z: -199 });
    }, id);
  }
  /** One press of a button, as the game would hear it. */
  press(button: 'enter' | 'horn' | 'kick' | 'bribe' | 'photo') {
    return this.page.evaluate((name) => {
      const { game } = window;
      const read = game.input.read.bind(game.input);
      game.input.read = (riding) => {
        const i = read(riding);
        i.pressed[name] = true;
        return i;
      };
      game.tick(1 / 30);
      game.input.read = read;
      game.tick(1 / 30);
    }, button);
  }
  /** Puts the player at a job's start and takes it on. @returns the kind of job now running */
  async startJob(job: 'delivery' | 'race' | 'taxi') {
    await this.page.evaluate((which) => {
      const { game } = window;
      const at = game.jobs.starts[which];
      if (which === 'taxi') {
        const cab = game.vehicleRegistry.spawn('taxi', at.x + 4, at.y + 0.2, at.z, 0, true);
        game.board(cab);
        game.tick(1 / 30);
      } else {
        game.player.teleport(at.x, at.y + 0.2, at.z);
        for (let i = 0; i < 20; i++) game.tick(1 / 30);
      }
    }, job);
    await this.press(job === 'taxi' ? 'horn' : 'enter');
    return this.page.evaluate(() => window.game.jobs.running?.kind ?? null);
  }
  async chapter(index: number) {
    await this.page.evaluate((i) => {
      window.game.director.start(i);
    }, index);
    await this.skipScenes();
  }
  /** Rushes through the last chapter to the question at the end of it. */
  async reachChoice() {
    await this.chapter(4);
    await this.page.evaluate(() => {
      const { director } = window.game;
      director.signal({ type: 'felled', left: 0 });
      director.signal({ type: 'entered', vehicle: 'coupe' });
    });
    await this.skipScenes();
    await this.page.evaluate(() => {
      const { director, player } = window.game;
      if (director.target) player.teleport(director.target.x + 3, director.target.y + 0.3, director.target.z + 3);
    });
    await this.run(0.3);
    await this.skipScenes();
    await this.page.evaluate(() => {
      for (const g of window.game.gunmen.standing) window.game.gunmen.wound(g, 999);
    });
    await this.run(2);
    await this.skipScenes();
  }
}

/**
 * Whether a bare page gets the mouse when it asks on a click, which is all the game does. Some engines refuse it without a
 * window, and then the tests of what happens while the mouse is held need the stand-in.
 */
async function givesMouse(browser: Browser) {
  const page = await browser.newPage();
  await page.route('http://localhost/mouse', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('http://localhost/mouse');
  await page.evaluate(() => {
    document.documentElement.style.height = '100%';
    document.addEventListener('pointerdown', () => void document.documentElement.requestPointerLock());
  });
  await page.mouse.click(100, 100);
  const given = await page
    .waitForFunction(() => document.pointerLockElement !== null, null, { timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  await page.close();
  process.stdout.write(`${browser.browserType().name()} ${given ? 'gives' : 'refuses'} a bare page the mouse\n`);
  return given;
}

/**
 * On Windows a page that holds the mouse can trap the real cursor of whoever is at the computer, even when the browser has
 * no window. This lock behaves the same for the game and leaves the cursor alone. Other systems, such as CI, use the real
 * one, except where the engine gives it to no page at all.
 */
export function pretendPointerLock() {
  let holder: Element | null = null;
  const change = (to: Element | null) => {
    setTimeout(() => {
      if (holder === to) return;
      holder = to;
      document.dispatchEvent(new Event('pointerlockchange'));
    });
  };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { get: () => holder });
  Element.prototype.requestPointerLock = function request() {
    change(this);
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = () => {
    change(null);
  };
  // whoever holds the mouse gets all of its events, wherever the cursor is
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'wheel'] as const)
    window.addEventListener(
      type,
      (e) => {
        if (!holder || e.target === holder) return;
        e.stopImmediatePropagation();
        holder.dispatchEvent(Reflect.construct(e.constructor, [type, e]));
      },
      true,
    );
}

export const test = base.extend<{ play: Play }, { realMouse: boolean }>({
  realMouse: [
    async ({ browser }, use) => {
      // Windows is not asked, as asking is what traps the cursor, and Linux is known to give it
      await use(process.platform === 'darwin' ? await givesMouse(browser) : process.platform !== 'win32');
    },
    { scope: 'worker' },
  ],
  /** With COVERAGE=1, notes what ran of the game's script for `bun run coverage`. Only Chromium can tell. */
  page: async ({ page, browserName }, use, info) => {
    const measure = process.env['COVERAGE'] === '1' && browserName === 'chromium';
    if (measure) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(page);
    if (!measure) return;
    const entries = await page.coverage.stopJSCoverage();
    await mkdir('reports/v8', { recursive: true });
    await Promise.all(
      entries.map(async (entry, i) => {
        // the game is the one script of any size, and a reload lists it again
        if (!entry.source || entry.source.length < 100_000) return;
        const ran = gzipSync(paint(entry, entry.source.length));
        await writeFile(`reports/v8/${scriptId(entry.source)}-${info.testId}-${info.retry}-${i}.gz`, ran);
      }),
    );
  },
  play: async ({ page, realMouse }, use) => {
    if (!realMouse) await page.addInitScript(pretendPointerLock);
    const faults: string[] = [];
    page.on('pageerror', (e) => faults.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') faults.push(m.text());
    });
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith('http') && url.hostname !== 'localhost') faults.push(`Outside request: ${r.url()}`);
    });
    const play = new Play(page);
    await use(play);
    expect(faults).toEqual(play.faults);
  },
});
export { expect } from '@playwright/test';
