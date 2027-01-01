/**
 * どの画面が使われているかを、回数だけ数える（src/kaisu.js）。
 *
 *   npm test
 *
 * 見たいこと：
 *   ・送るものが、団体の ID と回数だけであること（だれが開いたかが分かるものを送らない）
 *   ・数えてはいけないとき（お試し・共有の来客・中継がまだ古い）に、何も送らないこと
 *   ・1 回の「裏に回る」で 1 回しか送らないこと
 */
'use strict';

process.env.EXPO_PUBLIC_GEMINI_CHUKEI_URL = 'https://chukei.example';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const 分 = 60000;

/** 新しい kaisu を、偽の店・偽の頁で動かす。様子 … 途中で変えてよい */
function 場を作る(t, 足す = {}) {
  const 様子 = { 団体: 'dantai1', 来客: false, 印: true, 受ける: true, ...足す };
  const 店の道 = require.resolve('../src/useScoreStore');
  const 元の店 = require.cache[店の道];
  const 店 = new Module(店の道, null);
  店.loaded = true;
  店.exports = {
    useScoreStore: {
      getState: () => ({
        activeGroupId: 様子.団体,
        共有の来客: 様子.来客,
        // 送ってはいけないもの
        activeGroupName: '見本の団体',
        activeUserEmail: 'mihon@example.com',
        自分の個人ID: 'ab12cd',
      }),
    },
  };
  require.cache[店の道] = 店;
  t.mock.method(require('../src/shirase'), '印が読めているか', () => 様子.印);
  const 送った = [];
  const 手 = new Map();
  const 前の = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const 紙 = {
    hidden: false,
    addEventListener: (名, f) => 手.set(名, f),
    removeEventListener: (名) => 手.delete(名),
  };
  globalThis.document = /** @type {any} */ (紙);
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: 足す.webでない
      ? {}
      : { sendBeacon: (道, 体) => (様子.受ける ? !!送った.push([道, JSON.parse(体)]) : false) },
  });
  t.after(() => {
    delete globalThis.document;
    Object.defineProperty(globalThis, 'navigator', 前の);
    if (元の店) require.cache[店の道] = 元の店;
    else delete require.cache[店の道];
  });
  delete require.cache[require.resolve('../src/kaisu')];
  const 回 = require('../src/kaisu');
  const 隠す = (隠れた) => {
    紙.hidden = 隠れた;
    手.get('visibilitychange')();
  };
  return { 回, 様子, 送った, 手, 隠す };
}

test('タブが替わったら 1。同じタブのままなら増えない。AI は開くたびに 1', (t) => {
  const { 回, 送った } = 場を作る(t);
  for (const 名 of ['記録', '記録', '履歴', '記録', '記録']) 回.画面を数える(名);
  回.一つ数える('AI');
  回.一つ数える('AI');
  回.数えを送る();
  assert.deepEqual(送った, [
    ['https://chukei.example/kaisu', { 団体: 'dantai1', 数: { 記録: 2, 履歴: 1, AI: 2 } }],
  ]);
});

test('裏に回ったら、たまった分を 1 回だけ送る。送ったら 0 に戻る。空なら送らない', (t) => {
  const { 回, 送った, 手, 隠す } = 場を作る(t);
  const やめる = 回.見張りを始める();
  回.画面を数える('記録');
  隠す(true);
  隠す(false);
  隠す(true);
  assert.equal(送った.length, 1);
  隠す(false);
  回.画面を数える('分析');
  隠す(true);
  assert.deepEqual(送った[1][1].数, { 分析: 1 });
  やめる();
  assert.equal(手.size, 0);
});

test('30 分以上たって戻ったら、いまの画面をもう 1 回数える。短い離席は数えない', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });
  const { 回, 送った, 隠す } = 場を作る(t);
  回.見張りを始める();
  回.画面を数える('記録');
  隠す(true);
  t.mock.timers.tick(30 * 分 - 1);
  隠す(false);
  隠す(true);
  assert.equal(送った.length, 1);
  t.mock.timers.tick(30 * 分);
  隠す(false);
  隠す(true);
  assert.deepEqual(送った[1][1].数, { 記録: 1 });
  assert.equal(送った.length, 2);
});

test('送る中身は、団体と数だけ（人の ID・名前・端末・時刻を入れない）', (t) => {
  const { 回, 送った } = 場を作る(t);
  回.画面を数える('設定');
  回.数えを送る();
  assert.deepEqual(Object.keys(送った[0][1]).sort(), ['団体', '数']);
  assert.doesNotMatch(JSON.stringify(送った), /ab12cd|見本|@/);
});

test('送れなかった（端末が受け取らなかった）ら、次に持ち越す', (t) => {
  const { 回, 送った, 様子 } = 場を作る(t, { 受ける: false });
  回.画面を数える('記録');
  回.数えを送る();
  様子.受ける = true;
  回.数えを送る();
  assert.deepEqual(送った[0][1].数, { 記録: 1 });
});

test('お試し・共有の来客・web でないときは、数えも送りもしない', (t) => {
  for (const 足す of [{ 来客: true }, { webでない: true }]) {
    const { 回, 送った, 様子 } = 場を作る(t, 足す);
    回.画面を数える('記録');
    回.数えを送る();
    // 来客が、あとから団体に入った。来客のあいだの分は持ち込まない
    様子.来客 = false;
    回.数えを送る();
    assert.deepEqual(送った, []);
  }
  const { 回, 送った } = 場を作る(t);
  t.mock.method(require('../src/otameshi'), 'お試し中', () => true);
  回.画面を数える('記録');
  回.数えを送る();
  assert.deepEqual(送った, []);
});

test('中継がまだ古い（印が読めていない）あいだは送らず、読めたら送る', (t) => {
  const { 回, 送った, 様子 } = 場を作る(t, { 印: false });
  回.画面を数える('記録');
  回.数えを送る();
  assert.deepEqual(送った, []);
  様子.印 = true;
  回.数えを送る();
  assert.deepEqual(送った[0][1].数, { 記録: 1 });
});

test('ログインの前の登録のメールは、団体なしで送る', (t) => {
  const { 回, 送った } = 場を作る(t, { 団体: null });
  回.一つ数える('登録のメール');
  回.数えを送る();
  assert.deepEqual(送った, [['https://chukei.example/kaisu', { 団体: '', 数: { 登録のメール: 1 } }]]);
});

// ── 利用者から運営者へ届いた物 ──

test('届いたことは、すぐに、あったことだけを送る。団体も付けず、画面の回数とも混ぜない', (t) => {
  const { 回, 送った } = 場を作る(t);
  回.画面を数える('設定');
  回.届いたと伝える('お問い合わせ');
  assert.deepEqual(送った, [['https://chukei.example/kaisu', { 数: { お問い合わせ: 1 } }]]);
  回.数えを送る();
  assert.deepEqual(送った[1][1].数, { 設定: 1 });
});

test('共有のリンクで見に来た人からも伝える（不具合の便りは、その人からも届く）', (t) => {
  const { 回, 送った } = 場を作る(t, { 来客: true });
  回.届いたと伝える('不具合の報告');
  assert.equal(送った.length, 1);
});

test('伝えられないときは、黙ってやめる（送ったあとに呼ぶので、投げると送り直しになる）', (t) => {
  for (const 足す of [{ webでない: true }, { 印: false }]) {
    const { 回, 送った } = 場を作る(t, 足す);
    回.届いたと伝える('お問い合わせ');
    assert.deepEqual(送った, []);
  }
  const { 回, 送った } = 場を作る(t);
  const お試し = t.mock.method(require('../src/otameshi'), 'お試し中', () => true);
  回.届いたと伝える('お問い合わせ');
  assert.deepEqual(送った, []);
  お試し.mock.restore();
  t.mock.method(globalThis.navigator, 'sendBeacon', () => {
    throw new TypeError('x');
  });
  回.届いたと伝える('お問い合わせ');
});

test('伝えるのは、4 つとも雲に書けたあと', () => {
  const 読む = (道) =>
    require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 道), 'utf8');
  for (const [道, 書けた, 名] of [
    ['SettingsInquiry.js', '一括.commit().then(() => {', 'お問い合わせ'],
    [
      'errorReporter.js',
      'await 決まり.間に合わなければ諦める(一括.commit(), 送るのを待つ時間);',
      '不具合の報告',
    ],
    ['LoginScreen.js', "'[Login] 団体の種類を置けませんでした'", '団体の登録'],
    ['useScoreStore.js', 'await 消去.団体を消す(', '団体の削除'],
  ]) {
    const 字 = 読む(道);
    const 呼ぶ所 = 字.indexOf(`届いたと伝える('${名}')`);
    assert.ok(呼ぶ所 > 0, 道);
    const 間 = 呼ぶ所 - 字.indexOf(書けた);
    assert.ok(間 > 0 && 間 < 700, `${道}：書けた所のすぐあと（${間}）`);
  }
});

test('数える名前は、下のタブの名前と同じ（食い違うと、中継が黙って捨てる）', () => {
  const 読む = (道) =>
    require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 道), 'utf8');
  const タブ = [...読む('src/MainNavigator.js').matchAll(/<Tab\.Screen name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(タブ, ['記録', '履歴', '分析', 'メンバー', '出欠', '設定']);
  assert.match(読む('src/MainNavigator.js'), /画面を数える\(今の道\.name\)/);
  assert.match(読む('src/AIChatBot.js'), /一つ数える\('AI'\)/);
  assert.match(読む('src/tourokuMail.js'), /一つ数える\('登録のメール'\)/);
});

test('ポリシー：数える項目・預ける先・消すまでの日数・改定の履歴がある', () => {
  const 字 = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'docs', 'legal', 'privacy-policy.md'),
    'utf8'
  );
  const 条 = (n) => 字.split(new RegExp(`^## 第${n}条`, 'm'))[1].split(/^## /m)[0];
  assert.match(条(4), /### 8\. 利用状況に関する情報/);
  assert.match(条(4), /画面の種類ごとに表示された回数（日及び団体ごとに集計したもの）/);
  assert.match(条(4), /表示した者を識別する情報は含みません/);
  assert.match(
    条(4),
    /お問い合わせ、不具合の報告並びに団体アカウントの登録及び削除があった回数（日ごとに集計したもの）/
  );
  assert.match(条(14), /\| Cloudflare, Inc\. \| Cloudflare Workers 及び Cloudflare D1 \| .*第4条8/);
  assert.match(条(18), /^7\. 第4条8の情報は、取得の日から31日を経過した後に消去します。$/m);
  assert.match(字.split('## 制定及び改定の履歴')[1], /第4条に、画面の種類ごとの表示の回数/);
});

test('まだ印が読めていないときに届いたものは、読めたら 1 回だけ伝える', (t) => {
  let 知らせる = null;
  let 外した = 0;
  t.mock.method(require('../src/shirase'), '購読', (f) => {
    知らせる = f;
    return () => 外した++;
  });
  const { 回, 送った } = 場を作る(t, { 印: false });
  回.届いたと伝える('お問い合わせ');
  assert.deepEqual(送った, []);
  t.mock.method(require('../src/shirase'), '印が読めているか', () => true);
  知らせる();
  assert.deepEqual(送った, [['https://chukei.example/kaisu', { 数: { お問い合わせ: 1 } }]]);
  assert.equal(外した, 1);
});
