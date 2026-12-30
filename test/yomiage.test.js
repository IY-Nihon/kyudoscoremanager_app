'use strict';
/** 読み上げとキーボードのための決まりと文（src/yomiage.js・2026-12-31） */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const 読 = require('../src/yomiage');
const 押す = () => {};

test('押す所：役割が無ければボタン、あればそのまま', () => {
  assert.deepEqual(読.押す所の足し物({ onPress: 押す, children: 'あ' }), { role: 'button' });
  assert.equal(読.押す所の足し物({ onPress: 押す, children: 'あ', role: 'link' }), null);
  assert.equal(読.押す所の足し物({ onPress: 押す, children: 'あ', role: 'tab' }).role, undefined);
});

test('押す所：窓の後ろの幕（中身も名前も無い）は、読み上げとキーボードから外す', () => {
  assert.deepEqual(読.押す所の足し物({ onPress: 押す }), { 'aria-hidden': true, tabIndex: -1 });
  assert.deepEqual(読.押す所の足し物({ onPress: 押す, accessibilityLabel: '閉じる' }), { role: 'button' });
  assert.deepEqual(読.押す所の足し物({ onPress: 押す, accessible: false }), {
    'aria-hidden': true,
    tabIndex: -1,
  });
  assert.equal(読.押す所の足し物({ onPress: 押す, accessible: false, children: 'あ' }), null);
});

test('押す所：状態は aria- に写す。明示してあればそちら。ボタンの「選んでいる」は aria-pressed', () => {
  const 足す = (足し) => 読.押す所の足し物({ onPress: 押す, children: 'あ', ...足し });
  assert.deepEqual(足す({ accessibilityRole: 'button', accessibilityState: { expanded: false } }), {
    'aria-expanded': false,
  });
  assert.deepEqual(足す({ accessibilityState: { selected: true } }), {
    role: 'button',
    'aria-pressed': true,
  });
  assert.equal(足す({ role: 'tab', accessibilityState: { selected: true } })['aria-selected'], true);
  assert.ok(
    !('aria-checked' in 足す({ role: 'radio', 'aria-checked': true, accessibilityState: { checked: true } }))
  );
});

test('入力の誤り：あるときだけ結ぶ', () => {
  assert.equal(読.誤りの結び付け('a', null), null);
  assert.deepEqual(読.誤りの結び付け('a', '入力してください'), {
    'aria-invalid': true,
    'aria-describedby': 'a',
  });
});

test('グラフ：少なければ全部、多ければ最初・最後・最高・最低', () => {
  assert.equal(
    読.推移を言葉に('的中率', [
      {
        点たち: [
          { 名: '4月', 値: 50 },
          { 名: '5月', 値: 62.55 },
        ],
      },
    ]),
    '的中率。4月 50%、5月 62.6%'
  );
  const 多い = Array.from({ length: 20 }, (_, i) => ({ 名: `${i}日`, 値: i === 7 ? 99 : i === 3 ? 1 : 50 }));
  assert.equal(読.並びを言葉に(多い, '%'), '20件、最初 0日 50%、最後 19日 50%、最高 7日 99%、最低 3日 1%');
  assert.equal(読.並びを言葉に([{ 名: 'あ', 値: null }], '%'), '記録はありません');
});

test('AI チャットの図：棒・折れ線・区切り・知らない形', () => {
  assert.equal(読.図を言葉に({ 題: '学年別', 単位: '%', 並び: [{ 名: '1年', 値: 40 }] }), '学年別。1年 40%');
  assert.equal(
    読.図を言葉に({
      題: '推移',
      単位: '%',
      系列: [
        { 名: '甲', 点: [{ x: '4月', y: 50 }] },
        { 名: '乙', 点: [{ x: '4月', y: null }] },
      ],
    }),
    '推移。甲：4月 50%。乙：記録はありません'
  );
  assert.equal(読.図を言葉に({ 題: '矢所' }), '矢所');
});

test('矢所：中心から見た場所', () => {
  assert.equal(読.矢所を言葉に({ x: 0, y: 0 }), '中心、的の内側');
  assert.equal(読.矢所を言葉に({ x: 0.5, y: -0.2 }), '中心から右に50%、上に20%、的の内側');
  assert.equal(読.矢所を言葉に({ x: -1, y: 0.9 }), '中心から左に100%、下に90%、的の外側');
  assert.equal(読.矢所を言葉に(null), '');
});

test('押せる字：役割が無ければリンク。Enter で動き、外の押す所へは伝えない。Space はボタンだけ', () => {
  assert.equal(読.押せる字の足し物({ children: 'あ' }), null);
  let 数 = 0;
  const 鍵 = (key, 足し) => ({
    key,
    preventDefault: () => {},
    stopPropagation: () => (止めた += 1),
    ...足し,
  });
  let 止めた = 0;
  const リンク = 読.押せる字の足し物({ onPress: () => (数 += 1) });
  assert.equal(リンク.role, 'link');
  assert.equal(リンク.tabIndex, 0);
  リンク.onKeyDown(鍵('Enter'));
  リンク.onKeyDown(鍵(' '));
  リンク.onKeyDown(鍵('Enter', { repeat: true }));
  assert.deepEqual([数, 止めた], [1, 1]);
  const ボタン = 読.押せる字の足し物({ onPress: () => (数 += 1), accessibilityRole: 'button' });
  ボタン.onKeyDown(鍵(' '));
  assert.equal(数, 2);
});

test('チェック・選択肢・タブは Space で押せる。中のリンクで押した Space と、押せないときは受けない', () => {
  let 数 = 0;
  const 鍵 = (足し) => ({
    key: ' ',
    target: 1,
    currentTarget: 1,
    preventDefault() {},
    stopPropagation() {},
    ...足し,
  });
  const 作る = (足し) =>
    読.押す所の足し物({ onPress: () => (数 += 1), children: 'あ', role: 'checkbox', ...足し });
  作る().onKeyDown(鍵());
  作る().onKeyDown(鍵({ target: 2 }));
  作る().onKeyDown(鍵({ repeat: true }));
  作る().onKeyDown(鍵({ key: 'Enter' })); // Enter は React Native Web が受ける
  assert.equal(数, 1);
  assert.equal(作る({ disabled: true }), null);
  assert.equal(読.押す所の足し物({ onPress: 押す, children: 'あ' }).onKeyDown, undefined);
});

test('的の読み：矢印キーの無い指の画面では、2回たたいたときのことを言う', () => {
  const { 的の読み } = require('../src/yomiage');
  assert.strictEqual(
    的の読み('○', null, false),
    '的。矢印キーで点を動かし、Enter で置きます。まだ置いていません'
  );
  assert.strictEqual(的の読み('○', null, true), '的。2回たたくと真ん中に置きます。まだ置いていません');
  assert.strictEqual(
    的の読み('×', null, true),
    '的。置かないときは、そのまま完了を押せます。まだ置いていません'
  );
  assert.match(的の読み('○', { x: 0, y: -0.5 }, true), /^的。2回たたくと真ん中に置きます。中心から上に/);
});
