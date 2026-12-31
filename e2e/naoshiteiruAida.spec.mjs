/**
 * 記録を直しているあいだに、ほかの端末がその記録を削除した・直したとき（2026-12-31）。
 *
 *   npm run e2e:emu -- e2e/naoshiteiruAida.spec.mjs --project=スマホ
 *
 * 前は、記録画面で直して「保存して戻る」を押すと「履歴の記録に保存しました」と出て、直した中身が消えた。
 * 「記録の情報を変える」窓では、「変更を保存」を押しても何も起きず、1 人の出欠を直すとほかの端末が付けた出欠とタグが消えた。
 * ほかの端末のしたことは、管理の資格（エミュレーターだけの Bearer owner）で雲を直に動かして作る。
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  管理者の窓で入る,
  確かに打つ,
} from './helpers.mjs';
import { fromFields, req, setDoc, 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る } from './emu-dantai.mjs';

const 家 = 'kyudoscoremanager-stg';
test.skip(
  process.env.FB_EMULATOR !== '1',
  '管理の資格（エミュレーターだけの Bearer owner）で雲へ直に書くので、手元のエミュレーターだけで流す'
);

/** 記録を 1 つ雲に置き、管理者モードで開く。返すのは、ほかの端末が削除した・戻したことにする関数 */
async function 記録を置いて開く(page, 題) {
  // ほかの検査と取り合わないよう、団体は回ごとに作る（空の団体の写し。名簿には甲野だけ入れる）
  const 団体 = await 検査の団体を作る('naoshiteiru');
  expect(
    (
      await setDoc(
        家,
        `/groups/${団体}/members/m1`,
        { id: 'm1', name: '甲野', gender: '男子', grade: 1, lastModified: Date.now() },
        'owner'
      )
    ).status
  ).toBe(200);
  const id = `kesareta-${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const 記録 = {
    id,
    title: 題,
    note: '',
    date: Date.now(),
    shotCount: 4,
    tags: [],
    includeInStats: true,
    archers: [{ id: 'a1', name: '甲野', gender: '男子', grade: 1, marks: ['○', '×', '○', '○'] }],
    archerNames: ['甲野'],
    lastModified: Date.now(),
  };
  const 置く = async (箱, 足す = {}) =>
    expect((await setDoc(家, `/groups/${団体}/${箱}/${id}`, { ...記録, ...足す }, 'owner')).status).toBe(200);
  const 消す = async (箱) =>
    expect((await req(家, `/groups/${団体}/${箱}/${id}`, { token: 'owner', method: 'DELETE' })).status).toBe(
      200
    );
  await 置く('sessions');
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '管理者モード' }).click();
  await 管理者の窓で入る(page, 検証のパスワード());
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByText(`[${題}]`, { exact: false }).first().click({ timeout: 30_000 });
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '記録の道具' }).click();
  /** この端末の記録とゴミ箱に、その記録があるか */
  const 手元 = () =>
    page.evaluate((探す) => {
      const s =
        JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
          .state || {};
      const 有る = (一覧) => (一覧 || []).some((x) => x && x.id === 探す);
      return { 記録: 有る(s.sessions), ゴミ箱: 有る(s.trash) };
    }, id);
  return {
    直す: async (足す) => {
      await 置く('sessions', { lastModified: Date.now(), ...足す });
      const 鍵 = Object.keys(足す)[0];
      await expect
        .poll(
          () =>
            page.evaluate(
              ([探す, 鍵]) => {
                const s = JSON.parse(globalThis.__弓道の控え?.() || '{}').state || {};
                return JSON.stringify((s.sessions || []).find((x) => x && x.id === 探す)?.[鍵]);
              },
              [id, 鍵]
            ),
          { timeout: 30_000 }
        )
        .toBe(JSON.stringify(足す[鍵]));
    },
    読む: async () =>
      fromFields((await req(家, `/groups/${団体}/sessions/${id}`, { token: 'owner' })).json.fields),
    削除: async () => {
      await 置く('trash', { deletedAt: Date.now() });
      await 消す('sessions');
      await expect.poll(手元, { timeout: 30_000 }).toEqual({ 記録: false, ゴミ箱: true });
    },
    戻す: async () => {
      await 置く('sessions', { lastModified: Date.now() });
      await 消す('trash');
      await expect.poll(手元, { timeout: 30_000 }).toEqual({ 記録: true, ゴミ箱: false });
    },
    片付ける: async () => {
      await req(家, `/groups/${団体}/sessions/${id}`, { token: 'owner', method: 'DELETE' });
      await req(家, `/groups/${団体}/trash/${id}`, { token: 'owner', method: 'DELETE' });
    },
  };
}

test('記録画面で直しているあいだに削除されたら、保存せずに知らせ、戻せば保存できる', async ({ page }) => {
  test.setTimeout(180_000);
  const 題 = `消される${Date.now().toString(36)}`;
  const 雲 = await 記録を置いて開く(page, 題);
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  const 帯 = page.getByTestId('履歴の編集の帯');
  await expect(帯).toBeVisible({ timeout: 20_000 });
  await page.getByText('人', { exact: true }).first().click();
  const 名の欄 = page.locator('[data-testid^="名の欄-射手-"]');
  await expect(名の欄).toHaveCount(2);

  await 雲.削除();
  await 帯.getByText('保存して戻る', { exact: true }).click();
  const 窓 = page.getByTestId('アプリの窓');
  await expect(窓).toContainText('編集しているあいだに削除されました');
  await expect(page.getByText('履歴の記録に保存しました', { exact: true })).toHaveCount(0);
  await 窓.getByText('OK', { exact: true }).click();
  await expect(帯, '直した中身を残す').toBeVisible();
  await expect(名の欄).toHaveCount(2);

  // ゴミ箱から戻されたら、そのまま保存できる
  await 雲.戻す();
  await 帯.getByText('保存して戻る', { exact: true }).click();
  await expect(帯).toHaveCount(0);
  await expect(窓).toHaveCount(0);
  await 雲.片付ける();
});

test('記録の情報を変える窓を開いているあいだに削除されたら、保存を押すと知らせる', async ({ page }) => {
  test.setTimeout(180_000);
  const 題 = `消される窓${Date.now().toString(36)}`;
  const 雲 = await 記録を置いて開く(page, 題);
  await page.getByRole('button', { name: '記録の情報を変える' }).click();
  const 欄 = page.getByLabel('大会名・練習名');
  await expect(欄).toBeVisible();
  await 確かに打つ(欄, '直した題');
  await 雲.削除();
  await expect(欄, '打った字を残す').toHaveValue('直した題');
  await page.getByText('変更を保存', { exact: true }).click();
  // 短い知らせは帯で出る（src/AppDialog.js）
  await expect(page.getByTestId('アプリの帯')).toContainText('削除されたため、保存できません');
  await expect(欄, '直した中身は残る').toHaveValue('直した題');
  await 雲.片付ける();
});

test('窓を開いているあいだに、ほかの端末が付けた出欠とタグは、保存しても残る', async ({ page }) => {
  test.setTimeout(180_000);
  const 題 = `重ねる窓${Date.now().toString(36)}`;
  const 雲 = await 記録を置いて開く(page, 題);
  await page.getByRole('button', { name: '記録の情報を変える' }).click();
  await expect(page.getByLabel('大会名・練習名')).toBeVisible();
  // ほかの端末が、名簿の別の人を「早退」にし、タグを付けた
  await 雲.直す({ tags: ['#相手'], attendance: { 別の人: 'early' } });
  await 確かに打つ(page.getByLabel('タグを追加'), '自分');
  await page.getByText('遅刻', { exact: true }).first().click();
  await page.getByText('変更を保存', { exact: true }).click();
  await expect(page.getByLabel('大会名・練習名')).toHaveCount(0);
  await expect.poll(async () => (await 雲.読む()).tags, { timeout: 20_000 }).toEqual(['#相手', '#自分']);
  const 出欠 = (await 雲.読む()).attendance;
  expect(出欠.別の人, 'ほかの端末の分').toBe('early');
  expect(Object.values(出欠), '自分の分').toContain('late');
  await 雲.片付ける();
});
