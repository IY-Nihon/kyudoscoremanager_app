/**
 * 運営者が止めたログイン（2026-12-24）。団体アカウントは口座そのものが止まり（auth/user-disabled）、
 * メンバーは中継（POST /kojin）が「止めている」と返す。どちらも、わけと連絡先を日本語で出す
 * （前は、団体は英語の文、メンバーは「団体IDまたは個人IDが正しくありません」が出た）。
 * 団体ごと止めたときは、帳面に印（stopped）も付く。開いたままの端末は、口座を止めても最長 1 時間使えるので、
 * 決まり（firestore.rules）が断り、アプリは印を見てすぐログインの画面へ戻る。
 *
 *   npm run e2e:emu -- e2e/tomerareta.spec.mjs
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  個人で入る,
  窓の履歴が消えるまで待つ,
  残った端末を閉じる,
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 管理, 文書の根 } from './emu-dantai.mjs';

test.afterEach(({ browser, page }) => 残った端末を閉じる(browser, page));

test.skip(process.env.FB_EMULATOR !== '1', '毎回団体を作るので、手元のエミュレーターだけで流す');
test.use({ storageState: { cookies: [], origins: [] } });

const 止められている =
  /このログインは止められています。心当たりがないときは、運営者（.+@.+）へ団体IDを添えてお知らせください/;
const 知らせ = (page) => page.getByTestId('アプリの帯').or(page.getByTestId('アプリの窓'));

/** その団体の登録メールアドレス */
const メールを引く = async (団体) =>
  (await (await fetch(`${文書の根}/group_accounts/${団体}`, { headers: 管理 })).json()).fields.email
    .stringValue;
/** その団体の口座を止める・戻す */
async function 口座を止める(団体, 止める = true) {
  const 口座 = 'https://identitytoolkit.googleapis.com/v1/projects/kyudoscoremanager-stg/accounts';
  const 頼む = async (動き, 体) =>
    (await fetch(`${口座}:${動き}`, { method: 'POST', headers: 管理, body: JSON.stringify(体) })).json();
  const { users } = await 頼む('lookup', { email: [await メールを引く(団体)] });
  await 頼む('update', { localId: users[0].localId, disableUser: 止める });
}
/** 帳面の印も（運営者が団体ごと止める・戻すときと同じ形。外すときは欄ごと） */
async function 団体を止める(団体, 止める = true) {
  const r = await fetch(`${文書の根}/group_accounts/${団体}?updateMask.fieldPaths=stopped`, {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({ fields: 止める ? { stopped: { booleanValue: true } } : {} }),
  });
  if (!r.ok) throw new Error(`帳面に印を付けられない（${r.status}）`);
  await 口座を止める(団体, 止める);
}
/** 開いたままの端末。画面に触らずに待つと、わけを言ってログインの画面へ戻る */
async function すぐ戻ったか(page) {
  const 窓 = page.getByTestId('アプリの窓');
  await expect(窓).toContainText('ログインが止められました', { timeout: 30_000 });
  await expect(窓).toContainText(止められている);
  await 窓.getByText('OK', { exact: true }).click();
  await expect(page.getByPlaceholder(/123456/)).toBeVisible();
  await expect(page.getByText('ログインし直してください')).toHaveCount(0);
  await 窓の履歴が消えるまで待つ(page);
}
const 開く = async (page) => {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
};

test('団体：使っているあいだに止められたら、入り直しの窓で。ログインの画面でも', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('tome');
  await 開く(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await expect(page.getByText('設定', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await 口座を止める(団体);

  await page.reload();
  await expect(page.getByText('ログインし直してください')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('入り直しの入力').fill(検証のパスワード());
  await page.getByText('ログインし直す', { exact: true }).click();
  await expect(page.getByTestId('入り直しの窓').getByText(止められている)).toBeVisible({ timeout: 30_000 });

  const ほかの端末 = await (await browser.newContext()).newPage();
  await 開く(ほかの端末);
  await ほかの端末.getByPlaceholder(/123456/).fill(団体);
  await ほかの端末.locator('input[type="password"]').first().fill(検証のパスワード());
  await ほかの端末.getByText('ログイン', { exact: true }).click();
  await expect(知らせ(ほかの端末)).toContainText(止められている, { timeout: 30_000 });
  await ほかの端末.context().close();
});

test('団体：開いたままの端末も、すぐログインの画面へ戻る。戻せば、同じパスワードで入れる', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('tome');
  await 開く(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await expect(page.getByText('設定', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await 団体を止める(団体);
  await すぐ戻ったか(page);

  // 開き直しても、入り直しの窓や記録は出ない
  await page.reload();
  await 入り口が決まるまで待つ(page);
  for (const 字 of [団体, await メールを引く(団体)]) {
    await page.getByPlaceholder(/123456/).fill(字);
    await page.locator('input[type="password"]').first().fill(検証のパスワード());
    await page.getByText('ログイン', { exact: true }).click();
    await expect(知らせ(page)).toContainText(止められている, { timeout: 30_000 });
    const OK = page.getByText('OK', { exact: true });
    if (await OK.isVisible()) await OK.click();
    await expect(知らせ(page)).toHaveCount(0, { timeout: 20_000 });
    await 窓の履歴が消えるまで待つ(page);
  }

  await 団体を止める(団体, false);
  await page.reload();
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await expect(page.getByText('設定', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
});

test('メンバー：団体ごと止められたら、開いたままの端末も、すぐログインの画面へ戻る', async ({ page }) => {
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('tome');
  const [人, 個人ID] = ['mem-tome', 'TMRA22'];
  const 置く = async (道, 欄) => {
    const r = await fetch(`${文書の根}/${道}`, {
      method: 'PATCH',
      headers: 管理,
      body: JSON.stringify({ fields: 欄 }),
    });
    if (!r.ok) throw new Error(`${道} ${r.status}`);
  };
  await 置く(`groups/${団体}/members/${人}`, {
    id: { stringValue: 人 },
    name: { stringValue: '見本 太郎' },
    gender: { stringValue: '男子' },
    grade: { integerValue: '2' },
  });
  await 置く(`groups/${団体}/member_lookup/${個人ID}`, {
    memberId: { stringValue: 人 },
    形: { integerValue: '2' },
  });
  await 開く(page);
  expect(await 個人で入る(page, 団体, 個人ID)).toBeNull();
  await expect(page.getByText('設定', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await 団体を止める(団体);
  await すぐ戻ったか(page);
});

test('メンバー：中継が「止めている」と返したら、わけを言ってログインの画面のまま', async ({ page }) => {
  await page.route('**/kojin', (道) =>
    道.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
      body: JSON.stringify({ 結果: '止めている' }),
    })
  );
  await 開く(page);
  await page.getByText('個人', { exact: true }).click();
  await page.getByPlaceholder(/123456/).fill('100001');
  await page.getByPlaceholder('例: K7MP3X').fill('ABCDEF');
  await page.getByText('ログイン', { exact: true }).click();
  await expect(知らせ(page)).toContainText(止められている, { timeout: 30_000 });
  await expect(page.getByPlaceholder('例: K7MP3X')).toBeVisible();
});
