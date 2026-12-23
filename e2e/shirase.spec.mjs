/**
 * 運営からの印（2026-12-23。src/shirase.js・ShiraseObi.js・WhatsNewModal.js・kaisu.js）。
 *
 *   npm run e2e:emu -- e2e/shirase.spec.mjs
 *   SHOT_DIR=撮る先 … 画面の写真を撮る
 *
 * 見たいこと：
 *   ・画面の上の帯が、配信なしで出る・閉じられる・触っている最中には出ない
 *   ・AI を止めているあいだ、押す前に分かる。戻したら、読み込み直さなくても使える。断られても待たされない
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
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る } from './emu-dantai.mjs';

test.skip(process.env.FB_EMULATOR !== '1', '団体を作るので、手元のエミュレーターだけで流す');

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

async function 新しい団体で入る(page) {
  const 団体 = await 検査の団体を作る('shirase');
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  return 団体;
}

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
  await expect(page.getByPlaceholder('例: 123456')).toBeVisible({ timeout: 30_000 });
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
  await expect(page.getByPlaceholder('例: 123456')).toBeVisible({ timeout: 30_000 });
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
  // 窓は、閉じるときに積んだ履歴を自分で戻す（src/backToClose.js）。戻り終わる前に読み込み直すと、読み込みがやめになる
  await expect
    .poll(() => page.evaluate(() => !(window.history.state && window.history.state.__窓)))
    .toBe(true);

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
