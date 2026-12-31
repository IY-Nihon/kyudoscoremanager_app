'use strict';
/**
 * 記録の情報の窓は、変えた項目だけを送る（src/kawattaKoumoku.js。2026-12-12 の見直し）。
 * 全部を送ると、窓を開いている間にほかの端末が直した項目（日付など）を、開いたときの古い値で戻した。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { 変えた項目だけ } = require('../src/kawattaKoumoku');

const 開いたとき = {
  title: '練習',
  note: '',
  shotCount: 8,
  includeInStats: true,
  date: 1700000000000,
  tags: ['正規練習'],
  attendance: { m1: 'present', m2: 'absent' },
};

test('題だけ変えたら、題だけ送る（日付・タグ・出欠などは送らない）', () => {
  const 今 = Object.assign({}, 開いたとき, {
    title: '直した題',
    tags: ['正規練習'],
    attendance: { m1: 'present', m2: 'absent' },
  });
  assert.deepStrictEqual(変えた項目だけ(今, 開いたとき), { title: '直した題' });
});

test('何も変えなければ空（書き込まない）', () => {
  assert.deepStrictEqual(変えた項目だけ(JSON.parse(JSON.stringify(開いたとき)), 開いたとき), {});
});

test('タグ・出欠は中身で比べる（並びや 1 人の違いも変えたことになる）', () => {
  const 今 = Object.assign({}, 開いたとき, {
    tags: ['正規練習', '大会'],
    attendance: { m1: 'present', m2: 'present' },
  });
  assert.deepStrictEqual(Object.keys(変えた項目だけ(今, 開いたとき)).sort(), ['attendance', 'tags']);
});

test('射手（archers）は射数を変えたときだけ入るので、比べずに送る', () => {
  const 今 = Object.assign({}, 開いたとき, { shotCount: 12, archers: [{ id: 'a1', marks: [] }] });
  assert.deepStrictEqual(Object.keys(変えた項目だけ(今, 開いたとき)).sort(), ['archers', 'shotCount']);
});

test('出欠がまだ無い記録は、出た人を出席にして見せた分を送る（前と同じく残す）', () => {
  const 今 = Object.assign({}, 開いたとき, { attendance: { m1: 'present' } });
  const 前 = Object.assign({}, 開いたとき, { attendance: {} });
  assert.deepStrictEqual(変えた項目だけ(今, 前), { attendance: { m1: 'present' } });
});
