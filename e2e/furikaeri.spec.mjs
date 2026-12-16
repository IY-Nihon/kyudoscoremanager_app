/** 部の年のふりかえり（2026-12-17）。お試しの部で開く。SHOT=置き場 で撮る・KURAI=1 で暗い画面 */
import { test, expect } from '@playwright/test';

test('部の年のふりかえりを分析から開いて、最後の部門まで見て閉じる', async ({ page }, 情報) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
  const 誤り = [];
  page.on('pageerror', (e) => 誤り.push(String(e)));
  const 撮る = async (名) => {
    await page.waitForTimeout(500);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/bu4-${情報.project.name}${process.env.KURAI ? '-k' : ''}-${名}.png` });
  };
  await page.goto('/');
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  if (process.env.KURAI) {
    await page.getByRole('tab', { name: '設定' }).click();
    await page.getByLabel(/^外観 /).click();
    await page.getByText('ダーク', { exact: true }).click();
  }
  await page.getByRole('tab', { name: '分析' }).click();
  await page.getByTestId('振返を開く').click();
  const 窓 = page.getByTestId('振返の窓');
  await expect(窓.getByText('一番中てた人')).toBeVisible();
  await 撮る(1);
  await 窓.getByText('一番皆中した人').scrollIntoViewIfNeeded();
  await 撮る(2);
  await 窓.getByText('一番練習に来た人').scrollIntoViewIfNeeded();
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 2000).catch(() => {});
  await 撮る(3);
  await page.getByTestId('振返-閉じる').click();
  await expect(窓).toHaveCount(0);
  expect(誤り).toEqual([]);
});
