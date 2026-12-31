'use strict';
// お試しモードの架空の部（src/otameshiNoBu.js）。部員 40 人・名前は重ならない・昨日までの 1 年分・何度作っても同じ
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 架空の部を作る } = require('../src/otameshiNoBu');

const 今 = Date.UTC(2026, 11, 6, 15); // 日本時間 12/7 0 時
const 日 = 24 * 3600 * 1000;

for (const 種類 of ['高校', '大学', '一般']) {
  test(`${種類}：部員 40 人・名前が重ならない・記録は昨日までの 1 年分`, () => {
    const 部 = 架空の部を作る(種類, 今);
    assert.strictEqual(部.部員.length, 40);
    assert.strictEqual(new Set(部.部員.map((人) => 人.name)).size, 40);
    assert.ok(部.記録.length > 100, `記録が少ない：${部.記録.length}`);
    for (const 記録 of 部.記録) {
      assert.ok(記録.date < 今 && 記録.date > 今 - 366 * 日, `1 年の外：${記録.id}`);
      const 射手たち = 記録.archers.filter((射手) => !射手.isSeparator);
      assert.deepStrictEqual(
        記録.archerNames,
        射手たち.map((射手) => 射手.name)
      );
      for (const 射手 of 射手たち) assert.strictEqual(射手.marks.length, 記録.shotCount);
      // 5 人ずつの立（区切りは 5 人ごと）
      記録.archers.forEach((射手, 番) =>
        assert.strictEqual(!!射手.isSeparator, 番 % 6 === 5, `区切りの位置：${記録.id}`)
      );
    }
    // タグは設定のひな型のどれか。練習日（出欠で数える日）はどれも部の練習の曜日
    for (const 記録 of 部.記録) assert.ok(部.設定.tagTemplates.includes(記録.tags[0]), 記録.tags[0]);
    const { 部の決まり } = require('../src/otameshiNoBu');
    for (const 日付 of 部.練習日)
      assert.ok(部の決まり[種類].曜日.includes(new Date(`${日付}T00:00:00Z`).getUTCDay()), 日付);
    assert.ok(部.記録.some((記録) => 記録.tags[0] === '#自主稽古'));
    // 矢所は直近 3 か月の全員の全射。○ は的の内・× は的の外
    for (const 記録 of 部.記録) {
      const 近い = 記録.date > 今 - 92 * 日;
      for (const 射手 of 記録.archers.filter((a) => !a.isSeparator)) {
        if (!近い) {
          assert.strictEqual(射手.arrowLocations, undefined);
          continue;
        }
        assert.strictEqual(射手.arrowLocations.length, 射手.marks.length);
        射手.arrowLocations.forEach((所, 番) => {
          const 内 = Math.hypot(所.x, 所.y) <= 1;
          assert.strictEqual(内, 射手.marks[番] === '○', `${記録.id} ${射手.name} ${番}`);
          assert.strictEqual(所.targetType, 'hoshi36');
        });
      }
    }
  });
}

test('学年：高校は 1〜3 年・大学は 1〜4 年・一般は学年なし（入会した年）', () => {
  const 学年たち = (種類) => [...new Set(架空の部を作る(種類, 今).部員.map((人) => 人.grade))].sort();
  assert.deepStrictEqual(学年たち('高校'), [1, 2, 3]);
  assert.deepStrictEqual(学年たち('大学'), [1, 2, 3, 4]);
  assert.deepStrictEqual(学年たち('一般'), [0]);
  assert.ok(架空の部を作る('一般', 今).部員.every((人) => Number.isFinite(人.joinedYear)));
  assert.strictEqual(架空の部を作る('一般', 今).設定.groupType, 'club');
});

test('同じ日に作れば同じ部になる（種を決めて引く）', () => {
  assert.deepStrictEqual(架空の部を作る('大学', 今), 架空の部を作る('大学', 今));
});
