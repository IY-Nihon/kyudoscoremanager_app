/**
 * 待っているあいだの操作（2027-01-02。コードの読み直しで見つけたもの）。
 *   ・AI の答えを待つあいだに登録のカードを押し、そのあと AI が失敗すると、カードが押す前に戻り、もう一度登録できた
 *   ・お問い合わせの写真を縮めているあいだに送ると、写真が付かず、次の下書きに紛れ込んだ
 *   ・分析の図の点から記録へ移ると、その人の列まで流れずに、画面の外に残った
 *
 *   npm run e2e:emu -- e2e/matsuAida.spec.mjs --project=スマホ --project=iPhone --project=パソコン
 */
import { test, expect } from '@playwright/test';
import {
  お試しに入る,
  団体で入る,
  案内を止める,
  確かに打つ,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  設定の中を開く,
} from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳, 文書の根, 管理 } from './emu-dantai.mjs';
import { 検証のパスワード, toFields } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!管理で書ける, 管理が要る訳);

async function 新しい団体で入る(page, 名, 置く = {}) {
  const 団体 = await 検査の団体を作る(名);
  for (const [道, 中身] of Object.entries(置く)) {
    const 返り = await fetch(`${文書の根}/groups/${団体}/${道}`, {
      method: 'PATCH',
      headers: 管理,
      body: JSON.stringify({ fields: toFields({ ...中身, lastModified: new Date() }) }),
    });
    expect(返り.ok, 道).toBe(true);
  }
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  return 団体;
}

for (const 終わり方 of ['失敗', 'やめる'])
  test(`AI の答えを待つあいだに登録したカードは、${終わり方}で終わっても、登録済みのまま`, async ({ page }) => {
    test.setTimeout(180_000);
    let 失敗させる;
    const 合図 = new Promise((解く) => (失敗させる = 解く));
    let 回 = 0;
    const 頭 = { 'access-control-allow-origin': '*' };
    await page.route('**/v1beta/**', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.continue();
      if (回++ === 0)
        return route.fulfill({
          headers: { ...頭, 'content-type': 'text/event-stream' },
          body: `data: ${JSON.stringify({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [{ functionCall: { name: 'addMember', args: { name: '待田一郎', grade: 1, gender: '男子' } } }],
                },
                finishReason: 'STOP',
              },
            ],
          })}\n\n`,
        });
      await 合図;
      return route.fulfill({ status: 400, headers: 頭, json: { error: { code: 400, message: '断り' } } }).catch(() => {});
    });
    await 新しい団体で入る(page, 'matsuai');
    await page.getByRole('tab', { name: '履歴' }).click();
    await page.getByTestId('AIを開く').click();
    const 欄 = page.getByLabel('AIへの質問');
    await 確かに打つ(欄, '待田一郎を1年男子で登録して');
    await page.getByTestId('AIに送る').click();
    const 登録 = page.getByTestId('部員登録のカードの登録');
    await expect(登録).toBeVisible({ timeout: 30_000 });
    await 確かに打つ(欄, 'ありがとう');
    await page.getByTestId('AIに送る').click();
    await expect.poll(() => 回, { timeout: 15_000 }).toBe(2);
    await 登録.click();
    const 済み = page.getByText('✓ 1人を登録しました', { exact: true });
    await expect(済み).toBeVisible();
    if (終わり方 === '失敗') 失敗させる();
    else await page.getByTestId('AIをやめる').click();
    await expect(page.getByTestId('AIに送る')).toBeVisible({ timeout: 20_000 });
    await expect(済み).toBeVisible();
    await expect(登録).toHaveCount(0);
    失敗させる();
  });

test('お問い合わせ：写真を縮めているあいだは送らず、ほかの写真も選ばせない', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    const 元 = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...引数) {
      setTimeout(() => 元.apply(this, 引数), globalThis.__縮めを待たせる || 0);
    };
  });
  await 新しい団体で入る(page, 'matsutoi');
  await page.getByRole('tab', { name: '設定' }).click();
  await 設定の中を開く(page, 'ヘルプ');
  await page.getByText('お問い合わせ', { exact: true }).first().click();
  await 確かに打つ(page.getByLabel('お問い合わせ内容', { exact: true }), '検査の下書き');
  await page.evaluate(() => (globalThis.__縮めを待たせる = 4000));
  const 窓 = page.getByRole('dialog', { name: 'お問い合わせ' });
  const 足す = 窓.getByText(/画像を(添付|追加|選択)/).first();
  const 選ぶ = async () => {
    const 待ち = page.waitForEvent('filechooser');
    await 足す.click();
    return 待ち;
  };
  const 甲 = await 選ぶ();
  const 写真 = 'docs/ocr-samples/hitotsu.png';
  await 甲.setFiles(写真);
  await page.waitForTimeout(1200);
  let 開いた = 0;
  page.on('filechooser', () => 開いた++);
  await 足す.click();
  await page.waitForTimeout(300);
  expect(開いた, '縮めている途中なのに、次の写真を選べた').toBe(0);
  await 窓.getByText('送信', { exact: true }).click();
  await expect(page.getByTestId('アプリの帯')).toContainText('写真を付けている途中です');
  await expect(窓.getByLabel(/枚目の画像を外す$/)).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByLabel('お問い合わせ内容', { exact: true })).toHaveValue('検査の下書き');
});

test('分析の図の点から記録へ移ると、その人の列が見える所まで流れる', async ({ page }) => {
  test.setTimeout(180_000);
  const 人 = (番) => ({ id: `retsu-${番}`, name: `列田${番}号`, gender: '男子', grade: 1, isActive: true });
  const 置く = {};
  const 列 = [];
  for (let 番 = 1; 番 <= 24; 番++) {
    if ([2, 12, 20].includes(番)) 置く[`members/retsu-${番}`] = 人(番);
    列.push({
      id: `a${番}`,
      name: `列田${番}号`,
      gender: '男子',
      grade: 1,
      marks: ['○', '×', '○', '○'],
      lastModified: new Date(),
      ...([2, 12, 20].includes(番) ? { memberId: `retsu-${番}` } : { isGuest: true }),
    });
    if (番 % 2 === 0) 列.push({ id: `s${番}`, name: '', isSeparator: true, marks: [], lastModified: new Date() });
  }
  置く['sessions/retsu'] = {
    id: 'retsu',
    title: '長い記録',
    note: '',
    date: new Date(),
    shotCount: 4,
    archers: 列,
    archerNames: 列.map((一つ) => 一つ.name).filter(Boolean),
    tags: [],
    includeInStats: true,
    syncStatus: '同期済み',
  };
  await 新しい団体で入る(page, 'retsu', 置く);
  for (const [番, 横] of [
    [12, false],
    [20, false],
    [2, false],
    [20, true],
  ]) {
    // 記録の詳細を開いたままなので、そこで横に並べてから分析へ戻る
    if (横) await page.getByRole('button', { name: /^横へ/ }).click();
    await page.getByRole('tab', { name: '分析' }).click();
    await page
      .getByRole('button', { name: new RegExp(`^\\d+ 列田${番}号 `) })
      .click({ timeout: 30_000 });
    const 窓 = page.getByRole('dialog', { name: /の分析詳細$/ });
    await 窓.getByTestId('推移の点-0').click({ position: { x: 4, y: 100 } });
    await 窓.getByText(/^[\d/]+ .+/).last().click();
    await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    // 名前の欄が、画面の中に丸ごと見えているか（表は左右か上下に流れる）
    const 欄 = page.getByText(`列田${番}号`, { exact: true }).locator('visible=true').last();
    await expect(欄, `${番}号${横 ? '（横並び）' : ''}が見える所に無い`).toBeInViewport({ ratio: 0.95 });
  }
});

test('記録表：マスに指を置いてゆっくり流しても、長押しにならない（矢所の窓が出ない・鍵が開かない）', async ({
  page,
}, 検査) => {
  test.skip(検査.project.name !== 'スマホ', '指の細かい動きは Chromium の口でしか送れない');
  await お試しに入る(page, '大学');
  for (let 番 = 0; 番 < 8; 番++) await page.getByText('人', { exact: true }).first().click();
  const ます = page.locator('[data-testid^="ます-"]').locator('visible=true');
  const 真ん中 = ます.nth(9);
  await 真ん中.click();
  // 矢所の窓は入れて 0.5 秒で出る。閉じてから始める
  await expect(page.getByTestId('矢所の的')).toBeVisible();
  await page.getByText('完了', { exact: true }).click();
  await expect(page.getByTestId('矢所の的')).toHaveCount(0);
  const 箱 = await 真ん中.boundingBox();
  const 口 = await page.context().newCDPSession(page);
  const 指 = (type, x, y) =>
    口.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const [x, y] = [箱.x + 箱.width / 2, 箱.y + 箱.height / 2];
  for (const [横, 縦] of [
    [6, 0],
    [0, -6],
  ]) {
    await 指('touchStart', x, y);
    for (let 歩 = 1; 歩 <= 16; 歩++) {
      await 指('touchMove', x + 横 * 歩, y + 縦 * 歩);
      await page.waitForTimeout(50);
    }
    await expect(page.getByTestId('矢所の的'), '流しているのに矢所の窓が出た').toHaveCount(0);
    await 指('touchEnd');
    await page.waitForTimeout(600);
    await expect(page.getByTestId('矢所の的')).toHaveCount(0);
  }
  // 動かさずに押さえたら、今までどおり長押し
  const 今の箱 = await 真ん中.boundingBox();
  await 指('touchStart', 今の箱.x + 20, 今の箱.y + 15);
  await 指('touchMove', 今の箱.x + 22, 今の箱.y + 16);
  await expect(page.getByTestId('矢所の的')).toBeVisible({ timeout: 2000 });
  await 指('touchEnd');
});
