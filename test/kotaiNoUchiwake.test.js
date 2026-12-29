'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { 交代の内訳, 出す行, 内訳の大きさ, 計の高さ, 計の幅, 二行にする } = require('../src/kotaiNoUchiwake');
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

test('出す行：縦は 4 行、横は 6 行まで。残りは人数と的中をまとめ、足すと合計のまま', () => {
  const 八人 = 交代の内訳(射手({ 1: '乙', 2: '丙', 3: '丁', 4: '戊', 5: '己', 6: '庚', 7: '辛' }));
  for (const [横, 行] of [
    [false, 4],
    [true, 6],
  ]) {
    const 出た = 出す行(八人, 横);
    assert.strictEqual(出た.length, 行);
    assert.strictEqual(出た[行 - 1].名, `ほか${8 - 行 + 1}人`);
    assert.strictEqual(
      出た.reduce((和, 一人) => 和 + 一人.的中, 0),
      5
    );
  }
  assert.strictEqual(出す行(八人.slice(0, 4), false).length, 4);
});

test('計の欄：交代が無ければ元の大きさ。長い名前の列は折り返すぶん高くなる', () => {
  assert.deepStrictEqual(内訳の大きさ([射手({}), null]), { 高さ: 0, 段: 0 });
  assert.deepStrictEqual(内訳の大きさ(undefined), { 高さ: 0, 段: 0 });
  assert.strictEqual(計の高さ(0), UIConfig.headerHeight);
  assert.strictEqual(計の幅(0), UIConfig.cellWidth);
  const 短い = 内訳の大きさ([射手({ 4: '乙' })]);
  const 長い = 内訳の大きさ([射手({ 4: '長谷川慎太郎' })]);
  assert.ok(長い.高さ > 短い.高さ);
  // 同じ姓が居ると「姓(名の頭)」になるので、そのぶんも見る
  const 名簿 = [{ name: '長谷川 慎' }, { name: '長谷川 太一' }];
  assert.ok(内訳の大きさ([射手({ 4: '長谷川 慎' })], 名簿).高さ > 短い.高さ);
});

test('長い名前は、かっこの前か真ん中で折る', () => {
  assert.strictEqual(二行にする('長谷川(慎)'), '長谷川\n(慎)');
  assert.strictEqual(二行にする('長谷川慎太郎'), '長谷川\n慎太郎');
  assert.strictEqual(二行にする('クリストファー'), 'クリスト\nファー');
});
