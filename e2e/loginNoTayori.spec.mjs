/**
 * ログインで思わぬ失敗をしたら、不具合の便りが端末に残る（入れたときに届く）。打ち間違いでは残らない（2027-01-02）。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 確かに打つ } from './helpers.mjs';

const 貯まり = (page) =>
  page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('kyudo-error-queue') || '[]').map(
      (一つ) => 一つ.出どころ || 一つ.where
    )
  );

for (const [名, 符号, 残るか] of [
  ['思わぬ誤り', 'SOMETHING_NEW', true],
  ['打ち間違い', 'INVALID_LOGIN_CREDENTIALS', false],
]) {
  test(`ログインの失敗（${名}）：便りが${残るか ? '残る' : '残らない'}`, async ({ page }) => {
    await 案内を止める(page);
    await page.route(/accounts:signInWithPassword/, (道) =>
      道.fulfill({
        status: 400,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ error: { code: 400, message: 符号, errors: [{ message: 符号 }] } }),
      })
    );
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    await 確かに打つ(page.getByPlaceholder(/123456/), process.env.KENSA_DANTAI || '100001');
    await 確かに打つ(page.locator('input[type="password"]').first(), 'machigai1');
    await page.getByText('ログイン', { exact: true }).click();
    await expect(
      page.getByText(残るか ? /予期しないエラー/ : /パスワードが正しくありません/).first()
    ).toBeVisible({ timeout: 20_000 });
    if (残るか) await expect.poll(() => 貯まり(page), { timeout: 20_000 }).toEqual(['ログイン・登録']);
    else expect(await 貯まり(page)).toEqual([]);
  });
}
