/**
 * 手書きのノートの照合（src/ocr/sashikae.js）：端末が見つけた射手の筋と、AI の答えた行を合わせる所。
 * 写真は使わず、端末の読み（筋の横の位置と ○×）を作って、ノートの先読み（設定.ノートの先読み）から渡す。
 * 筋の見つけ方そのもの（yomu.js の ノートの印を読む）は、ここでは見ない
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const 差し替え = () => import('../src/ocr/sashikae.js');
const 名たち = ['あ', 'い', 'う', 'え', 'お', 'か', 'き', 'く'];
/** k 人目の 8 射（1 射目から）。人ごとに違う */
const 八射 = (k) => Array.from({ length: 8 }, (_, s) => ((k + 1) & (1 << (s % 4)) ? '○' : '×'));
const 幅 = 1000;
const 間 = 50;
const 筋の所 = (k) => 200 + k * 間 + (k >= 4 ? 100 : 0);
const 筋 = (k, 射 = 八射(k)) => ({ x: 筋の所(k), 射, 確: 射.map(() => 0.9) });
const 読み = (列たち, 帯数 = 2) => ({ 幅, 間, 帯数, 列たち });
/** AI の答え。4 人ずつ 2 組。中身は 直す で変える */
const 答え = (直す = (r) => r) =>
  [0, 4].map((頭) => ({
    cellStyle: '1射',
    marks_per_band: 4,
    rows: [0, 1, 2, 3].map((j) =>
      直す({ name: 名たち[頭 + j], x: 筋の所(頭 + j), cells: 八射(頭 + j).reverse() }, 頭 + j)
    ),
  }));
const 読ませる = async (teams, { 正しい向き = true, そのまま, 逆さ } = {}) => {
  const { マスを端末で差し替える } = await 差し替え();
  const 読んだ向き = [];
  const 出 = await マスを端末で差し替える(teams, [{ base64: '合成' }], {
    向き: '左から',
    道具: {
      画を読む: async () => {
        throw new Error('先読みがあるので、写真は読まない');
      },
    },
    重み: {},
    ノートの重み: {},
    ノートの先読み: {
      base64: '合成',
      向き: async () => 正しい向き,
      読み: async (さ) => {
        読んだ向き.push(さ);
        return (さ ? 逆さ : そのまま) || 読み([], 0);
      },
    },
  });
  return { 出, 読んだ向き };
};
/** 名前 → 1 射目からの並び */
const 人ごと = (出) =>
  Object.fromEntries(出.teams.flatMap((t) => t.rows.map((r) => [r.name, r.cells.slice().reverse()])));
const 正解 = Object.fromEntries(名たち.map((名, k) => [名, 八射(k)]));
const 全部の筋 = 名たち.map((_, k) => 筋(k));

test('ノート：列の位置で合わせ、AI の ○× が違っていても端末の読みになる', async () => {
  const { 出, 読んだ向き } = await 読ませる(
    答え((r) => ({ ...r, cells: r.cells.map(() => '○') })),
    { そのまま: 読み(全部の筋) }
  );
  assert.equal(出.読み取り元, '端末');
  assert.equal(出.ノート, true);
  assert.deepEqual(人ごと(出), 正解);
  assert.deepEqual(読んだ向き, [false], '合えば、逆の向きは読まない');
});

test('ノート：AI の位置が全体にずれて縮み、近くに余計な列もあるとき、伸び縮みを直してから合わせる', async () => {
  const 余計 = (x) => ({ x, 射: Array(8).fill('×'), 確: Array(8).fill(0.9) });
  const 筋たち = [...全部の筋, 余計(筋の所(3) + 50), 余計(筋の所(4) - 50)];
  const { 出 } = await 読ませる(
    答え((r) => ({ ...r, x: Math.round(450 + (r.x - 450) * 0.87 + 20) })),
    { そのまま: 読み(筋たち) }
  );
  assert.deepEqual(人ごと(出), 正解);
});

test('ノート：AI の行の順が左右逆でも、位置で正しい人に付く', async () => {
  const teams = 答え().map((t) => ({ ...t, rows: t.rows.slice().reverse() }));
  const { 出 } = await 読ませる(teams, { そのまま: 読み(全部の筋) });
  assert.deepEqual(人ごと(出), 正解);
  assert.deepEqual(
    出.teams[0].rows.map((r) => r.name),
    ['え', 'う', 'い', 'あ'],
    '行の順は変えない'
  );
});

test('ノート：端末が余計な列を拾っても、ほかの人はずれない', async () => {
  const 余計 = { x: 筋の所(3) + 75, 射: Array(8).fill('×'), 確: Array(8).fill(0.9) };
  const { 出 } = await 読ませる(答え(), { そのまま: 読み([...全部の筋, 余計]) });
  assert.deepEqual(人ごと(出), 正解);
});

test('ノート：端末が見つけられなかった人は AI の ○× のまま、迷ったマスにする。◎ や丸に線は ○ に', async () => {
  const teams = 答え((r, k) => (k === 7 ? { ...r, cells: ['', '', '', '', '○／', '×', '◎', '○'] } : r));
  const { 出 } = await 読ませる(teams, { そのまま: 読み([...全部の筋.slice(0, 7), 筋の外()]) });
  const 人 = 出.teams[1].rows[3];
  assert.deepEqual(人.cells, ['', '', '', '', '○', '×', '○', '○']);
  assert.deepEqual(人.確からしさ, [1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5]);
  for (const 名 of 名たち.slice(0, 7)) assert.deepEqual(人ごと(出)[名], 正解[名], 名);
});
/** どの行からも遠い列（ノートの端の字など） */
function 筋の外() {
  return { x: 20, 射: Array(8).fill('○'), 確: Array(8).fill(0.9) };
}

test('ノート：長さは組ごとに 4 射ずつ、書いた分まで', async () => {
  const 短い = 名たち.map((_, k) =>
    筋(k, [...八射(k).slice(0, k < 4 ? 5 : 3), ...Array(k < 4 ? 3 : 5).fill('')])
  );
  const { 出 } = await 読ませる(答え(), { そのまま: 読み(短い) });
  assert.deepEqual(
    出.teams.map((t) => t.rows.map((r) => r.cells.length)),
    [
      [8, 8, 8, 8],
      [4, 4, 4, 4],
    ]
  );
});

test('ノート：逆さの写真は、逆さに読んだ筋の位置を裏返して合わせる', async () => {
  const 裏 = 全部の筋.map((c) => ({ ...c, x: 幅 - c.x })).reverse();
  const { 出, 読んだ向き } = await 読ませる(答え(), { 正しい向き: false, 逆さ: 読み(裏) });
  assert.deepEqual(人ごと(出), 正解);
  assert.deepEqual(読んだ向き, [true]);
});

test('ノート：位置が無い答えは、筋の数が人数と同じなら左から順に割り当てる', async () => {
  const 無し = ({ x: _x, ...r }) => r;
  const { 出 } = await 読ませる(答え(無し), { そのまま: 読み(全部の筋) });
  assert.deepEqual(人ごと(出), 正解);
});

test('ノート：位置が無く、AI が組の中を逆に並べたときは、○× がはっきりよく合う並びにする', async () => {
  const teams = 答え(({ x: _x, ...r }) => r).map((t) => ({ ...t, rows: t.rows.slice().reverse() }));
  const { 出 } = await 読ませる(teams, { そのまま: 読み(全部の筋) });
  assert.deepEqual(人ごと(出), 正解);
});

test('ノートの先読み：写真は 1 回だけ読み、失敗は使うときに投げる', async () => {
  const { ノートの先読みを作る } = await 差し替え();
  let 回 = 0;
  const 先 = ノートの先読みを作る('x', {
    道具: {
      画を読む: async () => {
        回++;
        throw new Error('読めない');
      },
    },
    ノートの重み: {},
  });
  await 先.始める();
  await assert.rejects(先.向き(), /読めない/);
  await assert.rejects(先.読み(false), /読めない/);
  assert.equal(回, 1);
});
