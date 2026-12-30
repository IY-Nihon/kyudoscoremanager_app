/**
 * 部員 0 人の団体のはじめの画面と、名簿の貼り付け（2026-12-29）。AI の返事は差し替える（枠を使わない）。名前は架空。
 * 上の 2 つは押すところまでで、団体には書き込まない。登録は、エミュレーターに作った団体でだけする
 */
import { test, expect } from '@playwright/test';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import {
  お知らせの版,
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  同意の窓なら同意する,
  設定の中を開く,
  個人で入る,
  残った端末を閉じる,
} from './helpers.mjs';
import { 文書の根, 管理, 検査の団体を作る, 名簿で引く } from './emu-dantai.mjs';

test.afterEach(({ browser, page }) => 残った端末を閉じる(browser, page));

const 名簿 = '1年\n山田 太郎 男\n佐藤花子\n林 蓮 退部\n鈴木 一郎 090-0000-0001';
const 答え = {
  members: [
    { name: '山田 太郎', grade: '1年', gender: '男' },
    { name: '佐藤 花子', grade: '', gender: '' },
    { name: '鈴木 一郎', grade: '', gender: '男' },
    { name: '幻 次郎', grade: '1年', gender: '' },
  ],
  excluded: [{ name: '林 蓮', reason: '退部' }],
  questions: [],
};

/** AI の返事を差し替え、送った体を控える */
async function AIを差し替える(page, 送った, 返す = { status: 200, 答え }) {
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\//, (経路) => {
    if (経路.request().method() !== 'POST') return 経路.fallback();
    送った.push(経路.request().postData() || '');
    return 経路.fulfill({
      status: 返す.status,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(返す.答え) }] } }] }),
    });
  });
}

const 撮る = async (page, 名, 情報) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700); // 窓がせり上がるのを待つ
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${情報.project.name}-${名}.png` });
};

const 行 = (page, 名) => page.getByTestId('名簿の行').filter({ hasText: 名 });

test.describe('部員0人の団体', () => {
  test.use({ storageState: 'e2e/.auth/100005.json' });

  test('案内より先に、メンバーの登録をすすめる（記録・メンバーの両方）', async ({ page }, 情報) => {
    await page.goto('/');
    const 札 = page.getByTestId('はじめの名簿').filter({ visible: true });
    await expect(札).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => localStorage.removeItem('tutorialDoneVersion'));
    await page.reload();
    await expect(札).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
    await 撮る(page, '1-記録', 情報);
    // 1 人ずつ：メンバーの新規登録が開く。そこから名簿の貼り付けへも行ける
    await page.getByTestId('はじめの名簿-一人ずつ').filter({ visible: true }).click();
    await expect(page.getByText('新規登録', { exact: true })).toBeVisible();
    await 撮る(page, '2-一人ずつ', 情報);
    await page.getByTestId('名簿を貼り付けてまとめて登録').click();
    await expect(page.getByTestId('名簿の欄')).toBeVisible();
    await expect(page.getByText('新規登録', { exact: true })).toHaveCount(0);
    await page.getByTestId('名簿の窓').getByLabel('閉じる').click();
    await expect(page.getByTestId('名簿の窓')).toHaveCount(0);
    await expect(page.getByTestId('メンバーの一覧').getByTestId('はじめの名簿')).toBeVisible();
  });

  test('名簿を貼る→読み取る→確かめる。閉じるときは確かめ、登録しない', async ({ page }, 情報) => {
    const 送った = [];
    await 案内を止める(page);
    await AIを差し替える(page, 送った);
    await page.goto('/');
    await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click({ timeout: 30_000 });
    // 空のまま
    await expect(page.getByTestId('名簿を読み取る')).toBeDisabled();
    await expect(page.getByTestId('名簿の欄')).toHaveAttribute('placeholder', /^例\n1年\n山田 太郎/);
    await 撮る(page, '2b-空', 情報);
    // ファイル（CSV）は貼る欄に入る。電話の列は入れない
    const 選ぶ = page.waitForEvent('filechooser');
    await page.getByTestId('名簿のファイルを選ぶ').click();
    await (
      await 選ぶ
    ).setFiles({
      name: '名簿.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('氏名,学年,電話\n山田 太郎,1,090-0000-0001\n'),
    });
    await expect(page.getByTestId('名簿の欄')).toHaveValue('氏名\t学年\n山田 太郎\t1');
    await page.getByTestId('名簿の欄').fill(名簿);
    await 撮る(page, '3-貼る', 情報);
    await page.getByTestId('名簿を読み取る').click();

    await expect(page.getByText('確かめて登録', { exact: true })).toBeVisible({ timeout: 20_000 });
    expect(送った).toHaveLength(1);
    expect(送った[0]).toContain('鈴木 一郎');
    expect(送った[0], '電話番号を送っている').not.toContain('090-0000');
    await expect(行(page, '幻 次郎')).toContainText('元の名簿に無い名前です');
    await expect(行(page, '林 蓮')).toContainText('退部');
    await 撮る(page, '4-確かめる', 情報);
    // 学年を選ぶまで登録できない
    await page.getByTestId('名簿を登録する').click();
    await expect(page.getByTestId('名簿の誤り')).toHaveText('学年を選んでいない人が2人います。');
    // 人を押すと、名前・学年・性別をその場で直せる。完了 を押すまで、行は元の所にいる
    await page.getByLabel('佐藤 花子を直す').click();
    const 学年の帯 = page.getByRole('radiogroup', { name: '学年' });
    const 二年 = 学年の帯.getByRole('radio', { name: '2年', exact: true });
    await 二年.click();
    await page
      .getByRole('radiogroup', { name: '性別' })
      .getByRole('radio', { name: '女子', exact: true })
      .click();
    await page.getByRole('textbox', { name: '名前', exact: true }).fill('佐藤 華子');
    await expect(二年).toHaveAttribute('aria-checked', 'true');
    await 撮る(page, '4b-直す', 情報);
    await page.getByText('完了', { exact: true }).click();
    await expect(page.getByTestId('名簿の組-2')).toContainText('佐藤 華子');
    await expect(page.getByTestId('名簿の組-2')).toContainText('女子');
    await page.getByTestId('学年をまとめて選ぶ').getByRole('radio', { name: '1年', exact: true }).click();
    await expect(page.getByTestId('学年をまとめて選ぶ')).toHaveCount(0);
    await expect(page.getByTestId('名簿の組-1')).toContainText('鈴木 一郎');
    // 外す・戻す
    await page.getByLabel('山田 太郎を直す').click();
    await page.getByLabel('山田 太郎を登録しない').click();
    await expect(page.getByTestId('登録しない人')).toContainText('山田 太郎');
    await expect(page.getByTestId('名簿を登録する')).toHaveText('2人を登録する');
    await page.getByLabel('山田 太郎を登録する').click();
    await expect(page.getByTestId('名簿を登録する')).toHaveText('3人を登録する');

    // 貼る画面へ戻るときも、捨ててよいか聞く
    await page.getByLabel('名簿を貼り直す').click();
    await page.getByText('続ける', { exact: true }).click();
    await expect(page.getByTestId('名簿を登録する')).toHaveText('3人を登録する');
    await page.getByLabel('名簿を貼り直す').click();
    await page.getByText('捨てて戻る', { exact: true }).click();
    await expect(page.getByTestId('名簿の欄')).toHaveValue(名簿);
    await page.getByTestId('名簿を読み取る').click();
    await expect(page.getByTestId('名簿を登録する')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('名簿の窓').getByLabel('閉じる').click();
    await expect(page.getByText(/まだ登録していません/)).toBeVisible();
    await page.getByText('閉じる', { exact: true }).last().click();
    await expect(page.getByTestId('名簿の窓')).toHaveCount(0);
    await expect(page.getByTestId('はじめの名簿').filter({ visible: true })).toBeVisible();
  });

  // 本物の Android で、貼ったあと「読み取る」がキーボードの下に隠れた（2026-12-29。e2e/tanmatsu）
  test('貼り付けたら、スマホではキーボードを閉じて「読み取る」を見せる', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click({ timeout: 30_000 });
    await page.waitForTimeout(600);
    const 欄 = page.getByTestId('名簿の欄');
    await 欄.click();
    await 欄.pressSequentially('1年');
    await expect(欄, '打っている間は閉じない').toBeFocused();
    await 欄.evaluate((物) => 物.dispatchEvent(new Event('paste', { bubbles: true })));
    await page.waitForTimeout(300);
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await expect(欄).not.toBeFocused();
    else await expect(欄, 'パソコンでは続けて打てる').toBeFocused();
    await expect(欄).toHaveValue('1年');
    await expect(page.getByTestId('名簿を読み取る')).toBeInViewport({ ratio: 1 });
  });

  test('AI が混んでいるときは文で知らせ、貼った名簿は残る', async ({ page }) => {
    await 案内を止める(page);
    await AIを差し替える(page, [], { status: 503, 答え: {} });
    await page.goto('/');
    await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click({ timeout: 30_000 });
    await page.getByTestId('名簿の欄').fill(名簿);
    await page.getByTestId('名簿を読み取る').click();
    await expect(page.getByTestId('名簿の誤り')).toHaveText(/AIが混み合っています/, { timeout: 20_000 });
    await expect(page.getByTestId('名簿の欄')).toHaveValue(名簿);
  });
});

test('登録すると名簿に入り、記録画面で案内が始まる', async ({ page }, 情報) => {
  test.skip(process.env.FB_EMULATOR !== '1', '団体を作るのでエミュレーターでだけ流す');
  const 団体 = await 検査の団体を作る('meibo');
  await AIを差し替える(page, []);
  // 案内は見る。開き直したときのお知らせだけ止める
  await page.addInitScript((版) => localStorage.setItem('whatsNewDismissedVersion', 版), お知らせの版);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await 同意の窓なら同意する(page);
  await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click({ timeout: 30_000 });
  await page.getByTestId('名簿の欄').fill(名簿);
  await page.getByTestId('名簿を読み取る').click();
  await page.getByTestId('学年をまとめて選ぶ').getByRole('radio', { name: '1年', exact: true }).click();
  await page.getByTestId('名簿を登録する').click();
  await expect(page.getByText('3人を登録しました')).toBeVisible();
  await expect(page.getByText('ようこそ', { exact: true })).toBeVisible({ timeout: 30_000 });
  await 撮る(page, '5-案内', 情報);
  await page.getByText('スキップ', { exact: true }).click();
  await page.getByRole('tab', { name: 'メンバー' }).click();
  for (const 名 of ['山田 太郎', '佐藤 花子', '鈴木 一郎'])
    await expect(page.getByTestId('メンバーの一覧').getByText(名, { exact: true })).toBeVisible();
  await expect(page.getByTestId('メンバーの一覧').getByText('林 蓮')).toHaveCount(0);
  await expect(page.getByTestId('はじめの名簿').filter({ visible: true })).toHaveCount(0);
  // 読み直しても残っている（雲へ届いた）
  await page.reload();
  await page.getByRole('tab', { name: 'メンバー' }).click({ timeout: 30_000 });
  await expect(page.getByTestId('メンバーの一覧').getByText('佐藤 花子', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
});

test('部員0人のうちに案内を見終えた人には、登録のあと案内をもう一度出さない', async ({ page }) => {
  test.skip(process.env.FB_EMULATOR !== '1', '団体を作るのでエミュレーターでだけ流す');
  const 団体 = await 検査の団体を作る('meibo2');
  await AIを差し替える(page, []);
  await page.addInitScript((版) => localStorage.setItem('whatsNewDismissedVersion', 版), お知らせの版);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await 同意の窓なら同意する(page);
  await expect(page.getByTestId('はじめの名簿').filter({ visible: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('tab', { name: '設定' }).click();
  await 設定の中を開く(page, 'ヘルプ');
  await page.getByText('使い方を見る', { exact: true }).click();
  await page.getByTestId('使い方-全部').click();
  await expect(page.getByText('ようこそ', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByText('スキップ', { exact: true }).click();
  await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: '記録' }).click();
  await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click();
  await page.getByTestId('名簿の欄').fill(名簿);
  await page.getByTestId('名簿を読み取る').click();
  await page.getByTestId('学年をまとめて選ぶ').getByRole('radio', { name: '1年', exact: true }).click();
  await page.getByTestId('名簿を登録する').click();
  await expect(page.getByText('3人を登録しました')).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
});

test('連打・途中でやめる・読めないファイル・電波切れでも、二重に登録したり固まったりしない', async ({
  page,
  context,
}) => {
  test.skip(process.env.FB_EMULATOR !== '1', '団体を作るのでエミュレーターでだけ流す');
  const 団体 = await 検査の団体を作る('meibo3');
  await 案内を止める(page);
  let 回 = 0;
  let 切れている = false;
  let 断り = '';
  const 答えたち = {
    1: { members: [{ name: '前の 答え', grade: '1年', gender: '' }], excluded: [], questions: [] },
    2: 答え,
    3: {
      members: Array.from({ length: 201 }, (_, 番) => ({ name: `部員 ${番}`, grade: '1年', gender: '' })),
      excluded: [],
      questions: [],
    },
  };
  await page.route(/(?:workers\.dev|127\.0\.0\.1:8788)\/v1beta\//, async (経路) => {
    if (経路.request().method() !== 'POST') return 経路.fallback();
    // 差し替えた答えは電波を切っても返ってしまうので、切れている間はここで断る
    if (切れている) return 経路.abort('internetdisconnected');
    if (断り)
      return 経路.fulfill({
        status: 503,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 断り } }),
      });
    const 今 = (回 += 1);
    // 1 回目は遅い。やめたあとに届く
    await new Promise((解く) => setTimeout(解く, 今 === 1 ? 4000 : 700));
    return 経路
      .fulfill({
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(答えたち[今]) }] } }],
        }),
      })
      .catch(() => {});
  });
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await 同意の窓なら同意する(page);
  await page.getByTestId('はじめの名簿-貼り付ける').filter({ visible: true }).click({ timeout: 30_000 });
  const 欄 = page.getByTestId('名簿の欄');
  const 誤り = page.getByTestId('名簿の誤り');
  const 登録 = page.getByTestId('名簿を登録する');

  // 読めないファイル（古い Excel・PDF）。貼ってあった名簿は残る
  await 欄.fill(名簿);
  for (const [name, 頭, 文] of [
    ['名簿.xls', [0xd0, 0xcf, 0x11, 0xe0], /このExcelは読めません/],
    ['名簿.pdf', [0x25, 0x50, 0x44, 0x46], /読めるのは/],
    ['名簿.xlsx', [0x50, 0x4b, 0x03, 0x04, 0x00], /文字を読めませんでした/],
  ]) {
    const 選ぶ = page.waitForEvent('filechooser');
    await page.getByTestId('名簿のファイルを選ぶ').click();
    await (await 選ぶ).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(頭) });
    await expect(誤り).toHaveText(文);
    await expect(欄).toHaveValue(名簿);
  }
  // 電波が無い
  切れている = true;
  await context.setOffline(true);
  await page.getByTestId('名簿を読み取る').click();
  await expect(誤り).toHaveText(/通信できません|通信エラー/);
  expect(回).toBe(0);
  await context.setOffline(false);
  切れている = false;
  await page.waitForTimeout(1500);

  // 止めているとき。混雑と違い、待つよう言わない
  断り = '運営の都合で止めています（締め切り）';
  await page.getByTestId('名簿を読み取る').click();
  await expect(誤り).toHaveText(/いま止めています/, { timeout: 15_000 });
  await expect(欄).toHaveValue(名簿);
  断り = '';

  // 読み取りをやめて、すぐ読み直す。前の回の答えは、遅れて届いても出さない
  await page.getByTestId('名簿を読み取る').click();
  await expect(page.getByTestId('名簿の読み取り中')).toBeVisible();
  await page.getByText('キャンセル', { exact: true }).click();
  await expect(欄).toHaveValue(名簿);
  await page.getByTestId('名簿を読み取る').click();
  await expect(page.getByText('確かめて登録', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(4000);
  await expect(page.getByText('前の 答え')).toHaveCount(0);

  // 名前を空にすると登録できない。直せば進める
  await page.getByLabel('山田 太郎を直す').click();
  await page.getByRole('textbox', { name: '名前', exact: true }).fill('  ');
  await page.getByRole('textbox', { name: '名前', exact: true }).press('Enter');
  await 登録.click();
  await expect(誤り).toHaveText('名前が空の人がいます。');
  await page.getByTestId('名簿の組-名前').getByLabel('名前の無い人を直す').click();
  await page.getByRole('textbox', { name: '名前', exact: true }).fill('山田　 太郎');
  await page.getByRole('textbox', { name: '名前', exact: true }).press('Enter');
  // 外した人を戻すと、学年を選ぶまで登録できない
  await page.getByLabel('林 蓮を登録する').click();
  await expect(登録).toHaveText('4人を登録する');
  await page.getByLabel('林 蓮を直す').click();
  await page.getByLabel('林 蓮を登録しない').click();
  await page.getByTestId('学年をまとめて選ぶ').getByRole('radio', { name: '1年', exact: true }).click();
  // 登録を続けて押しても 1 回だけ
  await 登録.dblclick();
  await expect(page.getByText('3人を登録しました')).toBeVisible();
  await page.getByRole('tab', { name: 'メンバー' }).click();
  const 一覧 = page.getByTestId('メンバーの一覧');
  for (const 名 of ['山田 太郎', '佐藤 花子', '鈴木 一郎'])
    await expect(一覧.getByText(名, { exact: true })).toHaveCount(1);

  // もういる人は初めから外れる。201 人は断る
  await page.getByLabel('メンバーを追加').click();
  await page.getByTestId('名簿を貼り付けてまとめて登録').click();
  await expect(欄).toHaveValue('');
  // 窓がせり上がる間（0.3 秒）は、欄に焦点が当たらない
  await page.waitForTimeout(600);
  await 欄.fill('1年\n' + Array.from({ length: 201 }, (_, 番) => `部員 ${番}`).join('\n'));
  await page.getByTestId('名簿を読み取る').click();
  await expect(登録).toHaveText('201人を登録する', { timeout: 15_000 });
  await 登録.click();
  await expect(誤り).toHaveText('一度に登録できるのは200人までです。');
  await page.getByLabel('部員 200を直す').click();
  // 下のほうの人を開いても、完了 まで見える（登録のボタンの裏に隠れない）
  await expect(page.getByText('完了', { exact: true })).toBeInViewport({ ratio: 1 });
  await page.getByLabel('部員 200を登録しない').click();
  await 登録.click();
  await expect(page.getByText('200人を登録しました')).toBeVisible();
  // 開き直しても 200 人目までいて、外した 201 人目はいない
  await page.waitForTimeout(3000);
  await page.reload();
  await 画面が出るまで待つ(page);
  await page.getByRole('tab', { name: 'メンバー' }).click({ timeout: 30_000 });
  const 探す = page.getByPlaceholder('メンバーを検索...');
  await 探す.fill('部員 199');
  await expect(一覧.getByText('部員 199', { exact: true })).toHaveCount(1);
  await 探す.fill('部員 200');
  await expect(一覧.getByText('部員 200', { exact: true })).toHaveCount(0);
});

test('運営の役の人が合言葉なしで登録しても、全員に個人ID が付き、団体の端末にもすぐ出る', async ({
  browser,
}, 情報) => {
  test.skip(process.env.FB_EMULATOR !== '1', '役を直に書くのでエミュレーターでだけ流す');
  test.setTimeout(240_000);
  const 団体 = await 検査の団体を作る('meibo4');
  const 数える = async (集まり) =>
    (
      (await (await fetch(`${文書の根}/groups/${団体}/${集まり}?pageSize=300`, { headers: 管理 })).json())
        .documents || []
    ).length;
  const 開く = async () => {
    const 場 = await browser.newContext({ ...情報.project.use, storageState: { cookies: [], origins: [] } });
    const page = await 場.newPage();
    await 案内を止める(page);
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    return page;
  };
  // 団体の端末で 1 人目（運営にする人）を足す
  const 持ち主 = await 開く();
  await 団体で入る(持ち主, 団体, 検証のパスワード());
  await 持ち主.getByRole('tab', { name: 'メンバー' }).click();
  await 持ち主.getByRole('button', { name: 'メンバーを追加' }).click();
  await 持ち主.getByLabel('名前', { exact: true }).fill('運営 係');
  await 持ち主.getByText('保存する', { exact: true }).click();
  let 係 = null;
  await expect
    .poll(async () => (係 = await 名簿で引く(団体, '運営 係'))?.個人ID ?? null, { timeout: 60_000 })
    .toBeTruthy();
  const 書いた = await fetch(`${文書の根}/groups/${団体}/config/roles`, {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({
      fields: {
        役: { mapValue: { fields: {} } },
        割り当て: { mapValue: { fields: { [係.id]: { stringValue: 'unei' } } } },
      },
    }),
  });
  expect(書いた.ok).toBe(true);

  // 運営の人の端末で、名簿を貼って 60 人を登録する
  const 運営 = await 開く();
  const 人数 = 60;
  await AIを差し替える(運営, [], {
    status: 200,
    答え: {
      members: Array.from({ length: 人数 }, (_, 番) => ({ name: `部員 ${番}`, grade: '1年', gender: '' })),
      excluded: [],
      questions: [],
    },
  });
  expect(await 個人で入る(運営, 団体, 係.個人ID)).toBe(null);
  // 役が届く前にメンバーの画面を開くと、部員（自分）として自分の編集窓が開く
  await 運営.getByRole('tab', { name: '設定' }).click();
  await expect(運営.getByTestId('自分の役')).toContainText('運営', { timeout: 30_000 });
  await 運営.getByRole('tab', { name: 'メンバー' }).click();
  await 運営.getByRole('button', { name: 'メンバーを追加' }).click({ timeout: 30_000 });
  await 運営.getByTestId('名簿を貼り付けてまとめて登録').click();
  await 運営.waitForTimeout(600);
  await 運営
    .getByTestId('名簿の欄')
    .fill('1年\n' + Array.from({ length: 人数 }, (_, 番) => `部員 ${番}`).join('\n'));
  await 運営.getByTestId('名簿を読み取る').click();
  await 運営.getByTestId('名簿を登録する').click({ timeout: 20_000 });
  await expect(運営.getByText(`${人数}人を登録しました`)).toBeVisible();
  // 雲に全員と、全員ぶんの個人ID
  await expect.poll(() => 数える('members'), { timeout: 60_000 }).toBe(人数 + 1);
  await expect.poll(() => 数える('member_lookup'), { timeout: 60_000 }).toBe(人数 + 1);
  // 団体の端末は開き直さずに出る
  await 持ち主.getByPlaceholder('メンバーを検索...').fill('部員 59');
  await expect(持ち主.getByTestId('メンバーの一覧').getByText('部員 59', { exact: true })).toHaveCount(1, {
    timeout: 30_000,
  });
  await 運営.context().close();
  await 持ち主.context().close();
});
