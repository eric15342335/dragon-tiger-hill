/** What the interface tells whoever cannot see the picture. */
import { expect, type Play, test } from './play';

const enter = async (play: Play) => {
  await play.open();
  await play.start();
  await play.skipScenes();
};

test('a phone call says that it is one', async ({ page, play }) => {
  await enter(play);
  await page.evaluate(() => {
    window.game.director.say('m1d');
  });
  await expect(page.locator('[aria-live]').filter({ hasText: '電話嗰頭' })).toBeVisible();
});

test('the choice is announced and takes the keyboard, without a key answering it', async ({
  page,
  play,
  browserName,
}) => {
  await enter(play);
  await play.reachChoice();
  const choice = page.getByRole('dialog');
  await expect(choice).toBeFocused();
  await expect(choice).toHaveAccessibleName(/.+/u);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(choice).toBeVisible();
  // Safari on a Mac passes over buttons unless Option is held
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
  await expect(choice.getByRole('button').first()).toBeFocused();
});

test('the large map says in words where you are and what to do', async ({ page, play }) => {
  await enter(play);
  await page.evaluate(() => {
    window.game.player.teleport(1.5, 55.3, -65, 0);
    window.game.tick(1 / 30);
    window.flow.send({ type: 'PAUSE' });
  });
  await expect(page.getByText(/^你喺孔慶熒樓附近。 ?目標：.+/u)).toBeAttached();
});
