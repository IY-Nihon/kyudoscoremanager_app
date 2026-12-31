/**
 * 「ログインし直してください」の窓の「パスワードを忘れた」（2027-01-01 本人。欄のすぐ下）。
 *
 * 前は、団体のパスワードを忘れるとこの窓からは入り直せず、ログアウトしてログイン画面から送るしかなかった。
 * メールは本物を送らない：Firebase への頼み（accounts:sendOobCode）を偽の返事に差し替える。団体には書き込まない。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ } from './helpers.mjs';

const 開いて窓を出す = async (page) => {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  // 開いた直後は、メールの確認が済んでいれば窓を下ろす確かめが走る（updateBar.spec と同じ待ち）
  await page.waitForTimeout(5000);
  await page.evaluate(() => globalThis.__入り直しの窓を出す());
  const 窓 = page.getByTestId('入り直しの窓');
  await expect(窓).toBeVisible({ timeout: 10_000 });
  return 窓;
};

test.describe('団体', () => {
  test.use({ storageState: 'e2e/.auth/100007.json' });
  test('押すと再設定のメールを頼み、窓の中で知らせる。断られたら訳を出し、また押せる', async ({ page }) => {
    const 頼み = [];
    let 断る = true;
    await page.route(/accounts:sendOobCode/, (route) => {
      const 見出し = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: 見出し });
      頼み.push(route.request().postDataJSON());
      return route.fulfill(
        断る
          ? {
              status: 400,
              headers: 見出し,
              json: { error: { code: 400, message: 'TOO_MANY_ATTEMPTS_TRY_LATER' } },
            }
          : { status: 200, headers: 見出し, json: { email: 'x@example.com' } }
      );
    });
    const 窓 = await 開いて窓を出す(page);
    const 忘れた = 窓.getByRole('button', { name: 'パスワードを忘れた' });
    await 忘れた.click();
    await expect(窓.getByText('試した回数が上限に達しました', { exact: false })).toBeVisible();
    断る = false;
    await 忘れた.click();
    // 読み上げ用の同じ字（目には見えない）もあるので、見えているほうを見る
    const 知らせ =
      'パスワード再設定用のリンクを送信しました。新しいパスワードを決めたら、ここに入力してください。';
    await expect(窓.getByText(知らせ, { exact: false }).last()).toBeVisible();
    await expect(窓.getByText('試した回数が上限に達しました', { exact: false })).toHaveCount(0);
    await expect(忘れた, '送ったのに、まだ送るボタンが残っている').toHaveCount(0);
    expect(頼み.map((物) => 物.requestType)).toEqual(['PASSWORD_RESET', 'PASSWORD_RESET']);
    expect(
      頼み.every((物) => /@/.test(物.email)),
      '登録メールアドレスを添えていない'
    ).toBe(true);
    // 欄はそのまま使える
    await expect(窓.getByTestId('入り直しの入力')).toBeEditable();
  });
});

test.describe('個人', () => {
  test.use({ storageState: 'e2e/.auth/100002-個人.json' });
  test('個人ID で入る人の窓には出ない（パスワードが無い）', async ({ page }) => {
    const 窓 = await 開いて窓を出す(page);
    await expect(窓.getByText('個人ID', { exact: true })).toBeVisible();
    await expect(窓.getByText('パスワードを忘れた')).toHaveCount(0);
  });
});
