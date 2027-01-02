/**
 * Google で団体を作る画面の「やめる」と「作成」が、もうある団体の口座に触らないこと（2026-12-25）。
 *
 * 登録メールアドレスを切り替えて確認のリンクを押したあと、団体に一度入るまでは、帳面（group_accounts）のアドレスが前のまま。
 * このあいだに新しいアドレスの Google を選ぶと、Google は団体の口座に入るのに、帳面からは「団体が無い」と見える。
 * 前はそこで作る画面を出していて、「やめる」で団体の口座が消え、「作成」でパスワードが替わって団体がもう 1 つできた。
 *
 * 偽の Google の窓を使うので、手元のエミュレーターだけで流す（npm run e2e:emu）。
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ, 団体で入る } from './helpers.mjs';

test.skip(process.env.FB_EMULATOR !== '1', '偽の Google の窓は手元のエミュレーターにだけある');

const 企画 = 'kyudoscoremanager-stg';
const 認証 = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const 帳面の根 = `http://127.0.0.1:8080/v1/projects/${企画}/databases/(default)/documents`;
const 管理 = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const 送る = async (道, 中身, 方法 = 'POST') => {
  const r = await fetch(道, { method: 方法, headers: 管理, body: 中身 ? JSON.stringify(中身) : undefined });
  if (!r.ok) throw new Error(`${方法} ${道} ${r.status} ${await r.text()}`);
  return r.json();
};
const 口座を作る = async (メール, 合言葉) =>
  (await 送る(`${認証}/projects/${企画}/accounts`, { email: メール, password: 合言葉, emailVerified: true }))
    .localId;
const 口座を引く = async (メール) =>
  ((await 送る(`${認証}/projects/${企画}/accounts:lookup`, { email: [メール] })).users || [])[0] || null;
const 団体を引く = async (メール) =>
  (
    await 送る(`${帳面の根}:runQuery`, {
      structuredQuery: {
        from: [{ collectionId: 'group_accounts' }],
        where: {
          fieldFilter: { field: { fieldPath: 'email' }, op: 'EQUAL', value: { stringValue: メール } },
        },
      },
    })
  ).filter((x) => x.document);

const 合言葉 = 'Kirikae-2026';
let 通し番 = 0;
/** 並べて流しても同じアドレスにならない印 */
const 新しい印 = () => `${Date.now()}-${++通し番}-${Math.floor(Math.random() * 1e6)}`;

/** 切り替えの確認のリンクを押し終えて、まだ入っていない団体。認証は新しいアドレス、帳面は前のアドレス */
async function 切り替えたばかりの団体() {
  const 印 = 新しい印();
  const 前 = `mae-${印}@example.com`;
  const 新 = `atarashii-${印}@example.com`;
  const 番号 = String(Math.floor(1e5 + 9e5 * Math.random()));
  const uid = await 口座を作る(新, 合言葉);
  const 字 = (v) => ({ stringValue: v });
  await 送る(
    `${帳面の根}/group_accounts/${番号}`,
    {
      fields: {
        id: 字(番号),
        email: 字(前),
        pendingEmail: 字(新),
        pendingUid: 字(uid),
        verified: { booleanValue: true },
      },
    },
    'PATCH'
  );
  await 送る(`${帳面の根}/groups/${番号}`, { fields: { groupName: 字('切り替えた部') } }, 'PATCH');
  return { 前, 新, 番号, uid };
}

/** 登録の画面で「Google で作る」を押し、偽の Google の窓でそのアドレスを選ぶ */
async function Googleを選ぶ(page, メール) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await page.getByText('団体アカウントを新規作成する', { exact: true }).click();
  const 窓を待つ = page.waitForEvent('popup');
  await page.getByText('Google で作る', { exact: true }).click();
  const 窓 = await 窓を待つ;
  // 偽の窓を読み終わる前に押すと、アドレスの欄が開かない・開いてもすぐ消える（混んだときに 12/28 の全件で落ちた）
  await 窓.waitForLoadState('load');
  await 窓.locator('#add-account-button').click();
  await 窓.locator('#email-input').fill(メール);
  await 窓.locator('#sign-in').click();
}
const やめる = (page) => page.getByText('別のアカウント・メールアドレスで作る', { exact: true });

test('アドレスを切り替えたばかりの団体の Google を選んでも、口座は消えず、団体も増えない', async ({
  page,
}) => {
  const 団 = await 切り替えたばかりの団体();
  await Googleを選ぶ(page, 団.新);
  const 知らせ = page.getByText('もう団体があります', { exact: true });
  await expect(知らせ.or(やめる(page))).toBeVisible({ timeout: 40_000 });
  // 作る画面が出てしまったら、前に危なかった「やめる」を押す
  if (await やめる(page).isVisible()) {
    await やめる(page).click();
    await page.waitForTimeout(1500);
  }
  expect((await 口座を引く(団.新))?.localId, '団体の口座が消えた').toBe(団.uid);
  await expect(知らせ).toBeVisible();
  expect((await 団体を引く(団.新)).length, '同じアドレスの団体が増えた').toBe(0);
  // 前のパスワードのまま、団体に入れる
  await page.getByText('OK', { exact: true }).click();
  await 団体で入る(page, 団.番号, 合言葉);
});

test('団体の無い前からある口座は、「やめる」で消さず、作ることもできる', async ({ page }) => {
  // メールで登録しかけて止まった人（口座はあるが団体が無い）
  const メール = `tochuu-${新しい印()}@example.com`;
  const uid = await 口座を作る(メール, 合言葉);
  await Googleを選ぶ(page, メール);
  await やめる(page).click({ timeout: 40_000 });
  await expect(page.getByText('Google で作る', { exact: true })).toBeVisible();
  expect((await 口座を引く(メール))?.localId, '前からある口座が消えた').toBe(uid);
});

test('新しくできた口座は、「やめる」で消す', async ({ page }) => {
  const メール = `hajimete-${新しい印()}@example.com`;
  await Googleを選ぶ(page, メール);
  await expect(やめる(page)).toBeVisible({ timeout: 40_000 });
  expect(await 口座を引く(メール)).not.toBeNull();
  await やめる(page).click();
  await expect(page.getByText('Google で作る', { exact: true })).toBeVisible();
  await expect.poll(() => 口座を引く(メール), '団体の無い口座が残った').toBeNull();
});

test('パスワードの無い口座で決め直している途中に戻るを押しても、閉じずに団体へ入る', async ({ page }) => {
  // 口座が無く帳面だけがある団体。Google を選ぶと、パスワードの無い口座ができ、その場で決める窓が出る
  const 印 = 新しい印();
  const メール = `kimenaoshi-${印}@example.com`;
  const 番号 = String(Math.floor(1e5 + 9e5 * Math.random()));
  const 字 = (v) => ({ stringValue: v });
  await 送る(
    `${帳面の根}/group_accounts/${番号}`,
    { fields: { id: 字(番号), email: 字(メール), verified: { booleanValue: true } } },
    'PATCH'
  );
  await 送る(`${帳面の根}/groups/${番号}`, { fields: { groupName: 字('決め直す部') } }, 'PATCH');
  await Googleを選ぶ(page, メール);
  const 窓 = page.getByTestId('パスワードを決め直す窓');
  await expect(窓).toBeVisible({ timeout: 30_000 });
  await page.route('**/accounts:update**', async (経路) => {
    await new Promise((解く) => setTimeout(解く, 2500));
    await 経路.fallback();
  });
  await 窓.getByPlaceholder('6文字以上').fill(合言葉);
  await 窓.getByText('決めて入る', { exact: true }).click();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await expect(窓, '途中で閉じた').toBeVisible();
  await expect(page.getByRole('tab', { name: '記録' })).toBeVisible({ timeout: 30_000 });
  expect((await 口座を引く(メール)).passwordHash, 'パスワードが付いていない').toBeTruthy();
});
