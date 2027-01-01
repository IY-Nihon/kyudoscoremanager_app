/**
 * 今年度の記録がまだ無い団体の、履歴と出欠（4/1 の画面。2027-01-02）。
 *
 *   npm run e2e:emu -- e2e/hatsuNoNendo.spec.mjs --project=スマホ
 *   npm run e2e:stg -- e2e/hatsuNoNendo.spec.mjs --project=iPhone
 *
 * 前は、年度が替わると最初の記録を保存するまで、履歴が「記録がありません」だけになり、全部消えたように見えた。
 * 日付をずらすと本物の雲には入れないので、前の年度の記録だけがある団体を作って、同じ状態にする。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';
import { setDoc, 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳 } from './emu-dantai.mjs';

test.skip(!管理で書ける, 管理が要る訳);
test.use({ storageState: { cookies: [], origins: [] } });

test('今年度の記録がまだ無い間は、履歴は前の年度を開き、出欠は「—」。最初の記録が届くと今年度に替わる', async ({
  page,
}) => {
  const 今日 = new Date();
  const 今年度 = 今日.getMonth() + 1 >= 4 ? 今日.getFullYear() : 今日.getFullYear() - 1;
  const 去年度 = 今年度 - 1;
  const 団体 = await 検査の団体を作る('nendo');
  const 書く = async (道, 中身) => {
    const 返り = await setDoc('kyudoscoremanager-stg', `/groups/${団体}/${道}`, 中身, 'owner');
    expect(返り.status, `${道} を書けた`).toBe(200);
  };
  const 記録 = (id, title, date) =>
    書く(`sessions/${id}`, {
      id,
      title,
      date,
      shotCount: 4,
      tags: [],
      archers: [{ id: 'a1', memberId: 'm1', name: '年度一', gender: '男子', marks: ['○', '×', '○', '○'] }],
      lastModified: new Date(),
    });
  await Promise.all([
    書く('members/m1', { id: 'm1', name: '年度一', gender: '男子', grade: 2 }),
    記録('mae', '前の年度の練習', new Date(去年度, 9, 5, 10)),
  ]);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());

  await page.getByRole('tab', { name: '履歴' }).click();
  const 年度 = (年) => page.getByText(new RegExp(`^${年}年度 \\(`)).locator('visible=true');
  await expect(page.getByText(/前の年度の練習/).first()).toBeVisible({ timeout: 30_000 });
  await expect(年度(去年度)).toBeVisible();

  await page.getByRole('tab', { name: '出欠' }).click();
  await expect(page.getByText('—', { exact: true }), '練習日がまだ無い').toBeVisible();
  await expect(page.getByText(/^0\.0%$/)).toHaveCount(0);
  await page.getByText('年度一', { exact: true }).locator('visible=true').click();
  const 窓 = page.getByRole('dialog', { name: /の出欠$/ });
  await expect(窓.getByText('—', { exact: true })).toBeVisible();
  await 窓.getByLabel('閉じる').last().click();
  await expect(窓).toHaveCount(0);

  // ほかの端末が今年度の最初の記録を保存した
  await page.getByRole('tab', { name: '履歴' }).click();
  await 記録('ima', '今年度の一つ目', 今日);
  await expect(page.getByText(/今年度の一つ目/).first()).toBeVisible({ timeout: 30_000 });
  await expect(年度(今年度)).toBeVisible();
});
