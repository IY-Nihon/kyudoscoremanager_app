/**
 * 2027-01-02 昼に本人と決めた画面の直し（個人の分析の数字と弓具・予定表を保存したあとの月）。
 *
 *   npm run e2e:emu -- e2e/gamen6.spec.mjs --project=スマホ
 */
import { test, expect } from '@playwright/test';
import {
  お試しに入る,
  お試しで管理者モードにする,
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
} from './helpers.mjs';

test.describe('個人ログイン', () => {
  test.use({ storageState: 'e2e/.auth/100002-個人.json' });
  test('分析：図の点を押すと上の数字もその期間になり、もう一度押すと戻る。弓具を変えた前後も出る', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await 案内を止める(page);
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    // 雲の受け取りが落ち着いてから、自分の記録 2 日ぶんと弓具を端末に置く（役は「部員（自分）」にする）。秒だけで待つと、
    // 本物の雲では名簿が届く前に置いてしまい、弓具が付かなかった（2027-01-02）
    await page.waitForFunction(
      () => {
        for (let i = 0; i < 9999; i++) {
          let m;
          try {
            m = globalThis.__r(i);
          } catch {
            return false;
          }
          const 店 = m && m.useScoreStore;
          if (!店 || !店.getState) continue;
          const { members, myMemberId } = 店.getState();
          return (members || []).some((部員) => 部員.id === myMemberId);
        }
        return false;
      },
      null,
      { timeout: 30_000, polling: 300 }
    );
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
      for (let i = 0; i < 9999; i++) {
        let m;
        try {
          m = globalThis.__r(i);
        } catch {
          break;
        }
        const 店 = m && m.useScoreStore;
        if (!店 || !店.getState) continue;
        const { members, myMemberId, myMemberName } = 店.getState();
        const 記録 = (id, 前, 中り) => ({
          id,
          title: id,
          date: Date.now() - 前 * 86400000,
          shotsPerRound: 8,
          includeInStats: true,
          archers: [
            {
              id: 'a',
              name: myMemberName,
              memberId: myMemberId,
              marks: Array.from({ length: 8 }, (無, 番) => (番 < 中り ? '○' : '×')),
            },
          ],
        });
        const 弓具 = [{ id: 'e1', date: Date.now() - 30 * 86400000, weight: 13, note: '' }];
        店.setState({
          役の設定: null,
          sessions: [記録('新しい日', 1, 2), 記録('古い日', 3, 6)],
          members: members.map((部員) => (部員.id === myMemberId ? { ...部員, equipments: 弓具 } : 部員)),
        });
        break;
      }
    });
    await page.getByRole('tab', { name: '分析' }).click();
    await page.getByText('すべて', { exact: true }).locator('visible=true').first().click();
    await expect(page.getByText('マイ・パフォーマンス統計', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    // 記録にタグが付いていないので、タグの欄は出ない
    await expect(page.getByText('タグフィルター', { exact: true }).locator('visible=true')).toHaveCount(0);
    const 上 = page.getByTestId('自分の上の数字');
    const 全部 = await 上.innerText();
    const 点 = page.getByTestId('推移の点-0');
    await 点.click();
    const 詳細 = page.getByText(/^[\d/]+.* の詳細$/);
    await expect(詳細).toBeVisible();
    const 期間 = (await 詳細.innerText()).replace(' の詳細', '');
    await expect(上).toContainText(期間);
    // 上の射数は、その期間の記録の射数の合計
    const 合計 = await page
      .getByText(/^\d+\/\d+ \(\d+%\)$/)
      .evaluateAll((たち) => たち.reduce((和, e) => 和 + Number(/\/(\d+)/.exec(e.textContent)[1]), 0));
    expect(Number(/\/\s*(\d+)/.exec((await 上.innerText()).replace(期間, ''))[1])).toBe(合計);
    await 点.click();
    await expect(詳細).toHaveCount(0);
    expect(await 上.innerText()).toBe(全部);
    await expect(page.getByTestId('自分の弓具の前後')).toContainText('13kg へ');
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/kojin-bunseki.png` });
  });
});

test.describe('お試し', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('予定表：見ている月と違う月の予定を保存すると、その月のカレンダーへ動く', async ({ page }) => {
    test.setTimeout(120_000);
    await お試しに入る(page, '大学');
    await お試しで管理者モードにする(page);
    await page.getByRole('tab', { name: '出欠' }).click();
    await page.getByText('練習日設定', { exact: true }).click();
    const 月 = page
      .getByText(/^\d{4}年 \d+月$/)
      .locator('visible=true')
      .first();
    const 前 = await 月.innerText();
    const 選ぶ = page.waitForEvent('filechooser');
    await page.getByText('ファイルを選択', { exact: true }).click();
    await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
    await expect(page.getByText('解析結果プレビュー', { exact: true })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('次の月へ').click();
    await page.getByLabel('次の月へ').click();
    await expect(月).not.toHaveText(前);
    await page.getByText(/^\d+日を保存する$/).click();
    await expect(月).toHaveText(前);
  });
});
