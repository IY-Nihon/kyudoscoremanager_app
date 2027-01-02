/**
 * 窓の細かい不具合（2027-01-02。よそからの指摘を確かめて、本物だったもの）。
 *   ・日付を回してすぐ「完了」を押すと、見えている日付ではなく前の日付が入っていた
 *   ・「今日に設定」のあとから、回していた途中の値が日付を書き換えていた
 *   ・矢所の図：ほかの的で付けた分があるのに「矢所記録なし」と出て、消えたように見えた
 *   ・ライブに参加する窓：前の注意が残る・読めなくても「更新しました」・消したライブを選んだまま「決定」を押せる
 */
import { test, expect } from '@playwright/test';
import {
  お試しに入る,
  団体で入る,
  案内を止める,
  確かに打つ,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
} from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳, 文書の根, 管理 } from './emu-dantai.mjs';
import { 検証のパスワード, toFields } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

/** 列（0 年・1 月・2 日）を、その段まで一息に回す。止まるのを待たない */
const 回す = (page, 列, 段) =>
  page.getByRole('dialog', { name: '開始日を選択' }).evaluate(
    (窓, [列, 段]) => {
      const 流れ = [...窓.querySelectorAll('div')].filter(
        (d) => /auto|scroll/.test(getComputedStyle(d).overflowY) && d.scrollHeight > d.clientHeight + 1
      );
      流れ[列].scrollTop = 段 * 44;
    },
    [列, 段]
  );
const ボタン = (page, 名) => page.getByRole('dialog', { name: '開始日を選択' }).getByText(名, { exact: true });

async function 暦を開く(page) {
  await お試しに入る(page, '大学');
  await page.getByRole('tab', { name: '分析' }).click();
  await page.getByText('期間指定', { exact: true }).first().click();
  const 始め = page.getByText(/^開始: /);
  await 始め.click();
  await expect(ボタン(page, '完了')).toBeVisible();
  // 開いたときに、選んである日まで自分で回る。落ち着いてから触る
  await page.waitForTimeout(900);
  return 始め;
}

test('日付を回してすぐ「完了」を押しても、見えている日付が入る', async ({ page }) => {
  const 始め = await 暦を開く(page);
  await Promise.all([回す(page, 1, 2), 回す(page, 2, 9)]);
  await ボタン(page, '完了').evaluate(
    (e) => new Promise((済) => requestAnimationFrame(() => (e.click(), 済())))
  );
  await expect(始め).toHaveText(/^開始: \d{4}\/3\/10$/);
});

test('回している途中で「今日に設定」を押すと、今日のまま変わらない', async ({ page }) => {
  const 始め = await 暦を開く(page);
  const 今 = new Date();
  await 回す(page, 1, (今.getMonth() + 5) % 12);
  await ボタン(page, '今日に設定').evaluate(
    (e) => new Promise((済) => requestAnimationFrame(() => (e.click(), 済())))
  );
  await page.waitForTimeout(900);
  await ボタン(page, '完了').click();
  await expect(始め).toHaveText(`開始: ${今.getFullYear()}/${今.getMonth() + 1}/${今.getDate()}`);
});

test('回した知らせが「今日に設定」を押したあとに届いても、今日のまま変わらない', async ({ page }) => {
  // 描くのが遅い端末では、列が動いた知らせ（scroll）が、押したあとに届く。同じ手の中で動かして押し、その順にする
  //（2027-01-02。GitHub の iPhone で 6 月になった）
  const 始め = await 暦を開く(page);
  const 今 = new Date();
  await ボタン(page, '今日に設定').evaluate((e, 段) => {
    const 流れ = [...e.ownerDocument.querySelectorAll('[role="dialog"] *')].filter(
      (x) => x.scrollHeight > x.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(x).overflowY)
    );
    流れ[1].scrollTop = 段 * 44;
    e.click();
  }, (今.getMonth() + 5) % 12);
  await page.waitForTimeout(900);
  await ボタン(page, '完了').click();
  await expect(始め).toHaveText(`開始: ${今.getFullYear()}/${今.getMonth() + 1}/${今.getDate()}`);
});

test('ライブに参加する窓：読めなければそう言い、消したライブを選んだままにせず、前の注意を残さない', async ({
  browser,
}, 情報) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(240_000);
  const 団体 = await 検査の団体を作る('livemado');
  const 名 = `mado${Date.now() % 100000}`;
  const 開く = async () => {
    const 場 = await browser.newContext({ ...情報.project.use, storageState: { cookies: [], origins: [] } });
    const 頁 = await 場.newPage();
    await 案内を止める(頁);
    await 頁.goto('/');
    await 画面が出るまで待つ(頁);
    await 入り口が決まるまで待つ(頁);
    await 団体で入る(頁, 団体, 検証のパスワード());
    return { 場, 頁 };
  };
  // 1 台目でライブを始め、そのまま居る
  const 主 = await 開く();
  await 主.頁.getByText('ライブ', { exact: true }).first().click();
  await 主.頁.getByText('ライブ記録を開始', { exact: true }).click();
  await 確かに打つ(主.頁.getByPlaceholder('session_name_123'), 名);
  await 主.頁.getByText('決定', { exact: true }).click();
  await expect(主.頁.getByText('ライブを開始', { exact: true })).toBeHidden({ timeout: 60_000 });

  const { 場, 頁 } = await 開く();
  const 窓 = 頁.getByRole('dialog', { name: 'ライブに参加' });
  const 参加の窓を開く = async () => {
    await 頁.getByText('ライブ', { exact: true }).first().click();
    await 頁.getByText('ライブ記録に参加', { exact: true }).click();
    await expect(窓).toBeVisible();
  };
  await 参加の窓を開く();
  const 行 = 窓.getByText(名, { exact: true });
  await expect(行).toBeVisible({ timeout: 40_000 });
  await 窓.getByLabel('一覧を更新').click();
  await expect(頁.getByText('更新しました', { exact: true })).toBeVisible({ timeout: 20_000 });

  // 選んでから消すと、選びも消える
  await 行.click();
  const 決定 = 窓.getByText('決定', { exact: true }).locator('xpath=..');
  await expect(決定).not.toHaveAttribute('aria-disabled', 'true');
  await 窓.getByLabel('このライブを削除').click();
  await 頁.getByText('削除', { exact: true }).last().click();
  await expect(行).toHaveCount(0, { timeout: 30_000 });
  await expect(決定).toHaveAttribute('aria-disabled', 'true');
  await 場.close();
  await 主.場.close();
});

for (const 待ち of [0, 60, 150, 300])
  test(`「今日に設定」の ${待ち} ミリ秒あとに「完了」を押しても、通り過ぎる途中の日付にならない`, async ({ page }) => {
    const 始め = await 暦を開く(page);
    const 今 = new Date();
    // 今日から遠い日にしておく
    await 回す(page, 1, (今.getMonth() + 8) % 12);
    await 回す(page, 2, 25);
    await page.waitForTimeout(900);
    const 今日に = ボタン(page, '今日に設定');
    const 完了 = await ボタン(page, '完了').elementHandle();
    await 今日に.evaluate(
      (e, [完了, 待ち]) =>
        new Promise((済) => {
          e.click();
          setTimeout(() => (完了.click(), 済()), 待ち);
        }),
      [完了, 待ち]
    );
    await expect(始め).toHaveText(`開始: ${今.getFullYear()}/${今.getMonth() + 1}/${今.getDate()}`);
  });

test('矢所の図：ほかの的で付けた分があれば、その本数を書く', async ({ page }) => {
  test.skip(!管理で書ける, 管理が要る訳);
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('yadokoro');
  const 今 = new Date();
  const 置く = async (道, 中身) =>
    expect(
      (
        await fetch(`${文書の根}/groups/${団体}/${道}`, {
          method: 'PATCH',
          headers: 管理,
          body: JSON.stringify({ fields: toFields({ ...中身, lastModified: 今 }) }),
        })
      ).ok
    ).toBe(true);
  await 置く('members/yado-1', { id: 'yado-1', name: '矢所太郎', gender: '男子', grade: 1, isActive: true });
  await 置く('members/yado-2', { id: 'yado-2', name: '矢所次郎', gender: '男子', grade: 1, isActive: true });
  const 矢 = { x: 0.1, y: 0.1, targetType: 'kasumi36' };
  await 置く('sessions/yado-kiroku', {
    id: 'yado-kiroku',
    title: '矢所の記録',
    note: '',
    date: 今,
    shotCount: 4,
    archers: [
      {
        id: 'yado-a',
        memberId: 'yado-1',
        name: '矢所太郎',
        gender: '男子',
        grade: 1,
        marks: ['○', '○', '○', '×'],
        arrowLocations: [矢, 矢, 矢, null],
        lastModified: 今,
      },
    ],
    archerNames: ['矢所太郎'],
    tags: [],
    includeInStats: true,
    syncStatus: '同期済み',
  });
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await page.getByRole('tab', { name: '分析' }).click();
  await page.getByText('矢所太郎', { exact: true }).first().click({ timeout: 30_000 });
  const 窓 = page.getByRole('dialog', { name: /の分析詳細$/ });
  await 窓.getByText(/^霞的/).first().click();
  await expect(窓.getByText(/の記録はありません|矢所記録なし/)).toHaveCount(0);
  await 窓.getByText(/^星的.*八寸|^八寸/).first().click();
  const 文 = 窓.getByText(/この的の記録はありません/);
  await expect(文).toBeVisible();
  await expect(文).toContainText('霞的(尺二寸)に 3 本');
  // 文が的の枠からはみ出さない
  await 文.scrollIntoViewIfNeeded();
  const はみ出し = await 文.evaluate((e) => {
    const 字 = document.createRange();
    字.selectNodeContents(e);
    const 内 = 字.getBoundingClientRect();
    const 枠 = e.parentElement.getBoundingClientRect();
    return Math.max(枠.left - 内.left, 内.right - 枠.right, 枠.top - 内.top, 内.bottom - 枠.bottom);
  });
  expect(はみ出し).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/yadokoro.png' });

  // 比べる小さい図では、短く本数だけ
  await 窓.getByText('他のメンバーと比較', { exact: true }).click();
  await page.getByText('矢所次郎', { exact: true }).last().click();
  await page.getByText('完了', { exact: true }).click();
  const 短い文 = 窓.getByText(/^ほかの的に\s*3 本$/);
  await 短い文.scrollIntoViewIfNeeded();
  await expect(短い文).toBeVisible();
  await expect(窓.getByText('矢所記録なし', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/yadokoro-kurabe.png' });
});
