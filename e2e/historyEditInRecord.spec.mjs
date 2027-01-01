/**
 * 管理者モードの履歴から、記録を記録画面に載せて直す。
 *
 *   npx playwright test e2e/historyEditInRecord.spec.mjs
 *
 * 履歴の詳細で直せるのは ○×・名前・鍵・削除だけで、人や間隔や計を足す・並べ替える・矢所は
 * できなかった（使う人：「普通の記録表でできることをすべて」2026-09-17）。
 * 「記録画面で直す」を押すと記録が記録画面に乗り、道具は全部そのまま使える。
 *
 * 見るのは
 *   ・三本線の窓の「記録画面で直す」を押すと記録画面に移り、帯が出て、記録の人が並ぶ
 *   ・「人」で人を足せる（記録画面の道具が効く）
 *   ・「やめる」で履歴の詳細に戻り、記録は変わっていない。記録画面は直す前の盤面に戻る
 * 団体には書き込まない（保存の道は test/historyEditInRecord.test.js で見ている）。
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  こうなるまで待つ,
  管理者の窓で入る,
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

const 団体 = '100007';
const 合言葉 = 検証のパスワード();
test.use({ storageState: 'e2e/.auth/100007.json' });

/** 設定の画面で管理者モードを入れる（団体パスワードで認証） */
async function 管理者モードにする(page) {
  await page.getByText('設定', { exact: true }).first().click();
  await expect(page.getByText('ログアウト', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    const 行 = [...document.querySelectorAll('div')].find(
      (e) => (e.textContent || '').trim() === '管理者モード'
    );
    let 親 = 行;
    for (let i = 0; i < 6 && 親; i++) {
      const 切替 = 親.querySelector('input[type="checkbox"], [role="switch"]');
      if (切替) return void 切替.click();
      親 = 親.parentElement;
    }
  });
  await 管理者の窓で入る(page, 合言葉);
}

/** 記録画面の名前の欄に並ぶ名前 */
function 記録画面の名前たち(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid^="名の欄-射手-"]')].map((e) =>
      (e.innerText || '').split('\n')[0].trim()
    )
  );
}

/** 設定でログアウトを押したときの確かめの文。閉じて記録画面へ戻る（ログアウトはしない） */
async function ログアウトの確かめの文(page) {
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByText('ログアウト', { exact: true }).filter({ visible: true }).first().click();
  const 文 = page.getByText(/ログアウトしますか|ログアウトすると消えます/).filter({ visible: true });
  await expect(文).toBeVisible({ timeout: 10_000 });
  const 字 = await 文.textContent();
  await page.getByText('キャンセル', { exact: true }).filter({ visible: true }).last().click();
  await expect(文).toHaveCount(0);
  await page.getByRole('tab', { name: '記録' }).click();
  return 字;
}

test('管理者モードの履歴から記録画面で直し、やめると元に戻る', async ({ page }) => {
  test.setTimeout(240_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);

  // 記録画面に「いま記録中」の人を 1 人立てておく（戻ったときに残っているかを見る）
  await page.getByText('記録', { exact: true }).first().click();
  const 人 = page.getByText('人', { exact: true }).first();
  await 人.click();
  await こうなるまで待つ(
    () => page.locator('[data-testid^="名の欄-射手-"]').count(),
    (n) => n === 1,
    20000
  );

  await 管理者モードにする(page);

  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('過去の記録表', { exact: true })).toBeVisible({ timeout: 20_000 });
  // 管理者モードでないと出ない入口
  await expect(page.getByText('(管理者モード解除)', { exact: true })).toBeVisible({ timeout: 15_000 });
  // 一覧の題は「 [練習3]」の形で出る
  const 行 = page.getByText('[練習3]', { exact: false }).first();
  // isVisible は待たないので、出るまで待ってから有無を見る
  test.skip(
    !(await 行
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(() => true)
      .catch(() => false)),
    '種の記録「練習3」が無い'
  );
  await 行.click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });

  // 管理者モードの詳細にある三本線の窓（記録画面で直す・記録の情報を変える）から入る
  await page.getByRole('button', { name: '記録の道具' }).click();
  await expect(page.getByRole('button', { name: '記録の情報を変える' })).toBeVisible({ timeout: 15_000 });
  // 人追加・間隔追加・計追加は記録画面で足せるので、この窓からは外した
  await expect(page.getByText('人追加', { exact: true })).toHaveCount(0);
  const 直す = page.getByRole('button', { name: '記録画面で編集' });
  await expect(直す, '窓に「記録画面で編集」が無い').toBeVisible({ timeout: 15_000 });
  await 直す.click();

  // 記録画面に移り、帯が出て、記録の 2 人が並ぶ
  const 帯 = page.getByTestId('履歴の編集の帯');
  await expect(帯, '帯が出ない').toBeVisible({ timeout: 20_000 });
  await expect(帯).toContainText('練習3');
  await こうなるまで待つ(
    () => page.locator('[data-testid^="名の欄-射手-"]').count(),
    (n) => n === 2,
    20000
  );
  expect(await 記録画面の名前たち(page)).toEqual(['部員1', '部員2']);
  // ライブと終了・保存は出ない。代わりに「保存して戻る」
  await expect(page.getByText('ライブ', { exact: true })).toHaveCount(0);
  // 帯と下のボタンの 2 か所に出る
  await expect(page.getByText('保存して戻る', { exact: true })).toHaveCount(2);
  await expect(page.getByText('終了・保存', { exact: true })).toHaveCount(0);

  // 開いただけ（元の盤面にも○×は無い）なら、ログアウトで消えるとは言わない（12/30）
  expect(await ログアウトの確かめの文(page)).toBe('ログアウトしますか？');

  // 記録画面の道具が効く：人を足す
  await 人.click();
  await こうなるまで待つ(
    () => page.locator('[data-testid^="名の欄-射手-"]').count(),
    (n) => n === 3,
    20000
  );

  expect(await ログアウトの確かめの文(page), '直した所が消えると言わない').toContain(
    'まだ保存されていません'
  );

  // やめる → 確認 → 履歴の詳細へ戻り、記録は 2 人のまま
  await page.getByText('キャンセル', { exact: true }).click();
  await expect(page.getByText('変更を破棄しますか', { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('窓のボタン-変更を破棄').click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 20_000 });
  const 記録 = await page.evaluate(() => {
    const s =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        .state || {};
    return {
      人数: ((s.sessions || []).find((x) => x && x.id === 'ses-100007-3') || {}).archers?.length,
      編集中: s.履歴の編集,
      盤面: (s.archers || []).length,
    };
  });
  expect(記録.人数, '記録が変わっている').toBe(2);
  expect(記録.編集中).toBeNull();
  // 記録画面は直す前の盤面（1 人）に戻っている
  expect(記録.盤面).toBe(1);
  await page.getByText('記録', { exact: true }).first().click();
  await expect(page.getByTestId('履歴の編集の帯')).toHaveCount(0);
  await こうなるまで待つ(
    () => page.locator('[data-testid^="名の欄-射手-"]').count(),
    (n) => n === 1,
    20000
  );
});

/**
 * 記録の情報を変える窓で、タグの × は押した 1 つだけを外す。
 *
 * 読める形に直したとき、外す位置と押した位置が同じ名前になって「どれも自分と違わない」
 * になり、× を押すとタグが全部消えていた（2026-09-19 に突き合わせで見つけた）。
 * 団体には書き込まない（× で閉じて、保存はしない）。
 */
test('記録の情報を変える：タグの × は押した 1 つだけを外す', async ({ page }) => {
  test.setTimeout(240_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 管理者モードにする(page);

  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('過去の記録表', { exact: true })).toBeVisible({ timeout: 20_000 });
  const 行 = page.getByText('[練習2]', { exact: false }).first();
  test.skip(
    !(await 行
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(() => true)
      .catch(() => false)),
    '種の記録「練習2」が無い'
  );
  await 行.click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録の情報を変える' }).click();
  // 三本線の窓のボタンにも同じ字があるので、窓の見出し（最後に出たほう）を取る
  const 見出し = page.getByText('記録の情報を変える', { exact: true }).last();
  await expect(見出し).toBeVisible({ timeout: 15_000 });

  // 設定の画面（後ろに残っている）にも同じ字があるので、窓の中だけを見る
  const 窓 = 見出し.locator('xpath=../..');

  // 種のタグ（正規練習）に、もう 1 つ足して 2 つにする。
  // 入力欄は controlled なので、窓が開ききる前に fill すると字が落ちる（README「e2e の待ち方」）。
  // iPhone（WebKit）では Enter が onSubmitEditing に届かないことがあるので、1 字ずつ打って「追加」を押す
  const 入力 = 窓.getByPlaceholder('新規追加');
  await expect(入力).toBeVisible({ timeout: 10_000 });
  await 入力.click();
  await 入力.pressSequentially('検証', { delay: 20 });
  await expect(入力).toHaveValue('検証');
  await 窓.getByText('追加', { exact: true }).click();
  await expect(窓.getByText('検証', { exact: true })).toBeVisible({ timeout: 10_000 });
  // 「正規練習」は選んだチップと、下の定型文の 2 か所に出る。選んだほう（先に出る）を押す
  const 正規練習 = 窓.getByText('正規練習', { exact: true });
  await expect(正規練習).toHaveCount(2);

  // 1 つ目（正規練習）のチップを押す（チップ全体が × の役）→ 検証 だけが残る（定型文のほうは残る）
  await 正規練習.first().click();
  await expect(正規練習).toHaveCount(1, { timeout: 10_000 });
  await expect(窓.getByText('検証', { exact: true }), '押していないタグまで消えた').toBeVisible();

  // 保存せずに閉じる（見出しの右の ×）。変えたので、捨ててよいかを聞かれる（2026-12-31）。団体には書かない
  await 窓.getByRole('button', { name: '閉じる' }).click();
  await page.getByTestId('アプリの窓').getByText('捨てて閉じる', { exact: true }).click();
  await expect(見出し).toHaveCount(0, { timeout: 10_000 });

  // 端末の戻る 1 回で、記録詳細から一覧へ戻る。続けて開いた窓（記録の道具 → 記録の情報を変える → 確かめの窓）の
  // 履歴が残って、何度戻っても詳細が閉じなかった（2026-12-31。src/backToClose.js の 閉じた窓の履歴を消す）
  await page.waitForTimeout(1000);
  await page.goBack();
  await expect(page.getByText('過去の記録表', { exact: true }), '戻るで一覧へ戻らない').toBeVisible({
    timeout: 10_000,
  });
});

// 12/8 本人「履歴で過去の記録表を開いた状態で、記録表で計を総計にすると履歴に飛ぶ」。
// 窓を閉じたときに窓の仕組みが自分で戻した履歴を react-navigation が読み、履歴タブへ引き戻していた（src/backToClose.js）
test('履歴の記録を記録画面で直している間に、計を総計にしても記録タブのまま', async ({ page }) => {
  test.setTimeout(240_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 管理者モードにする(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('(管理者モード解除)', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByText('[練習3]', { exact: false }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible({ timeout: 20_000 });
  const 選ばれたタブ = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role=tab]')]
        .filter((e) => e.getAttribute('aria-selected') === 'true')
        .map((e) => e.innerText.trim())
        .join(',')
    );
  await expect.poll(選ばれたタブ).toBe('記録');
  await page.getByText('Σ', { exact: true }).first().click();
  const 合計 = page.locator('[data-testid^="名の欄-合計-"]').first();
  await expect(合計).toBeVisible({ timeout: 20_000 });
  await 合計.click();
  await page.getByText('手前の計もまとめた総計にする', { exact: true }).click();
  await expect(合計).toContainText('総計', { timeout: 20_000 });
  await page.waitForTimeout(1500); // 窓の履歴を戻すのは閉じて 50ms 後
  expect(await 選ばれたタブ(), '履歴タブへ引き戻された').toBe('記録');
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible();
});

// 12/8：「記録画面で編集」で記録タブへ移っても住所が /history のまま残り、記録画面のメニューを戻る（Android の戻る）で
// 閉じると履歴タブへ飛んだ。react-navigation の history.go が窓の履歴のぶん数え違えていた（src/backToClose.js）
test('履歴の記録を記録画面で直している間に、メニューを戻るで閉じても記録タブのまま', async ({ page }) => {
  test.setTimeout(240_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 管理者モードにする(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('(管理者モード解除)', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByText('[練習3]', { exact: false }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible({ timeout: 20_000 });
  const 選ばれたタブ = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role=tab]')]
        .filter((e) => e.getAttribute('aria-selected') === 'true')
        .map((e) => e.innerText.trim())
        .join(',')
    );
  await expect.poll(選ばれたタブ).toBe('記録');
  await expect.poll(() => new URL(page.url()).pathname, { message: '住所も記録タブ' }).toBe('/record');
  await page.getByText('Σ', { exact: true }).first().click();
  const 合計 = page.locator('[data-testid^="名の欄-合計-"]').first();
  await expect(合計).toBeVisible({ timeout: 20_000 });
  await 合計.click();
  const 総計にする = page.getByText('手前の計もまとめた総計にする', { exact: true });
  await expect(総計にする).toBeVisible();
  await page.goBack();
  await expect(総計にする).toHaveCount(0, { timeout: 10_000 });
  await page.waitForTimeout(1000);
  expect(await 選ばれたタブ(), '履歴タブへ飛んだ').toBe('記録');
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible();
});

// 2027-01-02：移ってから 0.8 秒後に「戻る」を編集が受け始める。その前に窓を開いていると、戻るで窓が閉じずに
// 「変更を破棄しますか」を聞いた（GitHub の iPhone で上の検査が 1 回落ちた）。移ってすぐ、頁の中で続けて押す
test('履歴の記録を記録画面で直し始めてすぐ窓を開いても、戻るで閉じるのはその窓', async ({ page }) => {
  test.setTimeout(240_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 管理者モードにする(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('(管理者モード解除)', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByText('[練習3]', { exact: false }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '記録の道具' }).click();
  const 編集へ = page.getByRole('button', { name: '記録画面で編集' });
  await expect(編集へ).toBeVisible();
  const かかった = await 編集へ.evaluate(
    (ボタン) =>
      new Promise((次へ) => {
        ボタン.click();
        let 着いた = 0;
        const 見る = setInterval(() => {
          if (!着いた && document.querySelector('[data-testid="履歴の編集の帯"]')) 着いた = performance.now();
          if (!着いた || location.pathname !== '/record') return;
          // ボタンの字は絵の字（アイコンの字形）とつながるので、字だけの箱から探す
          const 画像 = [...document.querySelectorAll('div')]
            .find(
              (e) => !e.childElementCount && e.textContent === '画像' && e.getBoundingClientRect().width > 0
            )
            ?.closest('[tabindex="0"],[role=button]');
          if (!画像) return;
          clearInterval(見る);
          画像.click();
          次へ(performance.now() - 着いた);
        }, 10);
      })
  );
  expect(かかった, '窓を開くのが遅く、確かめたい順番になっていない').toBeLessThan(700);
  const 窓 = page.getByText('画像から立ち順を登録', { exact: true });
  await expect(窓).toBeVisible();
  await page.waitForTimeout(2000);
  await page.goBack();
  await expect(窓, '戻るで窓が閉じない').toBeHidden({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await expect(page.getByText('変更を破棄しますか', { exact: true })).toHaveCount(0);
  // 窓が無くなったら、戻るは今までどおり編集が受ける
  await page.waitForTimeout(800);
  await page.goBack();
  await expect(page.getByText('変更を破棄しますか', { exact: true })).toBeVisible({ timeout: 10_000 });
});

// 12/8 本人「履歴へ戻る（編集をやめるか聞く）にして」：編集中に戻る（窓は開いていない）を押すと、アプリの外や前の画面へ出ず、
// 「変更を破棄しますか」を聞く。続けるなら記録画面のまま、破棄なら履歴へ戻る
test('履歴の記録を記録画面で直している間に戻るを押すと、変更を破棄するか聞く', async ({ page }) => {
  test.setTimeout(240_000);
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 管理者モードにする(page);
  await page.getByText('履歴', { exact: true }).first().click();
  await expect(page.getByText('(管理者モード解除)', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByText('[練習3]', { exact: false }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  const 帯 = page.getByTestId('履歴の編集の帯');
  await expect(帯).toBeVisible({ timeout: 20_000 });
  const 選ばれたタブ = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role=tab]')]
        .filter((e) => e.getAttribute('aria-selected') === 'true')
        .map((e) => e.innerText.trim())
        .join(',')
    );
  await expect.poll(選ばれたタブ).toBe('記録');
  await page.waitForTimeout(1500); // 戻りを受けるのは記録タブへ移って 0.8 秒後から
  const 聞く = page.getByText('変更を破棄しますか', { exact: true });
  await page.goBack();
  await expect(聞く).toBeVisible({ timeout: 10_000 });
  expect(await 選ばれたタブ()).toBe('記録');
  await page.getByText('続ける', { exact: true }).click();
  await expect(聞く).toHaveCount(0);
  await expect(帯).toBeVisible();
  await page.waitForTimeout(800);
  // もう一度戻る：また聞く。今度は破棄して履歴へ
  await page.goBack();
  await expect(聞く).toBeVisible({ timeout: 10_000 });
  await page.getByText('変更を破棄', { exact: true }).click();
  await expect.poll(選ばれたタブ, { timeout: 15_000 }).toBe('履歴');
  await expect(帯).toHaveCount(0);
});
