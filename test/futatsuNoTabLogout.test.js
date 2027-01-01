/**
 * 同じブラウザでタブを 2 つ開いて、片方でログアウトしたとき（2026-12-31 本人「直したらダメなの？」）。
 * もう片方も、送れていない記録を控えへ移してログイン画面に戻る。前は前の団体のまま動き、端末の控えを書き戻して、
 * ログアウトで残した記録まで上書きしていた（src/hikaeNoTab.js・useScoreStore の ほかのタブのログアウトに合わせる）
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');

const 名 = 'archery-score-storage';
const 団体 = 'g1';
const 記録 = (id, 足す = {}) => ({
  id,
  date: 1700000000000,
  note: '',
  shotCount: 4,
  lastModified: 1700000000000,
  syncStatus: '未同期',
  archers: [{ id: 'a' + id, name: '射手', marks: ['○', '', '', ''] }],
  ...足す,
});

/** 端末の置き場を分け合う 2 つ（以上）のタブ。知らせは届く前の形（呼ぶまで気づかない） */
function ブラウザ() {
  const 箱 = new Map();
  global.window = global.window || {};
  // @ts-ignore 検査のための、置き場だけの入れ物
  global.window.localStorage = {
    getItem: (鍵) => (箱.has(鍵) ? 箱.get(鍵) : null),
    setItem: (鍵, 値) => void 箱.set(鍵, String(値)),
  };
  let 雲;
  return {
    読む: () => JSON.parse(箱.get(名) || '{}').state || {},
    印: () => 箱.get(名 + '.出入りの印'),
    開く: async (はじめ) => {
      const 出 = ストアを用意する(雲);
      雲 = 雲 || 出.雲;
      雲.状態.オフライン = true; // 送れていない記録が残る
      // このタブの置き場も、分け合う箱にする
      出.保存領域.has = (鍵) => 箱.has(鍵);
      出.保存領域.get = (鍵) => 箱.get(鍵);
      出.保存領域.set = (鍵, 値) => (箱.set(鍵, 値), 出.保存領域);
      await 出.store.persist.rehydrate();
      if (はじめ) 出.store.setState({ isHydrated: true, ...はじめ });
      await 待つ(5);
      return { store: 出.store, 店: () => 出.store.getState(), 直す: (直し) => 出.store.setState(直し) };
    },
  };
}
const 入っている = { activeGroupId: 団体, publicGroupId: 団体, activeRole: 'group', myMemberId: null };
const 控えの記録 = (状) => ((状.未送信の控え || {})['G1:group'] || {}).sessions || [];
const id = (並び) => 並び.map((一つ) => 一つ.id).sort();

test('片方でログアウトすると、もう片方もログイン画面へ。どちらの送れていない記録も残り、入り直すと戻る', async () => {
  const b = ブラウザ();
  const 甲 = await b.開く({ ...入っている, sessions: [記録('甲')] });
  const 乙 = await b.開く();
  assert.equal(乙.店().activeGroupId, 団体);
  乙.直す({ sessions: [記録('乙')] });
  await 待つ(5);
  甲.店().出る支度をする(true);
  assert.equal(乙.店().ほかのタブのログアウトに合わせる(), true);
  甲.店().setAuth(null, null, null, null);
  await 待つ(5);
  assert.equal(乙.店().activeGroupId, null);
  assert.equal(乙.店().入り直しが要る, false);
  assert.equal(b.読む().activeGroupId, null);
  assert.deepEqual(id(控えの記録(b.読む())), ['乙', '甲']);
  // 1 度見た知らせでは、2 度目は動かない
  assert.equal(乙.店().ほかのタブのログアウトに合わせる(), false);

  // 乙で入り直すと、甲のタブで残した分も戻る
  乙.店().setAuth(団体, 'group', null, null, 団体);
  assert.deepEqual(id(乙.店().sessions), ['乙', '甲']);
  assert.deepEqual(控えの記録(乙.店()), []);
  await 待つ(5);
  assert.deepEqual(控えの記録(b.読む()), []);
  // ログイン画面のままの甲が何か変えても、乙の控えを空で上書きしない
  甲.直す({ viewScale: 0.5 });
  await 待つ(5);
  assert.equal(b.読む().activeGroupId, 団体);
  assert.deepEqual(id(b.読む().sessions), ['乙', '甲']);
  // 甲でも入り直したとき、もう戻した分を古い写しで戻さない
  甲.店().setAuth(団体, 'group', null, null, 団体);
  assert.deepEqual(甲.店().sessions, []);
  乙.店().stopPeriodicSync();
  甲.店().stopPeriodicSync();
});

test('保存していない○×があるタブは、ログアウトさせずに入り直しの窓を出す。もう片方の残した記録も消さない', async () => {
  const b = ブラウザ();
  const 甲 = await b.開く({ ...入っている, sessions: [記録('甲')] });
  const 乙 = await b.開く();
  const 盤面 = [{ id: 'x', name: '射手', marks: ['○', '', '', ''] }];
  乙.直す({ archers: 盤面, sessions: [記録('乙')] });
  await 待つ(5);
  甲.店().setAuth(null, null, null, null);
  await 待つ(5);
  assert.equal(乙.店().ほかのタブのログアウトに合わせる(), false);
  assert.equal(乙.店().activeGroupId, 団体);
  assert.equal(乙.店().入り直しが要る, true);
  // 遅れて届いた「登録メールアドレスの確認」の答えで、この窓を下ろさないための印（App.js）
  assert.equal(乙.店().ほかのタブで出た, true);
  assert.deepEqual(乙.店().archers, 盤面);
  // 乙が控えを書いても、甲が残した記録は消えない（前はここで消えた）
  乙.直す({ viewScale: 0.5 });
  await 待つ(5);
  assert.equal(b.読む().activeGroupId, 団体);
  assert.deepEqual(id(控えの記録(b.読む())), ['甲']);
  乙.直す({ viewScale: 0.6 });
  await 待つ(5);
  assert.deepEqual(id(控えの記録(b.読む())), ['甲']);
  // 入り直すと、甲の分も戻る
  乙.店().setAuth(団体, 'group', null, null, 団体);
  assert.deepEqual(id(乙.店().sessions), ['乙', '甲']);
  assert.deepEqual(乙.店().archers, 盤面);
  assert.equal(乙.店().ほかのタブで出た, false);
  乙.店().stopPeriodicSync();
});

test('知らせを受け取れなかったタブ（裏で止まっていた）も、控えを書く前に気づいて出る', async () => {
  const b = ブラウザ();
  const 甲 = await b.開く({ ...入っている });
  const 乙 = await b.開く();
  乙.直す({ sessions: [記録('乙')] });
  await 待つ(5);
  甲.店().setAuth(null, null, null, null);
  await 待つ(5);
  乙.直す({ lastSyncTime: 5 });
  await 待つ(10);
  assert.equal(乙.店().activeGroupId, null);
  assert.equal(b.読む().activeGroupId, null);
  assert.deepEqual(id(控えの記録(b.読む())), ['乙']);
});

test('管理者モードのタブが一緒に出るときは、中継の「管理者」の印も消す', async () => {
  const b = ブラウザ();
  const 甲 = await b.開く({ ...入っている });
  const 乙 = await b.開く();
  const 合 = require('../src/kanriAikotoba');
  const 元 = 合.管理者から出る;
  const 呼んだ = [];
  合.管理者から出る = async (団体) => void 呼んだ.push(団体);
  try {
    乙.直す({ isAdminMode: true });
    甲.店().setAuth(null, null, null, null);
    assert.equal(乙.店().ほかのタブのログアウトに合わせる(), true);
    assert.deepEqual(呼んだ, [団体]);
    assert.equal(乙.店().isAdminMode, false);
  } finally {
    合.管理者から出る = 元;
  }
});

test('別の人・別の団体で入っているタブは出ない。同じ人で入り直したあとに気づいたタブも出ない', async () => {
  const b = ブラウザ();
  const 甲 = await b.開く({ ...入っている, activeRole: 'member', myMemberId: 'm1' });
  const 乙 = await b.開く();
  乙.直す({ myMemberId: 'm2' });
  甲.店().setAuth(null, null, null, null);
  assert.equal(乙.店().ほかのタブのログアウトに合わせる(), false);
  assert.equal(乙.店().activeGroupId, 団体);

  const c = ブラウザ();
  const 丙 = await c.開く({ ...入っている });
  const 丁 = await c.開く();
  丙.店().setAuth(null, null, null, null);
  丙.店().setAuth(団体, 'group', null, null, 団体);
  assert.equal(丁.店().ほかのタブのログアウトに合わせる(), false);
  assert.equal(丁.店().activeGroupId, 団体);
  丙.店().stopPeriodicSync();
});

test('団体の削除の支度だけでは、ほかのタブに知らせない（途中で失敗して戻ることがある）', async () => {
  const b = ブラウザ();
  const 甲 = await b.開く({ ...入っている });
  const 乙 = await b.開く();
  甲.店().出る支度をする();
  assert.equal(b.印(), undefined);
  assert.equal(乙.店().ほかのタブのログアウトに合わせる(), false);
  甲.店().setAuth(null, null, null, null);
  assert.equal(乙.店().ほかのタブのログアウトに合わせる(), true);
});
