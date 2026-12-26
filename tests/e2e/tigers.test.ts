import { expect, test } from './play';

test('every jade tiger can be walked to and picked up, and the journal says where to look', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const result = await page.evaluate(() => {
    const { game } = window;
    const map = game.navigation;
    const forecourt = { x: 1.5, y: 55.1, z: -63 };
    // the lift is the only way onto the roof of Centennial Campus
    const roof = { x: -221.372, y: 105.14, z: -10.886 };
    // a long way is more than one search can cover, so each goes on from where the last one stopped
    const walks = (from: typeof roof, to: typeof roof) => {
      let at = from;
      for (let i = 0; i < 12; i++) {
        const end = map.path(at, to).at(-1);
        if (!end) break;
        if (Math.hypot(end.x - to.x, end.z - to.z) < 2.5 && Math.abs(end.y - to.y) < 2.5) return true;
        at = end;
      }
      return false;
    };
    const lost = game['tigers']
      .filter(({ mesh }) => {
        const { x, y, z } = mesh.position;
        const spot = map.stand({ x, y: y - 1, z });
        if (!spot || Math.hypot(spot.x - x, spot.y - y, spot.z - z) > 2.5) return true;
        return !walks(forecourt, spot) && !walks(roof, spot);
      })
      .map(({ index }) => index);
    for (const { mesh } of game['tigers']) {
      const { x, y, z } = mesh.position;
      const spot = map.stand({ x, y: y - 1, z });
      if (spot) game.player.teleport(spot.x, spot.y, spot.z);
      game.tick(1 / 30);
    }
    return { lost, left: game['tigers'].filter(({ mesh }) => mesh.visible).map(({ index }) => index) };
  });
  expect(result.lost).toEqual([]);
  expect(result.left).toEqual([]);
  await page.evaluate(() => {
    window.flow.send({ type: 'PAUSE' });
  });
  await page.getByRole('tab', { name: '日誌' }).click();
  await expect(page.getByRole('list', { name: '玉虎線索' }).getByRole('listitem')).toHaveCount(12);
});

test('every jade tiger is fair: a way in wide enough to walk, and a glimpse of it on the way', async ({
  page,
  play,
}) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const unfair = await page.evaluate(() => {
    const { game } = window;
    const map = game.navigation;
    const sight = game['police']['ballistics'];
    const at = (x: number, y: number, z: number) => game.player.position.clone().set(x, y, z);
    const forecourt = { x: 1.5, y: 55.1, z: -63 };
    const roof = { x: -221.372, y: 105.14, z: -10.886 };
    const route = (start: typeof roof, to: typeof roof) => {
      const points = [start];
      for (let i = 0; i < 12; i++) {
        const leg = map.path(points.at(-1) ?? start, to);
        const end = leg.at(-1);
        if (!end) break;
        points.push(...leg.slice(1));
        if (Math.hypot(end.x - to.x, end.z - to.z) < 1 && Math.abs(end.y - to.y) < 1.5) return points;
      }
      return null;
    };
    return game['tigers'].reduce<string[]>((faults, { mesh, index }) => {
      const { x, y, z } = mesh.position;
      const spot = map.stand({ x, y: y - 1, z });
      const way = spot && (route(forecourt, spot) ?? route(roof, spot));
      if (!way) return faults.concat(`${index}: no way on foot`);
      // the last 40 m, three quarters of a metre at a time, from the tiger backwards
      let walked = 0;
      let narrowest = Infinity;
      let seen = false;
      for (let i = way.length - 1; i > 0 && walked < 40; i--) {
        const [a, b] = [way[i], way[i - 1]];
        const long = Math.hypot(b.x - a.x, b.z - a.z);
        for (let s = 0; s < long && walked < 40; s += 0.75, walked += 0.75) {
          const p = {
            x: a.x + ((b.x - a.x) * s) / long,
            y: a.y + ((b.y - a.y) * s) / long,
            z: a.z + ((b.z - a.z) * s) / long,
          };
          // the straight line between two corners cuts through a terrace, so the height comes from the walking map
          const floor = map.floor({ ...p, y: map.stand(p)?.y ?? p.y });
          const side = (k: number) =>
            sight.obstacle(at(p.x, floor + 1, p.z), at((-(b.z - a.z) / long) * k, 0, ((b.x - a.x) / long) * k), 4, null)
              ?.distance ?? 4;
          narrowest = Math.min(narrowest, side(1) + side(-1));
          if (Math.hypot(p.x - x, p.z - z) > 25) continue;
          const eye = at(p.x, floor + 1.6, p.z);
          // the tiger itself, or its column of light above it
          seen ||= [0, 2].some((up) => {
            const line = at(x, y + up, z).sub(eye);
            const far = line.length();
            return sight.obstacle(eye, line.divideScalar(far), far - 0.4, null) === null;
          });
        }
      }
      if (narrowest < 1.5) faults.push(`${index}: ${narrowest.toFixed(1)} m wide`);
      if (!seen) faults.push(`${index}: never in sight`);
      return faults;
    }, []);
  });
  expect(unfair).toEqual([]);
});

test('whoever drops into the dark corner behind Third Street can walk out again', async ({ page, play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const climbed = await page.evaluate(() => {
    const { game } = window;
    const read = game.input.read.bind(game.input);
    game.player.teleport(239.3, 24.4, -138.8, 0);
    game.rig.snap(game.player.position, 0);
    // the slope up and away from the street is the way out
    game.input.read = (riding) => ({ ...read(riding), y: -1 });
    for (let i = 0; i < 150; i++) game.tick(1 / 30);
    game.input.read = read;
    return game.player.position.z + 138.8;
  });
  expect(climbed).toBeGreaterThan(8);
});
