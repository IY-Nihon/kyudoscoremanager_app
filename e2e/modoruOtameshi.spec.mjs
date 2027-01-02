/**
 * お試しに入ったあとの「戻る」（2027-01-02。scripts/detarame.mjs で見つけた）。
 * お試しは窓の中のボタンで読み込み直して始まるので、窓の履歴が 1 つ残り、下に入る前の「/」があった。「設定 → 記録 → 戻る」で
 * そこへ来ると、次に履歴で戻っても画面が替わらず、その次の戻るでアプリの外へ出た
 *
 *   npm run e2e:emu -- e2e/modoruOtameshi.spec.mjs --project=スマホ --project=iPhone
 */
import { test, expect } from '@playwright/test';
import { お試しに入る } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(process.env.STG_KANRI === '1', 'お試しの始まりを見る検査');

const 今のタブ = (page) => page.locator('[role=tab][aria-selected=true]');
const 移る = async (page, 名) => {
  await page.getByRole('tab', { name: 名 }).click();
  await expect(今のタブ(page)).toHaveAccessibleName(new RegExp(名));
  await page.waitForTimeout(300);
};

test('お試しに入っても、入る前の履歴が余らない。記録から戻ると、アプリを開く前の頁へ出る', async ({ page }) => {
  await お試しに入る(page, '大学');
  await expect(今のタブ(page)).toHaveAccessibleName(/記録/);
  expect(new URL(page.url()).pathname).toBe('/record');
  await 移る(page, '履歴');
  await page.goBack();
  await expect(今のタブ(page)).toHaveAccessibleName(/記録/);
  await page.goBack().catch(() => {});
  await expect.poll(() => page.url()).toBe('about:blank');
});

test('窓を開いたまま読み込み直して「/」が下に残っても、戻ると記録の画面になる', async ({ page }) => {
  await お試しに入る(page, '大学');
  // 入る前の「/」が残った形を作る（ログインの画面で窓を開いたまま読み込み直したとき）
  await page.evaluate(() => {
    history.replaceState(null, '', '/');
    history.pushState({ __窓: 99 }, '', '/');
  });
  await page.reload();
  await expect(今のタブ(page)).toHaveAccessibleName(/記録/);
  await 移る(page, '設定');
  await 移る(page, '記録');
  await page.goBack();
  await page.waitForTimeout(500);
  await 移る(page, '履歴');
  await page.goBack();
  await expect(今のタブ(page), '住所だけ戻り、画面が履歴のまま').toHaveAccessibleName(/記録/);
  await 移る(page, '分析');
  await page.goBack();
  await expect(今のタブ(page), 'アプリの外へ出た').toHaveAccessibleName(/記録/);
});
