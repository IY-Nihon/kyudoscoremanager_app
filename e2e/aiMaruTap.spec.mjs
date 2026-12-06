/**
 * AI の丸（右下に浮くボタン）を指で押したとき、丸の下の画面まで押されないことの検査。
 *
 *   npx playwright test e2e/aiMaruTap.spec.mjs --project=スマホ --project=iPhone
 *
 * ■ なぜ入れたか（2026-12-06 本人「チャットボットを押すと、その下にある履歴や個人の詳細もタップされる」）
 * 丸は指で動かせるので、押したかどうかは指を離したとき（touchend）に決めて窓を開く（src/AIChatBot.js）。
 * ブラウザは指を離したあと、同じ位置へ「クリック」を送る。12/3 から窓を開くと同時に丸を消しているので、
 * そのクリックが丸の下に当たり、履歴の記録の詳細が開いたり、分析の「卒業生を表示」が入ったりした
 * （react-native-web の押す部品は click だけで押されたことになる。PressResponder の onClick）。
 *
 * 丸の下に何があるかは、団体の記録の数や画面の大きさで変わる。そこで「丸の外へクリックが届かない」ことを見る。
 * ほかの検査は丸を .click()（マウスの動き）で押すので、この取りこぼしは捕まらなかった。
 * 指で押せる機種（スマホ・iPhone）だけで流す。団体には書き込まない（開いて閉じるだけ）。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ } from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

const 団体 = '100001';
test.use({ storageState: 'e2e/.auth/100001.json' });

async function 入る(page) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  const 番号欄 = page.getByPlaceholder('例: 123456');
  if (await 番号欄.isVisible().catch(() => false)) {
    await 番号欄.click();
    await 番号欄.pressSequentially(団体, { delay: 20 });
    const 合言葉欄 = page.locator('input[type="password"]').first();
    await 合言葉欄.click();
    await 合言葉欄.pressSequentially(検証のパスワード(), { delay: 20 });
    await page.getByText('ログイン', { exact: true }).click();
    await 入り口が決まるまで待つ(page);
  }
}

for (const タブ of ['履歴', '分析']) {
  test(`${タブ}：AI の丸を指で押すと窓が開き、クリックは丸の外へ抜けない`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, '指で押せる機種だけ（パソコンはマウスで押すので起きない）');
    test.setTimeout(120_000);
    await 入る(page);
    await page.getByText(タブ, { exact: true }).first().click();
    const 丸 = page.getByTestId('AIを開く');
    await expect(丸, 'AIの入口が見つからない').toBeVisible({ timeout: 20_000 });
    // 丸の外に届いたクリックを控える（いちばん先に受けるよう、document の捕まえる段で聞く）
    await page.evaluate(() => {
      globalThis.__抜けたクリック = [];
      document.addEventListener(
        'click',
        (出来事) => {
          const 丸 = document.querySelector('[data-testid="AIを開く"]');
          if (丸 && 丸.contains(出来事.target)) return;
          const 字 = (出来事.target && 出来事.target.innerText) || '';
          globalThis.__抜けたクリック.push(字.replace(/\s+/g, ' ').trim().slice(0, 40) || '(字なし)');
        },
        true
      );
    });
    await 丸.tap();
    await expect(page.getByText('こんなことが聞けます'), 'AIの窓が開かない').toBeVisible({ timeout: 20_000 });
    // 抜けるクリックは指を離した直後に来る。窓が開き終わるまで待ってから数える
    await page.waitForTimeout(600);
    expect(
      await page.evaluate(() => globalThis.__抜けたクリック),
      '丸の外へクリックが抜けた（丸の下の行や切り替えまで押される）'
    ).toEqual([]);
  });
}
