/**
 * ほかの端末が消したメンバーと卒業生が、手元に残らない（2027-01-02。e2e/futariDetarame.spec.mjs で見つけた）。
 * 消えた知らせを受け取り、アプリの控えに書く前に画面が閉じると、次に開いたとき Firestore の控えはもう消えた後の中身。
 * 最初の知らせは「控えから」（fromCache）で、雲で確かめたあとは中身が同じなので、頼まないともう一度は知らせない。名簿の
 * 見張りは控えからの知らせでは人を消さないので、次に名簿が変わるか、7 日ごとの全件の取り直しまで残った
 *
 *   npm run e2e:emu -- e2e/kietaMember.spec.mjs --project=スマホ --no-deps
 */
import { test, expect } from '@playwright/test';
import { 団体で入る, 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ } from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳, 文書の根, 管理 } from './emu-dantai.mjs';
import { 検証のパスワード, toFields } from '../scripts/fb-rest.mjs';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!管理で書ける, 管理が要る訳);

test('ほかの端末が消したメンバーと卒業生は、圏外から戻っても、開き直しても、手元に残らない', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const 団体 = await 検査の団体を作る('kieta');
  const 道 = (下) => `${文書の根}/groups/${団体}/${下}`;
  const 人 = (番) => ({ id: `k${番}`, name: `消田${番}`, gender: '男子', grade: 1, isActive: true });
  const 置く = async (集まり, 番) =>
    expect(
      (
        await fetch(道(`${集まり}/k${番}`), {
          method: 'PATCH',
          headers: 管理,
          body: JSON.stringify({ fields: toFields({ ...人(番), lastModified: new Date() }) }),
        })
      ).ok
    ).toBe(true);
  await Promise.all([0, 1, 2, 3, 4, 5].map((番) => 置く('members', 番)));
  await Promise.all([6, 7, 8].map((番) => 置く('alumni', 番)));
  const 手元 = () =>
    page.evaluate(() => {
      const 中 =
        JSON.parse(globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage') ?? '{}')
          .state || {};
      const 並べ = (一覧) =>
        (一覧 || [])
          .map((一つ) => 一つ.id)
          .filter((id) => /^k\d$/.test(id))
          .sort()
          .join();
      return `${並べ(中.members)}/${並べ(中.alumni)}`;
    });
  const 消す = async (...道たち) => {
    for (const 答え of await Promise.all(
      道たち.map((下) => fetch(道(下), { method: 'DELETE', headers: 管理 }))
    ))
      expect(答え.ok).toBe(true);
  };
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 検証のパスワード());
  await expect.poll(手元, { timeout: 20_000 }).toBe('k0,k1,k2,k3,k4,k5/k6,k7,k8');
  // 圏外のあいだに消された
  await context.setOffline(true);
  await 消す('members/k0', 'alumni/k6');
  await context.setOffline(false);
  await expect.poll(手元, { timeout: 20_000, message: '圏外から戻ったあと' }).toBe('k1,k2,k3,k4,k5/k7,k8');

  // 消えた知らせは受け取ったが、アプリの控えに書く前に画面が閉じた（スマホが裏で落とした）形。控えだけを前に戻して開く
  const 鍵 = 'archery-score-storage';
  const 前の控え = await page.evaluate((鍵) => {
    globalThis.__弓道の控えを書く?.();
    return localStorage.getItem(鍵);
  }, 鍵);
  await 消す('members/k1', 'alumni/k7');
  await expect.poll(手元, { timeout: 20_000, message: 'つながったまま' }).toBe('k2,k3,k4,k5/k8');
  await page.waitForTimeout(1500);
  await page.addInitScript(
    ([鍵, 値]) => {
      if (sessionStorage.getItem('検査：戻した')) return;
      sessionStorage.setItem('検査：戻した', '1');
      localStorage.setItem(鍵, 値);
    },
    [鍵, 前の控え]
  );
  await page.reload();
  await expect(page.getByRole('tab', { name: '記録' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(手元, { timeout: 20_000, message: '閉じて開き直したあと' }).toBe('k2,k3,k4,k5/k8');
});
