// 立ち順の写真を Gemini Decision で読む道（src/ocr/tachijunDecision.js。12/19 から本番も）を、画面から通す（2026-12-20 本人「足す」）。
// 中継の答えは差し替える（本物の枠を使わない）。Decision の偽の答えは、問いの中の名前（「部員1」など）から作る。
// 1. 名簿の部員だけなら Decision だけで並ぶ（今までの読み方は呼ばない）
// 2. 名簿にない名前がありそう（soto）なら、今までの読み方へ切り替わる
// 3. 写っているかもしれない部員は確かめの画面の下に出て、押すと入れる所を選んで入れられる
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

/** 写真に写っている並び（大前から。立ごと。写真では右端の大前から左へ並ぶ）。団体 100007 の部員は 4 人 */
const 四人 = [
  ['部員1', '部員2'],
  ['部員3', '部員4'],
];

/** 問いの文から「名前」を取る */
const 名を取る = (文) => ((文 || '').match(/「([^」]+)」/) || [])[1] || '';

/**
 * Decision の偽の答え。
 * @param {{外: number, かも?: string, 立たち?: string[][]}} 設定 外 … 名簿にない名前がある度。かも … 端の拾いで弱く答える人（写っているかもしれない部員）。立たち … 写っている並び（既定は 4 人）
 */
function 偽の答え(問いたち, 設定) {
  const 立たち = 設定.立たち || 四人;
  const 並び = 立たち.flat();
  const answers = {};
  for (const [鍵, 問] of Object.entries(問いたち)) {
    const 名 = 名を取る(問.instructions);
    const 位 = 並び.indexOf(名);
    const 居る = 位 >= 0;
    const 名の鍵 = (探す) =>
      Object.entries(問.criteria || {}).find(([, 値]) => 値 === 探す || 名を取る(`「${値}」`) === 探す)?.[0];
    if (鍵 === 'soto') answers[鍵] = { noul: 設定.外 };
    else if (鍵 === 'katachi')
      answers[鍵] = { choice: 'fuda', confidence: 0.99, probabilities: { fuda: 0.99 } };
    else if (/^u/.test(鍵)) answers[鍵] = { noul: 居る ? 0.99 : 0.01 };
    else if (/^[kd]/.test(鍵)) answers[鍵] = { noul: 0.01 };
    else if (/^x/.test(鍵)) answers[鍵] = { noul: 0.01 };
    else if (/^z/.test(鍵)) answers[鍵] = { probabilities: 居る ? { hikite: 0.99 } : { nai: 0.99 } };
    else if (/^[nm]/.test(鍵)) {
      // 写真では大前が右端なので、n（すぐ左どなり）は並びで 1 つ後・m（すぐ右どなり）は 1 つ前。立をまたいでも横の並びは続く
      const 先 = 鍵[0] === 'n' ? 並び[位 + 1] : 並び[位 - 1];
      const c = (先 && 名の鍵(先)) || (鍵[0] === 'n' ? 'zowari' : 'zhajime');
      answers[鍵] = { choice: c, confidence: 0.98, probabilities: { [c]: 0.98 } };
    } else if (/^t/.test(鍵)) {
      const 立 = 立たち.findIndex((t) => t.includes(名)) + 1 || 1;
      answers[鍵] = { choice: 't' + 立, confidence: 0.9, probabilities: { ['t' + 立]: 0.9 } };
    } else if (/^f/.test(鍵)) {
      // すぐ右どなりに立の札があるのは、2 つ目からの立の大前（立の右端）
      const 右端 = 立たち.some((t, i) => i > 0 && t[0] === 名);
      const 札 = Object.keys(問.criteria || {}).find((c) => /^b/.test(c) && c !== 'b1') || 'b2';
      answers[鍵] = { probabilities: 右端 ? { [札]: 0.95 } : { hito: 0.9, other: 0.1 } };
    } else if (/^e/.test(鍵)) {
      const c = 設定.かも && 名の鍵(設定.かも);
      answers[鍵] = c ? { choice: c, confidence: 0.5 } : { choice: 'zz', confidence: 0.99 };
    } else answers[鍵] = { noul: 0.01, choice: 'other', confidence: 0.5, probabilities: {} };
  }
  return { answers };
}

/** 今までの読み方（指示文）の返事。名簿にない「架空一」も入れる */
const 今までの返事 = {
  tachi: [
    { fuda: '壱', row: 1, seats: [] },
    { fuda: '', row: 1, seats: ['部員1', '部員2'] },
    { fuda: '弐', row: 1, seats: [] },
    { fuda: '', row: 1, seats: ['部員3', '架空一'] },
  ],
};

async function 入る(page, 設定) {
  const 呼んだ = { decisions: 0, 今まで: 0 };
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\/decisions/, (route) => {
    呼んだ.decisions++;
    const 体 = JSON.parse(route.request().postData() || '{}');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(偽の答え(体.questions || {}, 設定)),
    });
  });
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\/models\/[^/]+:generateContent/, (route) => {
    呼んだ.今まで++;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        candidates: [
          {
            content: { role: 'model', parts: [{ text: JSON.stringify(今までの返事) }] },
            finishReason: 'STOP',
          },
        ],
      }),
    });
  });
  // 改善のための保存は本物へ送らない
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/hozon/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: '{"ok":true}',
    })
  );
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, '100007', 検証のパスワード());
  return 呼んだ;
}

async function 読む(page) {
  await page.getByText('画像', { exact: true }).first().click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('画像を選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await page.getByText('この画像で解析する', { exact: true }).click();
  await expect(page.getByText('記録表に反映する', { exact: true })).toBeVisible({ timeout: 60_000 });
}

/** 記録表の並び（人・区切り｜） */
function 並びを読む(page) {
  return page.evaluate(() => {
    const s =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        .state || {};
    return (s.archers || []).map((a) => (a.isSeparator ? '|' : a.isTotalCalculator ? '計' : a.name || '空'));
  });
}

test.describe('立ち順を Decision で読む', () => {
  test.use({ storageState: 'e2e/.auth/100007.json' });

  test('名簿の部員だけなら Decision だけで並び、反映すると立ごとに区切りが入る', async ({ page }) => {
    test.setTimeout(180_000);
    const 呼んだ = await 入る(page, { 外: 0.02 });
    await 読む(page);
    await page.getByText('記録表に反映する', { exact: true }).click();
    await expect.poll(() => 並びを読む(page)).toEqual(['部員1', '部員2', '|', '部員3', '部員4', '|']);
    expect(呼んだ.decisions, 'Decision の頼みは 3 回まで').toBeLessThanOrEqual(3);
    expect(呼んだ.decisions).toBeGreaterThan(0);
    expect(呼んだ.今まで, '今までの読み方を呼んだ').toBe(0);
  });

  test('名簿にない名前がありそうなら、今までの読み方へ切り替わり、その名前は残る', async ({ page }) => {
    test.setTimeout(180_000);
    const 呼んだ = await 入る(page, { 外: 0.95 });
    await 読む(page);
    expect(呼んだ.decisions, '1 回目で切り替わっていない').toBe(1);
    expect(呼んだ.今まで).toBeGreaterThan(0);
    await expect(page.getByText('架空一', { exact: false }).first()).toBeVisible();
  });

  test('写っているかもしれない部員は下に出て、押すと入れる所を選んで入れられる', async ({ page }) => {
    test.setTimeout(180_000);
    await 入る(page, { 外: 0.02, かも: '部員4', 立たち: [['部員1', '部員2'], ['部員3']] });
    await 読む(page);
    await expect(page.getByText('写っているかもしれない部員', { exact: false })).toBeVisible();
    await page.getByText('＋ 部員4', { exact: true }).click();
    const 入れる所 = page.getByLabel('ここに入れる');
    await expect(入れる所.first()).toBeVisible();
    await 入れる所.last().click();
    await page.getByText('記録表に反映する', { exact: true }).click();
    await expect.poll(() => 並びを読む(page)).toEqual(['部員1', '部員2', '|', '部員3', '部員4', '|']);
  });

  test('名前を動かしかけて、写っているかもしれない部員を選び直すと、選んだ部員が入る（12/24）', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await 入る(page, { 外: 0.02, かも: '部員4', 立たち: [['部員1', '部員2'], ['部員3']] });
    await 読む(page);
    await page.locator('#kakunin-seki-0-0').getByText('部員1', { exact: true }).click();
    await page.getByText('この名前を動かす', { exact: true }).click();
    await expect(page.getByText('部員1を入れる所の ＋ を押してください', { exact: true })).toBeVisible();
    await page.getByText('＋ 部員4', { exact: true }).click();
    await expect(page.getByText('部員1を入れる所の ＋ を押してください', { exact: true })).toHaveCount(0);
    await page.getByLabel('ここに入れる').last().click();
    await page.getByText('記録表に反映する', { exact: true }).click();
    await expect.poll(() => 並びを読む(page)).toEqual(['部員1', '部員2', '|', '部員3', '部員4', '|']);
  });

  test('名前を押して「この名前を動かす」→ ＋ で、別の立の終わりへ動く', async ({ page }) => {
    test.setTimeout(180_000);
    await 入る(page, { 外: 0.02 });
    await 読む(page);
    await page.locator('#kakunin-seki-0-0').getByText('部員1', { exact: true }).click();
    await page.getByText('この名前を動かす', { exact: true }).click();
    await page.getByLabel('ここに入れる').last().click();
    await page.getByText('記録表に反映する', { exact: true }).click();
    await expect.poll(() => 並びを読む(page)).toEqual(['部員2', '|', '部員3', '部員4', '部員1', '|']);
  });

  test('名前を動かして立が空になっても、立の番号は詰めて出る（12/24）', async ({ page }) => {
    test.setTimeout(180_000);
    await 入る(page, { 外: 0.02, 立たち: [['部員1'], ['部員2', '部員3', '部員4']] });
    await 読む(page);
    await expect(page.getByText('弐之立', { exact: true })).toBeVisible();
    await page.locator('#kakunin-seki-0-0').getByText('部員1', { exact: true }).click();
    await page.getByText('この名前を動かす', { exact: true }).click();
    await page.getByLabel('ここに入れる').last().click();
    await expect(page.getByText('壱之立', { exact: true })).toBeVisible();
    await expect(page.getByText('弐之立', { exact: true })).toHaveCount(0);
    await page.getByText('記録表に反映する', { exact: true }).click();
    await expect.poll(() => 並びを読む(page)).toEqual(['部員2', '部員3', '部員4', '部員1', '|']);
  });

  // お知らせに載せる操作（長押しして動かす）。マウスと、指（作れる Chromium だけ）の両方
  for (const 指 of [false, true])
    test(`名前を長押しして、${指 ? '指' : 'マウス'}で別の立の終わりへ動かす（12/24）`, async ({
      page,
      browserName,
    }) => {
      test.skip(指 && browserName !== 'chromium', '指の動きを作れない');
      test.setTimeout(180_000);
      await 入る(page, {
        外: 0.02,
        立たち: [
          ['部員1', '部員2'],
          ['部員3', '部員4'],
        ],
      });
      await 読む(page);
      const 元 = page.locator('#kakunin-seki-0-0').getByText('部員1', { exact: true });
      await expect(元).toBeVisible();
      await page.waitForTimeout(800);
      const a = await 元.boundingBox();
      const b = await page.locator('#kakunin-seki-1-1').boundingBox();
      const 始 = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
      const 先 = { x: b.x + b.width - 3, y: b.y + b.height / 2 };
      const 間 = [0.3, 0.6, 1].map((r) => ({ x: 始.x + (先.x - 始.x) * r, y: 始.y + (先.y - 始.y) * r }));
      const 知らせ = page.getByText('入れたい所まで動かして離してください', { exact: true });
      if (指) {
        const cdp = await page.context().newCDPSession(page);
        const 送る = (type, 点) =>
          cdp.send('Input.dispatchTouchEvent', { type, touchPoints: 点 ? [点] : [] });
        await 送る('touchStart', 始);
        await expect(知らせ).toBeVisible();
        for (const 点 of 間) await 送る('touchMove', 点);
        await 送る('touchEnd');
      } else {
        await page.mouse.move(始.x, 始.y);
        await page.mouse.down();
        await expect(知らせ).toBeVisible();
        for (const 点 of 間) await page.mouse.move(点.x, 点.y);
        await page.mouse.up();
      }
      await expect(知らせ).toHaveCount(0);
      await page.getByText('記録表に反映する', { exact: true }).click();
      await expect.poll(() => 並びを読む(page)).toEqual(['部員2', '|', '部員3', '部員4', '部員1', '|']);
    });
});
