/**
 * メールのリンクで団体を登録する（src/touroku.js。12/10）の、期限切れ・使用済みのリンク。
 * 雲には何も作らない（リンクは偽物・送り直しは送れた形の返事だけ返す）
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ } from './helpers.mjs';
import { configFor } from '../scripts/fb-rest.mjs';

test('期限切れのリンクを開くと「このリンクは使えません」と出て、その場で送り直せる', async ({ page }) => {
  test.setTimeout(180_000);
  await 案内を止める(page);
  let 送った = 0;
  await page.route('**/accounts:sendOobCode**', (経路) => {
    送った++;
    return 経路.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'kigire@example.com' }) });
  });
  const 印 = new URLSearchParams({ touroku: '1', d: '期限切れの部', s: '大学', e: 'kigire@example.com', mode: 'signIn', oobCode: 'tsukawarenai-code', apiKey: configFor('stg').apiKey || 'k', lang: 'ja' });
  await page.goto('/?' + 印.toString());
  await 画面が出るまで待つ(page);
  const 窓 = page.getByTestId('パスワードを決めて作る窓');
  await expect(窓).toBeVisible({ timeout: 60_000 });
  await expect(窓.getByText('期限切れの部', { exact: false })).toBeVisible();
  // 住所から印が外れている（再読み込みで使い直さない）
  expect(page.url()).not.toContain('oobCode');
  await 窓.getByPlaceholder('6文字以上').fill('Kigire-2026');
  await 窓.getByText('団体を作る', { exact: true }).click();
  await expect(窓.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 30_000 });
  await 窓.getByText('メールを送り直す', { exact: true }).click();
  await expect(page.getByTestId('登録のリンクを送った窓')).toBeVisible({ timeout: 30_000 });
  expect(送った).toBe(1);
  // 続けては送れない（60 秒あける）
  await expect(page.getByText('メールを送り直す（あと', { exact: false })).toBeVisible();
});
