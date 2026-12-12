/**
 * 保存済みの記録を直すのは通信中だけ（2026-12-12 本人「通信中だけにするとか？」→ 案を見て「作って」）。
 *
 *   ・オフラインで、雲にある記録の ○× を押すと、直さずに下の札で「オフラインのため直せません」（直せる人だけ）
 *   ・≡（記録の道具）の「記録画面で編集」「記録の情報を変える」は薄くして押せず、下に「オフラインの間は使えません」
 *   ・記録画面で直している途中に切れたら、「保存して戻る」は保存せず「オフラインのため保存できません」。直している途中のまま残り、
 *     つながったら保存できる
 *   ・「記録の情報を変える」の窓で切れたら、保存を押しても窓を閉じず、同じ札を窓より手前に出す
 *
 * お試しモード（雲へ通信しない）で確かめる。オフラインは WebKit でだけ作れる（Chromium は navigator.connection が
 * あり、netinfo がその変化だけを見るので、Playwright で通信を切っても「切れた」にならない）
 */
import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

async function お試しの記録を開く(page) {
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText('大学', { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  await expect(page.getByTestId('お試しの帯')).toBeVisible({ timeout: 60_000 });
  await page.getByText('スキップ', { exact: true }).click({ timeout: 20_000 });
  await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
  // 管理者モード（お試しは合言葉なし）で、直せる人にする
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByLabel('管理者モード').click();
  await page.getByRole('tab', { name: '履歴' }).click();
  await page.getByText('正規練習').first().waitFor({ timeout: 20_000 });
  await page.locator('text=/^\\d{4}\\/\\d{2}\\/\\d{2}$/').first().click();
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible({ timeout: 15_000 });
}
async function 切る(context, page) {
  await context.setOffline(true);
  // 回線の知らせ（オフラインモード）が出て消えるまで待つ。同じ場所に出るので、あとの札と取り違えない。
  // 同じ知らせは 30 秒に 1 回しか出ない（src/OfflineIndicator.js）ので、2 回目に切ったときは出ないこともある
  await page
    .getByText('オフラインモード', { exact: true })
    .waitFor({ timeout: 5_000 })
    .catch(() => {});
  await expect(page.getByText('オフラインモード', { exact: true })).toHaveCount(0, { timeout: 10_000 });
}

test('オフラインでは、雲にある記録の ○× と記録の道具が止まり、理由が出る', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'webkit', 'オフラインは WebKit でだけ作れる（上の説明）');
  await お試しの記録を開く(page);
  await 切る(context, page);

  const 札 = page.getByText('オフラインのため直せません', { exact: true });
  await page.getByText('×', { exact: true }).first().click();
  await expect(札).toBeVisible();

  await page.getByRole('button', { name: '記録の道具' }).click();
  await expect(page.getByTestId('オフラインの間は使えません')).toBeVisible();
  await page.getByRole('button', { name: '記録画面で編集' }).click({ force: true });
  await expect(page.getByTestId('履歴の編集の帯')).toHaveCount(0);
});

test('記録画面・記録の情報の窓で直している途中に切れたら、保存せずに残し、つながったら保存できる', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'webkit', 'オフラインは WebKit でだけ作れる（上の説明）');
  await お試しの記録を開く(page);
  const 札 = page.getByText('オフラインのため保存できません', { exact: true });

  // 記録画面で直している途中
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録画面で編集' }).click();
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible({ timeout: 15_000 });
  await 切る(context, page);
  await page.getByText('保存して戻る', { exact: true }).first().click();
  await expect(札).toBeVisible();
  await expect(page.getByTestId('履歴の編集の帯')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('つながりました', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByText('保存して戻る', { exact: true }).first().click();
  await expect(page.getByTestId('履歴の編集の帯')).toHaveCount(0, { timeout: 10_000 });

  // 記録の情報の窓
  await page.locator('text=/^\\d{4}\\/\\d{2}\\/\\d{2}$/').first().click();
  await page.getByRole('button', { name: '記録の道具' }).click();
  await page.getByRole('button', { name: '記録の情報を変える' }).click();
  const 保存 = page.getByText('変更を保存', { exact: true });
  await expect(保存).toBeVisible();
  await expect(page.getByText('つながりました', { exact: true })).toHaveCount(0, { timeout: 10_000 });
  await 切る(context, page);
  await 保存.click();
  await expect(札).toBeVisible();
  await expect(保存, '窓を閉じた（直した中身が消える）').toBeVisible();
});
