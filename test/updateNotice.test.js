/**
 * 新しい版の知らせ（src/updateNotice.js）。
 *
 *   npm test
 *
 * 見たいのは2つ。
 *   ・同じ束を「新しい」と言わないこと（言い続けると、誰も押さなくなる）
 *   ・読めないときに黙ること（当てずっぽうで帯を出さない）
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  束の名前,
  新しい版が出たか,
  束がもう無いか,
  束の形か,
  名前だけにする,
  見に行く間隔,
  自動更新の最短の離席,
  自動で更新してよいか,
  触れずに待つ長さ,
} = require('../src/updateNotice');

const HTML = (束) => `<!DOCTYPE html><html><head><title>弓道記録アプリ</title></head>
<body><div id="root"></div><script src="${束}" defer></script></body></html>`;

const 束A = '/_expo/static/js/web/AppEntry-f012e44cdc3d190bc888c09c08152beb.js';
const 束B = '/_expo/static/js/web/AppEntry-0123456789abcdef0123456789abcdef.js';

test('束の名前を取り出せる', () => {
  assert.strictEqual(束の名前(HTML(束A)), 束A);
});

test('束が見つからない HTML では null', () => {
  for (const x of /** @type {any[]} */ ([null, undefined, '', '<html></html>', 123]))
    assert.strictEqual(束の名前(x), null, String(x));
});

test('同じ束なら「新しい版」と言わない', () => {
  assert.strictEqual(新しい版が出たか(束A, HTML(束A)), !1);
});

test('束が変わったら「新しい版」', () => {
  assert.strictEqual(新しい版が出たか(束A, HTML(束B)), !0);
});

test('住所の書き方が違うだけなら、新しい版ではない', () => {
  // 絶対・相対・問い合わせ付きで、同じ束を指すことがある。
  // 名前で比べないと、中身が同じでも言い続けることになる
  const 同じ = ['https://kyudoscoremanager.web.app' + 束A, 束A.replace(/^\//, ''), 束A + '?v=1', 束A + '#x'];
  for (const x of 同じ) assert.strictEqual(新しい版が出たか(束A, HTML(x)), !1, x);
});

test('どちらかが読めないときは黙る', () => {
  // 取り違えて帯を出すと、押しても何も変わらず、そのうち誰も押さなくなる
  assert.strictEqual(新しい版が出たか(null, HTML(束B)), !1);
  assert.strictEqual(新しい版が出たか(束A, null), !1);
  assert.strictEqual(新しい版が出たか(束A, '<html>取れなかった</html>'), !1);
  assert.strictEqual(新しい版が出たか(undefined, undefined), !1);
});

test('AppEntry の束が無い HTML（Wi-Fi のログイン画面など）では、別の .js があっても「新しい版」と言わない', () => {
  const ログイン画面 = HTML('/login/portal.js');
  assert.strictEqual(新しい版が出たか(束A, ログイン画面), !1);
  // いま動いている束が AppEntry でない（開発サーバー）ときも黙る
  assert.strictEqual(新しい版が出たか('/index.bundle?platform=web', HTML(束B)), !1);
});

test('束の形：AppEntry-中身の印.js だけ', () => {
  assert.strictEqual(束の形か('AppEntry-0123456789abcdef.js'), !0);
  for (const x of ['other.js', 'AppEntry.js', 'AppEntry-x.css', null, ''])
    assert.strictEqual(束の形か(x), !1, String(x));
});

test('束がもう無いか：404・410、または 200 で HTML（index.html に回された）のとき', () => {
  assert.strictEqual(束がもう無いか({ 状態: 404, 種類: 'text/html' }), !0);
  assert.strictEqual(束がもう無いか({ 状態: 410 }), !0);
  assert.strictEqual(束がもう無いか({ 状態: 200, 種類: 'text/html; charset=utf-8' }), !0);
});

test('束がもう無いか：束がまだある（javascript が返る）・分からないときは false', () => {
  assert.strictEqual(束がもう無いか({ 状態: 200, 種類: 'text/javascript; charset=utf-8' }), !1);
  assert.strictEqual(束がもう無いか({ 状態: 200, 種類: 'application/javascript' }), !1);
  // サーバーの不調・読めない答えでは、帯を出さない（当てずっぽうで「新しい版」と言わない）
  for (const x of /** @type {any[]} */ ([
    null,
    undefined,
    {},
    { 状態: NaN },
    { 状態: 500, 種類: 'text/html' },
    { 状態: 503 },
    { 状態: 0 },
  ])) {
    assert.strictEqual(束がもう無いか(x), !1, JSON.stringify(x));
  }
});

test('自動で更新：3 分以上離れていて、ライブ中・案内中・入力中でなく、まだ試していない版なら、してよい', () => {
  const 良い = { 離れていた時間: 自動更新の最短の離席, 新しい束: 束B.split('/').pop() };
  assert.strictEqual(自動で更新してよいか(良い), !0);
  assert.strictEqual(
    自動で更新してよいか({ ...良い, 離れていた時間: 自動更新の最短の離席 - 1 }),
    !1,
    '短い離席は帯のまま'
  );
  assert.strictEqual(自動で更新してよいか({ ...良い, ライブ中: true }), !1);
  assert.strictEqual(自動で更新してよいか({ ...良い, 案内中: true }), !1);
  assert.strictEqual(自動で更新してよいか({ ...良い, 入力中: true }), !1, '字を打っている最中は更新しない');
  assert.strictEqual(
    自動で更新してよいか({ ...良い, 窓が開いている: true }),
    !1,
    '窓が開いている間は更新しない（保存前の内容があるかもしれない）'
  );
  assert.strictEqual(
    自動で更新してよいか({ ...良い, 隠れている: true, 読み取りを預けている: true }),
    !1,
    '閉じたあとも写真の読み取りを続けている・届いて預けてある間は、裏にあっても更新しない（読み込み直すと消える）'
  );
});

test('自動で更新：開いている窓が入り直しの窓だけなら、待たずにすぐ切り替える（2026-12-11 本人）', () => {
  const 新 = 束B.split('/').pop();
  const 入り直し = { 新しい束: 新, 窓が開いている: true, 入り直しの窓だけ: true };
  assert.strictEqual(自動で更新してよいか(入り直し), !0, '触れていなくても・離れていなくても・見ていてもすぐ');
  assert.strictEqual(
    自動で更新してよいか({ ...入り直し, 分析か履歴を見ている: true }),
    !0,
    '分析・履歴の上に入り直しの窓が覆っていても切り替える'
  );
  assert.strictEqual(
    自動で更新してよいか({ ...入り直し, 入力中: true }),
    !0,
    '窓が欄に焦点を当てただけ（まだ何も打っていない）なら切り替える'
  );
  assert.strictEqual(
    自動で更新してよいか({ ...入り直し, 入力中: true, 打ちかけがある: true }),
    !1,
    '個人ID・パスワードを打ちかけているなら切り替えない'
  );
  assert.strictEqual(自動で更新してよいか({ ...入り直し, ライブ中: true }), !1);
  assert.strictEqual(自動で更新してよいか({ ...入り直し, 案内中: true }), !1);
  assert.strictEqual(自動で更新してよいか({ ...入り直し, 読み取りを預けている: true }), !1);
  assert.strictEqual(
    自動で更新してよいか({ ...入り直し, 前に試した束: 新 }),
    !1,
    '同じ版で一度試したら繰り返さない（新しい版でも入り直しが要るときは窓が出たまま止まる）'
  );
  assert.strictEqual(
    自動で更新してよいか({ 新しい束: 新, 窓が開いている: true, 入り直しの窓だけ: false }),
    !1,
    'ほかの窓も開いていれば今までどおり待つ'
  );
});

test('自動で更新：分析・履歴を見ているあいだは帯だけ。裏にあるときは今までどおり（2026-11-22 本人）', () => {
  const 新 = 束B.split('/').pop();
  assert.strictEqual(
    自動で更新してよいか({ 離れていた時間: 自動更新の最短の離席, 新しい束: 新, 分析か履歴を見ている: true }),
    !1,
    '離れて戻ってきても、分析・履歴を見ているなら入れ替えない（映して説明しているかもしれない）'
  );
  assert.strictEqual(
    自動で更新してよいか({ 触れていない時間: 触れずに待つ長さ, 新しい束: 新, 分析か履歴を見ている: true }),
    !1,
    '20 秒触れていなくても、分析・履歴なら入れ替えない'
  );
  assert.strictEqual(
    自動で更新してよいか({ 隠れている: true, 新しい束: 新, 分析か履歴を見ている: true }),
    !0,
    '裏にあるとき（見ていない）は読み込み直してよい。戻ったときに絞り込みと位置は控えから戻す'
  );
  assert.strictEqual(
    自動で更新してよいか({ 隠れている: true, 新しい束: 新, 分析か履歴を見ている: true, ライブ中: true }),
    !1,
    'ほかの止める理由は、裏にあっても効く'
  );
});

test('自動で更新：同じ版へは 1 回だけ（読み込み直しても版が変わらないとき、繰り返さない）', () => {
  const 新 = 束B.split('/').pop();
  const 状況 = { 離れていた時間: 自動更新の最短の離席, 新しい束: 新 };
  assert.strictEqual(自動で更新してよいか({ ...状況, 前に試した束: 新 }), !1);
  assert.strictEqual(
    自動で更新してよいか({ ...状況, 前に試した束: '別の版.js' }),
    !0,
    '別の版なら、またしてよい'
  );
});

test('自動で更新：束の名前が読めない・AppEntry でないときはしない。状況が空でも落ちない', () => {
  const 離席 = 自動更新の最短の離席;
  assert.strictEqual(自動で更新してよいか({ 離れていた時間: 離席, 新しい束: null }), !1);
  assert.strictEqual(自動で更新してよいか({ 離れていた時間: 離席, 新しい束: 'portal.js' }), !1);
  assert.strictEqual(自動で更新してよいか(undefined), !1);
  assert.strictEqual(自動で更新してよいか({}), !1);
});

test('自動で更新：最短の離席は、検査のために差し替えられる', () => {
  assert.strictEqual(
    自動で更新してよいか({ 離れていた時間: 0, 新しい束: 束B.split('/').pop(), 最短: 0 }),
    !0
  );
});

test('名前だけにする：問い合わせも印も落とす', () => {
  assert.strictEqual(名前だけにする('/a/b/c.js?x=1#y'), 'c.js');
  assert.strictEqual(名前だけにする('c.js'), 'c.js');
  assert.strictEqual(名前だけにする(null), null);
  assert.strictEqual(名前だけにする(''), null);
});

test('見に行く間隔は、短すぎず長すぎない', () => {
  // 短いと index.html を取りにいく回数が増える。長いと配信に気づけない
  assert.ok(見に行く間隔 >= 5 * 60 * 1000, '短すぎる');
  assert.ok(見に行く間隔 <= 60 * 60 * 1000, '長すぎる');
});

// お知らせ（src/WhatsNewModal.js）の版の見張り。
//
// 新しい項目を足したのに NOTICE_VERSION を上げ忘れると、その項目は
// 「今後表示しない」を押した人に二度と出ない。自動で出すかどうかは
// NOTICE_VERSION と、いちばん新しい項目の 版 を比べて決めているため。
// ここが食い違わないことを、走らせずにファイルから読んで確かめる。
test('お知らせ：NOTICE_VERSION が、いちばん新しい項目の版と一致する', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const 本体 = fs.readFileSync(path.join(__dirname, '..', 'src', 'WhatsNewModal.js'), 'utf8');

  const 宣言 = 本体.match(/NOTICE_VERSION\s*=\s*'([^']+)'/);
  assert.ok(宣言, 'NOTICE_VERSION の宣言が見つからない');
  const 版 = 宣言[1];

  // NOTICE_ITEMS のいちばん最初（＝いちばん新しい）項目の 版
  const 最初の項目の版 = 本体.match(/NOTICE_ITEMS\s*=\s*\[[\s\S]*?版:\s*'([^']+)'/);
  assert.ok(最初の項目の版, '最初の項目の 版 が見つからない');

  assert.strictEqual(
    版,
    最初の項目の版[1],
    `NOTICE_VERSION (${版}) が、いちばん新しい項目の版 (${最初の項目の版[1]}) と食い違っている。` +
      '新しいお知らせを足したら NOTICE_VERSION も合わせること'
  );
});

// お知らせの版は「年-月-日-連番」。新旧の比較（> で判定）に効くよう、
// 形がそろっていることを見る。ここが崩れると新旧の線が狂う
test('お知らせ：版の形が YYYY-MM-DD-NN でそろっている', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const 本体 = fs.readFileSync(path.join(__dirname, '..', 'src', 'WhatsNewModal.js'), 'utf8');
  const 版たち = [...本体.matchAll(/版:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(版たち.length >= 2, '版を持つ項目が少なすぎる');
  for (const v of 版たち) {
    assert.match(v, /^\d{4}-\d{2}-\d{2}-\d{2}$/, `版の形が違う: ${v}`);
  }
});

test('自動で更新：画面が裏にあれば、離れた長さに関係なくすぐしてよい（ライブ中・入力中・窓が開いているときは待つ）', () => {
  const 良い = { 隠れている: true, 新しい束: 束B.split('/').pop() };
  assert.strictEqual(自動で更新してよいか(良い), !0);
  assert.strictEqual(自動で更新してよいか({ ...良い, ライブ中: true }), !1);
  assert.strictEqual(自動で更新してよいか({ ...良い, 入力中: true }), !1);
  assert.strictEqual(自動で更新してよいか({ ...良い, 窓が開いている: true }), !1);
});

test('自動で更新：画面を見ているときは、20 秒触れていなければしてよい。触れたばかりなら帯のまま', () => {
  const 新 = 束B.split('/').pop();
  assert.strictEqual(触れずに待つ長さ, 20 * 1000);
  assert.strictEqual(自動で更新してよいか({ 触れていない時間: 触れずに待つ長さ, 新しい束: 新 }), !0);
  assert.strictEqual(自動で更新してよいか({ 触れていない時間: 触れずに待つ長さ - 1, 新しい束: 新 }), !1);
  assert.strictEqual(自動で更新してよいか({ 触れていない時間: 60 * 1000, 新しい束: 新, 案内中: true }), !1);
});

test('新しい版を見に行くのは 5 分おき', () => {
  assert.strictEqual(見に行く間隔, 5 * 60 * 1000);
});
