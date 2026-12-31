'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 期間の端 } = require('../src/kikanNoHashi');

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
