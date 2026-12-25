/**
 * 配信のまわりが今どうなっているかを、Firebase コンソールを開かずに確かめる。読むだけ。
 *
 *   node scripts/check-release-state.mjs        （検証環境）
 *   node scripts/check-release-state.mjs prod   （本番）
 *
 * 見るもの
 *   1. 出ている決まり（firestore.rules）— いつのものか、手元と同じか
 *   2. 手元の決まりの文法 — 誤りがあれば行番号つきで出す
 *   3. 不具合の便りの自動削除（TTL）が入っているか
 *   4. 届いている便りの数
 *   5. 出ているアプリのお知らせの版 — 手元と、最後に配信した版と揃っているか
 *   6. プライバシーポリシーの改定の日付 — 決めていないもの（●）が残っていないか
 *
 * 文法の確認は Firebase のルールAPIに任せる。Firestore のエミュレータは
 * Java が要るが、こちらは要らない。保存も公開もしない。
 *
 * 認証は Firebase CLI の権限を使う（事前に `firebase login` が済んでいること）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';
import { 例に戻す } from './kimari-sashikomi.mjs';

const ここ = path.dirname(url.fileURLToPath(import.meta.url));
const 根本 = path.join(ここ, '..');

const 対象 = process.argv[2] || 'stg';
if (!['stg', 'prod'].includes(対象)) {
  console.error('使い方: node scripts/check-release-state.mjs <stg|prod>');
  process.exit(1);
}
const 企画 = 対象 === 'stg' ? 'kyudoscoremanager-stg' : 'kyudoscoremanager';
const 住所 = `https://${企画}.web.app`;

const 設定 = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
const refresh = fs.existsSync(設定) ? JSON.parse(fs.readFileSync(設定, 'utf8')).tokens?.refresh_token : null;
if (!refresh) {
  console.error('firebase login が済んでいません');
  process.exit(1);
}
const { access_token } = await (
  await fetch('https://www.googleapis.com/oauth2/v4/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
      client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  })
).json();
if (!access_token) {
  console.error('access token を取れませんでした');
  process.exit(1);
}
const 頭 = { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' };
const 印 = (よい) => (よい ? '  ok  ' : '  ⚠   ');
const 日 = (t) => (t ? new Date(t).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) : '不明');

console.log(`接続先: ${企画}（読むだけ）\n`);

// ── 1・2 決まり ──────────────────────────────────
const 手元の決まり = fs.readFileSync(path.join(根本, 'firestore.rules'), 'utf8');
const 束ね = await (
  await fetch(`https://firebaserules.googleapis.com/v1/projects/${企画}/releases/cloud.firestore`, {
    headers: 頭,
  })
).json();
if (束ね.rulesetName) {
  const s = await (
    await fetch(`https://firebaserules.googleapis.com/v1/${束ね.rulesetName}`, { headers: 頭 })
  ).json();
  // 出ている決まりには運営のアドレスが差し込まれている。倉庫の決まりは例のアドレスなので、例に戻してから比べる（2026-11-24）
  const 出ている = 例に戻す(s.source?.files?.[0]?.content || '');
  const 同じ = 出ている.replace(/\r\n/g, '\n').trim() === 手元の決まり.replace(/\r\n/g, '\n').trim();
  console.log('■ 出ている決まり（firestore.rules）');
  console.log(`   作られた日時: ${日(s.createTime)}`);
  console.log(印(同じ) + (同じ ? '手元と同じ' : '手元と違う（配信すると変わる）'));
  if (!同じ) {
    const 足りない = ['errorReports', 'expireAt'].filter(
      (語) => 手元の決まり.includes(語) && !出ている.includes(語)
    );
    if (足りない.length) console.log(`        まだ出ていない語: ${足りない.join(', ')}`);
  }
} else {
  console.log('■ 出ている決まり: 読めませんでした（' + (束ね.error?.message || '') + '）');
}

const 検 = await (
  await fetch(`https://firebaserules.googleapis.com/v1/projects/${企画}:test`, {
    method: 'POST',
    headers: 頭,
    body: JSON.stringify({ source: { files: [{ name: 'firestore.rules', content: 手元の決まり }] } }),
  })
).json();
console.log('\n■ 手元の決まりの文法');
if (検.error) {
  console.log('  ⚠   確かめられませんでした: ' + 検.error.message);
} else {
  const 誤 = (検.issues || []).filter((x) => x.severity === 'ERROR');
  console.log(印(誤.length === 0) + (誤.length === 0 ? '誤り無し' : `誤り ${誤.length} 件`));
  for (const x of (検.issues || []).slice(0, 8))
    console.log(`        [${x.severity}] ${x.sourcePosition?.line || '?'}行: ${x.description}`);
}

// ── 2の2 ライブの決まり（Realtime Database） ─────────
// ライブは団体ごとの推測できない枝に置く（src/liveSecret.js）。
// その守りは、短い枝を拒むこの決まりが出ていて初めて効く。
// 画面の側だけ配って決まりを配り忘れると、古い形の枝が通ったままになる
{
  const 手元 = fs.readFileSync(path.join(根本, 'database.rules.json'), 'utf8');
  const r = await fetch(
    `https://firebasedatabase.googleapis.com/v1beta/projects/${企画}/locations/-/instances`,
    { headers: 頭 }
  );
  const 一覧 = (await r.json()).instances || [];
  const 先 = (一覧[0] || {}).databaseUrl;
  console.log('\n■ 出ているライブの決まり（database.rules.json）');
  if (!先) {
    console.log('  ⚠   置き場所が分かりませんでした');
  } else {
    const g = await fetch(`${先}/.settings/rules.json`, { headers: 頭 });
    if (!g.ok) {
      console.log(`  ⚠   読めませんでした（HTTP ${g.status}）`);
    } else {
      const 出ている = await g.text();
      // 出てくるものは注釈が落ちて字下げも変わる。中身だけを見比べる
      const 揃える = (x) => {
        try {
          return JSON.stringify(JSON.parse(x.replace(/\/\/[^\n]*/g, '')));
        } catch {
          return null;
        }
      };
      const 同じ = 揃える(出ている) !== null && 揃える(出ている) === 揃える(手元);
      console.log(印(同じ) + (同じ ? '手元と同じ' : '手元と違う（配信すると変わる）'));
      const 長さを見ている = /\.length >= \d+/.test(出ている);
      console.log(
        印(長さを見ている) +
          (長さを見ている
            ? '枝の長さを見ている（団体IDの総当たりは通らない）'
            : '枝の長さを見ていない ← 団体IDを順に試すと他団体のライブが見える')
      );
    }
  }
}

// ── 3 自動削除 ───────────────────────────────────
const ttl = await (
  await fetch(
    `https://firestore.googleapis.com/v1/projects/${企画}/databases/(default)/collectionGroups/errorReports/fields/expireAt`,
    { headers: 頭 }
  )
).json();
console.log('\n■ 不具合の便りの自動削除（errorReports.expireAt）');
if (ttl.error) console.log('  ⚠   読めませんでした: ' + ttl.error.message);
else {
  const 入 = !!ttl.ttlConfig;
  console.log(印(入) + (入 ? `入っている（${ttl.ttlConfig.state || '状態不明'}）` : '入っていない'));
  // 自動削除は従量課金プランでないと使えない。無料枠のあいだは道具で消す
  if (!入) console.log('        従量課金なら set-error-report-ttl.mjs、無料枠なら prune-error-reports.mjs');
}

// ── 4 届いた便り ─────────────────────────────────
const 便 = await (
  await fetch(
    `https://firestore.googleapis.com/v1/projects/${企画}/databases/(default)/documents/errorReports?pageSize=300`,
    { headers: 頭 }
  )
).json();
console.log('\n■ 届いている不具合の便り');
if (便.error) console.log('  ⚠   読めませんでした: ' + 便.error.message);
else {
  const 数 = (便.documents || []).length;
  console.log(`  ok  ${数} 件${便.nextPageToken ? '以上' : ''}`);
  if (数) console.log('        node scripts/read-error-reports.mjs ' + 対象 + ' 30 詳しく');
}

// ── 5 出ているアプリのお知らせの版 ───────────────
const 窓 = fs.readFileSync(path.join(根本, 'src', 'WhatsNewModal.js'), 'utf8');
const 手元の版 = (窓.match(/NOTICE_VERSION = '([^']+)'/) || [])[1];
const 配信済み = (窓.match(/最後に配信した版 = '([^']+)'/) || [])[1];
console.log('\n■ お知らせの版');
console.log(`   手元: ${手元の版} / 最後に配信した版: ${配信済み}`);
try {
  const 頁 = await (await fetch(住所 + '/')).text();
  const 束 = (頁.match(/_expo\/static\/js\/web\/[^"']+\.js/) || [])[0];
  const 中身 = 束 ? await (await fetch(住所 + '/' + 束)).text() : '';
  const 版たち = [...new Set(中身.match(/2026-\d{2}-\d{2}-\d{2}/g) || [])].sort();
  const 出ている版 = 版たち[版たち.length - 1] || '不明';
  console.log(`   出ている: ${出ている版}`);
  console.log(
    印(出ている版 === 配信済み) +
      (出ている版 === 配信済み
        ? '最後に配信した版と揃っている'
        : '最後に配信した版と食い違う（配信後の更新を忘れていないか）')
  );
  console.log(
    印(手元の版 >= 出ている版) +
      (手元の版 > 出ている版
        ? '手元のほうが新しい（未配信のお知らせがある）'
        : 手元の版 === 出ている版
          ? '手元と同じ'
          : '手元のほうが古い')
  );
} catch (e) {
  console.log('  ⚠   出ているアプリを読めませんでした: ' + String(e).slice(0, 80));
}

// ── 6 ポリシーの改定の日付 ───────────────
// 配る日が決まるまで「2026年●月●日」と書いてある。配る日に直し、ホームページの写しも作り直す
const 履歴 = fs
  .readFileSync(path.join(根本, 'docs', 'legal', 'privacy-policy.md'), 'utf8')
  .split('## 制定及び改定の履歴')[1];
console.log('\n■ プライバシーポリシーの改定の日付');
console.log(
  印(!履歴.includes('●')) +
    (履歴.includes('●')
      ? '決めていない日付（●）がある。配る日に直し、ホームページの privacy.html も作り直す'
      : '決まっている')
);

// ── 依存している部品の危険 ───────────────────────────────
//
// npm audit は組み立ての道具（metro・sharp・expo-cli など）の指摘も同じ重さで
// 並べる。2026-09-03 の時点で38件出ていたが、Web の配信物に実体が載っている
// ものは1件も無かった。数字に慣れて本物を見落とさないよう、仕分けて出す。
//
// 日々変わるものではないので npm test には入れず、配信の前だけ見る。
console.log('\n■ 依存している部品の危険');
try {
  const { execSync } = await import('node:child_process');
  const 出 = execSync('node scripts/audit-triage.mjs', {
    cwd: 根本,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const 総 = (出.match(/npm audit: (\d+) 件/) || [])[1] || '?';
  const 届く = (出.match(/届きうるもの（(\d+)件 \/ うち重いもの (\d+)件）/) || []).slice(1);
  console.log(`   全部で ${総} 件 / 利用者へ届きうる ${届く[0] || '?'} 件`);
  console.log(
    印(届く[1] === '0') +
      (届く[1] === '0'
        ? '届きうる重い指摘は無い'
        : `届きうる重い指摘が ${届く[1]} 件ある（node scripts/audit-triage.mjs で中身を見る）`)
  );
} catch (e) {
  console.log('  ⚠   仕分けを回せませんでした: ' + String(e.message || e).slice(0, 80));
}
