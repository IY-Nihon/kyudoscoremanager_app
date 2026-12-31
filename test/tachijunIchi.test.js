const test = require('node:test');
const assert = require('node:assert/strict');
const {
  おおよその問い,
  段を見つける,
  欄の人を分ける,
  段の問い,
  二か所を見つける,
  逆向きを切る,
  細かい問い,
  位置で置く,
  となりの問い,
  段の並び,
  所を見つける,
  段を決める問い,
  段を決める,
} = require('../src/ocr/tachijunIchi');

const 呼 = ['甲', '乙', '丙', '丁', '戊', '己'];
/** 板の上の物の位置（％）から Decision の答えを作り、3 回の問いを通して、2 か所と細かい答えを返す。物：{人} か {札}、x・y */
function 偽(板, 居, 誰) {
  const 選 = (c) => ({ choice: c, confidence: 0.97, probabilities: { [c]: 0.97 } });
  const 粗 = {};
  for (const q of Object.keys(おおよその問い(呼, 居, [誰]))) {
    const m = q.match(/^([UXY])(_?)(\d+)$/);
    const b = 板.find((x) => (m[2] ? x.札 === Number(m[3]) : x.人 === Number(m[3])));
    if (m[1] === 'U') 粗[q] = { noul: b ? 0.99 : 0.01 };
    else if (!b) 粗[q] = { probabilities: {} };
    else 粗[q] = 選(m[1] === 'X' ? 'x' + (10 + Math.floor(b.x / 5)) : 'y' + (10 + Math.floor(b.y / 10)));
  }
  const 段たち = 段を見つける(粗, 居, [誰]);
  const 同じ段 = (b, d) => Math.abs(b.y - 段たち[d].y) < 12;
  const 段の答え = {};
  for (const q of Object.keys(段の問い(段たち, 呼, [誰]))) {
    const [, i, d, c] = q.split('_').map(Number);
    段の答え[q] = {
      noul: 板.some((b) => b.人 === i && 同じ段(b, d) && Math.floor(b.x / 3) === c) ? 0.95 : 0.03,
    };
  }
  const 二か所 = 二か所を見つける(段の答え, 段たち, 誰);
  const 細 = {};
  const 問い = 細かい問い(粗, 段たち, { [誰]: 二か所 }, 呼, [誰]);
  for (const q of Object.keys(問い)) {
    const [h, , n] = q.split('_');
    const z = 二か所[n];
    const b = 板.find(
      (x) =>
        同じ段(x, z.段) &&
        Math.abs(x.x - z.x) < (h === 'k' ? 3 : 20) &&
        (h === 'k' ? x.人 === 誰 : h[0] === 'p' ? x.人 === Number(h.slice(1)) : x.札 === Number(h.slice(1)))
    );
    細[q] = b ? 選('x' + (100 + Math.floor(b.x))) : { probabilities: { zsoto: 0.99 } };
  }
  return { 二か所, 細, 段たち, 問い };
}
const 名札 = (y, 右端, 物) => 物.map((t, n) => ({ ...t, x: 右端 - n * 4 + 0.5, y }));

test('位置で置く：1 段目の最後（手書き）と 2 段目の先頭。誤ってつながった立は切り、右の札を返す', () => {
  const 板 = [
    ...名札(65, 90, [{ 札: 1 }, { 人: 0 }, { 人: 1 }, { 人: 2 }]),
    ...名札(25, 90, [{ 札: 2 }, { 人: 2 }, { 人: 3 }, { 人: 4 }]),
  ];
  const { 二か所, 細 } = 偽(板, [0, 1, 2, 3, 4], 2);
  // 左右どなりの答えでは 乙→丙→丁 と 1 本につながっていた
  const r = 位置で置く(二か所, 細, 2, [[0, 1, 2, 3, 4]]);
  assert.ok(r);
  assert.deepStrictEqual(
    r.鎖.map((t) => t.map((x) => (x < 0 ? '丙' + r.所[-1 - x].札 : x))),
    [
      [0, 1, '丙0'],
      ['丙2', 3, 4],
    ]
  );
});

test('位置で置く：左にある立の札は、右の札とまちがえない。切れた 2 つの片の間ならつなぐ', () => {
  const 板 = [
    // 右から 甲 丙 乙 弐の札 丁 戊
    ...名札(65, 90, [{ 人: 0 }, { 人: 2 }, { 人: 1 }, { 札: 2 }, { 人: 3 }, { 人: 4 }]),
    ...名札(25, 60, [{ 人: 5 }, { 人: 2 }]),
  ];
  const { 二か所, 細 } = 偽(板, [0, 1, 2, 3, 4, 5], 2);
  const r = 位置で置く(二か所, 細, 2, [[0, 2, 1, 3, 4], [5]]);
  assert.ok(r);
  assert.deepStrictEqual(
    r.鎖.map((t) => t.map((x) => (x < 0 ? '丙' : x))),
    [
      [0, '丙', 1, 3, 4],
      [5, '丙'],
    ]
  );
  assert.deepStrictEqual(
    r.所.map((s) => s.札),
    [0, 0]
  );
});

test('位置で置く：1 か所しか見つからない・まわりに人がいないときは null（今までの決め方に任せる）', () => {
  const 一つ = 偽(名札(65, 90, [{ 人: 0 }, { 人: 2 }, { 人: 1 }]), [0, 1, 2], 2);
  assert.strictEqual(位置で置く(一つ.二か所, 一つ.細, 2, [[0, 2, 1]]), null);
  assert.deepStrictEqual(Object.keys(一つ.問い), []);
  const 離れ = 偽(
    [...名札(65, 90, [{ 人: 0 }, { 人: 2 }, { 人: 1 }]), { 人: 2, x: 10.5, y: 15 }],
    [0, 1, 2],
    2
  );
  assert.strictEqual(位置で置く(離れ.二か所, 離れ.細, 2, [[0, 2, 1]]), null);
});

test('位置で置く：空いている は、2 回引く人のとなりだけを答える', () => {
  const 板 = [
    ...名札(65, 90, [{ 人: 0 }, { 人: 1 }, { 人: 2 }]),
    // 丙と離れて丁
    ...名札(65, 70, [{ 人: 3 }, { 人: 4 }, { 人: 2 }]),
  ];
  const { 二か所, 細 } = 偽(板, [0, 1, 2, 3, 4], 2);
  const r = 位置で置く(二か所, 細, 2, [[0, 1, 2, 3, 4]]);
  assert.ok(r);
  const 列 = r.鎖.flat();
  assert.deepStrictEqual(
    列.map((x) => (x < 0 ? '丙' : x)),
    [0, 1, '丙', 3, 4, '丙']
  );
  assert.strictEqual(r.空いている(1, 列[2]), false);
  assert.strictEqual(r.空いている(列[2], 3), true);
  assert.strictEqual(r.空いている(0, 1), null);
});

test('段を見つける：傾いて縦が少しずつ違う段は 1 つにまとめ、離れた段は分ける', () => {
  const 粗 = {};
  [
    [90, 55],
    [80, 55],
    [40, 65],
    [90, 25],
    [80, 25],
  ].forEach(([x, y], i) => {
    粗['X' + i] = { probabilities: { ['x' + (10 + x / 5)]: 1 } };
    粗['Y' + i] = { probabilities: { ['y' + (10 + Math.floor(y / 10))]: 1 } };
  });
  assert.deepStrictEqual(
    段を見つける(粗, [0, 1, 2, 3, 4, 5], [5]).map((d) => d.人たち),
    [
      [3, 4],
      [0, 1, 2],
    ]
  );
});

test('二か所を見つける：立の札をはさんだ近い 2 か所も分け、3 か所以上は null', () => {
  const 答 = (cs) => Object.fromEntries(cs.map((c) => ['o_2_0_' + c, { noul: 0.9 }]));
  const r = 二か所を見つける(答([12, 13, 16]), [{}], 2);
  assert.deepStrictEqual(
    r.map((z) => Math.round(z.x)),
    [39, 50]
  );
  assert.strictEqual(二か所を見つける(答([1, 5, 9]), [{}], 2), null);
});

test('逆向きを切る：同じ段で次の人が右にいる所だけ切る。段が変わる所・少しのずれは切らない', () => {
  const 粗 = {};
  const 置く = (i, x, y) => {
    粗['X' + i] = { probabilities: { ['x' + (10 + Math.floor(x / 5))]: 1 } };
    粗['Y' + i] = { probabilities: { ['y' + (10 + Math.floor(y / 10))]: 1 } };
  };
  置く(0, 40, 65);
  置く(1, 30, 65);
  置く(2, 90, 65);
  置く(3, 87, 65);
  置く(4, 91, 65);
  置く(5, 95, 25);
  const 段たち = 段を見つける(粗, [0, 1, 2, 3, 4, 5], []);
  assert.deepStrictEqual(逆向きを切る([[0, 1, 2, 3, 4, 5]], 粗, 段たち), [
    [0, 1],
    [2, 3, 4, 5],
  ]);
});

test('欄の人を分ける：立ち順と同じ段なら立ち順、離れていれば欄、間の人と位置の分からない人は決めない', () => {
  const 粗 = {};
  [65, 65, 65, 65, 25, 55].forEach((y, i) => {
    粗['X' + i] = { probabilities: { ['x' + (12 + i)]: 1 } };
    粗['Y' + i] = { probabilities: { ['y' + (10 + Math.floor(y / 10))]: 1 } };
  });
  assert.deepStrictEqual(欄の人を分ける(粗, [0, 1, 2], [3, 4, 5, 6]), [
    [3, 0],
    [4, 1],
  ]);
});

/** 横の位置（名簿の番→％）だけの 1 段の答え */
const 一段 = (横) => {
  const 粗 = {};
  横.forEach((x, i) => {
    粗[`X${i}`] = { probabilities: { ['x' + (10 + Math.floor(x / 5))]: 1 } };
    粗[`Y${i}`] = { probabilities: { y15: 1 } };
  });
  return { 粗, 段たち: 段を見つける(粗, [...横.keys()], []) };
};
/** となりどうしの問いに、正しい並びで答える */
const となりに答える = (Q, 正) =>
  Object.fromEntries(
    Object.keys(Q).map((q) => {
      const [, a, b] = q.split('_').map(Number);
      return [q, { noul: 正.indexOf(b) === 正.indexOf(a) + 1 ? 0.95 : 0.05 }];
    })
  );

test('段の並び：離れた人は位置で、同じくらいの位置の人はとなりどうしの答えで順を決める（12/25 8e7a5773）', () => {
  // 1 と 2 は同じ 5％ の区切り。4 と 5 は位置の答えが少し逆
  const { 粗, 段たち } = 一段([91, 72, 74, 50, 32, 36]);
  const 正 = [0, 2, 1, 3, 4, 5];
  const Q = となりの問い(粗, 段たち, 呼);
  assert.ok(!Q.r_3_0, 'はっきり右にいる人を、左どなりかと聞いている');
  assert.deepStrictEqual(段の並び(粗, 段たち, となりに答える(Q, 正), {}), [正]);
});

test('段の並び：となりどうしの答えが外れていても、はっきり離れた人の順は変えない', () => {
  const { 粗, 段たち } = 一段([90, 70, 50, 30]);
  const Q = となりの問い(粗, 段たち, 呼);
  const 外れ = Object.fromEntries(Object.keys(Q).map((q) => [q, { noul: q === 'r_0_3' ? 0.99 : 0.01 }]));
  assert.deepStrictEqual(段の並び(粗, 段たち, 外れ, {}), [[0, 1, 2, 3]]);
});

test('段の並び：間に 2 回引く人がはさまる組は、となりどうしでなくても並びを裏返さない（12/25 d8c1ffe4）', () => {
  // 0 と 1 の間（62％）に 2 回引く人。0→1 の答えは低くて当たり前。2→1 が迷いの答えでも裏返さない
  const { 粗, 段たち } = 一段([66, 58, 53]);
  const 答 = { r_0_1: { noul: 0.02 }, r_1_2: { noul: 0.6 }, r_2_1: { noul: 0.7 }, r_0_2: { noul: 0.05 } };
  const 二か所 = { 9: [{ 段: 0, x: 62 }] };
  assert.deepStrictEqual(段の並び(粗, 段たち, 答, 二か所), [[0, 1, 2]]);
});

test('段を決める：同じ横の位置で 2 つの段に「ある」と答えて 3 か所に見えたら、どちらの段かを聞いて 2 か所にする（12/25 8e7a5773）', () => {
  const 段たち = [
    { y: 35, 人たち: [0, 1] },
    { y: 62, 人たち: [2, 3] },
  ];
  const 答え = {};
  for (const q of Object.keys(段の問い(段たち, 呼, [5]))) 答え[q] = { noul: 0.02 };
  // 本当は 上の段の 90％ と 下の段の 42〜48％。上の段の 42〜48％ にも「ある」と答えた
  for (const q of ['o_5_0_30', 'o_5_0_14', 'o_5_0_15', 'o_5_1_14', 'o_5_1_15']) 答え[q] = { noul: 0.9 };
  const 所 = 所を見つける(答え, 段たち, 5);
  assert.strictEqual(所.length, 3);
  assert.strictEqual(二か所を見つける(答え, 段たち, 5), null);
  const Q = 段を決める問い(所, 段たち, 呼, 5);
  assert.deepStrictEqual(Object.keys(Q), ['q_5_0']);
  const 決 = (p) => 段を決める(所, { q_5_0: { probabilities: p } }, 5);
  assert.deepStrictEqual(
    決({ d1: 0.95, d0: 0.05 }).map((z) => z.段),
    [0, 1]
  );
  assert.strictEqual(決({ d1: 0.55, d0: 0.45 }), null, '迷いの答えで決めている');
  // ちょうど 2 か所のときは聞かない（同じ横の位置で上下の段に 2 回引く人はいる）
  assert.deepStrictEqual(段を決める問い(所.slice(1), 段たち, 呼, 5), {});
});
