/**
 * 2027-01-02 に運営者が選んだ画面の直し：比較中の日・月・年度、日付を選ぶ画面から写真へ戻る、メンバーの編集を閉じる前の確かめ。
 * 役を「保存する」で保存するのは e2e/yaku.spec.mjs。
 *
 *   npm run e2e:emu -- e2e/gamen0102d.spec.mjs --project=スマホ --project=iPhone --project=パソコン
 */
import { test, expect } from '@playwright/test';
import {
  お試しに入る,
  お試しで管理者モードにする,
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  同意の窓なら同意する,
} from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳 } from './emu-dantai.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

test('分析の比較中も、日・月・年度を替えられる', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page, '大学');
  await page.getByRole('tab', { name: '分析' }).click();
  await page.getByText('佐藤 湊').filter({ visible: true }).first().click();
  const 窓 = page.getByRole('dialog', { name: '佐藤 湊の分析詳細' });
  await 窓.getByText('他のメンバーと比較', { exact: true }).click();
  await 窓.getByText('鈴木 大和', { exact: true }).click();
  await 窓.getByText('完了', { exact: true }).click();
  const 図 = 窓.getByTestId('的中率の比較の図');
  await expect(図).toBeVisible();
  const 言葉 = () => 図.evaluate((元) => 元.outerHTML);
  for (const [名, 形] of [
    ['年度', /\d{4}年度/],
    ['日', /\d{4}\/\d{1,2}\/\d{1,2}/],
    ['月', /\d{4}\/\d{1,2}(?!\/?\d)/],
  ]) {
    await 窓.getByText(名, { exact: true }).click();
    await expect.poll(言葉, { message: `「${名}」に替わらない` }).toMatch(形);
  }
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hikaku.png` });
});

test('メンバーの編集：変えていなければ × で閉じ、変えていれば捨ててよいかを聞く', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: 'メンバー' }).click();
  const 名 = page.getByLabel('名前', { exact: true });
  const 確かめ = page.getByTestId('アプリの窓');
  const 開く = async () => {
    await page.getByTestId('メンバーの一覧').getByText('佐藤 湊', { exact: true }).first().click();
    await expect(名).toHaveValue('佐藤 湊');
    await page.waitForTimeout(500);
  };
  const 閉じる = () => page.getByLabel('閉じる', { exact: true }).filter({ visible: true }).first().click();
  await 開く();
  await 閉じる();
  await expect(名).toHaveCount(0);
  await expect(確かめ).toHaveCount(0);

  await 開く();
  await 名.fill('佐藤 みなと');
  await 閉じる();
  await expect(確かめ).toContainText('変えた内容を捨てますか？');
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/member.png` });
  await 確かめ.getByText('続ける', { exact: true }).click();
  await expect(名).toHaveValue('佐藤 みなと');
  // 端末の戻る（web は Esc）でも同じ
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect(確かめ).toContainText('変えた内容を捨てますか？');
  await 確かめ.getByText('捨てて閉じる', { exact: true }).click();
  await expect(名).toHaveCount(0);
  await 開く();

  // 保存したときは聞かない
  await 名.fill('佐藤 みなと');
  await page.getByText('保存する', { exact: true }).click();
  await expect(名).toHaveCount(0);
  await expect(確かめ).toHaveCount(0);
  await expect(page.getByTestId('メンバーの一覧').getByText('佐藤 みなと', { exact: true })).toBeVisible();
});

test('写真に日付が 2 つあるとき、日を選ぶ画面から写真を選び直せる', async ({ page }) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const 組 = (日, 名) => ({
    name: '',
    date: 日,
    cellStyle: '1射',
    rows: [{ name: 名, roster: null, cells: ['○', '×', '○', '○'] }],
  });
  let 読んだ回 = 0;
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\//, (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    if (/decisions$/.test(route.request().url()))
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{"error":"検査では使わない"}',
      });
    読んだ回++;
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: JSON.stringify({ teams: [組('12/20', '架空一'), 組('12/21', '架空二')] }) }],
            },
            finishReason: 'STOP',
          },
        ],
      }),
    });
  });
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/hozon/, (route) =>
    route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' })
  );
  const 団体 = await 検査の団体を作る('hidzuke');
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await 同意の窓なら同意する(page);
  await page.getByText('画像', { exact: true }).first().click();
  await page.getByText('紙の記録', { exact: true }).click();
  const 写真を選ぶ = async (ボタン) => {
    const 選ぶ = page.waitForEvent('filechooser');
    await page.getByText(ボタン, { exact: true }).click();
    await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  };
  await 写真を選ぶ('画像を選択');
  await page.getByText('この画像で解析する', { exact: true }).click();
  const 日の画面 = page.getByTestId('ocr-hidzuke');
  await expect(日の画面).toBeVisible({ timeout: 90_000 });
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hidzuke.png` });
  await 日の画面.getByText('写真を選び直す', { exact: true }).click();
  await expect(日の画面).toHaveCount(0);

  // 次に選んだ写真は、足すのではなく差し替わる
  await 写真を選ぶ('写真を選び直す');
  await expect(page.getByText('1枚目', { exact: true })).toBeVisible();
  await expect(page.getByText('2枚目', { exact: true })).toHaveCount(0);
  const 前 = 読んだ回;
  await page.getByText('この画像で解析する', { exact: true }).click();
  await expect(日の画面).toBeVisible({ timeout: 90_000 });
  expect(読んだ回).toBeGreaterThan(前);
  await 日の画面.getByText('12/21（1人）', { exact: true }).click();
  await expect(page.getByText('架空二').first()).toBeVisible();
  await expect(page.getByText('架空一')).toHaveCount(0);
});
