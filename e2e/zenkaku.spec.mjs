/**
 * 数字の欄に、日本語入力のまま（全角で）打ったときの検査（2026-12-31）。
 *
 *   npx playwright test e2e/zenkaku.spec.mjs
 *
 * 前は、分析の最低射数に「２０」と打って押すと断りなく消え、弓力・期・射数も消えるか断られた。打っている途中に
 * 半角へ書き換える欄では、確定のときにもう一度入り、個人ID の「Ｋ７Ｍ」が「KK7K7M」になった（src/rn.js の TextInput）。
 * 日本語入力の組み立ては Chromium の口（Input.imeSetComposition）で起こす。iPhone（WebKit）では 1 字ずつ打つだけ。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

/** 日本語入力で 1 字ずつ組み立てて確定する。Chromium でなければ 1 字ずつ打つ */
async function 組み立てて打つ(page, 欄, 字) {
  await 欄.fill('');
  await 欄.click();
  const 口 = await page
    .context()
    .newCDPSession(page)
    .catch(() => null);
  if (!口) return 欄.pressSequentially(字, { delay: 30 });
  for (let 数 = 1; 数 <= 字.length; 数++) {
    await 口.send('Input.imeSetComposition', { text: 字.slice(0, 数), selectionStart: 数, selectionEnd: 数 });
    await page.waitForTimeout(50);
  }
  await 口.send('Input.insertText', { text: 字 });
}

test('個人ID：全角・小文字で打っても二重に入らず、欄を離れると大文字の半角になる', async ({ page }) => {
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').waitFor({ timeout: 60_000 });
  await page.getByText(/個人/).first().click();
  const 欄 = page.getByLabel('個人ID', { exact: true }).first();
  for (const [打つ, 出る] of [
    ['Ｋ７ｍ', 'K7M'],
    ['k7mp3x', 'K7MP3X'],
  ]) {
    await 組み立てて打つ(page, 欄, 打つ);
    await 欄.blur();
    await expect(欄).toHaveValue(出る);
  }
  // 貼った空白は落ち、7 字めは入らない
  await 欄.fill(' K7MP3XY');
  await expect(欄).toHaveValue('K7MP3X');
});

test('最低射数・弓力・射数：全角の数字がそのまま使える', async ({ page }) => {
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });

  await page.getByRole('tab', { name: '分析' }).click();
  const 最低 = page.getByLabel('ランキング対象の最低射数', { exact: true });
  await 組み立てて打つ(page, 最低, '２０');
  await page.getByText('絞り込む', { exact: true }).first().click();
  await expect(最低).toHaveValue('20');

  await page.getByRole('tab', { name: 'メンバー' }).click();
  await page.getByText('弓具未登録', { exact: true }).first().click();
  await page.getByText('弓具変更履歴を表示・編集', { exact: true }).click();
  const 弓力 = page.getByLabel('弓力', { exact: true }).first();
  await 組み立てて打つ(page, 弓力, '１４．５');
  await 弓力.blur();
  await expect(弓力).toHaveValue('14.5');
  // 弓具の窓・メンバーの窓の順に閉じる（開く動きの途中は Esc が効かないので、閉じるまで押す）
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByText('メンバー編集', { exact: true })).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });

  await page.getByRole('tab', { name: '記録' }).click();
  await page
    .getByText(/^\d+射$/)
    .locator('visible=true')
    .first()
    .click();
  await page.getByText('任意...', { exact: true }).click();
  const 射数 = page.getByLabel('射数', { exact: true });
  await expect(射数).toBeVisible();
  await page.waitForTimeout(600); // 窓が開く動きの途中は、焦点が一度外れる
  await 組み立てて打つ(page, 射数, '１６');
  expect(await 射数.inputValue()).toMatch(/^(16|１６)$/);
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByText('16射', { exact: true }).locator('visible=true').first()).toBeVisible();
});
