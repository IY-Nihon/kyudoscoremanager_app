/**
 * 運営からの印（2026-12-23。src/shirase.js・ShiraseObi.js・WhatsNewModal.js・kaisu.js）。
 *
 *   npm run e2e:emu -- e2e/shirase.spec.mjs
 *   SHOT_DIR=撮る先 … 画面の写真を撮る
 *
 * 見たいこと：
 *   ・画面の上の帯が、配信なしで出る・閉じられる・触っている最中には出ない
 *   ・1 つの団体だけへの帯が、その団体の、開いたままの端末に出る。ログアウトしたら残らない（12/25）
 *   ・AI を止めているあいだ、押す前に分かる。戻したら、読み込み直さなくても使える。断られても待たされない
 *   ・ライブ記録（全部の団体・この団体だけ）と、新しい団体の登録を止めているあいだ、入口で分かる・始められない（12/24）
 *   ・「続いているライブも終わらせる」を付けて止めると、同じライブの全員が、記録を残したまま一度に抜ける（12/25）
 *   ・配信なしのお知らせが、いつもの窓に混ざる
 *   ・どの画面を開いたかの回数が、団体と数だけで中継に届く
 *
 * 中継の答え（GET /shirase）は、検査の頁ごとにすり替える（中継の代わりは、ほかの検査と共用）。
 * 団体はこの検査が回ごとに作る（e2e/emu-dantai.mjs）ので、手元のエミュレーターだけで流す
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import {
  お知らせの版,
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  確かに打つ,
  窓の履歴が消えるまで待つ,
  残った端末を閉じる,
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { リンクを作る, 共有の荷を組む, 共有の種を作る } from '../src/liveShare.js';
import { 検査の団体を作る, 管理, 文書の根, 管理で書ける, 管理が要る訳 } from './emu-dantai.mjs';

test.afterEach(({ browser, page }) => 残った端末を閉じる(browser, page));

test.skip(!管理で書ける, 管理が要る訳);

const 時 = 60 * 60 * 1000;
const 見出し = { 'access-control-allow-origin': '*' };

const 撮る = async (page, 名, 情報) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${情報.project.name}-${名}.png`) });
};

/** この頁が読む印をすり替える。返す場の 印 は、あとから変えられる（null なら読めない） */
async function 印を決める(page, 印 = {}) {
  const 場 = { 印 };
  await page.route('**/shirase', (route) =>
    場.印
      ? route.fulfill({
          headers: 見出し,
          json: {
            今: Date.now(),
            帯: null,
            止め: { チャット: null, 写真: null },
            お知らせ: [],
            ...場.印,
          },
        })
      : route.fulfill({ status: 503, headers: 見出し, body: '' })
  );
  return 場;
}

/** 画面を裏に回す・戻す（Playwright では、本物の裏にはできない） */
const 裏にする = (page, 裏か) =>
  page.evaluate((隠れた) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => 隠れた });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (隠れた ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, 裏か);

async function 開いて入る(page, 団体) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
}
async function 新しい団体で入る(page) {
  const 団体 = await 検査の団体を作る('shirase');
  await 開いて入る(page, 団体);
  return 団体;
}

/** 団体の文書の、運営者だけが書く欄を書き替える。欄 … 付けるもの（無いものは外す） */
async function 団体の印を決める(団体, 欄 = {}) {
  const 決める欄 = ['liveStopped', 'liveCut', 'notice'].map((名) => `updateMask.fieldPaths=${名}`).join('&');
  const r = await fetch(`${文書の根}/groups/${団体}?${決める欄}`, {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({ fields: 欄 }),
  });
  if (!r.ok) throw new Error(`団体の文書に印を付けられない（${r.status}）`);
}
const 止めた印 = () => ({ liveStopped: { timestampValue: new Date().toISOString() } });

test('帯：ログインの前にも出る。閉じたら開き直しても出ない。別の知らせなら出る', async ({ page }, 情報) => {
  const 場 = await 印を決める(page, {
    帯: { id: 'a', 文: 'ただいま写真の読み取りが遅れています。', 種: '困りごと', まで: Date.now() + 時 },
  });
  const 帯 = page.getByTestId('お知らせの帯');
  await page.goto('/');
  await expect(帯).toContainText('ただいま写真の読み取りが遅れています。', { timeout: 30_000 });
  await 撮る(page, '帯-困りごと', 情報);
  await page.getByLabel('お知らせを閉じる').click();
  await expect(帯).toHaveCount(0);
  await page.reload();
  await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await expect(帯).toHaveCount(0);

  場.印 = {
    帯: {
      id: 'b',
      // いちばん長い字数（80 字）
      文: '1月5日（火）の午前2時から4時ごろまで、点検のため、記録の保存とAIチャットが使えなくなることがあります。入力した記録は、点検のあとに自動で保存されます。',
      種: 'お知らせ',
      まで: null,
    },
  };
  await page.reload();
  await expect(帯).toContainText('1月5日', { timeout: 30_000 });
  await 撮る(page, '帯-お知らせ', 情報);
});

test('帯：触っているあいだは出さず、指が止まってから出す', async ({ page }) => {
  const 場 = await 印を決める(page, null);
  await page.goto('/');
  await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 30_000 });
  場.印 = { 帯: { id: 'a', 文: '障害が起きています。', 種: '困りごと', まで: null } };
  const 帯 = page.getByTestId('お知らせの帯');
  const 読んだ = page.waitForResponse((返り) => 返り.url().endsWith('/shirase') && 返り.ok());
  await page.mouse.click(5, 5);
  await 裏にする(page, false); // 戻ってきたことにすると、読み直す（はじめに読めていないので、すぐ）
  await 読んだ;
  for (let 回 = 0; 回 < 7; 回++) {
    await page.mouse.click(5, 5);
    await expect(帯).toHaveCount(0);
    await page.waitForTimeout(1000);
  }
  await expect(帯).toBeVisible({ timeout: 8000 });
});

test('この団体だけの帯：開いたままの端末に出て、全部の団体への帯と重ならない。閉じたら開き直しても出ない。ログアウトしたら残らない', async ({
  page,
}, 情報) => {
  test.setTimeout(180_000);
  await 印を決める(page, {
    帯: { id: 'z', 文: '1月5日（火）の午前2時から、点検をします。', 種: 'お知らせ', まで: null },
  });
  const 団体 = await 新しい団体で入る(page);
  const 出す = (id, text) =>
    団体の印を決める(団体, {
      notice: {
        mapValue: {
          fields: {
            id: { stringValue: id },
            text: { stringValue: text },
            to: { stringValue: 'all' },
            at: { integerValue: String(Date.now()) },
            until: { nullValue: null },
          },
        },
      },
    });
  const 帯 = page.getByTestId('団体だけの帯');
  const 全部への帯 = page.getByTestId('お知らせの帯');
  await expect(全部への帯).toBeVisible();
  await expect(帯).toHaveCount(0);

  const 文 = '記録の保存に失敗が続いています。電波のよい所で、アプリを開き直してください。';
  await 出す('a', 文);
  await expect(帯).toContainText('弓道部的中ノートの運営者から、この団体へ', { timeout: 20_000 });
  await expect(帯).toContainText(文);
  const [上, 下] = await Promise.all([全部への帯.boundingBox(), 帯.boundingBox()]);
  expect(下.y, '2 本が重なっている').toBeGreaterThanOrEqual(上.y + 上.height);
  await 撮る(page, '帯-団体だけ', 情報);

  // 閉じるのは、押したほうだけ。開き直しても出ない
  await 帯.getByLabel('お知らせを閉じる').click();
  await expect(帯).toHaveCount(0);
  await expect(全部への帯).toBeVisible();
  await page.reload();
  await expect(全部への帯).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('記録', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  await expect(帯).toHaveCount(0);

  // 別の文なら、また出る。ログアウトした画面には、すぐに残らない
  await 出す('b', '年度の切り替えは、3月のうちに済ませてください。');
  await expect(帯).toContainText('年度の切り替え', { timeout: 20_000 });
  await page.getByText('設定', { exact: true }).first().click();
  await page.getByText('ログアウト', { exact: true }).first().click();
  // 窓の題とボタンが同じ字なので、最後（窓のボタン）を押す
  await page.getByText('ログアウト', { exact: true }).last().click();
  await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 30_000 });
  expect(await 帯.count(), '次に入る人に、前の団体への文が見えている').toBe(0);
  await expect(全部への帯).toBeVisible();
});

test('AI を止めているあいだ：3 つの入口で分かり、送らない。戻したら使える。断られたら待たせずに案内する', async ({
  page,
}, 情報) => {
  test.setTimeout(240_000);
  const まで = new Date();
  まで.setHours(24, 0, 0, 0);
  const 場 = await 印を決める(page, {
    止め: { チャット: { まで: まで.getTime() }, 写真: { まで: まで.getTime() } },
  });
  // AI への頼みは、いつも「止めています」で断られる（中継の src/unei.mjs の 止めの中身 と同じ形）
  let 頼んだ = 0;
  await page.route('**/v1beta/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    頼んだ++;
    return route.fulfill({
      status: 503,
      headers: 見出し,
      json: { error: { code: 503, message: '運営の都合で止めています（締め切り）', status: 'UNAVAILABLE' } },
    });
  });
  const 便り = [];
  page.on('request', (頼み) => {
    if (頼み.url().includes('error_reports') || /errorReports/.test(頼み.postData() || ''))
      便り.push(頼み.url());
  });
  await 新しい団体で入る(page);

  // 写真：窓を開いた所で分かり、選んでも送らない
  await page.getByText('画像', { exact: true }).first().click();
  await expect(page.getByText('画像から立ち順を登録', { exact: true })).toBeVisible();
  const 札 = page.getByTestId('止めの札');
  await expect(札.filter({ hasText: '写真の読み取りは、いま止めています（今日いっぱい）。' })).toBeVisible();
  await 撮る(page, '止め-写真', 情報);
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('画像を選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await expect(page.getByText('1枚目', { exact: true })).toBeVisible();
  await page.getByText('この画像で解析する', { exact: true }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByText('立ち順表を読み取っています', { exact: true })).toHaveCount(0);
  expect(頼んだ, '止めているのに写真を送った').toBe(0);
  await page.getByTestId('ocr-tojiru').click();
  await 窓の履歴が消えるまで待つ(page);

  // 予定表
  await page.getByText('出欠', { exact: true }).first().click();
  await page.getByText('練習日設定', { exact: true }).click();
  await expect(
    札.filter({ hasText: '予定表の読み取りは、いま止めています（今日いっぱい）。' })
  ).toBeVisible();
  await 撮る(page, '止め-予定表', 情報);

  // チャット：送らず、入力した文も残る
  await page.getByText('履歴', { exact: true }).first().click();
  await page.getByTestId('AIを開く').click();
  const チャットの札 = 札.filter({ hasText: 'AIチャットは、いま止めています' });
  await expect(チャットの札).toBeVisible();
  const 欄 = page.getByLabel('AIへの質問');
  await 欄.fill('今月の調子は？');
  await page.getByTestId('AIに送る').click();
  await page.waitForTimeout(1500);
  await expect(欄).toHaveValue('今月の調子は？');
  await 撮る(page, '止め-チャット', 情報);
  expect(頼んだ, '止めているのに質問を送った').toBe(0);

  // 運営が戻した：もう一度押すと読み直して送る。中継に断られても、待ち直さずに案内する
  場.印 = {};
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText('AIチャットは、いま止めています。', { exact: true })).toBeVisible({
    timeout: 8000,
  });
  await expect(チャットの札).toHaveCount(0);
  expect(頼んだ, '断られたのに送り直した').toBe(1);
  await expect(page.getByText('混み合っています', { exact: false })).toHaveCount(0);
  expect(便り, '止めているだけなのに、不具合として知らせた').toEqual([]);
});

/** 記録画面の「ライブ」から、始める窓・入る窓を開く */
async function ライブの窓を開く(page, 押すもの) {
  await page.getByText('ライブ', { exact: true }).first().click();
  await page.getByText(押すもの, { exact: true }).click();
}

test('ライブ記録を止めているあいだ：始める前に分かり、始められない。記録表は使える。戻したら、そのまま始められる', async ({
  page,
}, 情報) => {
  test.setTimeout(180_000);
  const まで = new Date();
  まで.setHours(24, 0, 0, 0);
  const 場 = await 印を決める(page, {
    止め: { チャット: null, 写真: null, ライブ: { まで: まで.getTime() } },
  });
  await 新しい団体で入る(page);
  // 前の窓が閉じきるまでは、札が 2 枚ある（窓は薄くなってから消える）
  const 札 = page
    .getByTestId('止めの札')
    .filter({ hasText: 'ライブ記録は、いま止めています（今日いっぱい）。記録表はふつうに使えます。' })
    .last();
  await page.getByText('ライブ', { exact: true }).first().click();
  await expect(札).toBeVisible();
  await 撮る(page, '止め-ライブの入口', 情報);
  await page.getByText('ライブ記録を開始', { exact: true }).click();
  await 確かに打つ(page.getByLabel('セッション名'), '朝練');
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByText('いまは始められません。', { exact: true })).toBeVisible();
  await expect(札).toBeVisible();
  // 知らせは数秒で消えるので、待たずに数える
  expect(await page.getByText('ライブを開始しています...').count(), '始めないのに「開始しています」').toBe(0);
  await 撮る(page, '止め-ライブを始める', 情報);

  // 運営が戻した。開いたままの窓で、もう 1 度押す
  場.印 = {};
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByLabel('セッション名')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText('ライブ中', { exact: false }).first()).toBeVisible({ timeout: 30_000 });
});

test('ライブ記録を止めたのが、開いたあとでも：ライブの窓を開くと、印を読み直して分かる', async ({ page }) => {
  const 場 = await 印を決める(page);
  await 新しい団体で入る(page);
  場.印 = { 止め: { ライブ: { まで: null } } };
  const 札 = page.getByTestId('止めの札').filter({ hasText: 'ライブ記録は、いま止めています。' });
  await page.getByText('ライブ', { exact: true }).first().click();
  await expect(page.getByText('ライブ記録を開始', { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(札, '1 分たっていないので、読み直さない').toHaveCount(0);
  await page.getByText('キャンセル', { exact: true }).last().click();
  await expect(page.getByText('ライブ記録を開始', { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const いま = Date.now.bind(Date);
    Date.now = () => いま() + 61_000;
  });
  await page.getByText('ライブ', { exact: true }).first().click();
  await expect(札).toBeVisible();
});

test('この団体だけライブ記録を止めた：開いたままの端末でも、数秒で効く。外したら、すぐ使える', async ({
  page,
}, 情報) => {
  test.setTimeout(180_000);
  await 印を決める(page);
  const 団体 = await 新しい団体で入る(page);
  const 札 = page
    .getByTestId('止めの札')
    .filter({ hasText: 'この団体のライブ記録は、いま止められています。' });
  await ライブの窓を開く(page, 'ライブ記録を開始');
  await 確かに打つ(page.getByLabel('セッション名'), '昼練');
  await expect(札).toHaveCount(0);
  await 団体の印を決める(団体, 止めた印());
  await expect(札.last()).toBeVisible({ timeout: 20_000 });
  await 撮る(page, '止め-この団体のライブ', 情報);
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByText('いまは始められません。', { exact: true })).toBeVisible();

  await 団体の印を決める(団体);
  await expect(札).toHaveCount(0, { timeout: 20_000 });
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByText('ライブ中', { exact: false }).first()).toBeVisible({ timeout: 30_000 });
});

/** 2 台で同じライブに入り、1 人を立てて、はじめのマスに ○ を入れたところ */
async function 二台で続ける(browser, 情報, 印 = {}) {
  const 団体 = await 検査の団体を作る('kiru');
  const ライブ名 = 'kiru' + Date.now().toString(36);
  const 開く = async () => {
    const 窓 = await browser.newContext({ ...情報.project.use, storageState: { cookies: [], origins: [] } });
    const page = await 窓.newPage();
    const 場 = await 印を決める(page, 印);
    await 開いて入る(page, 団体);
    return { page, 場 };
  };
  const 主 = await 開く();
  await 主.page.locator('[aria-label="人（射手を追加）"]').first().click();
  await ライブの窓を開く(主.page, 'ライブ記録を開始');
  await 確かに打つ(主.page.getByLabel('セッション名'), ライブ名);
  await 主.page.getByText('決定', { exact: true }).click();
  await expect(主.page.getByText('ライブを開始', { exact: true })).toBeHidden({ timeout: 60_000 });
  const 部員 = await 開く();
  await ライブの窓を開く(部員.page, 'ライブ記録に参加');
  await 部員.page.getByText(ライブ名, { exact: true }).first().click({ timeout: 40_000 });
  await 部員.page.getByText('決定', { exact: true }).click();
  await 部員.page.getByText('記録用', { exact: true }).click();
  const ます = (page) => page.locator('[data-testid^="ます-"][data-testid$="-0"]').first();
  await expect(ます(部員.page)).toBeVisible({ timeout: 30_000 });
  await ます(主.page).click();
  await expect(ます(部員.page)).toHaveText('○', { timeout: 30_000 });
  return { 団体, ライブ名, 主, 部員, ます };
}
const 終わった文 =
  'ライブ記録が止められたため、このライブは終わりました。ここまでの記録は、記録していたどの端末にも残っています。保存は1台だけでしてください。2台で保存すると、同じ記録が2つできます。';
/** ライブから抜けたという窓が出て、閉じると、○ の入った記録表が残っている */
async function 残して抜けたのを見る(page, ます) {
  const 窓 = page.getByTestId('アプリの窓');
  await expect(窓).toContainText('ライブが終わりました', { timeout: 30_000 });
  await expect(窓).toContainText(終わった文);
  return async () => {
    await 窓.getByText('OK', { exact: true }).click();
    await expect(page.getByText('ライブ中', { exact: false })).toHaveCount(0);
    await expect(ます(page)).toHaveText('○');
  };
}

test('この団体の、続いているライブも終わらせて止めた：2 台とも記録を残して抜け、1 台で保存できる。一覧にも残らない', async ({
  browser,
}, 情報) => {
  test.setTimeout(300_000);
  const { 団体, ライブ名, 主, 部員, ます } = await 二台で続ける(browser, 情報);
  // はじめは、続いているライブを切らない止め。5 秒たっても、2 台とも続いている
  await 団体の印を決める(団体, 止めた印());
  await 主.page.waitForTimeout(5000);
  for (const { page } of [主, 部員])
    await expect(page.getByText('ライブ中', { exact: false }).first()).toBeVisible();
  await 団体の印を決める(団体, { ...止めた印(), liveCut: { booleanValue: true } });
  const 閉じる = await Promise.all([主, 部員].map(({ page }) => 残して抜けたのを見る(page, ます)));
  await 撮る(主.page, '止め-続いているライブが終わった', 情報);
  for (const f of 閉じる) await f();

  // 1 台で保存できる
  await 部員.page.getByLabel('終了・保存').click();
  const 次へ = 部員.page.getByText(/次へ|保存へ進む/).first();
  if (await 次へ.isVisible({ timeout: 3_000 }).catch(() => false)) await 次へ.click();
  await expect(部員.page.getByText('練習記録の保存', { exact: true })).toBeVisible({ timeout: 15_000 });
  await 確かに打つ(部員.page.getByPlaceholder('大会名・練習名（例: ○○大会）'), ライブ名);
  await 部員.page.getByText('保存', { exact: true }).first().click();
  await expect(ます(部員.page)).toHaveCount(0, { timeout: 20_000 });

  // 戻したあと、参加の一覧に、終わったライブは出ない。同じ名前で始め直せる
  await 団体の印を決める(団体);
  await ライブの窓を開く(主.page, 'ライブ記録に参加');
  await 主.page.waitForTimeout(3000);
  await expect(主.page.getByText(ライブ名, { exact: true })).toHaveCount(0);
  await 主.page.getByText('キャンセル', { exact: true }).last().click();
  await ライブの窓を開く(主.page, 'ライブ記録を開始');
  await 確かに打つ(主.page.getByLabel('セッション名'), ライブ名);
  await 主.page.getByText('決定', { exact: true }).click();
  await expect(主.page.getByText('ライブ中', { exact: false }).first()).toBeVisible({ timeout: 30_000 });
});

test('全部の団体の、続いているライブも終わらせて止めた：開き直した 1 台が気づくと、開いたままのもう 1 台も同じときに抜ける', async ({
  browser,
}, 情報) => {
  test.setTimeout(300_000);
  const { 主, 部員, ます } = await 二台で続ける(browser, 情報);
  部員.場.印 = { 止め: { ライブ: { まで: null, 切る: true } } }; // もう 1 台は、まだ知らないまま
  // 参加の窓を閉じた直後は、窓のぶんの履歴を片付けている。その最中に読み込み直すと、ブラウザが取り消す
  await 窓の履歴が消えるまで待つ(部員.page);
  await 部員.page.reload();
  const 閉じる = await Promise.all([主, 部員].map(({ page }) => 残して抜けたのを見る(page, ます)));
  for (const f of 閉じる) await f();
});

test('もらったリンクのライブ：止めているあいだは入れず、匿名の口座も作らない', async ({ page }, 情報) => {
  await 印を決める(page, { 止め: { ライブ: { まで: null } } });
  const 作った口座 = [];
  page.on('request', (頼み) => {
    if (頼み.url().includes('accounts:signUp')) 作った口座.push(頼み.url());
  });
  await 案内を止める(page);
  await page.goto(
    リンクを作る(
      '',
      共有の荷を組む({ 種: 共有の種を作る(), 名前: '朝練', 役: 'view', 鍵が要るか: false, 期限: null })
    )
  );
  await expect(page.getByText('ライブに参加します', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('止めの札')).toBeVisible({ timeout: 30_000 });
  await page.getByText('参加する', { exact: true }).click();
  await expect(page.getByText('いまは参加できません。', { exact: true })).toBeVisible();
  await 撮る(page, '止め-リンクのライブ', 情報);
  expect(作った口座).toEqual([]);
});

test('新しい団体の登録を止めているあいだ：登録の画面で分かり、メールを送らない。リンクから開いても作らない。戻したら送れる', async ({
  page,
}, 情報) => {
  test.setTimeout(180_000);
  const 場 = await 印を決める(page, { 止め: { 登録: { まで: null } } });
  const 送った = [];
  await page.route('**/accounts:sendOobCode**', (経路) => {
    送った.push(経路.request().url());
    return 経路.fulfill({ status: 200, contentType: 'application/json', body: '{"email":"a@example.com"}' });
  });
  const リンクで入った = [];
  page.on('request', (頼み) => {
    if (頼み.url().includes('signInWithEmailLink')) リンクで入った.push(頼み.url());
  });
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await expect(page.getByTestId('止めの札')).toHaveCount(0); // ログインの画面には出さない
  await page.getByText('団体アカウントを新規作成する', { exact: true }).click();
  const 文 = '新しい団体の登録は、いま止めています。もうある団体には、ふつうにログインできます。';
  await expect(page.getByTestId('止めの札')).toHaveText(文, { timeout: 30_000 });
  await 撮る(page, '止め-登録', 情報);
  await page.getByPlaceholder('例: ○○弓道部').fill('見本弓道部');
  await page.getByPlaceholder('example@mail.com').fill('tomeru@example.com');
  for (const 字 of ['に同意します', '部員の氏名を登録する前に']) {
    const 所 = page.getByText(字, { exact: false }).first();
    await 所.scrollIntoViewIfNeeded();
    const 枠 = await 所.boundingBox();
    await page.mouse.click(Math.round(枠.x - 14), Math.round(枠.y + 枠.height / 2));
  }
  await page.getByText('確認のメールを送る', { exact: true }).click();
  await expect(page.getByTestId('アプリの窓').or(page.getByTestId('アプリの帯'))).toContainText(文);
  expect(送った).toEqual([]);

  // メールを送ったあとに止まった人。リンクは 1 回しか使えないので、使わずに断る
  const 印 = new URLSearchParams({
    touroku: '1',
    d: '見本弓道部',
    s: '大学',
    e: 'tomeru@example.com',
    mode: 'signIn',
    oobCode: 'mada-tsukatte-inai',
    apiKey: 'k',
    lang: 'ja',
  });
  await page.goto('/?' + 印.toString());
  const 窓 = page.getByTestId('パスワードを決めて作る窓');
  await 窓.getByPlaceholder('6文字以上').fill('Tomeru-2026');
  await expect(窓.getByTestId('止めの札')).toHaveText(文);
  await 窓.getByText('団体を作る', { exact: true }).click();
  await expect(窓.getByText('いまは作れません。', { exact: false })).toBeVisible();
  await 撮る(page, '止め-登録のリンク', 情報);
  expect(リンクで入った).toEqual([]);

  // 戻したら、同じ窓から続けられる（このリンクは偽物なので、入ろうとして「使えません」になる）
  場.印 = {};
  await 窓.getByText('団体を作る', { exact: true }).click();
  await expect(窓.getByText('このリンクは使えません', { exact: true })).toBeVisible({ timeout: 30_000 });
  expect(リンクで入った.length).toBe(1);
});

test('お知らせ：配信なしのお知らせが窓に混ざり、チェックを入れて閉じると、次に新しいものが来るまで出ない', async ({
  page,
}, 情報) => {
  test.setTimeout(180_000);
  const 出した = Date.now() - 時;
  const 一つ目 = {
    id: 'n1',
    at: 出した,
    題: '年末年始のお問い合わせについて',
    点: [
      '12月29日から1月3日までにいただいたお問い合わせには、1月4日から順にお返事します。',
      '記録やAIチャットは、いつもどおり使えます。',
    ],
  };
  const 場 = await 印を決める(page, { お知らせ: [] });
  await 新しい団体で入る(page);
  const 題 = page.getByText('年末年始のお問い合わせについて', { exact: true });
  const 線 = page.getByText('ここから下は前回までのお知らせ', { exact: true });
  await page.waitForTimeout(3500);
  await expect(page.getByText('次のお知らせが来るまで表示しない', { exact: true })).toHaveCount(0);

  場.印 = { お知らせ: [一つ目] };
  await page.reload();
  await expect(題).toBeVisible({ timeout: 30_000 });
  await expect(線).toBeVisible();
  expect((await 題.boundingBox()).y).toBeLessThan((await 線.boundingBox()).y);
  await 撮る(page, 'お知らせの窓', 情報);
  await page.getByText('次のお知らせが来るまで表示しない', { exact: true }).click();
  await page.getByText('閉じる', { exact: true }).click();
  await expect(題).toHaveCount(0);
  await 窓の履歴が消えるまで待つ(page);

  // 直しただけでは出ない
  場.印 = { お知らせ: [{ ...一つ目, 題: '年末年始のお問い合わせについて（追記）' }] };
  await page.reload();
  await 入り口が決まるまで待つ(page);
  await page.waitForTimeout(5000);
  await expect(page.getByText('次のお知らせが来るまで表示しない', { exact: true })).toHaveCount(0);

  // 新しいものが出たら、また出る。読んだものは線の下
  場.印 = { お知らせ: [{ id: 'n2', at: 出した + 1000, 題: '二つ目', 点: ['点'] }, 一つ目] };
  await page.reload();
  await expect(page.getByText('二つ目', { exact: true })).toBeVisible({ timeout: 30_000 });
  expect((await 題.boundingBox()).y).toBeGreaterThan((await 線.boundingBox()).y);
  expect(await page.evaluate(() => localStorage.getItem('whatsNewDismissedVersion'))).toBe(お知らせの版);
});

test('画面ごとの回数：タブを回って裏に回ると、団体と回数だけが 1 回届く', async ({ page }) => {
  test.skip(process.env.FB_EMULATOR !== '1', '届いた数は、手元の中継の代わりからしか読めない');
  test.setTimeout(180_000);
  await 印を決める(page);
  const 団体 = await 新しい団体で入る(page);
  for (const タブ of ['履歴', '分析', '履歴']) {
    await page.getByText(タブ, { exact: true }).first().click();
    await page.waitForTimeout(500);
  }
  await page.getByTestId('AIを開く').click();
  await 裏にする(page, true);
  const 届いた = async () =>
    (await (await fetch('http://127.0.0.1:8788/__kaisu')).json())
      .map((字) => JSON.parse(字))
      .filter((体) => 体.団体 === 団体);
  await expect.poll(async () => (await 届いた()).length, { timeout: 10_000 }).toBe(1);
  expect((await 届いた())[0]).toEqual({ 団体, 数: { 記録: 1, 履歴: 2, 分析: 1, AI: 1 } });
  // 増えていなければ、次に裏に回っても送らない
  await 裏にする(page, false);
  await 裏にする(page, true);
  await page.waitForTimeout(1000);
  expect((await 届いた()).length).toBe(1);
});

test('AI チャットの「やめる」：答えを待つあいだも、混んでいて待ち直すあいだも止められ、打った文が欄に戻る', async ({
  page,
}, 情報) => {
  await 印を決める(page);
  let 頼んだ = 0;
  let 混んでいる = false;
  await page.route('**/v1beta/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    頼んだ++;
    // 混んでいないときは、答えを返さないままにする
    if (混んでいる)
      return route.fulfill({
        status: 429,
        headers: 見出し,
        json: { error: { code: 429, message: '混んでいます', status: 'RESOURCE_EXHAUSTED' } },
      });
  });
  const 便り = [];
  page.on('request', (頼み) => {
    if (頼み.postData()?.includes('errorReports')) 便り.push(頼み.url());
  });
  await 新しい団体で入る(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await page.getByTestId('AIを開く').click();
  const 欄 = page.getByLabel('AIへの質問');
  const やめる = page.getByTestId('AIをやめる');
  for (const 混む of [false, true]) {
    混んでいる = 混む;
    const 前 = 頼んだ;
    await 確かに打つ(欄, '今月の調子は？');
    await page.getByTestId('AIに送る').click();
    await expect(やめる).toBeVisible();
    await expect.poll(() => 頼んだ, { timeout: 15_000 }).toBeGreaterThan(前);
    if (混む) await expect(page.getByText(/秒後にもう一度送ります/)).toBeVisible({ timeout: 15_000 });
    await 撮る(page, `AIをやめる-${混む ? '混み' : '待ち'}`, 情報);
    const 数 = 頼んだ;
    await やめる.click();
    await expect(page.getByTestId('AIに送る')).toBeVisible({ timeout: 3000 });
    await expect(欄).toHaveValue('今月の調子は？');
    await expect(page.getByText('考え中', { exact: false })).toHaveCount(0);
    await expect(
      page.getByText('やめました', { exact: true }),
      '読み上げが「答えが届きました」になる'
    ).toHaveCount(1);
    // 聞いたことは会話に残らない（欄の中の 1 つだけ）・送り直さない
    await expect(page.getByText('今月の調子は？', { exact: true }).locator('visible=true')).toHaveCount(
      await 欄.evaluate((e) => (e.textContent ? 1 : 0))
    );
    await page.waitForTimeout(1500);
    expect(頼んだ, 'やめたのに送り直した').toBe(数);
  }
  expect(便り, 'やめただけなのに、不具合として知らせた').toEqual([]);
});

test('AI チャット：証が断られたら（401）、取り直して 1 回だけ送り直す。2 度目も断られたら止まる', async ({
  page,
}) => {
  await 印を決める(page);
  let 頼んだ = 0;
  let ずっと断る = false;
  await page.route('**/v1beta/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    頼んだ++;
    if (ずっと断る || 頼んだ === 1)
      return route.fulfill({ status: 401, headers: 見出し, json: { error: 'App Check の印がありません' } });
    return route.fulfill({
      headers: { ...見出し, 'content-type': 'text/event-stream' },
      body: `data: ${JSON.stringify({
        candidates: [
          { content: { role: 'model', parts: [{ text: '送り直しの答えです。' }] }, finishReason: 'STOP' },
        ],
      })}\n\n`,
    });
  });
  await 新しい団体で入る(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await page.getByTestId('AIを開く').click();
  const 欄 = page.getByLabel('AIへの質問');
  await 確かに打つ(欄, '的中とは？');
  await page.getByTestId('AIに送る').click();
  await expect(page.getByText('送り直しの答えです。')).toBeVisible({ timeout: 30_000 });
  expect(頼んだ).toBe(2);

  ずっと断る = true;
  await 確かに打つ(欄, 'もう一度');
  await page.getByTestId('AIに送る').click();
  await expect.poll(() => 頼んだ, { timeout: 30_000 }).toBe(4);
  await expect(page.getByTestId('AIに送る')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  expect(頼んだ, '断られ続けているのに送り続けた').toBe(4);
});
