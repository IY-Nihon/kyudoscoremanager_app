/**
 * メンバーの編集で個人ID を 1 人だけ新しくする・前の ID で入っている端末を追い出す（2026-12-06 本人）。
 * 毎回まっさらの団体を作る（管理の資格で直に書く）ので、手元のエミュレーター（npm run e2e:emu）だけで流す。
 *
 *   npm run e2e:emu -- e2e/kojinIdKae.spec.mjs --project=スマホ
 *
 * 流れ（団体はこの検査が回ごとに作る：e2e/emu-dantai.mjs）：
 *   団体アカウントがメンバーを足す → 部員の端末がその個人ID で入る
 *   → 団体アカウントが管理者モードで、メンバーの編集の「新しくする」→ 確認 →「新しい個人IDにしました。本人に伝えてください。」
 *   → 欄が新しい ID（6 字・前と違う）に変わる・ライブの合言葉が作り直される
 *   → 部員の端末は読み込み直すと入り直しの窓（所属の証が消えた）
 *   → 前の ID では入れない・新しい ID では入れる
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  個人で入る,
  管理者の窓で入る,
  残った端末を閉じる,
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 文書の根, 管理, 検査の団体を作る, 名簿で引く } from './emu-dantai.mjs';

test.afterEach(({ browser, page }) => 残った端末を閉じる(browser, page));

test.skip(
  process.env.FB_EMULATOR !== '1',
  '管理の資格（エミュレーターだけの Bearer owner）で雲へ直に書くので、手元のエミュレーターだけで流す'
);

const 読む = async (団体) => (await fetch(`${文書の根}/groups/${団体}`, { headers: 管理 })).json();
const ライブの合言葉 = async (団体) => (await 読む(団体)).fields?.liveSecret?.stringValue || null;
const タブ = (page, 名) => page.getByRole('tab', { name: 名 }).first();

/** 新しい端末で個人ID のログインを試す。断られたら窓の文を、入れたら null を返す */
async function 個人で入ってみる(browser, 団体, 個人ID) {
  const 場 = await browser.newContext();
  try {
    const page = await 場.newPage();
    await 案内を止める(page);
    await page.goto('/');
    return await 個人で入る(page, 団体, 個人ID);
  } finally {
    await 場.close();
  }
}

/** 新しい端末で、断られる個人ID で入ってみる。断りの文は短いので帯（アプリの帯）に出る */
async function 断られる(browser, 団体, 個人ID) {
  const 場 = await browser.newContext();
  try {
    const page = await 場.newPage();
    await 案内を止める(page);
    await page.goto('/');
    const 番号欄 = page.getByPlaceholder(/123456/);
    await 番号欄.waitFor({ state: 'visible', timeout: 60_000 });
    await page.getByText('個人', { exact: true }).click();
    await 番号欄.fill(団体);
    await page.getByPlaceholder('例: K7MP3X', { exact: true }).fill(個人ID);
    await page.getByText('ログイン', { exact: true }).click();
    await expect(page.getByTestId('アプリの帯')).toContainText('団体IDまたは個人IDが正しくありません', {
      timeout: 60_000,
    });
  } finally {
    await 場.close();
  }
}

test('個人ID を 1 人だけ新しくすると、前の ID の端末は入り直しになり、前の ID では入れない', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const 団体 = await 検査の団体を作る('kojinkae');
  const 前の合言葉 = 'e2e' + Date.now().toString(36).padEnd(29, 'k');
  await fetch(`${文書の根}/groups/${団体}?updateMask.fieldPaths=liveSecret`, {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({ fields: { liveSecret: { stringValue: 前の合言葉 } } }),
  });

  // ── 団体アカウントがメンバーを足す ──
  const 名前 = '検査 替える';
  const 持ち主の場 = await browser.newContext();
  const 持ち主 = await 持ち主の場.newPage();
  await 案内を止める(持ち主);
  await 持ち主.goto('/');
  await 画面が出るまで待つ(持ち主);
  await 入り口が決まるまで待つ(持ち主);
  await 団体で入る(持ち主, 団体, 検証のパスワード());
  await タブ(持ち主, 'メンバー').click();
  await 持ち主.getByRole('button', { name: 'メンバーを追加' }).click();
  await 持ち主.getByLabel('名前', { exact: true }).fill(名前);
  await 持ち主.getByText('保存する', { exact: true }).click();
  let 前のID = null;
  await expect
    .poll(async () => (前のID = (await 名簿で引く(団体, 名前))?.個人ID), { timeout: 60_000 })
    .toBeTruthy();

  // ── 部員の端末が入る ──
  const 部員の場 = await browser.newContext();
  const 部員 = await 部員の場.newPage();
  await 案内を止める(部員);
  await 部員.goto('/');
  expect(await 個人で入る(部員, 団体, 前のID), '部員が入れない').toBeNull();

  // ── 団体アカウントが管理者モードで「新しくする」 ──
  await タブ(持ち主, '設定').click();
  await 持ち主.getByRole('switch', { name: '管理者モード' }).click();
  await 管理者の窓で入る(持ち主, 検証のパスワード());
  await expect(持ち主.getByRole('switch', { name: '管理者モード' })).toBeChecked({ timeout: 20_000 });
  await タブ(持ち主, 'メンバー').click();
  await 持ち主.getByTestId('メンバーの一覧').getByText(名前, { exact: true }).first().click();
  const 欄 = 持ち主.getByTestId('編集中の個人ID');
  await expect(欄).toHaveText(前のID, { timeout: 20_000 });
  await 持ち主.getByTestId('個人IDを新しくする').click();
  await expect(
    持ち主.getByText(
      `${名前}さんの個人IDを新しくしますか？前のIDではログインできなくなり、いま前のIDで入っている端末もログインし直しになります。`,
      { exact: true }
    )
  ).toBeVisible();
  await 持ち主.getByText('新しくする', { exact: true }).last().click();
  await expect(
    持ち主.getByText('新しい個人IDにしました。本人に伝えてください。', { exact: true })
  ).toBeVisible({
    timeout: 30_000,
  });
  await expect(欄).not.toHaveText(前のID);
  const 新しいID = (await 欄.textContent()).trim();
  expect(新しいID).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  await expect.poll(async () => (await 名簿で引く(団体, 名前))?.個人ID, { timeout: 30_000 }).toBe(新しいID);
  await expect
    .poll(() => ライブの合言葉(団体), { timeout: 30_000, message: 'ライブの合言葉が作り直されない' })
    .not.toBe(前の合言葉);

  // ── 前の ID の端末は入り直し・前の ID では入れない・新しい ID では入れる ──
  await 部員.reload();
  await expect(部員.getByTestId('入り直しの窓'), '前の ID の端末が追い出されない').toBeVisible({
    timeout: 90_000,
  });
  await 断られる(browser, 団体, 前のID);
  expect(await 個人で入ってみる(browser, 団体, 新しいID), '新しい ID で入れない').toBeNull();
  await 部員の場.close();
  await 持ち主の場.close();
});
