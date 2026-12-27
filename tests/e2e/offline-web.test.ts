/**
 * Offline play in the build for web hosts. Runs with `SITE=web`. These tests serve dist-web themselves, so that they can
 * publish another release, slow the network down and see what still reaches the server.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';

import { type BrowserContext, devices, expect, type Locator, type Page, test } from '@playwright/test';

import { KILL } from '../../vite.offline';
import { Play, pretendPointerLock } from './play';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

class Host {
  release = 1;
  killed = false;
  slow = false;
  broken = false;
  /** What stands in for the version file: a page, as some hosts answer, or no file at all. */
  version: 'real' | 'page' | 'missing' = 'real';
  asked: string[] = [];
  url = '';
  private readonly server: Server = createServer();

  /** `/dragon-tiger-hill/` is GitHub Pages; `/` is Cloudflare, which redirects /index.html. */
  async open(base: string) {
    await new Promise<void>((done) => this.server.listen(0, 'localhost', done));
    const address = this.server.address();
    this.url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}${base}`;
    this.server.on('request', (request, response) => {
      const path = new URL(request.url ?? '/', this.url).pathname;
      this.asked.push(path);
      if (base === '/' && path === '/index.html') {
        response.writeHead(307, { location: '/' }).end();
        return;
      }
      const name = path.slice(base.length) || 'index.html';
      const send = async () => {
        try {
          const body = await this.read(name);
          response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream' }).end(body);
        } catch {
          response.writeHead(404).end();
        }
      };
      setTimeout(() => void send(), this.slow && name === 'index.html' ? 20_000 : 0);
    });
  }
  private async read(name: string): Promise<Buffer | string> {
    if (this.broken && name === 'manifest.webmanifest') throw new Error('broken');
    if (this.version === 'missing' && name === 'version.txt') throw new Error('missing');
    if (this.version === 'page' && name === 'version.txt') return '<!doctype html>';
    if (this.killed && name === 'sw.js') return KILL;
    const body = await readFile(join('dist-web', name));
    if (this.release === 1) return body;
    if (name === 'sw.js') return body.toString().replace(/VERSION = '\w+'/u, `VERSION = 'release${this.release}'`);
    if (name === 'version.txt') return `${this.release}`.padStart(10, '0');
    if (name === 'index.html')
      return body
        .toString()
        .replace('<head>', `<head data-release="${this.release}">`)
        .replace(/(?<=name="version" content=")\w+/u, `${this.release}`.padStart(10, '0'));
    return body;
  }
  close() {
    this.server.closeAllConnections();
    this.server.close();
  }
}

let host: Host;
test.beforeEach(() => {
  host = new Host();
});
test.afterEach(() => {
  host.close();
});

/** The visit counter is the one thing that comes from another host. A stub keeps the tests off the network. */
const prepare = async (context: BrowserContext) => {
  // a page that holds the real mouse of a Windows computer gets in the way of whoever is using it, see play.ts
  if (process.platform === 'win32') await context.addInitScript(pretendPointerLock);
  await context.route('https://eric15342335.github.io/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: '' }),
  );
};

async function visit(page: Page, url = host.url) {
  await page.goto(`${url}?webgl&e2e`);
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
}
/** `ready` resolves only once a worker has saved everything and taken its place. */
const saved = (page: Page) => page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).active));
const kept = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const lists = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return { names, urls: lists.flat().map((r) => r.url) };
  });
const registrations = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 1000));
    return (await navigator.serviceWorker.getRegistrations()).length;
  });

for (const base of ['/dragon-tiger-hill/', '/'])
  test(`starts and plays without a network, served from ${base}`, async ({ context, page }) => {
    test.slow(); // the game loads more than once
    await host.open(base);
    await prepare(context);
    await visit(page);
    await saved(page);
    const { urls } = await kept(page);
    expect(urls.filter((url) => !url.startsWith(host.url) || url.endsWith('.map'))).toEqual([]);
    expect(urls.filter((url) => url.endsWith('.mp3')).length).toBeGreaterThan(10);
    // the spare songs are not saved ahead, and one that has been played is kept
    expect(urls.filter((url) => url.includes('/audio/more/'))).toEqual([]);
    await page.reload();
    // Avoid competing with the main thread while WebKit is still building the scene.
    await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
    // Wait for this navigation to be controlled, then finish reading the
    // response before polling the worker's cache. Headers alone can race it.
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const spare = await page.evaluate(async () => {
      const src = document.getElementById('audio/more/walk-2.mp3')?.getAttribute('src') ?? '';
      const response = await fetch(src);
      if (!response.ok || !(await response.arrayBuffer()).byteLength) throw new Error('Empty spare track');
      return new URL(src, location.href).href;
    });
    // The worker awaits cache.put before returning the song. Check the entry
    // itself and keep the full URL check outside the short polling loop.
    await expect.poll(() => page.evaluate(async (url) => (await caches.match(url))?.ok, spare)).toBe(true);
    expect((await kept(page)).urls).toContain(spare);
    await page.close();

    await context.setOffline(true);
    host.asked = [];
    const later = await context.newPage();
    // Cloudflare answers /index.html with a redirect; offline the saved page stands in for it
    await visit(later, base === '/' ? `${host.url}index.html` : host.url);
    const play = new Play(later);
    await play.start();
    await play.skipScenes();
    expect(await play.run(1)).toMatchObject({ phase: 'playing' });
    const lost = await later.evaluate(async (played) => {
      const files = [...document.querySelectorAll('script[type="application/octet-stream"]')];
      const ahead = files.filter((file) => !file.id.startsWith('audio/more/')).map((file) => file.getAttribute('src'));
      const replies = await Promise.all([...ahead, played].map((src) => fetch(src ?? '')));
      return replies.filter((reply) => !reply.ok).map((reply) => reply.url);
    }, spare);
    expect(lost).toEqual([]);
    // the browser looks for a new worker by itself, which the pretended loss of network does not stop
    expect(host.asked.filter((path) => !path.endsWith('/sw.js'))).toEqual([]);
  });

test('brings a new release at the next online start, and never mixes it with the old copy', async ({
  context,
  page,
}) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  await prepare(context);
  await visit(page);
  await saved(page);
  const before = (await kept(page)).names;
  // a spare song that has been played
  const song = await page.evaluate(async ([name]) => {
    const src = document.getElementById('audio/more/walk-2.mp3')?.getAttribute('src') ?? '';
    await (await caches.open(name)).add(src);
    return new URL(src, location.href).href;
  }, before);

  host.release = 2;
  // A browser stops drawing a tab that you leave, but without a window every tab stays visible, and the title screen's
  // rain kept two of a build server's four processors busy while the next tab loaded. The tab itself must stay open.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.pause();
  });
  const next = await context.newPage();
  await visit(next);
  await expect(next.locator('head')).toHaveAttribute('data-release', '2');
  // the old tab is still open: its copy stays until it closes
  await expect.poll(async () => (await kept(next)).names, { timeout: 60_000 }).toHaveLength(2);
  expect((await kept(next)).names).toEqual(expect.arrayContaining(before));

  // a network too slow for the page gets the old page, whose files are all still there
  host.slow = true;
  await visit(next);
  await expect(next.locator('head')).not.toHaveAttribute('data-release');
  host.slow = false;

  await page.close();
  await next.close();
  const last = await context.newPage();
  await visit(last);
  await expect.poll(async () => (await kept(last)).names, { timeout: 60_000 }).toEqual(['dth-release2']);
  expect((await kept(last)).urls, 'the song came along').toContain(song);
  await context.setOffline(true);
  await visit(last);
  await expect(last.locator('head')).toHaveAttribute('data-release', '2');
});

test('the kill switch removes the worker and only our caches', async ({ context, page }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  await prepare(context);
  await visit(page);
  await saved(page);
  await page.evaluate(() => caches.open('another-site'));

  host.killed = true;
  await visit(page);
  await expect.poll(async () => (await kept(page)).names, { timeout: 60_000 }).toEqual(['another-site']);
  await visit(page);
  host.asked = [];
  await page.evaluate(() => fetch('./manifest.webmanifest'));
  expect(host.asked).toContain('/dragon-tiger-hill/manifest.webmanifest');
});

test('the reset button in the settings starts from scratch', async ({ context, page }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  await prepare(context);
  await visit(page);
  await saved(page);
  await page.evaluate(async () => {
    await caches.open('another-site');
    localStorage.setItem('another-site', 'stays');
    const save = { version: 2, cash: 5000, chapter: 3, trial: 70, records: { 'metres.foot': 4000 } };
    localStorage.setItem(
      'dragon-tiger-hill',
      JSON.stringify({ state: { settings: { music: 0.1 }, save }, version: 0 }),
    );
  });
  await visit(page);
  const has = () =>
    page.evaluate(() => {
      const { state } = JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '{"state":{"save":{}}}');
      return [state.save.cash, state.save.chapter, state.settings?.music, localStorage.getItem('another-site')];
    });
  expect(await has()).toEqual([5000, 3, 0.1, 'stays']);

  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: '重設遊戲' }).click();
  // a slip of the finger costs nothing
  await page.getByRole('button', { name: '唔好住' }).click();
  expect(await has()).toEqual([5000, 3, 0.1, 'stays']);

  const copy = (await kept(page)).names.find((name) => name.startsWith('dth-')) ?? '';
  await page.evaluate((name) => caches.open(name).then((cache) => cache.put('./mark', new Response(''))), copy);
  await page.getByRole('button', { name: '重設遊戲' }).click();
  const loaded = page.waitForEvent('load');
  await page.getByRole('button', { name: '重新嚟過' }).click();
  await loaded;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  await expect(page.getByRole('button', { name: '繼續' })).toHaveCount(0);
  expect(await has()).toEqual([120, 0, 0.6, 'stays']);
  const kit = await page.evaluate(() => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '').state.save);
  expect([kit.trial, kit.records['metres.foot']], 'the records stay').toEqual([70, 4000]);
  const { names, urls } = await kept(page);
  expect(names).toContain('another-site');
  expect(urls.filter((url) => url.endsWith('/mark'))).toEqual([]);
});

test('a reset holds when the game is also open in another tab', async ({ context, page }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  await prepare(context);
  await visit(page);
  // a hidden tab is not drawn, but here both are, and the moving title made the other load five times slower
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const other = await context.newPage();
  await visit(other);
  // wanted in the other tab, which saves that as it closes
  await other.evaluate(() => {
    const { game } = window;
    game.begin();
    game.crime('murder');
  });
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: '重設遊戲' }).click();
  const loaded = [page, other].map((tab) => tab.waitForEvent('load'));
  await page.getByRole('button', { name: '重新嚟過' }).click();
  await Promise.all(loaded);
  await other.goto('about:blank');
  const heat = await page.evaluate(() => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '').state.save.heat);
  expect(heat).toBe(0);
});

test('of two open games, the older one does not write over what the other has saved', async ({ context, page }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  await prepare(context);
  await visit(page);
  await saved(page);
  await page.evaluate(() => {
    window.game.begin();
    window.game.businesses['customer'].give('pistol', 12);
  });
  const other = await context.newPage();
  await visit(other);
  const loaded = page.waitForEvent('load');
  await other.evaluate(() => {
    window.game.begin();
    window.game.businesses['customer'].give('smg', 30);
  });
  await loaded;
  await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
  // back at the title it keeps up with the other one
  await other.evaluate(() => {
    window.game.businesses['customer'].protect();
  });
  await expect.poll(() => page.evaluate(() => window.game.businesses['customer'].armour())).toBeGreaterThan(0);
  await page.goto('about:blank');
  const save = await other.evaluate(() => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '').state.save);
  expect(save.guns).toEqual(['pistol', 'smg']);
  expect(save.armour).toBeGreaterThan(0);
});

test('a copy that cannot be saved leaves the game alone', async ({ context, page }) => {
  await host.open('/dragon-tiger-hill/');
  host.broken = true;
  await prepare(context);
  const faults: string[] = [];
  page.on('pageerror', (e) => faults.push(e.message));
  await visit(page);
  await expect.poll(() => registrations(page), { timeout: 60_000 }).toBe(0);
  const play = new Play(page);
  await play.start();
  expect(faults).toEqual([]);
});

const saver = () => Object.defineProperty(navigator, 'connection', { value: { saveData: true } });

test('a phone saves nothing in a browser tab, only once installed; Data Saver saves nothing', async ({ browser }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  const open = async (options: Parameters<typeof browser.newContext>[0], setUp: () => void) => {
    const context = await browser.newContext(options);
    await prepare(context);
    await context.addInitScript(setUp);
    const page = await context.newPage();
    await visit(page);
    const count = await registrations(page);
    await context.close();
    return count;
  };
  const phone = devices['Pixel 7 landscape'];
  expect(await open(phone, () => undefined)).toBe(0);
  expect(await open(phone, () => Object.defineProperty(navigator, 'standalone', { value: true }))).toBe(1);
  expect(await open({}, saver)).toBe(0);
});

/** Plays on until the news is up: whatever else is being said goes first. */
const appears = (play: Play, news: Locator) =>
  expect
    .poll(async () => {
      await play.run(1);
      return news.isVisible();
    })
    .toBe(true);

test('says once that a newer version is out, and updating keeps your place', async ({ context, page }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  await prepare(context);
  await page.clock.install();
  await visit(page);
  await saved(page);
  const play = new Play(page);
  await play.start();
  await play.skipScenes();
  await play.run(15);
  const plate = page.getByText('出咗新版本');
  const button = page.getByRole('button', { name: '即刻更新' });
  const asks = () => host.asked.filter((path) => path.endsWith('/version.txt')).length;
  const minute = async () => {
    const before = asks();
    await page.clock.fastForward(60_000);
    await expect.poll(asks).toBe(before + 1);
    // the reply has reached the page by the time a later one has
    await page.evaluate(() => fetch('./manifest.webmanifest').then((reply) => reply.text()));
    await play.run(2);
  };

  host.release = 2;
  host.version = 'missing';
  await minute();
  await expect(plate).toBeHidden();
  host.version = 'page';
  await minute();
  await expect(plate).toBeHidden();
  await page.evaluate(() => window.flow.send({ type: 'PAUSE' }));
  await expect(button).toBeHidden();
  await page.evaluate(() => window.flow.send({ type: 'RESUME' }));

  // a gun fired a moment ago is a fight, and the news waits until it is over
  host.version = 'real';
  await page.evaluate(() => {
    window.game.combat.quiet = 0;
  });
  await minute();
  await expect(plate).toBeHidden();

  // nor does it come up over a shop menu, a viewfinder, a storm signal or a chase
  const held = async (what: string, on: () => Promise<unknown>, off: () => Promise<unknown>) => {
    await on();
    await play.run(10);
    await expect(plate, what).toBeHidden();
    await off();
  };
  await held(
    'shop menu',
    async () => {
      await play.visit('dealer');
      await play.press('enter');
      await expect(page.getByRole('button', { name: '走人' })).toBeVisible();
    },
    () => play.press('kick'),
  );
  await held(
    'photo mode',
    () => play.press('photo'),
    () => play.press('photo'),
  );
  // or an officer would have made the arrest before the signal is taken down
  await page.evaluate(() => {
    window.game.police['addGuard'] = () => undefined;
  });
  const signal = (points: number) => () => page.evaluate((p) => window.game.director['s'].heat(p), points);
  await held('storm signal', signal(30), signal(0));
  await held(
    'chase',
    async () => {
      await play.chapter(1);
      await page.evaluate(() => window.game.director.signal({ type: 'entered', vehicle: 'coupe' }));
      await play.skipScenes();
      expect(await page.evaluate(() => window.game.director.step?.kind)).toBe('chase');
    },
    async () => {
      await play.chapter(0);
    },
  );
  // the new chapter has news of its own first
  await appears(play, plate);
  await expect(plate).toBeVisible();
  await play.run(9);
  await expect(plate).toBeHidden();
  await minute();
  await expect(plate).toBeHidden();

  const place = () => page.evaluate(() => window.game.player.position.toArray());
  const before = await place();
  await page.evaluate(() => window.flow.send({ type: 'PAUSE' }));
  const update = async () => {
    await Promise.all([page.waitForEvent('load'), button.click()]);
    await page.waitForFunction(() => 'game' in window, null, { timeout: 120_000 });
    const after = await place();
    expect(Math.hypot(...after.map((v, i) => v - (before[i] ?? 0)))).toBeLessThan(0.5);
  };
  // a network too slow for the new page gets the old one, which still has the button and does not load itself again
  host.slow = true;
  await update();
  await expect(page.locator('head')).not.toHaveAttribute('data-release');
  await expect(button).toBeVisible();
  host.slow = false;
  host.asked = [];
  await update();
  await expect(page.locator('head')).toHaveAttribute('data-release', '2');
  await expect.poll(asks).toBe(1);
  await expect(button).toBeHidden();
});

test('keeps the news of a newer version clear of the keys on a small phone', async ({ browser }) => {
  test.slow();
  await host.open('/dragon-tiger-hill/');
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 320, height: 568 },
    serviceWorkers: 'block',
  });
  await prepare(context);
  const page = await context.newPage();
  await page.route('**/version.txt', (route) => route.fulfill({ body: '0000000002' }));
  const play = new Play(page);
  await play.speak('en-HK');
  await visit(page);
  await page.evaluate(() => window.game.begin());
  await play.skipScenes();
  const plate = page.getByText('New version');
  await appears(play, plate);
  const news = await plate.boundingBox();
  const key = await page.getByRole('button', { name: 'Switch weapon' }).boundingBox();
  expect((key?.x ?? 0) - ((news?.x ?? 0) + (news?.width ?? 0))).toBeGreaterThanOrEqual(8);
  await context.close();
});
