/**
 * GitHub の E2E で、検査用ブラウザの故障で落ちた検査だけをやり直す（2026-12-30）。
 *
 *   node scripts/e2e-kowareta.mjs [playwright test の引数]
 *
 * Linux の WebKit は、通信を受け持つ部品（libsoup）が途中でメモリを壊して落ちることがある（同じ検査 80 回中 9 回）。
 * 落ちると localStorage もログインも消え、アプリの不具合のように見える。共有メモリを広げても、HTTP/1.1 に限っても
 * 直らなかった。落ちるときはブラウザが下の印を書くので、検査ごとに拾って見分ける。
 *
 * やり直すのは「落ちた回の全部に印がある」検査だけ（3 回まで）。印の無い落ちが 1 回でもあれば、
 * アプリの失敗としてそのまま赤にする
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const 故障の印 =
  /WebKit encountered an internal error|real_box->magic == G_BOX_MAGIC|SOUP_IS_SESSION_FEATURE \(feature\)/;

/** 落ちた検査を、やり直すものと、アプリの失敗とに分ける。回：[{ 通った, 故障 }] */
export function 分ける(検査たち) {
  const 落ちた = 検査たち.filter((x) => x.落ちた);
  const 故障だけ = (x) => {
    const だめな回 = x.回.filter((r) => !r.通った);
    return だめな回.length > 0 && だめな回.every((r) => r.故障);
  };
  return { やり直す: 落ちた.filter(故障だけ), 本物: 落ちた.filter((x) => !故障だけ(x)) };
}

/**
 * 1 回目は落ちて、やり直しで通った検査（全体は緑のまま）。落ちた回の全部に印があれば検査用ブラウザの故障、
 * 1 回でも印が無ければ、アプリが揺れているかもしれないので見に行く（12/31。それまでは見分けられなかった）
 */
export function 揺れを分ける(検査たち) {
  return 検査たち
    .filter((x) => !x.落ちた && x.回.some((r) => !r.通った) && x.回.some((r) => r.通った))
    .map((x) => ({ 名: x.名, 故障: x.回.filter((r) => !r.通った).every((r) => r.故障) }));
}

/** Playwright の報告係。検査ごとに、ブラウザの故障の印が出たかを控える */
export default class 報告 {
  表 = new Map();
  誤り = 0;
  onBegin(設定, 束) {
    this.束 = 束;
  }
  印を見る(字, 検査, 結果) {
    if (結果 && 故障の印.test(String(字))) 結果.故障 = true;
  }
  onStdErr(字, 検査, 結果) {
    this.印を見る(字, 検査, 結果);
  }
  onStdOut(字, 検査, 結果) {
    this.印を見る(字, 検査, 結果);
  }
  onError() {
    this.誤り++;
  }
  onEnd() {
    const 検査たち = this.束.allTests().map((t) => ({
      名: t.titlePath().filter(Boolean).join(' › '),
      場: `${path.relative(process.cwd(), t.location.file).replace(/\\/g, '/')}:${t.location.line}`,
      題: t.title,
      機種: t.parent.project()?.name,
      落ちた: t.outcome() === 'unexpected',
      回: t.results.map((r) => ({
        通った: r.status === 'passed' || r.status === 'skipped',
        故障: !!r.故障 || (r.errors || []).some((e) => 故障の印.test(e.message || '')),
      })),
    }));
    fs.writeFileSync(process.env.KOWARETA_SAKI, JSON.stringify({ 検査たち, 誤り: this.誤り }));
  }
  printsToStdio() {
    return false;
  }
}

function 流す(引数, 足す = {}) {
  const 先 = path.join(os.tmpdir(), `kowareta-${process.pid}-${Date.now()}.json`);
  const r = spawnSync(
    'npx',
    ['playwright', 'test', ...引数, `--reporter=list,${fileURLToPath(import.meta.url)}`],
    {
      stdio: 'inherit',
      env: { ...process.env, DEBUG: 'pw:browser', KOWARETA_SAKI: 先, ...足す },
    }
  );
  const 控え = fs.existsSync(先) ? JSON.parse(fs.readFileSync(先, 'utf8')) : null;
  return { 番号: r.status ?? 1, 控え };
}

const 直に呼ばれた = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (直に呼ばれた && !process.env.KOWARETA_SAKI) {
  let { 番号, 控え } = 流す(process.argv.slice(2));
  for (const x of 揺れを分ける(控え ? 控え.検査たち : []))
    console.log(`[やり直して通った・${x.故障 ? '検査用ブラウザの故障' : '印なし（見に行く）'}] ${x.名}`);
  for (let 回 = 1; 番号 !== 0; 回++) {
    // 検査の外の誤り（配り口が立たないなど）や、控えの無いときは、そのまま赤
    if (!控え || 控え.誤り) process.exit(番号);
    const { やり直す, 本物 } = 分ける(控え.検査たち);
    for (const x of 本物) console.log(`[アプリの失敗] ${x.名}`);
    if (本物.length || !やり直す.length || 回 > 3) process.exit(番号);
    for (const x of やり直す) console.log(`[検査用ブラウザの故障・やり直し ${回}] ${x.名}`);
    const 機種たち = [...new Set(やり直す.map((x) => x.機種))].map((x) => `--project=${x}`);
    ({ 番号, 控え } = 流す([...new Set(やり直す.map((x) => x.場)), ...機種たち, '--no-deps', '--retries=0']));
  }
}
