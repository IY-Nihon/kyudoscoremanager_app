'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 交代の内訳, 出す行, 内訳の枠を作る, 計の枠, 二行にする } = require('../src/kotaiNoUchiwake');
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

test('計の欄：交代が無ければ元の大きさ。全員分・合計だけで大きさが替わる', () => {
  const 元 = { 高さ: UIConfig.headerHeight, 幅: UIConfig.cellWidth, まとめた列がある: false };
  assert.strictEqual(内訳の枠を作る([射手({}), null]), '');
  assert.strictEqual(内訳の枠を作る(undefined), '');
  assert.deepStrictEqual(計の枠('', 0, false), 元);
  assert.deepStrictEqual(計の枠(undefined, 1, true), 元);
  const 二人 = 内訳の枠を作る([射手({ 4: '乙' })]);
  assert.deepStrictEqual(計の枠(二人, 2, false), 元);
  assert.strictEqual(計の枠(二人, 0, false).高さ, 計の枠(二人, 1, false).高さ);
  const 八人 = 内訳の枠を作る([射手({ 1: '乙', 2: '丙', 3: '丁', 4: '戊', 5: '己', 6: '庚', 7: '辛' })]);
  assert.strictEqual(計の枠(八人, 0, false).まとめた列がある, true);
  assert.ok(計の枠(八人, 1, false).高さ > 計の枠(八人, 0, false).高さ);
  assert.ok(計の枠(八人, 1, true).幅 > 計の枠(八人, 0, true).幅);
  // 長い名前・同じ姓（姓(名の頭)）は、折り返すぶん高い
  const 名簿 = [{ name: '長谷川 慎' }, { name: '長谷川 太一' }];
  for (const 名 of ['長谷川慎太郎', '長谷川 慎'])
    assert.ok(計の枠(内訳の枠を作る([射手({ 4: 名 })], 名簿), 0, false).高さ > 計の枠(二人, 0, false).高さ);
});

test('長い名前は、かっこの前か真ん中で折る', () => {
  assert.strictEqual(二行にする('長谷川(慎)'), '長谷川\n(慎)');
  assert.strictEqual(二行にする('長谷川慎太郎'), '長谷川\n慎太郎');
  assert.strictEqual(二行にする('クリストファー'), 'クリスト\nファー');
});
