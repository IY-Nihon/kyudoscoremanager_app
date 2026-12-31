/**
 * 立ちの中の「どこからどこまでが、どのチームか」（src/teamGrouping.js）。
 *
 * リーグで大学名を出すための仕組み。区切り（間隔）にチーム名を付けると、
 * そこから右がそのチームになる。射手を一人ずつ設定しなくてよい。
 *
 * 見たいのは3つ。
 *   ・区切りより右に、まとめて付くこと（手間が減る肝）
 *   ・名前の付いていない区切り（ただの間隔）は、持ち主を変えないこと
 *   ・同じ名前なら、いつでも同じ色になること
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  チームを割り当てる,
  チームの色,
  区切りのチーム名,
  出てくるチーム,
  チームの色たち,
} = require('../src/teamGrouping');

const 人 = (id) => ({ id, name: id, isSeparator: !1 });
const 区切り = (id, teamName) => ({ id, name: '---', isSeparator: !0, teamName });
const 計 = (id) => ({ id, isTotalCalculator: !0 });

test('区切りより右が、まとめてそのチームになる', () => {
  const 並び = [人('a'), 人('b'), 区切り('s1', '◯◯大学'), 人('c'), 人('d')];
  const r = チームを割り当てる(並び);
  // 区切りより左は自団体（名前なし）
  assert.equal(r[0].チーム, null);
  assert.equal(r[1].チーム, null);
  // 区切り自身はチームに属さない
  assert.equal(r[2].チーム, null);
  // 区切りより右は、2人ともまとめて付く
  assert.equal(r[3].チーム, '◯◯大学');
  assert.equal(r[4].チーム, '◯◯大学');
});

test('チームが3つ以上でも、区切りごとに切り替わる', () => {
  const 並び = [人('a'), 区切り('s1', 'A大'), 人('b'), 人('c'), 区切り('s2', 'B大'), 人('d')];
  const r = チームを割り当てる(並び);
  assert.equal(r[0].チーム, null, '最初は自団体');
  assert.equal(r[2].チーム, 'A大');
  assert.equal(r[3].チーム, 'A大');
  assert.equal(r[5].チーム, 'B大');
});

test('名前の付いていない区切りは、持ち主を変えない', () => {
  // 「間隔」をただの隙間として使っている今までの立ちが、
  // この仕組みを入れたせいで勝手にチーム分けされては困る
  const 並び = [人('a'), 区切り('s1'), 人('b'), 区切り('s2', '---'), 人('c')];
  const r = チームを割り当てる(並び);
  assert.equal(r[0].チーム, null);
  assert.equal(r[2].チーム, null, 'ただの間隔で持ち主が変わってはいけない');
  assert.equal(r[4].チーム, null, "'---' もチーム名とは見なさない");
});

test('名前なしの区切りをはさんでも、前のチームが続く', () => {
  const 並び = [区切り('s1', 'A大'), 人('a'), 区切り('s2'), 人('b')];
  const r = チームを割り当てる(並び);
  assert.equal(r[1].チーム, 'A大');
  assert.equal(r[3].チーム, 'A大', 'ただの間隔で切れてはいけない');
});

test('合計の列は、どのチームにも属さない', () => {
  const 並び = [区切り('s1', 'A大'), 人('a'), 計('t')];
  const r = チームを割り当てる(並び);
  assert.equal(r[2].チーム, null);
});

test('同じ名前なら、いつでも同じ色になる', () => {
  // 並び順や登録順で色が入れ替わると「昨日は赤、今日は青」になる
  const 一回目 = チームの色('◯◯大学');
  const 二回目 = チームの色('◯◯大学');
  assert.equal(一回目, 二回目);
  assert.ok(チームの色たち.includes(一回目), '決めてある色の中から選ばれる');
  // 前後の空白は同じものとして扱う
  assert.equal(チームの色(' ◯◯大学 '), 一回目);
});

test('名前が無ければ色も無い', () => {
  assert.equal(チームの色(''), null);
  assert.equal(チームの色('   '), null);
  assert.equal(チームの色(null), null);
  assert.equal(チームの色(undefined), null);
});

test('区切りのチーム名：ただの間隔とチーム名を見分ける', () => {
  assert.equal(区切りのチーム名(区切り('s', 'A大')), 'A大');
  assert.equal(区切りのチーム名(区切り('s', '---')), null);
  assert.equal(区切りのチーム名(区切り('s', '  ')), null);
  assert.equal(区切りのチーム名(区切り('s')), null);
  assert.equal(区切りのチーム名(人('a')), null, '区切りでないものは対象外');
  assert.equal(区切りのチーム名(null), null);
});

test('出てくるチームを、出た順に並べる', () => {
  const 並び = [人('a'), 区切り('s1', 'B大'), 人('b'), 区切り('s2', 'A大'), 人('c'), 区切り('s3', 'B大')];
  // 出た順。同じ名前は1つだけ
  assert.deepEqual(出てくるチーム(並び), ['B大', 'A大']);
});

test('空でも壊れない', () => {
  assert.deepEqual(チームを割り当てる([]), []);
  assert.deepEqual(チームを割り当てる(null), []);
  assert.deepEqual(出てくるチーム(null), []);
  const r = チームを割り当てる([null]);
  assert.equal(r[0].チーム, null);
});

// ── チーム名が消えないことを見張る ──────────────────
//
// 射手は保存・読み込み・ライブ送信のたびに作り直される。その作り直しで
// teamName を書き忘れると、色分けが「使っているうちに消える」壊れ方をする。
// 走らせても気づきにくいので、ファイルを読んで確かめる。
test('射手を作り直す所が、teamName を落とさない', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  // ライブへ送る形は syncRules.js へ移した（受け取りの突き合わせと同じ形で見比べるため）
  // 店は 2026-10-05 に幾つかのファイルに分けた。店ぜんぶの字と syncRules.js を読む
  const 店 = [
    require('./helpers/storeSource').店の字(),
    fs.readFileSync(path.join(__dirname, '..', 'src', 'syncRules.js'), 'utf8'),
  ].join('\n');

  // 作り直しの型は isSeparator を必ず持つ。その一帯に teamName があるか見る
  const place = [];
  // 射手.isSeparator === true か 射手.isSeparator || false の形（2026-10-24 に逆さの比べを直した）
  const re = /isSeparator:\s*[^\s.]+\.isSeparator (?:=== true|\|\| false)/g;
  let m;
  while ((m = re.exec(店)) !== null) place.push(m.index);
  assert.ok(place.length >= 2, '射手を作り直している所が見つかりません');

  for (const i of place) {
    const 節 = 店.slice(i, i + 700);
    assert.ok(
      /teamName/.test(節),
      '射手を作り直す所で teamName を写していません（読み直すと色分けが消える）'
    );
  }
});

test('区切りにチーム名を付ける：取り消しで戻り、見るだけのライブ中は付かない', () => {
  const { ストアを用意する } = require('./helpers/storeHarness');
  const { store } = ストアを用意する();
  store.setState({
    archers: [
      { id: 'a', marks: ['○', '○'] },
      { id: 's1', name: '---', marks: [], isSeparator: true },
      { id: 'b', marks: ['○', '○'] },
    ],
    shotsPerRound: 2,
    historyStack: [],
    redoStack: [],
    isLiveActive: false,
  });
  const 区切りを見る = () => store.getState().archers.find((列) => 列.id === 's1');
  store.getState().setSeparatorTeam('s1', '  A大  ');
  assert.strictEqual(区切りを見る().teamName, 'A大');
  assert.strictEqual(区切りを見る().name, 'A大', '名前の付いた区切りは見出しになる');
  // 取り消しできるよう、履歴に積む
  store.getState().undo();
  assert.strictEqual(区切りを見る().teamName, undefined, '取り消しで外れる');
  assert.strictEqual(区切りを見る().name, '---');
  // 見るだけのライブ中は書き換えない
  store.setState({ isLiveActive: true, ライブは見るだけ: true, liveSessionName: null });
  store.getState().setSeparatorTeam('s1', 'B大');
  assert.strictEqual(区切りを見る().teamName, undefined, '見るだけのライブ中に書き換えられてはいけない');
});

// ── 合計の数え方 ──────────────────────────────
const { 合計を数える } = require('../src/teamGrouping');
const 中り = (id, n) => ({ id, marks: Array(n).fill('○'), isSeparator: !1 });
const 合計列 = (id, またぐ) => ({ id, isTotalCalculator: !0, またぐ合計: !!またぐ });

test('計：区切りに当たると止まる（1立ぶん）', () => {
  const 並び = [中り('a', 3), 区切り('s'), 中り('b', 2), 合計列('t')];
  assert.equal(合計を数える(並び, 3), 2, '区切りより手前は数えない');
});

test('総計：間隔では止まる（またがない）', () => {
  // 間隔は立ちの切れ目そのもの。越えて足すと別々の記録が混ざるので、
  // 総計でも越えない（2026-09-08 にそう決め直した）
  const 並び = [中り('a', 3), 区切り('s'), 中り('b', 2), 合計列('t', !0)];
  assert.equal(合計を数える(並び, 3), 2, '間隔より手前は数えない');
});

test('総計：間隔が複数あっても、いちばん近い間隔で止まる', () => {
  const 並び = [中り('a', 1), 区切り('s1'), 中り('b', 2), 区切り('s2'), 中り('c', 3), 合計列('t', !0)];
  assert.equal(合計を数える(並び, 5), 3);
});

test('計：別の合計に当たったら止まる（1立ぶん）', () => {
  const 並び = [中り('a', 2), 合計列('t1'), 中り('b', 3), 合計列('t2')];
  assert.equal(合計を数える(並び, 3), 3, '手前の合計より先は数えない');
});

test('総計：手前の計は飛び越えて数える', () => {
  // 立ちごとに「計」を置き、その並びの端に「総計」を置く使い方。
  // 計で止めていたころは、総計がいつも0になっていた。
  // 足しているのは射手のマスだけなので、飛び越えても二重にはならない
  const 並び = [中り('a', 2), 合計列('t1'), 中り('b', 3), 合計列('t2', !0)];
  assert.equal(合計を数える(並び, 3), 5, '手前の立ちも合わせて数える');
});

test('総計：立ちごとの計が2つあっても、間隔が無ければ全部を数える', () => {
  // 画面でいうと 〔総計〕〔計15〕射手4人〔計12〕射手4人 の並び
  const 並び = [
    中り('a1', 2),
    中り('a2', 3),
    中り('a3', 3),
    中り('a4', 4),
    合計列('計1'),
    中り('b1', 3),
    中り('b2', 4),
    中り('b3', 4),
    中り('b4', 4),
    合計列('計2'),
    合計列('総', !0),
  ];
  assert.equal(合計を数える(並び, 4), 12, '手前の立ちの計');
  assert.equal(合計を数える(並び, 9), 15, '後ろの立ちの計');
  assert.equal(合計を数える(並び, 10), 27, '総計は両方を合わせる');
});

test('総計：間隔を入れると、そこが総計の切れ目になる', () => {
  // 〔総計〕〔計15〕射手4人 ‖間隔‖ 〔計12〕射手4人
  // 間隔より手前（画面では右）は、総計に入らない
  const 並び = [
    中り('a1', 2),
    中り('a2', 3),
    中り('a3', 3),
    中り('a4', 4),
    合計列('計1'),
    区切り('間'),
    中り('b1', 3),
    中り('b2', 4),
    中り('b3', 4),
    中り('b4', 4),
    合計列('計2'),
    合計列('総', !0),
  ];
  assert.equal(合計を数える(並び, 4), 12, '間隔の手前側の計');
  assert.equal(合計を数える(並び, 10), 15, '間隔の奥側の計');
  assert.equal(合計を数える(並び, 11), 15, '総計は間隔で止まる（12は入らない）');
});

test('合計の列でなければ0', () => {
  const 並び = [中り('a', 2), 中り('b', 3)];
  assert.equal(合計を数える(並び, 1), 0);
  assert.equal(合計を数える([], 0), 0);
  assert.equal(合計を数える(null, 0), 0);
});

test('○以外は数えない', () => {
  const 並び = [{ id: 'a', marks: ['○', '×', '', '○'] }, 合計列('t')];
  assert.equal(合計を数える(並び, 1), 2);
});

// ── 間隔の受け持ち（鍵のため）──────────────────────
// 鍵ボタンは間隔と計の列に付いていて、押すと手前の射手をまとめて閉じる。
// 受け持ちを合計の列だけに絞ってしまい、間隔の自動の鍵がかからなく
// なったことがある（2026-09-08）。ここで押さえる。
const { 合計が受け持つ射手 } = require('../src/teamGrouping');

test('間隔も受け持ちを持つ（鍵がかかる相手）', () => {
  const 並び = [中り('a', 1), 中り('b', 2), 区切り('s'), 中り('c', 3)];
  const 受け持ち = 合計が受け持つ射手(並び, 2);
  assert.equal(受け持ち.length, 2, '間隔が手前の2人を受け持つ');
  assert.deepEqual(
    受け持ち.map((x) => x.id),
    ['b', 'a']
  );
});

test('間隔の受け持ちは、手前の計で止まる（ふつうの計と同じ）', () => {
  const 並び = [中り('a', 1), 合計列('t'), 中り('b', 2), 区切り('s')];
  assert.deepEqual(
    合計が受け持つ射手(並び, 3).map((x) => x.id),
    ['b'],
    '計より先は受け持たない'
  );
});

test('間隔でも合計でもない列は、受け持ちを持たない', () => {
  const 並び = [中り('a', 1), 中り('b', 2)];
  assert.deepEqual(合計が受け持つ射手(並び, 1), []);
});

test('間隔は数を出さない（鍵のための受け持ちだけ）', () => {
  const 並び = [中り('a', 3), 区切り('s')];
  assert.equal(合計を数える(並び, 1), 0);
});

test('縦の表の下の欄に出す区切りのチーム名は、欄の高さに入るだけ行を使う', () => {
  const { 区切りの名の字 } = require('../src/teamGrouping');
  const 寸法 = { footerHeight: 95 };
  // 等倍：11px の字で 6 行（3 行に決め打ちしていたときは「〇〇大学工科」が「〇〇大.」に切れた）
  const 等倍 = 区切りの名の字(1, 寸法);
  assert.strictEqual(等倍.fontSize, 11);
  assert.ok(等倍.numberOfLines >= 6, `等倍で ${等倍.numberOfLines} 行`);
  assert.ok(等倍.lineHeight * 等倍.numberOfLines <= 95, '欄の高さからはみ出す');
  // 75%：字も欄も縮むので行数はほぼ同じ
  const 小 = 区切りの名の字(0.75, 寸法);
  assert.ok(小.numberOfLines >= 5, `75% で ${小.numberOfLines} 行`);
  assert.ok(小.lineHeight * 小.numberOfLines <= 95 * 0.75, '欄の高さからはみ出す');
  // どんな倍率でも 3 行は切らない。倍率や寸法が無くても落ちない
  assert.ok(区切りの名の字(3, 寸法).numberOfLines >= 3);
  assert.ok(区切りの名の字(undefined, undefined).numberOfLines >= 3);
});

test('射位を割り振る：区切りごとに大前から数え直し、計は数えない', () => {
  const { 射位を割り振る } = require('../src/teamGrouping');
  const 並び = [
    { id: 'a' },
    { id: 'b' },
    { id: 't', isTotalCalculator: true },
    { id: 's', isSeparator: true, teamName: '---' },
    { id: 'c' },
    { id: 'd' },
    { id: 'e' },
    { id: 's2', isSeparator: true },
    { id: 'f' },
  ];
  assert.deepStrictEqual(射位を割り振る(並び), [
    { 番: 0, 人数: 2 },
    { 番: 1, 人数: 2 },
    null,
    null,
    { 番: 0, 人数: 3 },
    { 番: 1, 人数: 3 },
    { 番: 2, 人数: 3 },
    null,
    { 番: 0, 人数: 1 },
  ]);
  assert.deepStrictEqual(射位を割り振る(null), []);
});

test('射位を割り振る：立ごとの計でも数え直す（大前…落 [計] 大前…落 [計] [総計]）', () => {
  const { 射位を割り振る } = require('../src/teamGrouping');
  const 人 = (id) => ({ id });
  const 計 = (id) => ({ id, isTotalCalculator: true });
  const 並び = [
    人('a'),
    人('b'),
    人('c'),
    人('d'),
    計('t1'),
    人('e'),
    人('f'),
    人('g'),
    人('h'),
    人('i'),
    計('t2'),
    { id: 'all', isTotalCalculator: true, またぐ合計: true },
  ];
  assert.deepStrictEqual(射位を割り振る(並び), [
    { 番: 0, 人数: 4 },
    { 番: 1, 人数: 4 },
    { 番: 2, 人数: 4 },
    { 番: 3, 人数: 4 },
    null,
    { 番: 0, 人数: 5 },
    { 番: 1, 人数: 5 },
    { 番: 2, 人数: 5 },
    { 番: 3, 人数: 5 },
    { 番: 4, 人数: 5 },
    null,
    null,
  ]);
});
