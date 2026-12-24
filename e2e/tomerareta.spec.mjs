/**
 * 運営者が止めたログイン（2026-12-24）。団体アカウントは口座そのものが止まり（auth/user-disabled）、
 * メンバーは中継（POST /kojin）が「止めている」と返す。どちらも、わけと連絡先を日本語で出す
 * （前は、団体は英語の文、メンバーは「団体IDまたは個人IDが正しくありません」が出た）。
 *
 *   npm run e2e:emu -- e2e/tomerareta.spec.mjs
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 管理, 文書の根 } from './emu-dantai.mjs';

test.skip(process.env.FB_EMULATOR !== '1', '毎回団体を作るので、手元のエミュレーターだけで流す');
test.use({ storageState: { cookies: [], origins: [] } });

const 止められている = /このログインは止められています。心当たりがないときは、運営者（.+@.+）へ団体IDを添えてお知らせください/;
const 知らせ = (page) => page.getByTestId('アプリの帯').or(page.getByTestId('アプリの窓'));

/** その団体の口座を止める */
async function 口座を止める(団体) {
  const 帳面 = await (await fetch(`${文書の根}/group_accounts/${団体}`, { headers: 管理 })).json();
  const 口座 = 'https://identitytoolkit.googleapis.com/v1/projects/kyudoscoremanager-stg/accounts';
  const 頼む = async (動き, 体) =>
    (await fetch(`${口座}:${動き}`, { method: 'POST', headers: 管理, body: JSON.stringify(体) })).json();
  const { users } = await 頼む('lookup', { email: [帳面.fields.email.stringValue] });
  await 頼む('update', { localId: users[0].localId, disableUser: true });
}
const 開く = async (page) => {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
};

test('団体：使っているあいだに止められたら、入り直しの窓で。ログインの画面でも', async ({ page, browser }) => {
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
  await ほかの端末.getByPlaceholder('例: 123456').fill(団体);
  await ほかの端末.locator('input[type="password"]').first().fill(検証のパスワード());
  await ほかの端末.getByText('ログイン', { exact: true }).click();
  await expect(知らせ(ほかの端末)).toContainText(止められている, { timeout: 30_000 });
  await ほかの端末.context().close();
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
  await page.getByPlaceholder('例: 123456').fill('100001');
  await page.getByPlaceholder('例: K7MP3X').fill('ABCDEF');
  await page.getByText('ログイン', { exact: true }).click();
  await expect(知らせ(page)).toContainText(止められている, { timeout: 30_000 });
  await expect(page.getByPlaceholder('例: K7MP3X')).toBeVisible();
});
