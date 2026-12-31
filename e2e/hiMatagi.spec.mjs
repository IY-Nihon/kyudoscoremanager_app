/**
 * アプリを開いたまま日をまたいだときの検査（2026-12-31）。
 *
 *   npx playwright test e2e/hiMatagi.spec.mjs
 *
 * 分析の「期間」と書き出しの詳しい条件は、画面を初めて出した日を「終わり」として覚えたままで、日をまたぐと
 * その日の記録が漏れていた（src/kikanNoHashi.js）。時計を 12/31 の夜から元日へ進めて見る。お試しの架空の部を使う。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

test('分析と書き出しの期間は、選んでいなければ「今日」まで。日をまたぐと動く', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 31, 23, 30) });
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });

  const 日付 = (字) => page.getByText(字, { exact: true }).locator('visible=true');
  const 分析の期間 = async () => {
    await page.getByRole('tab', { name: '分析' }).click();
    await page.getByText('期間指定', { exact: true }).first().click();
  };
  const 書き出しの期間 = async () => {
    await page.getByRole('tab', { name: '設定' }).click();
    await page.getByText('データをExcel形式で書き出し', { exact: true }).click();
    await page.getByText('詳細な条件で絞り込む...', { exact: true }).click();
  };
  await 分析の期間();
  await expect(page.getByText('開始: 2026/12/1', { exact: true })).toBeVisible();
  await expect(page.getByText('終了: 2026/12/31', { exact: true })).toBeVisible();
  await 書き出しの期間();
  await expect(日付('2026/12/31')).toHaveCount(1);
  // 開く動きの途中は Esc が効かないので、閉じるまで押す
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(日付('2026/12/31')).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('tab', { name: '記録' }).click();

  await page.clock.setSystemTime(new Date(2027, 0, 1, 9, 0));
  // 裏に回していたアプリに戻った合図
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await 分析の期間();
  await expect(page.getByText('開始: 2027/1/1', { exact: true })).toBeVisible();
  await expect(page.getByText('終了: 2027/1/1', { exact: true })).toBeVisible();
  await 書き出しの期間();
  await expect(日付('2027/1/1'), '始めと終わりの両方が元日').toHaveCount(2);
});
