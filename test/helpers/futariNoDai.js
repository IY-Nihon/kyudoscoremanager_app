/**
 * 2 台の端末で同じ団体を使う台（端末ごとに電波・控え・送り待ちを持つ偽の Firestore は futariKumo.js）。
 * test/futariDoki.test.js と test/futariRansu.test.js が使う
 */
'use strict';

const { mock } = require('node:test');
const { サーバーを作る, 端末を作る } = require('./futariKumo');
const { ストアを用意する } = require('./storeHarness');
const Module = require('module');
const path = require('path');
const SRC = path.resolve(__dirname, '../../src') + path.sep;

/**
 * src の部品を、端末ごとに別々に読み込む。storeHarness は店のファイルだけを読み直すので、2 台目を開くと、1 台目が動きながら
 * 読み込む部品（関数の中の require）は 2 台目のものになり、1 台目で直したことが 2 台目の店に入っていた（2027-01-01）
 */
const 部品の表 = new WeakMap(); // 読み込んだ部品 → その端末の表（場所 → 部品）
let 開いている表 = null;
// @ts-ignore
const 元の読み込み = Module._load;
// @ts-ignore
Module._load = function (要求, 親, ...残り) {
  const 表 = (親 && 部品の表.get(親)) || 開いている表;
  if (!表) return 元の読み込み.call(this, 要求, 親, ...残り);
  // @ts-ignore
  const 場所 = Module._resolveFilename(要求, 親, ...残り);
  if (表.has(場所)) return 表.get(場所).exports;
  // 偽物（親の無い部品）は、storeHarness が置いたものをそのまま使う
  if (!場所.startsWith(SRC) || !/\.js$/.test(場所) || (require.cache[場所] && 偽物か(場所)))
    return 元の読み込み.call(this, 要求, 親, ...残り);
  const 部品 = new Module(場所, 親);
  表.set(場所, 部品);
  部品の表.set(部品, 表);
  // @ts-ignore
  部品.load(場所);
  return 部品.exports;
};
const 偽物か = (場所) => 場所.includes('__偽物__') || /[\\/]src[\\/](db|alertBridge)\.js$/.test(場所);
function 端末の店を用意する(口, ライブ) {
  開いている表 = new Map();
  try {
    const 出 = ストアを用意する(口, ライブ);
    for (const [場所, 部品] of Object.entries(require.cache)) if (偽物か(場所)) 開いている表.set(場所, 部品);
    出.部品 = 開いている表;
    return 出;
  } finally {
    開いている表 = null;
  }
}
require('./jibunNoNiseChukei').置く();

const 団体 = '100001';
const 始まり = new Date(2026, 11, 20, 10).getTime();

const 種乱 = (種) => {
  let s = (種 * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const 息 = async (回) => {
  for (let i = 0; i < 回; i++) await new Promise((済んだ) => setImmediate(済んだ));
};
const 進める = async (ミリ秒) => {
  for (let 残り = ミリ秒; 残り > 0; 残り -= 20) {
    mock.timers.tick(Math.min(20, 残り));
    await 息(3);
  }
};

const 初めの記録 = (id, 題, 日) => ({
  id,
  title: 題,
  date: 日.getTime(),
  shotCount: 4,
  tags: [],
  attendance: {},
  archerNames: ['人1'],
  syncStatus: '同期済み',
  archers: [
    { id: 'a-' + id, memberId: 'm1', name: '人1', gender: '男子', grade: 1, marks: ['○', '×', '', ''] },
  ],
  lastModified: { __サーバー日時: true },
});

/**
 * 2 台が開いて落ち着いた所から始める。記録は「古い」（見張りの窓＝直近 30 日の外）と「近い」の 2 件、メンバーは 3 人
 */
async function 二台(種 = 1) {
  const 乱 = 種乱(種);
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 始まり });
  const サーバー = サーバーを作る();
  const 置く = (道, id, 値) => サーバー.届く([{ 種類: 'set', 道, id, 値 }]);
  ['m1', 'm2', 'm3'].forEach((id, 番) =>
    置く(`groups/${団体}/members`, id, {
      id,
      name: '人' + (番 + 1),
      gender: '男子',
      grade: 番 + 1,
      equipments: [],
      syncStatus: '同期済み',
      lastModified: { __サーバー日時: true },
    })
  );
  置く(`groups/${団体}/config`, 'app_settings', {
    groupType: 'univ4',
    promotionCheck: false,
    autoPromotionEnabled: false,
    useTerm: false,
    lastPromotionYear: 2026,
  });
  置く('groups', 団体, { groupName: '検査' });
  置く(`groups/${団体}/sessions`, '古い', 初めの記録('古い', '古い記録', new Date(2026, 5, 1)));
  置く(`groups/${団体}/sessions`, '近い', 初めの記録('近い', '近い記録', new Date(2026, 11, 18)));

  const 機 = [];
  const 開く = async (番) => {
    const 前 = 機[番];
    const 口 = 前 ? 前.口 : 端末を作る(サーバー, 乱);
    const 出 = 端末の店を用意する(口);
    if (前) {
      for (const [鍵, 値] of 前.控え) 出.保存領域.set(鍵, 値);
      await 出.store.persist.rehydrate();
      await 息(4);
    }
    出.store.setState({
      activeGroupId: 団体,
      activeRole: 'group',
      isHydrated: true,
      isNetworkOnline: true,
      ...(前 ? {} : { isAdminMode: true }),
    });
    機[番] = {
      口,
      書き切る: globalThis.__弓道の控えを書く,
      store: 出.store,
      部品: 出.部品,
      保存領域: 出.保存領域,
      開いている: true,
    };
    // App.js と同じ：取り込んでから見張りを付ける
    const 店 = 出.store;
    店.getState()
      .起動時に取り込む()
      .then(() => 店.getState().startPeriodicSync());
  };
  const 閉じる = (番) => {
    機[番].書き切る(); // 閉じるときは、待っている控えを書き切る（src/storeShared.js の pagehide）
    const 店 = 機[番].store.getState();
    店.stopPeriodicSync();
    if (店.configUnsubscribe) 店.configUnsubscribe();
    for (const 予約 of Object.values(店._pendingUpdateTimers || {})) clearTimeout(予約);
    機[番].口.閉じる();
    機[番].控え = new Map(機[番].保存領域);
    機[番].開いている = false;
  };
  await 開く(0);
  await 進める(400);
  await 開く(1);
  await 進める(6000);
  return {
    乱,
    開く,
    閉じる,
    開いているか: (番) => 機[番].開いている,
    /** その端末が読み込んだ src の部品（差し替えるとき。端末ごとに別の物） */
    部品: (番, 名) => 機[番].部品.get(SRC + 名).exports,
    店: (番) => 機[番].store.getState(),
    store: (番) => 機[番].store,
    口: (番) => 機[番].口.api,
    // Firestore が端末に溜めた書き込みが、送られる前に失われた（ブラウザが置き場を片付けた、など）
    溜まりを失う: (番) => 機[番].口.列.splice(0),
    雲: (置き場) => サーバー.表(`groups/${団体}/${置き場}`),
    記録: (番, id) => 機[番].store.getState().sessions.find((記録) => 記録.id === id),
    // 開いたまま眠る・起きる：雲とのやり取りだけが止まり、アプリは電波が切れたと気づかない
    眠る: (番) => 機[番].口.電波を切る(),
    起きる: (番) => 機[番].口.電波を戻す(),
    // その端末への、その置き場の見張りの便りだけを遅らせる（例：便りを遅らせる(0, 'trash', 350)）
    便りを遅らせる: (番, 置き場, ミリ秒) => (機[番].口.便りの遅れ[置き場] = ミリ秒),
    電波を切る: (番) => {
      機[番].口.電波を切る();
      機[番].store.setState({ isNetworkOnline: false });
    },
    電波を戻す: (番) => {
      機[番].口.電波を戻す();
      機[番].store.setState({ isNetworkOnline: true });
      機[番].store.getState().名前の送り残しを送る();
      機[番].store.getState().syncSessions();
    },
    片付ける: () => {
      [0, 1].forEach((番) => 機[番].開いている && 閉じる(番));
      mock.timers.reset();
    },
  };
}

module.exports = { 二台, 進める, 端末の店を用意する };
