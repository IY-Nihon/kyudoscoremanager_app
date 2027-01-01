/**
 * 横向きのスマホの分析・履歴・メンバー（src/yokonaga.js。12/30 本人）。分析は題とふりかえりが一覧と一緒に流れ、順位は 2 列。
 * お試しの部で見る（雲へ通信しない）
 */
import { test, expect } from '@playwright/test';
import { お試しに入る, お試しで管理者モードにする } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

const 開く = async (page, 大きさ, タブ, 題) => {
  await page.setViewportSize(大きさ);
  await お試しに入る(page, '大学');
  await page.getByRole('tab', { name: タブ }).click();
  await expect(page.getByText(題, { exact: true })).toBeVisible({ timeout: 20_000 });
};
/** 履歴で、年度の記録を全部出す。月が 1 つしか無い年度（5 月の初めなど）には「すべて」の札が無いので、前の年度へ移ってから押す */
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
const 分析を開く = (page, 大きさ) => 開く(page, 大きさ, '分析', '的中分析');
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
  // ふりかえりの入口は 12 月と 1/15 までしか出ない（12/17 本人）
  await page.clock.setFixedTime(new Date(2026, 11, 17, 12));
  await 分析を開く(page, { width: 844, height: 390 });
  await page.getByTestId('振返を開く').click();
  await expect(page.getByText(/年のふりかえり/).nth(1)).toBeVisible({ timeout: 15_000 });
});

for (const 大きさ of [
  { width: 844, height: 390 },
  { width: 640, height: 300 },
]) {
  test(`横向きの履歴：開いてすぐ記録が見え、選んでいる月も見える（${大きさ.width}×${大きさ.height}）`, async ({
    page,
  }) => {
    await 開く(page, 大きさ, '履歴', '過去の記録表');
    await expect(page.getByText(/^矢数: /).first(), '記録が 1 つも見えない').toBeInViewport({ ratio: 1 });
    const 今月 = await page
      .getByText(/^\d{4}\/\d{2}\/\d{2}$/)
      .first()
      .textContent();
    await expect(
      page.getByText(`${今月.split('/')[1]}月`, { exact: true }),
      '選んでいる月が隠れている'
    ).toBeInViewport({ ratio: 1 });
    // 詰めても、押すところは使える
    await page.getByText('編集', { exact: true }).click();
    await expect(page.getByText('完了', { exact: true })).toBeVisible();
    await page.getByText('完了', { exact: true }).click();
    await page.getByLabel('記録を検索').fill('ありえない文字');
    await expect(page.getByText('当てはまる記録がありません', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '検索の文を消す' }).click();
    await expect(page.getByLabel('記録を検索')).toHaveValue('');
    await expect(page.getByText(/^矢数: /).first()).toBeVisible();
  });

  test(`横向きのメンバー：2 列に並び、右の列も押せる（${大きさ.width}×${大きさ.height}）`, async ({
    page,
  }) => {
    await 開く(page, 大きさ, 'メンバー', 'メンバー管理');
    const 説明 = page.getByTestId('メンバーの一覧').getByText(/^(男子|女子) \/ /);
    const [一人目, 二人目] = [await 説明.nth(0).boundingBox(), await 説明.nth(1).boundingBox()];
    expect(Math.abs(一人目.y - 二人目.y), '横に並んでいない').toBeLessThan(3);
    expect(二人目.x).toBeGreaterThan(一人目.x + 100);
    await 説明.nth(1).click();
    await expect(page.getByText('弓具管理', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  });
}

// iPad の横向きでは、キーボードが出ると見える高さが 480 を切る（react-native-web は visualViewport の高さを使う）。
// そこで並べ方が替わると、検索の欄が作り直されて打てなくなる
for (const [タブ, 題, 欄] of [
  ['履歴', '過去の記録表', '記録を検索'],
  ['メンバー', 'メンバー管理', 'メンバーを検索'],
]) {
  test(`iPad の横向き：${タブ}の検索中にキーボードで低くなっても、打ち続けられる`, async ({ page }) => {
    await 開く(page, { width: 1180, height: 820 }, タブ, 題);
    await page.getByLabel(欄).click();
    await page.keyboard.type('村');
    await page.setViewportSize({ width: 1180, height: 400 });
    await page.waitForTimeout(500);
    await page.keyboard.type('上');
    await expect(page.getByLabel(欄), 'キーボードが出たあと、打った字が入らない').toHaveValue('村上');
    await expect(page.getByLabel(欄)).toBeFocused();
  });
}

// 途中交代があると計の欄が広がる。前は外側の箱が昔の幅のままで、左右が空いていても表の端が隠れていた（12/30）
test('履歴の横並び：途中交代で計の欄が広がっても、入る画面では表が全部見える', async ({ page }) => {
  await 開く(page, { width: 1000, height: 763 }, '設定', '管理者モード');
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
  const 内訳 = page.locator('[data-testid^="交代の内訳-"]').filter({ visible: true }).first();
  await expect(内訳).toContainText('交代太郎');
  const 隠れた幅 = () =>
    内訳.evaluate((箱) => {
      let 流す箱 = 箱.parentElement;
      while (!/auto|scroll/.test(getComputedStyle(流す箱).overflowX)) 流す箱 = 流す箱.parentElement;
      return 流す箱.scrollWidth - 流す箱.clientWidth;
    });
  await expect.poll(隠れた幅, '左右が空いているのに、表の端が隠れる').toBeLessThanOrEqual(1);
});

test('縦向きの履歴：開いたとき、選んでいる月が見える', async ({ page }) => {
  await 開く(page, { width: 390, height: 763 }, '履歴', '過去の記録表');
  const 今月 = await page
    .getByText(/^\d{4}\/\d{2}\/\d{2}$/)
    .first()
    .textContent();
  await expect(
    page.getByText(`${今月.split('/')[1]}月`, { exact: true }),
    '選んでいる月が右に隠れている'
  ).toBeInViewport({ ratio: 1 });
  // 送っても、左の「すべて」は押せる（見える所まで流れる）
  await 月すべてを押す(page);
  await expect(page.getByText(/^矢数: /).first()).toBeVisible();
});

for (const 大きさ of [
  { width: 844, height: 390 },
  { width: 640, height: 300 },
]) {
  test(`横向きの履歴の詳細：日付と題が 1 段に収まり、表が広く見える（${大きさ.width}×${大きさ.height}）`, async ({
    page,
  }) => {
    await 開く(page, 大きさ, '履歴', '過去の記録表');
    await 月すべてを押す(page);
    await page
      .getByText(/^3\d人$/)
      .first()
      .click();
    const 題 = page.getByTestId('記録詳細の題');
    await expect(題).toContainText(/^\d{4}\/\d{2}\/\d{2}/);
    // 表の上の端（計の見出し）が、題のすぐ下から始まる
    const 題の枠 = await 題.boundingBox();
    const 表 = await page.getByText('計', { exact: true }).filter({ visible: true }).first().boundingBox();
    expect(表.y - 題の枠.y, '題と表の間が空いている').toBeLessThan(75);
    // 道具と戻るは使える
    await page.getByLabel('横に並べる').click();
    await expect(page.getByLabel('縦に並べる')).toBeVisible();
    await page.getByText('戻る', { exact: true }).click();
    await expect(page.getByText('過去の記録表', { exact: true })).toBeVisible();
  });
}
