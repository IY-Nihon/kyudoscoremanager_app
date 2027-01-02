/**
 * ログアウトして別の団体で入ったとき、前の団体の物が残らない（2027-01-02）。
 *   ・「取り消し」を押すと、前の団体の記録表が出た
 *   ・履歴の記録を開いたままログアウトすると、次の人の履歴が「記録が見つかりません」で始まった
 *   ・AI の答えを待っている途中でログアウトしても、待ちが続いた
 *
 *   npm run e2e:emu -- e2e/deruToNokoru.spec.mjs --project=スマホ --project=iPhone --project=パソコン
 */
import { test, expect } from '@playwright/test';
import { 団体で入る, 案内を止める, 確かに打つ, 画面が出るまで待つ, 入り口が決まるまで待つ } from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳, 文書の根, 管理 } from './emu-dantai.mjs';
import { 検証のパスワード, toFields } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!管理で書ける, 管理が要る訳);

const 入る = async (page, 団体) => {
  await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 30_000 });
  await 団体で入る(page, 団体, 検証のパスワード());
};
const ログアウトする = async (page) => {
  await page.getByRole('tab', { name: '設定' }).click();
  const ボタン = page.getByText('ログアウト', { exact: true });
  await expect(ボタン.first()).toBeVisible({ timeout: 15_000 });
  await ボタン.first().click();
  // 窓の題とボタンが同じ字なので、最後（窓のボタン）を押す
  await ボタン.last().click();
};

test('ログアウトして別の団体で入ると、前の団体の記録表・開いていた記録・AI の待ちが残らない', async ({ page }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(20_000);
  const 前の団体 = await 検査の団体を作る('nokorimae');
  const 次の団体 = await 検査の団体を作る('nokoriato');
  const 返り = await fetch(`${文書の根}/groups/${前の団体}/sessions/nokori-1`, {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({
      fields: toFields({
        id: 'nokori-1',
        title: '前の団体の練習',
        date: Date.now() - 1000,
        shotCount: 4,
        includeInStats: true,
        tags: [],
        archers: [{ id: 'a1', name: '前田残', gender: '男子', grade: 1, marks: ['○', '×', '○', '○'] }],
        lastModified: new Date(),
      }),
    }),
  });
  expect(返り.ok).toBe(true);
  let 聞いた = 0;
  const 止まった = [];
  page.on('requestfailed', (頼み) => /v1beta/.test(頼み.url()) && 止まった.push(頼み.url()));
  await page.route('**/v1beta/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    聞いた++; // 答えないまま待たせる
  });
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 入る(page, 前の団体);

  // 記録表に 2 人足す
  await page.getByRole('tab', { name: '記録' }).click();
  const 人を足す = page.getByText('人', { exact: true }).locator('visible=true').first();
  await 人を足す.click();
  await 人を足す.click();
  const ます = page.locator('[data-testid^="ます-"]').locator('visible=true');
  await expect.poll(() => ます.count()).toBeGreaterThan(8);
  await expect(page.getByLabel('取り消し', { exact: true }).locator('visible=true').first()).toBeEnabled();

  // 履歴の記録を開く
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByRole('button', { name: /前の団体の練習/ }).click();
  await expect(page.getByText('前田残', { exact: true }).locator('visible=true').first()).toBeVisible();

  // AI に聞いて、待っている途中で出る
  await page.getByTestId('AIを開く').click();
  await 確かに打つ(page.getByLabel('AIへの質問'), '前の団体の質問');
  await page.getByTestId('AIに送る').click();
  await expect.poll(() => 聞いた, { timeout: 15_000 }).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('AIへの質問')).toBeHidden();
  await ログアウトする(page);
  await expect.poll(() => 止まった.length, { message: 'ログアウトしても、AI の待ちが続いている' }).toBe(1);

  await 入る(page, 次の団体);
  await page.getByRole('tab', { name: '履歴' }).click();
  await expect(page.getByText('記録が見つかりません', { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: '記録' }).click();
  await expect(ます).toHaveCount(0);
  const 取り消し = page.getByLabel('取り消し', { exact: true }).locator('visible=true').first();
  await expect(取り消し).toBeVisible();
  await 取り消し.click({ force: true });
  await page.waitForTimeout(500);
  await expect(ます, '取り消しで、前の団体の記録表が出た').toHaveCount(0);
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByTestId('AIを開く').click();
  await expect(page.getByText('前の団体の質問', { exact: true })).toHaveCount(0);
});
