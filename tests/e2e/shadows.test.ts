/** Shadows were there all along, but so faint after sunset, when the story is told, that the city seemed to float. */
import { expect, test } from './play';

/** The layers of src/core/geometry/geometry-builder.ts, which Playwright cannot load. */
const LAYERS = { STILL: 1, FINE: 3, MOVING: 2 };
/** How much a shadow has to darken the ground at night to be seen. At 0.05 the city floated. How deep it looks is a matter of taste. */
const VISIBLE = 0.16;

for (const tier of ['medium', 'high'])
  test(`buildings, railings and vehicles cast shadows by day and by night on ${tier}`, async ({ page, play }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('dragon-tiger-hill', JSON.stringify({ state: { settings: { tier: t } }, version: 0 }));
    }, tier);
    await play.open();
    await play.start();
    await play.skipScenes();
    const seen = await page.evaluate(async ({ STILL, FINE, MOVING }) => {
      const { game } = window;
      const { sky } = game.world;
      // the slowest computer gets the least sharpness and reach, and must keep its shadows
      for (let late = 2.9; late > 0.8; late *= 0.85) game.gfx.govern(late, late * 1000, game.camera);
      const scooter = game.vehicleRegistry.spawn('scooter', 4.5, 55.6, -65.5, 0.9, true);
      game.player.teleport(1.5, 55.3, -65, 0);
      const look = async () => {
        await new Promise((done) => {
          requestAnimationFrame(done);
        });
        game.gfx.render();
        const small = new OffscreenCanvas(320, 180).getContext('2d');
        if (!small) throw new Error('No canvas');
        small.drawImage(game.gfx.renderer.domElement, 0, 0, 320, 180);
        const { data } = small.getImageData(0, 0, 320, 180);
        return Array.from({ length: 320 * 180 }, (_, i) => data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]);
      };
      // what is left without one kind of thing: buildings, then railings and other thin ones, then vehicles and people
      sky.minutes = 13 * 60;
      for (let i = 0; i < 40; i++) game.tick(1 / 30);
      const all = await look();
      const alone = await Array.fromAsync([STILL, FINE, MOVING], async (layer) => {
        const lamps = Object.values(sky.lamps).filter((l) => l !== null);
        const cast = lamps.filter((l) => l.shadow.camera.layers.isEnabled(layer));
        const redraw = () => {
          for (const l of lamps) l.shadow.needsUpdate = true;
        };
        for (const l of cast) {
          // three.js takes an empty choice for all layers, so an unused one stands in
          l.shadow.camera.layers.enable(30);
          l.shadow.camera.layers.disable(layer);
        }
        redraw();
        const without = await look();
        for (const l of cast) l.shadow.camera.layers.enable(layer);
        redraw();
        await look();
        return without.filter((v, i) => (v - all[i]) / Math.max(v, 12) > 0.05).length;
      });
      const drops = await Array.fromAsync([13 * 60, 19 * 60, 22 * 60], async (minutes) => {
        sky.minutes = minutes;
        for (let i = 0; i < 40; i++) game.tick(1 / 30);
        game.camera.position.set(7.5, 58.5, -55);
        game.camera.lookAt(2.5, 55.6, -70);
        game.camera.updateMatrixWorld();
        const shaded = await look();
        for (const l of Object.values(sky.lamps)) if (l) l.shadow.intensity = 0;
        const bare = await look();
        for (const l of Object.values(sky.lamps)) if (l) l.shadow.intensity = 1;
        // how much darker the shaded part of the picture is, as a share of its own brightness
        const dark = shaded
          .map((v, i) => (bare[i] - v) / Math.max(bare[i], 12))
          .filter((v) => v > 0.02)
          .toSorted((a, b) => a - b);
        return dark.length > 40 ? dark[Math.floor(dark.length / 2)] : 0;
      });
      const { position, sole } = scooter;
      return { alone, drops, reach: game.gfx.reach, patch: position.y + sole - game.player.position.y };
    }, LAYERS);
    test.info().annotations.push({ type: 'pixels', description: seen.alone.join(' ') });
    for (const pixels of seen.alone) expect(pixels).toBeGreaterThan(8);
    expect(seen.reach).toBeLessThan(0.5);
    expect(seen.drops[0]).toBeGreaterThan(0.3);
    expect(seen.drops[1]).toBeGreaterThan(VISIBLE);
    expect(seen.drops[2]).toBeGreaterThan(VISIBLE);
    // the contact shadow lies on the paving, not under it
    expect(Math.abs(seen.patch)).toBeLessThan(0.04);
  });

test('your contact shadow lies on the flyover you stand on, not on the street below', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const gap = await page.evaluate(() => {
    const { game } = window;
    const { player, navigation } = game;
    let ground = 0;
    const footing = navigation.footing.bind(navigation);
    navigation.footing = (who, at) => {
      if (who === player.person) ground = at.y;
      return footing(who, at);
    };
    player.teleport(-170, 33.2, -140, 0);
    for (let i = 0; i < 30; i++) game.tick(1 / 60);
    return player.position.y - ground;
  });
  expect(Math.abs(gap)).toBeLessThan(0.1);
});
