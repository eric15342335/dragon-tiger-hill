/** A straight stretch of Queen's Road with a man a long way down it, for trying the scope. */
import type { Page } from '@playwright/test';

/** Gives you the rifle and posts one gunman 150 m to the east. */
export const range = (page: Page) =>
  page.evaluate(() => {
    const { game } = window;
    game.player.teleport(190, 7.8, -224, Math.PI / 2);
    game.rig.snap(game.player.position, Math.PI / 2);
    // an empty street, or whatever is passing may take the bullet
    game.traffic.update = () => undefined;
    game.crowd.update = () => undefined;
    for (const v of Array.from(game.vehicleRegistry.all)) game.vehicleRegistry.remove(v);
    for (const w of game.crowd.walks) w.person.root.position.y -= 100;
    game.combat.give('sniper', 10);
    game.combat.draw('sniper');
    game.gunmen.post({ x: 340, y: 7.6, z: -224 }, 1, 0.5, ['pistol'], false);
    // standing still and upright, so that what is tried is the shot and not the chase
    Object.assign(game.gunmen.list[0], { plan: 'hold', think: Infinity });
    for (let i = 0; i < 30; i++) game.tick(1 / 30);
  });

/** Lays the middle of the view on his chest, as a steady hand would. @returns how far off he is, in metres */
export const layOn = (page: Page) =>
  page.evaluate(() => {
    const { game } = window;
    const man = game.gunmen.list[0].person.root.position;
    for (let i = 0; i < 60; i++) {
      const d = man
        .clone()
        .setY(man.y + 1.2)
        .sub(game.camera.position);
      void game.rig['controls'].rotateTo(Math.atan2(-d.x, -d.z), Math.acos(-d.y / d.length()), false);
      game.tick(1 / 30);
    }
    return man.distanceTo(game.player.position);
  });

export const view = (page: Page) =>
  page.evaluate(() => ({ fov: window.game.camera.fov, felled: window.game.gunmen.list[0].down >= 0 }));
