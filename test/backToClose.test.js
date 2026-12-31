'use strict';

/**
 * 窓を閉じるときの「戻る」（src/backToClose.js）。
 *
 * 窓は履歴を 1 つ積み、戻る以外で閉じたら自分で戻して消す。タブの移動（react-navigation の history.go）と重なると
 * 1 つ余分に戻り、アプリを開く前の頁へ出てしまう。ブラウザの戻るは少し遅れて動くので、その遅れごと作って確かめる。
 */
require('./helpers/quietStdout.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');

const 休む = (ms) => new Promise((次へ) => setTimeout(次へ, ms));

/** 履歴のあるブラウザの代わり。戻るは 遅れ ミリ秒あとに、頼まれた順に 1 つずつ動く */
function ブラウザを作る(遅れ) {
  const 並び = ['前の頁', '記録', '設定'].map((名) => ({ 名, 状態: { id: 名 } }));
  let いま = 2;
  const 聞き手 = [];
  let 列 = Promise.resolve();
  const 動く = (数) => {
    列 = 列.then(async () => {
      await 休む(遅れ);
      const 先 = いま + 数;
      if (先 < 0 || 先 >= 並び.length || 数 === 0) return;
      いま = 先;
      const 出来事 = { state: 並び[いま].状態, stopImmediatePropagation() {} };
      for (const 聞く of 聞き手) 聞く(出来事);
    });
  };
  return {
    history: {
      get state() {
        return 並び[いま].状態;
      },
      pushState(状態) {
        並び.splice(いま + 1, Infinity, { 名: 並び[いま].名, 状態 });
        いま++;
      },
      replaceState(状態) {
        並び[いま].状態 = 状態;
      },
      go: (数) => 動く(数),
      back: () => 動く(-1),
    },
    addEventListener: (名, 聞く) => 名 === 'popstate' && 聞き手.push(聞く),
    見る: () => ({ 所: 並び[いま].名, 窓の履歴: !!並び[いま].状態.__窓 }),
  };
}

/** 窓を 1 つ開く手を返す。React の代わりに、効果（useEffect）をその場で動かす */
function 用意(遅れ = 20) {
  const 前のwindow = global.window;
  const window = ブラウザを作る(遅れ);
  global.window = window;
  const 後始末 = [];
  const 部品 = require.resolve('react');
  const 前のReact = require.cache[部品];
  require.cache[部品] = {
    id: 部品,
    filename: 部品,
    loaded: true,
    exports: { useRef: (current) => ({ current }), useEffect: (する) => 後始末.push(する()) },
  };
  const 道 = require.resolve('../src/backToClose');
  delete require.cache[道];
  const { 戻るで閉じる } = require('../src/backToClose');
  delete require.cache[道];
  if (前のReact) require.cache[部品] = 前のReact;
  else delete require.cache[部品];
  global.window = 前のwindow;
  /** 窓を開く。返り値を呼ぶと閉じる（×や保存など、戻る以外で） */
  const 開く = (閉じる = () => {}) => {
    global.window = window;
    const から = 後始末.length;
    戻るで閉じる(true, 閉じる);
    const 自分の = 後始末.slice(から);
    return () => 自分の.forEach((する) => する && する());
  };
  return { window, 開く, 片付ける: () => (global.window = 前のwindow) };
}

test('窓を閉じると、積んだ履歴を自分で消す', async (t) => {
  const { window, 開く, 片付ける } = 用意();
  t.after(片付ける);
  const 閉じる = 開く();
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: true });
  閉じる();
  // 決まった時間（120 ミリ秒）だけ待つと、PC が混んでいるときに間に合わず落ちた（12/31）
  for (let 回 = 0; 回 < 60 && window.見る().窓の履歴; 回++) await 休む(50);
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: false });
});

test('窓を閉じるのと、タブを前へ戻すのが重なっても、アプリの外へは出ない（タブが先）', async (t) => {
  const { window, 開く, 片付ける } = 用意(40);
  t.after(片付ける);
  const 閉じる = 開く();
  閉じる();
  await 休む(30); // 窓が自分の履歴を消すのは 50 ミリ秒あと。その直前に、記録タブへ戻る
  window.history.go(-1);
  await 休む(300);
  assert.equal(window.見る().所, '記録');
});

test('窓を閉じるのと、タブを前へ戻すのが重なっても、アプリの外へは出ない（窓が先）', async (t) => {
  const { window, 開く, 片付ける } = 用意(40);
  t.after(片付ける);
  const 閉じる = 開く();
  閉じる();
  await 休む(65); // 窓が戻しはじめて、まだ終わっていないとき
  window.history.go(-1);
  await 休む(300);
  assert.equal(window.見る().所, '記録');
});

test('2 つの窓が重なっていても同じ', async (t) => {
  const { window, 開く, 片付ける } = 用意(40);
  t.after(片付ける);
  const 下を閉じる = 開く();
  const 上を閉じる = 開く();
  上を閉じる();
  下を閉じる();
  await 休む(30);
  window.history.go(-1);
  await 休む(300);
  assert.equal(window.見る().所, '記録');
});

test('タブの戻りが空振りしたとき（戻れる履歴が無い）は、あとから窓の履歴を消す', async (t) => {
  const { window, 開く, 片付ける } = 用意();
  t.after(片付ける);
  const 閉じる = 開く();
  閉じる();
  await 休む(30);
  window.history.go(-9);
  await 休む(300);
  assert.equal(window.見る().窓の履歴, true, 'まだ待っている');
  await 休む(1500);
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: false });
});
