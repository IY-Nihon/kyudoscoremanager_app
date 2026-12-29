/**
 * 名簿からまとめて登録（src/MeiboHajime.js・src/MeiboModal.js）が、どの大きさの画面でも押せて流せるか（2026-12-29 本人
 * 「丸角スマホや内カメラ、日時やバッテリーの端末バナーに干渉されボタンやスクロールなどができないなどのレスポンシブも確認して」）。
 *
 * 大きさは、時計や電池の帯・切り欠き・ホームバー・ブラウザの帯を引いた、ページに残る分。アプリは viewport-fit=cover を
 * 付けていないので、ブラウザがその分を避けて置く。見るのは次の 3 つ
 *   ① 押す物ぜんぶ：その真ん中を押すと、ほかの物に当たらずその物に当たる・横にはみ出さない・指で押せる大きさがある
 *   ② 指で流して、いちばん下の人まで行ける（Chromium だけ。WebKit は指もホイールも作れないので、流す所を直に動かす。
 *      本物の Safari の指は e2e/ios/tashikame.mjs で見る）
 *   ③ いちばん下のボタンが、画面の下の端（ホームバーの所）から離れている
 */
import { test, expect } from '@playwright/test';
import { 案内を止める } from './helpers.mjs';

const 大きさたち = [
  ['iPhone SE（初代）', 320, 454],
  ['iPhone の拡大表示・Safari', 320, 500],
  ['iPhone SE・Safari', 375, 553],
  ['iPhone 15・Safari', 393, 659],
  ['iPhone 15・ホーム画面から', 393, 759],
  ['iPhone 15・横・Safari', 734, 331],
  ['iPhone SE・横・Safari', 667, 281],
  ['Android 小・Chrome', 360, 560],
  ['Android・横・Chrome', 740, 290],
  ['Android 16・切り欠き・横', 576, 308],
  ['折りたたみ（閉じた）', 280, 565],
  ['折りたたみ（開いた）', 717, 700],
  ['iPad・縦', 820, 1106],
  ['iPad・横', 1180, 746],
];

const 名たち = Array.from({ length: 24 }, (_, 番) => `部員 ${番 + 1}`);
const 答え = {
  members: 名たち.map((name, 番) => ({
    name,
    grade: 番 < 2 ? '' : `${(番 % 4) + 1}年`,
    gender: 番 % 2 ? '女' : '男',
  })),
  excluded: [{ name: '林 蓮', reason: '退部' }],
  questions: ['3年と4年の境目が読み取りにくいです'],
};
const 名簿 = `1年 2年 3年 4年 男 女 林 蓮 退部\n${名たち.join('\n')}`;

/** 根 の中の押す物を、見える所まで流してから 1 つずつ確かめ、だめな物を返す */
const だめな物 = (page, 根) =>
  page.evaluate(async (根) => {
    const 幅 = document.documentElement.clientWidth;
    const 高 = document.documentElement.clientHeight;
    const 出 = [];
    const 元 = [...document.querySelectorAll(根)].filter((e) => e.getClientRects().length).pop();
    if (!元) return [`${根} が無い`];
    for (const 物 of 元.querySelectorAll(
      '[role="button"],[role="radio"],[tabindex="0"],button,input,textarea'
    )) {
      if (!物.getClientRects().length) continue;
      物.scrollIntoView({ block: 'nearest' });
      await new Promise((解く) => requestAnimationFrame(() => requestAnimationFrame(解く)));
      const 箱 = 物.getBoundingClientRect();
      const 名 = 物.getAttribute('aria-label') || 物.textContent || 物.placeholder;
      const x = 箱.left + 箱.width / 2;
      const y = 箱.top + 箱.height / 2;
      const 当たり = document.elementFromPoint(x, y);
      if (箱.left < -0.5 || 箱.right > 幅 + 0.5) 出.push(`${名}：横にはみ出す`);
      if (y < 0 || y > 高) 出.push(`${名}：画面の外`);
      else if (!当たり || !(物.contains(当たり) || 当たり.contains(物))) 出.push(`${名}：ほかの物が重なる`);
      if (箱.height < 38 || 箱.width < 38) 出.push(`${名}：小さい ${箱.width | 0}x${箱.height | 0}`);
    }
    // 字：狭くて 3 行を超えて折れない・流しても届かない所に無い
    for (const 字 of 元.querySelectorAll('[dir="auto"]')) {
      if (!字.getClientRects().length || !字.textContent.trim() || 字.children.length) continue;
      const 箱 = 字.getBoundingClientRect();
      const 行 = 箱.height / (parseFloat(getComputedStyle(字).lineHeight) || 20);
      if (行 > 3.5 && 箱.width < 120) 出.push(`${字.textContent}：縦に折れる`);
      字.scrollIntoView({ block: 'center' });
      const 今 = 字.getBoundingClientRect();
      const 当たり = document.elementFromPoint(今.left + 4, 今.top + 3);
      if (!当たり || !(元.contains(当たり) || 当たり.contains(元)))
        出.push(`${字.textContent}：隠れて読めない`);
    }
    if (document.documentElement.scrollWidth > 幅 + 1) 出.push('ページが横に流れる');
    return [...new Set(出)];
  }, 根);

test.describe('画面の大きさ', () => {
  test.use({ storageState: 'e2e/.auth/100005.json' });
  for (const [大, width, height] of 大きさたち)
    test(`名簿からまとめて登録が押せて流せる：${大}`, async ({ page, browserName }, 情報) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await 案内を止める(page);
      await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\//, (経路) =>
        経路.request().method() !== 'POST'
          ? 経路.fallback()
          : 経路.fulfill({
              headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
              body: JSON.stringify({
                candidates: [{ content: { parts: [{ text: JSON.stringify(答え) }] } }],
              }),
            })
      );
      await page.goto('/');
      const 貼る札 = page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true });
      await expect(貼る札).toBeVisible({ timeout: 40_000 });
      const だめ = [];
      const 記す = async (場, 根) => {
        for (const 文 of await だめな物(page, 根)) だめ.push(`${大}・${場}：${文}`);
        if (process.env.SHOT_DIR)
          await page.screenshot({
            path: `${process.env.SHOT_DIR}/hashi-${情報.project.name}-${大}-${場}.png`,
          });
      };
      await 記す('1はじめ', '[data-testid="はじめの名簿"]');
      await 貼る札.click();
      await page.waitForTimeout(500);
      await page.getByTestId('名簿の欄').fill(名簿);
      await 記す('2貼る', '[data-testid="名簿の窓"]');
      await page.getByTestId('名簿を読み取る').click();
      const 登録 = page.getByTestId('名簿を登録する');
      await expect(登録).toBeVisible({ timeout: 20_000 });
      // ③ 下の端から離れている
      const 箱 = await 登録.boundingBox();
      if (height - (箱.y + 箱.height) < 12) だめ.push(`${大}：登録のボタンが下の端に近い`);
      // ② 指で流す
      const 窓 = await page.getByTestId('名簿の窓').boundingBox();
      const x = 窓.x + 窓.width / 2;
      const 上 = 窓.y + 58 + 12;
      const 下 = 箱.y - 24;
      const 最後 = page.getByTestId('登録しない人').getByText('登録する', { exact: true });
      const 見える = () =>
        最後.evaluate((物) => {
          const 箱 = 物.getBoundingClientRect();
          return 物.contains(document.elementFromPoint(箱.left + 箱.width / 2, 箱.top + 箱.height / 2));
        });
      const 指 = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
      let 回 = 0;
      for (; 回 < 60 && !(await 見える()); 回++) {
        if (指) {
          const 打つ = (type, y) =>
            指.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
          await 打つ('touchStart', 下);
          for (let 歩 = 1; 歩 <= 6; 歩++) await 打つ('touchMove', 下 - ((下 - 上) * 歩) / 6);
          await 打つ('touchEnd');
        } else {
          await 最後.evaluate((物) => {
            let 親 = 物.parentElement;
            while (
              親 &&
              !(親.scrollHeight > 親.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(親).overflowY))
            )
              親 = 親.parentElement;
            if (親) 親.scrollTop += 200;
          });
        }
        await page.waitForTimeout(60);
      }
      if (!(await 見える())) だめ.push(`${大}：いちばん下まで流せない`);
      await 記す('3確かめる', '[data-testid="名簿の窓"]');
      // 真ん中と、いちばん下の人を開く。4 つの物（名前・学年・性別・完了）が押せる
      for (const 名 of ['部員 9', '部員 24']) {
        await page.getByLabel(`${名}を直す`, { exact: true }).click();
        await page.waitForTimeout(400);
        const 完了 = page.getByText('完了', { exact: true });
        if (height > 400)
          await expect(完了, `${大}：${名}を開いたら 完了 が見えない`).toBeInViewport({ ratio: 1 });
        await 記す(`4直す-${名}`, '[data-testid="名簿の窓"]');
        await 完了.click();
      }
      await page.getByTestId('名簿の窓').getByLabel('閉じる').click();
      await page.waitForTimeout(400);
      await 記す('5聞く窓', '[data-testid="アプリの窓"]');
      await page.getByTestId('アプリの窓').getByText('閉じる', { exact: true }).click();
      await expect(page.getByTestId('名簿の窓')).toHaveCount(0);
      expect(だめ.join('\n')).toBe('');
    });
});
