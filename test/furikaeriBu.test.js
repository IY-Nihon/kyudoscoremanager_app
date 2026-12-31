'use strict';
// 部の年のふりかえりの数え方（src/furikaeriBu.js。2026-12-17）
const test = require('node:test');
const assert = require('node:assert/strict');
const { 部の年を数える, 順位を付ける } = require('../src/furikaeriBu');
const { 架空の部を作る } = require('../src/otameshiNoBu');
const { 成績を数える } = require('../src/statsRules');

const 名簿 = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
const 人 = (id, 印, 他 = {}) => ({ memberId: id, name: id, marks: [...印], ...他 });
const 記録 = (月, 日, 射手たち, 他 = {}) => ({ date: new Date(2026, 月 - 1, 日, 18).getTime(), archers: 射手たち, ...他 });
const 部門 = (数, 名) => 数.部門.find((一つ) => 一つ.名 === 名);

test('順位：同じ数は同じ順位・0 は載せない・同じ順位の途中では切らない', () => {
  const 位 = (値たち) => 順位を付ける(値たち, (値) => 値).map((一つ) => 一つ.位);
  assert.deepStrictEqual(位([5, 9, 9, 3, 0]), [1, 1, 3]);
  assert.deepStrictEqual(位([9, 8, 7, 7, 6]), [1, 2, 3, 3]);
  assert.deepStrictEqual(位([0, 0]), []);
});

test('その年・統計に含める記録・部員だけ。途中交代は引いた人に', () => {
  const 数 = 部の年を数える(
    [
      記録(4, 1, [人('a', '○○○○'), 人('b', '○×○×', { substitutions: { 2: 'c' }, substitutionIds: { 2: 'c' } })]),
      記録(4, 2, [人('a', '○○')], { includeInStats: false }),
      { ...記録(4, 3, [人('a', '○○')]), date: new Date(2025, 3, 3).getTime() },
      記録(4, 4, [{ name: 'a', isGuest: true, marks: ['○'] }]),
    ],
    名簿,
    2026
  );
  assert.deepStrictEqual([数.射, 数.的中, 数.人数, 数.日数], [8, 6, 3, 1]);
  assert.deepStrictEqual(部門(数, '一番中てた人').上位.map((一つ) => [一つ.位, 一つ.名前, 一つ.値]), [
    [1, 'a', '4'],
    [2, 'b', '1'],
    [2, 'c', '1'],
  ]);
  assert.equal(部門(数, '一番伸びた人'), undefined, '射数が足りないと出さない');
});

test('連中は日の順に、日をまたいで続く', () => {
  const 数 = 部の年を数える([記録(5, 2, [人('a', '○○×')]), 記録(5, 1, [人('a', '×○○')])], 名簿, 2026);
  assert.equal(部門(数, '一番長い連中').上位[0].値, '4');
});

test('伸び：前半と後半の両方で 100 射。下がった人は載せない', () => {
  const 数 = 部の年を数える(
    [
      記録(3, 1, [人('a', '○×'.repeat(50)), 人('b', '○'.repeat(100)), 人('c', '×'.repeat(99))]),
      記録(9, 1, [人('a', '○○○×'.repeat(25)), 人('b', '○×'.repeat(50)), 人('c', '○'.repeat(100))]),
    ],
    名簿,
    2026
  );
  assert.deepStrictEqual(部門(数, '一番伸びた人').上位.map((一つ) => [一つ.名前, 一つ.値]), [['a', '+25']]);
});

test('誰も引いていなければ null', () => {
  assert.equal(部の年を数える([], 名簿, 2026), null);
  assert.equal(部の年を数える(undefined, undefined, 2026), null);
});

test('架空の部：合計が分析と同じ・5 つの部門がそろう', () => {
  const 部 = 架空の部を作る('大学', Date.UTC(2026, 11, 17));
  const 数 = 部の年を数える(部.記録, 部.部員, 2026);
  const 今年 = 部.記録.filter((一つ) => new Date(一つ.date).getFullYear() === 2026);
  const 分析 = 部.部員.map((部員) => 成績を数える(今年, 部員.id));
  assert.equal(数.射, 分析.reduce((計, 一人) => 計 + 一人.shots, 0));
  assert.equal(数.的中, 分析.reduce((計, 一人) => 計 + 一人.hits, 0));
  assert.equal(数.部門.length, 5);
});

test('ふりかえる年：12 月はその年、1 月 15 日までは前の年、ほかの時期は出さない', () => {
  const { ふりかえる年 } = require('../src/furikaeriBu');
  assert.equal(ふりかえる年(new Date(2026, 11, 31, 23, 59)), 2026);
  assert.equal(ふりかえる年(new Date(2027, 0, 1, 0, 0)), 2026);
  assert.equal(ふりかえる年(new Date(2027, 0, 15, 23, 59)), 2026);
  assert.equal(ふりかえる年(new Date(2027, 0, 16, 0, 0)), null);
  assert.equal(ふりかえる年(new Date(2026, 10, 30, 23, 59)), null);
  assert.equal(ふりかえる年(new Date(2026, 11, 1, 0, 0)), 2026);
});
