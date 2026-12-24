/** Opens a build of the game in a headless browser, ready to be stepped by hand. Shared by every script that looks at it. */
import { chromium } from '@playwright/test';

export interface Opening {
  page?: string;
  tier?: string;
  size?: string;
  dpr?: number;
  touch?: boolean;
  /** Stay on the title screen. */
  title?: boolean;
  /** Draw with WebGPU, as a desktop browser would. It needs GPU=1. */
  webgpu?: boolean;
}
/** Places worth looking at: x, y, z and heading. */
export const SPOTS: Record<string, readonly [number, number, number, number]> = {
  street: [60, 12.4, -187, 1.57],
  campus: [98, 55.3, -40, 0],
  battery: [-40, 162.3, 392, 3.14],
  pier: [20, 3.6, -326, 1.57],
  bonham: [120, 48, -48, 1.57],
  courtyard: [78.7, 55.3, 14, 3.14],
  centennial: [-170, 56.3, 46, 0.6],
  hill: [20, 144.5, 275, 2.2],
};

/**
 * A browser that draws on the CPU, so it works on a machine without a graphics card. With GPU=1 in the environment it is
 * the installed Chrome on the real card instead, with the frame rate cap off. GPU=fast is for getting pictures and tests
 * done sooner, not for timing: the test browser on the fastest card there is.
 */
export const HARDWARE = process.env['GPU'] === '1';
const FAST = ['--enable-gpu', '--use-angle=vulkan', '--force_high_performance_gpu', '--ignore-gpu-blocklist'];
export const launch = () =>
  HARDWARE
    ? chromium.launch({
        channel: 'chrome',
        args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
      })
    : chromium.launch({
        executablePath: process.env['CHROMIUM_PATH'] || undefined,
        args:
          process.env['GPU'] === 'fast'
            ? FAST
            : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      });

export async function openGame(o: Opening = {}) {
  const site = Bun.serve({ port: 0, fetch: () => new Response(Bun.file(o.page ?? 'dist/index.html')) });
  const browser = await launch();
  const [width, height] = (o.size ?? '844x390').split('x').map(Number);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: o.dpr ?? 1,
    hasTouch: o.touch ?? false,
    isMobile: o.touch ?? false,
  });
  const page = await context.newPage();
  const complaints: string[] = [];
  page.on('pageerror', (e) => complaints.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text());
  });
  // on Windows the installed Chrome traps the real cursor when a page holds the mouse, even without a window
  await page.addInitScript(() => {
    Element.prototype.requestPointerLock = () => Promise.reject(new Error('The scripts leave the mouse alone'));
  });
  await page.addInitScript((tier) => {
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { settings: { tier } }, version: 0 }));
  }, o.tier ?? 'medium');
  await page.goto(`${site.url.href}?${o.webgpu ? '' : 'webgl&'}e2e`);
  const stopped = page.getByRole('alert');
  await Promise.race([
    page.waitForFunction(() => 'game' in window, null, { timeout: 240_000 }),
    stopped.waitFor({ timeout: 240_000 }),
  ]);
  if (await stopped.isVisible()) throw new Error(`The game did not start: ${await stopped.innerText()}`);
  await page.evaluate(() => window.game.gfx.renderer.setAnimationLoop(null));
  if (!o.title) {
    await page.getByRole('button').first().click();
    await page.waitForFunction(() => window.game.stats().phase !== 'title');
  }
  return {
    page,
    complaints,
    /** Puts the player somewhere and lets the camera, traffic and crowd settle. */
    async stand([x, y, z, heading]: readonly [number, number, number, number], minutes?: number, storm?: number) {
      await page.evaluate(
        ([px, py, pz, h, time, weather]) => {
          const { game, flow } = window;
          for (let i = 0; i < 10; i++) {
            if (game.stats().phase === 'scene') flow.send({ type: 'SKIP' });
            game.tick(1 / 30);
          }
          if (time !== null) game.world.sky.minutes = time;
          if (weather !== null) game.world.sky.storm = weather;
          game.player.teleport(px, py, pz, h);
          game.rig.snap(game.player.position, h);
          for (let i = 0; i < 60; i++) game.tick(1 / 30);
        },
        [x, y, z, heading, minutes ?? null, storm ?? null] as const,
      );
    },
    /** Draws one frame and returns it as a JPEG. */
    async picture() {
      const url = await page.evaluate(async () => {
        await new Promise((done) => {
          requestAnimationFrame(done);
        });
        // a slow machine may still be drawing the last frame, and buffers in use cost the driver a copy each: wait for it
        const gl = Reflect.get(window.game.gfx.renderer.backend, 'gl');
        gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        window.game.gfx.render();
        return window.game.gfx.renderer.domElement.toDataURL('image/jpeg', 0.9);
      });
      return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    },
    async close() {
      await browser.close();
      await site.stop(true);
    },
  };
}
