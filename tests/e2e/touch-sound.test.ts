import type { Page } from '@playwright/test';

import { expect, type Play, test } from './play';

/**
 * A simulation of an iPhone, not an iPhone: an element may only play once it was touched during a tap. WebKit counts
 * `load()` as a touch; `strict` does not, to stand for a phone that refuses the song anyway.
 */
async function iphone(page: Page, play: Play, strict = false) {
  await page.addInitScript((onlyPlay) => {
    let tapping = false;
    for (const kind of ['pointerup', 'click'])
      window.addEventListener(
        kind,
        () => {
          tapping = true;
          setTimeout(() => (tapping = false), 0);
        },
        true,
      );
    const playing: HTMLMediaElement[] = [];
    const Plain = window.Audio;
    const phone = function (src?: string) {
      const element = new Plain(src);
      const load = element.load.bind(element);
      const start = element.play.bind(element);
      let allowed = false;
      element.load = () => {
        allowed ||= tapping && !onlyPlay;
        load();
      };
      element.play = () => {
        allowed ||= tapping;
        if (!allowed) return Promise.reject(new DOMException('no tap', 'NotAllowedError'));
        playing.push(element);
        return start();
      };
      return element;
    };
    const contexts: AudioContext[] = [];
    const Context = window.AudioContext;
    const kept = class extends Context {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.push(this);
      }
    };
    Object.assign(window, { Audio: phone, AudioContext: kept });
    Object.assign(window, {
      heard: () => playing.some((e) => !e.paused && e.currentTime > 0),
      call: () => {
        for (const e of playing) e.pause();
        return Promise.all(contexts.filter((c) => c.state !== 'closed').map((c) => c.suspend()));
      },
    });
    // nothing but the music, or the rain would pass for it
    const state = { settings: { effects: 0 } };
    localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state, version: 0 }));
  }, strict);
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.run(0.5);
}

/** The loudest sample of the next fifth of a second, after the song's own fader or on the way to the speakers. */
const loudest = (page: Page, after: 'fader' | 'speakers') =>
  page.evaluate((where) => {
    const { audio } = window.game;
    const node = where === 'fader' ? audio['deck']['playing']?.gain : audio['music'].context.destination;
    if (!node) return 0;
    const ear = node.context.createAnalyser();
    node.connect(ear);
    return new Promise<number>((done) => {
      setTimeout(() => {
        const wave = new Float32Array(ear.fftSize);
        ear.getFloatTimeDomainData(wave);
        node.disconnect(ear);
        done(wave.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0));
      }, 200);
    });
  }, after);

test('music plays under the rules of an iPhone, and comes back after a call', async ({ page, play }) => {
  await iphone(page, play);
  await expect.poll(() => page.evaluate('heard()')).toBe(true);
  await expect.poll(() => loudest(page, 'fader')).toBeGreaterThan(0.01);
  await expect.poll(() => loudest(page, 'speakers')).toBeGreaterThan(0.01);

  await page.evaluate('call()');
  expect(await page.evaluate(() => window.game.audio.state)).toBe('suspended');
  expect(await page.evaluate('heard()')).toBe(false);
  await page.touchscreen.tap(420, 150);
  await expect.poll(() => page.evaluate(() => window.game.audio.state)).toBe('running');
  await play.run(0.2);
  await expect.poll(() => page.evaluate('heard()')).toBe(true);
  await expect.poll(() => loudest(page, 'speakers')).toBeGreaterThan(0.01);
});

test('nothing sounds while you are in another app', async ({ page, play }) => {
  await iphone(page, play);
  await expect.poll(() => loudest(page, 'speakers')).toBeGreaterThan(0.01);
  const leave = (hidden: boolean) =>
    page.evaluate((away) => {
      Object.defineProperty(document, 'hidden', { value: away, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await leave(true);
  await expect.poll(() => loudest(page, 'speakers')).toBeLessThan(0.001);
  // also the one that was still fading out
  await expect.poll(() => page.evaluate('heard()')).toBe(false);
  await leave(false);
  await page.touchscreen.tap(420, 150);
  await expect.poll(() => page.evaluate('heard()')).toBe(true);
  await expect.poll(() => loudest(page, 'speakers')).toBeGreaterThan(0.01);
});

test('a song the phone refused is tried again on the next tap', async ({ page, play }) => {
  await iphone(page, play, true);
  expect(await page.evaluate('heard()')).toBe(false);
  await page.touchscreen.tap(420, 150);
  await expect.poll(() => page.evaluate('heard()')).toBe(true);
});

test('a song goes on where it was after a chase, and through a conversation', async ({ page, play }) => {
  await iphone(page, play);
  const song = () =>
    page.evaluate(() => {
      const deck = window.game.audio['deck']['playing'];
      return { file: deck?.file, at: deck?.element.currentTime ?? 0 };
    });
  await expect.poll(async () => (await song()).at).toBeGreaterThan(1);
  const { file } = await song();
  expect(file).toContain('walk');
  await page.evaluate(() => window.game['score'](true));
  expect((await song()).file).toBe(file);
  await page.evaluate(() => {
    window.game.audio.score('chase');
  });
  await expect.poll(async () => (await song()).file).toContain('chase');
  await page.evaluate(() => {
    window.game.audio.score('walk');
  });
  await expect.poll(async () => (await song()).file).toBe(file);
  expect((await song()).at).toBeGreaterThan(1);
});
