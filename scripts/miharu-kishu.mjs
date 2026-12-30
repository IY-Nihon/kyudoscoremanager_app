/**
 * 全部の検査を、機種の大きさを替えながら画面の見張り役（e2e/miharu.js）つきで流す（2026-12-29 本人「機種のレパートリーが少ない」）。
 *
 *   npm run build:emu → node scripts/miharu-kishu.mjs [名の一部…]      まとめ：node scripts/miharu-matome.mjs
 *
 * 大きさは、ブラウザの帯（上のアドレス欄・下のボタン）を除いた、頁の見える所（CSS px）。帯が出ているいちばん狭いときで見る。
 * ここは配置だけを見る。切り欠き・時計の帯・ホームバー・本物の指は、本物の iOS / Android で見る（e2e/tanmatsu）
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

export const 機種 = [
  ['横・小さいAndroid', '640x280'],
  ['横・iPhone', '750x340'],
  ['iPhone_SE1・ズーム表示', '320x454'],
  ['Fold_閉じた', '344x740'],
  ['iPhone_SE3・8', '375x553'],
  ['小さいAndroid', '360x560'],
  ['iPhone_15・16・17e', '393x660'],
  ['iPhone_17ProMax', '440x763'],
  ['Galaxy_S・Xperia', '360x660'],
  ['Pixel・大きいAndroid', '412x780'],
  ['Fold_開いた', '720x700'],
  ['横・大きいAndroid', '863x360'],
  ['iPad_mini縦', '744x1026'],
  ['iPad_Air・Pro縦', '820x1080'],
  ['iPad横', '1024x690'],
  ['Androidタブレット横', '1280x680'],
];
const 選び = process.argv.slice(2);
for (const [名, 大きさ] of 機種) {
  if (選び.length && !選び.some((v) => 名.includes(v))) continue;
  let 結果;
  const 始 = Date.now();
  // 下ごしらえ（ログイン）が、続けて流すとまとめて落ちることがある。そのときは間を置いてやり直す
  for (let 回 = 1; 回 <= 4; 回++) {
    fs.rmSync(`.miharu/${名}`, { recursive: true, force: true });
    結果 = spawnSync(
      'npm',
      [
        'run',
        'e2e:emu',
        '--',
        '--project=スマホ',
        '--timeout=75000',
        ...(process.env.MIHARU_SPEC || '').split(' ').filter(Boolean),
      ],
      {
        shell: true,
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        env: { ...process.env, MIHARU: 名, PW_GAMEN: 大きさ, PW_PORT: process.env.PW_PORT || '8097' },
      }
    );
    if (!/[1-9]\d\d did not run/.test(結果.stdout)) break;
    console.log(`${名}：下ごしらえが落ちた（${回} 回目）`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20000);
  }
  const 行 = 結果.stdout.split('\n');
  fs.mkdirSync(`.miharu/${名}`, { recursive: true });
  fs.writeFileSync(`.miharu/${名}/ログ.txt`, `${結果.stdout}\n${結果.stderr}\n${結果.error || ''}`);
  console.log(
    `${名} ${大きさ} ${((Date.now() - 始) / 60000).toFixed(1)} 分：${行
      .filter((l) => /^\s+\d+ (passed|failed|flaky|did not run|skipped)/.test(l))
      .map((l) => l.trim())
      .join('・')}・画面 ${fs.readdirSync(`.miharu/${名}`).filter((f) => f.endsWith('.json')).length}`
  );
}
