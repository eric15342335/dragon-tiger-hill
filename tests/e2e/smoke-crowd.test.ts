/** Smoke changes what pedestrians notice, while sounds and collisions still reach them. */
import { expect, test } from './play';

test('pedestrians lose sight of gunmen and vehicles in smoke, but still hear shots and feel collisions', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  await play.run(1);
  const reactions = await page.evaluate(() => {
    const { crowd, combat, vehicleRegistry, player } = window.game;
    const walker = crowd.walks.find((w) => w.dead < 0 && !w.claim);
    const car = vehicleRegistry.all.find((c) => c.kind === 'scooter');
    if (!walker || !car) throw new Error('missing pedestrian or scooter');
    const p = walker.agent.position();
    const { x, z } = car.forward;
    const behind = (d: number) => ({ x: p.x - d * x, y: p.y, z: p.z - d * z });
    const react = (distance?: number) => {
      const threat: typeof car = Object.create(car, {
        position: { value: behind(distance ?? 0) },
        forward: { value: car.forward },
        speed: { value: 7 },
        simulated: { value: true },
      });
      crowd.armed = distance === undefined ? [behind(14)] : [];
      walker.down = walker.scared = 0;
      crowd['step'](walker, 1 / 30, p, distance === undefined ? [] : [threat], null, 0, 0);
      return walker.scared > 0;
    };
    // far enough for smoke to hide it
    const ahead = car.model.half[2] + 3.5;
    const open = [react(), react(ahead)];
    combat.fire.smoke.add(player.position.clone().copy(behind(3)));
    const hidden = [react(), react(ahead)];
    crowd.scare(p.x + 14, p.y, p.z, 20);
    const heard = walker.scared > 0;
    react(0);
    const hit = walker.down > 0;
    combat.fire.smoke.clear();
    return { open, hidden, heard, hit, clear: [react(), react(ahead)] };
  });
  expect(reactions).toEqual({
    open: [true, true],
    hidden: [false, false],
    heard: true,
    hit: true,
    clear: [true, true],
  });
});
