import { expect, test } from './play';

test('school run returns to the chapter four conversation and keeps only the byline', async ({ page, play }) => {
  await page.addInitScript(() => {
    const save = { version: 2, chapter: 0, cash: 348, tigers: [2], photos: ['lily'], guns: [], ending: null };
    localStorage.setItem(
      'dragon-tiger-hill',
      JSON.stringify({ state: { save, settings: { locale: 'yue-HK' } }, version: 0 }),
    );
  });
  await play.open();
  await play.start();
  await play.skipScenes();
  await page.evaluate(() => window.game.director.say('m4c'));
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('dragon-tiger-hill') ?? '{}').state.save);
  const before = await save();
  await page.getByRole('button', { name: '騎牛返學' }).click();
  await page.getByRole('button', { name: /開牛/u }).click();
  await page.keyboard.down('a');
  await play.run(0.6);
  await page.keyboard.up('a');
  expect(await page.evaluate(() => window.game.school?.course.z)).toBeLessThan(43);
  await page.evaluate(() => {
    const { game } = window;
    const run = game.school;
    if (!run) throw new Error('Expected a school run');
    for (let i = 0; i < 1100 && !run.course.done; i++) {
      run.steer(Math.sign(run.course.target.z - run.course.z));
      game.tick(1 / 30);
    }
  });
  await expect(page.getByRole('heading', { name: /吻合/u })).toBeVisible();
  await page.getByRole('button', { name: '返主線' }).click();
  expect(
    await page.evaluate(() => [
      window.game.stats().phase,
      window.flow.getSnapshot().context.scene,
      window.game.school?.group.visible,
    ]),
  ).toEqual(['scene', 'm4c', false]);
  expect(await save()).toEqual({ ...before, school: true });
});
