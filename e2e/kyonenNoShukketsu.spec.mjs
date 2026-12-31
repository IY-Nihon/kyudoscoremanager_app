/**
 * 前の年度の出欠に、まだ入っていなかった人を出さない（2026-12-31 本人）。
 *
 *   npm run e2e:emu -- e2e/kyonenNoShukketsu.spec.mjs --project=スマホ
 *
 * 前は、今の 1 年生が去年の出欠に「0%・全部欠席」で並んだ。留年した 1 年生は、去年の記録があれば出す
 * （決まりは src/attendanceRules.js の まだいなかった人たち）。メンバー・練習日・去年の記録を管理の資格
 * （エミュレーターだけの Bearer owner）で雲へ直に書くので、手元のエミュレーターだけで流す。
 * この検査で作ったメンバーの記録だけ書く（ゴミ箱の検査と同じ団体。去年の日付なので、あちらの一覧には出ない）。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';
import { setDoc, 検証のパスワード } from '../scripts/fb-rest.mjs';

const 団体 = '100008';
test.skip(
  process.env.FB_EMULATOR !== '1',
  '管理の資格（エミュレーターだけの Bearer owner）で雲へ直に書くので、手元のエミュレーターだけで流す'
);
test.use({ storageState: { cookies: [], origins: [] } });

test('前の年度には今の 1 年生が出ず、去年の記録がある留年した人と上級生は出る', async ({ page }) => {
  const 今日 = new Date();
  const 今年度 = 今日.getMonth() + 1 >= 4 ? 今日.getFullYear() : 今日.getFullYear() - 1;
  const 去年度 = 今年度 - 1;
  const 印 = Date.now().toString(36) + Math.floor(Math.random() * 1000);
  const 名 = { 新入: `新入${印}`, 留年: `留年${印}`, 三年: `三年${印}` };
  const 書く = async (道, 中身) => {
    const 返り = await setDoc('kyudoscoremanager-stg', `/groups/${団体}/${道}`, 中身, 'owner');
    expect(返り.status, `${道} を書けた`).toBe(200);
  };
  const 人 = (鍵, grade) =>
    書く(`members/${鍵}-${印}`, { id: `${鍵}-${印}`, name: 名[鍵], gender: '男子', grade });
  await Promise.all([
    人('新入', 1),
    人('留年', 1),
    人('三年', 3),
    書く(`officialPracticeDays/${去年度}-10-05`, { date: `${去年度}-10-05` }),
    書く(`sessions/kyonen-${印}`, {
      id: `kyonen-${印}`,
      title: '去年の練習',
      date: new Date(去年度, 9, 5, 10).getTime(),
      shotCount: 4,
      tags: [],
      archers: [
        { id: 'a1', memberId: `留年-${印}`, name: 名.留年, gender: '男子', marks: ['○', '×', '○', '○'] },
      ],
      lastModified: Date.now(),
    }),
  ]);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await page.getByRole('tab', { name: '出欠' }).click();
  await page.getByText('年度', { exact: true }).click();
  await page.getByLabel('前の年度へ', { exact: true }).click();
  await expect(page.getByText(`${去年度}年度`, { exact: true })).toBeVisible();
  const 行 = (鍵) => page.getByText(名[鍵], { exact: true });
  await expect(行('三年')).toHaveCount(1, { timeout: 30_000 });
  await expect(行('留年'), '去年の記録がある').toHaveCount(1, { timeout: 30_000 });
  await expect(行('新入'), 'まだ入っていなかった').toHaveCount(0);
  // 今年度は、今までどおり
  await page.getByLabel('次の年度へ', { exact: true }).click();
  await expect(page.getByText(`${今年度}年度`, { exact: true })).toBeVisible();
  await page.getByText('すべて', { exact: true }).first().click();
  for (const 鍵 of ['新入', '留年', '三年']) await expect(行(鍵)).toHaveCount(1);
});
