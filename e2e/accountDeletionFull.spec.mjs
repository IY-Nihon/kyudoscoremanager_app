/**
 * 団体アカウントを作ってから消すまでを、画面から通す（検証環境）。
 *
 *   npx playwright test e2e/accountDeletionFull.spec.mjs
 *
 * 使い捨ての団体を新規作成し、管理者モードをオンにして「アカウントを削除する」を押し、
 * 団体IDでログインできなくなったことまで見る。作った団体は自分で消すので、
 * 検証環境に残らない（写しは deleted_accounts に30日残る）。
 * 団体には書き込まない（自分で作った団体しか触らない）。
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  管理者の窓で入る,
  設定の中を開く,
} from './helpers.mjs';
import { 検証環境で登録のリンクを作る, signIn, configFor } from '../scripts/fb-rest.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 作った団体のメールを確認済みにするのに、Firebase CLI の権限（firebase login）が要る。
// GitHub Actions には無いので、そこでは流さない（手元で流す）
// GitHub Actions には設定のファイルはあるが、ログインの鍵（refresh_token）が無い。鍵があるときだけ流す
const CLIの権限がある = (() => {
  try {
    return !!JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8')).tokens?.refresh_token;
  } catch {
    return false;
  }
})();

test('団体アカウントを作って、設定から削除すると、その団体IDでは入れなくなる', async ({ page }) => {
  test.skip(!CLIの権限がある, 'Firebase CLI の権限が無い（GitHub Actions）。メールを確認済みにできない');
  test.setTimeout(600_000);
  const t0 = Date.now();
  const 印 = (何) => console.log(`STEP ${((Date.now() - t0) / 1000).toFixed(0)}s ${何}`);
  const 宛先 = `del-e2e-${Date.now()}@example.com`;
  const 合言葉 = 'DelE2e!2026';

  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);

  // 前の作り方（パスワードで口座を先に作る）で残った作りかけの口座。確認していない・違うパスワード。
  // 前はこのアドレスで二度と登録できなかった（12/8）。リンクで入ってパスワードを決め直せば作れる
  await signIn(configFor('stg').apiKey, 宛先, 'MaeNoPw-2026', { create: true });
  印('作る');
  // ── 作る ──
  await page.getByText('団体アカウントを新規作成する', { exact: true }).click();
  await page.getByPlaceholder('例: ○○弓道部').fill('削除の検査');
  await page.getByPlaceholder('example@mail.com').fill(宛先);
  // メールで作るときはここでパスワードを入れない（リンクの先で決める。src/touroku.js。12/10）
  await expect(page.getByPlaceholder('••••••••')).toHaveCount(0);
  // 同意の行は、文の左の印（□）を押す。文の真ん中を押すと、中の「プライバシーポリシー」の
  // リンクに当たって別の頁が開き、印が付かない（iPhone で実際に）
  const 印を押す = async (文) => {
    const 字 = page.getByText(文, { exact: false }).first();
    // 団体の種類の選択が入ってフォームが長くなり、スマホでは同意の行が画面の外に出る（2026-10-16）。
    // 外のままだと座標で押しても当たらないので、先に画面へ寄せる
    await 字.scrollIntoViewIfNeeded();
    const 枠 = await 字.boundingBox();
    await page.mouse.click(Math.round(枠.x - 14), Math.round(枠.y + 枠.height / 2));
  };
  await 印を押す('に同意します');
  await 印を押す('部員の氏名を登録する前に');
  await expect(page.getByText('✓', { exact: true })).toHaveCount(2, { timeout: 5_000 });
  // 登録のリンクは本当には送らない（example.com へ送ると戻ってくるうえ、続けて流すと送る回数の上限に当たる）。
  // アプリが送ろうとした戻り先（団体名・種類が入っている）を控え、送れた形の返事だけ返す
  let 戻り先 = null;
  await page.route('**/accounts:sendOobCode**', (経路) => {
    const 体 = JSON.parse(経路.request().postData() || '{}');
    if (体.requestType === 'EMAIL_SIGNIN') 戻り先 = 体.continueUrl;
    return 経路.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ kind: 'identitytoolkit#GetOobConfirmationCodeResponse', email: 宛先 }),
    });
  });
  await page.getByText('確認のメールを送る', { exact: true }).click();
  await expect(page.getByTestId('登録のリンクを送った窓'), '送りましたの窓が出ない').toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('メールを送り直す（あと', { exact: false })).toBeVisible();
  expect(戻り先, 'アプリがリンクを頼まなかった').toContain('touroku=1');
  // メールのリンクを押した代わりに、Firebase CLI の権限で同じリンクを作って開く
  const リンク = await 検証環境で登録のリンクを作る(宛先, 戻り先);
  // 同じブラウザの別のタブでリンクを開く（メールのアプリからブラウザが開いた形）。元のタブは開いたまま
  const 別のタブ = await page.context().newPage();
  await 別のタブ.goto(リンク);
  await 画面が出るまで待つ(別のタブ);
  const 作る窓 = 別のタブ.getByTestId('パスワードを決めて作る窓');
  await expect(作る窓, 'パスワードを決める窓が出ない').toBeVisible({ timeout: 60_000 });
  await expect(作る窓.getByText('削除の検査', { exact: false }), '団体名がリンクで運ばれていない').toBeVisible();
  await 作る窓.getByPlaceholder('6文字以上').fill(合言葉);
  await 作る窓.getByText('団体を作る', { exact: true }).click();
  await expect(別のタブ.getByText('団体アカウントを作成しました', { exact: false })).toBeVisible({
    timeout: 60_000,
  });
  const 文 = await 別のタブ.getByText('団体ID:', { exact: false }).first().textContent();
  const 団体ID = (文.match(/団体ID:\s*(\d{6})/) || [])[1];
  expect(団体ID, '団体IDが読めない: ' + 文).toMatch(/^\d{6}$/);
  await 別のタブ.close();
  // 元のタブ（「メールを送りました」）も、団体ができたのを知って入口へ進む
  await expect(page.getByText('団体ができました', { exact: true }), '元のタブが進まない').toBeVisible({ timeout: 30_000 });
  await page.getByText('OK', { exact: true }).click();
  await expect(page.getByPlaceholder('例: 123456')).toHaveValue(団体ID, { timeout: 30_000 });
  await page.getByPlaceholder('••••••••').first().fill(合言葉);
  await page.getByText('ログイン', { exact: true }).click();
  await expect(
    page.getByText('ログアウト', { exact: true }).or(page.getByText('記録', { exact: true }).first())
  ).toBeVisible({ timeout: 60_000 });
  印('入った');
  // ── 設定 → 管理者モード ──
  await page.getByText('設定', { exact: true }).first().click();
  await expect(page.getByText('ログアウト', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page
    .getByText('管理者モード', { exact: true })
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.evaluate(() => {
    const 行 = [...document.querySelectorAll('div')].find(
      (e) => (e.textContent || '').trim() === '管理者モード'
    );
    let 親 = 行;
    for (let i = 0; i < 6 && 親; i++) {
      const 切替 = 親.querySelector('input[type="checkbox"], [role="switch"]');
      if (切替) return void 切替.click();
      親 = 親.parentElement;
    }
  });
  await 管理者の窓で入る(page, 合言葉);

  印('管理者モード');
  // ── 消す ──（アカウントの削除は「アカウント」の中。12/6）
  await 設定の中を開く(page, 'アカウント');
  const 削除の行 = page.getByText('アカウントを削除する', { exact: true });
  await 削除の行.scrollIntoViewIfNeeded().catch(() => {});
  await 削除の行.click();
  await expect(page.getByText('続けるには団体パスワードを入力してください。')).toBeVisible({
    timeout: 10_000,
  });
  await page.getByPlaceholder('団体パスワード').fill(合言葉);
  await page.getByText('削除する', { exact: true }).click();
  印('削除を押した');
  await expect(page.getByText('団体アカウントを削除しました', { exact: false })).toBeVisible({
    timeout: 180_000,
  });
  印('削除できた');
  // ── 入口へ戻り、その団体IDでは入れない ──
  await expect(page.getByPlaceholder('例: 123456')).toBeVisible({ timeout: 30_000 });
  // 「削除しました」は OK の窓ではなく、画面下の帯（トースト）で出て自動で消える。帯は Modal の中に
  // あり、react-native-web の Modal は窓の外に焦点が移ると中へ戻す。帯が出ている間は入力欄を
  // 押しても焦点が取れず、字が打てない（Chromium で確かめた。iPhone では fill() の値も消えて落ちていた。
  // 2026-10-03）。帯が消えるのを待ってから打つ
  await expect(page.getByTestId('アプリの帯'), '削除の帯が消えない').toHaveCount(0, { timeout: 30_000 });
  印('帯が消えた');
  // 1 字ずつ打って、入ったかを確かめ、違えば打ち直す（e2e-iphone-failures-are-contention）
  const 確かに打つ = async (欄, 文字) => {
    for (let 回 = 0; 回 < 3; 回++) {
      await 欄.click();
      await 欄.fill('');
      await 欄.pressSequentially(文字, { delay: 20 });
      if ((await 欄.inputValue()) === 文字) return;
    }
    throw new Error('入力欄に打った字が残らない');
  };
  const ID欄 = page.getByPlaceholder('例: 123456');
  await 確かに打つ(ID欄, 団体ID);
  await 確かに打つ(page.locator('input[type="password"]').first(), 合言葉);
  // 打ち終わったあとの描き直しで消えていないか、押す直前にもう一度確かめる
  if ((await ID欄.inputValue()) !== 団体ID) await 確かに打つ(ID欄, 団体ID);
  await page.getByText('ログイン', { exact: true }).click();
  // 団体IDから入れるか調べるのに雲へ聞く（getDoc）。iPhone では応答が遅れる回があるので長めに待つ
  await expect(page.getByText('団体IDまたはパスワードが正しくありません', { exact: false })).toBeVisible({
    timeout: 120_000,
  });
});
