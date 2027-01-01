'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 期間の端, 初めに見る年度 } = require('../src/kikanNoHashi');

test('選んでいない間は今月の 1 日から今日まで。日や月をまたいだら動く', () => {
  const 大晦日 = 期間の端(null, null, new Date(2026, 11, 31, 23, 50));
  assert.equal(大晦日.始め.toDateString(), new Date(2026, 11, 1).toDateString());
  assert.equal(大晦日.終わり.toDateString(), new Date(2026, 11, 31).toDateString());
  const 元日 = 期間の端(null, null, new Date(2027, 0, 1, 0, 10));
  assert.equal(元日.始め.toDateString(), new Date(2027, 0, 1).toDateString());
  assert.equal(元日.終わり.toDateString(), new Date(2027, 0, 1).toDateString());
});

test('選んだ日は、日が変わってもそのまま', () => {
  const 端 = 期間の端(new Date(2026, 3, 1), new Date(2026, 8, 30), new Date(2027, 0, 1));
  assert.equal(端.始め.toDateString(), new Date(2026, 3, 1).toDateString());
  assert.equal(端.終わり.toDateString(), new Date(2026, 8, 30).toDateString());
});

test('見ている年度：今年度の物がまだ無ければ、物のあるいちばん新しい年度', () => {
  assert.equal(初めに見る年度([2027, 2026], 2027), 2027);
  assert.equal(初めに見る年度([2026, 2025], 2027), 2026, '4/1 に空の今年度を開いて、全部消えたように見えた');
  assert.equal(初めに見る年度([2023], 2027), 2023, '何年か空いた部');
  assert.equal(初めに見る年度([], 2027), 2027);
  assert.equal(初めに見る年度([2028], 2027), 2027, '先の日付の記録しか無い');
  assert.equal(初めに見る年度([2028, 2026], 2027), 2026);
});
