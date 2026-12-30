/**
 * 横向きのスマホで窓が画面に収まるか、隠れたタブにキーボードで入らないか（2026-12-31）。
 *
 *   npm run e2e:emu -- e2e/yokoMado.spec.mjs --project=スマホ --project=iPhone
 *
 * お試しモード（アカウントなし）で見る。雲には書かない
 */
import { test, expect } from '@playwright/test';
import { 案内を止める } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

async function お試しに入る(page) {
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
}

/** 部品が、画面の中に全部見えているか */
async function 画面の中か(page, 部品, 名) {
  await expect(部品, `${名} が無い`).toBeVisible();
  const 箱 = await 部品.boundingBox();
  const 大きさ = page.viewportSize();
  expect(箱.y, `${名} の上が切れる`).toBeGreaterThanOrEqual(0);
  expect(箱.y + 箱.height, `${名} の下が切れる`).toBeLessThanOrEqual(大きさ.height + 0.5);
  expect(箱.x, `${名} の左が切れる`).toBeGreaterThanOrEqual(0);
  expect(箱.x + 箱.width, `${名} の右が切れる`).toBeLessThanOrEqual(大きさ.width + 0.5);
}

test('矢所の窓：横向き・縦向きのどの大きさでも、題と「完了」が画面に入り、的に置いて消せる', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.locator('[data-testid^="ます-"]').first().click();
  const 題 = page.getByText(/^矢所の記録 \(\d+射目\)$/);
  await expect(題).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);
  for (const [width, height] of [
    [844, 390],
    [932, 330],
    [667, 375],
    [667, 280],
    [568, 256],
    [390, 844],
    [375, 667],
    [320, 568],
    // 縦向きで背の低い画面（ブラウザの帯・画面を 2 つに分けたとき）
    [375, 553],
    [360, 520],
    [470, 420],
    [320, 440],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const 大きさ = `${width}×${height} `;
    await 画面の中か(page, 題, 大きさ + '題');
    await 画面の中か(page, page.getByText('完了', { exact: true }), 大きさ + '完了');
    await 画面の中か(page, page.getByText('記録を削除', { exact: true }), 大きさ + '記録を削除');
    await 画面の中か(page, page.getByTestId('矢所の的'), 大きさ + '的');
    // 的の種類は、低い画面では流せば押せる
    await page.getByText('星的(八寸)', { exact: true }).click();
    await page.getByText('霞的(尺二寸)', { exact: true }).click();
  }
  // 縮んだ的の真ん中より少し右に置くと、割合で残る（大きさが変わっても同じ所に出る）
  await page.setViewportSize({ width: 667, height: 280 });
  await page.waitForTimeout(250);
  // WebKit は大きさの変更が遅れて届く。前の大きさの並びのまま測ると、画面の外を押してしまう
  await expect.poll(async () => (await page.getByTestId('矢所の的').boundingBox())?.width).toBe(244);
  const 的 = await page.getByTestId('矢所の的').boundingBox();
  const 半径 = (的.width * 0.75) / 2; // 的（霞的・尺二寸）は押せる所の 240/320
  await page.mouse.click(的.x + 的.width / 2 + 半径 * 0.5, 的.y + 的.height / 2);
  const 矢所 = () =>
    page.evaluate(() => {
      const 状 =
        JSON.parse(globalThis.__弓道の控え?.() || localStorage.getItem('archery-score-storage') || '{}')
          .state || {};
      return (状.archers || []).flatMap((人) => (人.arrowLocations || []).filter(Boolean))[0] || null;
    });
  await expect.poll(async () => (await 矢所())?.x ?? null).not.toBe(null);
  const 置いた = await 矢所();
  expect(Math.abs(置いた.x - 0.5)).toBeLessThan(0.03);
  expect(Math.abs(置いた.y)).toBeLessThan(0.03);
  await page.getByText('記録を削除', { exact: true }).click();
  await expect(題).toHaveCount(0);
  await expect.poll(矢所).toBe(null);
});

test('一度開いたタブの、見えていない画面のボタンにキーボードで入らない', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  test.skip(browserName === 'webkit', 'WebKit の Tab は、ボタンへ移らない設定が初期値');
  await お試しに入る(page);
  for (const 名 of ['履歴', '分析', '出欠', 'メンバー', '設定', '記録']) {
    await page.getByRole('tab', { name: 名 }).click();
    await page.waitForTimeout(500);
  }
  await page.getByRole('tab', { name: '設定' }).focus();
  const 入った = [];
  let 動いた = 0;
  for (let 回 = 0; 回 < 60; 回++) {
    await page.keyboard.press('Tab');
    const 所 = await page.evaluate(() => {
      const 今 = document.activeElement;
      if (!今 || 今 === document.body) return null;
      return {
        隠れ: !!今.closest('[aria-hidden="true"]'),
        字: (今.getAttribute('aria-label') || 今.innerText || '').slice(0, 20),
      };
    });
    if (所) 動いた++;
    if (所?.隠れ) 入った.push(所.字);
  }
  expect(動いた, 'Tab で何も選べない').toBeGreaterThan(5);
  expect(入った).toEqual([]);
  // 戻った画面は、ふつうに押せる・入れられる
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await page.getByPlaceholder('メンバーを検索...').fill('佐');
  await expect(page.getByPlaceholder('メンバーを検索...')).toHaveValue('佐');
});
