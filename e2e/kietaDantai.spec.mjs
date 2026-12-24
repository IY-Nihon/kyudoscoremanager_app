/**
 * 開いているあいだに、入っている団体が消えたとき（2026-12-24）。ほかの端末で団体アカウントを削除した・運営が消した。
 * 入り直す先が無いので、何も触らなくても、すぐログインの画面へ戻す（団体の帳面を見張る。src/mailKakunin.js）。
 * 前は、雲に断られて「ログインし直してください」が出て、開き直すまで、どのパスワードでも入れなかった。
 *
 *   npm run e2e:emu -- e2e/kietaDantai.spec.mjs
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  個人で入る,
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 管理, 文書の根 } from './emu-dantai.mjs';

test.skip(process.env.FB_EMULATOR !== '1', '毎回団体を作るので、手元のエミュレーターだけで流す');
test.use({ storageState: { cookies: [], origins: [] } });

const 頼む = async (道, 方法, 体) => {
  const r = await fetch(道, { method: 方法, headers: 管理, ...(体 && { body: JSON.stringify(体) }) });
  if (!r.ok) throw new Error(`${道} ${r.status}`);
  return r.json();
};
const 置く = (道, 欄) => 頼む(`${文書の根}/${道}`, 'PATCH', { fields: 欄 });
const 字 = (stringValue) => ({ stringValue });

/** 団体の削除と同じ形（src/accountDeletion.js）：名簿・帳面・団体の文書・ログインの口座が無くなる */
async function 団体を消す(団体, 消す文書 = []) {
  const 帳面 = await 頼む(`${文書の根}/group_accounts/${団体}`, 'GET');
  const 口座 = 'https://identitytoolkit.googleapis.com/v1/projects/kyudoscoremanager-stg/accounts';
  const { users } = await 頼む(`${口座}:lookup`, 'POST', { email: [帳面.fields.email.stringValue] });
  await 頼む(`${口座}:delete`, 'POST', { localId: users[0].localId });
  for (const 道 of [...消す文書, `group_accounts/${団体}`, `groups/${団体}`])
    await 頼む(`${文書の根}/${道}`, 'DELETE');
}
const 開く = async (page) => {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
};
/** 画面に触らずに待つ */
const 戻ったか = async (page) => {
  const 窓 = page.getByTestId('アプリの窓');
  await expect(窓).toContainText('団体が見つかりません', { timeout: 30_000 });
  await 窓.getByText('OK', { exact: true }).click();
  await expect(page.getByPlaceholder('例: 123456')).toBeVisible();
  await expect(page.getByText('ログインし直してください')).toHaveCount(0);
};

test('団体アカウント：入り直しの窓ではなく、ログインの画面へ戻る', async ({ page }) => {
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('kieta');
  await 開く(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await expect(page.getByText('設定', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await 団体を消す(団体);
  await 戻ったか(page);
});

test('メンバー：同じ', async ({ page }) => {
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('kieta');
  const [人, 個人ID] = ['mem-kieta', 'KETA22'];
  await 置く(`groups/${団体}/members/${人}`, {
    id: 字(人),
    name: 字('見本 太郎'),
    gender: 字('男子'),
    grade: { integerValue: '2' },
  });
  await 置く(`groups/${団体}/member_lookup/${個人ID}`, { memberId: 字(人), 形: { integerValue: '2' } });
  await 開く(page);
  expect(await 個人で入る(page, 団体, 個人ID)).toBeNull();
  await expect(page.getByText('設定', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await 団体を消す(団体, [`groups/${団体}/member_lookup/${個人ID}`, `groups/${団体}/members/${人}`]);
  await 戻ったか(page);
});
