/**
 * 同じ記録を 2 台で同時に直す（2027-01-01）。
 *
 *   npm run e2e:emu -- e2e/futariNoRireki.spec.mjs --project=スマホ
 *
 * 前は射手の一覧を丸ごと送っていて、履歴の詳細で 2 台が続けて押すと、あとから届いたほうの ○× だけが残った。
 * いまは雲の射手を読み、直した分だけを重ねて書く（src/storeShared.js の 直した項目を送る）。取引と決まりは、
 * 単体の検査の偽の雲では確かめきれないので、本物の Firestore（エミュレーター・検証環境）で見る。
 *
 * 100003 に題の決まった記録を 1 つ置き、終わったら消す。雲の記録は 1 つなので 1 機種だけで流す
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 管理者の窓で入る } from './helpers.mjs';
import { configFor, signIn, req, setDoc, fromFields, 検証のパスワード } from '../scripts/fb-rest.mjs';

const 団体 = '100003';
const 合言葉 = 検証のパスワード();
const 設定 = configFor('stg');
const 題 = '二台で直す記録';
const 道 = `/groups/${団体}/sessions/futari-no-rireki`;
const 雲の機種 = 'スマホ';
test.use({ storageState: 'e2e/.auth/100003.json' });

let 証 = '';
const 雲の記録 = async () => {
  const { status, json } = await req(設定.projectId, 道, { token: 証 });
  return status === 200 ? fromFields(json.fields || {}) : null;
};
const 雲の印 = async () => ((await 雲の記録())?.archers || []).map((射手) => 射手.marks.join('|'));

test.beforeEach(async ({}, 情報) => {
  test.skip(情報.project.name !== 雲の機種, '雲の記録は 1 つなので 1 機種だけ');
  証 = 証 || (await signIn(設定.apiKey, 'stg-c@example.com', 合言葉));
  const 射手 = (番) => ({
    id: `futari-${番}`,
    name: `二台${番}`,
    gender: '男子',
    grade: 1,
    isGuest: true,
    marks: ['', '', '', ''],
    lastModified: new Date(),
  });
  await setDoc(
    設定.projectId,
    道,
    {
      id: 'futari-no-rireki',
      title: 題,
      note: '',
      date: new Date(),
      shotCount: 4,
      archers: [射手(1), 射手(2)],
      archerNames: ['二台1', '二台2'],
      tags: [],
      includeInStats: false,
      syncStatus: '同期済み',
      lastModified: new Date(),
    },
    証
  );
});
test.afterEach(async ({}, 情報) => {
  if (情報.project.name === 雲の機種) await req(設定.projectId, 道, { token: 証, method: 'DELETE' });
});

/** 管理者モードにして、置いた記録の詳細を開く */
async function 詳細を開く(page) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '管理者モード' }).click();
  await 管理者の窓で入る(page, 合言葉);
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByText(`[${題}]`, { exact: false }).first().click({ timeout: 30_000 });
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
}
/** ○× のマス。読み上げの名前は「1立目 大前 二台1 3射目 未記入」の形 */
const マス = (page, 人, 射) =>
  page.getByRole('button', { name: new RegExp(`二台${人} ${射}射目`) }).filter({ visible: true });

test('履歴の詳細で、同じ記録の別のマスを 2 台で続けて押しても、どちらの ○× も残る', async ({
  page: 甲,
  browser,
}, 情報) => {
  test.setTimeout(180_000);
  const 別の端末 = await browser.newContext({
    ...情報.project.use,
    storageState: 'e2e/.auth/100003.json',
  });
  try {
    const 乙 = await 別の端末.newPage();
    await Promise.all([詳細を開く(甲), 詳細を開く(乙)]);
    // 甲は 1 人目、乙は 2 人目と 1 人目の 4 射目。どちらも続けて押す
    await Promise.all([
      (async () => {
        for (const 射 of [1, 2, 3]) {
          await マス(甲, 1, 射).click();
          await 甲.waitForTimeout(350);
        }
      })(),
      (async () => {
        for (const [人, 射] of [
          [2, 1],
          [1, 4],
          [2, 2],
        ]) {
          await マス(乙, 人, 射).click();
          await 乙.waitForTimeout(450);
        }
      })(),
    ]);
    await expect
      .poll(雲の印, { timeout: 30_000, message: '雲：片方の ○× が消えた' })
      .toEqual(['○|○|○|○', '○|○||']);
    // どちらの画面にも、相手の分が出る
    for (const [page, 人, 射] of [
      [甲, 2, 2],
      [甲, 1, 4],
      [乙, 1, 3],
    ])
      await expect(マス(page, 人, 射)).toHaveAccessibleName(/的中$/, { timeout: 20_000 });
    // 相手の付けた印も、続けて直せる（○ → ×）。空へ戻したのも届く
    await マス(乙, 1, 1).click();
    await マス(甲, 2, 1).click();
    await マス(甲, 2, 1).click();
    await expect.poll(雲の印, { timeout: 30_000 }).toEqual(['×|○|○|○', '|○||']);
    expect((await 雲の記録()).syncStatus).toBe('同期済み');
  } finally {
    await 別の端末.close();
  }
});
