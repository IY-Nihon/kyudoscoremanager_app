/**
 * ログイン・ログアウトまわりの検査。
 *
 *   npm test
 *
 * ログアウトは手元の記録を全部消すので、送信できていないものが
 * 残っていないかが要点になる。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');

const 団体 = '100001';
const 記録の道 = `groups/${団体}/sessions`;

const 記録 = (o) =>
  Object.assign({ id: 'ses-1', title: '練習', date: 1000, archers: [], lastModified: 1000 }, o);

async function 用意() {
  const { store, 雲, 知らせ } = ストアを用意する();
  await 待つ(30);
  store.setState({
    activeGroupId: null,
    activeRole: null,
    isHydrated: true,
    isNetworkOnline: true,
    members: [],
    alumni: [],
    sessions: [],
    trash: [],
    permanentlyDeleted: {},
    archers: [],
    lastSyncTime: null,
  });
  return { store, 雲, 知らせ };
}

// ──────────────────────────────────────────────────────────────
test('ログイン：団体として入ると、団体IDと役割が入る', async () => {
  const { store } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'admin@example.com', null, 'テスト団体');
  await 待つ(30);

  const s = store.getState();
  assert.equal(s.activeGroupId, 団体);
  assert.equal(s.activeRole, 'group');
  assert.equal(s.activeUserEmail, 'admin@example.com');
  assert.equal(s.activeGroupName, 'テスト団体');
  assert.equal(s.publicGroupId, 団体, '団体ログインでは公開IDも団体IDになる');
  assert.equal(s.isAdminMode, false, '管理者モードは入り直すたびに切れる');
});

test('ログイン：部員として入ると、自分のメンバーIDが入る', async () => {
  const { store } = await 用意();
  store.getState().setAuth(団体, 'member', 'mem-1', null, 団体, 'テスト団体', '部員1');
  await 待つ(30);

  const s = store.getState();
  assert.equal(s.activeRole, 'member');
  assert.equal(s.myMemberId, 'mem-1');
  assert.equal(s.myMemberName, '部員1');
});

test('ログアウト：団体の情報と記録が消える', async () => {
  const { store } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'admin@example.com');
  await 待つ(30);
  store.setState({ sessions: [記録({ syncStatus: '同期済み' })], members: [{ id: 'm1' }] });
  store.setState({ currentSessionTags: ['#前の団体の大会'] });

  store.getState().setAuth(null);
  await 待つ(30);

  const s = store.getState();
  assert.deepEqual(s.currentSessionTags, []);
  assert.equal(s.activeGroupId, null);
  assert.equal(s.activeRole, null);
  assert.equal(s.sessions.length, 0);
  assert.equal(s.members.length, 0);
  assert.equal(s.trash.length, 0);
  assert.equal(s.archers.length, 0);
});

test('団体を離れると、期・進級した年・順位の基準も初めの値に戻る（次の団体に前の団体の値を残さない。2026-12-30）', async () => {
  const 前の値 = {
    currentFreshmanTerm: 55,
    lastPromotionYear: 2025,
    analysisRankingSettings: { 'すべて': { type: 'count', value: 20 } },
    tagTemplates: ['#前の団体のタグ'],
    currentSessionTags: ['#前の団体のタグ'],
    いつも付けるタグ: ['#前の団体のタグ'],
    historySelectedTags: ['#前の団体のタグ'],
    analysisSelectedTags: ['#前の団体のタグ'],
  };
  // ログアウトして入り直す道と、ログアウトせずに別の団体へ替わる道
  for (const 出る of [true, false]) {
    const { store } = await 用意();
    store.getState().setAuth(団体, 'group', null, 'a@example.com');
    await 待つ(30);
    store.setState(前の値);
    if (出る) store.getState().setAuth(null);
    store.getState().setAuth('999999', 'group', null, 'b@example.com');
    await 待つ(30);
    const s = store.getState();
    assert.equal(s.currentFreshmanTerm, 1);
    assert.notEqual(s.lastPromotionYear, 2025);
    assert.deepEqual(s.analysisRankingSettings['すべて'], { type: 'ratio', value: 0 });
    assert.ok(
      !s.tagTemplates.includes('#前の団体のタグ') && s.tagTemplates.length === 5,
      `タグ（出る ${出る}）`
    );
    for (const 項目 of [
      'currentSessionTags',
      'いつも付けるタグ',
      'historySelectedTags',
      'analysisSelectedTags',
    ])
      assert.deepEqual(s[項目], [], `${項目}（出る ${出る}）`);
  }
});

test('団体を替えたとき、前の団体の記録を直している途中なら取りやめて、元の盤面に戻す（2027-01-02）', async () => {
  const { store } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(30);
  const 元の盤面 = [{ id: 'a1', name: '記録中', marks: ['○', '', '', ''] }];
  store.setState({
    archers: [{ id: 'r1', name: '前の団体の人', marks: ['○'] }],
    履歴の編集: { id: 'ses-1', 控え: { archers: 元の盤面 } },
  });
  store.getState().setAuth('999999', 'group', null, 'b@example.com');
  await 待つ(30);
  const s = store.getState();
  assert.equal(s.履歴の編集, null);
  assert.deepEqual(s.archers, 元の盤面);
});

test('ログアウト：見張りの 1 つが止め損ねても、残りの見張りは止まり、ログアウトも終わる（2027-01-02）', async () => {
  const { store } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(30);
  let 止めた = 0;
  store.setState({
    stopListeningToMembers: () => {
      throw new Error('止められない');
    },
    configUnsubscribe: () => {
      止めた++;
    },
  });
  store.getState().setAuth(null);
  assert.equal(止めた, 1);
  assert.equal(store.getState().configUnsubscribe, null);
  assert.equal(store.getState().activeGroupId, null);
});

const 読む口 = 'getDocs';
/** 雲の読みを 1 つ止めておき、止まっている間に 間に を走らせてから進める */
async function 読んでいる間に(雲, 名, 走らせる, 間に, 当たり = () => true) {
  const 元 = 雲.api[名];
  let 進める;
  const 止め = new Promise((解く) => (進める = 解く));
  let 止まった = false;
  雲.api[名] = async (参照) => {
    const 返り = await 元(参照);
    if (!止まった && 当たり(参照)) {
      止まった = true;
      await 止め;
    }
    return 返り;
  };
  try {
    const 走り = 走らせる();
    await 待つ(20);
    assert.ok(止まった, '読みが止まっていない');
    雲.api[名] = 元;
    await 間に();
    進める();
    await 走り;
    await 待つ(30);
  } finally {
    雲.api[名] = 元;
  }
}

for (const 道 of ['fetchAndOverwriteFromCloud', 'syncSessions'])
  test(`入れ替わり：${道} の途中で、同じ団体に部員（自分）で入り直したら、前の人の読んだ記録を入れない（2026-12-31）`, async () => {
    const { store, 雲 } = await 用意();
    雲.置く(
      記録の道,
      'ses-1',
      記録({ archers: [{ id: 'a', name: 'ほかの人', memberId: 'other', marks: ['○'] }] })
    );
    store.getState().setAuth(団体, 'group', null, 'a@example.com');
    await 待つ(30);
    store.setState({ sessions: [] });
    await 読んでいる間に(
      雲,
      'getDocs',
      () => store.getState()[道](),
      () => {
        store.getState().setAuth(null);
        store.getState().setAuth(団体, 'member', 'mem-1', null, 団体, 'テスト団体', '部員1');
      }
    );
    assert.deepEqual(store.getState().sessions, [], 'ほかの人の記録が部員の端末に入った');
  });

test('入れ替わり：前の人の同期の途中で入った人の、送れていない記録も送る（飛ばしたままにしない。2026-12-31）', async () => {
  const { store, 雲 } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(30);
  await 読んでいる間に(
    雲,
    'getDocs',
    () => store.getState().syncSessions(),
    async () => {
      store.getState().setAuth(null);
      store.getState().setAuth('999999', 'group', null, 'b@example.com');
      store.setState({ sessions: [記録({ id: 'ses-9', syncStatus: '未同期' })], isNetworkOnline: true });
      // 起動の取り込みのあとの送り直し（startPeriodicSync）。前の人の同期の途中なので飛ばされる
      await store.getState().syncSessions({ 取りに行かない: true });
    }
  );
  await 待つ(200);
  assert.ok(雲.値('groups/999999/sessions', 'ses-9'), '送れていない');
});

for (const 道 of ['ensurePersonalIds', 'syncMemberLookup'])
  test(`入れ替わり：${道} の途中で部員に入り直したら、全員の個人ID の表を部員の端末に置かない（2026-12-31）`, async () => {
    const { store, 雲 } = await 用意();
    雲.置く(`groups/${団体}/members`, 'mem-9', { id: 'mem-9', name: 'ほかの人', lastModified: 1000 });
    雲.置く(`groups/${団体}/member_lookup`, 'K7MP3X', { memberId: 'mem-9', 形: 2 });
    store.getState().setAuth(団体, 'group', null, 'a@example.com');
    await 待つ(50);
    store.setState({ members: [{ id: 'mem-9', name: 'ほかの人' }], 個人IDの表: {} });
    await 読んでいる間に(
      雲,
      読む口,
      () => store.getState()[道](),
      () => {
        store.getState().setAuth(null);
        store.getState().setAuth(団体, 'member', 'mem-1', null, 団体, 'テスト団体', '部員1');
      },
      (参照) => /member_lookup/.test(JSON.stringify(参照))
    );
    assert.deepEqual(store.getState().個人IDの表, {}, 'ほかの人の個人ID が部員の端末に入った');
  });

test('管理者モードを切ったあとに読み終わった個人ID の表は置かない（2026-12-31）', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(`groups/${団体}/member_lookup`, 'K7MP3X', { memberId: 'mem-9', 形: 2 });
  store.getState().setAuth(団体, 'member', 'mem-1', null, 団体, 'テスト団体', '部員1');
  await 待つ(50);
  store.setState({ 役の設定: { 役: {}, 割り当て: { 'mem-1': 'unei' } }, isAdminMode: true, 個人IDの表: {} });
  await 読んでいる間に(
    雲,
    読む口,
    () => store.getState().個人IDの表を読む(),
    () => store.setState({ isAdminMode: false, 個人IDの表: {} }),
    (参照) => /member_lookup/.test(JSON.stringify(参照))
  );
  assert.deepEqual(store.getState().個人IDの表, {});
});

test('入れ替わり：設定を読んでいる間に別の団体へ替わったら、前の団体の設定を書かない（2026-12-31）', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(`groups/${団体}/config`, 'app_settings', {
    currentFreshmanTerm: 55,
    lastPromotionYear: 2020,
    useTerm: true,
  });
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(30);
  await 読んでいる間に(
    雲,
    'getDoc',
    () => store.getState().checkAndAutoIncrementGrades(),
    () => {
      store.getState().setAuth(null);
      store.getState().setAuth('999999', 'group', null, 'b@example.com');
    }
  );
  assert.equal(store.getState().currentFreshmanTerm, 1);
  assert.equal(store.getState().useTerm, false);
});

test('入れ替わり：同期の途中でログアウトして断られても、入り直しの窓も同期の誤りも出さない（2026-12-31）', async () => {
  for (const 道 of ['fetchAndOverwriteFromCloud', 'syncSessions']) {
    const { store, 雲 } = await 用意();
    store.getState().setAuth(団体, 'group', null, 'a@example.com');
    await 待つ(30);
    const 元 = 雲.api.getDocs;
    雲.api.getDocs = async () => {
      await 待つ(30);
      throw Object.assign(new Error('断り'), { code: 'permission-denied' });
    };
    try {
      const 走り = store.getState()[道]();
      await 待つ(10);
      store.getState().setAuth(null);
      store.getState().setAuth('999999', 'group', null, 'b@example.com');
      store.setState({ syncStatus: '同期済み' });
      await 走り;
    } finally {
      雲.api.getDocs = 元;
    }
    assert.ok(!store.getState().入り直しが要る, `${道}：次の人に入り直しの窓が出た`);
    assert.notEqual(store.getState().syncStatus, '同期エラー', 道);
  }
});

test('ログアウト：管理者モードが必ず切れる', async () => {
  const { store } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(30);
  store.setState({ isAdminMode: true });

  store.getState().setAuth(null);
  await 待つ(30);
  assert.equal(store.getState().isAdminMode, false);

  // 入り直しても切れたまま
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(30);
  assert.equal(store.getState().isAdminMode, false);
});

test('ログアウト：見張りを止める（別団体の更新を拾わない）', async () => {
  const { store, 雲 } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(50);

  store.getState().setAuth(null);
  await 待つ(30);

  // ログアウト後にクラウドが変わっても、手元には入ってこない
  雲.置く(記録の道, 'ses-9', 記録({ id: 'ses-9' }));
  await 待つ(50);
  assert.equal(store.getState().sessions.length, 0, '拾っていない');
});

test('読み込み直しの控え（分析の絞り込み・履歴の月・位置）：出るとき・別の人で入るときに捨て、入り直しで同じ人に戻るときは残す', async () => {
  const { store } = await 用意();
  const 控 = require('../src/yominaoshiHikae');
  const 中 = new Map();
  const 場 = {
    get length() {
      return 中.size;
    },
    key: (番) => [...中.keys()][番] ?? null,
    getItem: (鍵) => (中.has(鍵) ? 中.get(鍵) : null),
    setItem: (鍵, 値) => void 中.set(鍵, String(値)),
    removeItem: (鍵) => void 中.delete(鍵),
  };
  const 前の置き場 = globalThis.window && globalThis.window.sessionStorage;
  globalThis.window.sessionStorage = /** @type {any} */ (場);
  try {
    store.getState().setAuth(団体, 'member', 'mem-1', null, 団体, 'テスト団体', '部員1');
    控.控えを書く('分析', { 名前の検索: '部員1' });
    store.getState().setAuth(団体, 'member', 'mem-1', null, 団体, 'テスト団体', '部員1');
    assert.deepStrictEqual(
      控.控えを読む('分析'),
      { 名前の検索: '部員1' },
      '入り直しの窓で同じ人に戻ったときは残す'
    );
    store.getState().setAuth(団体, 'member', 'mem-2', null, 団体, 'テスト団体', '部員2');
    assert.strictEqual(控.控えを読む('分析'), null, '別の人で入ったら、前の人の検索の字を見せない');
    控.控えを書く('履歴', { 見ている月: '2026-11' });
    store.getState().setAuth(null);
    assert.strictEqual(控.控えを読む('履歴'), null, 'ログアウトで捨てる');
  } finally {
    globalThis.window.sessionStorage = 前の置き場;
  }
});

// ──────────────────────────────────────────────────────────────
// ログアウトは手元の記録を全部捨てるので、抜ける前に送り切れるかを見る。
// ──────────────────────────────────────────────────────────────
test('未送信の数：記録・名簿・卒業生・ゴミ箱をまとめて数える', async () => {
  const { store } = await 用意();
  store.setState({
    sessions: [記録({ syncStatus: '未同期' }), 記録({ id: 'ses-2', syncStatus: '同期済み' })],
    members: [{ id: 'm1', syncStatus: '未同期' }],
    alumni: [{ id: 'a1', syncStatus: '同期済み' }],
    trash: [記録({ id: 'tr-1', syncStatus: '未同期' })],
  });
  assert.equal(store.getState().countUnsynced(), 3);
});

test('ログアウト前：送り切れれば残りは0になる', async () => {
  const { store, 雲 } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(50);
  store.setState({ sessions: [記録({ syncStatus: '未同期' })] });

  const 残り = await store.getState().flushUnsyncedForLogout();

  assert.equal(残り, 0, '送り切れた');
  assert.ok(雲.値(記録の道, 'ses-1'), 'クラウドへ届いている');
});

test('ログアウト前：送れなければ残った数を返す（利用者に知らせるため）', async () => {
  const { store, 雲 } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(50);
  雲.状態.失敗させる = true;
  store.setState({ sessions: [記録({ syncStatus: '未同期' })] });

  const 残り = await store.getState().flushUnsyncedForLogout();

  assert.equal(残り, 1, '残っていることが分かる');
  assert.equal(store.getState().sessions.length, 1, 'まだ捨てていない');
});

test('ログアウト前：圏外なら送信を試さずに数だけ返す', async () => {
  const { store } = await 用意();
  store.setState({
    isNetworkOnline: false,
    sessions: [記録({ syncStatus: '未同期' }), 記録({ id: 'ses-2', syncStatus: '未同期' })],
  });

  const 始め = Date.now();
  const 残り = await store.getState().flushUnsyncedForLogout();

  assert.equal(残り, 2);
  assert.ok(Date.now() - 始め < 500, '待たされない');
});

test('ログアウト前：送るものが無ければ何もしない', async () => {
  const { store, 雲 } = await 用意();
  store.setState({ sessions: [記録({ syncStatus: '同期済み' })] });
  const 前 = 雲.記録.length;

  assert.equal(await store.getState().flushUnsyncedForLogout(), 0);
  assert.equal(雲.記録.length, 前, '余計な通信をしない');
});

test('ログアウト：それでも捨てるのは変わらない（画面側で確認を出す）', async () => {
  // ストアの setAuth(null) は今までどおり全部捨てる。送るかどうか・
  // 捨ててよいかの判断は画面側（設定画面のログアウト確認）で行う。
  const { store, 雲 } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(50);
  雲.状態.失敗させる = true;
  store.setState({ sessions: [記録({ syncStatus: '未同期' })] });

  store.getState().setAuth(null);
  await 待つ(30);
  assert.equal(store.getState().sessions.length, 0);
});

// ──────────────────────────────────────────────────────────────
test('パスワード再設定：通信できないときは断る', async () => {
  const { store } = await 用意();
  store.setState({ isNetworkOnline: false });

  const r = await store.getState().recoverPassword('a@example.com');
  assert.equal(r.success, false);
  assert.match(r.error, /オフライン/);
});

test('パスワード再設定：通信できれば送れる', async () => {
  const { store } = await 用意();
  store.setState({ isNetworkOnline: true });

  const r = await store.getState().recoverPassword('a@example.com');
  assert.equal(r.success, true);
});

// ログアウトの支度（2026-11-13）。証を消したあと、見張りが雲に断られて「ログインし直してください」が一瞬出ていた
test('ログアウトの支度：見張りを止め、入り直しを立てない。setAuth(null) で旗が下りる', async () => {
  const { store, 雲 } = await 用意();
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  await 待つ(50);
  store.setState({ 入り直しが要る: true, 再ログインの案内: 'x' });

  store.getState().出る支度をする();
  assert.equal(store.getState().出ている途中, true);
  assert.equal(store.getState().入り直しが要る, false);
  assert.equal(store.getState().再ログインの案内, null);
  // 支度のあとに雲が変わっても拾わない（見張りは止まっている）
  雲.置く(記録の道, 'ses-shitaku', 記録({ id: 'ses-shitaku' }));
  await 待つ(50);
  assert.ok(!store.getState().sessions.some((一つ) => 一つ.id === 'ses-shitaku'), '拾っていない');

  store.getState().setAuth(null);
  assert.equal(store.getState().出ている途中, false);
  // 次に入ったときに、旗が残っていない
  store.getState().setAuth(団体, 'group', null, 'a@example.com');
  assert.equal(store.getState().出ている途中, false);
});
