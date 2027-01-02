/**
 * 記録の絞り込みと、推移・順位の数え方（src/kirokuNoShibori.js）。履歴と分析の画面で使う（2027-01-02）
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const 絞 = require('../src/kirokuNoShibori');
const 集 = require('../src/statsRules');

const 日 = (年, 月, 日付, 時 = 12) => new Date(年, 月 - 1, 日付, 時).getTime();
const 記録 = (id, date, 足す = {}) => ({ id, date, title: id, tags: [], archers: [], ...足す });
const ids = (一覧) => 一覧.map((一つ) => 一つ.id);

const 記録たち = [
  記録('三月', 日(2026, 3, 31, 23), { tags: ['射込み'] }),
  記録('四月', 日(2026, 4, 1, 0), { tags: ['射込み', '試合'], note: '雨' }),
  記録('十月', 日(2026, 10, 5), { archers: [{ name: '甲', substitutions: { 2: '途中の人' } }] }),
  記録('十月末', 日(2026, 10, 31, 23), { tags: ['試合'] }),
  null,
  記録('壊れ', 'いつか'),
];

test('履歴の範囲：年度の境目（3/31 と 4/1）・月・すべて。新しい順。日付の壊れた記録で落ちない', () => {
  const 出す = (年度, 月, 検索の文 = '') => ids(絞.履歴の範囲(記録たち, { 年度, 月, 検索の文 }));
  assert.deepEqual(出す(2025, 絞.月すべて), ['三月']);
  assert.deepEqual(出す(2026, 絞.月すべて), ['十月末', '十月', '四月']);
  assert.deepEqual(出す(2026, '2026/10'), ['十月末', '十月']);
  assert.deepEqual(出す(2026, '2026/09'), []);
});

test('履歴の検索：年度と月を越えて探す。題・メモ・人・途中交代の人に当たる', () => {
  const 探す = (検索の文) => ids(絞.履歴の範囲(記録たち, { 年度: 2026, 月: '2026/10', 検索の文 }));
  assert.deepEqual(探す('三月'), ['三月']);
  assert.deepEqual(探す('雨'), ['四月']);
  assert.deepEqual(探す('途中の人'), ['十月']);
  assert.deepEqual(探す('   '), ['十月末', '十月'], '空白だけは検索ではない');
  assert.deepEqual(探す('無い言葉'), []);
});

test('記録のある月は、その年度の分だけ・古い順', () => {
  const 有る = 記録たち.filter((一つ) => 一つ && typeof 一つ.date === 'number');
  assert.deepEqual(絞.記録のある月([...有る].reverse(), 2026), ['2026/04', '2026/10']);
});

test('タグの絞り：全部 と どれか。選んでいなければ同じ一覧を返す', () => {
  const 有る = 記録たち.filter(Boolean);
  assert.deepEqual(ids(絞.タグで絞る(有る, ['射込み', '試合'], 'AND')), ['四月']);
  assert.deepEqual(ids(絞.タグで絞る(有る, ['射込み', '試合'], 'OR')), ['三月', '四月', '十月末']);
  assert.equal(絞.タグで絞る(有る, [], 'AND'), 有る);
});

test('分析の期間：月ごと・年度・期間指定は、端の日の始まりと終わりまで入る', () => {
  const 入る = (期間, 今) =>
    ids(
      記録たち.filter(
        (一つ) => 一つ && typeof 一つ.date === 'number' && 絞.分析の期間に入るか(一つ, 期間, 今)
      )
    );
  assert.deepEqual(入る({ 種類: 'すべて' }), ['三月', '四月', '十月', '十月末']);
  assert.deepEqual(入る({ 種類: '月ごと', 年: 2026, 月: 10 }), ['十月', '十月末']);
  assert.deepEqual(入る({ 種類: '年度', 年度: 2025 }), ['三月']);
  // 始めの日の昼・終わりの日の朝を渡しても、その日の丸ごとが入る
  assert.deepEqual(入る({ 種類: '期間指定', 始め: 日(2026, 4, 1, 15), 終わり: 日(2026, 10, 31, 3) }), [
    '四月',
    '十月',
    '十月末',
  ]);
  assert.deepEqual(入る({ 種類: '直近30日' }, 日(2026, 11, 4, 13)), ['十月末'], '30 日と 1 時間前は入らない');
});

const 引いた = (id, date, marks, 足す = {}) =>
  記録(id, date, { archers: [{ id: 'x', memberId: 'm1', marks, ...足す }, null, { isSeparator: true }] });

test('推移：刻みごとにまとめ、押した点で絞った記録の数と合う。引いていない点は出さない', () => {
  const 一覧 = [
    引いた('乙', 日(2026, 10, 5), ['○', '×', '', '○']),
    引いた('甲', 日(2026, 4, 2), ['○', '○']),
    引いた('丙', 日(2026, 10, 9), ['×', '×']),
    引いた('空', 日(2026, 11, 9), ['', '']),
    記録('射手なし', 日(2026, 12, 1), { archers: undefined }),
  ];
  const 月 = 絞.推移を数える(一覧, 'm1', 'month');
  assert.deepEqual(
    月.map((点) => [点.label, 点.hits, 点.shots, 点.rate]),
    [
      ['2026/4', 2, 2, 100],
      ['2026/10', 2, 5, 40],
    ]
  );
  assert.deepEqual(
    月[1].details.map((一つ) => [一つ.sessionId, 一つ.stats]),
    [
      ['乙', '2/3 (67%)'],
      ['丙', '0/2 (0%)'],
    ]
  );
  assert.deepEqual(絞.推移を数える(一覧, null, 'month'), []);
  for (const 刻み of ['day', 'month', 'year'])
    for (const 点 of 絞.推移を数える(一覧, 'm1', 刻み)) {
      const 絞った = 集.成績を数える(絞.点の期間で絞る(一覧, 点.label), 'm1');
      assert.deepEqual([絞った.hits, 絞った.shots], [点.hits, 点.shots], 点.label);
    }
  assert.equal(絞.点の期間で絞る(一覧, null), 一覧);
});

test('推移と矢所：途中交代のあとの射は、交代した人のもの', () => {
  const 一覧 = [
    引いた('甲', 日(2026, 4, 2), ['○', '○', '×', ''], {
      substitutions: { 2: '乙' },
      substitutionIds: { 2: 'm2' },
      arrowLocations: [{ x: 1 }, null, { x: 3 }, { x: 4 }],
    }),
  ];
  const 数 = (id) => 絞.推移を数える(一覧, id, 'day').map((点) => [点.hits, 点.shots]);
  assert.deepEqual([数('m1'), 数('m2')], [[[2, 2]], [[0, 1]]]);
  assert.deepEqual(絞.その人の矢所(一覧, 'm1'), [{ x: 1, mark: '○', shotIndex: 0 }]);
  // 4 射目は○×が無いので数えない
  assert.deepEqual(絞.その人の矢所(一覧, 'm2'), [{ x: 3, mark: '×', shotIndex: 2 }]);
});

test('順位：同じ的中率と射数は同じ順位。次の人は飛ばす。下限に足りない人は入れない', () => {
  const 人 = (id, rate, shots) => ({ id, rate, shots });
  const 並び = [人('a', 50, 20), 人('b', 75, 40), 人('c', 75, 40), 人('d', 100, 4), 人('e', 75, 30)].sort(
    絞.順位の順
  );
  const 割合で = 絞.順位に分ける(並び, { type: 'ratio', value: 0.5 });
  assert.deepEqual([割合で.最多, 割合で.下限], [40, 20]);
  assert.deepEqual(
    割合で.順位つき.map((一人) => [一人.id, 一人.displayRank]),
    [
      ['b', 1],
      ['c', 1],
      ['e', 3],
      ['a', 4],
    ]
  );
  assert.deepEqual(ids(割合で.入らない), ['d']);
  assert.equal(絞.順位に分ける(並び, { type: 'count', value: 4 }).順位つき[0].id, 'd');
  assert.deepEqual(絞.順位に分ける([], undefined), { 最多: 0, 下限: 0, 順位つき: [], 入らない: [] });
});
