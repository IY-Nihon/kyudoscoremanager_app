/**
 * アプリの改善のための保存（src/improvementLog.js）の検査。
 *
 *   npm test
 *
 * 中継（src/geminiChukei.js）とストアは偽物に差し替える。中継の側の受け方は
 * kyudo-chukei の test/hozon.test.mjs が見る。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const 送った = [];
let 失敗させる = null; // 'POST' | '投げる'
function 差し替える() {
  const 中継の道 = path.resolve(__dirname, '../src/geminiChukei.js');
  const 店の道 = path.resolve(__dirname, '../src/useScoreStore.js');
  require.cache[中継の道] = {
    id: 中継の道,
    filename: 中継の道,
    loaded: true,
    exports: {
      中継がある: () => true,
      中継へfetch: async (道, init) => {
        if (失敗させる === '投げる') throw new Error('つながらない');
        送った.push({ 道, init });
        if (失敗させる === 'POST' && init.method === 'POST') return { ok: false, status: 503 };
        return { ok: true, status: 200 };
      },
    },
  };
  require.cache[店の道] = {
    id: 店の道,
    filename: 店の道,
    loaded: true,
    exports: { useScoreStore: { getState: () => ({ activeGroupId: '100001', activeRole: 'group' }) } },
  };
  delete require.cache[path.resolve(__dirname, '../src/improvementLog.js')];
  return require('../src/improvementLog');
}
const 記録 = 差し替える();
const 体 = (大きさ, 型 = 'image/jpeg') => new Blob([new Uint8Array(大きさ)], { type: 型 });

test('文字の記録を送り、写真を同じ id に付ける。団体と役割を添える', async () => {
  送った.length = 0;
  失敗させる = null;
  const 置けた = await 記録.改善のために取っておく('写真読み取り', { 最初: [1], 直したあと: [2] }, [
    体(10),
    体(20, 'application/pdf'),
  ]);
  assert.strictEqual(置けた, JSON.parse(送った[0].init.body).id, '置けたら id を返す');
  assert.strictEqual(送った[0].道, '/hozon');
  const 依頼 = JSON.parse(送った[0].init.body);
  assert.match(依頼.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.strictEqual(依頼.種類, '写真読み取り');
  assert.deepStrictEqual(依頼.中身, { 団体: '100001', 役割: 'group', 最初: [1], 直したあと: [2] });
  assert.deepStrictEqual(
    送った.slice(1).map((x) => [x.道, x.init.method, x.init.headers['Content-Type']]),
    [
      [`/hozon/photo/${依頼.id}/0`, 'PUT', 'image/jpeg'],
      [`/hozon/photo/${依頼.id}/1`, 'PUT', 'application/pdf'],
    ]
  );
});

test('写真は 5 つまで・1 つ 5MB まで。空や無いものは送らない', async () => {
  送った.length = 0;
  失敗させる = null;
  const 大きい = 体(記録.添付の上限 + 1);
  await 記録.改善のために取っておく('予定表', {}, [
    null,
    体(0),
    大きい,
    体(1),
    体(1),
    体(1),
    体(1),
    体(1),
    体(1),
  ]);
  assert.strictEqual(送った.filter((x) => x.init.method === 'PUT').length, 5);
});

test('置けなかった・つながらないときは写真を送らず、投げもしない（使う人の操作を止めない）', async () => {
  送った.length = 0;
  失敗させる = 'POST';
  assert.strictEqual(await 記録.改善のために取っておく('チャット', { 質問: 'x' }, [体(10)]), null);
  assert.strictEqual(送った.filter((x) => x.init.method === 'PUT').length, 0);
  失敗させる = '投げる';
  assert.strictEqual(await 記録.改善のために取っておく('チャット', { 質問: 'x' }), null);
  失敗させる = null;
});

test('id を先に決めて渡せる（反映したときの記録から、読み取りの記録を指すため）', async () => {
  送った.length = 0;
  失敗させる = null;
  const 決めた = 記録.新しいid();
  assert.strictEqual(await 記録.改善のために取っておく('写真読み取り', {}, [体(3)], 決めた), 決めた);
  assert.strictEqual(JSON.parse(送った[0].init.body).id, 決めた);
  assert.strictEqual(送った[1].道, `/hozon/photo/${決めた}/0`);
});

test('id は毎回ちがう UUID', () => {
  const 一つ = 記録.新しいid();
  assert.notStrictEqual(一つ, 記録.新しいid());
  assert.match(一つ, /^[0-9a-f-]{36}$/);
});

test('小さくする：道具の返事は上限の字数で切り、切ったことと元の字数を残す', () => {
  assert.deepStrictEqual(記録.小さくする({ a: 1 }, 100), { a: 1 });
  const 大きい = { 一覧: Array.from({ length: 500 }, (_, 番) => ({ 名前: `部員${番}`, 率: 0.5 })) };
  const 切った = 記録.小さくする(大きい, 1000);
  assert.strictEqual(切った.切った, true);
  assert.strictEqual(切った.先頭.length, 1000);
  assert.strictEqual(切った.字数, JSON.stringify(大きい).length);
  assert.strictEqual(記録.小さくする(undefined), null);
});

test('収める：中継の上限（256KB）を越える 1 件は、大きいもの（道具の返事）から省いて送る', async () => {
  送った.length = 0;
  失敗させる = null;
  // 日本語は 1 字 3 バイト。8 万字 × 3 = 24 万バイトを越える
  const 大きな返事 = 'あ'.repeat(90000);
  await 記録.改善のために取っておく('チャット', {
    質問: '順位は？',
    答え: '一位は…',
    道具の返事: [{ 返事: 大きな返事 }],
  });
  const 依頼 = JSON.parse(送った[0].init.body);
  assert.strictEqual(依頼.中身.質問, '順位は？');
  assert.strictEqual(依頼.中身.答え, '一位は…');
  assert.strictEqual(依頼.中身.道具の返事, '（大きすぎて省いた）');
  assert.ok(Buffer.byteLength(送った[0].init.body) < 256 * 1024);
  // 小さいものはそのまま
  assert.deepStrictEqual(記録.収める({ 質問: 'a' }), { 質問: 'a' });
});

// ── AI チャットの図（2026-12-28 本人「全部残すようにして」） ──
const { 図を作る } = require('../src/chatFigures');
/** アプリが出せるいちばん大きい図（図を作る に、上限を越える数を渡して作る） */
const 大きい図 = {
  矢所: () =>
    図を作る(
      'getArrowLocationStats',
      {
        _点たち: Array.from({ length: 230 }, (_, 番) => ({
          x: 12.345678901234 + 番 / 7,
          y: -23.456789012345 + 番 / 11,
          印: 番 % 3 ? '○' : '×',
          targetType: 'kasumi36',
        })),
      },
      '矢所',
      '矢所の図'
    ),
  折れ線: () => {
    const 内訳 = Array.from({ length: 70 }, (_, 番) => ({
      日: new Date(Date.UTC(2026, 3, 1 + 番)).toISOString().slice(0, 10),
      射数: 100 + 番,
      的中率: 33.3 + (番 % 50),
    }));
    const 一覧 = Array.from({ length: 8 }, (_, 番) => ({ 人: `長い名前の部員${番}`, 内訳 }));
    return 図を作る('aggregateStats', { 切り口: ['人', '日'], 一覧 }, '折れ線');
  },
  記録表: () =>
    図を作る(
      'getSessionsByDate',
      {
        sessions: [{ date: '2026-12-20', title: '大会', totalArrows: 4800, hitRate: '50.0%' }],
        _記録表: {
          立の射数: 4,
          行: Array.from({ length: 60 }, (_, 番) => ({
            名: `長い名前の部員${番}`,
            印たち: Array.from({ length: 80 }, (__, 射) => ((番 + 射) % 2 ? '○' : '×')),
          })),
        },
      },
      '記録表'
    ),
};

test('図は切らずに全部送る：矢所 200 点・折れ線 6 本 × 60 点・記録表 60 人 × 80 射（1 つの答えに 5 つ）', async () => {
  const 矢所 = 大きい図.矢所();
  const 折れ線 = 大きい図.折れ線();
  const 記録表 = 大きい図.記録表();
  assert.strictEqual(矢所.点たち.length, 200);
  assert.deepStrictEqual(
    折れ線.系列.map((系列) => 系列.点.length),
    Array(6).fill(60)
  );
  assert.deepStrictEqual([記録表.行.length, 記録表.行[0].印たち.length], [60, 80]);
  const 図たち = [矢所, 折れ線, 記録表, 記録表, 記録表];
  送った.length = 0;
  失敗させる = null;
  await 記録.改善のために取っておく('チャット', {
    質問: '図にして',
    答え: '図にしました',
    図: 記録.図の控え(図たち, ['getArrowLocationStats']),
  });
  assert.ok(Buffer.byteLength(送った[0].init.body) < 記録.文字の上限);
  const 届いた = JSON.parse(送った[0].init.body).中身.図;
  assert.deepStrictEqual(
    届いた.map((一つ) => 一つ.中身),
    JSON.parse(JSON.stringify(図たち))
  );
  assert.deepStrictEqual(
    [届いた[0].元の道具, 届いた[0].形, 届いた[1].元の道具],
    ['getArrowLocationStats', '矢所', null]
  );
});

test('上限を越えたら道具の返事・引数を先に省き、図は残す。図だけで越えたときは図を省いて答えを残す', () => {
  const 図 = 記録.図の控え([大きい図.矢所(), 大きい図.記録表()]);
  const 大きな字 = 'あ'.repeat(90000);
  const 収めた = 記録.収める({ 答え: 'a', 図, 道具の返事: [大きな字], 道具の引数: [大きな字] });
  assert.deepStrictEqual(収めた, {
    答え: 'a',
    図,
    道具の返事: '（大きすぎて省いた）',
    道具の引数: '（大きすぎて省いた）',
  });
  assert.deepStrictEqual(記録.収める({ 答え: 'a', 図: 記録.図の控え([{ 形: '表', 題: 大きな字 }]) }), {
    答え: 'a',
    図: '（大きすぎて省いた）',
  });
});
