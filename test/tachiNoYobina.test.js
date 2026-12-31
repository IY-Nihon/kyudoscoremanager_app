/**
 * 立の中の位置の呼び名（src/tachiNoYobina.js）。
 *
 *   npm test
 *
 * 2026-12-06 本人が決めた決まり：先頭は大前・最後は落・その一つ前は落前・人数が奇数なら真ん中は中
 *（落前と重なれば中）・ほかは「的の番号＋的」。3〜6人は弓道の解説にある呼び方と同じになること。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 立の中の呼び名 } = require('../src/tachiNoYobina');

const 並べる = (人数) => Array.from({ length: 人数 }, (_, 番) => 立の中の呼び名(番, 人数)).join('・');

test('3〜6人は、ふだんの呼び方と同じ', () => {
  assert.strictEqual(並べる(3), '大前・中・落');
  assert.strictEqual(並べる(4), '大前・二的・落前・落');
  assert.strictEqual(並べる(5), '大前・二的・中・落前・落');
  assert.strictEqual(並べる(6), '大前・二的・三的・四的・落前・落');
});

test('5人の 3 番目は「中」（三的と呼ばない）', () => {
  assert.strictEqual(立の中の呼び名(2, 5), '中');
});

test('1人・2人', () => {
  assert.strictEqual(並べる(1), '大前');
  assert.strictEqual(並べる(2), '大前・落');
});

test('7人以上も同じ決まりで出る', () => {
  assert.strictEqual(並べる(7), '大前・二的・三的・中・五的・落前・落');
  assert.strictEqual(並べる(8), '大前・二的・三的・四的・五的・六的・落前・落');
  assert.strictEqual(並べる(9), '大前・二的・三的・四的・中・六的・七的・落前・落');
  assert.strictEqual(並べる(13).split('・')[10], '十一的');
  assert.strictEqual(並べる(13).split('・')[6], '中');
});

test('人数が分からない・番が外れているときは空', () => {
  assert.strictEqual(立の中の呼び名(0, 0), '');
  assert.strictEqual(立の中の呼び名(4, 4), '');
  assert.strictEqual(立の中の呼び名(-1, 4), '');
  assert.strictEqual(立の中の呼び名(1.5, 4), '');
  assert.strictEqual(立の中の呼び名(0, undefined), '');
});
