'use strict';
// 年のふりかえりの数え方（src/furikaeriKazu.js。2026-12-17）
const test = require('node:test');
const assert = require('node:assert');
const { 年を数える, 題を付ける, クイズを作る, 距離を言う } = require('../src/furikaeriKazu');
const { 点の並び } = require('../src/furikaeriE');
const { 架空の部を作る } = require('../src/otameshiNoBu');
const { 成績を数える } = require('../src/statsRules');

const 人 = (id, 印, 他 = {}) => ({ memberId: id, name: id, marks: [...印], ...他 });
const 記録 = (月, 日, 射手たち, 他 = {}) => ({ id: `${月}-${日}`, date: new Date(2026, 月 - 1, 日, 18).getTime(), title: '練習', archers: 射手たち, ...他 });
const 区切り = { isSeparator: true, marks: [] };

test('その年の・統計に含める・その人の射だけを数える（途中交代は引いた人に）', () => {
  const 数 = 年を数える(
    [
      記録(4, 1, [人('a', '○○○○'), 人('b', '××××')]),
      記録(4, 2, [人('b', '○○××', { substitutions: { 2: 'a' }, substitutionIds: { 2: 'a' } })]),
      記録(4, 3, [人('a', '○○○○')], { includeInStats: false }),
      { ...記録(4, 4, [人('a', '○○○○')]), date: new Date(2025, 3, 4).getTime() },
      記録(4, 5, [{ name: 'a', isGuest: true, marks: ['○'] }]),
    ],
    'a',
    2026
  );
  assert.equal(数.射, 6);
  assert.equal(数.的中, 4);
  assert.equal(数.皆中, 1);
  assert.equal(数.日数, 2);
  assert.deepStrictEqual(数.月たち[3].印, [true, true, true, true, false, false]);
});

test('1 射も無い年は null', () => {
  assert.equal(年を数える([記録(4, 1, [人('a', '○')])], 'b', 2026), null);
  assert.equal(年を数える(undefined, 'a', 2026), null);
});

test('連中：一日の中の最高と、日をまたいだ通しの最高は別', () => {
  const 数 = 年を数える([記録(5, 2, [人('a', '○○×○')]), 記録(5, 1, [人('a', '×○○○')], { title: '部内戦' })], 'a', 2026);
  // 並びは日付の順：5/1 ×○○○ → 5/2 ○○×○
  assert.equal(数.通しの連中, 5);
  assert.equal(数.一番の日.連中, 3);
  assert.equal(数.一番の日.日, 1);
  assert.equal(数.一番の日.題, '部内戦');
});

test('仲間：同じ立で引いた回数が一番多い人（区切りの向こうの人は数えない）', () => {
  const 数 = 年を数える(
    [記録(5, 1, [人('a', '○'), 人('b', '○'), 区切り, 人('c', '○')]), 記録(5, 2, [人('a', '○'), 人('b', '○'), 人('c', '')]), 記録(5, 3, [人('c', '○'), 人('a', '×')])],
    'a',
    2026
  );
  assert.deepStrictEqual(数.仲間, { id: 'b', 回数: 2 });
});

test('月の比べ：40 射に届かない月は一番にしない', () => {
  const 数 = 年を数える([記録(3, 1, [人('a', '○'.repeat(8))]), 記録(4, 1, [人('a', '○×'.repeat(20))]), 記録(6, 1, [人('a', '○○○×'.repeat(10))])], 'a', 2026);
  assert.equal(数.一番の月.月, 6);
  assert.equal(数.初めの月.月, 4);
  assert.equal(数.伸び, 25);
  assert.equal(数.題.題, '夏に化けた人');
  assert.equal(クイズを作る(数), null, '比べられる月が 2 つではクイズにしない');
});

test('「化けた人」は、一番の月だけ跳ねた人には付けない', () => {
  const 月 = (番, 中り) => 記録(番, 1, [人('a', '○'.repeat(中り) + '×'.repeat(40 - 中り))]);
  const 跳ねた = 年を数える([月(4, 16), 月(5, 24), 月(6, 14), 月(7, 14)], 'a', 2026);
  assert.ok(跳ねた.伸び >= 8);
  assert.doesNotMatch(跳ねた.題.題, /化けた/);
  const 続いた = 年を数える([月(4, 16), 月(5, 24), 月(6, 22), 月(7, 23)], 'a', 2026);
  assert.equal(続いた.題.題, '春に化けた人');
});

test('距離：28m × 射数。東京からの線路の長さで言う', () => {
  assert.equal(距離を言う(100).駅, null);
  assert.equal(距離を言う(100).次の駅, '品川');
  const 距 = 距離を言う(4320);
  assert.equal(Math.round(距.km), 121);
  assert.equal(距.駅, '三島');
  assert.equal(距離を言う(30000).駅, '大阪');
  assert.equal(距離を言う(30000).次の駅, null);
});

test('点の並び：一番多い月が枠に入る', () => {
  for (const 最多 of [1, 40, 460, 2000]) {
    const { 行, 間 } = 点の並び(最多, 750, 90);
    assert.ok(Math.ceil(最多 / 行) * 間 <= 750.001, String(最多));
    assert.ok(行 * 間 <= 90.001);
  }
});

test('架空の部の全員：分析の数と同じ・題とクイズが出る', () => {
  const 部 = 架空の部を作る('大学', Date.UTC(2026, 11, 17));
  const 今年の = 部.記録.filter((一つ) => new Date(一つ.date).getFullYear() === 2026);
  const 題たち = new Map();
  for (const 部員 of 部.部員) {
    const 数 = 年を数える(部.記録, 部員.id, 2026);
    const 分析 = 成績を数える(今年の, 部員.id);
    assert.equal(数.射, 分析.shots);
    assert.equal(数.的中, 分析.hits);
    assert.equal(数.月たち.reduce((計, 月) => 計 + 月.射, 0), 数.射);
    assert.ok(数.題.題 && 数.題.訳);
    const 問い = クイズを作る(数);
    assert.equal(問い.選択肢.length, 3);
    assert.ok(問い.選択肢.includes(問い.答え));
    題たち.set(数.題.題, (題たち.get(数.題.題) || 0) + 1);
  }
  // 全員が同じ題にならない
  assert.ok(題たち.size >= 3, JSON.stringify([...題たち]));
  if (process.env.MISERU) process.stderr.write(JSON.stringify([...題たち]) + '\n');
});

test('題：当てはまるものが無くても、良い面で付く', () => {
  const 数 = 年を数える([記録(4, 1, [人('a', '××××')])], 'a', 2026);
  assert.deepStrictEqual(題を付ける(数), { 題: '一射ずつ積み重ねた人', 訳: '1日で 4射' });
});
