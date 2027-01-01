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

const ログアウトする = async (page) => {
  await page.getByRole('tab', { name: '設定' }).click();
  const ボタン = page.getByText('ログアウト', { exact: true });
  await expect(ボタン.first()).toBeVisible({ timeout: 15_000 });
  await ボタン.first().click();
  // 窓の題とボタンが同じ字なので、最後（窓のボタン）を押す
  await ボタン.last().click();
};
const ログイン画面 = (page) => page.getByPlaceholder(/123456/);

// 前は、もう片方のタブが前の団体のまま動き、端末の控えを書き戻した（ログアウトで残した送れていない記録まで消えた。12/31）
test('片方のタブでログアウトすると、もう片方もログイン画面になり、開き直しても入り直しの窓は出ない', async ({
  page: 甲,
  context,
}) => {
  test.setTimeout(120_000);
  await 開く(甲);
  const 乙 = await context.newPage();
  await 開く(乙);
  await ログアウトする(甲);
  await expect(ログイン画面(乙), 'もう片方がログアウトしない').toBeVisible({ timeout: 20_000 });
  await expect(ログイン画面(甲)).toBeVisible({ timeout: 30_000 });
  await expect(乙.getByTestId('入り直しの窓')).toHaveCount(0);
  expect((await 控え(乙)).activeGroupId ?? null).toBeNull();
  await 乙.reload();
  await expect(ログイン画面(乙)).toBeVisible({ timeout: 60_000 });
  await expect(乙.getByTestId('入り直しの窓')).toHaveCount(0);
  // 乙で入り直しても、ログイン画面のままの甲が乙の控えを空にしない
  await 団体で入る(乙, 団体, 検証のパスワード());
  await expect(乙.getByText('終了・保存', { exact: true })).toBeVisible({ timeout: 30_000 });
  await 乙.evaluate(() => globalThis.__弓道の控えを書く());
  await 甲.evaluate(() => globalThis.__弓道の控えを書く());
  await 甲.close();
  expect((await 控え(乙)).activeGroupId ?? null).not.toBeNull();
});

test('保存していない○×があるタブは、もう片方でログアウトしても○×を消さず、入り直しの窓を出す', async ({
  page: 甲,
  context,
}) => {
  test.setTimeout(120_000);
  await 開く(甲);
  const 乙 = await context.newPage();
  await 開く(乙);
  await 乙.locator('[aria-label="人（射手を追加）"]').first().click();
  await expect(名の欄(乙)).toHaveCount(1);
  const ます = 乙.locator('[data-testid^="ます-"]').first();
  await ます.click();
  await expect(ます).toContainText('○');
  // 甲の記録画面は空（2 つのタブの記録表は別々）なので、ログアウトの窓に「消えます」は出ない
  await ログアウトする(甲);
  await expect(乙.getByTestId('入り直しの窓'), '入り直しの窓が出ない').toBeVisible({ timeout: 20_000 });
  await expect(ログイン画面(甲)).toBeVisible({ timeout: 30_000 });
  await 乙.getByTestId('入り直しの入力').fill(検証のパスワード());
  await 乙.getByText('ログインし直す', { exact: true }).click();
  await expect(乙.getByTestId('入り直しの窓')).toHaveCount(0, { timeout: 30_000 });
  await expect(名の欄(乙)).toHaveCount(1);
  await expect(ます).toContainText('○');
});

// 開いた直後は、登録メールアドレスの確認を雲に聞いている（App.js）。その答えがもう片方のログアウトのあとに届くと、
// 前は出したばかりの入り直しの窓を下ろし、ログアウトしたはずの団体のまま使えていた（2027-01-01）
test('もう片方のログアウトで出た入り直しの窓は、開いた直後の確認の答えが遅れて届いても消えない', async ({
  page: 甲,
  context,
}) => {
  test.setTimeout(120_000);
  await 開く(甲);
  const 乙 = await context.newPage();
  await 開く(乙);
  await 乙.locator('[aria-label="人（射手を追加）"]').first().click();
  await 乙.locator('[data-testid^="ます-"]').first().click();
  await 乙.evaluate(() => globalThis.__弓道の控えを書く());
  // 確認は、証を取り直して見る（src/mailKakunin.js）。その答えを止めておく
  let [数, 放す] = [0, () => {}];
  const 放した = new Promise((済み) => (放す = 済み));
  await 乙.route(/securetoken\.googleapis\.com/, async (道) => {
    数 += 1;
    const 答え = await 道.fetch();
    await 放した;
    await 道.fulfill({ response: 答え });
  });
  await 乙.reload();
  await 画面が出るまで待つ(乙);
  await expect.poll(() => 数, { timeout: 30_000, message: '確認の問い合わせが出ない' }).toBeGreaterThan(0);
  await expect(名の欄(乙)).toHaveCount(1);
  await ログアウトする(甲);
  await expect(乙.getByTestId('入り直しの窓'), '入り直しの窓が出ない').toBeVisible({ timeout: 20_000 });
  放す();
  await 乙.waitForTimeout(4_000);
  await expect(乙.getByTestId('入り直しの窓'), '入り直しの窓が消えた').toBeVisible();
});
