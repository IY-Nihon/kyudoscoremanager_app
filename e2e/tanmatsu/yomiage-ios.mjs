/**
 * iPhone の Safari が VoiceOver に渡す中身（名前・種類・状態・順番）を、仮想の iPhone から取り出して確かめる（2026-12-31）。
 * 仮想の iPhone の VoiceOver は、起動させてもすぐ終わる（12/31 に iOS 26.2 で確かめた）。読む元はここと同じ。
 * お試しモードだけ・部員は架空・雲には書かない。GitHub で動かす（.github/workflows/yomiage.yml）
 */
import * as 端 from './ios.mjs';

const 待つ = (ms) => new Promise((r) => setTimeout(r, ms));
const まで = async (何, 見る, 秒 = 30) => {
  const 終わり = Date.now() + 秒 * 1000;
  for (;;) {
    const 値 = await 見る().catch(() => null);
    if (値) return 値;
    if (Date.now() > 終わり) throw new Error(`待っても来ない：${何}`);
    await 待つ(500);
  }
};
let 悪い = 0;
const 直す = (字) =>
  字
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
/** ページの中の、読み上げが止まる物を上から順に */
const 中身 = async () => {
  const 文 = await 端.手('source', { format: 'xml' });
  const 始 = 文.indexOf('XCUIElementTypeWebView');
  const 出 = [];
  for (const m of 文.slice(始).matchAll(/<(XCUIElementType\w+) ([^>]*?)\/?>/g)) {
    const 属 = Object.fromEntries([...m[2].matchAll(/([\w:]+)="([^"]*)"/g)].map((x) => [x[1], 直す(x[2])]));
    const 型 = m[1].replace('XCUIElementType', '');
    if (['WebView', 'Other', 'ScrollView', 'Window', 'Image'].includes(型) && !属.label) continue;
    出.push({
      型,
      名: (属.label || '').replace(/\s+/g, ' ').trim(),
      値: 属.value || '',
      見える: 属.visible,
      効く: 属.enabled,
    });
  }
  return 出;
};
const 見る = async (題, 要る) => {
  await 待つ(1500);
  const 物 = await 中身();
  const 行 = 物.map(
    (x) =>
      `[${x.型}] ${x.名}${x.値 && x.値 !== x.名 ? ` ＝${x.値}` : ''}${x.効く === 'false' ? '（押せない）' : ''}`
  );
  console.log(`\n== ${題}（${行.length}）`);
  行.slice(0, 70).forEach((x) => console.log('  ', x));
  const 名無し = 物.filter(
    (x) => /Button|Switch|Link|TextField|CheckBox|Radio|Tab$/.test(x.型) && !x.名 && !x.値
  );
  if (名無し.length) (悪い++, console.log('  ★ 名前の無い押す所', 名無し.length));
  let 前 = -1;
  for (const 型 of 要る) {
    const 番 = 行.findIndex((x, i) => i > 前 && 型.test(x));
    console.log(番 < 0 ? '  ★ 無い（または順が違う）' : '  ○', String(型));
    if (番 < 0) 悪い++;
    else 前 = 番;
  }
};
const 押す = (式) => 端.js(`const e=${式}; if(!e) return 'なし'; e.click(); return 'ok'`);
const 字の = (字) =>
  `[...document.querySelectorAll('[role=button],button')].find(e=>e.textContent==='${字}')`;

try {
  await 端.始める('http://127.0.0.1:8090/', まで);
  console.log(端.名, 端.版);
  await 端.js("localStorage.setItem('whatsNewDismissedVersion','9999')");
  await 端.開き直す('http://127.0.0.1:8090/');
  await 待つ(4000);
  await 見る('ログイン', [/団体/, /個人/, /登録メールアドレス/, /パスワード/]);
  await 押す(`document.querySelector('[data-testid="お試しの入口"]')`);
  await 待つ(1500);
  await 押す(`[...document.querySelectorAll('[role=radio]')].find(e=>/^大学1年/.test(e.textContent))`);
  await 押す(`document.querySelector('[data-testid="お試しを始める"]')`);
  await 待つ(6000);
  await 押す(字の('スキップ'));
  await 待つ(1500);
  await 押す(`document.querySelector('[aria-label="人（射手を追加）"]')`);
  await 見る('記録表', [/1立目.*1射目 未記入/, /1立目.*2射目 未記入/, /1立目.*3射目 未記入/]);
  await 押す(字の('リセット'));
  await 見る('確認の窓', [/すべての記録をリセット/, /削除されます/, /キャンセル/, /リセット/]);
  console.log(
    '  焦点',
    await 端.js(
      `return (document.activeElement.getAttribute('role')||'')+' '+(document.activeElement.getAttribute('aria-label')||'')`
    )
  );
  await 押す(字の('キャンセル'));
  await 待つ(1000);
  await 押す(`document.querySelectorAll('[data-testid^="ます-"][data-testid$="-0"] [role=button]')[0]`);
  await 見る('矢所の窓', [/矢所の記録/, /的。/, /完了/]);
} catch (e) {
  悪い++;
  console.log('つまずいた：', String(e.message).slice(0, 400));
} finally {
  await 端.終える().catch(() => {});
}
console.log(悪い ? `\n★ 足りない ${悪い} 件` : '\n要る物は全部あった');
process.exit(悪い ? 1 : 0);
