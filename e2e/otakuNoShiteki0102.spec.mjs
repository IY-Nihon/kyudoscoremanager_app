/**
 * ほかの AI の指摘のうち、確かめて本物だったもの（2027-01-02。Stitch の「a」の 192〜231）。
 *
 *   npm run e2e:emu -- e2e/otakuNoShiteki0102.spec.mjs --project=スマホ --project=iPhone
 *
 * お試しモードとログイン前の画面で見る。雲には書かず、メールも送らない
 */
import { test, expect } from '@playwright/test';
import { お試しに入る, お試しで管理者モードにする } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 15_000 });

const 店 = (page, 名) =>
  page.evaluate(
    (名) =>
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state?.[名],
    名
  );

test('設定：期と団体名は、打ち終えてから 1 回だけ書く。空なら元のまま', async ({ page }) => {
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByText('団体の設定', { exact: true }).first().click();
  const 名 = page.getByLabel('団体名', { exact: true });
  const 元の名 = await 名.inputValue();
  await 名.fill('');
  await 名.blur();
  await expect(名).toHaveValue(元の名);
  await 名.fill('架空の弓道部');
  expect(await 店(page, 'activeGroupName'), '打っている途中で書いた').not.toBe('架空の弓道部');
  await 名.press('Enter');
  await expect.poll(() => 店(page, 'activeGroupName')).toBe('架空の弓道部');

  const 期 = page.getByLabel('新入生の期');
  if (!(await 期.isVisible())) await page.getByRole('switch', { name: /期/ }).first().click();
  await 期.fill('12');
  await 期.blur();
  await expect.poll(() => 店(page, 'currentFreshmanTerm')).toBe(12);
  await 期.fill('');
  await 期.blur();
  await expect(期, '字を消しただけで 0 期になった').toHaveValue('12');
});

for (const [名, 道, 文] of [
  ['共有', '/#' + encodeURIComponent('共有') + '=kowareta', '共有リンクを読めませんでした'],
  ['招待', '/#' + encodeURIComponent('招待') + '=kowareta', '招待リンクを読めませんでした'],
])
  test(`途中で切れた${名}リンクは、黙って閉じずに知らせる`, async ({ page }) => {
    await page.goto(道);
    await expect(page.getByText(文, { exact: true })).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('窓のボタン-OK').click();
    await expect(page.getByPlaceholder(/123456/)).toBeVisible();
    expect(page.url(), '読めない中身が住所に残った').not.toContain('kowareta');
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(文, { exact: true })).toHaveCount(0);
  });

test('メールのリンク：電波が無いだけなら、同じリンクでやり直せる', async ({ page }) => {
  let 切る = true;
  await page.route(/accounts:(update|resetPassword)/, (道) =>
    切る
      ? 道.abort()
      : 道.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 400, message: 'INVALID_OOB_CODE' } }),
        })
  );
  await page.goto('/?mode=verifyEmail&oobCode=kensa&apiKey=kensa&lang=ja');
  await expect(page.getByText('確認できませんでした', { exact: true })).toBeVisible({ timeout: 40_000 });
  切る = false;
  await page.getByText('もう一度試す', { exact: true }).click();
  await expect(page.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('もう一度試す', { exact: true })).toHaveCount(0);
});
