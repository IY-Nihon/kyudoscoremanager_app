/**
 * 出欠の画面で人を押し、日を押して、その場で出欠を直す（2027-01-01 本人。押した日だけ開く・直せる人は履歴と同じ）。
 *
 *   npm run e2e:emu -- e2e/shukketsuNaoshi.spec.mjs --project=スマホ
 *
 * お試しの分は通信しないので、どの環境でも流せる。最後の 1 つは、雲に届くことと、2 台で同時に直しても両方残ることを
 * 見る。この検査で作ったメンバーの記録だけ書く。記録を管理の資格（エミュレーターだけの Bearer owner）で直に書くので、
 * 手元のエミュレーターだけで流す。
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  管理者の窓で入る,
} from './helpers.mjs';
import { setDoc, req, fromFields, 検証のパスワード } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });

const 管理者モードにする = async (page) => {
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '管理者モード' }).click();
};
const お試しで出欠を開く = async (page, { 管理者 }) => {
  await 案内を止める(page);
  await page.goto('/');
  await page.getByTestId('お試しの入口').click();
  await page.getByText('高校', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  if (管理者) await 管理者モードにする(page);
  await page.getByRole('tab', { name: '出欠' }).click();
  await page.getByText('年度', { exact: true }).click();
  await page
    .getByText(/^\d+\/\d+$/)
    .first()
    .click();
  return page.getByRole('dialog', { name: /の出欠$/ });
};
/** 団体 100008 に管理者モードで入り、出欠の画面で、その名前の人の窓を開く */
const 団体で出欠を開く = async (page, 名前) => {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, '100008', 検証のパスワード());
  await 管理者モードにする(page);
  await 管理者の窓で入る(page, 検証のパスワード());
  await page.getByRole('tab', { name: '出欠' }).click();
  await page.getByText(名前, { exact: true }).click();
  return page.getByRole('dialog', { name: /の出欠$/ });
};
/** 窓の上の数（出席・遅刻・早退・欠席） */
const 数 = async (窓, 名) =>
  Number(
    await 窓.getByText(名, { exact: true }).first().locator('xpath=preceding-sibling::*[1]').innerText()
  );

test('お試し：日を押すと 4 つのボタンが開き、直すとその場で数が変わる。引いた日は欠席にできない', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const 窓 = await お試しで出欠を開く(page, { 管理者: true });
  const 出席の日 = 窓.getByRole('button', { name: /^\S*\d{4}-\d{2}-\d{2}.*出席/ }).first();
  await expect(出席の日).toHaveAttribute('aria-expanded', 'false');
  await expect(窓.getByTestId('出欠を直す'), '押す前から開いている').toHaveCount(0);
  const 前の遅刻 = await 数(窓, '遅刻');
  const 日 = (await 出席の日.innerText()).match(/\d{4}-\d{2}-\d{2}/)[0];
  const その日 = 窓.getByRole('button', { name: new RegExp(日) });
  await 出席の日.click();
  const 札 = 窓.getByTestId('出欠を直す');
  await expect(札).toHaveCount(1);
  await expect(札.getByRole('button', { name: '出席' })).toHaveAttribute('aria-pressed', 'true');
  await expect(札.getByRole('button', { name: '欠席' }), '引いた日を欠席にできる').toBeDisabled();
  await expect(窓.getByText('この日は引いた記録があるので、欠席にはできません')).toBeVisible();

  await 札.getByRole('button', { name: '遅刻' }).click();
  await expect(札.getByRole('button', { name: '遅刻' })).toHaveAttribute('aria-pressed', 'true');
  await expect(その日).toContainText('遅刻');
  await expect.poll(() => 数(窓, '遅刻'), '上の数が変わらない').toBe(前の遅刻 + 1);

  // もう一度押すと元に戻せる。日をもう一度押すと閉じる
  await 札.getByRole('button', { name: '出席' }).click();
  await expect.poll(() => 数(窓, '遅刻')).toBe(前の遅刻);
  await その日.click();
  await expect(札).toHaveCount(0);
});

test('お試し：管理者モードでなければ、今までどおり見るだけ', async ({ page }) => {
  test.setTimeout(120_000);
  const 窓 = await お試しで出欠を開く(page, { 管理者: false });
  await expect(窓.getByText(/^\d{4}-\d{2}-\d{2}$/).first()).toBeVisible();
  await expect(窓.getByRole('button', { name: /\d{4}-\d{2}-\d{2}/ })).toHaveCount(0);
});

test('お試し：オフラインの間は直さず、わけを窓の手前に出す', async ({ page, context, browserName }, 情報) => {
  test.skip(browserName !== 'webkit', 'オフラインは WebKit でだけ作れる（offlineEdit.spec と同じ）');
  test.setTimeout(120_000);
  const 窓 = await お試しで出欠を開く(page, { 管理者: true });
  await 窓
    .getByRole('button', { name: /\d{4}-\d{2}-\d{2}/ })
    .first()
    .click();
  const 札 = 窓.getByTestId('出欠を直す');
  const 前の遅刻 = await 数(窓, '遅刻');
  await context.setOffline(true);
  // 回線の知らせ（同じ場所に出る）が消えてから押す
  const 回線の知らせ = page.getByText('オフラインモード', { exact: true });
  await 回線の知らせ.waitFor({ timeout: 5_000 }).catch(() => {});
  await expect(回線の知らせ).toHaveCount(0, { timeout: 10_000 });
  await 札.getByRole('button', { name: '遅刻' }).click();
  await expect(page.getByText('オフラインのため直せません', { exact: true })).toBeVisible();
  if (process.env.SHOT) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOT}/offline-${情報.project.name}.png` });
  }
  await expect(札.getByRole('button', { name: '遅刻' })).toHaveAttribute('aria-pressed', 'false');
  expect(await 数(窓, '遅刻'), 'オフラインなのに直った').toBe(前の遅刻);
});

test('欠席の人を直すと雲に届く。2 台で同時に別の人を直しても両方残る', async ({ page, browser }, 情報) => {
  test.skip(process.env.FB_EMULATOR !== '1', '管理の資格で雲へ直に書くので、手元のエミュレーターだけで流す');
  test.setTimeout(180_000);
  const 事業 = 'kyudoscoremanager-stg';
  const 団体 = '100008';
  const 印 = Date.now().toString(36) + Math.floor(Math.random() * 1000);
  const 今 = new Date();
  // 今月の、今日より前の日（1 日は前の日が無いので今日。今日は記録があれば数える）
  const 日付 = new Date(今.getFullYear(), 今.getMonth(), Math.max(1, 今.getDate() - 1), 10);
  const 日 = [
    日付.getFullYear(),
    String(日付.getMonth() + 1).padStart(2, '0'),
    String(日付.getDate()).padStart(2, '0'),
  ].join('-');
  const 書く = async (道, 中身) =>
    expect((await setDoc(事業, `/groups/${団体}/${道}`, 中身, 'owner')).status, 道).toBe(200);
  const 休み = `yasumi-${印}`;
  const 引いた = `hiita-${印}`;
  await Promise.all([
    書く(`members/${休み}`, { id: 休み, name: `休み${印}`, gender: '男子', grade: 2 }),
    書く(`members/${引いた}`, { id: 引いた, name: `引いた${印}`, gender: '男子', grade: 2 }),
    書く(`officialPracticeDays/${日}`, { date: 日 }),
    書く(`sessions/naoshi-${印}`, {
      id: `naoshi-${印}`,
      title: '直す練習',
      date: 日付.getTime(),
      shotCount: 4,
      tags: [],
      attendance: { [休み]: 'absent', [引いた]: 'early' },
      archers: [
        { id: 'a1', memberId: 引いた, name: `引いた${印}`, gender: '男子', marks: ['○', '×', '○', '○'] },
      ],
      lastModified: Date.now(),
    }),
  ]);
  const 雲の出欠 = async () =>
    fromFields((await req(事業, `/groups/${団体}/sessions/naoshi-${印}`, { token: 'owner' })).json.fields)
      .attendance;

  const 窓 = await 団体で出欠を開く(page, `休み${印}`);
  const その日 = 窓.getByRole('button', { name: new RegExp(日) });
  await expect(その日).toContainText('欠席');
  await その日.click();
  const 札 = 窓.getByTestId('出欠を直す');
  await 札.getByRole('button', { name: '出席' }).click();
  await expect(その日).toContainText('出席');
  await expect.poll(雲の出欠, { timeout: 20_000 }).toEqual({ [休み]: 'present', [引いた]: 'early' });

  // 2 台で同時に、別の人を直す。前は記録 1 件ぶんを丸ごと送っていて、先に届いた直しが消えた
  const 別の端末 = await browser.newContext({
    ...情報.project.use,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const 乙 = await 別の端末.newPage();
    const 乙の窓 = await 団体で出欠を開く(乙, `引いた${印}`);
    const 乙のその日 = 乙の窓.getByRole('button', { name: new RegExp(日) });
    await 乙のその日.click();
    await Promise.all([
      札.getByRole('button', { name: '早退' }).click(),
      乙の窓.getByTestId('出欠を直す').getByRole('button', { name: '遅刻' }).click(),
    ]);
    await expect.poll(雲の出欠, { timeout: 20_000 }).toEqual({ [休み]: 'early', [引いた]: 'late' });
    await expect(その日).toContainText('早退');
    await expect(乙のその日).toContainText('遅刻');
  } finally {
    await 別の端末.close();
  }
});
