/**
 * 履歴の検索は、1 字ずつ打っても字が途切れず、結果が絞られる。
 *
 *   npx playwright test e2e/historySearch.spec.mjs
 *
 * 2026-09-26 に、検索・タグ・年度・月の欄を一覧の頭（FlatList の ListHeaderComponent）へ
 * 移した（画面の大きさによって一覧の高さが 0 になり、記録が出なかったため）。一覧の頭の中の
 * 入力欄は、描き直しで作り直されると打つたびに字が落ちるので、それが無いことを確かめる。
 * 打つだけで保存はしない（団体には書き込まない扱い）。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ } from './helpers.mjs';

test.use({ storageState: 'e2e/.auth/100001.json' });

test('履歴の検索：1 字ずつ打っても字が途切れず、結果が出る', async ({ page }) => {
  test.setTimeout(180_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('過去の記録表', { exact: true })).toBeVisible({ timeout: 20_000 });

  const 欄 = page.getByPlaceholder('日付や内容を検索（全期間対象）');
  await 欄.click();
  await 欄.pressSequentially('2026', { delay: 120 });
  await expect(欄, '打つたびに字が落ちた（一覧の頭で入力欄が作り直されている）').toHaveValue('2026');
  await expect(page.getByText('の全期間検索結果', { exact: false })).toBeVisible({ timeout: 10_000 });
  // 絞った結果の記録を開ける
  await page
    .getByText(/\[.+\]/)
    .first()
    .click({ timeout: 10_000 });
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
});

test.describe('空白や日付の書き方が違っても当たる', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  // 12/31：言葉の後ろに空白が付くと 0 件、「山田太郎」で「山田 太郎」が出ない、「4/5」で「04/05」の記録が出なかった
  //（src/kensaku.js）。お試しの架空の部で見る
  test('履歴とメンバーの検索', async ({ page }) => {
    await 案内を止める(page);
    await page.goto('/');
    await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
    await page.getByText('大学', { exact: true }).click();
    await page.getByTestId('お試しを始める').click();
    await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });

    await page.getByRole('tab', { name: '履歴' }).click();
    const 日付の字 = page.getByText(/^\d{4}\/\d{2}\/\d{2}/);
    const [, 年, 月, 日] = (await 日付の字.first().innerText()).match(/^(\d{4})\/(\d{2})\/(\d{2})/);
    const 欄 = page.getByPlaceholder('日付や内容を検索（全期間対象）');
    for (const 言葉 of [
      `${Number(月)}/${Number(日)}`,
      `${Number(月)}月${Number(日)}日`,
      `${年}/${月}/${日} `,
    ]) {
      await 欄.fill(言葉);
      await expect(page.getByText('の全期間検索結果', { exact: false })).toBeVisible();
      await expect(日付の字.first(), `「${言葉}」で探す`).toContainText(`${年}/${月}/${日}`);
    }

    await page.getByRole('tab', { name: 'メンバー' }).click();
    const 名前の欄 = page.getByPlaceholder('メンバーを検索...');
    for (const 言葉 of ['佐々木健太', '佐々木　健太', '佐々木 健太 ']) {
      await 名前の欄.fill(言葉);
      await expect(page.getByText('佐々木 健太', { exact: true }).first(), `「${言葉}」で探す`).toBeVisible();
      await expect(page.getByText('伊藤 蓮', { exact: true })).toHaveCount(0);
    }
  });
});
