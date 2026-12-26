/** Opens a build of the game in a headless browser, ready to be stepped by hand. Shared by every script that looks at it. */
import { chromium, firefox } from '@playwright/test';

import { COURT, GALLERY, MAIN, MAIN_PLAN } from '../../src/world/buildings/main-levels';
import { PROCESSOR } from './site';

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
  browser?: BrowserName;
}
export type BrowserName = 'chromium' | 'firefox';
/** Places worth looking at: x, y, z and heading. */
export const SPOTS: Record<string, readonly [number, number, number, number]> = {
  street: [60, 12.4, -187, 1.57],
  campus: [COURT.x, COURT.y + 0.3, COURT.z - 4, 0],
  battery: [-85, 162.3, 407, 3.14],
  pier: [20, 3.6, -326, 1.57],
  bonham: [120, 48, -48, 1.57],
  courtyard: [MAIN.x - 19.3 * MAIN_PLAN, GALLERY + 0.3, MAIN.z + 45.5 * MAIN_PLAN, 3.14],
  centennial: [-219, 56.3, 5, 1.16],
  hill: [20, 144.5, 275, 2.2],
};

/**
 * A browser that draws on the CPU, so it works on a machine without a graphics card. With GPU=1 in the environment it is
 * the installed Chrome on the real card instead, with the frame rate cap off. GPU=fast is for getting pictures and tests
 * done sooner, not for timing: the test browser on the fastest card there is.
 */
export const HARDWARE = process.env['GPU'] === '1';
const FAST = ['--enable-gpu', '--use-angle=vulkan', '--force_high_performance_gpu', '--ignore-gpu-blocklist'];
/** Firefox draws on the graphics card even headless. These let it say which one, and keep its clock fine. */
const FIREFOX = {
  'webgl.force-enabled': true,
  'webgl.sanitize-unmasked-renderer': false,
  'privacy.reduceTimerPrecision': false,
};
/** More switches for Chrome, such as --use-adapter-luid to draw on the same chip as Firefox. */
const EXTRA = process.env['CHROME_ARGS']?.split(' ') ?? [];
export const launch = (browser: BrowserName = 'chromium') => {
  if (browser === 'firefox')
    return firefox.launch({
      // 0 takes the frame rate cap off, as the switches below do for Chrome
      firefoxUserPrefs: HARDWARE ? { ...FIREFOX, 'layout.frame_rate': 0 } : FIREFOX,
    });
  return HARDWARE
    ? chromium.launch({
        channel: 'chrome',
        args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', ...EXTRA],
      })
    : chromium.launch({
        executablePath: process.env['CHROMIUM_PATH'] || undefined,
        args: process.env['GPU'] === 'fast' ? FAST : [...PROCESSOR, '--ignore-gpu-blocklist'],
      });
};

/** Times React's scheduled work, which it runs from a message channel, in either browser. */
const timeReact = () => {
  const own = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  Object.defineProperty(MessagePort.prototype, 'onmessage', {
    ...own,
    set(this: MessagePort, handle: ((e: MessageEvent) => void) | null) {
      own?.set?.call(
        this,
        handle &&
          ((e: MessageEvent) => {
            const from = performance.now();
            handle.call(this, e);
            Reflect.set(window, 'reactMs', Number(Reflect.get(window, 'reactMs') ?? 0) + performance.now() - from);
          }),
      );
    },
  });
};

/** A renderer that draws on the processor. Its times compare builds and say nothing about graphics. */
export const software = (chip: string) => /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/iu.test(chip);

/** For every page a script presses a button on: on Windows a page that holds the mouse traps the real cursor, even without a window. */
export const leaveMouse = () => {
  Element.prototype.requestPointerLock = () => Promise.reject(new Error('The scripts leave the mouse alone'));
};

export async function openGame(o: Opening = {}) {
  const site = Bun.serve({ port: 0, fetch: () => new Response(Bun.file(o.page ?? 'dist/index.html')) });
  const browser = await launch(o.browser);
  const [width, height] = (o.size ?? '844x390').split('x').map(Number);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: o.dpr ?? 1,
    hasTouch: o.touch ?? false,
    // Firefox has no such switch and refuses it
    ...(o.browser !== 'firefox' && { isMobile: o.touch ?? false }),
  });
  const page = await context.newPage();
  const complaints: string[] = [];
  page.on('pageerror', (e) => complaints.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text());
  });
  await page.addInitScript(leaveMouse);
  await page.addInitScript(timeReact);
  // headless Firefox grants full screen at the size of an imaginary monitor, and the picture would no longer be the one asked for
  if (o.browser === 'firefox')
    await page.addInitScript(() => {
      Element.prototype.requestFullscreen = () => Promise.resolve();
    });
  await page.addInitScript((tier) => {
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { settings: { tier } }, version: 0 }));
  }, o.tier ?? 'medium');
  const from = performance.now();
  await page.goto(`${site.url.href}?${o.webgpu ? '' : 'webgl&'}e2e`);
  const stopped = page.getByRole('alert');
  await Promise.race([
    page.waitForFunction(() => 'game' in window, null, { timeout: 240_000 }),
    stopped.waitFor({ timeout: 240_000 }),
  ]);
  if (await stopped.isVisible()) throw new Error(`The game did not start: ${await stopped.innerText()}`);
  const loaded = { title: (performance.now() - from) / 1000, play: 0 };
  await page.evaluate(() => window.game.gfx.renderer.setAnimationLoop(null));
  if (!o.title) {
    const pressed = performance.now();
    await page.getByRole('button').first().click();
    await page.waitForFunction(() => window.game.stats().phase !== 'title');
    loaded.play = (performance.now() - pressed) / 1000;
  }
  const chip = await page.evaluate(() => {
    const { backend } = window.game.gfx.renderer;
    const gl = Reflect.get(backend, 'gl');
    if (gl) return String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL));
    const info = Reflect.get(backend, 'device')?.adapterInfo;
    return `WebGPU ${info?.vendor} ${info?.architecture} ${info?.description}`;
  });
  const refused =
    (o.webgpu && !chip.startsWith('WebGPU') && `no WebGPU in this browser, which drew with WebGL: ${chip}`) ||
    (HARDWARE && software(chip) && `a software renderer is no graphics benchmark: ${chip}`);
  if (refused) {
    await browser.close();
    await site.stop(true);
    throw new Error(refused);
  }
  return {
    page,
    complaints,
    chip,
    loaded,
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
