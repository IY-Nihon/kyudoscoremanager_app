/**
 * 1 回の操作が 1 つだけ効くか・ロックの印と中身が食い違わないか（2026-12-31）。
 *
 *   npm run e2e:emu -- e2e/ichidoDeHitotsu.spec.mjs --project=スマホ --project=iPhone --project=パソコン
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

/** 盤面の射手（控えから読む） */
const 射手たち = (page) =>
  page.evaluate(() => {
    const 字 = globalThis.__弓道の控え?.() || localStorage.getItem('archery-score-storage') || '{}';
    return (JSON.parse(字).state || {}).archers || [];
  });

test('矢所：的を 1 回押すと 1 手だけ積まれ、取り消し 1 回で消える', async ({ page }, 検査) => {
  test.setTimeout(120_000);
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.locator('[data-testid^="ます-"]').first().click();
  const 的 = page.getByTestId('矢所の的');
  await expect(的).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);
  const 箱 = await 的.boundingBox();
  const 所 = [箱.x + 箱.width / 2 + 20, 箱.y + 箱.height / 2];
  if (検査.project.use.hasTouch) await page.touchscreen.tap(...所);
  else await page.mouse.click(...所);
  const 矢所 = async () => (await 射手たち(page))[0].arrowLocations?.[0] || null;
  await expect.poll(矢所).not.toBe(null);
  // 押した所に入っている（WebKit は指の合図の pageX が 0 で、左上と取り違えていた）
  const 半径 = (箱.width * 0.75) / 2;
  expect(Math.abs((await 矢所()).x - 20 / 半径)).toBeLessThan(0.05);
  expect(Math.abs((await 矢所()).y)).toBeLessThan(0.05);
  await page.waitForTimeout(600); // 指を離したあとに届くマウスの合図を待つ
  await page.getByText('完了', { exact: true }).click();
  await expect(的).toHaveCount(0);
  await page.getByLabel('取り消し', { exact: true }).click();
  await expect.poll(矢所, '取り消し 1 回で矢所が消えない（2 回置かれている）').toBe(null);
  expect((await 射手たち(page))[0].marks[0]).toBe('○');
});

test('ロックした立ちの計を消すと、マスも開く（赤い鍵の無いロックを残さない）', async ({ page }) => {
  test.setTimeout(120_000);
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.getByText('計', { exact: true }).last().click();
  const 鍵 = page.getByLabel('1立目のロックをかける', { exact: true });
  await expect(鍵).toHaveCount(1);
  await 鍵.click();
  await expect(page.getByLabel('1立目のロックを解除', { exact: true })).toHaveCount(1);
  await expect.poll(async () => (await 射手たち(page))[0].lockedBlocks?.[0]).toBe(true);
  await page.locator('[data-testid^="名の欄-合計-"]').first().click();
  await page.getByLabel('射手の操作').getByText('削除', { exact: true }).click();
  await expect(page.locator('[data-testid^="名の欄-合計-"]')).toHaveCount(0);
  await expect(page.getByLabel('射手の操作')).toHaveCount(0);
  await page.locator('[data-testid^="ます-"]').first().click();
  await expect.poll(async () => (await 射手たち(page))[0].marks[0], 'マスが閉じたまま').toBe('○');
});

test('矢所：指を欄の外まで滑らせて離しても、点が欄の中に見える', async ({ page, browserName }, 検査) => {
  test.setTimeout(120_000);
  test.skip(browserName !== 'chromium' || !検査.project.use.hasTouch, '指のなぞりを送れるのは Chromium だけ');
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  const ます = page.locator('[data-testid^="ます-"]').first();
  await ます.click();
  await ます.click(); // × にする（外れは欄の端まで置ける）
  const 的 = page.getByTestId('矢所の的');
  await expect(的).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);
  const 箱 = await 的.boundingBox();
  const 指 = await page.context().newCDPSession(page);
  const y = 箱.y + 箱.height / 2;
  await 指.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 箱.x + 箱.width - 30, y }],
  });
  for (const 先 of [箱.x + 箱.width - 10, 箱.x + 箱.width + 15, page.viewportSize().width - 2])
    await 指.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 先, y }] });
  await 指.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const 矢所 = async () => (await 射手たち(page))[0].arrowLocations?.[0] || null;
  await expect.poll(矢所).not.toBe(null);
  expect((await 矢所()).x).toBeLessThanOrEqual(320 / 240 + 0.01);
  const 点 = await 的.getByText('1', { exact: true }).boundingBox();
  expect(点.x + 点.width, '点が欄の外に出ている').toBeLessThanOrEqual(箱.x + 箱.width);
});

/** いま選ばれている部品の字 */
const 今の位置の字 = (page) => page.evaluate(() => (document.activeElement?.textContent || '').trim());

test('キーボードで押したあとも、押したボタンに位置が残る（分析の帯・出欠の最終確認）', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000);
  test.skip(browserName === 'webkit', 'WebKit はボタンにキーボードで入らない設定が初期値');
  await お試しに入る(page);
  await page.getByRole('tab', { name: '分析' }).click();
  const 年度 = page.getByRole('button', { name: '年度', exact: true }).locator('visible=true').first();
  await 年度.focus();
  await page.keyboard.press('Enter');
  await expect(年度).toHaveAttribute('aria-pressed', 'true');
  expect(await 今の位置の字(page)).toBe('年度');

  await page.getByRole('tab', { name: '記録' }).click();
  await page.getByText('人', { exact: true }).first().click();
  await page.getByLabel('終了・保存').click();
  const 欠席 = page
    .getByRole('dialog', { name: '出欠の最終確認' })
    .getByRole('button', { name: '欠席', exact: true })
    .first();
  await 欠席.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  expect(await 今の位置の字(page)).toBe('欠席');
});
