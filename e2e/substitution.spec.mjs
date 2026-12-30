/**
 * 途中交代の単位（立目／射目）の検査。
 *
 *   npx playwright test e2e/substitution.spec.mjs
 *
 * 交代は「その射目から後ろは別の人が引いた」という印で、
 * 記録表の合計の内訳と、履歴・分析の「自分の記録か」の判定に効く。
 * 単位を立目にしても、しまわれる位置（何射目か）が同じであることを見る。
 *
 * 番号は打ち込まずに一覧から選ぶ（記録表で人を選ぶのと同じ形）。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ } from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

// 鍵の検査（e2e/lock.spec.mjs）と同じ団体を使う。どちらも「終了・保存」を
// 押さないので、団体の中身には何も書かない（検査は workers:1 で1つずつ動く）。
// 部員0人の 100005 は使わない。あちらは「作りたての団体」を再現するための
// 場所で、空のまま保つと決めてある（案内の検査がその前提で書かれている）
// 鍵（lock）と同じ団体だと、並列に流したときに取り合う。
// 100003 と同じ中身の団体を別に用意してある（scripts/stg-fixtures.mjs）
const 団体 = '100007';

// ログインは下ごしらえ（auth.setup.mjs）で1回だけ済ませ、その控えを使う。
// 各検査でログインし直さないので速く、認証の投げすぎで断られることもない
test.use({ storageState: 'e2e/.auth/100007.json' });
const 合言葉 = 検証のパスワード();

async function 入る(page) {
  // 案内とお知らせは開く前に止める。開いてから止めて reload すると、
  // アプリを2回起動することになる（遅い機種ほど効く）
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  // 読み込み中の画面でも「出た」になるので、ログイン欄が出るか、
  // もう入っているかが決まるまで待つ（飛ばすとログイン画面のまま進む）
  await 入り口が決まるまで待つ(page);
  const 番号欄 = page.getByPlaceholder(/123456/);
  if (await 番号欄.isVisible().catch(() => false)) {
    await 番号欄.click();
    await 番号欄.pressSequentially(団体, { delay: 20 });
    const 合言葉欄 = page.locator('input[type="password"]').first();
    await 合言葉欄.click();
    await 合言葉欄.pressSequentially(合言葉, { delay: 20 });
    await page.getByText('ログイン', { exact: true }).click();
    // 決まった秒数で待たない。iPhone(WebKit) では9秒に収まらないことがあり、
    // 収まらないとログイン画面のまま先へ進んで、まったく別の顔で落ちる
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const s =
              JSON.parse(
                (globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}'
              )?.state || {};
            return s.activeGroupId || null;
          }),
        { timeout: 60_000, message: 'ログインが通らない（団体IDが入らない）' }
      )
      .not.toBeNull();
    // 認証の保存が書き終わるまでの余裕
    await page.waitForTimeout(1500);
  }
  // ここで書いて reload していたのをやめた（上の 案内を止める が代わり）
}

/** 射手を1人立てて、その人の操作から途中交代の画面を開く */
async function 交代の画面を開く(page) {
  await 入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.waitForTimeout(1500);

  // 名前のますを押すと操作の一覧が出る
  await page.getByText('選択', { exact: true }).first().click();
  await page.waitForTimeout(1200);
  await page.getByText('途中交代', { exact: true }).click();
  await expect(page.getByText('途中交代の設定', { exact: true })).toBeVisible();
  // 手前の「人の選択」の窓が消えきるのを待つ。消えかけの窓も画面に残るので、
  // 数え始めが早いと、その窓のぶんまで数に入る（人数の数え方は画面ぜんたい）
  await expect(page.getByText('メンバーを選択', { exact: true })).toHaveCount(0, { timeout: 20_000 });
}

test('途中交代：開くと立目の一覧が出て、射目にも切り替えられる', async ({ page }) => {
  await 交代の画面を開く(page);

  // 既定は立目。8射なら 1立目・2立目 が選べる
  await expect(page.getByText('1立目', { exact: true }), '開いたときに立目の一覧が無い').toBeVisible();
  await expect(page.getByText('2立目', { exact: true })).toBeVisible();
  await expect(page.getByText('3立目', { exact: true }), '8射なのに3立目が出ている').toHaveCount(0);
  await expect(page.getByText('1射目', { exact: true }), '立目なのに射目の一覧が出ている').toHaveCount(0);

  // 射目へ切り替えると、1射目から8射目まで選べる
  await page.getByText('射目', { exact: true }).click();
  await expect(page.getByText('1射目', { exact: true }), '射目へ切り替わらない').toBeVisible();
  await expect(page.getByText('8射目', { exact: true })).toBeVisible();
  await expect(page.getByText('9射目', { exact: true }), '8射なのに9射目が出ている').toHaveCount(0);

  // 立目へ戻せる
  await page.getByText('立目', { exact: true }).click();
  await expect(page.getByText('1立目', { exact: true }), '立目へ戻せない').toBeVisible();
});

test('途中交代：2立目を選ぶと、5射目からの交代として書かれる', async ({ page }) => {
  await 交代の画面を開く(page);

  await page.getByText('2立目', { exact: true }).click();
  await page.waitForTimeout(600);

  // 何射目になるかを、決める前に見せる
  await expect(page.getByText('2立目（5射目）から交代します'), '案内が出ない').toBeVisible();

  // ゲスト名で確定する
  const ゲスト欄 = page.getByPlaceholder('ゲスト名を入力');
  await ゲスト欄.click();
  await ゲスト欄.pressSequentially('交代太郎', { delay: 30 });
  await page.getByText('確定', { exact: true }).click();
  await page.waitForTimeout(1500);

  // しまわれた位置が 4（＝5射目、0始まり）であること
  const 位置 = await page.evaluate(() => {
    const 生 = globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage');
    const 状態 = JSON.parse(生 || '{}')?.state || {};
    const 射手 = (状態.archers || []).find(
      (a) => a && a.substitutions && Object.keys(a.substitutions).length > 0
    );
    return 射手 ? Object.keys(射手.substitutions).map(Number) : [];
  });
  expect(位置, '2立目が5射目（位置4）としてしまわれていない').toEqual([4]);
});

test('途中交代：射目で選んだときも、その射目にしまわれる', async ({ page }) => {
  await 交代の画面を開く(page);

  await page.getByText('射目', { exact: true }).click();
  await page.waitForTimeout(600);
  await page.getByText('3射目', { exact: true }).click();
  await expect(page.getByText('3射目から交代します'), '案内が出ない').toBeVisible();

  const ゲスト欄 = page.getByPlaceholder('ゲスト名を入力');
  await ゲスト欄.click();
  await ゲスト欄.pressSequentially('交代次郎', { delay: 30 });
  await page.getByText('確定', { exact: true }).click();
  await page.waitForTimeout(1500);

  const 位置 = await page.evaluate(() => {
    const 状態 =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state || {};
    const 射手 = (状態.archers || []).find(
      (a) => a && a.substitutions && Object.keys(a.substitutions).length > 0
    );
    return 射手 ? Object.keys(射手.substitutions).map(Number) : [];
  });
  expect(位置, '3射目が位置2としてしまわれていない').toEqual([2]);
});

test('途中交代：どこで交代するかを選ぶまでは確定できない', async ({ page }) => {
  await 交代の画面を開く(page);

  await expect(page.getByText('上から交代するところを選んでください'), '選ぶ前の案内が出ない').toBeVisible();

  const ゲスト欄 = page.getByPlaceholder('ゲスト名を入力');
  await ゲスト欄.click();
  await ゲスト欄.pressSequentially('出ない人', { delay: 30 });
  // 押せないことが、読み上げにも伝わる（disabled）。それでも押したときに書かれないかも見る
  const 確定 = page.getByRole('button', { name: '確定', exact: true });
  await expect(確定).toBeDisabled();
  await 確定.click({ force: true });
  await page.waitForTimeout(1200);

  // 画面は閉じない（＝書かれていない）
  await expect(page.getByText('途中交代の設定', { exact: true }), '選ばずに確定できてしまう').toBeVisible();
});

test('途中交代：交代相手は学年でまとまり、開け閉めできる', async ({ page }) => {
  // 記録表の人の選択と同じ形にしてある。名前で絞っているあいだは、
  // 閉じていても出す（閉じたままだと「居ない」と見えてしまう）
  await 交代の画面を開く(page);

  // 数えるのも指すのも、途中交代の窓の中に限ること。
  // 画面ぜんたいから拾うと、背後に残った人の選択の窓も一緒に数え、
  // 「1年生 (1人)」が2つ見つかって指せなくなる（実際それで落ちた）
  const 窓 = page.getByRole('dialog');
  // 人の行は窓の要素の外に描かれているので、数えるのは画面ぜんたいから。
  // 指すほうだけ窓の中に限る（下の 見出し）
  const 見えている人数 = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('div')].filter((e) =>
          /^(男子|女子|未設定)$/.test((e.textContent || '').trim())
        ).length
    );

  const 見出し = 窓.getByText(/^1年生 \(\d+人\)$/);
  await expect(見出し, '学年の見出しが出ていない').toBeVisible({ timeout: 20_000 });

  const 初め = await 見えている人数();
  // 名前に「部員」が入る人の数（下で「部員」で絞る。名簿には「部員」の入らない名前の人もいるので、全体の数では比べない）
  const 部員の名の数 = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('div')].filter((e) => /^部員\d+$/.test((e.textContent || '').trim()))
          .length
    );
  const 開いて部員の名 = await 部員の名の数();
  expect(初め, '初めから誰も出ていない').toBeGreaterThan(0);

  await 見出し.click();
  await page.waitForTimeout(700);
  const 閉じた = await 見えている人数();
  expect(閉じた, '見出しを押しても閉じない').toBeLessThan(初め);

  await 見出し.click();
  await page.waitForTimeout(700);
  expect(await 見えている人数(), '押し直しても開かない').toBe(初め);

  // 閉じたまま名前で絞ると、隠れずに出てくること
  await 見出し.click();
  await page.waitForTimeout(600);
  const 検索 = page.getByPlaceholder('名前で検索...');
  await 検索.click();
  await 検索.pressSequentially('部員', { delay: 30 });
  await page.waitForTimeout(800);
  expect(await 部員の名の数(), '閉じたままだと、絞り込んでも出てこない').toBe(開いて部員の名);
});

test('途中交代：細い画面でも、窓を流せば交代相手にたどり着ける', async ({ page }) => {
  // 立目の一覧と相手の一覧を、それぞれ別に流せる箱にしていたとき、
  // 細い画面では相手の一覧が0pxまで潰れ、部員が1人も見えなかった。
  // いまは窓ごと流す（人の選択と同じ骨組み）
  await page.setViewportSize({ width: 320, height: 568 });
  await 交代の画面を開く(page);

  const 見える人数 = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('div')]
          .filter((e) => e.children.length === 0 && /^(男子|女子|未設定)$/.test((e.textContent || '').trim()))
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
          }).length
    );

  // 窓を下まで流す。
  // page.mouse.wheel は iPhone(WebKit) では使えないので、流せる箱を
  // 見つけて直に動かす。ここで見たいのは「流せば相手に届くか」であって、
  // 指の動かし方そのものではない
  const 流せた = await page.evaluate(() => {
    const 見出し = [...document.querySelectorAll('div')].find(
      (x) => /交代相手/.test(x.textContent || '') && x.children.length === 0
    );
    if (!見出し) return { 見出しあり: false };
    // 見出しから親をたどって、中身がはみ出している＝流せる箱を探す
    let 箱 = 見出し.parentElement;
    while (箱 && 箱 !== document.body) {
      const 型 = getComputedStyle(箱).overflowY;
      if ((型 === 'auto' || 型 === 'scroll') && 箱.scrollHeight > 箱.clientHeight + 4) break;
      箱 = 箱.parentElement;
    }
    if (!箱 || 箱 === document.body) return { 見出しあり: true, 流せる箱: false };
    箱.scrollTop = 箱.scrollHeight;
    return { 見出しあり: true, 流せる箱: true, 動いた: 箱.scrollTop > 0 };
  });
  expect(流せた.見出しあり, '交代相手の見出しが出ていない').toBe(true);
  expect(流せた.流せる箱, '窓が流せない（中身がはみ出したまま止まっている）').toBe(true);
  expect(流せた.動いた, '流そうとしても動かない').toBe(true);
  await page.waitForTimeout(600);

  expect(await 見える人数(), '細い画面だと、流しても交代相手が見えない').toBeGreaterThan(0);
  await expect(page.getByText(/^\d年生 \(\d+人\)$/).first(), '学年の見出しにも届かない').toBeVisible();
});

test('途中交代：入れたあと、人の選択から取り消せる', async ({ page }) => {
  // 解除する口がどこにも無く、履歴にも積んでいないので取り消しでも戻らなかった。
  // 一度間違えるとリセットするしかない状態だった
  await 交代の画面を開く(page);
  await page.getByText('2立目', { exact: true }).click();
  await page.waitForTimeout(600);
  const ゲスト欄 = page.getByPlaceholder('ゲスト名を入力');
  await ゲスト欄.click();
  await ゲスト欄.pressSequentially('取消太郎', { delay: 30 });
  await page.getByText('確定', { exact: true }).click();
  await page.waitForTimeout(1500);

  const 交代の数 = () =>
    page.evaluate(() => {
      const s =
        JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
          ?.state || {};
      const 射手 = (s.archers || []).find((a) => a && a.substitutions);
      return 射手 ? Object.keys(射手.substitutions).length : 0;
    });
  expect(await 交代の数(), '前提：交代が入っていない').toBe(1);

  // 名前のますから、いま入っている交代が見えて、押すと消える
  await page.locator('[data-testid^="名の欄-"]').first().click();
  await page.waitForTimeout(1200);
  const 取り消し = page.getByText(/5射目〜 取消太郎 の交代を取り消す/);
  await expect(取り消し, 'いま誰と代わっているかが出ていない').toBeVisible();
  await 取り消し.click();
  await page.waitForTimeout(1500);

  expect(await 交代の数(), '押しても交代が消えない').toBe(0);
});

test('途中交代：計に合計と一人ずつの的中が出て、押すと合計だけになる。交代のマスの ○ は名前に重ならない', async ({
  page,
}) => {
  // 12/29 本人「○×が問題ないか、大きくして複数の交代に耐えれるか」
  await 交代の画面を開く(page);
  const 足す = async (立目, 名) => {
    await page.getByText(`${立目}立目`, { exact: true }).click();
    await page.getByPlaceholder('ゲスト名を入力').fill(名);
    await page.getByText('確定', { exact: true }).click();
    await expect(page.getByText('途中交代の設定', { exact: true })).toHaveCount(0);
  };
  await 足す(2, '交代太郎');
  const 内訳 = page.locator('[data-testid^="交代の内訳-"]');
  await expect(内訳).toHaveText(/^0\s*選択\s*0\s*交代太郎\s*0$/);

  // 交代の入ったマス（5 射目）に ○ を入れても、名前と重ならない
  const ます = page.locator('[data-testid^="ます-"][data-testid$="-4"]').first();
  await ます.locator('[role="button"]').click();
  await expect(内訳).toHaveText(/^1\s*選択\s*0\s*交代太郎\s*1$/);
  const 重なり = await ます.evaluate((箱) => {
    const [印, 名] = [...箱.querySelectorAll('div')].filter((e) => !e.children.length && e.textContent);
    const 名の枠 = 名.getBoundingClientRect();
    return {
      縦: 印.getBoundingClientRect().bottom - 名の枠.top,
      下へ: 名の枠.bottom - 箱.getBoundingClientRect().bottom,
    };
  });
  // 字の外枠どうしなので、6px までは見た目は重ならない（字の上下に余白がある。前は 13px 重なっていた）
  expect(重なり.縦, '○ の下が名前に重なる').toBeLessThanOrEqual(6);
  expect(重なり.下へ, '名前がマスの下へ出る').toBeLessThanOrEqual(1);

  // もう 1 人足して 3 人。3 人とも名前と数が出る
  await page.locator('[data-testid^="名の欄-"]').first().click();
  await page.getByText('途中交代', { exact: true }).click();
  await page.getByText('射目', { exact: true }).click();
  await page.getByText('7射目', { exact: true }).click();
  await page.getByPlaceholder('ゲスト名を入力').fill('次郎');
  await page.getByText('確定', { exact: true }).click();
  await expect(内訳).toHaveText(/^1\s*選択\s*0\s*交代太郎\s*1\s*次郎\s*0$/);
  // 内訳が計の欄からはみ出さない
  const はみ出し = await 内訳.evaluate((箱) => {
    const 欄 = 箱.parentElement.getBoundingClientRect();
    const 枠 = 箱.getBoundingClientRect();
    return Math.max(欄.top - 枠.top, 枠.bottom - 欄.bottom);
  });
  expect(はみ出し, '内訳が計の欄からはみ出す').toBeLessThanOrEqual(0);
  // 押すと合計だけになり、欄も低くなる。もう一度押すと戻る
  const 高さ = async () => (await 内訳.locator('..').boundingBox()).height;
  const 前 = await 高さ();
  await 内訳.click();
  await expect(内訳).toHaveText(/^1\s*交代$/);
  expect(await 高さ(), '合計だけにしても欄が低くならない').toBeLessThan(前 - 30);
  await 内訳.click();
  await expect(内訳).toHaveText(/次郎/);
});

// スマホの縦向きでも、キーボードが出ると見える高さが 540 を切る。そこで窓の中身が作り直されると、
// 1 字打ったところで欄から外れて打てなくなる（12/29 に配ったあと、12/30 に見つけた）
test('途中交代：検索とゲスト名は、キーボードで低くなっても打ち続けられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 763 });
  await 交代の画面を開く(page);
  for (const 欄 of ['メンバーを名前で検索', 'ゲスト名']) {
    const 所 = page.getByLabel(欄, { exact: true });
    await 所.click();
    await page.keyboard.type('山');
    await page.setViewportSize({ width: 390, height: 427 });
    await page.waitForTimeout(500);
    await page.keyboard.type('田');
    await expect(所, `${欄}：キーボードが出たあと、打った字が入らない`).toHaveValue('山田');
    await page.setViewportSize({ width: 390, height: 763 });
    await page.waitForTimeout(300);
  }
});
