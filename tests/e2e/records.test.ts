/** What you have done is counted, kept over a reload and shown in the pause menu. */
import { expect, type Play, test } from './play';

const ready = async (play: Play) => {
  await play.start();
  await play.skipScenes();
  await play.page.evaluate(() => {
    window.game.player.teleport(1.5, 55.3, -61, 0);
    window.game.rig.snap(window.game.player.position, 0);
  });
  await play.run(3);
};
/** The records as they are in storage, which is where a reload finds them. */
const stored = (play: Play) =>
  play.page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
    const kept: { state: { save: { records: Record<string, number> } } } = JSON.parse(
      localStorage.getItem('dragon-tiger-hill') ?? '{}',
    );
    window.flow.send({ type: 'RESUME' });
    return kept.state.save.records;
  });

test('kills, money and distance are counted, survive a reload and can be read in the menu', async ({ page, play }) => {
  await play.open();
  await ready(play);
  await page.evaluate(() => {
    const { game } = window;
    const { combat, crowd, gunmen, police, player } = game;
    gunmen.onShot = police.onShot = () => undefined;
    const { x, y, z } = player.position;
    const spot = { x: x + 12, y, z };
    const at = player.position.clone();
    const shot = { distance: 3, head: true };
    // one of the men, and the two bosses
    gunmen.post(spot, 1, 3, ['pistol'], false);
    gunmen.post(spot, 1, 3, ['pistol'], true, 'sung');
    gunmen.post(spot, 1, 3, ['pistol'], true, 'wat');
    for (const who of gunmen.standing)
      while (who.down < 0) combat['land']('sniper', { kind: 'gunman', who, ...shot }, at);
    gunmen.clear();
    for (let i = 0; i < 200 && !police.guards.length; i++) police['addGuard'](player.position);
    combat['land']('sniper', { kind: 'guard', who: police.guards[0], ...shot }, at);
    const people = crowd.walks.filter((w) => w.dead < 0);
    combat['land']('sniper', { kind: 'bystander', who: people[0], ...shot }, at);
    // somebody else's doing
    crowd.wound(people[1], 999);
    police.clear();
    game.director['s'].heat(0);
  });
  // a jade tiger is $150, which with the $120 you start with buys a grenade
  await page.evaluate(() => {
    const { game } = window;
    const [tiger] = game['tigers'];
    const p = tiger.mesh.position;
    game.player.teleport(p.x, p.y, p.z);
    game.tick(1 / 30);
  });
  await play.visit('dealer');
  await play.press('enter');
  await page.evaluate(() => {
    const { businesses } = window.game;
    businesses.buy(businesses.list().findIndex((o) => 'gun' in o && o.gun === 'grenade'));
    businesses.close();
  });
  await page.reload();
  await page.waitForFunction(() => 'game' in window);
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  const tab = page.getByRole('tab', { name: '紀錄' });
  await tab.focus();
  await page.keyboard.press('Enter');
  const rows = (name: string) =>
    page
      .getByRole('region', { name, exact: true })
      .locator('dl > div')
      .evaluateAll((all) =>
        Object.fromEntries(all.map((row) => [row.firstChild?.textContent, row.lastChild?.textContent])),
      );
  await expect(page.getByRole('region', { name: '殺咗幾多人' })).toBeVisible();
  expect(await rows('殺咗幾多人')).toEqual({
    總數: '5',
    差人: '1',
    'AP Wat': '1',
    宋維克: '1',
    'AP Wat 同宋維克嘅手下': '1',
    途人: '1',
  });
  expect(await rows('用乜嘢殺')).toEqual({ 狙擊槍: '5' });
  expect(await rows('錢')).toMatchObject({ 總共搵到: '$150', 玉虎: '$150', 總共使咗: '$200', 買軍火: '$200' });
  expect(await rows('周圍行')).toMatchObject({ 搵到嘅玉虎: '1' });
  await play.draw('records');
});

test('only what you blow up or run over is yours', async ({ page, play }) => {
  await play.open();
  await ready(play);
  /** Blows a car up beside somebody. */
  const blast = (whose: 'nobody' | 'holed' | 'ridden') =>
    page.evaluate((how) => {
      const { game } = window;
      const { combat, crowd, player } = game;
      const { x, y, z } = player.position;
      const car = game.vehicleRegistry.spawn('sedan', x + 14, y + 0.3, z, 0, true);
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
      // picked only now: someone far off and out of sight may have gone home during those ticks
      const w = crowd.walks.find((o) => o.dead < 0);
      if (!w) throw new Error('Nobody is about');
      // and nobody else close enough to be caught in it
      for (const o of crowd.walks) {
        const at = o.person.root.position;
        if (o === w || Math.hypot(at.x - car.position.x, at.z - car.position.z) > 15) continue;
        o.agent.teleport({ x, y, z: z - 30 });
        at.set(x, y, z - 30);
      }
      const { root } = w.person;
      w.agent.teleport({ x: car.position.x + 2.5, y, z: car.position.z });
      root.position.set(car.position.x + 2.5, y, car.position.z);
      if (how === 'holed') combat['land']('pistol', { kind: 'car', who: car, distance: 3 }, car.position.clone());
      if (how === 'ridden') player.board(car);
      car.health = 0;
      game.tick(1 / 30);
      const dead = w.dead >= 0;
      // out of the fire, and on for the next one
      combat.fire.patches.length = 0;
      game.vehicleRegistry.remove(car);
      player.teleport(x, y + 0.2, z);
      game.tick(1 / 30);
      return dead;
    }, whose);
  expect(await blast('nobody')).toBe(true);
  expect((await stored(play))['killed.bystander'] ?? 0).toBe(0);
  expect(await blast('holed')).toBe(true);
  expect(await stored(play)).toMatchObject({ 'killed.bystander': 1, 'weapon.vehicle': 1, wrecked: 1 });
  expect(await blast('ridden')).toBe(true);
  expect(await stored(play)).toMatchObject({ 'killed.bystander': 2, wrecked: 2 });
});

test('distance goes to whatever you travel by, and being put somewhere else is not travelling', async ({
  page,
  play,
}) => {
  await play.open();
  await ready(play);
  const before = await stored(play);
  await page.evaluate(() => {
    const { game } = window;
    const { x, y, z } = game.player.position;
    game.player.teleport(x + 300, y, z);
    game.tick(1 / 30);
    game.player.teleport(x, y, z);
    game.tick(1 / 30);
    const read = game.input.read.bind(game.input);
    game.input.read = (riding) => Object.assign(read(riding), { y: -1 });
    for (let i = 0; i < 60; i++) game.tick(1 / 30);
    game.input.read = read;
  });
  const after = await stored(play);
  const walked = (after['metres.foot'] ?? 0) - (before['metres.foot'] ?? 0);
  expect(walked).toBeGreaterThan(4);
  expect(walked).toBeLessThan(20);
  expect(after['seconds'] - before['seconds']).toBeCloseTo(62 / 30, 1);
});
