/**
 * メールのリンクで団体を登録する（src/touroku.js。12/10）の、期限切れ・使用済みのリンクと、1 日に送れるメールを
 * 使い切った日の案内（12/23）。団体は作らない（リンクは偽物・送るところは、送れた形か断りの形の返事だけ返す）。
 * 使い切った日の 2 件だけは、不具合の便りを 1 件ずつ雲に残す（便りが本当に届くことを見るため）
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 残った端末を閉じる, 低い画面でも収まるか } from './helpers.mjs';
import { configFor } from '../scripts/fb-rest.mjs';

/** 1 日に送れるメールを使い切ったときの、Firebase の断りの形（無料のプランは 1 日 5 通） */
const 使い切りの断り = {
  status: 400,
  contentType: 'application/json',
  body: JSON.stringify({
    error: { code: 400, message: 'QUOTA_EXCEEDED : Exceeded daily quota for email sign-in.' },
  }),
};
const 使い切った日の文 =
  '今日はもうメールを送れません。「Google で作る」なら、いますぐ作れます。メールで作るときは、明日もう一度お試しください。';

/** 登録の画面で団体名・メールを入れ、同意して「確認のメールを送る」を押す */
async function 登録の欄を入れて送る(page, 宛先, 団体名) {
  await page.getByText('団体アカウントを新規作成する', { exact: true }).click();
  await page.getByPlaceholder('例: ○○弓道部').fill(団体名);
  await page.getByPlaceholder('example@mail.com').fill(宛先);
  for (const 文 of ['に同意します', '部員の氏名を登録する前に']) {
    const 字 = page.getByText(文, { exact: false }).first();
    await 字.scrollIntoViewIfNeeded();
    const 枠 = await 字.boundingBox();
    await page.mouse.click(Math.round(枠.x - 14), Math.round(枠.y + 枠.height / 2));
  }
  await page.getByText('確認のメールを送る', { exact: true }).click();
}

/** 使い切った日の案内が出て、運営者への便りが送られ、そのための匿名の口座が消えるまで */
async function 使い切った日の案内を確かめる(page, 押す) {
  const 便り = page.waitForRequest(
    (頼み) =>
      頼み.url().includes('/Write/channel') &&
      /errorReports[\s\S]*quota-exceeded/.test(頼み.postData() || ''),
    { timeout: 60_000 }
  );
  const 片付け = page.waitForResponse((返事) => 返事.url().includes('accounts:delete') && 返事.ok(), {
    timeout: 60_000,
  });
  await 押す();
  await expect(page.getByText(使い切った日の文, { exact: true })).toBeVisible({ timeout: 60_000 });
  await Promise.all([便り, 片付け]);
  await page.getByText('OK', { exact: true }).click();
  await expect(page.getByTestId('登録のリンクを送った窓')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Google で作る（団体アカウント）' })).toBeEnabled();
}

test('1 日に送れるメールを使い切った日：「Google で作る」へ案内し、運営者へ便りを送る', async ({ page }) => {
  test.setTimeout(180_000);
  await 案内を止める(page);
  await page.route('**/accounts:sendOobCode**', (経路) => 経路.fulfill(使い切りの断り));
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 使い切った日の案内を確かめる(page, () =>
    登録の欄を入れて送る(page, 'tsukaikiri@example.com', '使い切った日の部')
  );
  // 入れた字は残る（Google で作るときに団体名を打ち直さずに済む）
  await expect(page.getByPlaceholder('例: ○○弓道部')).toHaveValue('使い切った日の部');
});

test('期限切れのリンクから送り直したら使い切っていた：「メールを送りました」には替えず、登録の画面へ戻して案内する', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await 案内を止める(page);
  await page.route('**/accounts:sendOobCode**', (経路) => 経路.fulfill(使い切りの断り));
  const 印 = new URLSearchParams({
    touroku: '1',
    d: '期限切れの部',
    s: '大学',
    e: 'kigire@example.com',
    mode: 'signIn',
    oobCode: 'tsukawarenai-code',
    apiKey: configFor('stg').apiKey || 'k',
    lang: 'ja',
  });
  await page.goto('/?' + 印.toString());
  await 画面が出るまで待つ(page);
  const 窓 = page.getByTestId('パスワードを決めて作る窓');
  await 窓.getByPlaceholder('6文字以上').fill('Kigire-2026');
  await 窓.getByText('団体を作る', { exact: true }).click();
  await expect(窓.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 30_000 });
  await 使い切った日の案内を確かめる(page, () => 窓.getByText('メールを送り直す', { exact: true }).click());
  await expect(page.getByPlaceholder('例: ○○弓道部')).toHaveValue('期限切れの部');
});

test('期限切れのリンクを開くと「このリンクは使えません」と出て、その場で送り直せる', async ({ page }) => {
  test.setTimeout(180_000);
  await 案内を止める(page);
  let 送った = 0;
  await page.route('**/accounts:sendOobCode**', async (経路) => {
    送った++;
    await new Promise((r) => setTimeout(r, 1500));
    return 経路.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ email: 'kigire@example.com' }),
    });
  });
  const 印 = new URLSearchParams({
    touroku: '1',
    d: '期限切れの部',
    s: '大学',
    e: 'kigire@example.com',
    mode: 'signIn',
    oobCode: 'tsukawarenai-code',
    apiKey: configFor('stg').apiKey || 'k',
    lang: 'ja',
  });
  await page.goto('/?' + 印.toString());
  await 画面が出るまで待つ(page);
  const 窓 = page.getByTestId('パスワードを決めて作る窓');
  await expect(窓).toBeVisible({ timeout: 60_000 });
  await expect(窓.getByText('期限切れの部', { exact: false })).toBeVisible();
  // 住所から印が外れている（再読み込みで使い直さない）
  expect(page.url()).not.toContain('oobCode');
  await 窓.getByPlaceholder('6文字以上').fill('Kigire-2026');
  await 窓.getByText('団体を作る', { exact: true }).click();
  await expect(窓.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 30_000 });
  await 窓.getByText('メールを送り直す', { exact: true }).click();
  // 窓口の Gmail から送ると数秒かかる。押せたことが分かるように
  await expect(窓.getByText('送っています…', { exact: true })).toBeVisible();
  await expect(page.getByTestId('登録のリンクを送った窓')).toBeVisible({ timeout: 30_000 });
  expect(送った).toBe(1);
  // 続けては送れない（60 秒あける）
  await expect(page.getByText('メールを送り直す（あと', { exact: false })).toBeVisible();
});

// 登録のメールは、まず中継（窓口の Gmail。src/tourokuMail.js）に頼む。どちらも送れた形の返事だけ返す（12/28）
for (const { 結果, 状態 = 200, 文, 前の道 = 0 } of [
  { 結果: '送った' },
  { 結果: '送れない', 状態: 503, 前の道: 1 },
  { 結果: '今日はもう', 状態: 429, 文: 'このメールアドレスには、今日はもう送れません' },
  { 結果: '続けすぎ', 状態: 429, 文: '続けて送りすぎました' },
  { 結果: '使い捨て', 状態: 403, 文: '使い捨てのメールアドレスでは団体を作れません' },
  { 結果: '止め', 状態: 503, 文: 'いまは、新しい団体の登録を止めています' },
]) {
  test(`登録のメール：中継の返事が「${結果}」のとき`, async ({ page }) => {
    await 案内を止める(page);
    const 頼まれた = [];
    let Firebaseから = 0;
    await page.route(/\/touroku$/, (経路) => {
      const 頭 = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
      if (経路.request().method() === 'OPTIONS') return 経路.fulfill({ status: 204, headers: 頭 });
      頼まれた.push(JSON.parse(経路.request().postData()));
      return 経路.fulfill({
        status: 状態,
        headers: 頭,
        contentType: 'application/json',
        body: JSON.stringify({ 結果 }),
      });
    });
    await page.route('**/accounts:sendOobCode**', (経路) => {
      Firebaseから++;
      return 経路.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ email: 'x@example.com' }),
      });
    });
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    await 登録の欄を入れて送る(page, ' Chukei-Bu@Example.com', '中継の弓道部');
    if (文) await expect(page.getByText(文, { exact: false })).toBeVisible({ timeout: 30_000 });
    else await expect(page.getByTestId('登録のリンクを送った窓')).toBeVisible({ timeout: 30_000 });
    expect(頼まれた).toHaveLength(1);
    expect(頼まれた[0]).toMatchObject({ メール: 'chukei-bu@example.com', 団体名: '中継の弓道部' });
    expect(頼まれた[0].種類).toBeTruthy();
    expect(Firebaseから).toBe(前の道);
    if (文) await expect(page.getByTestId('登録のリンクを送った窓')).toHaveCount(0);
  });
}

// ── ここから下は検証環境に本当に団体を作る（Firebase CLI の権限が要る。GitHub Actions では流さない） ──
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 検証環境で登録のリンクを作る, 検証環境の作った団体を片付ける } from '../scripts/fb-rest.mjs';
import { 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';

test.afterEach(({ browser, page }) => 残った端末を閉じる(browser, page));

// GitHub Actions には設定のファイルはあるが、ログインの鍵（refresh_token）が無い。鍵があるときだけ流す
const CLIの権限がある = (() => {
  try {
    return !!JSON.parse(
      fs.readFileSync(path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8')
    ).tokens?.refresh_token;
  } catch {
    return false;
  }
})();

/**
 * リンクで開いたタブでそのまま入ったあと、「団体の登録のリンクです」（別の団体でログインしたまま登録のリンクを開いた、の
 * 知らせ）が出ないこと。前は、開いたときの住所を使ったあとも覚えていて、入ったとたんに出していた（12/13 に検証環境で
 * 手で確かめて見つけた。12/10 から）
 */
async function 登録のリンクの知らせが出ない(頁) {
  await 頁.waitForTimeout(2000);
  await expect(
    頁.getByText('団体の登録のリンクです', { exact: true }),
    '使ったリンクを、別の団体でログインしたまま開いたと取り違えた'
  ).toHaveCount(0);
}

/** 登録の画面で団体名・メールを入れ、同意して「確認のメールを送る」。アプリが頼んだ戻り先を返す（メールは送らない） */
async function 登録のメールを送る(page, 宛先, 団体名) {
  let 戻り先 = null;
  await page.route('**/accounts:sendOobCode**', (経路) => {
    const 体 = JSON.parse(経路.request().postData() || '{}');
    if (体.requestType === 'EMAIL_SIGNIN') 戻り先 = 体.continueUrl;
    return 経路.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ email: 宛先 }),
    });
  });
  await 登録の欄を入れて送る(page, 宛先, 団体名);
  await expect(page.getByTestId('登録のリンクを送った窓')).toBeVisible({ timeout: 60_000 });
  await page.unroute('**/accounts:sendOobCode**');
  expect(戻り先).toContain('touroku=1');
  return 戻り先;
}

/** 別のブラウザ（保存の場所が別。メールのアプリの中のブラウザや、別のブラウザのアプリ）でリンクを開く */
async function 別のブラウザで開く(browser, リンク) {
  const 箱 = await browser.newContext();
  const 頁 = await 箱.newPage();
  await 案内を止める(頁);
  await 頁.goto(リンク);
  await 画面が出るまで待つ(頁);
  return { 箱, 頁 };
}

test('別のブラウザでリンクを開いて作る・同じアドレスでもう一度・使ったリンク・ログイン中のブラウザ', async ({
  page,
  browser,
}) => {
  test.skip(!CLIの権限がある, 'Firebase CLI の権限が無い（GitHub Actions）');
  test.setTimeout(400_000);
  const 宛先 = `touroku-e2e-${Date.now()}@example.com`;
  const 合言葉 = 'Touroku-2026';
  try {
    await 案内を止める(page);
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    const 戻り先 = await 登録のメールを送る(page, 宛先, '別のブラウザの部');
    const リンク = await 検証環境で登録のリンクを作る(宛先, 戻り先);

    // ① 別のブラウザで開いて作る。団体名はリンクで運ばれる
    const 一 = await 別のブラウザで開く(browser, リンク);
    const 窓 = 一.頁.getByTestId('パスワードを決めて作る窓');
    await expect(窓).toBeVisible({ timeout: 60_000 });
    await expect(窓.getByText('別のブラウザの部', { exact: false })).toBeVisible();
    await 窓.getByPlaceholder('6文字以上').fill(合言葉);
    await 窓.getByText('団体を作る', { exact: true }).click();
    await expect(一.頁.getByText('団体アカウントを作成しました', { exact: false })).toBeVisible({
      timeout: 60_000,
    });
    const 文 = await 一.頁.getByText('団体ID:', { exact: false }).first().textContent();
    const 団体ID = (文.match(/団体ID:\s*(\d{6})/) || [])[1];
    expect(団体ID).toMatch(/^\d{6}$/);
    // 作ったブラウザで、運用ガイドの OK のあとそのまま入る（メールのアプリから開いて作った人のふつうの流れ）
    await 一.頁.getByText('OK', { exact: true }).click();
    // ログイン画面が出ていないと 団体で入る は黙って素通りするので、先に確かめる
    await expect(一.頁.getByPlaceholder(/123456/)).toHaveValue(団体ID);
    await 団体で入る(一.頁, 団体ID, 合言葉);
    await 登録のリンクの知らせが出ない(一.頁);
    await 一.箱.close();

    // 元のブラウザは保存の場所が別なので進まない。窓の案内どおり「団体IDでログインする」から入れる
    await expect(page.getByTestId('登録のリンクを送った窓')).toBeVisible();
    await page.getByText('団体IDでログインする', { exact: true }).click();
    await 団体で入る(page, 団体ID, 合言葉);

    // ② 使ったリンクをもう一度開く（メールのリンクを 2 回押した）→ 使えない、と出る
    const 二 = await 別のブラウザで開く(browser, リンク);
    const 窓2 = 二.頁.getByTestId('パスワードを決めて作る窓');
    await expect(窓2).toBeVisible({ timeout: 60_000 });
    await 窓2.getByPlaceholder('6文字以上').fill('Mou-Ichido-2026');
    await 窓2.getByText('団体を作る', { exact: true }).click();
    await expect(窓2.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 30_000 });
    await 二.箱.close();

    // ③ 同じアドレスでもう一度登録した（作ったのを忘れた）→ 作らず、パスワードも変えない
    const リンク3 = await 検証環境で登録のリンクを作る(宛先, 戻り先);
    const 三 = await 別のブラウザで開く(browser, リンク3);
    const 窓3 = 三.頁.getByTestId('パスワードを決めて作る窓');
    await expect(窓3).toBeVisible({ timeout: 60_000 });
    await 窓3.getByPlaceholder('6文字以上').fill('Kaetai-2026');
    await 窓3.getByText('団体を作る', { exact: true }).click();
    await expect(三.頁.getByText('もう団体があります', { exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(三.頁.getByText(`団体ID ${団体ID}`, { exact: false })).toBeVisible();
    await 三.頁.getByText('OK', { exact: true }).click();
    await expect(三.頁.getByPlaceholder(/123456/)).toHaveValue(団体ID);
    // 前のパスワードのまま入れる
    await 団体で入る(三.頁, 団体ID, 合言葉);
    await 登録のリンクの知らせが出ない(三.頁);
    await 三.箱.close();

    // ④ ログインしたままのブラウザで、登録のリンクを開いた → 知らせが出る（ログアウトはさせない）
    const リンク4 = await 検証環境で登録のリンクを作る(`touroku-e2e-4-${Date.now()}@example.com`, 戻り先);
    await page.goto(リンク4);
    await 画面が出るまで待つ(page);
    await expect(page.getByText('団体の登録のリンクです', { exact: true })).toBeVisible({ timeout: 60_000 });
  } finally {
    await 検証環境の作った団体を片付ける(宛先).catch((e) => console.log('片付けられない', e));
  }
});

test('パスワードを決めるところで証が切れたら、日本語でわけを言い、送り直したリンクで作れる', async ({
  page,
  browser,
}) => {
  test.skip(!CLIの権限がある, 'Firebase CLI の権限が無い（GitHub Actions）');
  test.setTimeout(240_000);
  const 宛先 = `touroku-e2e-5-${Date.now()}@example.com`;
  try {
    await 案内を止める(page);
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    const 戻り先 = await 登録のメールを送る(page, 宛先, '途中で切れた部');
    await 低い画面でも収まるか(page, page.getByTestId('登録のリンクを送った窓'), '団体IDでログインする');
    const 一 = await 別のブラウザで開く(browser, await 検証環境で登録のリンクを作る(宛先, 戻り先));
    const 窓 = 一.頁.getByTestId('パスワードを決めて作る窓');
    await expect(窓).toBeVisible({ timeout: 60_000 });
    await 低い画面でも収まるか(一.頁, 窓, 'キャンセル');
    await 一.頁.route('**/accounts:update**', (経路) =>
      経路.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 400, message: 'TOKEN_EXPIRED' } }),
      })
    );
    await 窓.getByPlaceholder('6文字以上').fill('Touroku-2026');
    await 窓.getByText('団体を作る', { exact: true }).click();
    await expect(窓.getByText('通信が途中で切れました。', { exact: false })).toBeVisible({ timeout: 60_000 });
    await expect(窓.getByText('このリンクは使えません', { exact: true })).toBeVisible();
    await 一.箱.close();
    // 送り直して届いたリンク。口座はもうできているが、団体はまだ無いので作れる
    const 二 = await 別のブラウザで開く(browser, await 検証環境で登録のリンクを作る(宛先, 戻り先));
    const 窓2 = 二.頁.getByTestId('パスワードを決めて作る窓');
    await expect(窓2).toBeVisible({ timeout: 60_000 });
    await 窓2.getByPlaceholder('6文字以上').fill('Touroku-2026');
    await 窓2.getByText('団体を作る', { exact: true }).click();
    await expect(二.頁.getByText('団体アカウントを作成しました', { exact: false })).toBeVisible({
      timeout: 60_000,
    });
    await 二.箱.close();
  } finally {
    await 検証環境の作った団体を片付ける(宛先).catch((e) => console.log('片付けられない', e));
  }
});
