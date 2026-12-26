/** Everybody with a recent browser gets WebGPU, and every other test draws with WebGL. Here SwiftShader stands in for the card. */
import { expect, test } from './play';

// the headless shell that the other tests use has no WebGPU
test.use({
  channel: 'chromium',
  launchOptions: {
    args: [
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan',
      '--use-angle=swiftshader',
      '--use-webgpu-adapter=swiftshader',
      '--ignore-gpu-blocklist',
      // compiling every shader on a slow processor looks like a hang, and the browser would restart the renderer
      '--disable-gpu-watchdog',
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
});

for (const tier of ['low', 'high'] as const)
  test(`WebGPU accepts every shader on screen, ${tier}`, async ({ page, play }) => {
    await play.speak('yue-HK', 120, 0, tier);
    await play.open('?e2e');
    expect(await page.evaluate(() => window.game.gfx.backend)).toBe('WebGPU');
    // a shader that is first compiled while you play stops the game for a moment
    const late = await page.evaluate(() => {
      const { game } = window;
      const device: GPUDevice = Reflect.get(game.gfx.renderer.backend, 'device');
      const compile = device.createRenderPipeline.bind(device);
      let count = 0;
      device.createRenderPipeline = (what) => {
        count += 1;
        return compile(what);
      };
      game.tick(1 / 60);
      game.gfx.render();
      return count;
    });
    expect(late, 'shaders compiled after the loading screen').toBe(0);
    await play.start();
    await play.skipScenes();
    await play.run(1);
    // what the console has to complain about fails the test
    await play.draw(tier);
  });
