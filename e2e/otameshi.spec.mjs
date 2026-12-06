/**
 * お試しモード（アカウントなしで架空の部を触る。12/6 深夜 本人）の検査。
 *
 *   npx playwright test e2e/otameshi.spec.mjs
 *
 * 見ること
 *   ・ログイン画面の「登録せずに試す」→「どんな部で試しますか」→ 部を選んで始めると、架空の部に入って上に帯と案内が出る
 *   ・お試しの間、雲（Firebase・中継）へ 1 回も通信しない（端末の中だけで動く。本物の団体へ書き込む道が無い）
 *   ・「お試しを終える」で確かめてからログイン画面に戻り、お試しの控えは消え、本物の控えは残る
 * ログインしない（控えの storageState を使わない）。団体には書き込まない。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

for (const 種類 of ['高校', '大学', '一般']) {
  test(`${種類}：登録せずに試すから架空の部に入り、雲へ通信せず、終えると元に戻る`, async ({ page }) => {
    test.setTimeout(150_000);
    await 案内を止める(page);
    // 本物の控えに印を置いておき、お試しのあとも残るかを見る
    await page.addInitScript(() => {
      if (!localStorage.getItem('本物の控えの印')) localStorage.setItem('本物の控えの印', '残る');
    });
    // 「お試しを始める」で読み込み直してから、「終える」で読み込み直すまでの間だけ数える
    // （前後のログイン画面は本物の Firebase を使うので数えない）
    let 始めた = false;
    let 読み込み = 0;
    const 雲への通信 = [];
    // 頁を丸ごと取りに行く求めで区切る（framenavigated は画面の道 /record などが変わるたびにも来る。
    // domcontentloaded では束の実行より後になり、読み込みの途中の通信を数え漏らす）
    page.on('request', (求め) => {
      if (始めた && 求め.isNavigationRequest() && 求め.frame() === page.mainFrame()) 読み込み++;
      const 宛先 = new URL(求め.url()).hostname;
      if (読み込み === 1 && 宛先 !== '127.0.0.1' && 宛先 !== 'localhost') 雲への通信.push(求め.url());
    });
    await page.goto('/');
    const 入口 = page.getByTestId('お試しの入口');
    await expect(入口).toBeVisible({ timeout: 60_000 });
    await 入口.click();
    await expect(page.getByText('どんな部で試しますか')).toBeVisible();
    await page.getByText(種類, { exact: true }).click();
    始めた = true;
    await page.getByTestId('お試しを始める').click();

    // 架空の部に入り、帯が出る。部員 40 人・記録が入っている
    await expect(page.getByTestId('お試しの帯')).toBeVisible({ timeout: 60_000 });
    const 名前 = { 高校: 'お試し高校 弓道部', 大学: 'お試し大学 弓道部', 一般: 'お試し弓道会' }[種類];
    await expect(page.getByTestId('お試しの帯').getByText(名前)).toBeVisible();
    // 入ると案内が出る（本人の決まり）。本物の控えの「案内を見た」はお試しへ持ち込まない
    await expect(page.getByText('ようこそ', { exact: true })).toBeVisible({ timeout: 20_000 });
    await page.getByText('スキップ', { exact: true }).click();
    await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const s = JSON.parse(
              globalThis.__弓道の控え?.() || localStorage.getItem('archery-score-storage') || '{}'
            );
            const 状 = (s && s.state) || {};
            return [(状.members || []).length, (状.sessions || []).length > 100];
          }),
        { timeout: 30_000, message: '架空の部の名簿・記録が入らない' }
      )
      .toEqual([40, true]);
    await page.getByRole('tab', { name: '履歴' }).click();
    await expect(page.getByText('通常練習').first()).toBeVisible({ timeout: 20_000 });

    // 終える（確かめの窓で「終える」）
    await page.getByTestId('お試しを終える').click();
    await expect(page.getByText('お試しを終えますか？')).toBeVisible();
    await page.getByText('終える', { exact: true }).click();
    await expect(page.getByPlaceholder('例: 123456', { exact: true })).toBeVisible({ timeout: 60_000 });
    expect(読み込み, '始めると終えるで 1 回ずつ読み込み直す').toBe(2);
    expect(雲への通信, 'お試しの間に雲へ通信した').toEqual([]);
    const 残り = await page.evaluate(() => {
      const 鍵 = [];
      for (let i = 0; i < sessionStorage.length; i++) 鍵.push(sessionStorage.key(i));
      return {
        お試しの控え: 鍵.filter((k) => /^お試し:|^kyudo-otameshi$|^読み込み直しの控え:/.test(k)),
        本物: localStorage.getItem('本物の控えの印'),
      };
    });
    expect(残り).toEqual({ お試しの控え: [], 本物: '残る' });
    await expect(page.getByTestId('お試しの帯')).toHaveCount(0);
  });
}

test('雲が要る機能は、ボタンは出したまま、押すと「お試しでは使えません」と知らせる', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
  const 雲への通信 = [];
  page.on('request', (求め) => {
    const 宛先 = new URL(求め.url()).hostname;
    if (宛先 !== '127.0.0.1' && 宛先 !== 'localhost') 雲への通信.push(求め.url());
  });
  const 断りを見る = async (名) => {
    const 帯 = page
      .getByTestId('アプリの帯')
      .filter({ hasText: 'お試しでは使えません。団体を作ると使えます' });
    await expect(帯, 名).toBeVisible({ timeout: 5_000 });
    await expect(帯).toHaveCount(0, { timeout: 15_000 });
  };
  await page.goto('/');
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });

  await page.getByText('ライブ', { exact: true }).first().click();
  await 断りを見る('ライブ');

  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByTestId('設定の中へ-ヘルプ').click();
  await page.getByText('お問い合わせ', { exact: true }).click();
  await 断りを見る('お問い合わせ');
  await page.getByTestId('設定へ戻る').click();
  await page.getByTestId('設定の中へ-アカウント').click();
  await page.getByText('団体のパスワードを変える', { exact: true }).click();
  await 断りを見る('団体のパスワード');
  await page.getByText('アカウントを削除する', { exact: true }).click();
  await 断りを見る('アカウントの削除');
  await page.getByTestId('設定へ戻る').click();

  // 管理者モードは合言葉なしで入る（架空の部）。合言葉を変えるのは断る
  await page.getByLabel('管理者モード').click();
  await page.getByTestId('管理者の合言葉を変える').click();
  await 断りを見る('管理者の合言葉');

  // メンバーの編集：招待リンク・個人ID
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await page
    .getByTestId('メンバーの一覧')
    .getByText(/^\S+ \S+$/)
    .first()
    .click();
  await page.getByText('招待リンクを作る', { exact: true }).click();
  await 断りを見る('招待リンク');
  await page.getByTestId('個人IDを新しくする').click();
  await 断りを見る('個人ID');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('個人IDを新しくする')).toHaveCount(0);

  // ログアウトは「お試しを終える」と同じ確かめ
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByText('ログアウト', { exact: true }).click();
  await expect(page.getByText('お試しを終えますか？')).toBeVisible();
  await page.getByText('続ける', { exact: true }).click();
  await expect(page.getByTestId('お試しの帯')).toBeVisible();
  expect(雲への通信, 'お試しの間に雲へ通信した').toEqual([]);
});
