/** Desktop windows, from a small laptop to an ultrawide: the display during play, and the goal star. */
import { test } from './play';
import { DESKTOPS, LOCALES, look, starOnSpot } from './screens';

test.slow();
// a key that never turns up should say so long before the test runs out
test.use({ actionTimeout: 30_000 });

for (const [locale, deviceScaleFactor] of [
  [LOCALES[0], 1],
  [LOCALES[1], 2],
] as const)
  test.describe(`${locale} at ${deviceScaleFactor} pixels to one`, () => {
    test.use({ deviceScaleFactor });

    test(`the display during play fits every desktop window, ${locale}`, async ({ page, play }) => {
      await play.speak(locale, 1_234_567);
      await play.open();
      await page.evaluate(() => window.game.begin());
      await play.run(0.3);
      await play.skipScenes();
      await play.run(0.5);
      await page.evaluate(() => {
        Object.assign(window.game.gfx.pace, { fps: 60, ms: 16.7, worst: 34 });
      });
      await look(page, play, 'on foot', DESKTOPS);
      await page.evaluate(() => {
        const { combat } = window.game;
        combat.give('grenade', 4);
        combat.give('smoke', 1);
        combat.give('flashbang', 1);
        combat.give('claypot', 1);
        combat.give('sniper', 10);
        combat.draw('sniper');
        window.game['heat'](100);
      });
      await play.run(0.3);
      await look(page, play, 'armed and wanted at signal 10', DESKTOPS, [/^10$/u]);
      await page.evaluate(() => {
        const { input } = window.game;
        const read = input.read.bind(input);
        input.read = (riding) => {
          const i = read(riding);
          i.held.aim = true;
          return i;
        };
      });
      await play.run(0.3);
      await look(page, play, 'scope up', DESKTOPS);
      // the camera, raised where there is something else to press
      await play.open();
      await page.evaluate(() => window.game.begin());
      await play.skipScenes();
      await play.visit('pawn');
      await play.press('photo');
      await play.run(0.3);
      await look(page, play, 'camera up at a counter', DESKTOPS);
      await play.open();
      await page.evaluate(() => window.game.begin());
      await play.skipScenes();
      await page.evaluate(() => {
        const { vehicleRegistry, player, combat } = window.game;
        combat.give('smg', 40);
        const scooter = vehicleRegistry.all.find((c) => c.kind === 'scooter');
        if (scooter) player.board(scooter);
      });
      // getting on is a step of the story, with a line of its own
      await play.skipScenes();
      await play.run(0.3);
      await look(page, play, 'riding', DESKTOPS, [/km\/h/u]);
    });
  });

test('the goal star sits on its spot on small and large windows', async ({ page, play }) => {
  await starOnSpot(page, play, [
    [1024, 600],
    [1920, 1080],
    [3440, 1440],
  ]);
});
