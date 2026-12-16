/** 部の年のふりかえり（A・B。2026-12-17）。お試しの部で開く。SHOT=置き場 で 1 枚ずつ撮る */
import { test, expect } from '@playwright/test';
for (const 版 of ['A', 'B']) {
  test(`部のふりかえり ${版} を開いて、最後まで見て閉じる`, async ({ page }, 情報) => {
    test.setTimeout(120_000);
    if (process.env.KURAI) await page.emulateMedia({ colorScheme: 'dark' });
    await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
    const 誤り = [];
    page.on('pageerror', (e) => 誤り.push(String(e)));
    let 番 = 0;
    const 撮る = async () => {
      await page.waitForTimeout(350);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/bu-${情報.project.name}-${版}${番++}.png` });
    };
    await page.goto('/');
    await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
    await page.getByRole('tab', { name: '分析' }).click();
    await page.waitForTimeout(800);
    if (版 === 'A') await 撮る();
    await page.getByTestId(`振返を開く-${版}`).click();
    const 窓 = page.getByTestId(`振返${版}`);
    await expect(窓.getByText(/一番中てた人/)).toBeVisible();
    await 撮る();
    if (版 === 'B') {
      for (let 回 = 0; 回 < 5; 回++) {
        await page.getByTestId('振返-次へ').click({ position: { x: 150, y: 300 } });
        await 撮る();
      }
      await expect(窓.getByText(/年の一番$/)).toBeVisible();
      await page.getByTestId('振返-戻る').click();
      await expect(窓.getByText(/一番練習に来た人/)).toBeVisible();
    }
    await page.getByTestId('振返-閉じる').click();
    await expect(窓).toHaveCount(0);
    expect(誤り).toEqual([]);
  });
}
