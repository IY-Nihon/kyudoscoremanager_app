/**
 * 検証環境向けに dist/ を書き出す。
 *
 *   npm run build:stg
 *
 * expo export は既定で .env（＝本番）を読む。そのままだと検証のつもりで
 * 本番につながった dist/ ができあがるので、.env.development.local の値を
 * 環境変数として先に入れてから呼ぶ。
 *
 * 書き出したあと、焼き込まれた接続先を確かめてから終わる。
 * ここを飛ばすと、本番に向いた dist/ で検査を流すことになる。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { 中継の宛先の誤り } from './chukei-atesaki.mjs';

const 設定ファイル = '.env.development.local';
if (!fs.existsSync(設定ファイル)) {
  console.error(`停止：${設定ファイル} がありません`);
  process.exit(1);
}

const 環境 = { ...process.env };
// 頭の BOM と行の前後の空白は外して読む（GitHub では Secrets の STG_ENV をそのまま書き出したものを読む）
for (const 行 of fs
  .readFileSync(設定ファイル, 'utf8')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)) {
  const m = 行.trim().match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) 環境[m[1]] = m[2].trim();
}

if (環境.EXPO_PUBLIC_FIREBASE_PROJECT_ID !== 'kyudoscoremanager-stg') {
  console.error('停止：.env.development.local が検証環境を指していません');
  process.exit(1);
}
// 接続の値が 1 つでも欠けると、束は書き出せても雲につながらず、画面が出ない。
// 10/25：GitHub の束で apiKey だけが空になり、E2E が 20 台ともログインの画面を待って落ちた
const 接続の値 = [
  'API_KEY',
  'AUTH_DOMAIN',
  'DATABASE_URL',
  'STORAGE_BUCKET',
  'MESSAGING_SENDER_ID',
  'APP_ID',
].map((名) => `EXPO_PUBLIC_FIREBASE_${名}`);
const 欠けた値 = 接続の値.filter((名) => !環境[名]);
if (欠けた値.length) {
  console.error(`停止：.env.development.local に ${欠けた値.join('・')} がありません`);
  process.exit(1);
}

// 書き出し先は環境変数で差し替えられる。検査を流している最中に別の束を
// 作りたいとき、dist を上書きすると走っている検査の足元が変わってしまう
// App Check のサイトキーは本番の鍵（.env）。expo export は .env も読むので、検証環境の設定に
// 無ければ空にしておく（環境変数にある値は .env で上書きされない）。入ると、検証環境の束が
// 本番の鍵で App Check を始め、手元では debug の印を求めて console を汚す
if (!/^EXPO_PUBLIC_RECAPTCHA_SITE_KEY=/m.test(fs.readFileSync(設定ファイル, 'utf8')))
  環境.EXPO_PUBLIC_RECAPTCHA_SITE_KEY = '';

// Firestore の通信を毎回つなぎ直す形に固定する（src/db.js。E2E の iPhone で流しっぱなしの道が止まるため。検証環境の束だけ）
if (!環境.EXPO_PUBLIC_FIRESTORE_LONG_POLLING) 環境.EXPO_PUBLIC_FIRESTORE_LONG_POLLING = '1';

// 手元のエミュレーター向けの束（npm run build:emu。--emu を付ける）。宛先を手元へ向け、中継も手元の代わり
//（scripts/emu-chukei.mjs）にする。ロングポーリングは検証向けと同じく入れる（11/8：切ると iPhone の招待リンクの検査が
// エミュレーターでも「確かめています…」で止まった。止まるのは Windows の WebKit の流しっぱなしの道で、雲の側ではない）
const エミュレーター向け = process.argv.includes('--emu');
if (エミュレーター向け) {
  環境.EXPO_PUBLIC_EMULATOR_HOST = '127.0.0.1';
  環境.EXPO_PUBLIC_FIREBASE_DATABASE_URL = 'http://127.0.0.1:9000/?ns=kyudoscoremanager-stg-default-rtdb';
  環境.EXPO_PUBLIC_GEMINI_CHUKEI_URL = 'http://127.0.0.1:8788';
  環境.EXPO_PUBLIC_FIRESTORE_LONG_POLLING = '1';
  環境.EXPO_PUBLIC_RECAPTCHA_SITE_KEY = '';
}

const 書き出し先 = process.env.BUILD_OUT || (エミュレーター向け ? 'dist-emu' : 'dist');

console.log(`検証環境向けに書き出します…（${書き出し先}/）`);
const 結果 = spawnSync(
  'npx',
  ['expo', 'export', '--platform', 'web', '--clear', '--output-dir', 書き出し先],
  {
    cwd: fs.realpathSync(process.cwd()),
    stdio: 'inherit',
    env: 環境,
    shell: process.platform === 'win32',
  }
);
if (結果.status !== 0) process.exit(結果.status ?? 1);

// 焼き込まれた接続先を確かめる
const 置き場 = path.join(書き出し先, '_expo', 'static', 'js', 'web');
const 束 = fs.readdirSync(置き場).find((f) => f.startsWith('AppEntry-') && f.endsWith('.js'));
const 中身 = fs.readFileSync(path.join(置き場, 束), 'utf8');
const m = 中身.match(/projectId:"([a-z-]+)"/);
if (!m || m[1] !== 'kyudoscoremanager-stg') {
  console.error(`停止：書き出した束の接続先が ${m ? m[1] : '不明'} になっています`);
  process.exit(1);
}
// 中継の宛先も確かめる（scripts/chukei-atesaki.mjs。エミュレーター向けは手元の中継の代わり）
const 宛先の誤り = 中継の宛先の誤り(中身, 'kyudoscoremanager-stg', { 手元: エミュレーター向け });
if (宛先の誤り) {
  console.error(`停止：${宛先の誤り}。.env.development.local の EXPO_PUBLIC_GEMINI_CHUKEI_URL を確かめてください`);
  process.exit(1);
}
// 本番の App Check の鍵が入っていないか（上で空にしたはず）
const 本番の設定 = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const 本番の鍵 = (本番の設定.match(/^EXPO_PUBLIC_RECAPTCHA_SITE_KEY=(.+)$/m) || [])[1];
if (本番の鍵 && 中身.includes(本番の鍵.trim())) {
  console.error('停止：検証環境の束に、本番の App Check の鍵が入っています');
  process.exit(1);
}
// expo が作る index.html の既定値を直す（lang="en" とタイトル）
const 直し = spawnSync(process.execPath, ['scripts/patch-index-html.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, BUILD_OUT: 書き出し先 },
});
if (直し.status !== 0) process.exit(直し.status ?? 1);
// 部品のライセンスをまとめて、束と同じ置き場に置く（scripts/make-licenses.mjs）
const 表示 = spawnSync(process.execPath, ['scripts/make-licenses.mjs', 書き出し先], { stdio: 'inherit' });
if (表示.status !== 0) process.exit(表示.status ?? 1);

console.log(`\n完了。接続先: ${m[1]}`);
