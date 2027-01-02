/**
 * アプリを開いたまま日をまたいだときの検査（2026-12-31）。
 *
 *   npx playwright test e2e/hiMatagi.spec.mjs
 *
 * 分析の「期間」と書き出しの詳しい条件は、画面を初めて出した日を「終わり」として覚えたままで、日をまたぐと
 * その日の記録が漏れていた（src/kikanNoHashi.js）。分析・出欠の月と、履歴・分析・書き出しの年度も同じで、
 * 年度が替わると、新しく保存した記録が履歴に出なかった。時計を進めて見る。お試しの架空の部を使う。
 */
import { test, expect } from '@playwright/test';
import { お試しに入る as 部に入る } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

async function お試しに入る(page, 時) {
  await page.clock.install({ time: 時 });
  await 部に入る(page, '大学', { 時 });
}
/** 時計を進めて、裏に回していたアプリに戻る */
async function 進める(page, 時) {
  await page.clock.setSystemTime(時);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('分析と書き出しの期間は、選んでいなければ「今日」まで。日をまたぐと動く', async ({ page }) => {
  await お試しに入る(page, new Date(2026, 11, 31, 23, 30));

  const 日付 = (字) => page.getByText(字, { exact: true }).locator('visible=true');
  const 分析の期間 = async () => {
    await page.getByRole('tab', { name: '分析' }).click();
    await page.getByText('期間指定', { exact: true }).first().click();
  };
  const 書き出しの期間 = async () => {
    await page.getByRole('tab', { name: '設定' }).click();
    await page.getByText('データをExcel形式で書き出し', { exact: true }).click();
    await page.getByText('詳細な条件で絞り込む...', { exact: true }).click();
  };
  await 分析の期間();
  await expect(page.getByText('開始: 2026/12/1', { exact: true })).toBeVisible();
  await expect(page.getByText('終了: 2026/12/31', { exact: true })).toBeVisible();
  await 書き出しの期間();
  await expect(日付('2026/12/31')).toHaveCount(1);
  // 開く動きの途中は Esc が効かないので、閉じるまで押す
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(日付('2026/12/31')).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('tab', { name: '記録' }).click();

  await 進める(page, new Date(2027, 0, 1, 9, 0));
  await 分析の期間();
  await expect(page.getByText('開始: 2027/1/1', { exact: true })).toBeVisible();
  await expect(page.getByText('終了: 2027/1/1', { exact: true })).toBeVisible();
  await 書き出しの期間();
  await expect(日付('2027/1/1'), '始めと終わりの両方が元日').toHaveCount(2);
});

test('年度が替わると、分析・出欠・書き出しは新しい月と年度を出す。履歴は記録が入るまで前の年度を見せ、自分で選んだ年度は動かない', async ({
  page,
}) => {
  await お試しに入る(page, new Date(2027, 2, 31, 20, 0));
  const タブ = (名) => page.getByRole('tab', { name: 名 }).click();
  const 見える = (字) => page.getByText(字).locator('visible=true').first();
  const 見て回る = async (年, 月, 年度) => {
    // 4/1 に空の新しい年度を開くと、記録が全部消えたように見えた（2027-01-02 本人「前の年度を開いておく」）
    await タブ('履歴');
    await expect(見える(/^2026年度 \(/)).toBeVisible();
    await expect(見える(/^矢数: /)).toBeVisible();
    await タブ('分析');
    await page.getByText('月ごと', { exact: true }).first().click();
    await expect(見える(new RegExp(`^${年度}年度 ${月}月$`))).toBeVisible();
    await page.getByText('年度', { exact: true }).locator('visible=true').first().click();
    await expect(見える(new RegExp(`^${年度}年度$`))).toBeVisible();
    await タブ('出欠');
    await expect(見える(new RegExp(`^${年}年 ${月}月$`))).toBeVisible();
  };
  await 見て回る(2027, 3, 2026);
  await 進める(page, new Date(2027, 3, 1, 9, 0));
  await 見て回る(2027, 4, 2027);
  await タブ('設定');
  await page.getByText('データをExcel形式で書き出し', { exact: true }).click();
  await expect(page.getByText('2027年度のデータ', { exact: true })).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByText('2027年度のデータ', { exact: true })).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });

  // 最初の記録を保存すると新しい年度に替わる。前の年度を自分で選ぶと、次の年度の記録を保存しても、そのまま
  // （お試しの記録は 1 年分。2025 年度は時刻帯しだいで 1 件も無いので、当てにしない）
  const 年度を選ぶ = async (前, 次) => {
    await 見える(new RegExp(`^${前}年度 \\(`)).click();
    await page
      .getByText(new RegExp(`^${次}年度 \\(`))
      .last()
      .click();
  };
  const 保存する = async (題) => {
    await タブ('記録');
    await page.getByText('人', { exact: true }).first().click();
    await expect(page.locator('[data-testid^="名の欄-射手-"]')).toHaveCount(1);
    await page.getByLabel('終了・保存').click();
    await page.getByText('出欠を確定して次へ', { exact: true }).click();
    await page.getByPlaceholder('大会名・練習名（例: ○○大会）').fill(題);
    await page.getByText('保存', { exact: true }).last().click();
    await タブ('履歴');
  };
  await 保存する('新しい年度の一つ目');
  await expect(見える(/^2027年度 \(/), '記録が入ったのに、新しい年度にならない').toBeVisible();
  await expect(見える(/新しい年度の一つ目/)).toBeVisible();
  await 年度を選ぶ(2027, 2026);
  await 進める(page, new Date(2028, 3, 1, 9, 0));
  await expect(見える(/^2026年度 \(/)).toBeVisible();
  await 保存する('次の年度の一つ目');
  await expect(見える(/^2026年度 \(/), '自分で選んだ年度が動いた').toBeVisible();
  // いちばん新しい年度に戻せば、また動く
  await 年度を選ぶ(2026, 2028);
  await expect(見える(/次の年度の一つ目/)).toBeVisible();
  await 進める(page, new Date(2029, 3, 2, 9, 0));
  await expect(見える(/^2028年度 \(/), '次の 4 月も、記録が入るまで前の年度').toBeVisible();
  await 保存する('その次の年度の一つ目');
  await expect(見える(/^2029年度 \(/)).toBeVisible();
});

test('月が替わってから保存した記録が、履歴を開くとすぐ見える', async ({ page }) => {
  await お試しに入る(page, new Date(2026, 10, 30, 20, 0));
  const 選ばれた月 = () =>
    page
      .locator('[aria-pressed="true"]')
      .filter({ hasText: /^\d+月$/ })
      .locator('visible=true');
  await page.getByRole('tab', { name: '履歴' }).click();
  await expect(選ばれた月()).toHaveText('11月');
  await 進める(page, new Date(2026, 11, 1, 18, 0));

  await page.getByRole('tab', { name: '記録' }).click();
  await page.getByText('人', { exact: true }).first().click();
  await expect(page.locator('[data-testid^="名の欄-射手-"]')).toHaveCount(1);
  await page.getByLabel('終了・保存').click();
  await page.getByText('出欠を確定して次へ', { exact: true }).click();
  await page.getByPlaceholder('大会名・練習名（例: ○○大会）').fill('月初めの検査');
  await page.getByText('保存', { exact: true }).last().click();

  await page.getByRole('tab', { name: '履歴' }).click();
  await expect(選ばれた月()).toHaveText('12月');
  await expect(
    page
      .getByText(/月初めの検査/)
      .locator('visible=true')
      .first()
  ).toBeVisible();
});

test('弓具の記録：日付は今日になり、書きかけを別の人に持ち越さない', async ({ page }) => {
  await お試しに入る(page, new Date(2026, 11, 20, 18, 0));
  const 人を開く = async (番) => {
    await page.getByText('弓具未登録', { exact: true }).nth(番).click();
    await page.getByText('弓具変更履歴を表示・編集', { exact: true }).click();
  };
  const 閉じる = async () => {
    for (const 窓 of ['弓具', 'メンバーの編集']) {
      await page.getByRole('dialog', { name: 窓 }).getByLabel('閉じる').click();
      await expect(page.getByRole('dialog', { name: 窓 })).toHaveCount(0);
    }
  };
  const 内容 = page.getByLabel('弓具の記録の内容', { exact: true });
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await 人を開く(0);
  await expect(page.getByText('2026-12-20', { exact: true })).toBeVisible();
  await 内容.fill('弦を替えた');
  await page.getByLabel('弓力', { exact: true }).fill('14');
  await 閉じる();
  await 進める(page, new Date(2026, 11, 31, 18, 0));

  await 人を開く(1);
  await expect(page.getByText('2026-12-31', { exact: true })).toBeVisible();
  await expect(内容).toHaveValue('');
  await expect(page.getByLabel('弓力', { exact: true })).toHaveValue('');
  // 小数点だけの弓力は、空の行を足さない
  await page.getByLabel('弓力', { exact: true }).fill('.');
  await page.getByText('履歴を追加', { exact: true }).click();
  await expect(page.getByLabel('この弓具の記録を削除')).toHaveCount(0);
  await page.getByLabel('弓力', { exact: true }).fill('１３．');
  await page.getByText('履歴を追加', { exact: true }).click();
  await expect(page.getByLabel('この弓具の記録を削除')).toHaveCount(1);
  await expect(
    page
      .getByText(/^13 ?kg$/)
      .locator('visible=true')
      .first()
  ).toBeVisible();
});

test('出欠：今日の練習日は、記録が入るまで欠席に数えない。日が変われば数える', async ({ page }) => {
  await お試しに入る(page, new Date(2026, 11, 16, 9, 0));
  const 分数 = () => page.getByText(/^\d+\/\d+$/).locator('visible=true');
  await page.getByRole('tab', { name: '出欠' }).click();
  await expect(分数().first()).toBeVisible();
  await expect(分数().first()).not.toHaveText(/\/0$/, { timeout: 60_000 }); // 練習日が届くまで（本物の雲のとき）
  const 前の分母 = Number((await 分数().first().innerText()).split('/')[1]);
  const 練習日にする = async (日) => {
    await page.getByText('練習日設定', { exact: true }).click();
    await page.getByLabel(日, { exact: true }).click();
    await page.getByText('出席統計', { exact: true }).first().click();
  };
  const 分母が = (数) =>
    expect(async () => {
      const 字たち = await 分数().allInnerTexts();
      expect([...new Set(字たち.map((字) => Number(字.split('/')[1])))]).toEqual([数]);
    }).toPass({ timeout: 10_000 });

  // 練習日にしただけでは、誰にも欠席が付かない（前は全員の分母が 1 つ増えた）
  await 練習日にする('12月16日');
  await 分母が(前の分母);
  await 分数().first().click();
  await expect(page.getByRole('dialog').getByText('2026-12-16', { exact: true })).toBeVisible();
  // 新しい日が上。表の上の「来た日・遅刻・早退・欠席」の見出しのうち 3 つの次が、今日の行
  await expect(
    page
      .getByRole('dialog')
      .getByText(/^(出席|遅刻|早退|欠席|予定|記録なし)$/)
      .nth(3)
  ).toHaveText('記録なし');
  await page.getByRole('dialog').getByLabel('閉じる').last().click();

  // 記録を保存すると、今日も数える
  await page.getByRole('tab', { name: '記録' }).click();
  await page.getByText('人', { exact: true }).first().click();
  await page.getByLabel('終了・保存').click();
  await page.getByText('出欠を確定して次へ', { exact: true }).click();
  await page.getByPlaceholder('大会名・練習名（例: ○○大会）').fill('今日の練習');
  await page.getByText('保存', { exact: true }).last().click();
  await page.getByRole('tab', { name: '出欠' }).click();
  await 分母が(前の分母 + 1);

  // 記録の無いまま日が変わった練習日は、今までどおり欠席
  await 進める(page, new Date(2026, 11, 17, 9, 0));
  await 練習日にする('12月17日');
  await 分母が(前の分母 + 1);
  await 進める(page, new Date(2026, 11, 18, 9, 0));
  await 分母が(前の分母 + 2);
});
