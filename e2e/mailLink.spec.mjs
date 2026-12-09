/**
 * メールのリンクを押した先の頁（src/MailLinkScreen.js。12/10）。検証環境に使い捨ての口座を作り、
 * 本物の符号（メールは送らない）で、確認・パスワードの再設定・登録メールアドレスの変更・使ったリンクを通す
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 案内を止める, 画面が出るまで待つ } from './helpers.mjs';
import { configFor, signIn, 検証環境でメールのリンクの符号を作る, 検証環境の作った団体を片付ける } from '../scripts/fb-rest.mjs';

// GitHub Actions には設定のファイルはあるが、ログインの鍵（refresh_token）が無い。鍵があるときだけ流す
const CLIの権限がある = (() => {
  try {
    return !!JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8')).tokens?.refresh_token;
  } catch {
    return false;
  }
})();

test('確認・再設定・アドレスの変更のリンクを開くと、この頁で 1 回で済む。使ったリンクは使えないと出る', async ({ page }) => {
  test.skip(!CLIの権限がある, 'Firebase CLI の権限が無い（GitHub Actions）');
  test.setTimeout(240_000);
  const 鍵 = configFor('stg').apiKey;
  const 宛先 = `mail-link-e2e-${Date.now()}@example.com`;
  const 新しい宛先 = `mail-link-e2e-new-${Date.now()}@example.com`;
  await signIn(鍵, 宛先, 'MaeNoPw-2026', { create: true });
  const 開く = async (種類, 符号) => {
    await page.goto(`/?mode=${種類}&oobCode=${encodeURIComponent(符号)}&apiKey=${鍵}&lang=ja`);
    await 画面が出るまで待つ(page);
    const 頁 = page.getByTestId('メールのリンクの頁');
    await expect(頁).toBeVisible({ timeout: 60_000 });
    return 頁;
  };
  try {
    await 案内を止める(page);
    // 確認：開いたら済む（2 回押させない）
    const 符号1 = await 検証環境でメールのリンクの符号を作る('VERIFY_EMAIL', 宛先);
    let 頁 = await 開く('verifyEmail', 符号1);
    await expect(頁.getByText('メールアドレスを確認しました', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(頁.getByText(宛先, { exact: false })).toBeVisible();
    // 同じリンクをもう一度 → 使えない、どこから送り直すか
    頁 = await 開く('verifyEmail', 符号1);
    await expect(頁.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(頁.getByText('確認はもう済んでいます', { exact: false })).toBeVisible();
    // 「アプリを開く」でいつもの入口へ（住所から印が消える）
    await 頁.getByText('アプリを開く', { exact: true }).click();
    await expect(page.getByPlaceholder('例: 123456')).toBeVisible({ timeout: 30_000 });
    expect(page.url()).not.toContain('oobCode');

    // パスワードの再設定：欄 1 つ。短いと断る
    const 符号2 = await 検証環境でメールのリンクの符号を作る('PASSWORD_RESET', 宛先);
    頁 = await 開く('resetPassword', 符号2);
    await expect(頁.getByText(宛先, { exact: false })).toBeVisible({ timeout: 30_000 });
    await 頁.getByPlaceholder('6文字以上').fill('abc');
    await 頁.getByText('パスワードを変える', { exact: true }).click();
    await expect(頁.getByText('パスワードは6文字以上にしてください。', { exact: true })).toBeVisible();
    await 頁.getByPlaceholder('6文字以上').fill('AtarashiiPw-2026');
    await 頁.getByText('パスワードを変える', { exact: true }).click();
    await expect(頁.getByText('パスワードを変えました', { exact: true })).toBeVisible({ timeout: 30_000 });
    // 新しいパスワードで入れる・前のでは入れない
    await signIn(鍵, 宛先, 'AtarashiiPw-2026');
    await expect(signIn(鍵, 宛先, 'MaeNoPw-2026')).rejects.toThrow();

    // 登録メールアドレスの変更：開いたら切り替わる
    const 符号3 = await 検証環境でメールのリンクの符号を作る('VERIFY_AND_CHANGE_EMAIL', 宛先, 新しい宛先);
    頁 = await 開く('verifyAndChangeEmail', 符号3);
    await expect(頁.getByText('登録メールアドレスを変えました', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(頁.getByText(新しい宛先, { exact: false }).first()).toBeVisible();
    await signIn(鍵, 新しい宛先, 'AtarashiiPw-2026');
  } finally {
    await 検証環境の作った団体を片付ける(宛先).catch(() => {});
    await 検証環境の作った団体を片付ける(新しい宛先).catch(() => {});
  }
});

test('登録のリンクが自前の頁の住所（continueUrl つき）で来ても、登録の画面の続きが開く', async ({ page }) => {
  await 案内を止める(page);
  const 鍵 = configFor('stg').apiKey || 'k';
  await page.goto('/');
  const 先 = `${new URL(page.url()).origin}/?touroku=1&d=${encodeURIComponent('続きの部')}&s=&e=${encodeURIComponent('tsuzuki@example.com')}`;
  await page.goto(`/?apiKey=${鍵}&mode=signIn&oobCode=nisemono&lang=ja&continueUrl=${encodeURIComponent(先)}`);
  await 画面が出るまで待つ(page);
  const 窓 = page.getByTestId('パスワードを決めて作る窓');
  await expect(窓).toBeVisible({ timeout: 60_000 });
  await expect(窓.getByText('続きの部', { exact: false })).toBeVisible();
  expect(page.url()).not.toContain('oobCode');
});
