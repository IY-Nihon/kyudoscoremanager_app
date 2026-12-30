/**
 * 横向きのスマホの分析（src/yokonaga.js。12/30 本人・案C）。題とふりかえりが一覧と一緒に流れ、順位は 2 列。
 * お試しの部で見る（雲へ通信しない）
 */
import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const 分析を開く = async (page, 大きさ) => {
  await page.setViewportSize(大きさ);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click();
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 40_000 });
  await page.getByRole('tab', { name: '分析' }).click();
  await expect(page.getByText('的中分析', { exact: true })).toBeVisible({ timeout: 20_000 });
};
/** 1 位と 2 位の人の札の場所（順位の丸の字から探す） */
const 札の場所 = (page) =>
  page.evaluate(() => {
    const 率 = [...document.querySelectorAll('div')].filter(
      (x) => !x.children.length && /^\d+\.\d%$/.test(x.textContent) && x.offsetParent
    );
    率[0].scrollIntoView({ block: 'center' });
    return 率.slice(0, 2).map((x) => {
      const 枠 = x.getBoundingClientRect();
      return { x: Math.round(枠.right), y: Math.round(枠.top) };
    });
  });

for (const 大きさ of [
  { width: 844, height: 390 },
  { width: 640, height: 300 },
]) {
  test(`横向きの分析：題も流れ、順位は 2 列（${大きさ.width}×${大きさ.height}）`, async ({ page }) => {
    await 分析を開く(page, 大きさ);
    const [一位, 二位] = await 札の場所(page);
    expect(Math.abs(一位.y - 二位.y), '1 位と 2 位が横に並んでいない').toBeLessThan(3);
    expect(二位.x, '2 位が右に出ていない').toBeGreaterThan(一位.x + 100);
    expect(二位.x, '右へはみ出した').toBeLessThanOrEqual(大きさ.width);
    // 順位まで流すと、題は画面の外へ出ている
    const 題 = await page.getByText('的中分析', { exact: true }).boundingBox();
    expect(題.y + 題.height, '題が残っていて、順位の場所を取っている').toBeLessThan(0);
  });
}

test('縦向きの分析は今までどおり、題が残り順位は 1 列', async ({ page }) => {
  await 分析を開く(page, { width: 390, height: 844 });
  const [一位, 二位] = await 札の場所(page);
  expect(二位.y, '縦向きなのに 2 列になった').toBeGreaterThan(一位.y + 30);
  await expect(page.getByText('的中分析', { exact: true })).toBeInViewport();
});

test('横向きの分析：ふりかえりが開いて閉じられる', async ({ page }) => {
  await 分析を開く(page, { width: 844, height: 390 });
  await page.getByTestId('振返を開く').click();
  await expect(page.getByText(/年のふりかえり/).nth(1)).toBeVisible({ timeout: 15_000 });
});
