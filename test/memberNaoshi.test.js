'use strict';
/**
 * メンバーを直したとき、直した項目だけを雲へ送る（2026-12-12 の点検で再現した不具合の直し）。
 *
 * ・電波の無い所で直した人を、つながったあとの送り直しが丸ごと上書きしていて、そのあいだに本人が足した弓具や
 *   ほかの端末が直した名前を、古い写しで戻していた（記録の 12/11 の不具合と同じ形。src/storeMembers.js の 直した人を送る）
 * ・編集の窓は名前・性別・学年・期・区分を毎回まとめて渡すので、値が変わった項目だけを控える
 * ・ほかの端末で消した人を、送り直しで生き返らせない
 * ・ログアウトの控え（src/unsentStash.js）に直した項目の控えも入れて、入り直したあとも直した項目だけを送る（記録も同じ）
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
require('./helpers/jibunNoNiseChukei').置く();

const 団体 = '100001';
const 名簿の道 = `groups/${団体}/members`;
const 記録の道 = `groups/${団体}/sessions`;
const 前 = Date.now() - 86400000;
const 人 = (o = {}) =>
  Object.assign(
    {
      id: 'm1',
      name: '山田 太郎',
      gender: '男子',
      grade: 1,
      divisionIds: [],
      equipments: [{ id: 'e0', date: 前, note: '', weight: '12' }],
      lastModified: 前,
      syncStatus: '同期済み',
    },
    o
  );
const 日時 = (v) => (v && v.toMillis ? v.toMillis() : v);
const 弓具のid = (一人) => ((一人 && 一人.equipments) || []).map((e) => e.id).sort();

function 用意(人たち = [人()]) {
  const { store, 雲 } = ストアを用意する();
  for (const 一人 of 人たち) 雲.置く(名簿の道, 一人.id, Object.assign({}, 一人));
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    useTerm: false,
    sessions: [],
    members: 人たち.map((一人) => Object.assign({}, 一人)),
    alumni: [],
    trash: [],
    permanentlyDeleted: {},
    deletedMembers: {},
    lastSyncTime: null,
  });
  return { store, 雲 };
}
const 雲で直す = (雲, id, 直す) => 雲.置く(名簿の道, id, Object.assign({}, 雲.値(名簿の道, id), 直す));

test('電波の無い所で学年を直しても、つながったあとの送り直しで、そのあいだに本人が足した弓具を消さない', async () => {
  const { store, 雲 } = 用意();
  雲.状態.失敗させる = true;
  store.getState().updateMember('m1', { grade: 2 });
  await 待つ(400);
  assert.equal(store.getState().members[0].syncStatus, '未同期');
  assert.deepEqual(store.getState().直したメンバーの項目.m1.項目, ['grade']);
  assert.deepEqual(
    store.persist.getOptions().partialize(store.getState()).直したメンバーの項目,
    store.getState().直したメンバーの項目,
    '控えは端末に残す（閉じても消えない）'
  );
  // そのあいだに、本人の端末が弓具を足して雲に届いた
  雲で直す(雲, 'm1', {
    equipments: [{ id: 'e1', date: Date.now(), note: '', weight: '13' }, ...雲.値(名簿の道, 'm1').equipments],
  });
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  await 待つ(300);
  const 後 = 雲.値(名簿の道, 'm1');
  assert.equal(後.grade, 2, '直した学年は届く');
  assert.deepEqual(弓具のid(後), ['e0', 'e1'], '本人が足した弓具を消さない');
  assert.equal(store.getState().members[0].syncStatus, '同期済み');
  assert.equal(store.getState().直したメンバーの項目.m1, undefined, '届いたら控えを外す');
});

test('編集の窓のように名前・性別・学年をまとめて渡しても、値が変わった項目だけを送る（ほかの端末が直した名前を戻さない）', async () => {
  const { store, 雲 } = 用意();
  雲.状態.失敗させる = true;
  store
    .getState()
    .updateMember('m1', { name: '山田 太郎', gender: '男子', grade: 3, termKi: undefined, divisionIds: [] });
  await 待つ(400);
  assert.deepEqual(store.getState().直したメンバーの項目.m1.項目, ['grade'], '変わったのは学年だけ');
  雲で直す(雲, 'm1', { name: '山田 太朗' });
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  await 待つ(300);
  const 後 = 雲.値(名簿の道, 'm1');
  assert.equal(後.grade, 3);
  assert.equal(後.name, '山田 太朗', 'ほかの端末が直した名前を戻さない');
});

test('電波のあるときも、直してすぐ送るのは直した項目だけ（まだ届いていない、ほかの端末の直しを戻さない）', async () => {
  const { store, 雲 } = 用意();
  雲で直す(雲, 'm1', { name: '山田 太朗' });
  store.getState().updateMember('m1', { grade: 2 });
  await 待つ(500);
  const 後 = 雲.値(名簿の道, 'm1');
  assert.equal(後.grade, 2);
  assert.equal(後.name, '山田 太朗');
  assert.equal(store.getState().members[0].syncStatus, '同期済み');
  assert.equal(store.getState().直したメンバーの項目.m1, undefined);
});

test('管理できる人が弓具を足すと、弓具だけを送る（ほかの端末が直した学年を戻さない）', async () => {
  const { store, 雲 } = 用意();
  雲で直す(雲, 'm1', { grade: 4 });
  store.getState().addEquipment('m1', { date: Date.now(), weight: '14' });
  await 待つ(200);
  const 後 = 雲.値(名簿の道, 'm1');
  assert.equal(後.grade, 4, 'ほかの端末が直した学年を戻さない');
  assert.equal((後.equipments || []).length, 2, '足した弓具は届く');
  assert.equal(store.getState().直したメンバーの項目.m1, undefined, '届いたら控えを外す');
});

test('電波の無い所で直した人を、ほかの端末が消していたら、送り直しで生き返らせず手元からも外す', async () => {
  const { store, 雲 } = 用意();
  雲.状態.失敗させる = true;
  store.getState().updateMember('m1', { grade: 2 });
  await 待つ(400);
  雲.消す(名簿の道, 'm1');
  雲.状態.失敗させる = false;
  // 本物の Firestore は、無い文書への updateDoc を not-found で断る（偽の雲は作ってしまうので、断りをまねる）
  雲.状態.断る = (やること) =>
    やること.種別 === 'updateDoc' &&
    やること.操作.some((o) => o.道 === 名簿の道 && o.id === 'm1') &&
    !雲.値(名簿の道, 'm1')
      ? 'not-found'
      : null;
  await store.getState().syncSessions();
  await 待つ(300);
  assert.equal(雲.値(名簿の道, 'm1'), undefined, '生き返らせない');
  assert.equal(
    store.getState().members.find((x) => x && x.id === 'm1'),
    undefined,
    '手元からも外す'
  );
  assert.equal(store.getState().直したメンバーの項目.m1, undefined, '控えも外す');
});

test('足して送れていない人（雲にまだいない）を直したら、控えずに丸ごと送る', async () => {
  const { store, 雲 } = 用意([]);
  雲.状態.失敗させる = true;
  store.getState().addMember('佐藤 花子', '女子', 1);
  await 待つ(100);
  const id = store.getState().members[0].id;
  store.getState().updateMember(id, { grade: 2 });
  await 待つ(400);
  assert.equal(store.getState().直したメンバーの項目[id], undefined, '雲にまだいない人は控えない');
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  await 待つ(300);
  const 後 = 雲.値(名簿の道, id);
  assert.equal(後 && 後.name, '佐藤 花子', '名簿の行ごと届く');
  assert.equal(後.grade, 2);
});

test('メンバー：直して送れないままログアウトし、入り直したあとの送り直しも、直した項目だけ', async () => {
  const { store, 雲 } = 用意();
  雲.状態.失敗させる = true;
  store.getState().updateMember('m1', { grade: 2 });
  await 待つ(400);
  store.getState().setAuth(null);
  await 待つ(50);
  assert.deepEqual(store.getState().members, [], 'ログアウトで手元からは消える');
  雲で直す(雲, 'm1', { name: '山田 太朗' });
  雲.状態.失敗させる = false;
  store.getState().setAuth(団体, 'group', null, 'admin@example.com', null, 'テスト団体');
  await 待つ(50);
  assert.deepEqual(
    store.getState().直したメンバーの項目.m1 && store.getState().直したメンバーの項目.m1.項目,
    ['grade'],
    '控えも戻る'
  );
  await store.getState().syncSessions();
  await 待つ(300);
  const 後 = 雲.値(名簿の道, 'm1');
  assert.equal(後.grade, 2, '直した学年は届く');
  assert.equal(後.name, '山田 太朗', 'ログアウトしているあいだに、ほかの端末が直した名前を戻さない');
});

test('記録：直して送れないままログアウトし、入り直したあとの送り直しも、直した項目だけ（ほかの端末が直した日付を戻さない）', async () => {
  const { store, 雲 } = 用意([]);
  const 元 = {
    id: 's1',
    title: '練習',
    note: '',
    date: 前,
    lastModified: 前,
    archers: [],
    syncStatus: '同期済み',
  };
  雲.置く(記録の道, 's1', Object.assign({}, 元));
  store.setState({ sessions: [Object.assign({}, 元)] });
  雲.状態.失敗させる = true;
  await store.getState().updateSession('s1', { title: '直した題' });
  await 待つ(100);
  assert.ok(store.getState().直した項目の控え.s1, '送れないので控えが残る');
  store.getState().setAuth(null);
  await 待つ(50);
  const 新しい日付 = 前 - 2 * 86400000;
  雲.置く(記録の道, 's1', Object.assign({}, 雲.値(記録の道, 's1'), { date: 新しい日付 }));
  雲.状態.失敗させる = false;
  store.getState().setAuth(団体, 'group', null, 'admin@example.com', null, 'テスト団体');
  await 待つ(50);
  assert.ok(store.getState().直した項目の控え.s1, '控えも戻る');
  await store.getState().syncSessions();
  await 待つ(300);
  const 後 = 雲.値(記録の道, 's1');
  assert.equal(後.title, '直した題', '直した題は届く');
  assert.equal(日時(後.date), 新しい日付, 'ログアウトしているあいだに、ほかの端末が直した日付を戻さない');
});

test('直して 0.3 秒のうちに弓具も直すと、弓具の送りが直した項目を届けて控えを外す。あとから出る送りは丸ごと送らない（ほかの端末が直した名前を戻さない）', async () => {
  const { store, 雲 } = 用意();
  store.getState().updateMember('m1', { grade: 2 });
  // 0.3 秒の送りが出る前に、同じ人の弓具を足す（弓具の送りはすぐ出る。直した学年も控えにあるので一緒に届く）
  store.getState().addEquipment('m1', { date: Date.now(), weight: '14' });
  await 待つ(50);
  assert.equal(store.getState().直したメンバーの項目.m1, undefined, '届いたので控えは外れた');
  assert.equal(store.getState().members[0].syncStatus, '同期済み');
  // そのあと、0.3 秒の送りが出る前に、ほかの端末が名前を直して雲に届いた（この端末にはまだ届いていない）
  雲で直す(雲, 'm1', { name: '山田 太朗' });
  const 前の数 = 雲.記録.length;
  await 待つ(400);
  const 後 = 雲.値(名簿の道, 'm1');
  assert.equal(後.grade, 2, '直した学年は届いている');
  assert.equal((後.equipments || []).length, 2, '足した弓具も届いている');
  assert.equal(後.name, '山田 太朗', 'あとから出る送りが、手元の古い名前で戻さない');
  assert.equal(雲.記録.length, 前の数, '送るものが無いので送らない');
});
