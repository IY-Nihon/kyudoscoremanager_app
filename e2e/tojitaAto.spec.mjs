/**
 * 返事を待っているあいだに窓を閉じたら、あとから届いた返事で画面を動かさない（2027-01-02）。
 * あわせて、ログインの画面の中の画面から戻れること・枠切れの文。
 *
 *   npm run e2e:emu -- e2e/tojitaAto.spec.mjs --project=スマホ --project=iPhone
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  確かに打つ,
  同意の窓なら同意する,
  管理者の窓で入る,
} from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳 } from './emu-dantai.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

const 開く = async (page, 道 = '/') => {
  await 案内を止める(page);
  await page.goto(道);
  await 画面が出るまで待つ(page);
};
/** その道への送りを、放すまで止めておく */
const 止めておく = async (page, 道) => {
  let 放す;
  let 来た;
  const 待ち = new Promise((解く) => (放す = 解く));
  const 届いた = new Promise((解く) => (来た = 解く));
  await page.route(道, async (経路) => {
    if (経路.request().method() === 'POST') {
      来た();
      await 待ち;
    }
    await 経路.fallback();
  });
  return { 放す, 届いた };
};

test('ログインの画面：「忘れた」と新しく作る画面から戻ると、ログインの欄に戻る', async ({ page }) => {
  await page.goto('about:blank');
  await 開く(page);
  await 入り口が決まるまで待つ(page);
  const 題 = (名) => page.getByText(名, { exact: true });
  for (const [押す, 中の題] of [
    ['パスワードを忘れた', 'アカウントの復旧'],
    ['メールアドレスを忘れた', '登録メールアドレスを変える'],
    ['団体アカウントを新規作成する', '団体アカウント作成'],
  ]) {
    await page.getByText(押す, { exact: true }).click();
    await expect(題(中の題)).toBeVisible();
    await page.waitForTimeout(400);
    await page.goBack();
    await expect(題('団体ログイン'), `${押す}から戻れない`).toBeVisible();
    await page.waitForTimeout(600);
  }
  // 中の画面を自分で閉じたあとは、戻るの履歴が余らない
  await page.getByText('パスワードを忘れた', { exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByText('キャンセル', { exact: true }).click();
  await page.waitForTimeout(600);
  await page.goBack().catch(() => {});
  await expect.poll(() => page.url()).toBe('about:blank');
});

test('ログイン：1 日の枠が切れて断られたら、予期しない誤りではなく、混み合っていると言う', async ({
  page,
}) => {
  await page.route('**/accounts:signInWithPassword**', (経路) =>
    経路.fulfill({
      status: 400,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ error: { code: 400, message: 'QUOTA_EXCEEDED : Exceeded quota.' } }),
    })
  );
  await 開く(page);
  await 入り口が決まるまで待つ(page);
  await 確かに打つ(page.getByPlaceholder(/123456/).first(), 'waku@example.com');
  await 確かに打つ(page.locator('input[type="password"]').first(), 'nandemo-1');
  await page.getByText('ログイン', { exact: true }).click();
  await expect(page.getByText(/ログインが混み合っています/)).toBeVisible({ timeout: 20_000 });
});

test('管理者の合言葉：確かめているあいだに閉じたら、管理者モードに入らず、誤りも残らない', async ({
  page,
}) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(150_000);
  const 合言葉 = 検証のパスワード();
  const 団体 = await 検査の団体を作る('tojikanri');
  await 開く(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 同意の窓なら同意する(page);
  await page.getByRole('tab', { name: '設定' }).click();
  const 切替 = page.getByRole('switch', { name: '管理者モード' });
  const 窓 = page.getByTestId('管理者の合言葉の窓');
  await 切替.click();
  // ログインのパスワードを、違うのではなく枠切れで断られたら、「正しくありません」と言わない
  const 確かめる道 = '**/accounts:signInWithPassword**';
  await page.route(確かめる道, (経路) =>
    経路.fulfill({
      status: 400,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ error: { code: 400, message: 'QUOTA_EXCEEDED : Exceeded quota.' } }),
    })
  );
  await 窓.getByLabel('ログインのパスワード').fill(合言葉);
  await 窓.getByTestId('管理者の合言葉を決める').click();
  await expect(page.getByTestId('管理者の合言葉の誤り')).toHaveText(/いまは確認できませんでした/, {
    timeout: 20_000,
  });
  await page.unroute(確かめる道);
  await 窓.getByText('キャンセル', { exact: true }).click();
  await expect(窓).toHaveCount(0);
  await 切替.click();
  await 管理者の窓で入る(page, 合言葉);
  await expect(切替).toBeChecked({ timeout: 20_000 });
  await 切替.click();
  await expect(切替).not.toBeChecked();
  for (const 字 of ['chigau-9999', 合言葉]) {
    await 切替.click();
    const 欄 = 窓.getByLabel('管理者の合言葉');
    await expect(欄).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('管理者の合言葉の誤り'), '前に閉じたときの誤りが残っている').toHaveCount(0);
    await 欄.fill(字);
    const { 放す, 届いた } = await 止めておく(page, '**/kanri');
    await 窓.getByTestId('管理者の合言葉を決める').click();
    await 届いた;
    await 窓.getByText('キャンセル', { exact: true }).click();
    await expect(窓).toHaveCount(0);
    放す();
    await page.waitForTimeout(2500);
    await page.unroute('**/kanri');
    await expect(切替, '閉じたのに管理者モードに入った').not.toBeChecked();
  }
});

test('共有リンク：参加しているあいだにやめたら、ライブに入らない', async ({ page, browser }, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(150_000);
  const 団体 = await 検査の団体を作る('tojilive');
  await 開く(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await 同意の窓なら同意する(page);
  await page.locator('[aria-label="人（射手を追加）"]').first().click();
  await page.getByText('ライブ', { exact: true }).first().click();
  await page.getByText('ライブ記録を開始', { exact: true }).click();
  await 確かに打つ(page.getByPlaceholder('session_name_123'), 'toji' + Date.now().toString(36));
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByText('ライブを開始', { exact: true })).toBeHidden({ timeout: 60_000 });
  await page.getByText(/ライブ中/).click();
  await 確かに打つ(page.getByPlaceholder(/文字以上/), 'ひみつ123');
  await page.getByText('リンクを作る', { exact: true }).click();
  await expect(page.getByText('編集用', { exact: true })).toBeVisible({ timeout: 30_000 });
  const 住所 = await page.evaluate(
    () =>
      [...document.querySelectorAll('input, textarea, div, span')]
        .map((e) => e.value || (e.children.length ? '' : e.textContent) || '')
        .find((x) => x.includes('#共有=') || x.includes('#%E5%85%B1%E6%9C%89=')) || ''
  );
  expect(住所, 'リンクが読めない').not.toBe('');

  const 場 = await browser.newContext({ ...情報.project.use, storageState: { cookies: [], origins: [] } });
  const 客 = await 場.newPage();
  await 案内を止める(客);
  const { 放す, 届いた } = await 止めておく(客, '**/accounts:signUp**');
  await 客.goto('/' + 住所.slice(住所.indexOf('#')));
  await expect(客.getByText('ライブに参加します', { exact: true })).toBeVisible({ timeout: 60_000 });
  await 確かに打つ(客.getByPlaceholder(/合言葉/), 'ひみつ123');
  await 客.getByText('参加する', { exact: true }).click();
  await 届いた;
  await 客.getByText('キャンセル', { exact: true }).click();
  await expect(客.getByText('ライブに参加します', { exact: true })).toHaveCount(0);
  放す();
  await 客.waitForTimeout(5000);
  await expect(客.getByText('団体ログイン', { exact: true }), 'やめたのにライブへ入った').toBeVisible();
  await 場.close();
});

/** ライブの線を、つないだまま止められるようにする（電波の弱い所と同じ。返事も送りも、放すまで届かない） */
const 線を止められるようにする = async (頁) => {
  const 関 = { 止めた: false, 待ち: [] };
  await 頁.routeWebSocket(/.*/, (手前) => {
    const 先 = 手前.connectToServer();
    const 通す = (送る) => (文) => (関.止めた ? 関.待ち.push(() => 送る(文)) : 送る(文));
    手前.onMessage(通す((文) => 先.send(文)));
    先.onMessage(通す((文) => 手前.send(文)));
  });
  関.放す = () => {
    関.止めた = false;
    関.待ち.splice(0).forEach((送る) => 送る());
  };
  return 関;
};
const 団体に入る = async (頁, 団体) => {
  await 開く(頁);
  await 入り口が決まるまで待つ(頁);
  await 団体で入る(頁, 団体, 検証のパスワード());
  await 同意の窓なら同意する(頁);
};
const ライブを始める = async (頁, 名) => {
  await 頁.getByText('ライブ', { exact: true }).first().click();
  await 頁.getByText('ライブ記録を開始', { exact: true }).click();
  await 確かに打つ(頁.getByPlaceholder('session_name_123'), 名);
  await 頁.getByText('決定', { exact: true }).click();
  await expect(頁.getByText('ライブを開始', { exact: true })).toBeHidden({ timeout: 60_000 });
};
/** 一射目のマス（射番 0）の印たち */
const 一射目 = (頁) => 頁.locator('[data-testid^="ます-"][data-testid$="-0"]');

test('ライブ：取り消しの返事を待つあいだに退出しても、残った人の記録表は消えない', async ({
  browser,
}, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('tojitori');
  const 名 = 'tori' + Date.now().toString(36);
  const 場たち = await Promise.all(
    [0, 1].map(() => browser.newContext({ ...情報.project.use, storageState: { cookies: [], origins: [] } }))
  );
  const [甲, 乙] = await Promise.all(場たち.map((場) => 場.newPage()));
  const 線 = await 線を止められるようにする(乙);
  await 団体に入る(甲, 団体);
  const 足す = 甲.locator('[aria-label="人（射手を追加）"]').first();
  await 足す.click();
  await expect(一射目(甲)).toHaveCount(1);
  await 足す.click();
  await expect(一射目(甲)).toHaveCount(2);
  await ライブを始める(甲, 名);
  await 団体に入る(乙, 団体);
  await 乙.getByText('ライブ', { exact: true }).first().click();
  await 乙.getByText('ライブ記録に参加', { exact: true }).click();
  await 乙.getByText(名, { exact: true }).first().click({ timeout: 40_000 });
  await 乙.getByText('決定', { exact: true }).click();
  await 乙.getByText('記録用', { exact: true }).click();
  await expect(一射目(乙)).toHaveCount(2, { timeout: 30_000 });
  await 一射目(甲).first().click();
  await expect(一射目(乙).first()).toHaveText('○', { timeout: 20_000 });
  await 一射目(甲).last().click();
  await expect(一射目(乙).last()).toHaveText('○', { timeout: 20_000 });
  線.止めた = true;
  await 乙.locator('[data-testid="取り消し"]').click();
  await 乙.getByText('退出', { exact: true }).click();
  await expect(乙.getByText(/ライブ中/)).toHaveCount(0);
  線.放す();
  await 甲.waitForTimeout(5000);
  await expect(一射目(甲), '残った人の記録表から人が消えた').toHaveCount(2);
  await expect(一射目(甲).first()).toHaveText('○');
  await expect(一射目(乙), '抜けた端末に記録表が戻った').toHaveCount(0);
  await Promise.all(場たち.map((場) => 場.close()));
});

test('ライブ：リンクを作っているあいだに停止したら、ライブに入り直さない', async ({ page }) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(150_000);
  const 団体 = await 検査の団体を作る('tojiwake');
  const 線 = await 線を止められるようにする(page);
  await 団体に入る(page, 団体);
  await page.locator('[aria-label="人（射手を追加）"]').first().click();
  await ライブを始める(page, 'wake' + Date.now().toString(36));
  await page.getByText(/ライブ中/).click();
  await 確かに打つ(page.getByPlaceholder(/文字以上/), 'ひみつ123');
  線.止めた = true;
  await page.getByText('リンクを作る', { exact: true }).click();
  await page.getByText('キャンセル', { exact: true }).click();
  await expect(page.getByText('ライブをリンクで共有', { exact: true })).toHaveCount(0);
  await page.getByText('停止', { exact: true }).click();
  await expect(page.getByText(/ライブ中/)).toHaveCount(0);
  線.放す();
  await page.waitForTimeout(6000);
  await expect(page.getByText(/ライブ中/), 'やめたライブに入り直した').toHaveCount(0);
});

test('ライブ：始めている途中でキャンセルしたら、ライブは始まらない', async ({ page }) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(120_000);
  const 団体 = await 検査の団体を作る('tojihaji');
  const 線 = await 線を止められるようにする(page);
  await 団体に入る(page, 団体);
  await page.getByText('ライブ', { exact: true }).first().click();
  await page.getByText('ライブ記録を開始', { exact: true }).click();
  await 確かに打つ(page.getByPlaceholder('session_name_123'), 'haji' + Date.now().toString(36));
  線.止めた = true;
  await page.getByText('決定', { exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByText('キャンセル', { exact: true }).click();
  await expect(page.getByText('ライブを開始', { exact: true })).toHaveCount(0);
  線.放す();
  await page.waitForTimeout(5000);
  await expect(page.getByText(/ライブ中/), 'やめたのにライブが始まった').toHaveCount(0);
});

/** 甲が 2 人の記録表でライブを始め、乙が入ったところ（乙の線は止められる）。入る前に線を止めるなら 入る = false */
const 二台のライブ = async (browser, 情報, 呼び名, 入る = true) => {
  const 団体 = await 検査の団体を作る(呼び名);
  const 名 = 呼び名 + Date.now().toString(36);
  const 場たち = await Promise.all(
    [0, 1].map(() => browser.newContext({ ...情報.project.use, storageState: { cookies: [], origins: [] } }))
  );
  const [甲, 乙] = await Promise.all(場たち.map((場) => 場.newPage()));
  const 線 = await 線を止められるようにする(乙);
  await Promise.all([団体に入る(甲, 団体), 団体に入る(乙, 団体)]);
  const 足す = 甲.locator('[aria-label="人（射手を追加）"]').first();
  await 足す.click();
  await expect(一射目(甲)).toHaveCount(1);
  await 足す.click();
  await expect(一射目(甲)).toHaveCount(2);
  await ライブを始める(甲, 名);
  await 乙.getByText('ライブ', { exact: true }).first().click();
  await 乙.getByText('ライブ記録に参加', { exact: true }).click();
  const 決定 = 乙.getByText('決定', { exact: true });
  await expect(async () => {
    await 乙.getByText(名, { exact: true }).first().click({ timeout: 5_000 });
    await expect(決定).toBeEnabled({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await 決定.click();
  if (入る) {
    await 乙.getByText('記録用', { exact: true }).click();
    await expect(一射目(乙)).toHaveCount(2, { timeout: 30_000 });
  }
  return { 甲, 乙, 線, 名, 閉じる: () => Promise.all(場たち.map((場) => 場.close())) };
};

test('ライブ：電波が届かないあいだに付けた○×は、アプリを閉じて開き直しても残り、相手にも届く', async ({
  browser,
}, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const { 甲, 乙, 線, 閉じる } = await 二台のライブ(browser, 情報, 'tojishime');
  線.止めた = true;
  await 一射目(乙).first().click();
  await 一射目(乙).last().click();
  await 一射目(乙).last().click();
  await expect(一射目(乙).last()).toHaveText('×');
  await 乙.waitForTimeout(1500); // 端末の控えに入るまで
  await 乙.reload();
  線.待ち.length = 0; // 閉じたアプリの送りは、届かないまま無くなる
  線.止めた = false;
  await expect(乙.getByText(/ライブ中/)).toBeVisible({ timeout: 60_000 });
  for (const 頁 of [甲, 乙]) {
    await expect(一射目(頁).first()).toHaveText('○', { timeout: 30_000 });
    await expect(一射目(頁).last()).toHaveText('×');
  }
  await 閉じる();
});

test('ライブ：参加した直後、盤面が届く前に人を足しても、いた人は消えない', async ({ browser }, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const { 甲, 乙, 線, 閉じる } = await 二台のライブ(browser, 情報, 'tojihaya', false);
  await 一射目(甲).first().click();
  // 参加一覧を閉じて見張りが外れてから線を止める。止めたままだと、窓が開いていたときに届いた盤面が先に出ることがある
  線.止めた = true;
  await 乙.getByText('記録用', { exact: true }).click();
  await expect(乙.getByText(/ライブ中/)).toBeVisible({ timeout: 20_000 });
  await 乙.locator('[aria-label="人（射手を追加）"]').first().click();
  await 乙.waitForTimeout(500);
  線.放す();
  for (const 頁 of [甲, 乙]) {
    await expect(一射目(頁), 'いた人が消えた').toHaveCount(3, { timeout: 30_000 });
    await expect(頁.getByText('○', { exact: true })).toHaveCount(1);
  }
  await 閉じる();
});

test('ライブ：2 人が同時にリンクを作っても、ライブは 2 つに割れない', async ({ browser }, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const { 甲, 乙, 閉じる } = await 二台のライブ(browser, 情報, 'tojifuta');
  for (const 頁 of [甲, 乙]) {
    await 頁.getByText('共有', { exact: true }).first().click();
    await 確かに打つ(頁.getByPlaceholder(/文字以上/), 'ひみつ123');
  }
  await Promise.all([甲, 乙].map((頁) => 頁.getByText('リンクを作る', { exact: true }).click()));
  for (const 頁 of [甲, 乙]) {
    await expect(頁.getByText('編集用', { exact: true })).toBeVisible({ timeout: 40_000 });
    await 頁.getByText('閉じる', { exact: true }).click();
  }
  await 一射目(甲).first().click();
  await 一射目(乙).last().click();
  for (const 頁 of [甲, 乙]) {
    await expect(一射目(頁).first(), 'ライブが 2 つに割れた').toHaveText('○', { timeout: 20_000 });
    await expect(一射目(頁).last(), 'ライブが 2 つに割れた').toHaveText('○', { timeout: 20_000 });
  }
  await 閉じる();
});

test('ライブ：圏外の端末が人を足しているあいだに保存されても、終わったライブが一覧に戻らない', async ({
  browser,
}, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const { 甲, 乙, 線, 名, 閉じる } = await 二台のライブ(browser, 情報, 'tojiowa');
  線.止めた = true;
  await 一射目(乙).first().click();
  await 乙.locator('[aria-label="人（射手を追加）"]').first().click();
  await expect(一射目(乙)).toHaveCount(3);
  await 甲.getByText('終了・保存', { exact: true }).click();
  const 出欠 = 甲.getByText('出欠を確定して次へ', { exact: true });
  const 保存の窓 = 甲.getByText('練習記録の保存', { exact: true });
  await expect(出欠.or(保存の窓).first()).toBeVisible({ timeout: 20_000 });
  if (await 出欠.isVisible()) await 出欠.click();
  await expect(保存の窓).toBeVisible({ timeout: 20_000 });
  await 甲.getByText('保存', { exact: true }).last().click();
  await expect(甲.getByText(/ライブ中/)).toHaveCount(0, { timeout: 30_000 });
  await 甲.waitForTimeout(3000); // 保存した端末の片付け
  線.放す();
  await expect(乙.getByText(/ライブ中/), '終わったライブに残っている').toHaveCount(0, { timeout: 30_000 });
  // 届かなかった ○× は保存した記録に入っていないので、記録表を残して知らせる
  await expect(乙.getByText('ほかの端末で保存されました', { exact: true })).toBeVisible();
  await 乙.getByText('OK', { exact: true }).last().click();
  await expect(一射目(乙)).toHaveCount(3);
  await expect(一射目(乙).first()).toHaveText('○');
  await 甲.waitForTimeout(5000);
  await 甲.getByText('ライブ', { exact: true }).first().click();
  await 甲.getByText('ライブ記録に参加', { exact: true }).click();
  await 甲.waitForTimeout(3000);
  await expect(甲.getByText(名, { exact: true }), '終わったライブが一覧に戻った').toHaveCount(0);
  await 閉じる();
});
