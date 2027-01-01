/**
 * 消す前の確かめと、押しても何も起きない・真っ白になる所（2026-12-31。ほかの AI の指摘から直した分）。
 *
 *   npm run e2e:emu -- e2e/kesuMae.spec.mjs --project=スマホ --project=iPhone
 *
 * お試しモード（アカウントなし）で見る。雲には書かない
 */
import { test, expect } from '@playwright/test';
import { 確かに打つ, お試しに入る, お試しで管理者モードにする } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 15_000 });

test.beforeEach(async ({ page }) => {
  await お試しに入る(page, '高校');
});

const タブ = (page, 名) => page.getByRole('tab', { name: 名 }).click();
const 確かめの窓 = (page) => page.getByTestId('アプリの窓');

/** 記録画面に 1 人足して、1 射目に○を付ける（矢所の窓は閉じる） */
async function 一射入れる(page) {
  await page.getByText('人', { exact: true }).first().click();
  const ます = page.locator('[data-testid^="ます-"]').first();
  await ます.click();
  await page.getByText('完了', { exact: true }).click();
  await expect(page.getByText('矢所の記録 (1射目)')).toHaveCount(0);
  return ます;
}

/** 管理者モードにして、いちばん新しい記録の詳細を開く */
async function 記録の詳細を開く(page) {
  await お試しで管理者モードにする(page);
  await タブ(page, '履歴');
  await page
    .getByText(/^\d{4}\/\d{1,2}\/\d{1,2}/)
    .first()
    .click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
}

async function 情報の窓を開く(page) {
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録の情報を変える' }).click();
  await expect(page.getByLabel('タグを追加')).toBeVisible();
  // 窓が開ききる（0.3 秒）までは、端末の戻るを受けない
  await page.waitForTimeout(500);
}

test('記録の情報：何も変えていなければ × でそのまま閉じ、変えていれば捨ててよいかを聞く', async ({
  page,
}) => {
  await 記録の詳細を開く(page);
  const 欄 = page.getByLabel('タグを追加');
  const 題 = page.getByLabel('大会名・練習名');
  const 閉じる = () => page.getByRole('button', { name: '閉じる', exact: true }).last().click();
  await 情報の窓を開く(page);
  await 閉じる();
  await expect(欄).toHaveCount(0);
  await expect(確かめの窓(page)).toHaveCount(0);

  await 情報の窓を開く(page);
  const 元の題 = await 題.inputValue();
  await 確かに打つ(題, '書きかけの題');
  await 閉じる();
  await expect(確かめの窓(page)).toContainText('変えた内容を捨てますか？');
  await 確かめの窓(page).getByText('続ける', { exact: true }).click();
  await expect(題).toHaveValue('書きかけの題');
  // 端末の戻るでも聞く。捨てれば、記録は元のまま
  await page.waitForTimeout(500);
  await page.goBack();
  await 確かめの窓(page).getByText('捨てて閉じる', { exact: true }).click();
  await expect(欄).toHaveCount(0);
  await 情報の窓を開く(page);
  await expect(題).toHaveValue(元の題);
});

test('履歴の射手の削除は、確かめてから。やめれば残り、消せば列が 1 つ減る', async ({ page }) => {
  await 記録の詳細を開く(page);
  const 名の欄 = page.getByRole('button', { name: /\d+射中\d+的中$/ });
  await expect(名の欄.nth(2)).toBeVisible();
  const 前 = await 名の欄.count();
  const 名 = await 名の欄.nth(2).getAttribute('aria-label');
  const 消そうとする = async () => {
    await 名の欄.nth(2).click();
    await page.getByText('削除', { exact: true }).last().click();
    await expect(確かめの窓(page)).toContainText('を削除しますか？');
    await expect(確かめの窓(page)).toContainText('○×ごと消えます');
  };
  await 消そうとする();
  await 確かめの窓(page).getByText('キャンセル', { exact: true }).click();
  await expect(名の欄).toHaveCount(前);
  await 消そうとする();
  await 確かめの窓(page).getByText('削除する', { exact: true }).click();
  await expect(名の欄).toHaveCount(前 - 1);
  await expect(page.getByRole('button', { name: 名, exact: true })).toHaveCount(0);
});

test('履歴の詳細を横に並べているときは、足す所の言葉が「下に」になる', async ({ page }) => {
  await 記録の詳細を開く(page);
  const 名の欄 = page.getByRole('button', { name: /\d+射中\d+的中$/ });
  await 名の欄.nth(2).click();
  await expect(page.getByText('左に射手を追加', { exact: true })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: /^横へ/ }).click();
  await 名の欄.nth(2).click();
  await expect(page.getByText('下に射手を追加', { exact: true })).toBeVisible();
});

test('記録の情報：打ったまま「追加」を押していないタグも保存され、次に開いた窓には残らない', async ({
  page,
}) => {
  await 記録の詳細を開く(page);
  const 開く = () => 情報の窓を開く(page);
  await 開く();
  await 確かに打つ(page.getByLabel('タグを追加'), '打ちかけ');
  await page.getByText('変更を保存', { exact: true }).click();
  await 開く();
  await expect(page.getByLabel('タグを追加')).toHaveValue('');
  await expect(page.getByText(/^#?打ちかけ$/)).toBeVisible();
});

test('分析：検索で 0 人なら「いません」と出る。比較した相手は、外側を押して閉じたら次の人に残らない', async ({
  page,
}) => {
  await タブ(page, '分析');
  const 検索 = page.getByLabel('メンバー名で検索');
  await 確かに打つ(検索, '居ない人の名前');
  await expect(page.getByText('条件に一致するメンバーがいません', { exact: true })).toBeVisible();
  await 検索.press('ControlOrMeta+a');
  await 検索.press('Backspace');
  const 率 = page.getByText(/^\d+\.\d%$/);
  await 率.first().click();
  await page.getByText('他のメンバーと比較', { exact: true }).click();
  await page.getByText('佐藤 拓海', { exact: true }).last().click();
  await page.getByText('完了', { exact: true }).click();
  await expect(page.getByText('比較をすべて解除', { exact: true })).toBeVisible();
  // 組み合わせの名前の書きかけも残らない（12/31）
  await 確かに打つ(page.getByLabel('組み合わせの名前'), '書きかけ');
  await page.mouse.click(5, 5);
  await expect(page.getByText('他のメンバーと比較', { exact: true })).toHaveCount(0);
  await 率.nth(1).click();
  await expect(page.getByText('他のメンバーと比較', { exact: true })).toBeVisible();
  await expect(page.getByText('比較をすべて解除', { exact: true })).toHaveCount(0);
  await page.getByText('他のメンバーと比較', { exact: true }).click();
  await page.getByText('佐藤 拓海', { exact: true }).last().click();
  await page.getByText('完了', { exact: true }).click();
  await expect(page.getByLabel('組み合わせの名前')).toHaveValue('');
});

test('分析：比べる相手を選ぶ欄は、図の点から記録へ移ったあと、次の人に残らない', async ({ page }) => {
  await タブ(page, '分析');
  const 率 = page.getByText(/^\d+\.\d%$/);
  await 率.first().click();
  const 窓 = page.getByRole('dialog', { name: /の分析詳細$/ });
  const 選ぶ欄 = page.getByText('比較するメンバーを選択', { exact: true });
  await 窓.getByText('他のメンバーと比較', { exact: true }).click();
  await expect(選ぶ欄).toBeVisible();
  // 点の丸から外れた所（図の下のほう）を押しても、その点が選べる（2027-01-02）
  const 点 = 窓.getByTestId('推移の点-0');
  await 点.click({ position: { x: 4, y: 100 } });
  await expect(窓.getByText(/ の詳細$/)).toBeVisible();
  await 窓.getByTestId('的中率の推移の図').press('ArrowRight');
  await expect(窓.getByText(/ の詳細$/)).toBeVisible();
  await 窓
    .getByText(/^[\d/]+ .+/)
    .last()
    .click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
  // 上のタブで戻る（端末の「戻る」だと、直す前でも欄が閉じる）
  await タブ(page, '分析');
  await 率.nth(1).click();
  await expect(窓.getByText('他のメンバーと比較', { exact: true })).toBeVisible();
  await expect(選ぶ欄).toHaveCount(0);
});

test('射手を選ぶ窓：探した字は、次の列に残らない', async ({ page }) => {
  await タブ(page, '記録');
  const 名の欄 = page.locator('[data-testid^="名の欄-射手-"]');
  const 前 = await 名の欄.count();
  for (let 番 = 1; 番 <= 2; 番++) {
    await page.getByText('人', { exact: true }).first().click();
    await expect(名の欄).toHaveCount(前 + 番);
  }
  const 検索 = page.getByRole('dialog').getByPlaceholder(/検索/);
  await 名の欄.nth(前).click();
  await 確かに打つ(検索, '佐藤 拓');
  await page.getByRole('dialog').getByText('佐藤 拓海', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await 名の欄.nth(前 + 1).click();
  await expect(検索).toHaveValue('');
});

test('弓具の記録の削除は、確かめてから', async ({ page }) => {
  await タブ(page, 'メンバー');
  await page.getByText('弓具未登録', { exact: true }).first().click();
  await page.getByText('弓具変更履歴を表示・編集', { exact: true }).click();
  await 確かに打つ(page.getByPlaceholder('弓力'), '12');
  await 確かに打つ(page.getByPlaceholder(/^内容/), '弦を替えた');
  await page.getByText('履歴を追加', { exact: true }).click();
  const ゴミ箱 = page.getByRole('button', { name: 'この弓具の記録を削除' });
  await expect(ゴミ箱.first()).toBeVisible();
  const 前 = await ゴミ箱.count();
  await ゴミ箱.first().click();
  await 確かめの窓(page).getByText('キャンセル', { exact: true }).click();
  await expect(ゴミ箱).toHaveCount(前);
  await ゴミ箱.first().click();
  await 確かめの窓(page).getByText('削除する', { exact: true }).click();
  await expect(ゴミ箱).toHaveCount(前 - 1);
});

test('立のロックを掛けたマスを押すと、開け方を知らせる', async ({ page }) => {
  const ます = await 一射入れる(page);
  await page.getByText('計', { exact: true }).last().click();
  await page.getByRole('button', { name: '1立目のロックをかける' }).first().click();
  await ます.click();
  await expect(page.getByText('この立ちはロックされています。赤い鍵で解除できます')).toBeVisible();
});

test('保存の窓：「統計の除外確認」で端末の戻るを押すと、前の段へ戻る', async ({ page }) => {
  await 一射入れる(page);
  await page.getByText('終了・保存', { exact: true }).click();
  await page.getByText('出欠を確定して次へ', { exact: true }).click();
  await page.getByText('統計に含めないで保存', { exact: true }).click();
  await expect(page.getByText('統計の除外確認', { exact: true })).toBeVisible();
  // 窓が開ききる（0.3 秒）までは、端末の戻るを受けない
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.getByText('練習記録の保存', { exact: true })).toBeVisible();
});

test('メンバーを 1 人ずつ足すとき、同じ名前の人がいれば確かめる', async ({ page }) => {
  await タブ(page, 'メンバー');
  await page.getByLabel('メンバーを追加').click();
  const 名 = page.getByPlaceholder('例: 山田 太郎');
  await 確かに打つ(名, '佐藤　拓海');
  await page.getByText('保存する', { exact: true }).click();
  await expect(確かめの窓(page)).toContainText('同じ名前のメンバーがいます');
  await 確かめの窓(page).getByText('キャンセル', { exact: true }).click();
  await expect(名).toHaveValue('佐藤　拓海');
  await 確かに打つ(名, '新入 一郎');
  await page.getByText('保存する', { exact: true }).click();
  await expect(名).toHaveCount(0);
});

test('AI の会話の消去は、確かめてから。まだ何も話していなければ聞かない', async ({ page }) => {
  test.setTimeout(150_000);
  await タブ(page, '設定');
  await page.getByRole('button', { name: 'AIアシスタントを開く' }).click();
  const 窓 = page.getByRole('dialog', { name: 'AIアシスタント' });
  const 消す = 窓.getByRole('button', { name: '会話履歴を消去' });
  await 消す.click();
  await expect(確かめの窓(page)).toHaveCount(0);
  await 確かに打つ(窓.getByPlaceholder('メッセージを入力...'), '射法八節とは');
  await page.getByTestId('AIに送る').click();
  await expect(窓.getByPlaceholder('メッセージを入力...')).toHaveValue('');
  const 送った文 = 窓.getByText('射法八節とは', { exact: true });
  await expect(送った文).toBeVisible();
  // 答えを待っている間は押せない。AI が混んでいると、中継は 60 秒で「混み合っています」を返す
  await expect(消す).toBeEnabled({ timeout: 80_000 });
  await 消す.click();
  await 確かめの窓(page).getByText('キャンセル', { exact: true }).click();
  await expect(送った文).toBeVisible();
  await 消す.click();
  await expect(確かめの窓(page)).toContainText('元に戻せません');
  await 確かめの窓(page).getByText('消去', { exact: true }).click();
  await expect(送った文).toHaveCount(0);
});

test('履歴の検索：× で一度に消せて、0 件なら「当てはまる記録がありません」と出る', async ({ page }) => {
  await タブ(page, '履歴');
  const 検索 = page.getByLabel('記録を検索');
  const 消す = page.getByRole('button', { name: '検索の文を消す' });
  await expect(消す).toHaveCount(0);
  await 確かに打つ(検索, 'ありえない文字');
  await expect(page.getByText('当てはまる記録がありません', { exact: true })).toBeVisible();
  await 消す.click();
  await expect(検索).toHaveValue('');
  await expect(消す).toHaveCount(0);
  await expect(page.getByText(/^矢数: /).first()).toBeVisible();
});

test('ゴミ箱：戻した・完全に消したあとに、件数を知らせる', async ({ page }) => {
  await 記録の詳細を開く(page);
  const 帯 = page.getByTestId('アプリの帯');
  // 2 件をゴミ箱へ
  for (let 番 = 0; 番 < 2; 番++) {
    if (番)
      await page
        .getByText(/^\d{4}\/\d{1,2}\/\d{1,2}/)
        .first()
        .click();
    await page.getByRole('button', { name: 'この記録を削除' }).click();
    await page.getByRole('dialog').getByText('移動する', { exact: true }).click();
    await expect(page.getByText('記録詳細', { exact: true })).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'ゴミ箱を開く' }).click();
  const 窓 = page.getByRole('dialog', { name: 'ゴミ箱' });
  await 窓.getByText('復元', { exact: true }).first().click();
  await expect(帯).toHaveText('1件の記録を戻しました');
  await 窓.getByText('すべて削除', { exact: true }).click();
  await 確かめの窓(page).getByText('空にする', { exact: true }).click();
  await expect(帯).toHaveText('1件の記録を完全に削除しました');
});

test('メンバーの検索：卒業した人だけが当たったら、欄を開いて見せる', async ({ page }) => {
  await タブ(page, 'メンバー');
  const 一覧 = page.getByTestId('メンバーの一覧');
  await 一覧.getByText('佐藤 拓海', { exact: true }).first().click();
  await page.getByRole('radio', { name: '卒業', exact: true }).click();
  await page.getByText('保存する', { exact: true }).click();
  await expect(page.getByText('保存する', { exact: true })).toHaveCount(0);
  const 欄 = page.getByRole('button', { name: /卒業生を表示/ });
  const 名 = 一覧.getByText('佐藤 拓海', { exact: true });
  // 名だけだと、同じ名の現役の人も当たる
  await 確かに打つ(page.getByLabel('メンバーを検索'), '佐藤 拓海');
  await expect(名).toBeVisible();
  // 閉じられて、検索をやめたら、ふだんの閉じた形に戻る
  await 欄.click();
  await expect(名).toHaveCount(0);
  await 欄.click();
  await expect(名).toBeVisible();
  await page.getByRole('button', { name: '絞り込みを解除' }).click();
  await expect(名).toHaveCount(0);
});

// 2027-01-02：記録の道具を端末の戻るで閉じると、下の記録詳細の印まで消え、もう一度戻っても何も起きなかった（その次でタブが替わった）
test('記録詳細で記録の道具を開いて、戻るを 2 回：窓、記録詳細の順に 1 つずつ閉じる', async ({ page }) => {
  await 記録の詳細を開く(page);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '記録の道具' }).click();
  const 道具 = page.getByRole('button', { name: '記録の情報を変える' });
  await expect(道具).toBeVisible();
  await page.waitForTimeout(500);
  await page.evaluate(() => window.history.back());
  await expect(道具).toBeHidden();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await page.evaluate(() => window.history.back());
  await expect(page.getByText('記録詳細', { exact: true }), '2 回目の戻るで記録詳細が閉じない').toBeHidden();
  await expect(page.getByText('過去の記録表', { exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname).toContain('history');
});
