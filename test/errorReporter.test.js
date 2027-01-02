/**
 * 不具合の便りを送る手立て（src/errorReporter.js）。雲と端末の入れ物だけ代わりを置き、本物の送り係で動かす（2027-01-02）。
 * 送れなかった便りが残るか・起動直後の不具合が前回までの控えを消さないか・見張りが何を拾うか
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

/** 代わりを置いて、まっさらな errorReporter を読む */
function 立てる({ 貯め = null, 送れる = () => true, 人 = { uid: 'u1' } } = {}) {
  const 端末 = new Map(貯め === null ? [] : [['kyudo-error-queue', 貯め]]);
  const 送った = [];
  let 放す;
  const 読むのを待つ = new Promise((解く) => (放す = 解く));
  const 代わり = {
    '@react-native-async-storage/async-storage': {
      default: {
        getItem: async (鍵) => {
          await 読むのを待つ;
          return 端末.get(鍵) ?? null;
        },
        setItem: async (鍵, 値) => void 端末.set(鍵, 値),
      },
    },
    '../src/kumo': {
      Firestore: {
        collection: (_, 名) => 名,
        doc: (所, ...道) => ({ 道: 道.length ? 道.join('/') : 所, id: 'bangou' }),
        serverTimestamp: () => '雲の時刻',
        writeBatch: () => {
          const 書く = [];
          return {
            set: (所, 中身) => 書く.push([所.道, 中身]),
            commit: async () => {
              if (!送れる()) throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
              送った.push(Object.fromEntries(書く));
            },
          };
        },
      },
    },
    '../src/db': { db: {}, auth: { currentUser: 人 } },
    '../src/useScoreStore': { useScoreStore: { getState: () => ({ activeRole: 'group' }) } },
    '../src/WhatsNewModal': { NOTICE_VERSION: '試し' },
    '../src/kaisu': { 届いたと伝える: () => {} },
  };
  for (const [名, 中身] of Object.entries(代わり)) {
    const 道 = require.resolve(名, { paths: [__dirname] });
    require.cache[道] = Object.assign(new (require('node:module'))(道), { exports: 中身, loaded: true });
  }
  delete require.cache[path.join(__dirname, '..', 'src', 'errorReporter.js')];
  const 係 = require('../src/errorReporter');
  return { 係, 送った, 放す, 貯め: () => JSON.parse(端末.get('kyudo-error-queue') || '[]') };
}

test('送る：便りと、送った時刻の控えを一緒に書く。90 日後の期限が付く', async () => {
  const 場 = 立てる();
  assert.equal(await 場.係.不具合を送る('記録の同期', new Error('だめ')), true);
  const [書いた] = 場.送った;
  assert.deepEqual(Object.keys(書いた).sort(), ['errorReports', 'rate_limits/u1']);
  assert.deepEqual(書いた['rate_limits/u1'], { reportAt: '雲の時刻', reportId: 'bangou' });
  const 日数 = (書いた.errorReports.expireAt - Date.now()) / 86400000;
  assert.ok(日数 > 89.9 && 日数 <= 90, String(日数));
});

test('送れなければ端末に残り、つながったら出し直して空になる', async () => {
  let つながる = false;
  const 場 = 立てる({ 送れる: () => つながる });
  場.放す();
  await 場.係.溜まりを流す();
  assert.equal(await 場.係.不具合を送る('保存', new Error('圏外')), false);
  assert.equal(場.係.貯まっている数(), 1);
  assert.equal(場.貯め().length, 1, '閉じても残るよう、端末にも書く');
  assert.equal(await 場.係.溜まりを流す(), 0);
  assert.equal(場.貯め().length, 1, 'まだつながらないなら捨てない');
  つながる = true;
  assert.equal(await 場.係.溜まりを流す(), 1);
  assert.deepEqual([場.係.貯まっている数(), 場.貯め().length, 場.送った.length], [0, 0, 1]);
});

test('前回までの控えを読み終わる前に起きた不具合は、控えを上書きせず後ろに足す', async () => {
  const 元 = 立てる({ 送れる: () => false });
  元.放す();
  await 元.係.溜まりを流す();
  await 元.係.不具合を送る('前回', new Error('前の'));
  const 場 = 立てる({ 貯め: JSON.stringify(元.貯め()), 送れる: () => false });
  const 流す = 場.係.溜まりを流す(); // 端末からの読みは、まだ返っていない
  await 場.係.不具合を送る('起動直後', new Error('今の'));
  assert.equal(場.貯め().length, 1, '読み終わるまで端末へ書かない');
  場.放す();
  await 流す;
  assert.deepEqual(
    場.貯め().map((便) => 便.出どころ),
    ['前回', '起動直後']
  );
});

test('端末の控えが壊れていても落ちない。ログインの前は送らずに貯める', async () => {
  const 場 = 立てる({ 貯め: '{こわれた', 人: null });
  場.放す();
  assert.equal(await 場.係.溜まりを流す(), 0);
  assert.equal(await 場.係.不具合を送る('起動', 'まだ入っていない'), false);
  assert.deepEqual([場.係.貯まっている数(), 場.送った.length], [1, 0]);
});

test('見張り：画面の外の誤りと、受け手の無い約束を拾う。中身の隠された Script error. は送らない。やめられる', async (t) => {
  const 場 = 立てる();
  const 前 = globalThis.window;
  globalThis.window = new EventTarget();
  t.after(() => {
    globalThis.window = 前;
  });
  const 起こす = async (名, 中身) => {
    window.dispatchEvent(Object.assign(new Event(名), 中身));
    await new Promise((解く) => setImmediate(解く));
  };
  const やめる = 場.係.見張りを始める();
  await 起こす('error', { message: 'Script error.' });
  assert.equal(場.送った.length, 0);
  await 起こす('error', { message: 'x', error: new Error('描けない') });
  await 起こす('unhandledrejection', { reason: new Error('受け忘れ') });
  assert.deepEqual(
    場.送った.map((書いた) => 書いた.errorReports.where),
    ['画面の外', '約束の投げっぱなし']
  );
  やめる();
  await 起こす('error', { message: 'y', error: new Error('やめたあと') });
  assert.equal(場.送った.length, 2);
});
