'use strict';
/**
 * 保存済みの記録を直すのは通信中だけ・直した項目だけを送る（2026-12-12 本人「通信中だけにするとか？」→「作って」）。
 *
 * ・雲にある記録は、オフラインの間は直さない（あとで送ると、その間にほかの端末が直した項目とぶつかる）。
 *   雲にまだ無い記録（オフラインで付けて、まだ一度も送れていない記録）は、ぶつからないのでいつでも直せる
 * ・直した直後に電波が切れて送れなかったときも、同期の送り直しは直した項目だけを送る（前は手元の写しで丸ごと書き、
 *   その間にほかの端末が直した日付・題・○× を戻した）
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
require('./helpers/jibunNoNiseChukei').置く();

const 団体 = '100001';
const 記録の道 = `groups/${団体}/sessions`;

function 用意() {
  const { store, 雲 } = ストアを用意する();
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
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
    {
      id,
      title: '練習',
      note: '',
      date: Date.now() - 3 * 86400000,
      lastModified: Date.now() - 3 * 86400000,
      archers: [],
    },
    o
  );
const 日時 = (v) => (v && v.toMillis ? v.toMillis() : v);

test('雲にある記録を直すと、直した項目を端末に控え、雲へ届いたら外す', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  await store.getState().updateSession('s1', { title: '直した題' });
  assert.deepStrictEqual(store.getState().直した項目の控え.s1.項目, ['title']);
  assert.deepStrictEqual(
    store.persist.getOptions().partialize(store.getState()).直した項目の控え,
    store.getState().直した項目の控え,
    '控えは端末に残す（閉じても消えない）'
  );
  await 待つ(1000);
  assert.equal(雲.値(記録の道, 's1').title, '直した題');
  assert.deepStrictEqual(store.getState().直した項目の控え, {}, '届いたら外す');
});

const 射手 = (名, 印) => ({ id: 名, name: 名, gender: '男子', grade: 1, marks: 印, lastModified: 1 });

test('○× を直して送れないあいだに、ほかの端末が同じ記録の別のマスと人を直しても、送り直しで重なる', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', {
    syncStatus: '同期済み',
    archers: [射手('甲', ['○', '', '', '']), 射手('乙', ['', '', '', ''])],
  });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  雲.状態.失敗させる = true;
  await store.getState().updateSession('s1', { archers: [射手('甲', ['○', '×', '', '']), 元.archers[1]] });
  await 待つ(1000);
  assert.equal(store.getState().sessions[0].syncStatus, '未同期', '送れていない');
  const 控え = JSON.parse(JSON.stringify(store.persist.getOptions().partialize(store.getState())));
  assert.deepStrictEqual(控え.直した項目の控え.s1.元の射手[0].marks, ['○', '', '', ''], '元も端末に残す');
  // その間に、ほかの端末が甲の 4 射目を直し、丙を足した
  const 相手の = [
    射手('甲', ['○', '', '', '○']),
    射手('乙', ['', '', '', '']),
    射手('丙', ['×', '', '', '']),
  ];
  雲.置く(記録の道, 's1', Object.assign({}, 元, { archers: 相手の, lastModified: Date.now() }));
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  for (let i = 0; i < 20 && Object.keys(store.getState().直した項目の控え).length; i++) await 待つ(50);
  for (const 一つ of [雲.値(記録の道, 's1'), store.getState().sessions[0]]) {
    assert.deepStrictEqual(
      一つ.archers.map((人) => [人.name, 人.marks.join('|')]),
      [
        ['甲', '○|×||○'],
        ['乙', '|||'],
        ['丙', '×|||'],
      ]
    );
    assert.deepStrictEqual(一つ.archerNames, ['甲', '乙', '丙']);
  }
  assert.equal(store.getState().sessions[0].syncStatus, '同期済み');
});

test('雲の記録を読めない役（取引を決まりに断られる）でも、○× の直しは届く', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み', archers: [射手('甲', ['', ''])] });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  雲.状態.断る = (やること) => やること.種別 === 'transaction';
  await store.getState().updateSession('s1', { archers: [射手('甲', ['○', ''])] });
  await 待つ(1000);
  assert.deepStrictEqual(雲.値(記録の道, 's1').archers[0].marks, ['○', '']);
  assert.equal(store.getState().sessions[0].syncStatus, '同期済み');
  assert.deepStrictEqual(store.getState().直した項目の控え, {});
});

test('直した直後に送れなかったら、同期の送り直しは直した項目だけ送る（その間にほかの端末が直した日付を戻さない）', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  雲.状態.失敗させる = true;
  await store.getState().updateSession('s1', { title: 'この端末で直した題' });
  await 待つ(1000);
  assert.equal(store.getState().sessions[0].syncStatus, '未同期', '送れていない');
  // その間に、ほかの端末が日付を直した
  const 直した日付 = 元.date - 2 * 86400000;
  雲.置く(記録の道, 's1', Object.assign({}, 元, { date: 直した日付, lastModified: Date.now() }));
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  for (let i = 0; i < 20 && Object.keys(store.getState().直した項目の控え).length; i++) await 待つ(50);
  const 雲のs1 = 雲.値(記録の道, 's1');
  assert.equal(雲のs1.title, 'この端末で直した題', '直した題は届く');
  assert.equal(日時(雲のs1.date), 直した日付, 'ほかの端末で直した日付を、手元の古い写しで戻した');
  assert.equal(store.getState().sessions[0].syncStatus, '同期済み');
  assert.deepStrictEqual(store.getState().直した項目の控え, {});
  assert.ok(
    !雲.記録.some((x) => x.種別 === 'batch' && x.操作.some((o) => o.id === 's1' && o.種類 === 'set')),
    '雲にある記録を丸ごと書いた'
  );
});

test('雲にまだ無い記録（オフラインで付けて送れていない）は控えず、同期で丸ごと送る', async () => {
  const { store, 雲 } = 用意();
  store.setState({ sessions: [記録('n1', { syncStatus: '未同期', lastModified: Date.now() })] });
  雲.状態.失敗させる = true;
  await store.getState().updateSession('n1', { title: '付けたあとに直した題' });
  assert.deepStrictEqual(store.getState().直した項目の控え, {}, '雲に無い記録は控えない');
  await 待つ(1000);
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  await 待つ(100);
  const 雲のn1 = 雲.値(記録の道, 'n1');
  assert.ok(雲のn1, '雲に届いていない');
  assert.equal(雲のn1.title, '付けたあとに直した題');
});

test('記録を今直せるか：雲にある記録はオフラインでは直せない。雲にまだ無い記録はいつでも直せる', () => {
  const { store } = 用意();
  store.setState({
    sessions: [
      記録('s1', { syncStatus: '同期済み' }),
      記録('s2', { syncStatus: '未同期' }),
      記録('n1', { syncStatus: '未同期' }),
    ],
    直した項目の控え: { s2: { 項目: ['title'], 回: '1' } },
  });
  const 店 = () => store.getState();
  assert.equal(店().記録を今直せるか('s1'), true, 'オンラインなら直せる');
  store.setState({ isNetworkOnline: false });
  assert.equal(店().記録を今直せるか('s1'), false, '同期済み（雲にある）');
  assert.equal(店().記録を今直せるか('s2'), false, '直して送れていない（雲にある）');
  assert.equal(店().記録を今直せるか('n1'), true, '雲にまだ無い');
});

test('記録画面で直した履歴の記録の保存：オフラインなら保存せず、直している途中のまま残して知らせる', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み', archers: [] });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)], archers: [], isLiveActive: false });
  assert.equal(store.getState().履歴の記録を記録画面で開く('s1'), true);
  store.setState({ isNetworkOnline: false });
  assert.equal(store.getState().履歴の編集を終える(true), false, '保存を止めた');
  assert.ok(store.getState().履歴の編集, '直している途中のまま残す');
  assert.equal(store.getState().オフラインの知らせ.文, 'オフラインのため保存できません');
  // つながったら保存できる
  store.setState({ isNetworkOnline: true });
  assert.notEqual(store.getState().履歴の編集を終える(true), false);
  assert.equal(store.getState().履歴の編集, null);
});

// 直したあと送れなかった記録を、同期で直した項目だけ送るときの失敗（12/12 の見直し）
async function 送れずに残す(store, 雲, id) {
  雲.状態.失敗させる = true;
  await store.getState().updateSession(id, { title: '直した題' });
  await 待つ(1000);
  雲.状態.失敗させる = false;
  assert.ok(store.getState().直した項目の控え[id], '控えがある');
}

test('送り直しで雲に記録が無い（ほかの端末で完全に消した）と言われたら、控えを外し、次の同期で前と同じく丸ごと送る', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  await 送れずに残す(store, 雲, 's1');
  雲.状態.断る = (やること) => (やること.種別 === 'updateDoc' ? 'not-found' : false);
  await store.getState().syncSessions();
  await 待つ(100);
  assert.deepStrictEqual(
    store.getState().直した項目の控え,
    {},
    '控えを外していない（同期のたびに送り直して失敗し続ける）'
  );
  雲.状態.断る = null;
  await store.getState().syncSessions();
  await 待つ(100);
  assert.equal(雲.値(記録の道, 's1').title, '直した題', '次の同期で丸ごと送る');
});

test('部員の端末で送り直しが決まりに断られたら「送れない」の印を付け、控えは残す（丸ごと送る道と同じ）', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  await 送れずに残す(store, 雲, 's1');
  store.setState({ activeRole: 'member' });
  雲.状態.断る = (やること) => やること.種別 === 'updateDoc';
  await store.getState().syncSessions();
  await 待つ(100);
  const s1 = store.getState().sessions.find((x) => x.id === 's1');
  assert.equal(s1.送れない, true, '送れないの印が無い（同期のたびに送り直して断られ続ける）');
  assert.ok(store.getState().直した項目の控え.s1, '控えは残す（次に開いたときも直した項目だけ送る）');
});

test('同期のとき、手元に無い記録・もう送り終えた記録の控えは片付ける。送れていない記録の控えは残す', async () => {
  const { store } = 用意();
  store.setState({
    sessions: [記録('s1', { syncStatus: '同期済み' }), 記録('s2', { syncStatus: '未同期', 送れない: true })],
    直した項目の控え: {
      s1: { 項目: ['title'], 回: '1' },
      s2: { 項目: ['title'], 回: '2' },
      無い: { 項目: ['title'], 回: '3' },
    },
  });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.deepStrictEqual(Object.keys(store.getState().直した項目の控え), ['s2']);
});

test('直して 0.8 秒のうちに同期が走ると、同期が直した項目を届けて控えを外す。あとから出る 0.8 秒の送りは全部の項目を送らない（ほかの端末が直した日付を戻さない）', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録('s1', { syncStatus: '同期済み' });
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  await store.getState().updateSession('s1', { title: '直した題' });
  // 0.8 秒の送りが出る前に、5 分ごとの同期（引いて更新・電波が戻ったときも）が走る
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(雲.値(記録の道, 's1').title, '直した題', '同期が直した題を届けた');
  assert.equal(store.getState().直した項目の控え.s1, undefined, '届いたので控えは外れた');
  // そのあと、0.8 秒の送りが出る前に、ほかの端末が日付を直して雲に届いた（この端末にはまだ届いていない）
  const 新しい日付 = 元.date - 2 * 86400000;
  雲.置く(記録の道, 's1', Object.assign({}, 雲.値(記録の道, 's1'), { date: 新しい日付 }));
  await 待つ(900);
  const 後 = 雲.値(記録の道, 's1');
  assert.equal(後.title, '直した題');
  assert.equal(日時(後.date), 新しい日付, 'あとから出る送りが、手元の古い日付で戻さない');
});
