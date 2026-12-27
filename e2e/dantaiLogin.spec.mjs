/**
 * 団体ログインを、団体IDでも登録メールアドレスでも（2026-12-28 本人「うん」）。
 *
 * 上の組は検証環境でも手元のエミュレーターでも流れる。下の組は、アドレスを変えている途中・同じアドレスの団体が 2 つ・
 * 止めた口座などを作るので、手元のエミュレーターだけで流す（npm run e2e:emu）。
 */
import { test, expect } from '@playwright/test';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 案内を止める, 画面が出るまで待つ, 確かに打つ, 同意の窓なら同意する } from './helpers.mjs';

// 控えを使わない。まっさらな端末として始める
test.use({ storageState: { cookies: [], origins: [] } });

const 入れない文 = '団体ID・メールアドレスかパスワードが正しくありません';
const 団体の欄 = (page) => page.getByLabel('団体IDまたは登録メールアドレス', { exact: true });

async function 開く(page) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await expect(団体の欄(page)).toBeVisible({ timeout: 60_000 });
}

/** 欄に打って「ログイン」を押す。整う … 打った字がブラウザに整えられて、欄の値が打った字と違ってよい */
async function 打って押す(page, 団体かメール, 合言葉) {
  // 全角の字は 1 字ずつのキーでは打てないので、貼り付けと同じに入れる
  if (/^[\x21-\x7e]+$/.test(団体かメール)) await 確かに打つ(団体の欄(page), 団体かメール);
  else await 団体の欄(page).fill(団体かメール);
  await 確かに打つ(page.locator('input[type="password"]').first(), 合言葉);
  await page.getByText('ログイン', { exact: true }).click();
}

const 店 = (page) =>
  page.evaluate(() => {
    const s =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state || {};
    return { 団体: s.activeGroupId || null, 公開: s.publicGroupId || null, 役: s.activeRole || null };
  });
const 入った = (page, 団体) =>
  expect
    .poll(() => 店(page), { timeout: 60_000, message: '団体に入れない' })
    .toEqual({ 団体, 公開: 団体, 役: 'group' });

/** 断りの帯か窓の文を読む。次を試せるように消えるのを待つ */
async function 断られる(page, 文) {
  await expect(page.getByText(文).first()).toBeVisible({ timeout: 40_000 });
  const OK = page.getByText('OK', { exact: true });
  if (await OK.isVisible().catch(() => false)) await OK.click();
  await expect(page.getByText(文)).toHaveCount(0, { timeout: 20_000 });
}

// 100003 は使わない。listingConsent.spec.mjs が雲の「聞いた回数」を数えている間に入ると、こちらの画面にも札が出て
// 数が 1 つ増え、あちらが落ちる（2026-12-28 に GitHub の全件で 2 回）
for (const [名, 打つ字] of [
  ['ふつうに', 'stg-h@example.com'],
  ['大文字まじり', 'Stg-H@Example.com'],
  ['全角・前後の空白', '　ｓｔｇ-ｈ＠example.com '],
]) {
  test(`登録メールアドレスで入れる（${名}）。設定に団体IDが出る`, async ({ page }) => {
    await 開く(page);
    await 打って押す(page, 打つ字, 検証のパスワード());
    await 入った(page, '100008');
    await 同意の窓なら同意する(page);
    await page.getByRole('tab', { name: '設定', exact: true }).click();
    await expect(page.getByText(/^100008 \/ /)).toBeVisible({ timeout: 20_000 });
  });
}

test('入れないときの文は、団体ID・メールアドレス・パスワードのどれが違っても同じ', async ({ page }) => {
  test.setTimeout(150_000);
  await 開く(page);
  for (const [打つ字, 合言葉] of [
    ['100008', 'chigau-pw'],
    ['999999', 'chigau-pw'],
    ['stg-h@example.com', 'chigau-pw'],
    ['dare-mo-inai@example.com', 'chigau-pw'],
  ]) {
    await 打って押す(page, 打つ字, 合言葉);
    await 断られる(page, 入れない文);
  }
  expect((await 店(page)).団体).toBeNull();
});

test('欄は英字のキーボードで、自動の大文字と直しを切る。個人ログインは数字のまま、打ったメールは持ち込まない', async ({
  page,
}) => {
  // 幅の狭いスマホ。見本の字が切れず、パスワードの目の印が枠の中に収まる
  await page.setViewportSize({ width: 320, height: 640 });
  await 開く(page);
  const 欄 = 団体の欄(page);
  await expect(欄).toHaveAttribute('type', 'email');
  await expect(欄).toHaveAttribute('autocapitalize', 'none');
  await expect(欄).toHaveAttribute('autocorrect', 'off');
  await expect(欄).toHaveAttribute('autocomplete', 'username');
  const 測り = await page.evaluate(() => {
    const [団体, 合言葉] = [...document.querySelectorAll('input')];
    const 紙 = document.createElement('canvas').getContext('2d');
    const 形 = getComputedStyle(団体);
    紙.font = `${形.fontSize} ${形.fontFamily}`;
    const 中 = 団体.clientWidth - parseFloat(形.paddingLeft) - parseFloat(形.paddingRight);
    const 目 = document.querySelector(
      '[aria-label="入力した字を表示"] div, [aria-label="入力した字を表示"] span'
    );
    return {
      見本の幅: 紙.measureText(団体.placeholder).width,
      欄の幅: 中,
      目の右: 目.getBoundingClientRect().right,
      枠の右: 合言葉.parentElement.getBoundingClientRect().right,
    };
  });
  expect(測り.見本の幅, `見本の字が切れる ${JSON.stringify(測り)}`).toBeLessThanOrEqual(測り.欄の幅);
  expect(測り.目の右, `目の印が枠の外 ${JSON.stringify(測り)}`).toBeLessThanOrEqual(測り.枠の右);

  await 確かに打つ(欄, 'stg-h@example.com');
  await page.getByText('個人', { exact: true }).click();
  const 個人の団体欄 = page.getByLabel('団体ID', { exact: true });
  await expect(個人の団体欄).toHaveValue('');
  await expect(個人の団体欄).toHaveAttribute('inputmode', 'numeric');
  // 団体IDなら、今までどおり行き来しても残る
  await 確かに打つ(個人の団体欄, '100008');
  await page.getByText('団体', { exact: true }).click();
  await expect(欄).toHaveValue('100008');
});

test('「パスワードを忘れた」はメールアドレスでも送れる。団体が無いアドレスでも同じ文', async ({ page }) => {
  await 開く(page);
  // 本物のメールは送らない。1 通目は送れた、2 通目は口座が無い、の返事にする
  const 宛先たち = [];
  await page.route(/accounts:sendOobCode/, (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    const { email } = route.request().postDataJSON();
    宛先たち.push(email);
    const ある = 宛先たち.length === 1;
    return route.fulfill({
      status: ある ? 200 : 400,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(ある ? { email } : { error: { code: 400, message: 'EMAIL_NOT_FOUND' } }),
    });
  });
  for (const 打つ字 of ['Stg-H@example.com', 'dare-mo-inai@example.com']) {
    await page.getByText('パスワードを忘れた', { exact: true }).click();
    // 送るボタンだけにする（「ログイン」も並んでいて紛らわしかった）
    await expect(page.getByText('ログイン', { exact: true })).toHaveCount(0);
    await 確かに打つ(団体の欄(page), 打つ字);
    await page.getByText('パスワード再設定メールを送信', { exact: true }).click();
    await 断られる(page, /このアドレスの団体があれば、パスワード再設定用のリンクを送りました/);
  }
  expect(宛先たち).toEqual(['stg-h@example.com', 'dare-mo-inai@example.com']);
  // 閉じれば「ログイン」が戻る。「メールアドレスを忘れた」でも同じ
  await expect(page.getByText('ログイン', { exact: true })).toBeVisible();
  await page.getByText('メールアドレスを忘れた', { exact: true }).click();
  await expect(page.getByText('確認のメールを送る', { exact: true })).toBeVisible();
  await expect(page.getByText('ログイン', { exact: true })).toHaveCount(0);
  await page.getByText('キャンセル', { exact: true }).click();
  await expect(page.getByText('ログイン', { exact: true })).toBeVisible();
});

test.describe('口座と団体の様子ごと（手元のエミュレーターだけ）', () => {
  test.skip(process.env.FB_EMULATOR !== '1', '口座を作り替えるので、手元のエミュレーターだけで流す');

  const 企画 = 'kyudoscoremanager-stg';
  const 認証 = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${企画}`;
  const 帳面の根 = `http://127.0.0.1:8080/v1/projects/${企画}/databases/(default)/documents`;
  const 送る = async (道, 中身, 方法 = 'POST') => {
    const r = await fetch(道, {
      method: 方法,
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: 中身 ? JSON.stringify(中身) : undefined,
    });
    if (!r.ok) throw new Error(`${方法} ${道} ${r.status} ${await r.text()}`);
    return r.json();
  };
  const 合言葉 = 'Meado-2026';
  let 通し番 = 0;
  const 新しい印 = () => `${Date.now()}-${++通し番}-${Math.floor(Math.random() * 1e4)}`;
  const 口座を作る = async (メール, 確認済み = true) =>
    (await 送る(`${認証}/accounts`, { email: メール, password: 合言葉, emailVerified: 確認済み })).localId;
  const 欄に = (o) =>
    Object.fromEntries(
      Object.entries(o).map(([k, v]) => [
        k,
        typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v },
      ])
    );
  /** 団体を作って団体IDを返す */
  async function 団体を作る(帳面) {
    const 番号 = String(Math.floor(1e5 + 9e5 * Math.random()));
    await 送る(`${帳面の根}/group_accounts/${番号}`, { fields: 欄に({ id: 番号, ...帳面 }) }, 'PATCH');
    await 送る(`${帳面の根}/groups/${番号}`, { fields: 欄に({ groupName: '検査の部' }) }, 'PATCH');
    return 番号;
  }
  const 帳面を読む = async (番号) => {
    const { fields } = await 送る(`${帳面の根}/group_accounts/${番号}`, null, 'GET');
    return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.stringValue ?? v.booleanValue]));
  };

  test('アドレスを変えている途中（リンクを押したばかり）でも、新しいアドレスで入れて、帳面も仕上がる', async ({
    page,
  }) => {
    const 印 = 新しい印();
    const [前, 新] = [`mae-${印}@example.com`, `atarashii-${印}@example.com`];
    const uid = await 口座を作る(新);
    const 番号 = await 団体を作る({ email: 前, pendingEmail: 新, pendingUid: uid, verified: true });
    await 開く(page);
    await 打って押す(page, 新, 合言葉);
    await 入った(page, 番号);
    expect(await 帳面を読む(番号)).toEqual({
      id: 番号,
      email: 新,
      previousEmail: 前,
      ownerUid: uid,
      verified: true,
    });
  });

  test('メールで入った団体でも、入り直しの窓でパスワードを入れれば続けられる', async ({ page }) => {
    const メール = `naoshi-${新しい印()}@example.com`;
    await 口座を作る(メール);
    const 番号 = await 団体を作る({ email: メール, verified: true });
    await 開く(page);
    await 打って押す(page, メール, 合言葉);
    await 入った(page, 番号);
    await 同意の窓なら同意する(page);
    // 開いた直後は、メールの確認を裏で確かめていて、済んでいれば窓を下ろす（updateBar.spec.mjs と同じ待ち）
    await page.waitForTimeout(5000);
    await page.evaluate(() => globalThis.__入り直しの窓を出す());
    const 窓 = page.getByTestId('入り直しの窓');
    await expect(窓).toBeVisible({ timeout: 10_000 });
    await expect(窓.getByText(番号, { exact: true })).toBeVisible();
    await 確かに打つ(窓.getByLabel('パスワード', { exact: true }), 合言葉);
    await 窓.getByText('ログインし直す', { exact: true }).click();
    await expect(窓).toHaveCount(0, { timeout: 30_000 });
    await 入った(page, 番号);
  });

  test('団体の無いアドレス・同じアドレスの団体が 2 つ・止めた口座は、入ったままにせず知らせる', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const 印 = 新しい印();
    const [無い, 二つ, 止めた] = ['nai', 'futatsu', 'tometa'].map((x) => `${x}-${印}@example.com`);
    await 口座を作る(無い);
    await 口座を作る(二つ);
    const 番号たち = [await 団体を作る({ email: 二つ }), await 団体を作る({ email: 二つ })].sort();
    const 止めた口座 = await 口座を作る(止めた);
    const 止めた団体 = await 団体を作る({ email: 止めた, verified: true });
    await 送る(`${認証}/accounts:update`, { localId: 止めた口座, disableUser: true });
    await 開く(page);
    await 打って押す(page, 無い, 合言葉);
    await 断られる(page, /このメールアドレスの団体が見つかりません/);
    await 打って押す(page, 二つ, 合言葉);
    await 断られる(page, new RegExp(`団体は 2 つあります（団体ID ${番号たち.join('・')}）`));
    // 止めた口座：団体IDでもメールアドレスでも入れず、出る文も同じ
    const 文たち = [];
    for (const 字 of [止めた団体, 止めた]) {
      await 打って押す(page, 字, 合言葉);
      const 出た = page.getByTestId('アプリの帯').or(page.getByTestId('アプリの窓'));
      await expect(出た).toBeVisible({ timeout: 40_000 });
      文たち.push(await 出た.innerText());
      const OK = page.getByText('OK', { exact: true });
      if (await OK.isVisible().catch(() => false)) await OK.click();
      await expect(出た).toHaveCount(0, { timeout: 20_000 });
    }
    expect(文たち[1]).toBe(文たち[0]);
    expect((await 店(page)).団体).toBeNull();
  });

  test('登録メールが未確認の団体は、メールで入っても、団体IDのときと同じ確認の画面になる', async ({
    page,
  }) => {
    const メール = `mikakunin-${新しい印()}@example.com`;
    await 口座を作る(メール, false);
    await 団体を作る({ email: メール });
    await 開く(page);
    await 打って押す(page, メール, 合言葉);
    await expect(page.getByTestId('メールの確認の画面')).toBeVisible({ timeout: 60_000 });
  });
});
