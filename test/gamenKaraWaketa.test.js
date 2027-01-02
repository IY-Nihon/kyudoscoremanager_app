/**
 * 画面から分けた計算（2027-01-02）：進級の選び（src/shinkyuNoErabi.js）・出欠の期間（src/attendanceRules.js）・
 * 書き出しの候補（src/kakidashiNoHyou.js）
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const 学 = require('../src/gakunen');
const 進 = require('../src/shinkyuNoErabi');
const { 期間の練習日 } = require('../src/attendanceRules');
const { 候補の記録, 題の候補, 名前の候補 } = require('../src/kakidashiNoHyou');

const 大学 = 学.決まりを作る('univ4', {});
const 院のある大学 = 学.決まりを作る('univGrad', {});

test('進級の組：最後の学年から。卒業した人・いない学年は出ない。同じ学年は名前順', () => {
  const 組 = 進.学年の組(
    [
      { id: '1', name: 'い', grade: 1 },
      { id: '2', name: 'あ', grade: 1 },
      { id: '3', name: 'う', grade: 4 },
      { id: '4', name: 'え', grade: 2, enrollment: '卒業' },
    ],
    大学
  );
  assert.deepEqual(
    組.map((一つ) => [一つ.学年, 一つ.最後, 一つ.人たち.map((人) => 人.name)]),
    [
      [4, true, ['う']],
      [1, false, ['あ', 'い']],
    ]
  );
});

test('名前を押すと「残す」になり、もう一度で戻る。ほかの人の選びと、元の表はそのまま', () => {
  const 人 = { id: 'a', grade: 2 };
  const 元 = new Map([['b', '残す']]);
  const 一回 = 進.押した後の選び(元, 人, 大学);
  assert.deepEqual(
    [...一回],
    [
      ['b', '残す'],
      ['a', '残す'],
    ]
  );
  assert.deepEqual([...進.押した後の選び(一回, 人, 大学)], [['b', '残す']]);
  assert.deepEqual([...元], [['b', '残す']]);
  assert.equal(進.札の字('残す', 人, 2, false, 大学), '2年のまま');
  assert.equal(進.札の字(undefined, 人, 2, false, 大学), '3年へ');
  assert.equal(進.札の字(undefined, { id: 'c', grade: 4 }, 4, true, 大学), '卒業');
});

test('院へ進める人は 何もしない → 院へ → 残す → 何もしない と回る', () => {
  const 人 = { id: 'a', grade: 4 };
  let 選び = new Map();
  const 出た = [];
  for (let 回 = 0; 回 < 3; 回++) {
    選び = 進.押した後の選び(選び, 人, 院のある大学);
    出た.push([選び.get('a'), 進.札の字(選び.get('a'), 人, 4, true, 院のある大学)]);
  }
  assert.deepEqual(出た, [
    ['院へ', 'M1へ'],
    ['残す', '4年のまま'],
    [undefined, '卒業'],
  ]);
});

test('出欠の期間：月は端末の暦で、年度は 3/31 と 4/1 で分かれる。新しい順', () => {
  const 日たち = {
    '2026-03-31': true,
    '2026-04-01': true,
    '2026-11-01': true,
    '2026-11-30': true,
    '2027-03-31': true,
  };
  assert.deepEqual(期間の練習日(日たち, { 種類: 'month', 年: 2026, 月: 11 }), ['2026-11-30', '2026-11-01']);
  assert.deepEqual(期間の練習日(日たち, { 種類: 'year', 年度: 2026 }), [
    '2027-03-31',
    '2026-11-30',
    '2026-11-01',
    '2026-04-01',
  ]);
  assert.equal(期間の練習日(日たち, { 種類: 'all' }).length, 5);
  assert.deepEqual(期間の練習日(null, { 種類: 'all' }), []);
});

test('書き出しの候補：自分の分だけの人には、ほかの人だけの記録の題を出さない', () => {
  const 列 = (memberId, name) => ({ memberId, name, marks: ['○'] });
  const 記録たち = [
    { id: '1', title: '自分の練習', archers: [列('m1', '甲')] },
    { id: '2', title: 'ほかの人の練習', archers: [列('m2', '乙')] },
    null,
    { id: '3', title: ' ', archers: [列('m1', '甲')] },
    { id: '4', title: '自分の練習', archers: [列('m1', '甲')] },
  ];
  assert.deepEqual(題の候補(候補の記録(記録たち, 'm1', '甲')), ['自分の練習']);
  assert.deepEqual(題の候補(候補の記録(記録たち, null, '')), ['自分の練習', 'ほかの人の練習']);
  const 多い = Array.from({ length: 12 }, (_, 番) => ({ title: `題${番}` }));
  assert.equal(題の候補(多い).length, 10);
  assert.deepEqual(名前の候補([{ name: '乙', grade: 1 }, { name: '' }, { name: '乙', grade: 2 }]), ['乙']);
});
