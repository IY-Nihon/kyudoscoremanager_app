'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { 交代の内訳, 交代の最多人数, 計の高さ, 計の幅 } = require('../src/kotaiNoUchiwake');
const { UIConfig } = require('../src/uiConfig');

const 射手 = (substitutions) => ({
  name: '甲',
  marks: ['○', '○', '×', '○', '○', '×', '', '○'],
  substitutions,
});

test('内訳：引いた順に分け、足すと合計になる', () => {
  const 出た = 交代の内訳(射手({ 6: '丙', 4: '乙' }));
  assert.deepStrictEqual(出た, [
    { 名: '甲', 始め: 0, 的中: 3 },
    { 名: '乙', 始め: 4, 的中: 1 },
    { 名: '丙', 始め: 6, 的中: 1 },
  ]);
});

test('内訳：交代なし・区切り・計・射数の外の交代は出さない', () => {
  assert.deepStrictEqual(交代の内訳(射手({})), []);
  assert.deepStrictEqual(交代の内訳(射手(undefined)), []);
  assert.deepStrictEqual(交代の内訳(射手({ 8: '乙' })), []);
  assert.deepStrictEqual(交代の内訳({ ...射手({ 4: '乙' }), isSeparator: true }), []);
  assert.deepStrictEqual(交代の内訳(null), []);
});

test('計の欄：交代が無ければ元の大きさ。あればいちばん多い列に合わせて広がる', () => {
  assert.strictEqual(交代の最多人数([射手({}), 射手({ 4: '乙' }), 射手({ 2: '乙', 4: '丙' })]), 3);
  assert.strictEqual(交代の最多人数(undefined), 0);
  assert.strictEqual(計の高さ(0), UIConfig.headerHeight);
  assert.strictEqual(計の幅(0), UIConfig.cellWidth);
  assert.ok(計の高さ(2) > UIConfig.headerHeight && 計の高さ(4) > 計の高さ(3));
  assert.ok(計の幅(4) > 計の幅(3));
});
