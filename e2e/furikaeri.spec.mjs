/**
 * 年のふりかえり（src/FurikaeriModal.js。2026-12-17）。お試しの部（40 人・1 年分。雲は使わない）で、分析のメンバーの窓から
 * 開いて最後までめくり、まとめの絵を保存する。SHOT=置き場 を付けると 1 枚ずつ撮る（見た目の確かめ用）
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('分析のメンバーの窓から開き、めくって、まとめの絵を保存できる', async ({ page }, 情報) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
  const 誤り = [];
  page.on('pageerror', (e) => 誤り.push(String(e)));
  let 番 = 0;
  const 撮る = async () => {
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/furi-${情報.project.name}-${番++}.png` });
  };
  await page.goto('/');
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await page.getByRole('tab', { name: '分析' }).click();
  await page.getByText(/^[^\s()]+ [^\s()]+$/).filter({ hasText: process.env.HITO || '佐藤' }).first().click({ timeout: 20_000 });
  await expect(page.getByText(/の分析詳細$/)).toBeVisible();
  await 撮る();
  await page.getByTestId('振返を開く').click();
  await expect(page.getByText(/一年のふりかえり/)).toBeVisible();
  await page.waitForTimeout(400);
  await 撮る();

  await page.getByTestId('振返-次へ').click();
  await expect(page.getByText('一番中ったのは何月？')).toBeVisible();
  await page.locator('[data-testid^="振返-答え-"]').first().click();
  await expect(page.getByText(/^(正解|おしい)。\d+月は /)).toBeVisible();
  await 撮る();

  const 絵 = page.getByTestId('振返-まとめの絵');
  for (let 回 = 0; 回 < 6 && !(await 絵.count()); 回++) {
    await page.getByTestId('振返-次へ').click();
    await page.waitForTimeout(150);
    await 撮る();
  }
  await expect(絵).toBeVisible();
  // スマホ型は共有の画面になるので、保存（ダウンロード）を見るのはパソコン型だけ
  if (情報.project.name === 'パソコン') {
    for (const [形, 高さ] of [['縦長', 1920], ['正方形', 1080]]) {
      await page.getByText(形, { exact: true }).click();
      const [落ちた] = await Promise.all([page.waitForEvent('download'), page.getByTestId('振返-保存').click()]);
      const 道 = process.env.SHOT ? `${process.env.SHOT}/furi-${形}.png` : 情報.outputPath(`${形}.png`);
      await 落ちた.saveAs(道);
      const 頭 = fs.readFileSync(道);
      expect([頭.readUInt32BE(16), 頭.readUInt32BE(20)]).toEqual([1080, 高さ]);
    }
  }
  await page.getByTestId('振返-次へ').click();
  await expect(page.getByTestId('振返の窓')).toHaveCount(0);
  expect(誤り).toEqual([]);
});
