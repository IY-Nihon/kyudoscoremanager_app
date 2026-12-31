/**
 * 同じブラウザでタブを 2 つ開いて使う（2026-12-31。src/hikaeNoTab.js）。
 *
 * 端末の控え（localStorage）は 1 つをタブどうしで分け合う。前は、開いたままの古いタブが何か 1 つ変わるたびに
 * （5 分ごとの同期でも）自分の記録表ごと控えを書き、新しいタブで付けている途中の記録表が、読み込み直すと消えた。
 *
 * 保存はしないので、記録には書き込まない（ほかの検査と並べて流せる）
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

const 団体 = '100001';
test.use({ storageState: 'e2e/.auth/100001.json' });

const 開く = async (page) => {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
};
const 名の欄 = (page) => page.locator('[data-testid^="名の欄-射手-"]');
/** 端末に書かれた控え（待っている写しは見ない。もう 1 つのタブが読むのはこちら） */
const 控え = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('archery-score-storage') || '{}').state || {});

test('開いたままの古いタブが控えを書いても、新しいタブで付けている記録表は、読み込み直しても残る', async ({
  page: 古い,
  context,
}) => {
  test.setTimeout(120_000);
  await 開く(古い);
  const 新しい = await context.newPage();
  await 開く(新しい);
  for (let i = 1; i <= 2; i++) {
    await 新しい.locator('[aria-label="人（射手を追加）"]').first().click();
    await expect(名の欄(新しい)).toHaveCount(i);
  }
  await expect.poll(async () => (await 控え(新しい)).archers?.length, { timeout: 15_000 }).toBe(2);

  // 古いタブで、記録表と関わりの無いもの（表示の大きさ）を変える。控えが古いタブから書かれる
  // 前の大きさは、古いタブの画面から読む。控えは新しいタブが書いた値のことがあり、はじめの大きさは開いたときの画面の高さで
  // 決まるので、2 つのタブで 1 段違うと、縮めた値がたまたま控えと同じになって落ちた（12/31、GitHub の iPhone）
  const 大きさのボタン = 古い.getByText('表示', { exact: true }).locator('..');
  const 出ている大きさ = async () => Number((await 大きさのボタン.textContent()).match(/(\d+)%/)[1]);
  const 前の大きさ = await 出ている大きさ();
  await 大きさのボタン.click();
  await 古い.getByRole('button', { name: '表示を小さくする' }).click();
  await expect.poll(出ている大きさ).toBe(前の大きさ - 5);
  await 古い.evaluate(() => globalThis.__弓道の控えを書く());
  await expect
    .poll(async () => Math.round((await 控え(古い)).viewScale * 100), { timeout: 15_000 })
    .toBe(前の大きさ - 5);

  expect((await 控え(新しい)).archers?.length, '控えの記録表が、古いタブの空の記録表になった').toBe(2);
  await 新しい.reload();
  await 画面が出るまで待つ(新しい);
  await expect(名の欄(新しい)).toHaveCount(2);
  // 古いタブの画面は変えない
  await expect(名の欄(古い)).toHaveCount(0);
});
