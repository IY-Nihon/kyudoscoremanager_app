/**
 * 同じ記録を 2 台で同時に直す（2027-01-01）。
 *
 *   npm run e2e:emu -- e2e/futariNoRireki.spec.mjs --project=スマホ
 *
 * 前は射手の一覧を丸ごと送っていて、履歴の詳細で 2 台が続けて押すと、あとから届いたほうの ○× だけが残った。
 * いまは雲の射手を読み、直した分だけを重ねて書く（src/storeShared.js の 直した項目を送る）。取引と決まりは、
 * 単体の検査の偽の雲では確かめきれないので、本物の Firestore（エミュレーター）で見る。
 *
 * 記録を書くので、その回だけの団体を作る（e2e/emu-dantai.mjs。ほかの検査と取り合わない）
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  管理者の窓で入る,
} from './helpers.mjs';
import { 検証のパスワード, toFields, fromFields } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 文書の根, 管理 } from './emu-dantai.mjs';

test.skip(
  process.env.FB_EMULATOR !== '1',
  '管理の資格（エミュレーターだけの Bearer owner）で団体を作るので、手元のエミュレーターだけで流す'
);
test.use({ storageState: { cookies: [], origins: [] } });

const 合言葉 = 検証のパスワード();
const 題 = '二台で直す記録';
const 記録の場所 = (団体, 置き場 = 'sessions') => `${文書の根}/groups/${団体}/${置き場}/futari-no-rireki`;
const 雲の記録 = async (団体, 置き場) => {
  const 返り = await fetch(記録の場所(団体, 置き場), { headers: 管理 });
  return 返り.ok ? fromFields((await 返り.json()).fields || {}) : null;
};
const 雲の印 = async (団体) => ((await 雲の記録(団体))?.archers || []).map((射手) => 射手.marks.join('|'));

async function 記録を置く(団体) {
  const 射手 = (番) => ({
    id: `futari-${番}`,
    name: `二台${番}`,
    gender: '男子',
    grade: 1,
    isGuest: true,
    marks: ['', '', '', ''],
    lastModified: new Date(),
  });
  const 中身 = {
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
  };
  const 返り = await fetch(記録の場所(団体), {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({ fields: toFields(中身) }),
  });
  expect(返り.ok, '記録を置けない').toBe(true);
}

/** 管理者モードにして、置いた記録の詳細を開く */
async function 詳細を開く(page, 団体) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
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
  const 団体 = await 検査の団体を作る('futari');
  await 記録を置く(団体);
  const 別の端末 = await browser.newContext({
    ...情報.project.use,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const 乙 = await 別の端末.newPage();
    await Promise.all([詳細を開く(甲, 団体), 詳細を開く(乙, 団体)]);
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
      .poll(() => 雲の印(団体), { timeout: 30_000, message: '雲：片方の ○× が消えた' })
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
    await expect.poll(() => 雲の印(団体), { timeout: 30_000 }).toEqual(['×|○|○|○', '|○||']);
    expect((await 雲の記録(団体)).syncStatus).toBe('同期済み');
  } finally {
    await 別の端末.close();
  }
});

// 消すほうが勝つのは前のまま。前は、消した端末の手元の写しをゴミ箱に置いていて、圏外のあいだにほかの端末が直した
// ○× が、ゴミ箱から戻しても無かった（src/storeUtsushi.js）
test('圏外で消した記録を、もう 1 台が直していたら、直した ○× のままゴミ箱に入り、戻せる', async ({
  page: 甲,
  context,
  browser,
  browserName,
}, 情報) => {
  test.skip(browserName !== 'webkit', 'オフラインは WebKit でだけ作れる（e2e/offlineEdit.spec.mjs）');
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('futari');
  await 記録を置く(団体);
  const 別の端末 = await browser.newContext({
    ...情報.project.use,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const 乙 = await 別の端末.newPage();
    await Promise.all([詳細を開く(甲, 団体), 詳細を開く(乙, 団体)]);
    await context.setOffline(true);
    await expect(甲.getByText('オフラインモード', { exact: true })).toBeVisible({ timeout: 15_000 });
    await 甲.getByRole('button', { name: 'この記録を削除' }).click();
    await 甲.getByText('移動する', { exact: true }).click();
    await マス(乙, 1, 1).click();
    await マス(乙, 2, 3).click();
    await expect.poll(() => 雲の印(団体), { timeout: 20_000 }).toEqual(['○|||', '||○|']);

    await context.setOffline(false);
    await expect
      .poll(async () => (await 雲の記録(団体, 'trash'))?.archers.map((射手) => 射手.marks.join('|')), {
        timeout: 40_000,
        message: 'ゴミ箱に、もう 1 台の直した ○× が無い',
      })
      .toEqual(['○|||', '||○|']);
    expect(await 雲の記録(団体), '記録の置き場に残っている').toBeNull();

    await 甲.getByRole('button', { name: 'ゴミ箱を開く' }).click();
    await 甲.getByTestId('ゴミ箱の記録-futari-no-rireki').click();
    await 甲.getByRole('button', { name: 'この記録を復元する' }).click();
    await expect.poll(() => 雲の印(団体), { timeout: 20_000 }).toEqual(['○|||', '||○|']);
    expect(await 雲の記録(団体, 'trash'), 'ゴミ箱に残っている').toBeNull();
  } finally {
    await 別の端末.close();
  }
});
