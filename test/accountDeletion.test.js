/**
 * 団体アカウントの削除（src/accountDeletion.js、ストアの deleteGroupAccount）。
 *
 * 守りたいこと：
 *   ・団体に属するものが全部 deleted_accounts/{団体ID} の下へ写ってから、元が消える
 *   ・group_accounts はいちばん最後に消える（決まりが持ち主を email で確かめるため）
 *   ・団体アカウント・管理者モード・ライブ中でない、の3つがそろわないと消せない
 *   ・パスワードが違えば何も消えない
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する } = require('./helpers/storeHarness');
const { 写す下位, 保管日数 } = require('../src/accountDeletion');

const 団体 = '100001';

function 用意() {
  const { store, 雲, 知らせ } = ストアを用意する();
  雲.置く('group_accounts', 団体, { id: 団体, email: 'g@example.com' });
  雲.置く(`group_accounts/${団体}/private`, 'consent', { 版: '2026-08-31' });
  雲.置く('groups', 団体, { groupName: '検査高校' });
  雲.置く(`groups/${団体}/sessions`, 'ses-1', { id: 'ses-1', title: '練習1', date: 1 });
  雲.置く(`groups/${団体}/sessions`, 'ses-2', { id: 'ses-2', title: '練習2', date: 2 });
  雲.置く(`groups/${団体}/members`, 'm1', { id: 'm1', name: '部員1' });
  雲.置く(`groups/${団体}/alumni`, 'a1', { id: 'a1', name: '卒業生1' });
  雲.置く(`groups/${団体}/trash`, 't1', { id: 't1' });
  雲.置く(`groups/${団体}/config`, 'app_settings', { tagTemplates: ['立'] });
  雲.置く(`groups/${団体}/member_lookup`, '1234', { memberId: 'm1' });
  雲.状態.合言葉 = 'seikai';
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isAdminMode: true,
    isLiveActive: false,
    activeUserEmail: 'g@example.com',
    isHydrated: true,
    isNetworkOnline: true,
    // 手元の名簿もクラウドと同じにしておく（名簿に無い人の逆引きは、ストアが自分で片付けるため）
    members: [{ id: 'm1', name: '部員1', personalId: '1234' }],
  });
  return { store, 雲, 知らせ };
}

const 数える = (雲, 道) => 雲.中身(道).length;

test('消すと、団体の中身がぜんぶ deleted_accounts へ写ってから元が消え、口座も消える', async () => {
  const { store, 雲 } = 用意();
  const 進み = [];
  const 結果 = await store.getState().deleteGroupAccount('seikai', (文) => 進み.push(文));
  assert.ok(結果.ok, 結果.訳);

  // 写し
  const 写し = 雲.値('deleted_accounts', 団体);
  assert.ok(写し, '写しの文書が無い');
  assert.equal(写し.email, 'g@example.com');
  assert.equal(写し.団体名, '検査高校');
  assert.deepEqual(写し.group, { groupName: '検査高校' });
  assert.deepEqual(写し.account, { id: 団体, email: 'g@example.com' });
  assert.deepEqual(写し.private, { consent: { 版: '2026-08-31' } });
  // 消した日時は雲の時刻（決まりが request.time と同じかを見る）。期限は書かない（毎晩の仕事が 保管日数 で数える）
  assert.ok(写し.deletedAt && typeof 写し.deletedAt.toMillis === 'function', '消した日時が雲の時刻でない');
  assert.equal(写し.expireAt, undefined, '期限を端末で書いている');
  assert.equal(保管日数, 30);
  assert.equal(写し.件数.sessions, 2);
  assert.equal(雲.値(`deleted_accounts/${団体}/sessions`, 'ses-2').title, '練習2');
  assert.equal(雲.値(`deleted_accounts/${団体}/members`, 'm1').name, '部員1');
  assert.equal(雲.値(`deleted_accounts/${団体}/member_lookup`, '1234').memberId, 'm1');
  assert.deepEqual(写し.件数, {
    sessions: 2,
    members: 1,
    alumni: 1,
    trash: 1,
    config: 1,
    officialPracticeDays: 0,
    member_lookup: 1,
  });
  for (const 名 of 写す下位)
    assert.equal(数える(雲, `deleted_accounts/${団体}/${名}`), 写し.件数[名], `${名} の写しの数`);

  // 元は消えている
  for (const 名 of 写す下位) assert.equal(数える(雲, `groups/${団体}/${名}`), 0, `${名} が残っている`);
  assert.equal(雲.値('groups', 団体), undefined, '団体の文書が残っている');
  assert.equal(雲.値(`group_accounts/${団体}/private`, 'consent'), undefined, '同意の記録が残っている');
  assert.equal(雲.値('group_accounts', 団体), undefined, 'アカウントの文書が残っている');
  assert.ok(雲.状態.消した口座, 'ログインの口座が消えていない');

  // 進みの順（本人確認 → 写し → 削除 → 口座）
  assert.deepEqual(進み, ['本人確認', '写しを作成', '元の場所から削除', 'ログイン口座を削除']);
});

test('group_accounts は、ほかの削除より後に消える', async () => {
  const { store, 雲 } = 用意();
  await store.getState().deleteGroupAccount('seikai');
  const 履歴 = 雲.記録.filter((h) => Array.isArray(h.操作));
  const 順 = (道, id) =>
    履歴.findIndex((h) => h.操作.some((x) => x.種類 === 'delete' && x.道 === 道 && x.id === id));
  const 口座 = 順('group_accounts', 団体);
  assert.ok(口座 >= 0, 'group_accounts を消していない');
  assert.ok(順(`groups/${団体}/sessions`, 'ses-1') < 口座, '記録より先に group_accounts を消している');
  assert.ok(順('groups', 団体) < 口座, '団体の文書より先に group_accounts を消している');
  // 写しは削除より先
  const 写し = 履歴.findIndex((h) =>
    h.操作.some((x) => x.種類 === 'set' && x.道 === 'deleted_accounts' && x.id === 団体)
  );
  assert.ok(写し >= 0 && 写し < 順(`groups/${団体}/sessions`, 'ses-1'), '写す前に消している');
});

test('写しは親の文書を先に書き、下位はそのあと別の一括で（決まりは親が無いと下位を書かせない）', async () => {
  const { store, 雲 } = 用意();
  const 結果 = await store.getState().deleteGroupAccount('seikai');
  assert.ok(結果.ok, 結果.訳);
  const 一括たち = 雲.記録.filter((h) => Array.isArray(h.操作));
  const 親か = (x) => x.種類 === 'set' && x.道 === 'deleted_accounts' && x.id === 団体;
  const 下位か = (x) => x.種類 === 'set' && String(x.道).startsWith(`deleted_accounts/${団体}/`);
  const 親の一括 = 一括たち.findIndex((h) => h.操作.some(親か));
  const 下位の一括 = 一括たち.findIndex((h) => h.操作.some(下位か));
  assert.ok(親の一括 >= 0 && 下位の一括 >= 0, '写しが無い');
  // 決まりの exists() は一括の前の様子を見るので、同じ一括に入れても通らない
  assert.ok(親の一括 < 下位の一括, '親を書く前か同じ一括で、下位を写している');
});

test('パスワードが違えば、何も消えない', async () => {
  const { store, 雲 } = 用意();
  const 結果 = await store.getState().deleteGroupAccount('machigai');
  assert.equal(結果.ok, false);
  assert.match(結果.訳, /パスワード/);
  assert.equal(数える(雲, `groups/${団体}/sessions`), 2);
  assert.ok(雲.値('group_accounts', 団体));
  assert.equal(雲.値('deleted_accounts', 団体), undefined);
});

test('パスワードを打ち間違えても、雲の見張りは止めない（前は止まったまま戻らず、同期が止まっていた。12/11）', async () => {
  const { store } = 用意();
  const 呼ばれた = [];
  for (const 名 of [
    'stopPeriodicSync',
    'stopListeningToSessions',
    'stopListeningToMembers',
    'stopListeningToAlumni',
    'stopListeningToTrash',
  ])
    store.setState({ [名]: () => 呼ばれた.push(名) });
  let 設定を止めた = 0;
  store.setState({ configUnsubscribe: () => 設定を止めた++ });
  const 結果 = await store.getState().deleteGroupAccount('machigai');
  assert.equal(結果.ok, false);
  assert.deepEqual(呼ばれた, [], '打ち間違えただけで見張りを止めた');
  assert.equal(設定を止めた, 0);
  assert.equal(store.getState().出ている途中, false);
});

test('パスワードが通ったら、設定・役・団体名の見張りも止め、出ている途中にする（消したあとに断られて便りを送らない）', async () => {
  const { store } = 用意();
  const 呼ばれた = [];
  for (const 名 of [
    'stopPeriodicSync',
    'stopListeningToSessions',
    'stopListeningToMembers',
    'stopListeningToAlumni',
    'stopListeningToTrash',
  ])
    store.setState({ [名]: () => 呼ばれた.push(名) });
  let 設定を止めた = 0;
  store.setState({ configUnsubscribe: () => 設定を止めた++ });
  const 結果 = await store.getState().deleteGroupAccount('seikai');
  assert.equal(結果.ok, true);
  assert.equal(呼ばれた.length, 5);
  assert.equal(設定を止めた, 1);
  assert.equal(store.getState().configUnsubscribe, null);
  assert.equal(store.getState().出ている途中, true);
});

test('パスワードが通ったあとで削除が途中で失敗したら、止めた見張りを付け直す（団体はまだ残っている）', async () => {
  const { store, 雲 } = 用意();
  const 呼ばれた = [];
  for (const 名 of [
    'stopPeriodicSync',
    'stopListeningToSessions',
    'stopListeningToMembers',
    'stopListeningToAlumni',
    'stopListeningToTrash',
    'listenToConfig',
    'listenToSessions',
    'listenToMembers',
    'listenToAlumni',
    'listenToTrash',
    'startPeriodicSync',
  ])
    store.setState({ [名]: () => 呼ばれた.push(名) });
  store.setState({ syncIntervalId: 1, configUnsubscribe: () => {} });
  const 元のgetDocs = 雲.api.getDocs;
  雲.api.getDocs = async () => {
    throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  };
  try {
    const 結果 = await store.getState().deleteGroupAccount('seikai');
    assert.equal(結果.ok, false);
  } finally {
    雲.api.getDocs = 元のgetDocs;
  }
  await new Promise((解く) => setTimeout(解く, 0));
  for (const 名 of [
    'listenToConfig',
    'listenToSessions',
    'listenToMembers',
    'listenToAlumni',
    'listenToTrash',
    'startPeriodicSync',
  ])
    assert.ok(呼ばれた.includes(名), 名 + ' を付け直していない');
  assert.equal(store.getState().出ている途中, false);
});

test('管理者モードでない・部員で入っている・ライブ中、は消せない', async () => {
  const { store, 雲 } = 用意();
  store.setState({ isAdminMode: false });
  assert.match((await store.getState().deleteGroupAccount('seikai')).訳, /管理者モード/);
  store.setState({ isAdminMode: true, activeRole: 'member' });
  assert.match((await store.getState().deleteGroupAccount('seikai')).訳, /団体アカウント/);
  store.setState({ activeRole: 'group', isLiveActive: true });
  assert.match((await store.getState().deleteGroupAccount('seikai')).訳, /ライブ/);
  assert.equal(数える(雲, `groups/${団体}/sessions`), 2, '何かが消えた');
});

test('パスワードが通っても、雲に届かない（端末の控えからしか答えられない）ときは、何も写さず何も消さない（12/13 の点検）', async () => {
  // 前は一覧を getDocs で作り、雲に届かないと控えから答えた。控えに無い文書（逆引き表・練習日など）は写さず消さずに残った
  const { store, 雲 } = 用意();
  雲.状態.控えから答える = true;
  const 結果 = await store.getState().deleteGroupAccount('seikai');
  雲.状態.控えから答える = false;
  assert.equal(結果.ok, false);
  assert.match(結果.訳, /電波の良い場所/);
  assert.equal(雲.値('deleted_accounts', 団体), undefined, '写しを書き始めている');
  assert.equal(数える(雲, `groups/${団体}/sessions`), 2, '記録を消している');
  assert.equal(数える(雲, `groups/${団体}/member_lookup`), 1, '逆引き表を消している');
  assert.ok(雲.値('group_accounts', 団体), 'アカウントの文書を消している');
  assert.equal(雲.状態.消した口座, undefined, 'ログインの口座を消している');
});

test('最後の段で切れてやり直しても、控えの団体名・同意・件数を空で上書きしない（12/31）', async () => {
  const { store, 雲 } = 用意();
  雲.状態.断る = ({ 種別, 操作 }) => 種別 === 'deleteDoc' && 操作[0].道 === 'group_accounts' && 'unavailable';
  assert.equal((await store.getState().deleteGroupAccount('seikai')).ok, false);
  assert.equal(雲.値('groups', 団体), undefined, '団体の文書は消えたあと');
  雲.状態.断る = null;
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isAdminMode: true,
    activeUserEmail: 'g@example.com',
  });
  const 結果 = await store.getState().deleteGroupAccount('seikai');
  assert.ok(結果.ok, 結果.訳);
  const 写し = 雲.値('deleted_accounts', 団体);
  assert.deepEqual(
    [写し.団体名, 写し.group, 写し.private, 写し.件数.sessions],
    ['検査高校', { groupName: '検査高校' }, { consent: { 版: '2026-08-31' } }, 2]
  );
  assert.equal(雲.値('group_accounts', 団体), undefined);
});
