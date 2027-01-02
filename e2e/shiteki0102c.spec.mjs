/**
 * ほかの AI の指摘（2027-01-02 の 3 回目）のうち、確かめて直したもの。
 *
 *   npm run e2e:emu -- e2e/shiteki0102c.spec.mjs --project=スマホ --project=iPhone
 */
import { test, expect } from '@playwright/test';
import {
  お試しに入る,
  お試しで管理者モードにする,
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  確かに打つ,
  同意の窓なら同意する,
} from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳, 文書の根, 管理 } from './emu-dantai.mjs';
import { 検証のパスワード, toFields } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

const 店 = (page) =>
  page.evaluate(
    () =>
      JSON.parse(
        globalThis.__弓道の控え?.() ??
          sessionStorage.getItem('お試し:archery-score-storage') ??
          localStorage.getItem('archery-score-storage') ??
          '{}'
      ).state || {}
  );
const 履歴の記録を開く = async (page) => {
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '履歴' }).click();
  await page
    .getByText(/^矢数: /)
    .first()
    .click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '記録の道具' }).click();
};

test('履歴を直している途中のリセットは取り消せて、空のままでは保存できない', async ({ page }) => {
  await 履歴の記録を開く(page);
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible();
  const 人数 = async () => (await 店(page)).archers?.length;
  const 前 = await 人数();
  expect(前).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'リセット', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'すべての記録をリセット' })
    .getByText('リセット', { exact: true })
    .click();
  await expect.poll(人数).toBe(0);
  await page.getByText('保存して戻る', { exact: true }).first().click();
  await expect(page.getByText(/記録表が空です/)).toBeVisible();
  await page.getByTestId('アプリの窓').getByRole('button').first().click();
  await page.getByRole('button', { name: /^取り消/ }).click();
  await expect.poll(人数).toBe(前);
});

test('記録の情報を変える：空白・読点で区切ったタグは、別々のタグになる', async ({ page }) => {
  await 履歴の記録を開く(page);
  await page.getByRole('button', { name: '記録の情報を変える' }).click();
  const 窓 = page.getByRole('dialog', { name: '記録の情報を変える' });
  await 確かに打つ(窓.getByLabel('タグを追加'), '区切甲 区切乙、区切丙');
  await 窓.getByText('追加', { exact: true }).click();
  for (const 名 of ['区切甲', '区切乙', '区切丙'])
    await expect(窓.getByText(名, { exact: true })).toBeVisible();
});

test('途中交代：代わるところを選ばずに人を押すと、選ぶよう言う', async ({ page }) => {
  await 履歴の記録を開く(page);
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await page.locator('[data-testid^="名の欄-射手-"]').first().click();
  await page.getByText('途中交代', { exact: true }).click();
  const 窓 = page.getByRole('dialog', { name: '途中交代の設定' });
  await 窓
    .getByText(/^(男子|女子)$/)
    .first()
    .click();
  await expect(page.getByText('先に、上で交代するところを選んでください')).toBeVisible();
});

test('弓具：空のまま「履歴を追加」を押すと、入れるものを言う', async ({ page }) => {
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await page.getByText('佐藤 湊', { exact: true }).first().click();
  await page.getByText(/弓具変更履歴を/).click();
  await page.getByText('履歴を追加', { exact: true }).filter({ visible: true }).click();
  await expect(page.getByText('弓力か内容を入力してください')).toBeVisible();
});

test('書き出しの確かめに、キーワードとメンバーの絞り込みも出る', async ({ page }) => {
  await お試しに入る(page, '大学');
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByText('データをExcel形式で書き出し', { exact: true }).click();
  await page.getByText('詳細な条件で絞り込む...', { exact: true }).click();
  await 確かに打つ(page.getByLabel('キーワードで絞り込み'), '合宿');
  await 確かに打つ(page.getByLabel('メンバー名で絞り込み'), '佐藤');
  await page
    .getByRole('dialog')
    .getByText(/^(書き出す内容を確認|この条件で|次へ|確認)/)
    .last()
    .click();
  await expect(page.getByText(/・キーワード：合宿・メンバー：佐藤/)).toBeVisible();
});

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
  await 同意の窓なら同意する(page);
}
const 頭 = { 'access-control-allow-origin': '*' };

test('AI：無い名前の道具が混じっても、返事の数をそろえて答えまで進む', async ({ page }) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(120_000);
  const 送られた = [];
  const 流す = (部品) => ({
    headers: { ...頭, 'content-type': 'text/event-stream' },
    body: `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: 部品 }, finishReason: 'STOP' }] })}\n\n`,
  });
  await page.route('**/v1beta/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    送られた.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill(
      送られた.length === 1
        ? 流す([
            { functionCall: { name: 'listMembers', args: {} } },
            { functionCall: { name: 'listMember', args: {} } },
          ])
        : 流す([{ text: '1人います。' }])
    );
  });
  await 新しい団体で入る(page, 'aidougu', {
    'members/m1': { id: 'm1', name: '道具太郎', gender: '男子', grade: 1, isActive: true },
  });
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByTestId('AIを開く').click();
  await 確かに打つ(page.getByLabel('AIへの質問'), 'メンバーは何人？');
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText('1人います。')).toBeVisible({ timeout: 30_000 });
  const 返事 = 送られた[1].contents.at(-1).parts.map((一つ) => 一つ.functionResponse);
  expect(返事.map((一つ) => 一つ.name)).toEqual(['listMembers', 'listMember']);
  expect(返事[1].response.success).toBe(false);
});

test('名簿の読み取り：1 日の上限と端末の確かめの断りを、その通りに言う', async ({ page }) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(120_000);
  let 断り;
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\//, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 断り[0],
          headers: { ...頭, 'content-type': 'application/json' },
          body: JSON.stringify({ error: 断り[1] }),
        })
      : route.fallback()
  );
  await 新しい団体で入る(page, 'meibokoto');
  await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click({ timeout: 30_000 });
  await page.getByTestId('名簿の欄').fill('1年\n山田 太郎 男');
  for (const [番号, 訳, 文] of [
    [429, 'quota GenerateRequestsPerDayPerProjectPerModel', /夕方/],
    [401, 'この端末の確かめに失敗しました', /端末を確認できませんでした/],
    [429, '呼びすぎです', /しばらく待って/],
  ]) {
    断り = [番号, 訳];
    await page.getByTestId('名簿を読み取る').click();
    await expect(page.getByTestId('名簿の誤り')).toHaveText(文, { timeout: 30_000 });
  }
});
