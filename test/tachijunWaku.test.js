const test = require('node:test');
const assert = require('node:assert');
const { 枠の頼み, 枠を取り出す, 物にする, 枠で置く } = require('../src/ocr/tachijunWaku');

const 名簿 = ['甲野 一', '乙川 二', '丙山 三', '丁田 四', '戊井 五', '己原 六', '己原 七'].map((name) => ({
  name,
}));
/** 右から並べた物を枠にする。段は上から。字 'fuda:弐' は立の札 */
const 段 = (y, 物) =>
  物.map((t, n) => {
    const x = 900 - n * 60;
    const 札 = /^fuda:/.test(t);
    return {
      text: 札 ? t.slice(5) : t.split(' ')[0],
      member: 札 ? null : 名簿.some((m) => m.name === t) ? t : null,
      kind: 札 ? 'card' : 'name',
      box_2d: [y, x, y + 80, x + 40],
    };
  });

test('枠で置く：1 段目の最後と 2 段目の先頭の 2 か所。誤ってつながった立は切る', () => {
  const 枠 = [
    ...段(100, ['fuda:壱', '甲野 一', '乙川 二', '丙山 三']),
    ...段(400, ['fuda:弐', '丙山 三', '丁田 四', '戊井 五']),
  ];
  // Decision は 乙川→丙山→丁田 と 1 本につないでいた
  const r = 枠で置く(枠, 名簿, 2, [[0, 1, 2, 3, 4]]);
  assert.ok(r);
  const 札 = r.所.map((s) => s.札);
  const 名 = r.鎖.map((t) => t.map((x) => (x < 0 ? '丙' + 札[-1 - x] : x)));
  assert.deepStrictEqual(名, [
    [0, 1, '丙0'],
    ['丙2', 3, 4],
  ]);
});

test('枠で置く：となりの名前が読めない・名簿に 2 人いて決まらないときは、その人数だけずらす', () => {
  const 枠 = [
    ...段(100, ['fuda:壱', '甲野 一', '丙山 三', '乙川 二']),
    ...段(400, ['fuda:弐', '丙山 三', '己原', '丁田 四', '戊井 五']),
  ];
  const r = 枠で置く(枠, 名簿, 2, [
    [0, 2, 1],
    [5, 3, 4],
  ]);
  assert.ok(r);
  assert.deepStrictEqual(
    r.鎖.map((t) => t.map((x) => (x < 0 ? '丙' : x))),
    [
      [0, '丙', 1],
      ['丙', 5, 3, 4],
    ]
  );
});

test('枠で置く：ほかの人を取り違えた枠は捨て、2 か所に決まらなければ null', () => {
  const 上 = 段(100, ['fuda:壱', '甲野 一', '丙山 三', '乙川 二']);
  // 2 段目の「戊井」を丙山と読んだ枠（丁田と己原の間には、並びでは戊井がいる）
  const 下 = 段(400, ['fuda:弐', '丙山 三', '丁田 四', '丙山 三', '己原 六']);
  const 鎖 = [
    [0, 2, 1],
    [3, 4, 5],
  ];
  const r = 枠で置く([...上, ...下], 名簿, 2, 鎖);
  assert.deepStrictEqual(
    r.鎖.map((t) => t.map((x) => (x < 0 ? '丙' : x))),
    [
      [0, '丙', 1],
      ['丙', 3, 4, 5],
    ]
  );
  assert.strictEqual(枠で置く(上, 名簿, 2, 鎖), null, '1 か所しか無いのに置いた');
  assert.strictEqual(枠で置く([], 名簿, 2, 鎖), null);
});

test('物にする：重なった同じ名前は 1 つにまとめ、形の違う枠は捨てる', () => {
  const a = 段(100, ['甲野 一'])[0];
  const ずれ = { ...a, box_2d: a.box_2d.map((v) => v + 5) };
  assert.strictEqual(物にする([a, ずれ, { text: '甲野', kind: 'name' }, null], 名簿).length, 1);
});

test('枠の頼み・枠を取り出す', () => {
  const 体 = 枠の頼み('写真', 名簿);
  assert.match(体.contents[0].parts[0].text, /甲野 一、乙川 二/);
  assert.strictEqual(体.contents[0].parts[1].inlineData.data, '写真');
  const 返 = (text) => ({
    candidates: [{ content: { parts: [{ text: '考え', thought: true }, { text }] } }],
  });
  assert.deepStrictEqual(枠を取り出す(返('[]')), []);
  assert.strictEqual(枠を取り出す(返('{"a":1}')), null);
  assert.strictEqual(枠を取り出す(返('[{')), null);
  assert.strictEqual(枠を取り出す({}), null);
});
