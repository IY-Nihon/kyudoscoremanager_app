/**
 * 読み上げ（VoiceOver・TalkBack）とキーボードで使えるか（2026-12-31 本人「全部やる」）。決まりは src/yomiage.js・src/rn.js。
 *
 *   npm run e2e:emu -- e2e/yomiage.spec.mjs --project=スマホ
 *
 * お試しモード（アカウントなし）で見る。雲には書かない
 */
import { test, expect } from '@playwright/test';
import { 案内を止める } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

async function お試しに入る(page) {
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  // 使い方の案内は窓として伝わり、手順が替わるたびに焦点が移って題を読む（2026-12-31）
  const 案内 = page.getByRole('dialog', { name: /^使い方の案内 1 \/ \d+ ようこそ$/ });
  await expect(案内).toBeFocused({ timeout: 60_000 });
  await page.getByText('次へ', { exact: true }).click();
  await expect(page.getByRole('dialog', { name: /^使い方の案内 2 \/ / })).toBeFocused({ timeout: 10_000 });
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
}

/** いま見えている所の、役割の無い押す所・名前の無い押す所・押す所の中の押す所 */
const 足りない所 = (page) =>
  page.evaluate(() => {
    const 窓 = [...document.querySelectorAll('[role=dialog]')].pop();
    const 根 = 窓 || document.body;
    const 見える = (部) => {
      const 箱 = 部.getBoundingClientRect();
      return 箱.width && 箱.height && !部.closest('[aria-hidden=true],[inert]');
    };
    const 名 = (部) => {
      const 拾う = (点) =>
        点.nodeType === 3
          ? 点.textContent
          : 点.nodeType === 1 && 点.getAttribute('aria-hidden') !== 'true'
            ? 点.getAttribute('aria-label') || [...点.childNodes].map(拾う).join('')
            : '';
      // 絵の字（Ionicons）は名前にならない
      return (拾う(部) || 部.placeholder || '')
        .replace(/[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFF}]/gu, '')
        .trim();
    };
    const 所 = (部) => {
      const 箱 = 部.getBoundingClientRect();
      return `${部.getAttribute('data-testid') || 部.tagName}@${Math.round(箱.x)},${Math.round(箱.y)}「${名(部).slice(0, 12)}」`;
    };
    const 全部 = [...根.querySelectorAll('[tabindex="0"],button,input,textarea')].filter(見える);
    return {
      窓の名前が無い: !!窓 && !窓.getAttribute('aria-label'),
      // 窓の外の「押すと閉じる幕」に焦点が当たると、TalkBack が名前の無い物として読む
      焦点が隠れた所: !!document.activeElement.closest('[aria-hidden=true]'),
      役割なし: 全部
        .filter((部) => !部.getAttribute('role') && !/^(BUTTON|INPUT|TEXTAREA)$/.test(部.tagName))
        .map(所),
      名前なし: 全部.filter((部) => !名(部)).map(所),
      入れ子: 全部
        .filter(
          (部) => 部.getAttribute('role') === 'button' && 部.querySelector('[tabindex="0"],input,button')
        )
        .map(所),
    };
  });
const 良い = { 窓の名前が無い: false, 焦点が隠れた所: false, 役割なし: [], 名前なし: [], 入れ子: [] };

test('どの画面・窓でも、押す所に役割と名前があり、画面に目印と見出しがある', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.waitForTimeout(500);
  expect(await 足りない所(page), '記録').toEqual(良い);
  await page.getByText('表示', { exact: true }).click();
  await expect(page.getByRole('dialog', { name: '表示の大きさ' })).toBeVisible();
  expect(await 足りない所(page), '表示の大きさ').toEqual(良い);
  // 開いた直後は、窓がまだ Esc を受けていないことがある
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  for (const [名, 見出し] of [
    ['履歴', '過去の記録表'],
    ['分析', '的中分析'],
    ['出欠', '出欠管理'],
    ['メンバー', 'メンバー管理'],
    ['設定', '設定'],
  ]) {
    await page.getByRole('tab', { name: 名 }).click();
    await expect(page.getByRole('main', { name: 名 })).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 見出し, exact: true })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(700);
    expect(await 足りない所(page), 名).toEqual(良い);
  }
  await page.getByRole('tab', { name: 'メンバー' }).click();
  await page.getByRole('button', { name: 'メンバーを追加' }).click();
  await expect(page.getByRole('dialog', { name: 'メンバーの編集' })).toBeVisible();
  expect(await 足りない所(page), 'メンバーの編集').toEqual(良い);
  // 名前を入れずに保存すると、欄に誤りが結び付く
  await page.getByText('保存する', { exact: true }).click();
  const 欄 = page.getByRole('textbox', { name: '名前', exact: true });
  await expect(欄).toHaveAttribute('aria-invalid', 'true');
  const 先 = await 欄.getAttribute('aria-describedby');
  await expect(page.locator(`[id="${先}"]`)).toHaveText(
    await page.getByTestId('入力の誤り-名前').innerText()
  );
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByText('矢数: ', { exact: false }).first().click();
  await expect(page.getByRole('button', { name: '次の記録' })).toBeVisible();
  await page.waitForTimeout(700);
  expect(await 足りない所(page), '記録の詳細').toEqual(良い);
});

test('矢所：矢印キーで点を動かし、Enter で置ける。外れは的の内側に置けない', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.locator('[data-testid^="ます-"]').first().click();
  const 的 = page.getByTestId('矢所の的');
  await expect(的).toBeVisible({ timeout: 15_000 });
  // マウスを乗せただけでは読まない（窓が開いたときの的の案内にかぶさる）
  const 位置の声 = page.getByRole('status').filter({ hasText: /^中心から/ });
  const 箱 = await 的.boundingBox();
  await page.mouse.move(箱.x + 箱.width / 2 + 20, 箱.y + 箱.height / 2 + 10);
  await page.mouse.move(箱.x + 箱.width / 2 + 24, 箱.y + 箱.height / 2 + 12);
  await page.waitForTimeout(300);
  await expect(位置の声).toHaveCount(0);
  await page.mouse.move(1, 1);
  await 的.focus();
  for (let 回 = 0; 回 < 5; 回++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(page.getByText('中心から右に50%、上に2%、的の内側', { exact: true })).toHaveCount(1);
  await page.keyboard.press('Enter');
  const 矢所 = () =>
    page.evaluate(() => {
      const 生 = globalThis.__弓道の控え?.() || localStorage.getItem('archery-score-storage') || '{}';
      const 人たち = JSON.parse(生).state?.archers || [];
      const 所 = 人たち.flatMap((人) => (人.arrowLocations || []).filter(Boolean))[0];
      return 所 ? [所.x, 所.y] : null;
    });
  await expect.poll(矢所).toEqual([0.5, -0.02]);
  await expect(page.getByText(/^置きました。中心から右に50%/)).toHaveCount(1);
  // ○は的の外に置けない
  for (let 回 = 0; 回 < 8; 回++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/的の内側で離してください/).first()).toBeVisible();
  expect(await 矢所()).toEqual([0.5, -0.02]);
});

test('分析のグラフ：中身を文で読め、左右の矢印で点を選べる', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page);
  await page.getByRole('tab', { name: '分析' }).click();
  await page
    .getByRole('main', { name: '分析' })
    .getByRole('button', { name: /\d+\.\d%/ })
    .first()
    .click();
  const 図 = page.getByTestId('的中率の推移の図');
  await expect(図).toBeVisible({ timeout: 20_000 });
  await expect(図).toHaveAttribute('aria-label', /^的中率の推移。.+%.*左右の矢印キーで点を選べます。$/);
  await 図.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('的中率の推移の図')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('的中率の推移の図')).toBeFocused();
  await expect(page.getByText(/ の詳細$/).first()).toBeVisible();
});

test('閉じたマスは、Enter を押さえたままにすると開いて直せる', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '入力したマスを自動でロック' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('switch', { name: '入力したマスを自動でロック' })).toBeChecked();
  await page.getByRole('tab', { name: '記録' }).click();
  const マス = page.locator('[data-testid^="ます-"][data-testid$="-0"]').first().getByRole('button');
  await マス.focus();
  await page.keyboard.press('Enter');
  await expect(マス).toHaveAttribute('aria-label', /的中$/);
  await expect(page.getByTestId('矢所の的')).toBeVisible({ timeout: 15_000 });
  // 開いた窓で続けて Enter を押しても閉じない（窓の外の幕に焦点が当たっていて、閉じていた。12/31）
  await expect(page.getByRole('dialog')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  await expect(page.getByTestId('矢所の的')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 閉じるまで待つ（押しても変わらず、知らせが出る）。押すと入れた時刻が新しくなるので、閉じる秒数より長く間をあける
  await expect(async () => {
    // まだ閉じていなければ矢所の窓が開くので、先に閉じる（開いたままの Enter では、窓は閉じない）
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 2_000 });
    await page.waitForTimeout(11_000);
    await マス.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/このマスはロックされています/)).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 60_000 });
  const 前 = await マス.getAttribute('aria-label');
  await マス.focus();
  await page.keyboard.down('Enter');
  await expect(page.getByTestId('矢所の的')).toBeVisible({ timeout: 5_000 });
  await page.keyboard.up('Enter');
  await expect(マス).toHaveAttribute('aria-label', 前);
  await expect(page.getByRole('dialog')).toBeFocused(); // 操作が窓へ移ってから押す（出た瞬間の Esc は届かないことがある）
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await マス.focus();
  await page.keyboard.press('Enter');
  await expect(マス).not.toHaveAttribute('aria-label', 前);
});

test('登録の画面：同意のチェックの状態が分かり、文の中のリンクは Enter で開く（チェックは変わらない）', async ({
  page,
}) => {
  await 案内を止める(page);
  await page.addInitScript(() => {
    window.__開いた = [];
    window.open = (先) => (window.__開いた.push(String(先)), null);
  });
  await page.goto('/');
  await page.getByText('団体アカウントを新規作成する', { exact: true }).click({ timeout: 60_000 });
  const 同意 = page.getByRole('checkbox').first();
  await expect(同意).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 });
  await page.getByRole('link', { name: '利用規約' }).first().focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__開いた.length)).toBe(1);
  await expect(同意).toHaveAttribute('aria-checked', 'false');
  await 同意.focus();
  await page.keyboard.press('Space');
  await expect(同意).toHaveAttribute('aria-checked', 'true');
});

test('記録表は、1射目から順に読み、最後に名前と成績を読む。絵の字は名前に混ざらない', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page);
  await page.getByText('人', { exact: true }).first().click();
  await page.waitForTimeout(500);
  const 名たち = await page.evaluate(() =>
    [...document.querySelectorAll('[role=main] [role=button]')].map(
      (部) => 部.getAttribute('aria-label') || ''
    )
  );
  const マス = 名たち.filter((名) => /射目/.test(名));
  expect(マス.slice(0, 5)).toEqual([
    '1立目 大前 名前未設定 1射目 未記入',
    '1立目 大前 名前未設定 2射目 未記入',
    '1立目 大前 名前未設定 3射目 未記入',
    '1立目 大前 名前未設定 4射目 未記入',
    '2立目 大前 名前未設定 1射目 未記入',
  ]);
  expect(名たち[名たち.indexOf(マス.at(-1)) + 1]).toMatch(/^選択（大前 名前未設定 /);
  // 見た目は前のまま（1射目がいちばん下）
  const 縦 = async (番) =>
    (await page.locator(`[data-testid^="ます-"][data-testid$="-${番}"]`).first().boundingBox()).y;
  expect(await 縦(0)).toBeGreaterThan(await 縦(7));
  // 絵の字（Ionicons）は、読み上げから外れている
  const 絵の字 = await page.evaluate(
    () =>
      [...document.querySelectorAll('div,span')].filter(
        (部) =>
          !部.children.length &&
          /[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFF}]/u.test(部.textContent) &&
          !部.closest('[aria-hidden=true]')
      ).length
  );
  expect(絵の字).toBe(0);
});

test('上のタブは、中の順番でも本文より先にある（読み上げでタブの次へ進むと本文に行く）', async ({ page }) => {
  test.setTimeout(150_000);
  await お試しに入る(page);
  for (const 名 of ['記録', '履歴', '設定']) {
    await page.getByRole('tab', { name: 名 }).click();
    await expect(page.getByRole('main', { name: 名 })).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          !!(
            document
              .querySelector('[role=tablist]')
              .compareDocumentPosition(document.querySelector('[role=main]')) &
            Node.DOCUMENT_POSITION_FOLLOWING
          )
      ),
      名
    ).toBe(true);
  }
});

test('AI のボタンは、Tab で届き、Enter でも Space でも開く（前は届いても開かなかった。2027-01-01）', async ({
  page,
}) => {
  await お試しに入る(page);
  await page.getByRole('tab', { name: '設定' }).click();
  const ボタン = page.getByRole('button', { name: 'AIアシスタントを開く' });
  const 窓 = page.getByRole('dialog', { name: 'AIアシスタント' });
  await page.getByRole('tab', { name: '記録' }).focus();
  const 届いた = () => ボタン.evaluate((部) => 部 === document.activeElement);
  for (let i = 0; i < 120 && !(await 届いた()); i++) await page.keyboard.press('Tab');
  expect(await 届いた(), 'Tab で AI のボタンに届かない').toBe(true);
  for (const 鍵 of ['Enter', 'Space']) {
    await ボタン.focus();
    await page.keyboard.press(鍵);
    await expect(窓).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(窓).toHaveCount(0);
  }
});
