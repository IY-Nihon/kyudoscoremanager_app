'use strict';
// 記録表の最初の表示の大きさ（src/hajimeNoHyouji.js）。10 射が縦に収まる大きさを 5% きざみで小さいほうへ
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 初めの表示の大きさ } = require('../src/hajimeNoHyouji');
const { UIConfig } = require('../src/uiConfig');

test('10 射の表がちょうど収まる大きさ（5% きざみで小さいほう）・25〜200%', () => {
  const 表 = UIConfig.headerHeight + 10 * UIConfig.cellHeight + UIConfig.footerHeight + 4;
  assert.strictEqual(初めの表示の大きさ(表), 1);
  assert.strictEqual(初めの表示の大きさ(表 * 0.99), 0.95);
  assert.strictEqual(初めの表示の大きさ(表 * 1.12), 1.1);
  assert.strictEqual(初めの表示の大きさ(5000), 2);
  assert.strictEqual(初めの表示の大きさ(0), null);
  assert.strictEqual(初めの表示の大きさ(undefined), null);
});

test('スマホを横に持って開いたような低い区画では決めない（縦に戻しても小さいままになるため）', () => {
  assert.strictEqual(初めの表示の大きさ(250), null);
  assert.strictEqual(初めの表示の大きさ(359), null);
  assert.strictEqual(初めの表示の大きさ(360), 0.6);
  // iPhone SE の縦（区画は約 430px）は決める
  assert.strictEqual(初めの表示の大きさ(430), 0.75);
});
