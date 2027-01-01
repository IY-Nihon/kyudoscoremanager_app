/**
 * 2027-01-02 に本人と決めた画面の直し 5 つ（案の絵を見て「その形で」）。
 *
 *   npm run e2e:emu -- e2e/gamen5.spec.mjs --project=スマホ --project=iPhone
 *
 * お試しモードで見る。雲には書かない
 */
import { test, expect } from '@playwright/test';
import { お試しに入る, お試しで管理者モードにする } from './helpers.mjs';

test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 15_000 });
test.setTimeout(120_000);

const 店 = (page, 名) =>
  page.evaluate(
    (名) =>
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state?.[名],
    名
  );

const 月すべてを押す = async (page) => {
  await expect(
    page
      .getByText(/^矢数: /)
      .locator('visible=true')
      .first()
  ).toBeVisible({ timeout: 20_000 });
  const 札 = page.getByTestId('月すべて');
  if (!(await 札.count())) {
    const 年度 = page.getByText(/^\d{4}年度 \(/);
    await 年度.first().click();
    await expect(page.getByText('年度を選択', { exact: true })).toBeVisible();
    await 年度.last().click();
  }
  await 札.click();
};

/** 紙の記録を読み（お試しの見本の答え）、確かめの画面まで */
async function 紙の記録を読む(page) {
  await page.getByText('画像', { exact: true }).first().click();
  await page.getByText('紙の記録', { exact: true }).click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('画像を選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await page.getByText('この画像で解析する', { exact: true }).click();
  await expect(page.getByText('記録表に反映する', { exact: true })).toBeVisible({ timeout: 30_000 });
}

test('読み取りの確認：消した行を元の場所へ戻せる。元の写真を開き、広げて、戻るで閉じられる', async ({
  page,
}) => {
  await お試しに入る(page, '大学');
  await 紙の記録を読む(page);
  const 消す = page.getByLabel(/^\d+行目を消す$/);
  const 数 = await 消す.count();
  const 窓の字 = () => page.getByRole('dialog', { name: '画像から記録を読み取る' }).innerText();
  const 前 = await 窓の字();
  await page.getByLabel('2行目を消す', { exact: true }).click();
  await page.getByLabel('1行目を消す', { exact: true }).click();
  await expect(消す).toHaveCount(数 - 2);
  const 戻す = page.getByTestId('ocr-modosu').getByText('元に戻す', { exact: true });
  await 戻す.click();
  await 戻す.click();
  await expect(消す).toHaveCount(数);
  await expect(page.getByTestId('ocr-modosu')).toHaveCount(0);
  expect(await 窓の字(), '戻した行の場所か中身が違う').toBe(前);

  await page.getByTestId('ocr-shashin').click();
  const 絵 = page.getByLabel('元の写真', { exact: true }).last();
  await expect(絵).toBeVisible();
  const 幅 = async () => (await 絵.boundingBox()).width;
  const 初め = await 幅();
  const { width, height } = await 絵.boundingBox();
  expect(height, '写真の高さが無い').toBeGreaterThan(50);
  expect(width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.getByLabel('拡大', { exact: true }).click();
  await expect.poll(幅).toBeGreaterThan(初め * 1.4);
  const 枠 = page.getByTestId('元の写真の枠');
  expect(
    await 枠.evaluate((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight),
    '広げた写真を流せない'
  ).toBe(true);
  await page.getByLabel('縮小', { exact: true }).click();
  // 1 コマのあいだに何度も広げても、指のあいだにある所は動かない（前は、当てる前の古い位置から数えてずれた）
  const ずれ = await 枠.evaluate(async (e) => {
    const 絵 = e.querySelector('img').parentElement;
    const 所 = e.getBoundingClientRect();
    const x = 所.left + 所.width * 0.7;
    const y = 所.top + 所.height / 2;
    const どこ = () => {
      const 箱 = 絵.getBoundingClientRect();
      return [(x - 箱.left) / 箱.width, (y - 箱.top) / 箱.height];
    };
    const 待つ = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const 送る = (種, 間) => {
      const 出来事 = new Event(種, { bubbles: true, cancelable: true });
      const 指 = [x - 間, x + 間].map((横) => ({ clientX: 横, clientY: y }));
      Object.defineProperty(出来事, 'touches', { value: 指 });
      e.dispatchEvent(出来事);
    };
    送る('touchstart', 20);
    送る('touchmove', 60); // 3 倍（縦も枠より大きくなる）
    await 待つ();
    const 前 = どこ();
    for (const 間 of [66, 72, 80, 90]) 送る('touchmove', 間);
    await 待つ();
    const 後 = どこ();
    return Math.max(Math.abs(前[0] - 後[0]), Math.abs(前[1] - 後[1]));
  });
  expect(ずれ, '広げると、見ている所がずれる').toBeLessThan(0.01);
  await page.getByLabel('縮小', { exact: true }).click({ clickCount: 1 });
  await page.getByLabel('閉じる', { exact: true }).last().click();
  // 横向きでも、開いたときは写真の全体が見える
  const 元の大きさ = page.viewportSize();
  await page.setViewportSize({ width: 740, height: 340 });
  await page.getByTestId('ocr-shashin').click();
  await expect(絵).toBeVisible();
  await expect
    .poll(() => 枠.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), {
      message: '横向きで写真の下が切れる',
    })
    .toBe(true);
  await page.setViewportSize(元の大きさ);
  await page.goBack();
  await expect(page.getByTestId('元の写真の窓')).toHaveCount(0);
  await expect(page.getByText('記録表に反映する', { exact: true }), '読み取りの窓まで閉じた').toBeVisible();
});

test('出欠の最終確認：欠席を押しても、行は動かない', async ({ page }) => {
  await お試しに入る(page, '大学');
  await 紙の記録を読む(page);
  await page.getByText('記録表に反映する', { exact: true }).click();
  await page.getByText('終了・保存', { exact: true }).click();
  const 窓 = page.getByRole('dialog', { name: '出欠の最終確認' });
  await expect(窓).toBeVisible();
  // 見出しの人数だけは、押した印に合わせて変わる
  const 人数 = async () =>
    Number(/参加者 (\d+)人/.exec((await 窓.getByText(/^参加者 \d+人$/).textContent()) || '')?.[1]);
  const 行だけ = async () => (await 窓.innerText()).replace(/(参加者|その他のメンバー) \d+人/g, '$1');
  const 前 = await 行だけ();
  const 前の人数 = await 人数();
  expect(前の人数).toBeGreaterThan(0);
  const 欠席 = 窓.getByText('欠席', { exact: true }).first();
  const 所 = await 欠席.boundingBox();
  await 欠席.click();
  await page.waitForTimeout(300);
  expect(await 行だけ(), '行の並びが変わった').toBe(前);
  expect(await 人数(), '欠席にしたのに参加者の人数が変わらない').toBe(前の人数 - 1);
  expect((await 欠席.boundingBox()).y).toBe(所.y);
});

test('出欠の最終確認：幅 320 でも名前が 1 行で読め、ボタンは下の段に並ぶ', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await お試しに入る(page, '大学');
  await 紙の記録を読む(page);
  await page.getByText('記録表に反映する', { exact: true }).click();
  await page.getByText('終了・保存', { exact: true }).click();
  const 窓 = page.getByRole('dialog', { name: '出欠の最終確認' });
  const 名 = await 窓.getByText('佐々木 健太', { exact: true }).boundingBox();
  expect(名.height, '名前が折れた').toBeLessThan(30);
  const 欠席 = await 窓.getByText('欠席', { exact: true }).first().boundingBox();
  expect(欠席.y).toBeGreaterThan(名.y + 名.height);
  expect(欠席.x + 欠席.width).toBeLessThanOrEqual(320);
});

test('予定表の読み取り：外した日は保存されない。全部外すと保存できない', async ({ page }) => {
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '出欠' }).click();
  await page.getByText('練習日設定', { exact: true }).click();
  const 選ぶ = page.waitForEvent('filechooser');
  await page.getByText('ファイルを選択', { exact: true }).click();
  await (await 選ぶ).setFiles('docs/ocr-samples/hitotsu.png');
  await expect(page.getByText('解析結果プレビュー', { exact: true })).toBeVisible({ timeout: 30_000 });
  const 行 = page.getByTestId(/^予定の日-/);
  await expect(行.first()).toContainText(/\d月\d+日（[日月火水木金土]）/);
  await expect(行.first(), '見ている年と同じなのに年が出た').not.toContainText('年');
  const 数 = await 行.count();
  await expect(page.getByText(`${数}日を保存する`, { exact: true })).toBeVisible();
  for (let i = 0; i < 数; i++) await 行.nth(i).click();
  await expect(page.getByText('0日を保存する', { exact: true }).locator('..')).toBeDisabled();
  await 行.nth(1).click();
  await expect(行.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(行.nth(0)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('1日を保存する', { exact: true })).toBeVisible();
});

test('個人ログイン：ID が分からないときの案内が出る。団体ログインには出ない', async ({ page }) => {
  await page.goto('/');
  const 文 = page.getByText(/IDが分からないときは、\s*団体の担当者に聞いてください/);
  await expect(page.getByPlaceholder(/123456/)).toBeVisible({ timeout: 60_000 });
  await expect(文).toHaveCount(0);
  await page.getByText('個人', { exact: true }).first().click();
  await expect(文).toBeVisible();
});

test('履歴：途中交代を、見ている記録から取り消せる', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 763 });
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '履歴' }).click();
  // 射数の少ない記録を開く（12 射より多いと、途中交代が無くても画面に入りきらない）。お試しの記録は今日から作るので、
  // 人数で探すと日によって違う記録に当たる（1/2 に 20 射の記録に替わって落ちた）
  await 月すべてを押す(page);
  await page.getByText('矢数: 8本', { exact: true }).first().click();
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await page.locator('[data-testid^="名の欄-射手-"]').first().click();
  await page.getByText('途中交代', { exact: true }).click();
  await page.getByText('2立目', { exact: true }).click();
  await page.getByPlaceholder('ゲスト名を入力').fill('交代太郎');
  await page.getByText('確定', { exact: true }).click();
  await page.getByText('保存して戻る', { exact: true }).first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('横に並べる').click();
  const 内訳 = page.locator('[data-testid^="交代の内訳-"]').filter({ visible: true });
  await expect(内訳.first()).toContainText('交代太郎');
  const 盤面 = JSON.stringify(await 店(page, 'archers'));
  // 交代の入った列の名前の欄（横並びでは左に固定してある）を押す。最初に並ぶ人を代えてある
  await page
    .getByRole('button', { name: /^大前 (?!.*射目)/ })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByText(/射目〜 交代太郎 の交代を取り消す$/).click();
  await expect(page.getByText('交代太郎', { exact: false }).filter({ visible: true })).toHaveCount(0);
  await expect
    .poll(async () => JSON.stringify((await 店(page, 'sessions')) || '交代太郎'))
    .not.toContain('交代太郎');
  expect(JSON.stringify(await 店(page, 'archers')), '記録中の盤面が変わった').toBe(盤面);
});

// ここから Stitch の 233・234 と、質問例のゲストの名前（2027-01-02）
test('履歴：選んだあとで検索を変えても、消す前に件数と「一覧に出ていない」分が分かる。端の記録では前後のボタンが押せない', async ({
  page,
}) => {
  await お試しに入る(page, '大学');
  await お試しで管理者モードにする(page);
  await page.getByRole('tab', { name: '履歴' }).click();
  await 月すべてを押す(page);
  const 行 = page.getByText(/^矢数: /).locator('visible=true');
  await 行.first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
  // 一覧のいちばん上＝いちばん新しい記録。次は無く、前はある
  await expect(page.getByLabel('次の記録', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('前の記録', { exact: true })).toBeEnabled();
  await page.getByLabel('前の記録', { exact: true }).click();
  await expect(page.getByLabel('次の記録', { exact: true })).toBeEnabled();
  await page.goBack();
  await page.getByText('編集', { exact: true }).locator('visible=true').first().click();
  await 行.nth(0).click();
  await 行.nth(1).click();
  await expect(page.getByText('2件を削除', { exact: true })).toBeVisible();
  await page.getByPlaceholder(/検索/).locator('visible=true').first().fill('どこにも無い言葉');
  await page.getByText('2件を削除', { exact: true }).click();
  await expect(page.getByText(/選択した2件をゴミ箱に移動しますか？/)).toContainText(
    'いまの一覧に出ていない2件を含みます'
  );
  await page.getByText('キャンセル', { exact: true }).locator('visible=true').first().click();
});

test('記録：射手がいないまま「終了・保存」を押すと、訳が出る', async ({ page }) => {
  await お試しに入る(page, '大学');
  await expect(page.getByText('記録を始めましょう', { exact: true })).toBeVisible();
  await page.getByLabel('終了・保存', { exact: true }).click();
  await expect(page.getByText('まだ射手がいません。「人」で追加してください', { exact: true })).toBeVisible();
});

test('履歴の横並びにも、ゲストと性別の印が出る（縦並び・記録画面と同じ）', async ({ page }) => {
  await お試しに入る(page, '大学');
  // 名簿の部員とゲストを 1 人ずつ立てて保存した記録を、店に置く
  await page.evaluate(() => {
    for (let i = 0; i < 9999; i++) {
      let m;
      try {
        m = globalThis.__r(i);
      } catch {
        break;
      }
      const 店 = m && m.useScoreStore;
      if (!店 || !店.getState) continue;
      const 元 = 店.getState().sessions;
      const 人 = 店
        .getState()
        .members.find((部員) => 部員.gender === '女子' && !部員.status?.match?.(/卒|退/));
      const 射 = (足す) => ({ marks: Array(8).fill('○'), isSeparator: false, ...足す });
      店.setState({
        sessions: [
          {
            id: 'yoko-guest',
            title: '横並びのゲスト',
            date: Date.now(),
            shotsPerRound: 8,
            archers: [
              射({ id: 'g', name: '見学 花子', isGuest: true, memberId: null }),
              射({ id: 'm', name: 人.name, memberId: 人.id, gender: '女子' }),
            ],
            includeInStats: true,
          },
          ...元,
        ],
      });
      break;
    }
  });
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByText('横並びのゲスト', { exact: false }).locator('visible=true').first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
  await page.getByLabel('横に並べる').click();
  await expect(page.getByLabel('縦に並べる')).toBeVisible();
  await expect(page.getByText('(ゲスト)', { exact: true }).locator('visible=true')).toHaveCount(1);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/yoko-guest.png` });
});
