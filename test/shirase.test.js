/**
 * 運営からの印（src/shirase.js）。中継の GET /shirase を読み、画面の上の帯・止めている AI・配信なしのお知らせに使う。
 *
 *   npm test
 *
 * 見たいこと：
 *   ・読めない・古い中継・壊れた答えのとき、今までどおり動くこと（帯も止めも無いものとして）
 *   ・終わりが、端末の時計でなく中継の時計で決まること
 *   ・帯の出入りで画面がずれて、○× を押し間違えないこと
 */
'use strict';

process.env.EXPO_PUBLIC_GEMINI_CHUKEI_URL = 'https://chukei.example';

const test = require('node:test');
const assert = require('node:assert/strict');

const 分 = 60000;
const 時 = 60 * 分;
const 真の今 = new Date(2026, 11, 23, 15, 0).getTime();
const 印の体 = (足す) => ({
  今: 真の今,
  帯: null,
  止め: { チャット: null, 写真: null },
  お知らせ: [],
  ...足す,
});
const 帯 = { id: 'a', 文: '写真の読み取りが遅れています', 種: '困りごと', まで: 真の今 + 時 };

/** 新しい shirase を、偽の fetch と止めた時計で動かす。答え(道, 頼み) が返すもの … 体（200）・Response・誤り */
function 場を作る(t, 答え, 端末の今 = 真の今) {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 端末の今 });
  const 読んだ = [];
  t.mock.method(globalThis, 'fetch', async (道, 頼み) => {
    読んだ.push(道);
    const 出 = await 答え(道, 頼み);
    return 出 instanceof Response ? 出 : Response.json(出);
  });
  delete require.cache[require.resolve('../src/shirase')];
  return { 印: require('../src/shirase'), 読んだ };
}

test('印を整える：古い中継の答え・壊れた答えは null', () => {
  const { 印を整える } = require('../src/shirase');
  for (const x of [null, undefined, '', [], {}, { error: 'ログインの証がありません' }, { 帯, お知らせ: [] }])
    assert.equal(印を整える(/** @type {any} */ (x), 真の今), null);
});

test('印を整える：形の違うところだけ捨てる', () => {
  const { 印を整える } = require('../src/shirase');
  assert.deepEqual(印を整える(印の体({ 帯: { id: 'a' }, 止め: 'x', お知らせ: 'y' }), 真の今 + 5), {
    帯: null,
    止め: { チャット: null, 写真: null, ライブ: null, 登録: null },
    お知らせ: [],
    ずれ: -5,
  });
  const 良い = { id: 'b', at: 1, 題: '題', 点: ['一'] };
  assert.deepEqual(
    印を整える(
      印の体({
        帯: { ...帯, 種: '知らない種' },
        止め: {
          チャット: { まで: 'x' },
          写真: { まで: 5 },
          ライブ: { まで: null },
          登録: 'x',
          ほか: { まで: 5 },
        },
        お知らせ: [良い, null, { id: 'c' }, { ...良い, id: 'd', 点: [1, '二'] }, { ...良い, at: 'x' }],
      }),
      真の今
    ),
    {
      帯: { ...帯, 種: 'お知らせ' },
      止め: { チャット: { まで: null }, 写真: { まで: 5 }, ライブ: { まで: null }, 登録: null },
      お知らせ: [良い, { ...良い, id: 'd', 点: ['二'] }],
      ずれ: 0,
    }
  );
  const 切る = (値) => 印を整える(印の体({ 止め: { ライブ: { まで: 5, 切る: 値 } } }), 真の今).止め.ライブ;
  assert.deepEqual(切る(true), { まで: 5, 切る: true });
  for (const 値 of [false, 1, 'true']) assert.deepEqual(切る(値), { まで: 5 });
});

test('続くライブも切るか：止めているあいだで、終わらせると決めているときだけ', async (t) => {
  let 止め = {};
  const { 印 } = 場を作る(t, () => 印の体({ 今: Date.now(), 止め }));
  assert.equal(印.続くライブも切るか(), false, 'まだ読めていない');
  for (const [値, 答え] of [
    [null, false],
    [{ まで: null }, false],
    [{ まで: null, 切る: true }, true],
    [{ まで: 真の今 + 時, 切る: true }, true],
  ]) {
    止め = { ライブ: 値 };
    await 印.読む();
    assert.equal(印.続くライブも切るか(), 答え, JSON.stringify(値));
  }
  t.mock.timers.tick(時);
  assert.equal(印.続くライブも切るか(), false, '終わりを過ぎた');
});

test('読む：印を覚え、購読している所へ知らせる', async (t) => {
  const { 印, 読んだ } = 場を作る(t, () => 印の体({ 帯 }));
  let 知らせ = 0;
  const やめる = 印.購読(() => 知らせ++);
  assert.equal(印.印が読めているか(), false);
  assert.equal(印.今の帯(), null);
  assert.equal(await 印.読む(), true);
  assert.deepEqual(読んだ, ['https://chukei.example/shirase']);
  assert.equal(印.印が読めているか(), true);
  assert.deepEqual(印.今の帯(), { id: 'a', 文: '写真の読み取りが遅れています', 種: '困りごと' });
  assert.equal(知らせ, 1);
  やめる();
  await 印.読む();
  assert.equal(知らせ, 1);
});

test('読めない・古い中継（401）・時間切れ：はじめから読めなければ何も無い。読めたあとなら今までの印のまま', async (t) => {
  let 次 = /** @type {(頼み?: any) => any} */ (() => new Response('{"error":"x"}', { status: 401 }));
  const { 印 } = 場を作る(t, (道, 頼み) => 次(頼み));
  assert.equal(await 印.読む(), false);
  assert.equal(印.印が読めているか(), false);
  assert.deepEqual([印.今の帯(), 印.止めているか('チャット'), 印.止めているか('写真')], [null, null, null]);

  次 = () => 印の体({ 帯, 止め: { チャット: { まで: null }, 写真: null } });
  assert.equal(await 印.読む(), true);
  for (const だめ of [
    () => new Response('{"error":"x"}', { status: 503 }),
    () => new Response('<html>', { status: 200 }),
    () => Promise.reject(new TypeError('Failed to fetch')),
    () => ({ error: 'x' }),
  ]) {
    次 = だめ;
    assert.equal(await 印.読む(), false);
    assert.equal(印.今の帯().id, 'a');
    assert.deepEqual(印.止めているか('チャット'), { まで: null });
  }
  // 5 秒たっても返らなければ諦める
  次 = (頼み) =>
    new Promise((_, 断る) => 頼み.signal.addEventListener('abort', () => 断る(new Error('abort'))));
  const 待ち = 印.読む();
  t.mock.timers.tick(5000);
  assert.equal(await 待ち, false);
  assert.equal(印.今の帯().id, 'a');
});

test('終わり：端末の時計が 3 時間進んでいても遅れていても、中継の時計で決まる', async (t) => {
  for (const ずれ of [0, 3 * 時, -3 * 時]) {
    const 端末の今 = 真の今 + ずれ;
    t.mock.timers.reset();
    t.mock.restoreAll();
    const { 印 } = 場を作る(
      t,
      () => 印の体({ 帯, 止め: { チャット: { まで: 真の今 + 2 * 時 }, 写真: null } }),
      端末の今
    );
    await 印.読む();
    assert.equal(印.今の帯(端末の今 + 時 - 1).id, 'a');
    assert.equal(印.今の帯(端末の今 + 時), null);
    assert.deepEqual(印.止めているか('チャット', 端末の今 + 2 * 時 - 1), { まで: 真の今 + 2 * 時 });
    assert.equal(印.止めているか('チャット', 端末の今 + 2 * 時), null);
    assert.equal(印.止めているか('写真', 端末の今), null);
    // 案内の「何時まで」も、本当の時刻
    assert.equal(印.止めの案内('チャット'), 'AIチャットは、いま止めています（今日17:00ごろまで）。');
    assert.equal(印.止めの案内('写真'), null);
  }
});

test('止めの文：今日・明日・その先・今日いっぱい・まもなく・終わりなし', () => {
  const { 止めの文 } = require('../src/shirase');
  const 文 = (...い) => 止めの文('写真', new Date(2026, 11, ...い).getTime(), 真の今);
  assert.equal(文(23, 18, 5), '写真の読み取りは、いま止めています（今日18:05ごろまで）。');
  assert.equal(文(24, 9, 0), '写真の読み取りは、いま止めています（明日9:00ごろまで）。');
  assert.equal(文(25, 9, 0), '写真の読み取りは、いま止めています（12/25の9:00ごろまで）。');
  assert.equal(文(24, 0, 0), '写真の読み取りは、いま止めています（今日いっぱい）。');
  assert.equal(文(23, 15, 0, 59), '写真の読み取りは、いま止めています（まもなく再開します）。');
  assert.equal(止めの文('チャット', null, 真の今), 'AIチャットは、いま止めています。');
  // 止めていても使えるものを添える
  assert.equal(
    止めの文('ライブ', 真の今 + 時, 真の今),
    'ライブ記録は、いま止めています（今日16:00ごろまで）。記録表はふつうに使えます。'
  );
  assert.equal(
    止めの文('登録', null, 真の今),
    '新しい団体の登録は、いま止めています。もうある団体には、ふつうにログインできます。'
  );
});

test('止めの誤りか：中継の断りの文で見分ける。ふつうの混雑とは分ける', () => {
  const { 止めの誤りか } = require('../src/shirase');
  // SDK（@google/generative-ai）の誤りの字と、中継の返事の文
  assert.equal(止めの誤りか(new Error('[503 ] 運営の都合で止めています（締め切り）')), true);
  assert.equal(止めの誤りか('運営の都合で止めています（締め切り）'), true);
  for (const x of [null, undefined, new Error('[503 ] The model is overloaded.'), new Error('締め切り')])
    assert.equal(止めの誤りか(x), false);
});

test('止めを確かめる：止めていなければ読み直さない。止めているように見えたら読み直し、戻っていれば通す', async (t) => {
  let 止め = { チャット: null, 写真: { まで: null } };
  const { 印, 読んだ } = 場を作る(t, () => 印の体({ 止め }));
  assert.equal(await 印.止めを確かめる('写真'), null, '印がまだ無い');
  assert.equal(読んだ.length, 0);
  await 印.読む();
  assert.equal(await 印.止めを確かめる('チャット'), null);
  assert.equal(読んだ.length, 1, '止めていないほうは、読み直さずに通す');
  止め = { チャット: null, 写真: { まで: 真の今 + 時 } };
  assert.equal(
    await 印.止めを確かめる('写真'),
    '写真の読み取りは、いま止めています（今日16:00ごろまで）。',
    '読み直した終わりで知らせる'
  );
  assert.equal(読んだ.length, 2);
  止め = { チャット: null, 写真: null };
  assert.equal(await 印.止めを確かめる('写真'), null, '運営が戻していれば、10 分待たせずに通す');
});

test('断りの案内：止めの断りだけ。端末の印が古いので、読み直して終わりを添える', async (t) => {
  let 答え = /** @type {() => any} */ (
    () => 印の体({ 止め: { チャット: { まで: 真の今 + 時 }, 写真: null } })
  );
  const { 印, 読んだ } = 場を作る(t, () => 答え());
  const 断り = new Error('[GoogleGenerativeAI Error]: … [503 ] 運営の都合で止めています（締め切り）');
  assert.equal(await 印.断りの案内('チャット', new Error('[503 ] The model is overloaded.')), null);
  assert.equal(読んだ.length, 0, 'ふつうの混雑では読まない');
  assert.equal(
    await 印.断りの案内('チャット', 断り),
    'AIチャットは、いま止めています（今日16:00ごろまで）。'
  );
  assert.equal(読んだ.length, 1);
  // 印を読めなくても、断られたことは分かっている
  答え = () => new Response('', { status: 503 });
  assert.equal(await 印.断りの案内('写真', 断り), '写真の読み取りは、いま止めています。');
});

test('予定表の読み取りは、写真といっしょに止まる。案内の名前だけ変える', async (t) => {
  const { 印 } = 場を作る(t, () => 印の体({ 止め: { チャット: null, 写真: { まで: null } } }));
  await 印.読む();
  assert.equal(印.止めの案内('予定表'), '予定表の読み取りは、いま止めています。');
  assert.equal(await 印.止めを確かめる('予定表'), '予定表の読み取りは、いま止めています。');
  assert.equal(
    await 印.断りの案内('予定表', '{"error":{"message":"運営の都合で止めています（締め切り）"}}'),
    '予定表の読み取りは、いま止めています。'
  );
});

test('AI の入口 3 つ：送る前に確かめ、断られたら、待ち直し・不具合の知らせ・改善のログより先に案内する', () => {
  const 字たち = (名) => require('node:fs').readFileSync(require.resolve('../src/' + 名), 'utf8');
  for (const [名, ...順] of [
    [
      'AIChatBot.js',
      "止めを確かめる('チャット')",
      "段階: '質問を送った'",
      "断りの案内('チャット', error)",
      'if (一時の誤りか && attempt < MAX_RETRY',
      "不具合を送る('AIチャット', error)",
    ],
    [
      'OCRRecordModal.js',
      "止めを確かめる('写真')",
      'const この回 = ++読みの回.current',
      "断りの案内('写真', 誤り)",
      "読み取りを取っておく({ 結果: '失敗'",
    ],
    [
      'AttendanceScreen.js',
      "止めを確かめる('予定表')",
      'docPicker.getDocumentAsync(',
      "断りの案内('予定表', errText)",
      "'AI解析の失敗'",
    ],
  ]) {
    const 字 = 字たち(名);
    let 前 = -1;
    for (const x of 順) {
      const 所 = 字.indexOf(x);
      assert.ok(所 >= 0, `${名} に ${x} が無い`);
      assert.ok(所 > 前, `${名}：${x} の順`);
      前 = 所;
    }
  }
});

test('読むのは、はじめ・戻ったとき（前から 5 分）・開いているあいだ 10 分ごと。裏にいるあいだは読まない', async (t) => {
  const 手 = new Map();
  const 紙 = {
    hidden: false,
    addEventListener: (名, f) => 手.set(名, f),
    removeEventListener: (名) => 手.delete(名),
  };
  globalThis.document = /** @type {any} */ (紙);
  t.after(() => delete globalThis.document);
  let 良い = true;
  const { 印, 読んだ } = 場を作る(t, () => (良い ? 印の体({}) : new Response('', { status: 503 })));
  const 進める = async (長さ) => {
    t.mock.timers.tick(長さ);
    await new Promise((r) => setImmediate(r));
  };
  const 隠す = async (隠れた) => {
    紙.hidden = 隠れた;
    手.get('visibilitychange')();
    await 進める(0);
  };
  const やめる = 印.見張りを始める();
  await 進める(0);
  assert.equal(読んだ.length, 1, 'はじめ');
  await 進める(10 * 分);
  assert.equal(読んだ.length, 2, '開いているあいだ 10 分');
  await 隠す(true);
  await 進める(4 * 分);
  await 隠す(false);
  assert.equal(読んだ.length, 2, '前から 4 分なら、戻っても読まない');
  await 隠す(true);
  await 進める(60 * 分);
  assert.equal(読んだ.length, 2, '裏にいるあいだは読まない');
  良い = false;
  await 隠す(false);
  assert.equal(読んだ.length, 3, '戻ったら読む');
  await 隠す(true);
  await 隠す(false);
  assert.equal(読んだ.length, 4, '読めなかったあとは、5 分を待たずに読み直す');
  やめる();
  assert.equal(手.size, 0);
  await 進める(60 * 分);
  assert.equal(読んだ.length, 4);
});

test('ライブのあいだ：3 分ごとに読み、読めるたびに呼ぶ。裏にいるあいだは読まない。抜けたらやめる', async (t) => {
  const 紙 = { hidden: false };
  globalThis.document = /** @type {any} */ (紙);
  t.after(() => delete globalThis.document);
  let 良い = true;
  const { 印, 読んだ } = 場を作る(t, () => (良い ? 印の体({}) : new Response('', { status: 503 })));
  let 呼ばれた = 0;
  const やめる = 印.ライブのあいだ見る(() => 呼ばれた++);
  const 進める = async (長さ) => {
    t.mock.timers.tick(長さ);
    await new Promise((r) => setImmediate(r));
  };
  await 進める(3 * 分 - 1);
  assert.deepEqual([読んだ.length, 呼ばれた], [0, 0]);
  await 進める(1);
  assert.deepEqual([読んだ.length, 呼ばれた], [1, 1]);
  紙.hidden = true;
  await 進める(3 * 分);
  assert.equal(読んだ.length, 1, '裏');
  紙.hidden = false;
  良い = false;
  await 進める(3 * 分);
  assert.deepEqual([読んだ.length, 呼ばれた], [2, 1], '読めなければ呼ばない');
  やめる();
  良い = true;
  await 進める(30 * 分);
  await 印.読む();
  assert.deepEqual([読んだ.length, 呼ばれた], [3, 1]);
});

test('入口を開いたとき：印が 1 分より古ければ読み直す', async (t) => {
  const { 印, 読んだ } = 場を作る(t, () => 印の体({}));
  await 印.古ければ読む();
  assert.equal(読んだ.length, 1, 'まだ読めていない');
  t.mock.timers.tick(分 - 1);
  await 印.古ければ読む();
  assert.equal(読んだ.length, 1);
  t.mock.timers.tick(1);
  await 印.古ければ読む();
  assert.equal(読んだ.length, 2);
});

test('お知らせたち：まだ読めていなければ null。読めたら中継の並び。端末の写しは、壊れていても落ちない', async (t) => {
  const 良い = { id: 'b', at: 1, 題: '題', 点: ['一'] };
  const { 印 } = 場を作る(t, () => 印の体({ お知らせ: [良い] }));
  assert.equal(印.お知らせたち(), null);
  await 印.読む();
  assert.deepEqual(印.お知らせたち(), [良い]);
  assert.deepEqual(印.写しを読む(JSON.stringify([良い, { id: 'c' }])), [良い]);
  for (const x of [null, '', '{', '{}', 'null', '"x"', '[1]'])
    assert.deepEqual(印.写しを読む(x), [], String(x));
});

test('印を待つ：届いたら true。決めた長さまでに届かなければ false（あとから届いても変わらない）', async (t) => {
  const { 印 } = 場を作る(t, () => 印の体({}));
  const 遅い = 印.印を待つ(3000);
  t.mock.timers.tick(3000);
  assert.equal(await 遅い, false);
  const 早い = 印.印を待つ(3000);
  t.mock.timers.tick(2999);
  await 印.読む();
  assert.equal(await 早い, true);
  assert.equal(await 印.印を待つ(3000), true, 'もう読めていれば、待たない');
});

test('お試しでは読まない', async (t) => {
  const { 印, 読んだ } = 場を作る(t, () => 印の体({ 帯 }));
  t.mock.method(require('../src/otameshi'), 'お試し中', () => true);
  assert.equal(await 印.読む(), false);
  assert.deepEqual(読んだ, []);
});

test('帯の出入り：指が 5 秒止まってから。はじめて開いたとき（まだ触れていない）はすぐ', () => {
  const { 次の帯 } = require('../src/shirase');
  const 新 = { id: 'a', 文: 'x', 種: 'お知らせ' };
  const もと = { 出ている: null, 今の帯: 新, 閉じた: [], 案内中: false, 触れていない時間: Infinity };
  assert.equal(次の帯(もと), 新);
  assert.equal(次の帯({ ...もと, 触れていない時間: 4999 }), null);
  assert.equal(次の帯({ ...もと, 触れていない時間: 5000 }), 新);
  // 消える・替わるときも、画面が縦にずれるので同じ
  const 次 = { id: 'b', 文: 'y', 種: '困りごと' };
  assert.equal(次の帯({ ...もと, 出ている: 新, 今の帯: null, 触れていない時間: 1000 }), 新);
  assert.equal(次の帯({ ...もと, 出ている: 新, 今の帯: null }), null);
  assert.equal(次の帯({ ...もと, 出ている: 新, 今の帯: 次, 触れていない時間: 1000 }), 新);
  assert.equal(次の帯({ ...もと, 出ている: 新, 今の帯: 次 }), 次);
  // 同じ帯を読み直しただけなら、同じものを返す（描き直さない）
  assert.equal(次の帯({ ...もと, 出ている: 新, 今の帯: { ...新 } }), 新);
});

test('帯の出入り：使い方の案内のあいだは出さない。閉じた帯は出さない。替わった（id が違う）ら出す', () => {
  const { 次の帯 } = require('../src/shirase');
  const 新 = { id: 'a', 文: 'x', 種: 'お知らせ' };
  const もと = { 出ている: null, 今の帯: 新, 閉じた: [], 案内中: false, 触れていない時間: Infinity };
  assert.equal(次の帯({ ...もと, 案内中: true }), null);
  assert.equal(次の帯({ ...もと, 出ている: 新, 案内中: true, 触れていない時間: 0 }), null);
  assert.equal(次の帯({ ...もと, 閉じた: ['z', 'a'] }), null);
  // 押して閉じたときは、指が止まるのを待たない
  assert.equal(次の帯({ ...もと, 出ている: 新, 閉じた: ['a'], 触れていない時間: 0 }), null);
  assert.equal(次の帯({ ...もと, 閉じた: ['z'] }), 新);
});

test('読めなかったら、10 分を待たずに 30 秒・1 分と間を空けて読み直し、読めたら止める', async (t) => {
  let 読める = false;
  const { 印, 読んだ } = 場を作る(t, () => (読める ? 印の体() : new Response('', { status: 503 })));
  const 済むまで = async () => {
    for (let 回 = 0; 回 < 20; 回++) await Promise.resolve();
    await new Promise((解く) => setImmediate(解く));
  };
  const やめる = 印.見張りを始める();
  await 済むまで();
  assert.equal(読んだ.length, 1);
  t.mock.timers.tick(30 * 1000);
  await 済むまで();
  assert.equal(読んだ.length, 2, '30 秒で読み直す');
  t.mock.timers.tick(30 * 1000);
  await 済むまで();
  assert.equal(読んだ.length, 2, '次は 1 分空ける');
  読める = true;
  t.mock.timers.tick(30 * 1000);
  await 済むまで();
  assert.equal(読んだ.length, 3);
  assert.equal(印.印が読めているか(), true);
  t.mock.timers.tick(4 * 60 * 1000);
  await 済むまで();
  assert.equal(読んだ.length, 3, '読めたら、もう読み直さない');
  やめる();
});
