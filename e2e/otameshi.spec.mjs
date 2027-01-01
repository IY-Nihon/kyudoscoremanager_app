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
            // 控えの予算（src/localTrim.js）を超えたぶんは id だけ残る（次に開いたとき雲から取り直す）
            const 記録の数 = (状.sessions || []).length + (状.端末から外した記録 || []).length;
            return [(状.members || []).length, 記録の数 > 100];
          }),
        { timeout: 30_000, message: '架空の部の名簿・記録が入らない' }
      )
      .toEqual([40, true]);
    await page.getByRole('tab', { name: '履歴' }).click();
    await expect(page.getByText('正規練習').first()).toBeVisible({ timeout: 20_000 });

    // 終える（確かめの窓で「終える」）
    await page.getByTestId('お試しを終える').click();
    await expect(page.getByText('お試しを終えますか？')).toBeVisible();
    await page.getByText('終える', { exact: true }).click();
    await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 60_000 });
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

test('AI は質問例だけ、架空の部の記録から答えと図を返す。写真の読み取りは見本の答え', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
  const 雲への通信 = [];
  page.on('request', (求め) => {
    const 道 = new URL(求め.url());
    // 選んだ写真（blob:・data:）は端末の中
    if (/^https?:$/.test(道.protocol) && !['127.0.0.1', 'localhost'].includes(道.hostname))
      雲への通信.push(求め.url());
  });
  await page.goto('/');
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });

  // AI：質問例を押して送ると、道具の数字で答え、図も出る
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByTestId('AIを開く').click();
  await page.locator('[aria-label^="立ち順の質問例："]').filter({ hasText: '組を分けて' }).click();
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText(/3人ずつ、見込みの的中率がそろうように \d+ 組に分けました/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('1組', { exact: true })).toBeVisible();
  // 話し始めたあとは「質問例から選ぶ」で開く
  // 部員の追加は、見本の人の確かめのカードが出る（前は「回答を生成できませんでした」と出ていた。12/30）
  await page.getByTestId('お試しの質問例を開く').click();
  await page.locator('[aria-label^="操作の質問例："]').filter({ hasText: '新しい部員を追加して' }).click();
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText('中川 陽菜').first()).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('お試しの質問例を開く').click();
  await page.locator('[aria-label^="使い方の質問例："]').filter({ hasText: '横向き' }).click();
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText(/「横に並べる」を選ぶと/)).toBeVisible({ timeout: 20_000 });
  // 自由な質問は断る
  await page.getByLabel('AIへの質問').fill('明日の天気は？');
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText('お試しでは質問例だけ答えます', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  // 閉じる（戻るボタンで閉じる。src/rn.js の Modal）
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('AIへの質問')).toBeHidden();

  // 写真の読み取り（紙の記録）：見本の答えで確かめの画面へ。反映すると記録表に入る
  await page.getByRole('tab', { name: '記録' }).click();
  await page.getByText('画像', { exact: true }).first().click();
  await page.getByText('紙の記録', { exact: true }).click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('画像を選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await page.getByText('この画像で解析する', { exact: true }).click();
  await expect(page.getByTestId('ocr-otameshi-mihon')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('ocr-ai-kotowari')).toHaveCount(0);
  await expect(page.getByTestId('ocr-mayoi-cell')).toHaveCount(1);
  await page.getByText('記録表に反映する', { exact: true }).click();
  await expect(page.getByText('画像から記録を読み取る', { exact: true })).toBeHidden();
  await expect(page.getByText('記録を始めましょう')).toHaveCount(0);
  expect(雲への通信, 'お試しの間に雲へ通信した').toEqual([]);
});

test('お試しで記録して保存（出欠の確かめ）し、履歴から直し、分析を見られる。雲へは送らない', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => sessionStorage.setItem('kyudo-otameshi', '大学'));
  const 雲への通信 = [];
  page.on('request', (求め) => {
    const 道 = new URL(求め.url());
    if (/^https?:$/.test(道.protocol) && !['127.0.0.1', 'localhost'].includes(道.hostname))
      雲への通信.push(求め.url());
  });
  const 控え = () =>
    page.evaluate(() => {
      const s =
        JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
          .state || {};
      const 記 = (s.sessions || []).find((x) => x && x.title === 'お試しの記録');
      return {
        // 控えの予算を超えたぶんは id だけ残る（src/localTrim.js）。両方を数える
        記録の数: (s.sessions || []).length + (s.端末から外した記録 || []).length,
        人数: 記 ? 記.archers.filter((a) => !a.isSeparator).length : 0,
        出欠の数: 記 && 記.attendance ? Object.keys(記.attendance).length : 0,
      };
    });
  await page.goto('/');
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await expect.poll(控え, { timeout: 30_000 }).toMatchObject({ 人数: 0 });
  const はじめの数 = (await 控え()).記録の数;

  // 写真（見本の答え）で 10 人を並べ、保存する。出欠の確かめで 1 人を遅刻に
  await page.getByText('画像', { exact: true }).first().click();
  await page.getByText('紙の記録', { exact: true }).click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('画像を選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await page.getByText('この画像で解析する', { exact: true }).click();
  await page.getByText('記録表に反映する', { exact: true }).click();
  await expect(page.getByText('画像から記録を読み取る', { exact: true })).toBeHidden();
  await page.getByText('終了・保存', { exact: true }).click();
  await expect(page.getByText('出欠の最終確認', { exact: true })).toBeVisible();
  // 横向きのスマホ（高さ 280）でも、参加者が見えて出欠を直せる。前は題とボタンで場所が無くなり、1 人も見えなかった（12/29）
  const 元の大きさ = page.viewportSize();
  await page.setViewportSize({ width: 640, height: 280 });
  await page.getByText('遅刻', { exact: true }).first().click({ trial: true, timeout: 10_000 });
  await page.setViewportSize(元の大きさ);
  await page.getByText('遅刻', { exact: true }).first().click();
  await page.getByText('出欠を確定して次へ', { exact: true }).click();
  await page.getByPlaceholder('大会名・練習名（例: ○○大会）').fill('お試しの記録');
  await page.getByText('保存', { exact: true }).last().click();
  await expect.poll(控え, { timeout: 20_000 }).toEqual({ 記録の数: はじめの数 + 1, 人数: 10, 出欠の数: 40 });

  // 管理者モード（合言葉なし）で、履歴から記録画面で直す（1 人足して保存して戻る）
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByLabel('管理者モード').click();
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByText('[お試しの記録]', { exact: false }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible({ timeout: 15_000 });
  await page.getByText('人', { exact: true }).first().click();
  await page.getByText('保存して戻る', { exact: true }).first().click();
  await expect.poll(控え, { timeout: 20_000 }).toMatchObject({ 記録の数: はじめの数 + 1, 人数: 11 });

  // 分析
  await page.getByRole('tab', { name: '分析' }).click();
  await expect(page.getByText('的中分析', { exact: true })).toBeVisible({ timeout: 15_000 });
  expect(雲への通信, 'お試しの間に雲へ通信した').toEqual([]);
});

test('ホームページの「登録せずに試す」（?otameshi）から来ると、部を選ぶ窓が開いて出る。印は住所から消える', async ({
  page,
}) => {
  await page.goto('/?otameshi');
  await expect(page.getByTestId('お試しの部を選ぶ')).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => new URL(page.url()).search).toBe('');
  // 閉じて読み込み直しても、もう開かない
  await page.getByLabel('閉じる').click();
  // × で閉じると、窓が積んだ履歴を自分で戻す（src/backToClose.js の history.back）。戻り終わる前に読み込み直すと、
  // 読み込み直しが ERR_ABORTED で断られる（12/11 に元の束でも 2 回に 1 回落ちた）
  await expect
    .poll(() => page.evaluate(() => !(window.history.state && window.history.state.__窓)))
    .toBe(true);
  await page.reload();
  await expect(page.getByTestId('お試しの入口')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('お試しの部を選ぶ')).toHaveCount(0);
});

test('横向きのスマホの出欠：一覧が 4 人以上見え、暦とファイルを選ぶボタンに届く', async ({ page }) => {
  // 題と 3 段の切り替えで画面が埋まり、1 人も見えなかった（12/29 本人「うん、UI/UXをもっと良くして」）
  await page.setViewportSize({ width: 640, height: 280 });
  await page.goto('/');
  await page.getByTestId('お試しの入口').click();
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 30_000 });
  // お試しの帯は、ふだんの画面には無い。その分の高さを除いて見る
  await page.addStyleTag({ content: '[data-testid="お試しの帯"]{display:none!important}' });
  await page.getByRole('tab', { name: '出欠' }).click();
  // 月の初めで、数える練習日がまだ無ければ「—」になる（2027-01-02 本人）
  const 率 = page.getByText(/^(\d+\.\d%|—)$/);
  // ちょうど 1 にすると、GitHub の iPhone（Linux の WebKit）で端数の丸め（0.9997）だけで落ちる（12/30）
  for (const 番 of [0, 1, 2, 3]) await expect(率.nth(番)).toBeInViewport({ ratio: 0.99 });
  await page.getByText('練習日設定', { exact: true }).click();
  await page.getByText('28', { exact: true }).click({ trial: true });
  await page.getByText('ファイルを選択', { exact: true }).click({ trial: true });
});

test('入力の欄の見本の字は、打った字と違う色（もう入力してあるように見えない）', async ({ page }) => {
  // 12/31：明るい画面で、色を指定していない欄（メンバーの検索・AI の入力など 20 か所）の見本の字が真っ黒だった（src/rn.js）
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 30_000 });
  const 欄の色 = (見本) =>
    page
      .getByPlaceholder(見本)
      .first()
      .evaluate((欄) => [getComputedStyle(欄, '::placeholder').color, getComputedStyle(欄).color]);
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await expect(page.getByPlaceholder('メンバーを検索...')).toBeVisible();
  const [検索の見本, 検索の字] = await 欄の色('メンバーを検索...');
  expect(検索の見本).not.toBe(検索の字);
  await page.getByLabel('AIアシスタントを開く').first().click();
  await expect(page.getByPlaceholder('メッセージを入力...')).toBeVisible();
  const [AIの見本, AIの字] = await 欄の色('メッセージを入力...');
  expect(AIの見本).not.toBe(AIの字);
});

test('お試しで役を 2 つ作っても、先に作った役が残る', async ({ page }) => {
  // 2027-01-01：お試しの雲（src/nisenoKumo.js）が役の一覧を重ねずに置き換え、先に作った役が消えていた
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('高校', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 30_000 });
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '管理者モード' }).click();
  await page.getByTestId('部員の役を開く').click();
  const 窓 = page.getByTestId('部員の役の窓');
  for (const 名 of ['出欠の係', '記録の係']) {
    await 窓.getByTestId('役を作る').click();
    await 窓.getByLabel('役の名前').fill(名);
    await 窓.getByTestId('役を保存').click();
    await expect(窓.getByText(名, { exact: true })).toBeVisible();
  }
  await expect(窓.getByText('出欠の係', { exact: true })).toBeVisible();
});
