/**
 * 外観「端末に合わせる」で、端末の配色が替わったとき（夕方に暗くなる設定など。2026-12-31）。
 *
 * 配色が替わると画面をまるごと作り直すので（App.js の key={theme}）、窓を開いて打っている途中だと窓が閉じ、
 * 打ちかけが消えていた。窓を閉じるまで待つ（src/theme.js の 端末の配色を当てる）。
 * お試しモードで開くので、記録には書き込まない。
 */
import { test, expect } from '@playwright/test';

test('端末に合わせる：窓で打っている間に端末が暗い配色に替わっても、打ちかけは残り、閉じてから替わる', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
  await page.goto('/');
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByLabel(/^外観 /).click();
  await page.getByText('端末に合わせる', { exact: true }).last().click();

  const 暗いか = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)');
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await page.getByRole('button', { name: 'メンバーを追加' }).click();
  const 名前 = page.locator('[aria-modal=true] input:not([type=checkbox])').first();
  await 名前.fill('打ちかけの名前');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(2500);
  await expect(名前, '打ちかけが消えた').toHaveValue('打ちかけの名前');
  expect(await 暗いか(), '窓を開いている間に替わった').toBe(false);

  await page.keyboard.press('Escape');
  await expect(page.locator('[aria-modal=true]')).toHaveCount(0);
  await expect.poll(暗いか, { timeout: 10_000, message: '窓を閉じても暗くならない' }).toBe(true);
});
