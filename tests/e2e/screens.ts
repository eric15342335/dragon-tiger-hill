/** The screens the interface is checked on, and what can be wrong with it on one of them. */
import type { Page } from '@playwright/test';

import { expect, inOrder, type Play, test } from './play';

export type Size = readonly [width: number, height: number];
const PHONES: readonly Size[] = [
  [320, 568],
  [360, 640],
  [390, 844],
  [412, 915],
  [568, 320],
  [667, 375],
  [740, 320],
  [740, 360],
  [780, 360],
  [844, 390],
  [932, 430],
];
const TABLETS: readonly Size[] = [
  [768, 1024],
  [1024, 768],
  [1180, 820],
];
export const TOUCH: readonly Size[] = [...PHONES, ...TABLETS];
export const DESKTOPS: readonly Size[] = [
  [960, 540],
  [1024, 600],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
];

/** How far a notch and a home bar reach in from each edge. */
export interface Insets {
  top?: number;
  left?: number;
  right?: number;
  bottom?: number;
}

/** Gives the page a notch and a home bar. */
export async function notch(page: Page, browserName: string, insets: Insets) {
  if (browserName === 'chromium') {
    const phone = await page.context().newCDPSession(page);
    await phone.send('Emulation.setSafeAreaInsetsOverride', { insets });
    return;
  }
  // only Chromium can fake a notch: elsewhere the rules that ask for one are given its size
  const rewritten = await page.evaluate((size) => {
    let count = 0;
    for (const style of document.querySelectorAll('style'))
      style.textContent = style.textContent.replaceAll(
        /env\(safe-area-inset-(top|right|bottom|left)[^)]*\)/gu,
        (_, side: keyof Insets) => {
          count += 1;
          return `${size[side] ?? 0}px`;
        },
      );
    return count;
  }, insets);
  expect(rewritten).toBeGreaterThan(0);
}

/** Everything that can be read or pressed in the layer on top, and what is wrong with where it is. */
export const faults = (page: Page, insets: Insets = {}) =>
  page.evaluate(({ top = 0, left = 0, right = 0, bottom = 0 }) => {
    // the signal badge drops in from above
    for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
    const ui = document.querySelector('#ui');
    if (!ui) return { wrong: ['no interface'], names: [] };
    // a menu covers what is under it, on purpose
    const layer =
      Array.from(ui.querySelectorAll('[role=dialog], [role=alertdialog], dialog, section.plate')).at(-1) ?? ui;
    const CONTROL = 'button, a[href], textarea, [role=slider]';
    const words = new Map(
      Array.from(layer.querySelectorAll('*'), (e) => [
        e,
        Array.from(e.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()),
      ]),
    );
    const hidden = (e: Element) => {
      if (!(e instanceof HTMLCanvasElement) && e.closest('[aria-hidden=true]')) return true;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
      // words kept for screen readers are squeezed into a pixel
      for (let a: Element | null = e; a && a !== layer; a = a.parentElement) {
        const box = a.getBoundingClientRect();
        if (getComputedStyle(a).position === 'absolute' && box.width <= 1 && box.height <= 1) return true;
      }
      return false;
    };
    const wrong = new Set<string>();
    const things = Array.from(words.keys())
      .filter((e) => e.matches(`${CONTROL}, canvas, progress`) || (words.get(e)?.length ?? 0) > 0)
      .filter((e) => !(e instanceof SVGElement) && !hidden(e))
      .map((e) => {
        const control = e.matches(CONTROL);
        const whole = control || e.matches('canvas, progress');
        // a link that wraps is two boxes, not one round both and the words between
        const rects = e.matches('a')
          ? Array.from(e.getClientRects())
          : whole
            ? [e.getBoundingClientRect()]
            : (words.get(e) ?? []).flatMap((n) => {
                const range = document.createRange();
                range.selectNodeContents(n);
                // a large face reports more height than its letters take, so keep the height of the type size
                const size = Number.parseFloat(getComputedStyle(e).fontSize);
                return Array.from(range.getClientRects(), (r) => {
                  const spare = Math.max(0, r.height - size) / 2;
                  return new DOMRect(r.left, r.top + spare, r.width, r.height - 2 * spare);
                });
              });
        const name =
          e instanceof HTMLCanvasElement
            ? 'map'
            : (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40);
        if (!whole && Number.parseFloat(getComputedStyle(e).fontSize) < 11) wrong.add(`${name} is too small to read`);
        const key = e.parentElement?.closest('button');
        const seen = rects
          .filter((r) => r.width > 0 && r.height > 0)
          .map((r) => {
            if (key && !whole) {
              const k = key.getBoundingClientRect();
              if (r.left < k.left - 1 || r.right > k.right + 1 || r.top < k.top - 1 || r.bottom > k.bottom + 1)
                wrong.add(`${name} spills out of its key`);
            }
            // `at` is where it can be brought to by scrolling, `shown` what of it can be seen now
            const at = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
            const shown = Object.assign({}, at);
            for (let a = whole ? e.parentElement : e; a && a !== document.body; a = a.parentElement) {
              const style = getComputedStyle(a);
              const box = a.getBoundingClientRect();
              for (const [flow, near, far, room, all] of [
                [style.overflowX, 'left', 'right', a.clientWidth, a.scrollWidth],
                [style.overflowY, 'top', 'bottom', a.clientHeight, a.scrollHeight],
              ] as const) {
                if (flow === 'visible') continue;
                shown[near] = Math.max(shown[near], box[near]);
                shown[far] = Math.min(shown[far], box[far]);
                if (flow === 'auto' || flow === 'scroll') {
                  if (near === 'left' && all > room + 1 && a.getAttribute('role') !== 'tablist')
                    wrong.add(`${a.tagName} ${a.className} scrolls sideways`);
                  const size = at[far] - at[near];
                  if (all > room + 1) {
                    at[near] = Math.min(Math.max(at[near], box[near]), box[far] - size);
                    at[far] = at[near] + size;
                  }
                }
                if (at[near] < box[near] - 1 || at[far] > box[far] + 1) wrong.add(`${name} is cut off`);
              }
            }
            if (
              at.left < left - 0.5 ||
              at.top < top - 0.5 ||
              at.right > innerWidth - right + 0.5 ||
              at.bottom > innerHeight - bottom + 0.5
            )
              wrong.add(`${name} is off the screen or under the notch`);
            return shown;
          })
          .filter((r) => r.right > r.left && r.bottom > r.top);
        return { e, name, control, whole, rects: seen };
      })
      .filter((t) => t.rects.length > 0);

    const touch = matchMedia('(pointer: coarse)').matches;
    const keys = touch ? things.filter((t) => t.control && !(t.e.matches('a') && t.e.closest('p, li'))) : [];
    for (const { e, name } of keys) {
      // a switch or a slider is pressed anywhere along its row
      const row = e.matches('[role=slider]') ? e.parentElement?.parentElement : null;
      const box = (row ?? (e.matches('[role=switch]') ? e.parentElement : null) ?? e).getBoundingClientRect();
      if (Math.min(box.width, box.height) < 43.5)
        wrong.add(`${name} is ${Math.round(box.width)} by ${Math.round(box.height)} to touch`);
    }
    // tabs and rows of a list sit flush, as such things do
    for (const [i, a] of keys.entries())
      for (const b of keys.slice(i + 1)) {
        const list = a.e.closest('[role=tablist], ul');
        if (a.e.contains(b.e) || b.e.contains(a.e) || (list && list === b.e.closest('[role=tablist], ul'))) continue;
        const [p, q] = [a.rects[0], b.rects[0]];
        if (!p || !q) continue;
        const apart = Math.hypot(
          Math.max(0, p.left - q.right, q.left - p.right),
          Math.max(0, p.top - q.bottom, q.top - p.bottom),
        );
        if (apart > 0 && apart < 7.5) wrong.add(`${a.name} and ${b.name} are ${Math.round(apart)} px apart`);
      }
    for (const [i, a] of things.entries())
      for (const b of things.slice(i + 1)) {
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        for (const p of a.rects)
          for (const q of b.rects) {
            const x = Math.min(p.right, q.right) - Math.max(p.left, q.left);
            const y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
            if (x > 0.5 && y > 0.5) wrong.add(`${a.name} covers ${b.name} by ${Math.round(x)} by ${Math.round(y)}`);
          }
      }
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) wrong.add('the page scrolls');
    for (const c of ui.querySelectorAll('button > canvas')) {
      const box = c.getBoundingClientRect();
      if (Math.abs(box.width - box.height) > 0.5) wrong.add('the round map is not round');
    }
    const box = (css: string) => ui.querySelector(css)?.getBoundingClientRect();
    const short = innerHeight <= 480 && innerWidth > innerHeight;
    // whoever is speaking has the rest of a short screen
    if (short && (box('.subtitles')?.height ?? 0) > innerHeight * 0.35) wrong.add('the subtitles hide the speaker');
    // the sights are in the middle
    if (short && (box('.touch .notice .over')?.bottom ?? 0) > innerHeight / 2) wrong.add('the news covers the sights');
    const lens = box('.viewfinder');
    if (lens && lens.width < innerWidth * 0.4) wrong.add('the viewfinder is a slot');
    const sheet = ui.querySelector<HTMLCanvasElement>('canvas.object-contain');
    if (sheet && innerWidth > innerHeight && innerHeight >= 700) {
      const { width, height } = sheet.getBoundingClientRect();
      const k = Math.min(width / sheet.width, height / sheet.height);
      if ((sheet.width * sheet.height * k * k) / (width * height) < 0.7) wrong.add('the map is small in its box');
    }
    const rows = ui.querySelector('.map-key');
    if (rows && innerWidth > innerHeight && innerHeight >= 390 && rows.scrollHeight > rows.clientHeight + 1)
      wrong.add('part of the map key is out of sight');
    return { wrong: Array.from(wrong), names: things.map((t) => t.name) };
  }, insets);

/**
 * Looks at the state the game is in on every screen, and notes what is wrong. The test goes on, so that one run finds
 * everything. SHOTS=1 keeps a picture of each in reports/screens.
 */
export const look = (
  page: Page,
  play: Play,
  state: string,
  sizes: readonly Size[],
  expected: readonly (string | RegExp)[] = [],
  insets?: Insets,
) =>
  test.step(state, async () => {
    const initial = page.viewportSize();
    // only the interface is measured, and drawing the world at these sizes on the processor takes minutes
    if (!process.env['SHOTS'])
      await page.evaluate(() => {
        window.game.gfx.resize = () => {};
        window.game.gfx.renderer.domElement.style.display = 'none';
      });
    await inOrder(sizes, async ([width, height]) => {
      await page.setViewportSize({ width, height });
      // Poll inside the renderer. A round-trip through the test runner for
      // every sample can miss a completed resize under software rendering.
      await page.waitForFunction((w) => innerWidth === w, width, { polling: 50, timeout: 90_000 });
      // once for the game to see the new size, and once more for what React makes of it
      await page.evaluate(() => window.game.tick(1 / 60));
      const { wrong, names } = await faults(page, insets);
      if (process.env['SHOTS']) {
        const locale = await page.evaluate(() => document.documentElement.lang);
        await page.evaluate(() => window.game.gfx.render());
        await page.screenshot({
          path: `reports/screens/${state.replaceAll(/\W+/gu, '-')}-${locale}-${width}x${height}.jpg`,
          timeout: 90_000,
        });
      }
      expect.soft(wrong, `${state} at ${width}x${height}`).toEqual([]);
      for (const name of expected)
        expect.soft(names, `${state} at ${width}x${height}`).toContainEqual(expect.stringMatching(name));
      await play.page.evaluate(() => window.game.tick(1 / 60));
    });
    // The next load warms up the whole 3D scene before its UI checks.
    // Restore the test viewport after measuring even the ultrawide window.
    if (initial) await page.setViewportSize(initial);
  });

export const LOCALES = ['yue-HK', 'en-HK'] as const;
export type Locale = (typeof LOCALES)[number];
const saying = (locale: Locale) => (yue: string, en: string) => (locale === 'yue-HK' ? yue : en);

const begin = async (page: Page, play: Play) => {
  await page.evaluate(() => window.game.begin());
  await play.run(0.3);
  await play.skipScenes();
  await play.run(0.3);
};
/** The title and what opens from it, the longest things anyone says, and every page of the pause menu. */
export async function menus(page: Page, play: Play, locale: Locale, sizes: readonly Size[]) {
  const say = saying(locale);
  // the lightest graphics: the interface is the same, and the processor builds the world far sooner
  await play.speak(locale, 1_234_567, 3, 'low');
  await play.open();
  await look(page, play, 'title', sizes, [say('繼續', 'Continue')]);
  await inOrder([say('設定', 'Options'), say('操作', 'Controls')], async (sheet) => {
    await page.getByRole('button', { name: sheet, exact: true }).click();
    await look(page, play, `${sheet} on the title`, sizes);
    await page.getByRole('button', { name: say('關閉', 'Close') }).click();
  });
  await begin(page, play);
  await inOrder(
    [
      ['m5b', 1, 0],
      ['m1a', 3, 2],
      ['m2a', 3, 0],
    ] as const,
    async ([scene, lines, at]) => {
      await page.evaluate(
        ([id, count, line]) => {
          window.flow.send({ type: 'SCENE', id, lines: count });
          for (let i = 0; i < line; i++) window.flow.send({ type: 'NEXT' });
        },
        [scene, lines, at] as const,
      );
      await look(page, play, `dialogue ${scene}`, sizes, [say('下一句', 'Next')]);
      await play.skipScenes();
    },
  );
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await inOrder(
    [
      say('地圖', 'Map'),
      say('日誌', 'Journal'),
      say('紀錄', 'Records'),
      say('設定', 'Options'),
      say('操作', 'Controls'),
      say('鳴謝', 'Credits'),
    ],
    async (tab) => {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      await look(page, play, `paused, ${tab}`, sizes);
    },
  );
  await page.getByRole('tab', { name: say('地圖', 'Map'), exact: true }).click();
  await page.getByRole('button', { name: say('放大睇舖名', 'Zoom in for shop names') }).click();
  await look(page, play, 'paused, map zoomed in', sizes);
}

/** Counters, the large map over the game, and news. */
export async function counters(page: Page, play: Play, locale: Locale, sizes: readonly Size[]) {
  const say = saying(locale);
  await play.speak(locale, 1_234_567, 0, 'low');
  await play.open();
  await begin(page, play);
  await page.evaluate(() => {
    window.game.combat.give('pistol', 12);
  });
  await inOrder(['dealer', 'clinic', 'claypot', 'exchange', 'mahjong', 'pawn'], async (id) => {
    await play.visit(id);
    await look(page, play, `outside the ${id}`, sizes);
    // the other three have nothing to sell: there you can only rob
    if (id !== 'dealer' && id !== 'clinic' && id !== 'claypot') return;
    await play.press('enter');
    await look(page, play, `at the ${id} counter`, sizes, [say('走人', 'Leave')]);
    await play.press('kick');
  });
  // the key, because with the mouse held a click goes to the game and not to the round map
  await page.keyboard.down('KeyM');
  await play.run(0.1);
  await page.keyboard.up('KeyM');
  // on a slow machine the map can come after the first size has been measured
  await expect(page.getByRole('dialog')).toBeVisible();
  await look(page, play, 'large map', sizes, [say('關閉', 'Close')]);
  await page.getByRole('button', { name: say('放大睇舖名', 'Zoom in for shop names') }).dispatchEvent('click');
  await look(page, play, 'large map zoomed in', sizes);
  await page.getByRole('button', { name: say('關閉', 'Close') }).dispatchEvent('click');
  // the longest news there is: what a photograph of a landmark tells you
  await page.evaluate(() => {
    const { game } = window;
    game.camera.position.set(1.5, 66, -47.88);
    game.camera.lookAt(2.5, 63, -72);
    game['shoot']();
  });
  await look(page, play, 'news about a place', sizes);
  await page.evaluate(() => {
    window.game.director['fail']('time');
  });
  await look(page, play, 'mission failed', sizes);
  await play.run(12);
  await play.skipScenes();
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) window.game.crime('officer');
  });
  await play.press('bribe');
  await look(page, play, 'news after a bribe', sizes);
}

/** Each side job under way. */
export async function jobs(page: Page, play: Play, locale: Locale, sizes: readonly Size[]) {
  await play.speak(locale, 1_234_567, 0, 'low');
  await inOrder(['delivery', 'race', 'taxi'] as const, async (job) => {
    await play.open();
    await begin(page, play);
    expect(await play.startJob(job)).not.toBeNull();
    await play.run(0.3);
    await look(page, play, `${job} job`, sizes);
  });
}

/** Every way the game stops you. */
export async function setbacks(page: Page, play: Play, locale: Locale, sizes: readonly Size[]) {
  const say = saying(locale);
  await play.speak(locale, 1_234_567, 0, 'low');
  await play.open();
  await begin(page, play);
  // only the sheet on top is measured, so one game does for all of them
  await inOrder(['nicked', 'wiped'] as const, async (how) => {
    await page.evaluate((h) => {
      window.game['fall'](h);
    }, how);
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCSS('opacity', '1');
    await look(page, play, how, sizes, [say('再嚟過', 'Try again')]);
    await page.evaluate(() => {
      window.flow.send({ type: 'RESPAWN' });
    });
  });
  await page.evaluate(() => {
    window.flow.send({ type: 'ENDING' });
  });
  await look(page, play, 'the ending', sizes);
  await page.evaluate(() => {
    window.flow.send({ type: 'RESUME' });
  });
  // after the ending, which nothing leads to from the choice
  await play.reachChoice();
  await look(page, play, 'the choice', sizes);
  await page.evaluate(() => {
    window.flow.send({ type: 'LOST' });
  });
  await look(page, play, 'graphics lost', sizes);
}

/**
 * The goal star on the round map, on screens where the map is drawn at different sizes and densities. The map takes its
 * size when it appears, so the game is paused and resumed on each.
 */
export async function starOnSpot(page: Page, play: Play, sizes: readonly Size[]) {
  await play.open();
  await begin(page, play);
  await inOrder(sizes, async ([width, height]) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      window.flow.send({ type: 'PAUSE' });
    });
    await page.evaluate(() => {
      window.flow.send({ type: 'RESUME' });
    });
    await expect.soft(page.locator('#ui button > canvas')).toBeVisible();
    // on a small map the arrow hides part of the star, which moves the middle of what shows by a few pixels
    for (const by of await starOff(page)) expect.soft(by, `star at ${width}x${height}`).toBeLessThan(6);
  });
}
/** How far the star is drawn from its spot, in map pixels, ten metres from the courtyard and facing three ways. */
export const starOff = (page: Page) =>
  page.evaluate(() =>
    [0, 2, 4].map((h) => {
      const { game } = window;
      game.player.teleport(7.26, 60.9, -40.68, h);
      game.rig.snap(game.player.position, h);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
      const el = document.querySelector<HTMLCanvasElement>('button canvas');
      const g = el?.getContext('2d');
      if (!el || !g) return Infinity;
      const paint = (target: { x: number; y: number; z: number } | null) => {
        Object.assign(game.director, { target });
        Object.assign(game, { walk: [], gps: [], gpsTimer: 99 });
        game.tick(0.2);
        return g.getImageData(0, 0, el.width, el.height).data;
      };
      const [bare, starred] = [paint(null), paint({ x: 17.36, y: 60.67, z: -40.68 })];
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i < starred.length; i += 4) {
        const [red = 0, green = 0, blue = 0] = starred.subarray(i, i + 3);
        const amber = red > 235 && green > 160 && green < 200 && blue > 60 && blue < 110;
        if (!amber || Math.abs(green - (bare[i + 1] ?? 0)) < 15) continue;
        xs.push((i / 4) % el.width);
        ys.push(Math.floor(i / 4 / el.width));
      }
      // where it belongs: the map shows 150 m across, you in the middle, turned with the camera
      const k = el.width / 150;
      const [dx, dz] = [17.36 - game.player.position.x, -40.68 - game.player.position.z];
      const [cos, sin] = [Math.cos(game.rig.yaw), Math.sin(game.rig.yaw)];
      return Math.hypot(
        (Math.min(...xs) + Math.max(...xs) + 1) / 2 - el.width / 2 - (dx * cos - dz * sin) * k,
        (Math.min(...ys) + Math.max(...ys) + 1) / 2 - el.height / 2 - (dx * sin + dz * cos) * k,
      );
    }),
  );
