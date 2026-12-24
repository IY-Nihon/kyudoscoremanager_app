const test = require('node:test');
const assert = require('node:assert');
const { マスの問い, かたまり, 細かい問い, マスで置く } = require('../src/ocr/tachijunMasu');

const 呼 = ['甲', '乙', '丙', '丁', '戊', '己'];
/** 板の上の物の位置（％）から、Decision の答えを作る。物：{人} か {札}、x・y */
function 偽(板, 居, 誰) {
  const 選 = (c) => ({ choice: c, confidence: 0.97, probabilities: { [c]: 0.97 } });
  const 粗 = {};
  for (const q of Object.keys(マスの問い(呼, 居, [誰]))) {
    let m;
    if ((m = q.match(/^M(\d+)_(\d+)_(\d+)$/)))
      粗[q] = {
        noul: 板.some(
          (b) =>
            b.人 === Number(m[1]) &&
            Math.floor((b.x / 100) * 12) === Number(m[2]) &&
            Math.floor((b.y / 100) * 6) === Number(m[3])
        )
          ? 0.95
          : 0.03,
      };
    else if ((m = q.match(/^([UXY])(_?)(\d+)$/))) {
      const b = 板.find((x) => (m[2] ? x.札 === Number(m[3]) : x.人 === Number(m[3])));
      if (m[1] === 'U') 粗[q] = { noul: b ? 0.99 : 0.01 };
      else if (!b) 粗[q] = { probabilities: {} };
      else 粗[q] = 選(m[1] === 'X' ? 'x' + (10 + Math.floor(b.x / 5)) : 'y' + (10 + Math.floor(b.y / 10)));
    }
  }
  const 塊 = かたまり(粗, 誰);
  const 細 = {};
  for (const q of Object.keys(細かい問い(粗, 呼, 居, [誰]))) {
    const [h, , n] = q.split('_');
    const 近 = (b) => Math.abs(b.x - 塊[n].x) < 14 && Math.abs(b.y - 塊[n].y) < 17;
    const b = 板.find(
      (x) =>
        近(x) &&
        (h === 'k' ? x.人 === 誰 : h[0] === 'p' ? x.人 === Number(h.slice(1)) : x.札 === Number(h.slice(1)))
    );
    細[q] = b ? 選('x' + (100 + Math.floor(b.x))) : { probabilities: { zsoto: 0.99 } };
  }
  return { 粗, 細 };
}
const 名札 = (y, 右端, 物) => 物.map((t, n) => ({ ...t, x: 右端 - n * 4 + 0.5, y }));

test('マスで置く：1 段目の最後（手書き）と 2 段目の先頭。誤ってつながった立は切り、右の札を返す', () => {
  const 板 = [
    ...名札(65, 90, [{ 札: 1 }, { 人: 0 }, { 人: 1 }, { 人: 2 }]),
    ...名札(25, 90, [{ 札: 2 }, { 人: 2 }, { 人: 3 }, { 人: 4 }]),
  ];
  const { 粗, 細 } = 偽(板, [0, 1, 2, 3, 4], 2);
  // 左右どなりの答えでは 乙→丙→丁 と 1 本につながっていた
  const r = マスで置く(粗, 細, 2, [[0, 1, 2, 3, 4]]);
  assert.ok(r);
  assert.deepStrictEqual(
    r.鎖.map((t) => t.map((x) => (x < 0 ? '丙' + r.所[-1 - x].札 : x))),
    [
      [0, 1, '丙0'],
      ['丙2', 3, 4],
    ]
  );
});

test('マスで置く：左にある立の札は、右の札とまちがえない。切れた 2 つの片の間ならつなぐ', () => {
  const 板 = [
    // 右から 甲 丙 乙 弐の札 丁 戊
    ...名札(65, 90, [{ 人: 0 }, { 人: 2 }, { 人: 1 }, { 札: 2 }, { 人: 3 }, { 人: 4 }]),
    ...名札(25, 60, [{ 人: 5 }, { 人: 2 }]),
  ];
  const { 粗, 細 } = 偽(板, [0, 1, 2, 3, 4, 5], 2);
  const r = マスで置く(粗, 細, 2, [[0, 2, 1, 3, 4], [5]]);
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

test('マスで置く：1 か所しか見つからない・まわりに人がいないときは null（今までの決め方に任せる）', () => {
  const 一つ = 偽(名札(65, 90, [{ 人: 0 }, { 人: 2 }, { 人: 1 }]), [0, 1, 2], 2);
  assert.strictEqual(マスで置く(一つ.粗, 一つ.細, 2, [[0, 2, 1]]), null);
  assert.deepStrictEqual(Object.keys(細かい問い(一つ.粗, 呼, [0, 1, 2], [2])), []);
  const 離れ = 偽(
    [...名札(65, 90, [{ 人: 0 }, { 人: 2 }, { 人: 1 }]), { 人: 2, x: 10.5, y: 15 }],
    [0, 1, 2],
    2
  );
  assert.strictEqual(マスで置く(離れ.粗, 離れ.細, 2, [[0, 2, 1]]), null);
});

test('マスで置く：空いている は、2 回引く人のとなりだけを答える', () => {
  const 板 = [
    ...名札(65, 90, [{ 人: 0 }, { 人: 1 }, { 人: 2 }]),
    // 丙と離れて丁
    ...名札(65, 70, [{ 人: 3 }, { 人: 4 }, { 人: 2 }]),
  ];
  const { 粗, 細 } = 偽(板, [0, 1, 2, 3, 4], 2);
  const r = マスで置く(粗, 細, 2, [[0, 1, 2, 3, 4]]);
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
