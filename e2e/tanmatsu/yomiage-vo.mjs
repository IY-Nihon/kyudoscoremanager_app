/**
 * 本物の VoiceOver（macOS）に、お試しモードの画面を読ませて、読んだ文を書き出す（2026-12-31）。
 * GitHub の Mac で動かす（.github/workflows/yomiage.yml）。手元の Windows では動かない。
 * VoiceOver を動かす道具は Guidepup。雲には書かない・部員は架空。
 *
 * 合格の決まり：要る文（下の 要る）が、読んだ文の中に全部あること
 */
import { webkit } from '@playwright/test';
import { voiceOver, macOSActivateId, MacOSKeyCodes, voiceOverKeyCodeCommands } from '@guidepup/guidepup';

const 元 = process.env.PW_URL || 'http://127.0.0.1:8090/';
const 待つ = (ms) => new Promise((r) => setTimeout(r, ms));
let 悪い = 0;

const 台 = await webkit.launch({ headless: false });
const 頁 = await (await 台.newContext({ viewport: { width: 1000, height: 700 }, locale: 'ja-JP' })).newPage();
await 頁.addInitScript(() => localStorage.setItem('whatsNewDismissedVersion', '9999'));
await 頁.goto(元);
await 頁.getByTestId('お試しの入口').waitFor({ timeout: 90_000 });
await 頁.bringToFront();
await voiceOver.start();
await 待つ(3000);

/**
 * ブラウザを手前に出し、VoiceOver をページの中へ入れる（Guidepup の見本 navigateToWebContent.ts と同じ手順）。
 * これをしないと、VoiceOver は Finder を読み続ける
 */
async function 頁の中へ() {
  const 鍵 = (keyCode) => voiceOver.perform({ keyCode }, { capture: false });
  await macOSActivateId('org.webkit.Playwright');
  await 鍵(MacOSKeyCodes.Control);
  await 頁.bringToFront();
  await 頁.evaluate(() => {
    const 印 = document.createElement('input');
    印.id = '__shirushi__';
    印.readOnly = true;
    印.tabIndex = -1;
    印.setAttribute('aria-label', 'しるし');
    印.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';
    document.body.prepend(印);
  });
  try {
    let 出た = false;
    for (let 回 = 0; 回 < 10 && !出た; 回++) {
      await 鍵(MacOSKeyCodes.Control);
      await 待つ(100);
      await 鍵(MacOSKeyCodes.Escape);
      await 待つ(100);
      await voiceOver.perform(voiceOverKeyCodeCommands.openItemChooser, { capture: true });
      出た = /item chooser/i.test(await voiceOver.lastSpokenPhrase());
    }
    let 合った = false;
    for (let 回 = 0; 回 < 5 && !合った; 回++) {
      for (const 字 of 'web content') {
        await 鍵(MacOSKeyCodes.Control);
        await 待つ(100);
        await voiceOver.type(字, { capture: 'initial' });
        合った = /web content/i.test(await voiceOver.lastSpokenPhrase());
        if (合った) break;
      }
      if (!合った) await 鍵(MacOSKeyCodes.Backspace);
    }
    console.log('  （ページの中へ：', 出た, 合った, '）');
    await 鍵(MacOSKeyCodes.Enter);
    await voiceOver.interact({ capture: false });
    await 待つ(200);
    await voiceOver.next();
  } finally {
    await 頁.evaluate(() => document.getElementById('__shirushi__')?.remove());
  }
}

/** 部品に焦点を当て、そこから 数 回「次へ」進んで、読んだ文を集める */
async function 読ませる(題, 部品, 数, 要る) {
  console.log(`\n== ${題}`);
  const 文たち = [];
  try {
    await 部品.focus({ timeout: 10_000 });
    await 待つ(1500);
    // 焦点を当てたときの声は控えに残らないので、1 つ進んで戻り、その部品から読ませる
    await voiceOver.next();
    await voiceOver.clearSpokenPhraseLog();
    await voiceOver.previous();
    for (let 回 = 0; 回 < 数; 回++) await voiceOver.next();
    文たち.push(...(await voiceOver.spokenPhraseLog()));
  } catch (e) {
    console.log('  つまずいた：', String(e.message).split('\n')[0]);
  }
  文たち
    .map((文) => 文.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .forEach((文) => console.log('  ', 文));
  確かめる(文たち.join('\n'), 要る);
}
function 確かめる(文, 要る) {
  for (const 型 of 要る) {
    const 有る = 型.test(文);
    if (!有る) 悪い++;
    console.log(有る ? '  ○' : '  ★ 無い', String(型));
  }
}

try {
  await 頁の中へ();
  await 読ませる('ログイン', 頁.getByRole('button', { name: '団体', exact: true }), 12, [
    /個人/,
    /団体IDまたは登録メールアドレス/,
    /パスワード/,
  ]);

  await 頁.getByText('団体アカウントを新規作成する', { exact: true }).click();
  await 読ませる('登録の同意', 頁.getByRole('checkbox').first(), 5, [
    /利用規約 と プライバシーポリシー に同意します/,
    /(link|リンク)/i,
  ]);

  await 頁.reload();
  await 頁.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await 頁.getByText('大学', { exact: true }).click();
  await 頁.getByTestId('お試しを始める').click();
  await 頁.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await 待つ(1000);
  await 頁.getByRole('button', { name: '人（射手を追加）' }).click();
  await 頁.getByRole('button', { name: '人（射手を追加）' }).click();
  await 頁の中へ();
  const マス = 頁.locator('[data-testid^="ます-"][data-testid$="-0"]').first().getByRole('button');
  await 読ませる('記録表', マス, 17, [
    /1立目 大前 名前未設定 1射目 未記入/,
    /1立目 大前 名前未設定 2射目 未記入/,
    /選択（大前/,
  ]);

  // VoiceOver の「押す」で ○ を付ける。矢所の窓が開く
  console.log('\n== マスを VoiceOver で押す');
  await マス.focus();
  await 待つ(1000);
  await voiceOver.act();
  await 待つ(2500);
  console.log('   押したあとの名：', await マス.getAttribute('aria-label'));
  確かめる(await マス.getAttribute('aria-label'), [/1射目 的中/]);
  await 読ませる('矢所の窓', 頁.getByTestId('矢所の的'), 3, [/的。矢印キーで点を動かし/, /完了/]);
  // 矢印と Enter で置くと、置いた所を知らせる（aria-live）
  // 位置を読むのは、キーで動かしたときだけ（マウスの矢印が的の上にあっても、案内にかぶせない。2026-12-31）
  console.log('\n== 矢印で置いたときの知らせ');
  await 頁.getByTestId('矢所の的').focus();
  await 待つ(1000);
  await voiceOver.clearSpokenPhraseLog();
  // 声の控えは、VoiceOver の命令のあいだだけ残る。キーも VoiceOver を通して押す
  await voiceOver.press('ArrowRight', { capture: true });
  await 待つ(1000);
  await voiceOver.press('Enter', { capture: true });
  for (let 回 = 0; 回 < 3; 回++) {
    await 待つ(700);
    await voiceOver.lastSpokenPhrase();
  }
  const 知らせ = (await voiceOver.spokenPhraseLog()).join(' ／ ');
  console.log('   声：', 知らせ);
  console.log(
    '   画面：',
    await 頁.evaluate(() => [...document.querySelectorAll('[role=status]')].map((e) => e.textContent)),
    await 頁.getByTestId('矢所の的').getAttribute('aria-label')
  );
  確かめる(知らせ, [/置きました。中心から右に10%/]);
  await 頁.keyboard.press('Escape');
  await 待つ(800);

  await 頁.getByRole('tab', { name: '履歴' }).click();
  await 待つ(1000);
  await 読ませる('履歴', 頁.getByRole('button', { name: 'ゴミ箱を開く' }), 8, [/記録を検索/, /すべて含む/]);

  await 頁.getByRole('tab', { name: '分析' }).click();
  await 待つ(1000);
  await 読ませる('分析の絞り込み', 頁.getByRole('button', { name: '月ごと' }), 6, [/年度/, /直近30日/]);
  await 頁
    .getByRole('main')
    .getByRole('button', { name: /\d+\.\d%/ })
    .first()
    .click();
  await 待つ(1500);
  await 読ませる('グラフ', 頁.getByTestId('的中率の推移の図'), 1, [/的中率の推移。.*%/]);
  await 頁.keyboard.press('Escape');
  await 待つ(800);

  await 頁.getByRole('tab', { name: '設定' }).click();
  await 待つ(1000);
  await 読ませる('設定のスイッチ', 頁.getByRole('switch').first(), 4, [
    /入力したマスを自動でロック/,
    /(off|オフ)/i,
  ]);
} finally {
  await voiceOver.stop().catch(() => {});
  await 台.close().catch(() => {});
}
console.log(悪い ? `\n★ 足りない文 ${悪い} 件` : '\n要る文は全部読んだ');
process.exit(悪い ? 1 : 0);
