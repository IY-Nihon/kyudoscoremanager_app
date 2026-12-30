/**
 * 本物の TalkBack（Android のエミュレーター）に、お試しモードの画面を指の操作で読ませて、話した文を確かめる（2026-12-31）。
 * GitHub で動かす（.github/workflows/yomiage.yml）。部員は架空・雲には書かない。
 *
 * ・指は、エミュレーターの操作口（event mouse）から送る。adb shell input の指は TalkBack を通らないため
 * ・話した文は、TalkBack の記録（pref_log_level を VERBOSE にすると logcat に出る「Speaking fragment text=…」）から取る。
 *   記録の細かさは起動の途中で元に戻されるので、診断の設定（pref_diagnosis_mode）で出し続けさせる
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import * as 端 from './android.mjs';

const adb = (...引) => execFileSync('adb', 引, { encoding: 'utf8' }).trim();
const 試す = (...引) => {
  try {
    return adb(...引);
  } catch (e) {
    return `（だめ：${String(e.message).split('\n')[0]}）`;
  }
};
const 待つ = (ms) => new Promise((r) => setTimeout(r, ms));
const 包み = 'com.google.android.marvin.talkback';
let 悪い = 0;

// ---- 話した文を集める
const 声たち = [];
const 生 = [];
let 最後の声 = 0;
adb('logcat', '-c');
adb('logcat', '-G', '16M');
const 記録 = spawn('adb', ['logcat', '-v', 'brief']);
let 残り = '';
記録.stdout.setEncoding('utf8');
記録.stdout.on('data', (片) => {
  const 行たち = (残り + 片).split('\n');
  残り = 行たち.pop();
  for (const 行 of 行たち) {
    const m = 行.match(/Speaking fragment text=(.*?), utteranceId=/);
    if (m) {
      声たち.push(m[1].replace(/\s+/g, ' ').trim());
      最後の声 = Date.now();
    }
    if (/Speaking|Gesture|onGesture|TouchExploration|clickable/i.test(行) && 生.length < 60)
      生.push(行.slice(0, 200));
  }
});

// ---- 指（エミュレーターの操作口）
const 口 = net.connect(5554, '127.0.0.1');
口.on('data', () => {});
await new Promise((r) => 口.once('connect', r));
await 待つ(300);
const 合言葉の所 = path.join(os.homedir(), '.emulator_console_auth_token');
if (fs.existsSync(合言葉の所)) 口.write(`auth ${fs.readFileSync(合言葉の所, 'utf8').trim()}\r\n`);
await 待つ(300);
const 指 = (x, y, 押す) => 口.write(`event mouse ${Math.round(x)} ${Math.round(y)} 0 ${押す ? 1 : 0}\r\n`);
let 画面;
/** 話し終わるまで待つ。早く次の指を出すと、話の途中で切れる */
let 静けさ = 2200;
const 静まるまで = async () => {
  const 初 = Date.now();
  while (Date.now() - 初 < 静けさ + 9000) {
    await 待つ(200);
    const 今 = Date.now();
    if (今 - 初 > 3500 && 今 - 最後の声 > 静けさ) return;
  }
};
/** 右へはらう＝次へ。左へはらう＝前へ */
const はらう = async (向き) => {
  const y = 画面.height * 0.6;
  const [始, 終] = 向き === '右' ? [0.25, 0.8] : [0.8, 0.25];
  for (let i = 0; i <= 8; i++) {
    指(画面.width * (始 + ((終 - 始) * i) / 8), y, true);
    await 待つ(12);
  }
  指(画面.width * 終, y, false);
  await 静まるまで();
};
const 触る = async (x, y) => {
  // 止めたままだと「触って読む」が始まらないことがあるので、少しずつ動かす
  for (let i = 0; i < 14; i++) {
    指(x + (i % 4) * 3, y + (i % 3) * 2, true);
    await 待つ(60);
  }
  指(x, y, false);
  await 静まるまで();
};
const 二回たたく = async () => {
  for (let i = 0; i < 2; i++) {
    指(画面.width / 2, 画面.height * 0.6, true);
    await 待つ(40);
    指(画面.width / 2, 画面.height * 0.6, false);
    await 待つ(90);
  }
  await 静まるまで();
};
const 確かめる = (文, 要る) => {
  for (const 型 of 要る) {
    const 有る = 型.test(文);
    if (!有る) 悪い++;
    console.log(有る ? '  ○' : '  ★ 無い', String(型));
  }
};

try {
  // ---- 支度は TalkBack を入れる前に、ふつうに済ませる
  await 端.始める('http://127.0.0.1:8090/');
  await 端.js("localStorage.setItem('whatsNewDismissedVersion','9999')");
  await 端.開き直す('http://127.0.0.1:8090/');
  await 待つ(4000);
  画面 = await 端.端の大きさ();
  console.log(
    端.版,
    JSON.stringify(画面),
    'TalkBack',
    試す('shell', `dumpsys package ${包み} | grep -m1 versionName`)
  );

  // ---- TalkBack を入れる
  const 置き場 = `/data/user_de/0/${包み}/shared_prefs`;
  const 名札 = `${置き場}/${包み}_preferences.xml`;
  fs.writeFileSync(
    'tb.xml',
    `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n<string name="pref_log_level">2</string>\n<boolean name="pref_diagnosis_mode" value="true" />\n<boolean name="pref_tts_overlay" value="true" />\n<boolean name="first_time_user" value="false" />\n<boolean name="pref_first_time_user" value="false" />\n</map>\n`
  );
  adb('push', 'tb.xml', '/data/local/tmp/tb.xml');
  console.log(
    試す(
      'shell',
      `mkdir -p ${置き場}; cp /data/local/tmp/tb.xml ${名札}; U=$(stat -c %u /data/user_de/0/${包み}); chown -R $U:$U ${置き場}; chmod 660 ${名札}; restorecon -R ${置き場}; ls -lZ ${置き場}`
    )
  );
  // 初めに通知の許可を聞く窓が出て、ページをふさぐ
  試す('shell', 'pm', 'grant', 包み, 'android.permission.POST_NOTIFICATIONS');
  adb(
    'shell',
    'settings',
    'put',
    'secure',
    'enabled_accessibility_services',
    `${包み}/${包み}.TalkBackService`
  );
  adb('shell', 'settings', 'put', 'secure', 'accessibility_enabled', '1');
  await 待つ(9000);
  端.写真('tb-0.png');
  console.log('  手前：', 試す('shell', 'dumpsys activity activities | grep -m1 topResumedActivity'));
  // 初めての案内が開いたら、Chrome を手前に戻す
  試す('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
  await 待つ(4000);
  console.log('  手前：', 試す('shell', 'dumpsys activity activities | grep -m1 topResumedActivity'));
  console.log(
    '  触って読む：',
    試す('shell', 'dumpsys accessibility | grep -oE "touchExplorationEnabled=[a-z]*|Bound services:.{0,80}"')
  );
  console.log('  設定の中身：', 試す('shell', `grep -E "log_level|first_time" ${名札}`));
  端.写真('tb-1.png');

  /** ページの中の部品の、画面での真ん中 */
  const 所 = async (式) => {
    const 箱 = await 端.js(
      `const e=${式}; if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2, devicePixelRatio, innerHeight]`
    );
    if (!箱) throw new Error(`無い：${式}`);
    // ページは画面の下から、下の線の帯（24dp。1080 幅・420dpi で 63px）の上に付く
    const 下 = 画面.height - 24 * 箱[2];
    return [箱[0] * 箱[2], 下 - 箱[3] * 箱[2] + 箱[1] * 箱[2]];
  };
  const 読ませる = async (題, 式, 数, 要る) => {
    console.log(`\n== ${題}`);
    声たち.length = 0;
    try {
      const [x, y] = await 所(式);
      console.log('  触る所', Math.round(x), Math.round(y));
      await 触る(x, y);
      for (let 回 = 0; 回 < 数; 回++) await はらう('右');
    } catch (e) {
      console.log('  つまずいた：', String(e.message).split('\n')[0]);
    }
    声たち.forEach((声) => console.log('  ', 声));
    確かめる(声たち.join('\n'), 要る);
  };
  const 名の = (名) => `document.querySelector('[aria-label="${名}"]')`;

  await 読ませる(
    'ログイン',
    `[...document.querySelectorAll('[role=button]')].find(e=>e.textContent==='団体')`,
    8,
    [/団体/, /個人/, /パスワード/]
  );
  端.写真('tb-2.png');

  // お試しへ（指の 2 回たたくで入る）
  console.log('\n== 2 回たたいて、お試しの窓を開く');
  声たち.length = 0;
  await 触る(...(await 所(`document.querySelector('[data-testid="お試しの入口"]')`)));
  await 二回たたく();
  const 窓 = await 端.js(`return !!document.querySelector('[role=dialog]')`);
  声たち.forEach((声) => console.log('  ', 声));
  確かめる(String(窓), [/true/]);

  const 押す = (式) => 端.js(`const e=${式}; if(!e) return 'なし'; e.click(); return 'ok'`);
  if (!窓) await 押す(`document.querySelector('[data-testid="お試しの入口"]')`);
  await 待つ(800);
  await 押す(`[...document.querySelectorAll('[role=radio]')].find(e=>/^大学1年/.test(e.textContent))`);
  声たち.length = 0;
  await 押す(`document.querySelector('[data-testid="お試しを始める"]')`);
  await 待つ(6000);
  await 静まるまで();
  console.log('\n== 使い方の案内が開いたことを読む');
  声たち.forEach((声) => console.log('  ', 声));
  確かめる(声たち.join('\n'), [/使い方の案内 1 \/ \d+ ようこそ/]);
  console.log(
    '  スキップ',
    await 押す(`[...document.querySelectorAll('[role=button]')].find(e=>e.textContent==='スキップ')`)
  );
  await 待つ(1500);
  for (let i = 0; i < 2; i++) await 押す(名の('人（射手を追加）'));
  await 待つ(1000);

  console.log('\n== リセットを 2 回たたいて、確認の窓を開く');
  声たち.length = 0;
  await 触る(
    ...(await 所(`[...document.querySelectorAll('[role=button]')].find(e=>e.textContent==='リセット')`))
  );
  await 二回たたく();
  for (let 回 = 0; 回 < 3; 回++) await はらう('右');
  端.写真('tb-5.png');
  声たち.forEach((声) => console.log('  ', 声));
  確かめる(声たち.join('\n'), [/すべての記録をリセット/, /キャンセル/]);
  確かめる(/Unlabelled|Unlabeled/.test(声たち.join('\n')) ? '名前なし' : '全部に名前', [/全部に名前/]);
  await 押す(`[...document.querySelectorAll('[role=button]')].find(e=>e.textContent==='キャンセル')`);
  await 待つ(1500);

  const マス = (番) =>
    `document.querySelectorAll('[data-testid^="ます-"][data-testid$="-${番}"] [role=button]')[0]`;
  // マスの文は長い。「button」「2 回たたくと」まで言い終わるのを待つ
  静けさ = 7000;
  await 読ませる('マス 1 つを終わりまで', マス(0), 0, [/1射目 未記入/, /button/, /Double-tap/]);
  静けさ = 2200;
  await 読ませる('記録表：右へはらう', マス(0), 4, [
    /1立目 大前 名前未設定 2射目 未記入/,
    /1立目 大前 名前未設定 3射目 未記入/,
  ]);
  端.写真('tb-3.png');

  console.log('\n== マスを 2 回たたいて ○ を付ける');
  声たち.length = 0;
  await 触る(...(await 所(マス(0))));
  await 二回たたく();
  await 待つ(1500);
  声たち.forEach((声) => console.log('  ', 声));
  確かめる(await 端.js(`return ${マス(0)}.getAttribute('aria-label')`), [/1射目 的中/]);
  端.写真('tb-4.png');
  await 読ませる('矢所の窓', `document.querySelector('[data-testid="矢所の的"]')`, 2, [
    /的。2回たたくと真ん中に置きます/,
    /完了/,
  ]);
  console.log('\n== 的を 2 回たたく');
  声たち.length = 0;
  await 触る(...(await 所(`document.querySelector('[data-testid="矢所の的"]')`)));
  await 静まるまで();
  await 二回たたく();
  await 静まるまで();
  端.写真('tb-6.png');
  声たち.forEach((声) => console.log('  ', 声));
  console.log(
    '  的：',
    await 端.js(`return document.querySelector('[data-testid="矢所の的"]')?.getAttribute('aria-label')`)
  );

  console.log('\n== 完了を 2 回たたいて、履歴のタブへ');
  声たち.length = 0;
  await 触る(
    ...(await 所(`[...document.querySelectorAll('[role=button]')].find(e=>e.textContent==='完了')`))
  );
  await 二回たたく();
  console.log('  窓', await 端.js(`return document.querySelectorAll('[role=dialog]').length`));
  声たち.forEach((声) => console.log('  ', 声));
  声たち.length = 0;
  await 触る(
    ...(await 所(`[...document.querySelectorAll('[role=tab]')].find(e=>/履歴/.test(e.textContent))`))
  );
  await 二回たたく();
  for (let 回 = 0; 回 < 8; 回++) await はらう('右');
  端.写真('tb-7.png');
  声たち.forEach((声) => console.log('  ', 声));
  確かめる(await 端.js('return location.pathname'), [/history/]);
  // 設定のタブの次は本文
  確かめる(声たち.join('\n'), [/設定[\s\S]*過去の記録表/]);
} finally {
  if (!声たち.length) {
    console.log('\n（記録の生の行）');
    生.forEach((行) => console.log('  ', 行));
  }
  記録.kill();
  口.destroy();
  await 端.終える().catch(() => {});
}
console.log(悪い ? `\n★ 足りない ${悪い} 件` : '\n要る文は全部読んだ');
process.exit(悪い ? 1 : 0);
