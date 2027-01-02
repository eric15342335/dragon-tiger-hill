/** The President's car outside the Main Building: what taking it and driving it into people brings. */
import { expect, test } from './play';

test("the President's car brings signal 8 once, and running somebody over in it is a crime only off campus", async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const got = await page.evaluate(() => {
    const { game } = window;
    const { crowd, player, police } = game;
    police['addUnit'] = () => undefined;
    const car = game.presidentCar;
    if (!car) throw new Error("No President's car outside the Main Building");
    const boarded = () => {
      game['heat'](0);
      game.board(car);
      game.tick(1 / 30);
      const { level } = game.stats();
      player.leave(() => false);
      return level;
    };
    const [first, again] = [boarded(), boarded()];
    game.board(car);
    const hit = (speed: number, ahead: number) => {
      const who = crowd.walks.find((w) => w.dead < 0 && w.down <= 0);
      if (!who) throw new Error('Nobody in the street');
      car.body.setTranslation({ x: -20, y: 55.8, z: -62 }, true);
      car.body.setRotation({ x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, true);
      game.tick(1 / 30);
      game['heat'](0);
      who.agent.teleport({ x: -20 + ahead, y: 55.3, z: -62 });
      for (let i = 0; i < 90 && who.dead < 0 && who.down <= 0; i++) {
        car.body.setLinvel({ x: speed, y: 0, z: 0 }, true);
        game.tick(1 / 30);
      }
      return { dead: who.dead >= 0, down: who.down > 0, level: game.stats().level };
    };
    const [bump, kill] = [hit(6, 4), hit(13, 12)];
    const [victim] = crowd.walks;
    if (!victim) throw new Error('Nobody in the street');
    game['heat'](0);
    // Queen's Road West
    victim.person.root.position.set(-280, 12, -190);
    crowd.onKill(victim);
    game.tick(1 / 30);
    return { first, again, bump, kill, street: game.stats().level };
  });
  expect(got.first).toBe(3);
  expect(got.again).toBe(0);
  expect(got.bump).toEqual({ dead: false, down: true, level: 0 });
  expect(got.kill).toMatchObject({ dead: true, level: 0 });
  expect(got.street).toBeGreaterThan(0);
});
