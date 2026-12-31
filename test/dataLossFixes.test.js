'use strict';
/**
 * 記録・名簿が消える・戻る・混ざる不具合の直し（2026-11-04。A2〜A6）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
// 部員（自分）の店は記録を中継の /jibun から受け取る。この検査は送る側を見るので、空の答えの中継を置く（12/11）
require('./helpers/jibunNoNiseChukei').置く();

const 団体 = '100001';
const 記録の道 = `groups/${団体}/sessions`;
const ゴミ箱の道 = `groups/${団体}/trash`;
const 名簿の道 = `groups/${団体}/members`;

function 用意(役 = 'group') {
  const { store, 雲 } = ストアを用意する();
  store.setState({
    activeGroupId: 団体,
    activeRole: 役,
    isHydrated: true,
    isNetworkOnline: true,
    sessions: [],
    members: [],
    alumni: [],
    trash: [],
    permanentlyDeleted: {},
    deletedMembers: {},
    lastSyncTime: null,
  });
  return { store, 雲 };
}

const 記録 = (id, o = {}) =>
  Object.assign(
    { id, title: '練習', date: Date.now() - 86400000, lastModified: Date.now() - 86400000, archers: [] },
    o
  );

test('A2 部員の端末の送り直しの一括に、ゴミ箱の削除（団体しか書けない）を入れない', async () => {
  const { store, 雲 } = 用意('member');
  store.setState({ sessions: [記録('s1', { syncStatus: '未同期', lastModified: Date.now() })] });
  await store.getState().syncSessions();
  await 待つ(50);
  const 一括 = 雲.記録.filter((x) => x.種別 === 'batch');
  assert.ok(一括.length >= 1, '送り直していない');
  for (const x of 一括)
    assert.ok(
      !x.操作.some((o) => o.道 === ゴミ箱の道),
      '部員の一括にゴミ箱の削除が入っている（決まりに一括ごと断られる）'
    );
  assert.ok(雲.値(記録の道, 's1'), '記録が届いていない');
});

test('A2 団体の端末の送り直しは、今までどおりゴミ箱からも取り下げる（戻した記録）', async () => {
  const { store, 雲 } = 用意('group');
  store.setState({ sessions: [記録('s1', { syncStatus: '未同期', lastModified: Date.now() })] });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.ok(
    雲.記録.some((x) => x.種別 === 'batch' && x.操作.some((o) => o.種類 === 'delete' && o.道 === ゴミ箱の道)),
    '団体の端末でゴミ箱から取り下げていない'
  );
});

test('A3 ゴミ箱へ移した時刻を手元にも置く。雲に届かないまま同期が走っても、履歴に戻らない', async () => {
  const { store, 雲 } = 用意('group');
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元, { lastModified: Date.now() - 5000 }));
  store.setState({ sessions: [Object.assign({}, 元)] });
  雲.状態.オフライン = true;
  store.getState().deleteSession('s1');
  await 待つ(20);
  const 捨てた = store.getState().trash.find((x) => x.id === 's1');
  assert.ok(捨てた && typeof 捨てた.deletedAt === 'number', '手元のゴミ箱に捨てた時刻が無い');
  // 送信が失われた：雲には記録がまだ（サーバーの時刻で少し新しく）残っている
  雲.状態.オフライン = false;
  雲.消す(ゴミ箱の道, 's1');
  雲.置く(記録の道, 's1', Object.assign({}, 元, { lastModified: Date.now() - 1000 }));
  await store.getState().syncSessions();
  await 待つ(50);
  assert.ok(!store.getState().sessions.some((x) => x.id === 's1'), '捨てた記録が履歴に戻った');
  assert.ok(
    store.getState().trash.some((x) => x.id === 's1'),
    'ゴミ箱から消えた'
  );
});

test('A4 差分の同期でも、消したのにまだ雲へ届いていないメンバーは名簿に戻さない', async () => {
  const { store, 雲 } = 用意('group');
  雲.置く(名簿の道, 'm1', { id: 'm1', name: '消した人', lastModified: Date.now() });
  雲.置く(名簿の道, 'm2', { id: 'm2', name: 'いる人', lastModified: Date.now() });
  store.setState({
    members: [{ id: 'm2', name: 'いる人', lastModified: Date.now(), syncStatus: '同期済み' }],
    deletedMembers: { m1: Date.now() },
    lastSyncTime: Date.now() - 60000,
    全部そろえた時刻: Date.now() - 60000,
    雲の境目: { 団体, 記録: 1, 部員: 1, ごみ箱: 1, 卒業生: 1 },
  });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.deepStrictEqual(
    store.getState().members.map((m) => m.id),
    ['m2'],
    '消したメンバーが名簿に戻った'
  );
});

test('A5 名前を直したときに書き直す記録は、同期済みの形で送る（端末の中だけの印を持ち込まない）', async () => {
  const { store, 雲 } = 用意('group');
  const 人 = { id: 'm1', name: '旧姓 太郎', lastModified: 1, syncStatus: '同期済み' };
  雲.置く(名簿の道, 'm1', Object.assign({}, 人));
  store.setState({
    members: [Object.assign({}, 人)],
    sessions: [
      記録('s1', {
        syncStatus: '未同期',
        archers: [{ id: 'x', memberId: 'm1', name: '旧姓 太郎', marks: [] }],
      }),
    ],
    trash: [
      記録('t1', {
        syncStatus: '未同期',
        pendingDelete: true,
        archers: [{ id: 'y', memberId: 'm1', name: '旧姓 太郎', marks: [] }],
      }),
    ],
  });
  store.getState().updateMember('m1', { name: '新姓 太郎' });
  await 待つ(400);
  // 送れていない記録・消して送る途中の記録は、名前を直しても雲へ書かない（端末の中だけの印を持ち込まない。
  // 手元は直したので、いつもの同期が送る。12/11 から、名前を直すときは雲を読んで射手だけ直す）
  assert.ok(!雲.値(記録の道, 's1'), '送れていない記録を、名前を直すついでに雲へ書いた');
  assert.ok(!雲.値(ゴミ箱の道, 't1'), '消して送る途中の記録を、雲のゴミ箱へ書いた');
  assert.equal(store.getState().sessions[0].archers[0].name, '新姓 太郎', '手元は直る');
  await store.getState().syncSessions();
  await 待つ(100);
  const 記録の送り = 雲.値(記録の道, 's1');
  assert.ok(記録の送り, '同期で届いていない');
  assert.strictEqual(記録の送り.syncStatus, '同期済み', '雲の記録に「未同期」を書いた');
  assert.equal(記録の送り.archers[0].name, '新姓 太郎', '新しい名前で届く');
});

test('名簿を雲へ書くときは個人ID を持ち込まない（手元の古い写しに残っていても）', async () => {
  const { store, 雲 } = 用意('group');
  const 人 = { id: 'm1', name: '部員', personalId: '1234', lastModified: 1, syncStatus: '同期済み' };
  雲.置く(名簿の道, 'm1', { id: 'm1', name: '部員', lastModified: 1 });
  store.setState({ members: [Object.assign({}, 人)] });
  store.getState().updateMember('m1', { grade: 2 });
  await 待つ(400);
  assert.ok(!('personalId' in 雲.値(名簿の道, 'm1')), '名簿の文書に個人ID を書いた（決まりに断られる）');
});

test('A6 同期の途中で別の団体へ入り直したら、その同期は捨てる（前の団体の記録を混ぜない・書かない）', async () => {
  const { store, 雲 } = 用意('group');
  store.setState({ sessions: [記録('s1', { syncStatus: '未同期', lastModified: Date.now() })] });
  const 元 = 雲.api.getDocs;
  雲.api.getDocs = async (集まり) => {
    const 返り = await 元(集まり);
    // 読んでいるあいだに別の団体へ移った
    store.setState({ activeGroupId: '200002', sessions: [] });
    return 返り;
  };
  await store.getState().syncSessions();
  await 待つ(50);
  雲.api.getDocs = 元;
  assert.deepStrictEqual(store.getState().sessions, [], '前の団体の記録が新しい団体の履歴に混ざった');
  assert.ok(!雲.値(`groups/200002/sessions`, 's1'), '前の団体の記録を新しい団体の置き場へ書いた');
});

test('A6 団体の名前・掲載の許可を読んでいるあいだに別の団体へ入り直したら、前の団体のものを新しい団体に入れない（2026-12-31）', async () => {
  const { store, 雲 } = 用意('group');
  const 次の団体 = '200002';
  雲.置く('groups', 団体, { groupName: '前の団体' });
  雲.置く(`groups/${団体}/config`, 'listing', { 聞いた回数: 3 });
  const 元 = 雲.api.getDoc;
  /** その道の文書を読み終えたところで、別の団体へ移る */
  const 読み終わりに移る = async (道の終わり, する) => {
    store.setState({ activeGroupId: 団体, activeGroupName: '前の団体' });
    let 移った = false;
    雲.api.getDoc = async (文書) => {
      const 返り = await 元(文書);
      if (!移った && [文書.道, 文書.path, 文書.id].some((x) => String(x || '').endsWith(道の終わり))) {
        移った = true;
        store.setState({ activeGroupId: 次の団体, activeGroupName: '新しい団体', 掲載の許可: null });
      }
      return 返り;
    };
    await する();
    雲.api.getDoc = 元;
    assert.ok(移った, '移る所を通っていない');
  };
  await 読み終わりに移る(団体, () => store.getState().listenToConfig());
  assert.equal(store.getState().activeGroupName, '新しい団体');

  await 読み終わりに移る('listing', () => store.getState().掲載の札を開いた時に確かめる());
  assert.equal(雲.値(`groups/${次の団体}/config`, 'listing'), undefined, '新しい団体の雲に書いた');
  assert.equal(store.getState().掲載の札, false);
});

test('見るだけの役に替わった端末は、送れていない記録を送らずに残す。役を戻すと送る（11/19 本人）', async () => {
  const { store, 雲 } = 用意('member');
  store.setState({
    myMemberId: 'm1',
    役の設定: { 割り当て: { m1: 'miru' } },
    sessions: [記録('s1', { syncStatus: '未同期', lastModified: Date.now() })],
  });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.ok(
    !雲.記録.some((x) => x.種別 === 'batch' && x.操作.some((o) => o.道 === 記録の道)),
    '見るだけの端末が記録を送ろうとした（決まりに断られ続ける）'
  );
  assert.equal(store.getState().sessions.find((x) => x.id === 's1').syncStatus, '未同期');
  // 役を戻すと、次の同期で送る
  store.setState({ 役の設定: { 割り当て: {} } });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.ok(雲.値(記録の道, 's1'), '役を戻しても送られない');
});

test('記録を直したときは、直した項目だけ雲へ送る（ほかの端末で直したばかりの日付を、手元の古い写しで戻さない。12/11）', async () => {
  const { store, 雲 } = 用意('group');
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  // ほかの端末が日付を 2 日前へ直した。この端末はまだ取り込んでいない
  const 直した日付 = 元.date - 2 * 86400000;
  雲.置く(記録の道, 's1', Object.assign({}, 元, { date: 直した日付 }));
  await store.getState().updateSession('s1', { title: 'この端末で直した題' });
  await store.getState().updateSession('s1', { note: '続けて直した覚え書き' });
  await 待つ(1000);
  const 雲のs1 = 雲.値(記録の道, 's1');
  assert.equal(雲のs1.title, 'この端末で直した題', '直した題が届く');
  assert.equal(雲のs1.note, '続けて直した覚え書き', '続けて直した項目も届く');
  const 日付 = 雲のs1.date && 雲のs1.date.toMillis ? 雲のs1.date.toMillis() : 雲のs1.date;
  assert.equal(日付, 直した日付, 'ほかの端末で直した日付を、手元の古い写しで戻した');
});
