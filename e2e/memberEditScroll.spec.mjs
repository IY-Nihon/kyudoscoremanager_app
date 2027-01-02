/**
 * メンバーの編集の窓は、画面より長くなっても下まで流せる。
 *
 *   npx playwright test e2e/memberEditScroll.spec.mjs
 *
 * 窓は流す仕組みを持っておらず、管理者モードで招待リンクの欄（2026-09-24）が加わって
 * 画面より長くなると、下の「保存する」「メンバーを削除」に届かなかった（2026-09-26 に
 * 使う人から「メンバーの詳細のスクロールができない」）。小さい画面で開いて確かめる。
 * 開いて見るだけで、名簿にも逆引き表にも書かない（団体には書き込まない扱い）。
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  団体で管理者モードにする,
} from './helpers.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

const 団体 = '100002';
const 合言葉 = 検証のパスワード();

test('メンバーの編集の窓は、小さい画面でも下の「保存する」「メンバーを削除」まで流せる', async ({
  page,
}, 情報) => {
  test.setTimeout(180_000);
  // iPhone SE と同じ大きさ。招待リンクの欄まで入ると、窓が画面より長くなる
  await page.setViewportSize({ width: 375, height: 667 });
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await 団体で管理者モードにする(page, 合言葉);
  await page.getByText('メンバー', { exact: true }).first().click();
  await page.getByText('部員1', { exact: true }).first().click();
  await expect(page.getByTestId('招待リンクの欄'), 'メンバーの編集が開かない').toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(1500);

  const 保存 = page.getByText('保存する', { exact: true });
  const 削除 = page.getByText('メンバーを削除', { exact: true });
  // 指（ホイール）で流す。WebKit の携帯はホイールを受けないので、そこは要素まで流す形で見る
  if (情報.project.name !== 'iPhone') {
    const 窓 = await page.getByText('メンバー編集', { exact: true }).boundingBox();
    await page.mouse.move(187, (窓 ? 窓.y : 100) + 200);
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(150);
    }
    await expect(保存, 'ホイールで流しても「保存する」に届かない').toBeInViewport({ timeout: 5_000 });
  } else {
    await 保存.scrollIntoViewIfNeeded();
    await expect(保存, '流しても「保存する」に届かない').toBeInViewport({ timeout: 5_000 });
  }
  await expect(削除, '「メンバーを削除」に届かない').toBeInViewport();
  // 見出しと×は流しても上に残る（窓を閉じられなくならない）
  await expect(page.getByText('メンバー編集', { exact: true })).toBeInViewport();
});
