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
function ブラウザを作る(遅れ, 行き先は頼んだとき = false) {
  const 並び = ['前の頁', '記録', '設定'].map((名) => ({ 名, 状態: { id: 名 } }));
  let いま = 2;
  const 聞き手 = [];
  let 列 = Promise.resolve();
  const 動く = (数) => {
    const 頼んだ所 = いま;
    列 = 列.then(async () => {
      await 休む(遅れ);
      const 先 = (行き先は頼んだとき ? 頼んだ所 : いま) + 数;
      if (先 < 0 || 先 >= 並び.length || 数 === 0) return;
      いま = 先;
      let 止めた = false;
      const 出来事 = { state: 並び[いま].状態, stopImmediatePropagation: () => (止めた = true) };
      for (const 聞く of 聞き手) if (!止めた) 聞く(出来事);
    });
  };
  return {
    history: {
      get state() {
        return 並び[いま].状態;
      },
      pushState(状態, _題, 道) {
        並び.splice(いま + 1, Infinity, { 名: 道 || 並び[いま].名, 状態 });
        いま++;
      },
      replaceState(状態, _題, 道) {
        並び[いま].状態 = 状態;
        if (道) 並び[いま].名 = 道;
      },
      go: (数) => 動く(数),
      back: () => 動く(-1),
    },
    location: {
      get pathname() {
        return 並び[いま].名;
      },
    },
    並びを見る: () => 並び.slice(0, いま + 1).map((x) => x.名 + (x.状態.__窓 ? '＋窓' : '')),
    addEventListener: (名, 聞く) => 名 === 'popstate' && 聞き手.push(聞く),
    見る: () => ({ 所: 並び[いま].名, 窓の履歴: !!並び[いま].状態.__窓 }),
  };
}

/** 窓を 1 つ開く手を返す。React の代わりに、効果（useEffect）をその場で動かす */
function 用意(遅れ = 20, 行き先は頼んだとき = false) {
  const 前のwindow = global.window;
  const window = ブラウザを作る(遅れ, 行き先は頼んだとき);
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
  const 開く = (閉じる = () => {}, 画面の中 = false) => {
    global.window = window;
    const から = 後始末.length;
    戻るで閉じる(true, 閉じる, 画面の中);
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

/** 戻るを 1 回押して、下の窓（記録詳細など）が閉じるか */
async function 戻るで下が閉じるか(手順) {
  const { window, 開く, 片付ける } = 用意(20);
  try {
    let 下が閉じた = false;
    // 本当に閉じる（閉じないと、断ったとみて 0.3 秒後に積み直し、次の検査の履歴に入る）
    const 下を閉じる = 開く(() => {
      下が閉じた = true;
      下を閉じる();
    });
    await 手順(開く);
    await 休む(700);
    assert.equal(下が閉じた, false, '戻るを押す前に閉じた');
    window.history.back();
    await 休む(100);
    return 下が閉じた;
  } finally {
    await 休む(100);
    片付ける();
  }
}

test('窓から次の窓を開いて閉じたあとも、戻る 1 回で下の画面が閉じる（記録の道具 → 記録の情報を変える）', async () => {
  const 閉じた = await 戻るで下が閉じるか(async (開く) => {
    const 道具を閉じる = 開く();
    await 休む(200);
    道具を閉じる();
    const 情報を閉じる = 開く();
    await 休む(200);
    情報を閉じる();
  });
  assert.equal(閉じた, true);
});

for (const 順 of ['確かめの窓が先', '下の窓が先'])
  test(`窓と確かめの窓を一緒に閉じたあとも、戻る 1 回で下の画面が閉じる（${順}）`, async () => {
    const 閉じた = await 戻るで下が閉じるか(async (開く) => {
      const 情報を閉じる = 開く();
      await 休む(200);
      const 確かめを閉じる = 開く();
      await 休む(200);
      const 並び = [確かめを閉じる, 情報を閉じる];
      if (順 === '下の窓が先') 並び.reverse();
      並び.forEach((する) => する());
    });
    assert.equal(閉じた, true);
  });

test('続けて開いた窓を戻るで閉じたときも、前の窓の履歴が残らない', async (t) => {
  const { window, 開く, 片付ける } = 用意(20);
  t.after(片付ける);
  const 前を閉じる = 開く();
  await 休む(200);
  前を閉じる();
  let 後が閉じた = null;
  const 後を閉じる = 開く(() => {
    後が閉じた = true;
    後を閉じる();
  });
  await 休む(200);
  window.history.back();
  await 休む(500);
  assert.equal(後が閉じた, true);
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: false });
});

// 2027-01-02：窓が自分の履歴を消している最中（ブラウザの戻るは少し遅れて動く）にほかのタブを押すと、積んだばかりの履歴から
// 引き戻されて位置が 1 つずれ、次にタブを押したときにアプリの外（前の頁・真っ白）へ出た
for (const 行き先は頼んだとき of [true, false])
  test(`窓が自分の履歴を消している最中にほかのタブへ移っても、履歴の位置がずれない（${行き先は頼んだとき ? '頼んだ所' : '動くときの所'}から戻るブラウザ）`, async (t) => {
    const { window, 開く, 片付ける } = 用意(40, 行き先は頼んだとき);
    t.after(片付ける);
    const 閉じる = 開く();
    閉じる();
    await 休む(65); // 窓が戻しはじめて、まだ終わっていないとき
    window.history.pushState({ id: '履歴' }, '', '履歴');
    await 休む(400);
    assert.deepEqual(window.見る(), { 所: '履歴', 窓の履歴: false });
    assert.equal(window.history.state.id, '履歴', 'react-navigation は state.id で今の位置を探す');
    window.history.go(-1);
    await 休む(200);
    assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: false }, '1 つ戻ると、窓を開いていた画面');
  });

test('窓が自分の履歴を消している最中に次の窓を開いても、戻るでその窓だけが閉じる', async (t) => {
  const { window, 開く, 片付ける } = 用意(40, true);
  t.after(片付ける);
  const 閉じる = 開く();
  閉じる();
  await 休む(65);
  let 閉じた = 0;
  const 次を閉じる = 開く(() => (閉じた++, 次を閉じる()));
  await 休む(300);
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: true });
  window.history.back();
  await 休む(150);
  assert.equal(閉じた, 1);
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: false });
});

// 2027-01-02：重なった窓の上だけを戻るで閉じると、react-navigation がその出来事を受けて履歴を書き替え（自分の id だけにする）、
// 下の窓の印が消えた。次の戻るで下の窓が閉じず、その次で窓が開いたままタブが替わった（履歴の記録詳細 → 記録の道具 → 戻る 2 回）
test('重なった窓は、戻る 1 回ごとに上から 1 つずつ閉じる（react-navigation が履歴を書き替えても）', async (t) => {
  const { window, 開く, 片付ける } = 用意(5);
  t.after(片付ける);
  let 渡った = 0;
  window.addEventListener('popstate', (出来事) => {
    渡った++;
    window.history.replaceState({ id: 出来事.state.id }, '');
  });
  const 閉じた = [];
  let 下を閉じる, 上を閉じる;
  下を閉じる = 開く(() => (閉じた.push('下'), 下を閉じる()));
  上を閉じる = 開く(() => (閉じた.push('上'), 上を閉じる()));
  window.history.back();
  await 休む(150);
  assert.deepEqual(閉じた, ['上']);
  window.history.back();
  await 休む(150);
  assert.deepEqual(閉じた, ['上', '下']);
  assert.deepEqual(window.見る(), { 所: '設定', 窓の履歴: false });
  assert.equal(渡った, 0, '窓を閉じただけで、画面の場所は変わっていない');
  // 窓が無くなったあとの戻るは、今までどおり react-navigation が受ける
  window.history.back();
  await 休む(150);
  assert.equal(渡った, 1);
  assert.equal(window.見る().所, '記録');
});

// 2027-01-02：記録詳細（履歴）や設定の中の画面を開いたままほかのタブへ移ると、移動の履歴が窓の履歴を上書きし、
// 下に元のタブの履歴が余った。そのあと記録へ移ると、画面は記録なのに住所が /history のまま残った
test('中の画面を開いたままタブを移っても、履歴は余らない', async (t) => {
  const { window, 開く, 片付ける } = 用意(5);
  t.after(片付ける);
  開く(() => {}, true);
  window.history.replaceState({ id: '分析' }, '', '分析');
  await 休む(100);
  assert.deepEqual(window.並びを見る(), ['前の頁', '記録', '分析']);
});

test('中の画面を開いたまま移ったタブから元のタブへ帰ると、戻るでまたその画面を閉じる', async (t) => {
  const { window, 開く, 片付ける } = 用意(5);
  t.after(片付ける);
  let 閉じた = 0;
  const 閉じる = 開く(() => (閉じた++, 閉じる()), true);
  window.history.replaceState({ id: '分析' }, '', '分析');
  await 休む(100);
  window.history.replaceState({ id: '設定2' }, '', '設定');
  await 休む(100);
  assert.deepEqual(window.並びを見る(), ['前の頁', '記録', '設定', '設定＋窓']);
  window.history.back();
  await 休む(100);
  assert.equal(閉じた, 1);
  assert.deepEqual(window.並びを見る(), ['前の頁', '記録', '設定']);
});

test('同じ住所のまま履歴が書き替わっても、窓の印は残る', async (t) => {
  const { window, 開く, 片付ける } = 用意(5);
  t.after(片付ける);
  const 閉じる = 開く();
  window.history.replaceState({ id: '設定' }, '', '設定');
  閉じる();
  await 休む(150);
  assert.deepEqual(window.並びを見る(), ['前の頁', '記録', '設定']);
});
