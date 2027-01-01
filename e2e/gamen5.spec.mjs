/**
 * 2027-01-02 に本人と決めた画面の直し 5 つ（案の絵を見て「その形で」）。
 *
 *   npm run e2e:emu -- e2e/gamen5.spec.mjs --project=スマホ --project=iPhone
 *
 * お試しモードで見る。雲には書かない
 */
import { test, expect } from '@playwright/test';
import { お試しに入る, お試しで管理者モードにする } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 15_000 });
test.setTimeout(120_000);

const 店 = (page, 名) =>
  page.evaluate(
    (名) =>
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state?.[名],
    名
  );

const 月すべてを押す = async (page) => {
  await expect(
    page
      .getByText(/^矢数: /)
      .locator('visible=true')
      .first()
  ).toBeVisible({ timeout: 20_000 });
  const 札 = page.getByTestId('月すべて');
  if (!(await 札.count())) {
    const 年度 = page.getByText(/^\d{4}年度 \(/);
    await 年度.first().click();
    await expect(page.getByText('年度を選択', { exact: true })).toBeVisible();
    await 年度.last().click();
  }
  await 札.click();
};

/** 紙の記録を読み（お試しの見本の答え）、確かめの画面まで */
async function 紙の記録を読む(page) {
  await page.getByText('画像', { exact: true }).first().click();
  await page.getByText('紙の記録', { exact: true }).click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('画像を選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await page.getByText('この画像で解析する', { exact: true }).click();
  await expect(page.getByText('記録表に反映する', { exact: true })).toBeVisible({ timeout: 30_000 });
}

test('読み取りの確認：消した行を元の場所へ戻せる。元の写真を開き、広げて、戻るで閉じられる', async ({
  page,
}) => {
  await お試しに入る(page, '大学');
  await 紙の記録を読む(page);
  const 消す = page.getByLabel(/^\d+行目を消す$/);
  const 数 = await 消す.count();
  const 窓の字 = () => page.getByRole('dialog', { name: '画像から記録を読み取る' }).innerText();
  const 前 = await 窓の字();
  await page.getByLabel('2行目を消す', { exact: true }).click();
  await page.getByLabel('1行目を消す', { exact: true }).click();
  await expect(消す).toHaveCount(数 - 2);
  const 戻す = page.getByTestId('ocr-modosu').getByText('元に戻す', { exact: true });
  await 戻す.click();
  await 戻す.click();
  await expect(消す).toHaveCount(数);
  await expect(page.getByTestId('ocr-modosu')).toHaveCount(0);
  expect(await 窓の字(), '戻した行の場所か中身が違う').toBe(前);

  await page.getByTestId('ocr-shashin').click();
  const 絵 = page.getByLabel('元の写真', { exact: true }).last();
  await expect(絵).toBeVisible();
  const 幅 = async () => (await 絵.boundingBox()).width;
  const 初め = await 幅();
  const { width, height } = await 絵.boundingBox();
  expect(height, '写真の高さが無い').toBeGreaterThan(50);
  expect(width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.getByLabel('拡大', { exact: true }).click();
  await expect.poll(幅).toBeGreaterThan(初め * 1.4);
  const 枠 = page.getByTestId('元の写真の枠');
  expect(await 枠.evaluate((e) => e.scrollWidth > e.clientWidth), '広げた写真を流せない').toBe(true);
  // 2 本の指で広げる
  await 枠.evaluate((e) => {
    const 送る = (種, 間) => {
      const 出来事 = new Event(種, { bubbles: true, cancelable: true });
      出来事.touches = [
        { clientX: 150 - 間, clientY: 300 },
        { clientX: 150 + 間, clientY: 300 },
      ];
      Object.defineProperty(出来事, 'touches', { value: 出来事.touches });
      e.dispatchEvent(出来事);
    };
    送る('touchstart', 40);
    送る('touchmove', 60);
  });
  await expect.poll(幅).toBeGreaterThan(初め * 2.1);
  await page.goBack();
  await expect(page.getByTestId('元の写真の窓')).toHaveCount(0);
  await expect(page.getByText('記録表に反映する', { exact: true }), '読み取りの窓まで閉じた').toBeVisible();
});

test('出欠の最終確認：欠席を押しても、行は動かない', async ({ page }) => {
  await お試しに入る(page, '大学');
  await 紙の記録を読む(page);
  await page.getByText('記録表に反映する', { exact: true }).click();
  await page.getByText('終了・保存', { exact: true }).click();
  const 窓 = page.getByRole('dialog', { name: '出欠の最終確認' });
  await expect(窓).toBeVisible();
  const 前 = await 窓.innerText();
  const 欠席 = 窓.getByText('欠席', { exact: true }).first();
  const 所 = await 欠席.boundingBox();
  await 欠席.click();
  await page.waitForTimeout(300);
  expect(await 窓.innerText(), '行の並びが変わった').toBe(前);
  expect((await 欠席.boundingBox()).y).toBe(所.y);
});

test('予定表の読み取り：外した日は保存されない。全部外すと保存できない', async ({ page }) => {
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '出欠' }).click();
  await page.getByText('練習日設定', { exact: true }).click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('ファイルを選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await expect(page.getByText('解析結果プレビュー', { exact: true })).toBeVisible({ timeout: 30_000 });
  const 行 = page.getByTestId(/^予定の日-/);
  const 数 = await 行.count();
  await expect(page.getByText(`${数}日を保存する`, { exact: true })).toBeVisible();
  for (let i = 0; i < 数; i++) await 行.nth(i).click();
  await expect(page.getByText('0日を保存する', { exact: true }).locator('..')).toBeDisabled();
  await 行.nth(1).click();
  await expect(行.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(行.nth(0)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('1日を保存する', { exact: true })).toBeVisible();
});

test('個人ログイン：ID が分からないときの案内が出る。団体ログインには出ない', async ({ page }) => {
  await page.goto('/');
  const 文 = page.getByText(/IDが分からないときは、\s*団体の担当者に聞いてください/);
  await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 60_000 });
  await expect(文).toHaveCount(0);
  await page.getByText('個人', { exact: true }).first().click();
  await expect(文).toBeVisible();
});

test('履歴：途中交代を、見ている記録から取り消せる', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 763 });
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '履歴' }).click();
  // 射数の少ない記録を開く（12 射より多いと、途中交代が無くても画面に入りきらない）。お試しの記録は今日から作るので、
  // 人数で探すと日によって違う記録に当たる（1/2 に 20 射の記録に替わって落ちた）
  await 月すべてを押す(page);
  await page.getByText('矢数: 8本', { exact: true }).first().click();
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await page.locator('[data-testid^="名の欄-射手-"]').first().click();
  await page.getByText('途中交代', { exact: true }).click();
  await page.getByText('2立目', { exact: true }).click();
  await page.getByPlaceholder('ゲスト名を入力').fill('交代太郎');
  await page.getByText('確定', { exact: true }).click();
  await page.getByText('保存して戻る', { exact: true }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('横に並べる').click();
  const 内訳 = page.locator('[data-testid^="交代の内訳-"]').filter({ visible: true });
  await expect(内訳.first()).toContainText('交代太郎');
  const 盤面 = JSON.stringify(await 店(page, 'archers'));
  // 交代の入った列の名前の欄（横並びでは左に固定してある）を押す。最初に並ぶ人を代えてある
  await page
    .getByRole('button', { name: /^大前 (?!.*射目)/ })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByText(/射目〜 交代太郎 の交代を取り消す$/).click();
  await expect(page.getByText('交代太郎', { exact: false }).filter({ visible: true })).toHaveCount(0);
  await expect
    .poll(async () => JSON.stringify((await 店(page, 'sessions')) || '交代太郎'))
    .not.toContain('交代太郎');
  expect(JSON.stringify(await 店(page, 'archers')), '記録中の盤面が変わった').toBe(盤面);
});
