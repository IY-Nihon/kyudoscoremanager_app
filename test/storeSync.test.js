/**
 * ストアの同期まわりの振る舞いの検査。
 *
 *   npm test
 *
 * これまで検証環境のブラウザで手作業に近い形で確かめていたことを、
 * 通信なしで回せるようにしたもの。偽の Firestore を相手にする
 * （test/helpers/storeHarness.js）。
 *
 * 守りたいのは次の一点に尽きる。
 *   「送信が済むまで手元では『未同期』のままにし、その間はクラウドの
 *    古い写しで上書きしない。送信が失われたら送り直す」
 * これが崩れると、電波の無い場所で取った記録や編集が黙って消える。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ, 偽の日時 } = require('./helpers/storeHarness');
// 部員（自分）の店は記録を中継の /jibun から受け取る。この検査は送る側を見るので、空の答えの中継を置く（12/11）
require('./helpers/jibunNoNiseChukei').置く();

const 団体 = '100001';
const 記録の道 = `groups/${団体}/sessions`;
const ゴミ箱の道 = `groups/${団体}/trash`;

/** 団体としてログインし、記録を n 件置いた状態から始める */
function 用意(件数 = 3) {
  const { store, 雲, 保存領域, 知らせ } = ストアを用意する();
  const 今 = Date.now();
  const 記録 = [];
  for (let i = 1; i <= 件数; i++) {
    const s = {
      id: 'ses-' + i,
      title: '練習' + i,
      date: 今 - i * 86400000,
      lastModified: 今 - i * 86400000,
      syncStatus: '同期済み',
      archers: [{ id: 'a' + i, name: '射手' + i, marks: ['○', '×'] }],
    };
    記録.push(s);
    雲.置く(記録の道, s.id, Object.assign({}, s));
  }
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    sessions: 記録.map((s) => Object.assign({}, s)),
    trash: [],
    permanentlyDeleted: {},
    lastSyncTime: null,
  });
  return { store, 雲, 保存領域, 知らせ };
}

const 記録を見る = (store, id) => store.getState().sessions.find((s) => s && s.id === id);
const ゴミ箱を見る = (store, id) => store.getState().trash.find((s) => s && s.id === id);

// ──────────────────────────────────────────────────────────────
// 編集
// ──────────────────────────────────────────────────────────────
test('編集：送信が済むまでは「未同期」、届いたら「同期済み」', async () => {
  const { store, 雲 } = 用意();
  await store.getState().updateSession('ses-1', { title: '編集後' });
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '未同期', '編集した直後は未同期');
  await 待つ(900); // 送信は 800ms 待ってから
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '同期済み');
  assert.equal(雲.値(記録の道, 'ses-1').title, '編集後', 'クラウドにも届く');
  // 雲には同期済みとして書く。未同期のまま書くと、ほかの端末が全件で取り込んだ写しまで
  // 未同期になり、その端末が送り直して、捨てた記録を戻してしまう（保存・戻すと同じ）
  assert.equal(雲.値(記録の道, 'ses-1').syncStatus, '同期済み', '雲の印は同期済み');
});

test('編集：通信できないときは「未同期」のまま残る', async () => {
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  await store.getState().updateSession('ses-1', { title: 'オフ編集' });
  await 待つ(900);
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '未同期');
  assert.equal(記録を見る(store, 'ses-1').title, 'オフ編集', '手元には残る');
});

test('編集：送信中にもう一度編集したら、新しい内容に印を付けない', async () => {
  // ここが崩れると、まだ届いていない内容が同期済みに見え、
  // 次の突き合わせでクラウドの古い写しに負けて編集が消える。
  // 送信に時間がかかる状態にしないと、この場面は作れない。
  const { store, 雲 } = 用意();
  雲.状態.遅延 = 400;
  await store.getState().updateSession('ses-1', { title: 'A版' });
  await 待つ(850); // 1回目の送信が飛んだ直後（まだ決着していない）
  await store.getState().updateSession('ses-1', { title: 'B版' });
  // A版の送信は 800+400=1200ms で決着する。B版の送信は 1650ms。
  // その間（決着したが、まだB版を送っていない時点）で確かめる。
  await 待つ(500);
  assert.equal(雲.値(記録の道, 'ses-1').title, 'A版', 'クラウドにはA版だけ届いている');
  assert.equal(記録を見る(store, 'ses-1').title, 'B版');
  assert.equal(
    記録を見る(store, 'ses-1').syncStatus,
    '未同期',
    'A版の送信が戻っても、B版に印を付けてはいけない'
  );
  await 待つ(1200); // B版の送信も決着する
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '同期済み', 'B版が届いたら付く');
  assert.equal(雲.値(記録の道, 'ses-1').title, 'B版');
});

test('リスナー：送信前の編集をクラウドの写しで上書きしない', async () => {
  // 実際に起きた筋書き。オフラインで編集したあと、他の人が別の記録を
  // 保存するとリスナーが動き、そのはずみで編集が消えていた。
  const { store, 雲 } = 用意();
  await store.getState().listenToSessions();
  await 待つ(50);
  雲.状態.オフライン = true;
  await store.getState().updateSession('ses-1', { title: '道場で直した' });
  await 待つ(900);
  雲.状態.オフライン = false;
  // 他の人が別の記録を保存した＝リスナーが動く
  雲.置く(記録の道, 'ses-3', {
    id: 'ses-3',
    title: '誰かの保存',
    date: Date.now(),
    lastModified: Date.now(),
  });
  雲.通知();
  await 待つ(100);
  assert.equal(記録を見る(store, 'ses-1').title, '道場で直した', '編集が消えない');
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '未同期');
});

test('リスナー：送信が済んだ記録はクラウドの写しで更新される', async () => {
  // 上の守りが効きすぎて、他の端末の編集が届かなくなっていないか
  const { store, 雲 } = 用意();
  await store.getState().listenToSessions();
  await 待つ(50);
  雲.置く(記録の道, 'ses-1', {
    id: 'ses-1',
    title: '他の端末が直した',
    date: Date.now(),
    lastModified: Date.now(),
  });
  雲.通知();
  await 待つ(100);
  assert.equal(記録を見る(store, 'ses-1').title, '他の端末が直した');
});

// ──────────────────────────────────────────────────────────────
// 保存
// ──────────────────────────────────────────────────────────────
/** 記録画面で射手を並べた状態にする */
function 射手を置く(store, 人数 = 2) {
  const 射手 = [];
  for (let i = 1; i <= 人数; i++)
    射手.push({ id: 'arc-' + i, name: '射手' + i, marks: ['○', '×', '○', '○'] });
  store.setState({ archers: 射手, shotsPerRound: 4 });
  return 射手;
}
const 新しい記録 = (store, 既存) => store.getState().sessions.find((s) => s && !既存.includes(s.id));

test('保存：手元に入り、届いたら「同期済み」になる', async () => {
  const { store, 雲 } = 用意();
  const 既存 = store.getState().sessions.map((s) => s.id);
  射手を置く(store);
  await store.getState().saveSession('新しい練習', 'メモ', true, ['#的前'], null);
  await 待つ(50);
  const s = 新しい記録(store, 既存);
  assert.ok(s, '履歴に入る');
  assert.equal(s.title, '新しい練習');
  assert.equal(s.archers.length, 2, '射手が入る');
  assert.equal(s.syncStatus, '同期済み');
  assert.ok(雲.値(記録の道, s.id), 'クラウドにも届く');
});

test('保存：記録表が片付く', async () => {
  const { store } = 用意();
  射手を置く(store);
  await store.getState().saveSession('練習', '', true, [], null);
  await 待つ(50);
  assert.deepEqual(store.getState().archers, [], '記録表が空になる');
});

test('保存：通信できないときは「未同期」で手元に残る', async () => {
  // 道場で起きたのと同じ場面。ここで記録が消えると取り返しがつかない。
  const { store, 雲 } = 用意();
  const 既存 = store.getState().sessions.map((s) => s.id);
  雲.状態.オフライン = true;
  射手を置く(store, 3);
  await store.getState().saveSession('道場の練習', '', true, [], null);
  await 待つ(50);
  const s = 新しい記録(store, 既存);
  assert.ok(s, '手元には残る');
  assert.equal(s.archers.length, 3, '射手が消えない');
  assert.equal(s.syncStatus, '未同期');
});

test('保存：送信が失われても、次の同期で送り直される', async () => {
  const { store, 雲 } = 用意();
  const 既存 = store.getState().sessions.map((s) => s.id);
  雲.状態.オフライン = true;
  射手を置く(store, 3);
  await store.getState().saveSession('道場の練習', '', true, [], null);
  await 待つ(50);
  const id = 新しい記録(store, 既存).id;
  // 送信待ちが失われた＝クラウドには届いていない
  雲.状態.オフライン = false;
  雲.消す(記録の道, id);

  await store.getState().syncSessions();
  await 待つ(50);
  assert.ok(雲.値(記録の道, id), 'クラウドへ届く');
  assert.equal(雲.値(記録の道, id).archers.length, 3, '射手も届く');
});

test('保存：部員の端末に記録中の id（前の版の loadSession の名残）が残っていても、既にある記録を上書きしない', async () => {
  // 部員の端末が、団体の保存した記録を丸ごと差し替えてしまわないための守り。上書きの道は 12/13 に消した
  //（前は記録中の id があると、その記録を書き直そうとして、個人ログインでは止めていた）。いつも新しい記録になる
  const { store, 雲 } = 用意();
  射手を置く(store, 1);
  store.setState({ activeRole: 'member', myMemberId: 'm-1', activeSessionID: 'ses-1' });
  const 元 = 雲.値(記録の道, 'ses-1').title;
  const 既存 = store.getState().sessions.map((s) => s.id);
  await store.getState().saveSession('部員が保存', '', true, [], null);
  await 待つ(50);
  assert.equal(雲.値(記録の道, 'ses-1').title, 元, 'クラウドの記録が変わった');
  const s = 新しい記録(store, 既存);
  assert.ok(s && s.title === '部員が保存', '新しい記録として保存していない');
});

// ──────────────────────────────────────────────────────────────
// 削除と復元
// ──────────────────────────────────────────────────────────────
test('削除：ゴミ箱へ移り、クラウドにも反映される', async () => {
  const { store, 雲 } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-2'), undefined, '履歴から消える');
  assert.ok(ゴミ箱を見る(store, 'ses-2'), 'ゴミ箱に入る');
  assert.deepEqual(雲.中身(記録の道), ['ses-1', 'ses-3']);
  assert.deepEqual(雲.中身(ゴミ箱の道), ['ses-2']);
});

test('削除：戻したばかりで雲のゴミ箱の写しも手元に残っている記録を消しても、ゴミ箱には 1 つだけ（2026-11-26）', async () => {
  // 戻したことが雲に届く前に雲のゴミ箱の便りが来ると、記録は履歴とゴミ箱の両方に居る。そのまま消すと
  // 前はゴミ箱に同じ記録が 2 つ並んだ（E2E のゴミ箱の巡りが重いときに iPhone で落ちた）
  const { store } = 用意();
  const 記録 = store.getState().sessions.find((一つ) => 一つ.id === 'ses-2');
  store.setState({ trash: [Object.assign({}, 記録, { syncStatus: '同期済み' })] });
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  const 同じ記録 = store.getState().trash.filter((一つ) => 一つ && 一つ.id === 'ses-2');
  assert.equal(同じ記録.length, 1, 'ゴミ箱に同じ記録が 2 つ並んだ');
  assert.equal(記録を見る(store, 'ses-2'), undefined, '履歴から消えない');
  // まとめて消すときも同じ
  const { store: 店2 } = 用意();
  const 記録2 = 店2.getState().sessions.find((一つ) => 一つ.id === 'ses-1');
  店2.setState({ trash: [Object.assign({}, 記録2, { syncStatus: '同期済み' })] });
  await 店2.getState().deleteMultipleSessions(['ses-1', 'ses-3']);
  await 待つ(50);
  assert.equal(店2.getState().trash.filter((一つ) => 一つ && 一つ.id === 'ses-1').length, 1);
  assert.equal(店2.getState().trash.filter((一つ) => 一つ && 一つ.id === 'ses-3').length, 1);
});

test('削除：通信できないときは「未同期」と「手元で捨てた印」が残る', async () => {
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  store.getState().deleteSession('ses-2');
  await 待つ(50);
  const t = ゴミ箱を見る(store, 'ses-2');
  assert.equal(t.syncStatus, '未同期');
  assert.equal(t.pendingDelete, true, '送り直しの目印が要る');
});

test('削除：送信が失われても、次の同期で送り直される', async () => {
  // 道場で実際に起きたのと同じ筋書き。
  // 通信できないあいだに削除し、送信待ちごと失われた状態を作る。
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  store.getState().deleteSession('ses-2');
  await 待つ(50);
  // 送信待ちが失われた＝クラウドには何も届いていない
  雲.状態.オフライン = false;
  雲.置く(記録の道, 'ses-2', { id: 'ses-2', title: '練習2', lastModified: 1 });
  雲.消す(ゴミ箱の道, 'ses-2');

  await store.getState().syncSessions();
  await 待つ(50);
  assert.deepEqual(雲.中身(記録の道), ['ses-1', 'ses-3'], '記録から消し直される');
  assert.deepEqual(雲.中身(ゴミ箱の道), ['ses-2'], 'ゴミ箱へ入れ直される');
});

test('削除の送り直し：部員の端末からは送らない（記録を消すのは決まりで団体だけ）', async () => {
  // 同じ端末で団体ログインのときに消し、送れないまま個人ログインに替わった筋書き
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  store.getState().deleteSession('ses-2');
  await 待つ(50);
  雲.状態.オフライン = false;
  雲.置く(記録の道, 'ses-2', { id: 'ses-2', title: '練習2', lastModified: 1 });
  雲.消す(ゴミ箱の道, 'ses-2');
  store.setState({ activeRole: 'member', myMemberId: 'mem-1' });
  const 前の数 = 雲.記録.length;
  await store.getState().syncSessions();
  await 待つ(50);
  const 消した = 雲.記録.slice(前の数).filter((x) => JSON.stringify(x).includes('ses-2'));
  assert.deepEqual(消した, [], '部員の端末が記録を消しにいった');
  assert.ok(雲.中身(記録の道).includes('ses-2'), '雲の記録はそのまま');
  store.setState({ activeRole: 'group' });
});

test('復元：ゴミ箱から戻り、クラウドにも反映される', async () => {
  const { store, 雲 } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().restoreSession('ses-2');
  await 待つ(50);
  assert.ok(記録を見る(store, 'ses-2'), '履歴へ戻る');
  assert.equal(ゴミ箱を見る(store, 'ses-2'), undefined);
  assert.deepEqual(雲.中身(記録の道), ['ses-1', 'ses-2', 'ses-3']);
  assert.deepEqual(雲.中身(ゴミ箱の道), []);
});

test('復元：戻した記録は送信が済むまで「未同期」', async () => {
  const { store, 雲 } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  雲.状態.オフライン = true;
  store.getState().restoreSession('ses-2');
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-2').syncStatus, '未同期');
});

test('復元：まとめて戻しても、通信できないときに途中で止まらない', async () => {
  // 以前は画面が1件ずつ待っていたため、オフラインだと1件目で止まっていた
  const { store, 雲 } = 用意();
  await store.getState().deleteMultipleSessions(['ses-1', 'ses-2', 'ses-3']);
  await 待つ(50);
  雲.状態.オフライン = true;
  const 開始 = Date.now();
  await store.getState().restoreTrashItems(['ses-1', 'ses-2', 'ses-3']);
  assert.ok(Date.now() - 開始 < 500, 'すぐ戻る');
  assert.equal(store.getState().sessions.length, 3, '3件とも戻る');
  assert.equal(store.getState().trash.length, 0);
});

// ──────────────────────────────────────────────────────────────
// 完全削除
// ──────────────────────────────────────────────────────────────
test('完全削除：控えに積まれ、クラウドからも消える', async () => {
  const { store, 雲 } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().emptyTrash();
  await 待つ(50);
  assert.equal(store.getState().trash.length, 0);
  assert.deepEqual(雲.中身(ゴミ箱の道), []);
  assert.ok(store.getState().permanentlyDeleted['ses-2'], '控えに残る');
});

test('完全削除：送信が失われても、消したものが戻ってこない', async () => {
  // 「オフラインで削除 → ゴミ箱を空にする」で送信待ちが失われた筋書き。
  // 控えが無いと、次の全件取得で記録が復活していた。
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().emptyTrash();
  await 待つ(50);
  // 送信待ちが失われた＝クラウドには記録が残ったまま
  雲.状態.オフライン = false;
  雲.置く(記録の道, 'ses-2', { id: 'ses-2', title: '練習2', lastModified: 1 });
  雲.消す(ゴミ箱の道, 'ses-2');

  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-2'), undefined, '画面に戻ってこない');
  assert.deepEqual(雲.中身(記録の道), ['ses-1', 'ses-3'], 'クラウドからも消し直される');
});

test('完全削除：消し終われば控えは片付く（増え続けない）', async () => {
  const { store } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().emptyTrash();
  await 待つ(50);
  assert.equal(Object.keys(store.getState().permanentlyDeleted).length, 1);
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(Object.keys(store.getState().permanentlyDeleted).length, 0, 'クラウドに無ければ手放す');
});

test('完全削除：ゴミ箱から戻したら控えから外れる', async () => {
  const { store } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().deleteTrashItems(['ses-2']);
  await 待つ(50);
  assert.ok(store.getState().permanentlyDeleted['ses-2']);
  // 別の端末が戻した想定でゴミ箱へ戻し、こちらで復元する
  store.setState({ trash: [{ id: 'ses-2', title: '練習2', date: 1, archers: [] }] });
  await store.getState().restoreSession('ses-2');
  await 待つ(50);
  assert.equal(store.getState().permanentlyDeleted['ses-2'], undefined, '控えから外れる');
  assert.ok(記録を見る(store, 'ses-2'), '戻した記録が消えない');
});

// ──────────────────────────────────────────────────────────────
// ゴミ箱のリスナー
// ──────────────────────────────────────────────────────────────
test('ゴミ箱のリスナー：まだ送れていない削除を消さない', async () => {
  // 消してしまうと送り直しの対象から外れ、次の取得で記録が復活する
  const { store, 雲 } = 用意();
  await store.getState().listenToTrash();
  await 待つ(50);
  雲.状態.オフライン = true;
  store.getState().deleteSession('ses-2');
  await 待つ(100);
  // クラウド側には届いていない状態でリスナーが動く
  雲.消す(ゴミ箱の道, 'ses-2');
  雲.通知();
  await 待つ(50);
  const t = ゴミ箱を見る(store, 'ses-2');
  assert.ok(t, 'ゴミ箱に残る');
  assert.equal(t.pendingDelete, true, '手元で捨てた印も保たれる');
});

test('ゴミ箱のリスナー：戻したばかりの記録を履歴から外さない', async () => {
  // クラウドのゴミ箱に写しが残っていても、戻した操作を打ち消してはいけない
  const { store, 雲 } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().listenToTrash();
  await 待つ(50);
  雲.状態.オフライン = true;
  store.getState().restoreSession('ses-2');
  await 待つ(100);
  雲.置く(ゴミ箱の道, 'ses-2', { id: 'ses-2', title: '練習2', lastModified: 1 });
  雲.通知();
  await 待つ(50);
  assert.ok(記録を見る(store, 'ses-2'), '履歴に残る');
});

test('ゴミ箱のリスナー：完全に消したものは出さない', async () => {
  const { store, 雲 } = 用意();
  await store.getState().deleteSession('ses-2');
  await 待つ(50);
  await store.getState().emptyTrash();
  await 待つ(50);
  await store.getState().listenToTrash();
  await 待つ(50);
  // 他の端末の都合でクラウドのゴミ箱に写しが現れても出さない
  雲.置く(ゴミ箱の道, 'ses-2', { id: 'ses-2', title: '練習2', lastModified: Date.now() });
  雲.通知();
  await 待つ(50);
  assert.equal(ゴミ箱を見る(store, 'ses-2'), undefined, 'ゴミ箱に出さない');
  assert.equal(記録を見る(store, 'ses-2'), undefined, '履歴にも出さない');
});

test('ゴミ箱のリスナー：クラウドで捨てられた記録は履歴から外す', async () => {
  // 上の守りが効きすぎて、他の端末の削除が届かなくなっていないか
  const { store, 雲 } = 用意();
  await store.getState().listenToTrash();
  await 待つ(50);
  雲.置く(ゴミ箱の道, 'ses-3', { id: 'ses-3', title: '練習3', lastModified: Date.now() });
  雲.通知();
  await 待つ(50);
  assert.ok(ゴミ箱を見る(store, 'ses-3'), 'ゴミ箱に入る');
  assert.equal(記録を見る(store, 'ses-3'), undefined, '履歴から外れる');
});

// ──────────────────────────────────────────────────────────────
// メンバー
// ──────────────────────────────────────────────────────────────
const メンバーの道 = `groups/${団体}/members`;

/** 名簿を1件持った状態を足す */
function メンバーを置く(store, 雲) {
  const m = {
    id: 'mem-1',
    name: '部員1',
    gender: '男子',
    grade: 2,
    personalId: '1234',
    lastModified: Date.now() - 86400000,
    syncStatus: '同期済み',
  };
  雲.置く(メンバーの道, m.id, Object.assign({}, m));
  store.setState({ members: [Object.assign({}, m)] });
  return m;
}
const メンバーを見る = (store, id) => store.getState().members.find((m) => m && m.id === id);

test('メンバー：変更が届いたら「同期済み」に戻る', async () => {
  const { store, 雲 } = 用意();
  メンバーを置く(store, 雲);
  store.getState().updateMember('mem-1', { name: '改名' });
  await 待つ(400); // 送信は 300ms 待ってから
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '同期済み');
  assert.equal(雲.値(メンバーの道, 'mem-1').name, '改名');
});

test('メンバー：送信中にもう一度変えたら、新しい内容に印を付けない', async () => {
  // 記録側と同じ守り。ここが崩れると、まだ届いていない氏名が同期済みに見え、
  // 次の突き合わせでクラウドの古い写しに負けて変更が消える。
  const { store, 雲 } = 用意();
  メンバーを置く(store, 雲);
  雲.状態.遅延 = 400;
  store.getState().updateMember('mem-1', { name: 'K版' });
  await 待つ(350); // 1回目の送信が飛んだ直後
  store.getState().updateMember('mem-1', { name: 'L版' });
  // K版の送信は 300+400=700ms で決着。L版の送信は 350+300=650ms に出て
  // 1050ms で決着する。その間で確かめる。
  await 待つ(420);
  assert.equal(雲.値(メンバーの道, 'mem-1').name, 'K版', 'クラウドにはK版だけ届いている');
  assert.equal(メンバーを見る(store, 'mem-1').name, 'L版');
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '未同期', 'L版に印を付けてはいけない');
  await 待つ(800);
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '同期済み');
  assert.equal(雲.値(メンバーの道, 'mem-1').name, 'L版');
});

test('メンバー：送信が失われても、次の同期で送り直される', async () => {
  const { store, 雲 } = 用意();
  const m = メンバーを置く(store, 雲);
  雲.状態.オフライン = true;
  store.getState().updateMember('mem-1', { name: 'オフ改名' });
  await 待つ(400);
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '未同期');
  // 送信待ちが失われた＝クラウドには届いていない
  雲.状態.オフライン = false;
  雲.置く(メンバーの道, 'mem-1', Object.assign({}, m));
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(雲.値(メンバーの道, 'mem-1').name, 'オフ改名', 'クラウドへ届く');
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '同期済み');
});

// ──────────────────────────────────────────────────────────────
// 逆引き表（個人ID → 部員）
//
// セキュリティルールがこの表を直接引いて所属を確かめる。名簿と食い違うと
// 部員がログインできなくなるので、ここは崩せない。
// ──────────────────────────────────────────────────────────────
const 逆引きの道 = `groups/${団体}/member_lookup`;

test('逆引き表：個人ID の無い人に 6 字の ID を逆引き表に振る。名簿の文書には置かない', async () => {
  const { store, 雲 } = 用意();
  store.setState({ members: [{ id: 'mem-1', name: '部員1', lastModified: 1 }] });
  雲.置く(メンバーの道, 'mem-1', { id: 'mem-1', name: '部員1', lastModified: 1 });
  const 振った = await store.getState().ensurePersonalIds();
  await 待つ(50);
  assert.strictEqual(振った.length, 1);
  const [個人ID] = 雲.中身(逆引きの道);
  assert.match(個人ID, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(雲.値(逆引きの道, 個人ID).memberId, 'mem-1');
  assert.ok(!('personalId' in 雲.値(メンバーの道, 'mem-1')), '名簿の文書に個人ID を書いた');
  assert.deepStrictEqual(store.getState().個人IDの表, { 'mem-1': 個人ID });
});

test('移し替え：名簿の文書に残っている個人ID は逆引き表に載せる（無ければ足す）。名簿の文書からは消さない（運営の台本で消す）', () =>
  移し替えの検査());
async function 移し替えの検査() {
  const { store, 雲 } = 用意();
  const 名簿 = [
    { id: 'mem-1', name: '部員1', personalId: 'Q2WE4R', lastModified: 1 },
    { id: 'mem-2', name: '部員2', personalId: 'K7MP3X', lastModified: 1 },
  ];
  名簿.forEach((m) => 雲.置く(メンバーの道, m.id, Object.assign({}, m)));
  雲.置く(`groups/${団体}/alumni`, 'alu-1', { id: 'alu-1', name: '卒業生', personalId: '5555' });
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'mem-2' });
  store.setState({
    members: 名簿.map((m) => Object.assign({}, m)),
    alumni: [{ id: 'alu-1', name: '卒業生', personalId: '5555' }],
  });
  const 振った = await store.getState().ensurePersonalIds();
  await 待つ(50);
  assert.deepStrictEqual(振った, [], '持っている人の ID を替えた');
  assert.deepStrictEqual(雲.中身(逆引きの道), ['K7MP3X', 'Q2WE4R'], '残っていた ID を逆引き表に足していない');
  assert.equal(雲.値(逆引きの道, 'Q2WE4R').memberId, 'mem-1');
  // 名簿の文書の個人ID は、アプリでは消さない。消すと、前の版の端末（開いたままのタブ）が名簿に個人ID が無いのを見て
  // 逆引き表を作り直し、全員の ID を消した（2026-11-07 のレビュー）。消すのは決まりを配ったあとの scripts/migrate-personal-ids.mjs
  for (const id of ['mem-1', 'mem-2'])
    assert.ok('personalId' in 雲.値(メンバーの道, id), `${id} の名簿の文書から個人ID を消した`);
  // 新しく書いた行には、新しい版の印が付く（決まりは印の無い書き込みを断る）
  assert.equal(雲.値(逆引きの道, 'Q2WE4R').形, 2, '逆引き表の行に 形: 2 が無い');
  assert.deepStrictEqual(store.getState().個人IDの表, { 'mem-1': 'Q2WE4R', 'mem-2': 'K7MP3X' });
}

test('逆引き表：消した人・卒業生に移った人の行は消える', async () => {
  const { store, 雲 } = 用意();
  雲.置く(逆引きの道, '9999', { memberId: 'mem-退部', updatedAt: 1 });
  雲.置く(逆引きの道, 'AB2CDE', { memberId: 'alu-1', updatedAt: 1 });
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'mem-1', updatedAt: 1 });
  store.setState({
    members: [{ id: 'mem-1', name: '部員1', lastModified: 1 }],
    alumni: [{ id: 'alu-1', name: '卒業生1' }],
    deletedMembers: { 'mem-退部': Date.now() },
  });
  await store.getState().syncMemberLookup();
  await 待つ(50);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['K7MP3X'], '退部した人・卒業生の分は残さない');
});

test('逆引き表：部員ロールでは読まない・書かない（決まりで持ち主だけ）', async () => {
  const { store, 雲 } = 用意();
  store.setState({ activeRole: 'member', members: [{ id: 'mem-1', name: '部員1', lastModified: 1 }] });
  await store.getState().syncMemberLookup();
  assert.deepStrictEqual(await store.getState().ensurePersonalIds(), []);
  await 待つ(50);
  assert.deepStrictEqual(雲.中身(逆引きの道), []);
});

/** 4 桁の人（mem-1）・個人ID の無い人（mem-2）・使えない形の人（mem-3）で ensurePersonalIds を流す */
async function 個人IDを振ってみる() {
  const { store, 雲 } = 用意();
  雲.置く(逆引きの道, '1234', { memberId: 'mem-1' });
  雲.置く(逆引きの道, 'あ', { memberId: 'mem-3' });
  store.setState({
    members: [
      { id: 'mem-1', name: '部員1', lastModified: 1 },
      { id: 'mem-2', name: '部員2', lastModified: 1 },
      { id: 'mem-3', name: '部員3', lastModified: 1 },
    ],
    alumni: [],
  });
  const 振った = await store.getState().ensurePersonalIds();
  await 待つ(50);
  return { 表: store.getState().個人IDの表, 振った };
}

test('個人ID：4 桁の人（12/3 から使えない）・使えない形の ID の人には、6 字で重複しない ID を振る（持ち主の端末が残りを替える）', async () => {
  const { 表, 振った } = await 個人IDを振ってみる();
  for (const id of ['mem-1', 'mem-2', 'mem-3']) assert.match(表[id], /^[A-HJKMNP-Z2-9]{6}$/, id);
  assert.equal(new Set(Object.values(表)).size, 3, '重複しない');
  assert.deepStrictEqual(振った.map((x) => x.id).sort(), ['mem-1', 'mem-2', 'mem-3']);
});

// ──────────────────────────────────────────────────────────────
// 進級・卒業
//
// 4月1日に一度だけ動く処理。手で確かめるには時計を巻き戻すしかなく、
// 間違えると名簿全員に影響する。分岐も多いので、ここは厚めに見る。
// ──────────────────────────────────────────────────────────────
const 設定の道 = `groups/${団体}/config`;

/** 学年つきの名簿をクラウドと手元に置く */
function 名簿を置く(store, 雲, 学年一覧) {
  const 名簿 = 学年一覧.map((g, i) => ({
    id: 'mem-' + (i + 1),
    name: '部員' + (i + 1),
    grade: g,
    personalId: String(1000 + i),
    lastModified: 1,
    syncStatus: '同期済み',
  }));
  名簿.forEach((m) => 雲.置く(メンバーの道, m.id, Object.assign({}, m)));
  store.setState({ members: 名簿.map((m) => Object.assign({}, m)), currentFreshmanTerm: 50 });
  return 名簿;
}
const 学年 = (雲, id) => 雲.値(メンバーの道, id).grade;

const 部員 = (雲, id) => 雲.値(メンバーの道, id);
const 今年 = new Date().getFullYear();
const 前の年度 = (new Date().getMonth() + 1 >= 4 ? 今年 : 今年 - 1) - 1;
// 進級した年はアプリが年度で書く（useScoreStore の 進級する。年度は設定の「年度の始まり」の月から。既定は 4 月）。
// 暦の年（今年）で比べると、1〜3 月に流したとき「今年度はもう進級した」となって落ちた（別の AI の点検の B4。2027-01-01 の時計で再現）
const 今年度 = 前の年度 + 1;

test('進級：1〜3年は1つ上がる', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1, 2, 3]);
  const 結果 = await store.getState().進級する([]);
  assert.deepEqual(結果, { 済んだ: true, 人数: 3 });
  assert.equal(学年(雲, 'mem-1'), 2);
  assert.equal(学年(雲, 'mem-2'), 3);
  assert.equal(学年(雲, 'mem-3'), 4);
  assert.equal(store.getState().members.find((m) => m.id === 'mem-3').grade, 4, '手元も上がる');
});

test('進級：最後の学年は卒業（学年はそのまま、在籍を卒業に、現役だった最後の年度を残す）', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [4]);
  await store.getState().進級する([]);
  assert.equal(学年(雲, 'mem-1'), 4, '学年 5 を作らない');
  assert.equal(部員(雲, 'mem-1').enrollment, '卒業');
  assert.equal(部員(雲, 'mem-1').leftYear, 前の年度);
  assert.equal(store.getState().members[0].enrollment, '卒業', '手元も卒業');
});

test('進級：窓で選んだ人（上げない・卒業しない）はそのまま', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [2, 4, 4]);
  await store.getState().進級する(['mem-1', 'mem-2']);
  assert.equal(学年(雲, 'mem-1'), 2, '上げない');
  assert.equal(部員(雲, 'mem-2').enrollment, undefined, '卒業しない');
  assert.equal(部員(雲, 'mem-3').enrollment, '卒業');
});

test('進級：その他・卒業生（前の形の 5）・退部した人は据え置き', async () => {
  // 「その他」は現役扱いだが進級も卒業もしない、という仕様
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [0, 5, 2]);
  雲.置く(メンバーの道, 'mem-3', Object.assign({}, 部員(雲, 'mem-3'), { enrollment: '退部' }));
  const 結果 = await store.getState().進級する([]);
  assert.equal(結果.人数, 0);
  assert.equal(学年(雲, 'mem-1'), 0);
  assert.equal(学年(雲, 'mem-2'), 5, '6年生を作らない');
  assert.equal(学年(雲, 'mem-3'), 2);
});

test('進級：学年が空や数値でないものは据え置き', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [null, '', 'ふりがな']);
  await store.getState().進級する([]);
  assert.equal(学年(雲, 'mem-1'), null);
  assert.equal(学年(雲, 'mem-2'), '');
  assert.equal(学年(雲, 'mem-3'), 'ふりがな', '勝手に1年にしない');
});

test('進級：高専（5 年）は 4 年が 5 年へ上がり、5 年が卒業', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [4, 5]);
  store.setState({ groupType: 'kosen5' });
  try {
    await store.getState().進級する([]);
    assert.equal(学年(雲, 'mem-1'), 5);
    assert.equal(部員(雲, 'mem-1').enrollment, undefined);
    assert.equal(部員(雲, 'mem-2').enrollment, '卒業');
  } finally {
    store.setState({ groupType: null });
  }
});

test('進級：期を使う団体だけ現在の期が1つ進む。進級した年を書き、古い版の自動進級を切る', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  雲.置く(設定の道, 'app_settings', { useTerm: true, currentFreshmanTerm: 50, lastPromotionYear: 前の年度 });
  await store.getState().進級する([]);
  const 設定 = 雲.値(設定の道, 'app_settings');
  assert.equal(設定.currentFreshmanTerm, 51);
  assert.equal(設定.lastPromotionYear, 今年度);
  assert.equal(設定.autoPromotionEnabled, false);
  assert.equal(store.getState().進級待ちの年, null, '窓を閉じる');

  const 次 = 用意();
  名簿を置く(次.store, 次.雲, [1]);
  次.雲.置く(設定の道, 'app_settings', {
    useTerm: false,
    currentFreshmanTerm: 1,
    lastPromotionYear: 前の年度,
  });
  await 次.store.getState().進級する([]);
  assert.equal(次.雲.値(設定の道, 'app_settings').currentFreshmanTerm, 1, '期を使わない団体の期は動かさない');
});

test('進級：手元にしか無い（送る前の）部員を名簿から落とさない', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  store.setState({
    members: [...store.getState().members, { id: 'mem-new', name: '新入生', grade: 1, syncStatus: '未同期' }],
  });
  await store.getState().進級する([]);
  const 新入生 = store.getState().members.find((m) => m.id === 'mem-new');
  assert.ok(新入生, '残る');
  assert.equal(新入生.grade, 1, '雲に無い人は上げない（入ったばかりの 1 年生）');
});

test('進級：通信できないときは何もしない', async () => {
  // 途中まで進んで名簿が壊れるより、次につながったときにやり直すほうがよい。
  // 手元だけ進級してクラウドが元のままだと、端末ごとに学年が食い違う。
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1, 2]);
  const 期 = store.getState().currentFreshmanTerm;
  store.setState({ isNetworkOnline: false });
  const 結果 = await store.getState().進級する([]);
  assert.ok(結果.誤り, '画面に出す文を返す');
  assert.equal(学年(雲, 'mem-1'), 1, 'クラウドの学年が動かない');
  assert.equal(学年(雲, 'mem-2'), 2);
  const 手元 = store.getState().members;
  assert.equal(手元.find((m) => m.id === 'mem-1').grade, 1, '手元の学年も動かない');
  assert.equal(手元.find((m) => m.id === 'mem-2').grade, 2);
  assert.equal(store.getState().currentFreshmanTerm, 期, '現在の期も動かない');
});

test('進級：同じ年に二度は動かない（ほかの端末で先に押されていた）', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  雲.置く(設定の道, 'app_settings', { lastPromotionYear: 今年 });
  store.setState({ 進級待ちの年: 今年 });
  const 結果 = await store.getState().進級する([]);
  assert.deepEqual(結果, { 済んでいた: true });
  assert.equal(学年(雲, 'mem-1'), 1, '二重に上がらない');
  assert.equal(store.getState().進級待ちの年, null, '窓を閉じる');
});

test('進級：名簿を読んでいるあいだに、ほかの端末が進級を済ませたら書かない（2026-12-30）', async () => {
  // 前は、設定を読んだあと・名簿を読む前にほかの端末が済ませると、上がったあとの学年をもう 1 つ上げた
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  雲.置く(設定の道, 'app_settings', {
    lastPromotionYear: 今年度 - 1,
    useTerm: true,
    currentFreshmanTerm: 50,
  });
  const 元 = 雲.api.getDocsFromServer;
  雲.api.getDocsFromServer = (集まり) => {
    雲.置く(メンバーの道, 'mem-1', Object.assign({}, 部員(雲, 'mem-1'), { grade: 2 }));
    雲.置く(設定の道, 'app_settings', {
      lastPromotionYear: 今年度,
      useTerm: true,
      currentFreshmanTerm: 51,
    });
    return 元(集まり);
  };
  try {
    assert.deepEqual(await store.getState().進級する([]), { 済んでいた: true });
  } finally {
    雲.api.getDocsFromServer = 元;
  }
  assert.equal(学年(雲, 'mem-1'), 2, '2 学年上がらない');
  assert.equal(雲.値(設定の道, 'app_settings').currentFreshmanTerm, 51, '期も 2 つ進まない');
  assert.equal(store.getState().進級待ちの年, null);
});

test('進級：500 人を超えても、全員と「済んだ」の印を 1 回でまとめて書く（途中まで上がった形を作らない）', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, Array(650).fill(1));
  const 前の数 = 雲.記録.length;
  assert.deepEqual(await store.getState().進級する([]), { 済んだ: true, 人数: 650 });
  const 書いた = 雲.記録.slice(前の数).filter((一件) => /transaction|commit|batch/i.test(一件.種別));
  assert.equal(書いた.length, 1, '1 回で書く');
  assert.equal(書いた[0].操作.length, 651);
  assert.equal(学年(雲, 'mem-650'), 2);
});

test('全部の取り込み：読んでいる間に届いた記録を外さず、新しい版を古い答えで戻さない（2026-12-30）', async () => {
  const { store, 雲 } = 用意();
  const 記録の道 = `groups/${store.getState().activeGroupId}/sessions`;
  const 今 = Date.now();
  const 形 = (id, 題, 時) => ({
    id,
    title: 題,
    date: 今,
    lastModified: 時,
    archers: [],
    syncStatus: '同期済み',
  });
  雲.置く(記録の道, '直した', 形('直した', '古い版', 今 - 60000));
  store.setState({
    sessions: [形('直した', '古い版', 今 - 60000), 形('消えた', '雲で消えた', 今 - 60000)],
  });
  const 元 = 雲.api.getDocs;
  雲.api.getDocs = async (問い) => {
    const 返り = await 元(問い);
    // 1 つ読み終えるたびに、同期・見張りがほかの端末の保存を手元へ入れた形
    store.setState((前) => ({
      sessions: [形('直した', '新しい版', 今), 形('届いた', 'いま保存', 今)].concat(
        前.sessions.filter((記) => 記.id === '消えた')
      ),
    }));
    return 返り;
  };
  try {
    await store.getState().fetchAndOverwriteFromCloud();
  } finally {
    雲.api.getDocs = 元;
  }
  const 題 = Object.fromEntries(
    store
      .getState()
      .sessions.filter((記) => !/^ses-/.test(記.id))
      .map((記) => [記.id, 記.title])
  );
  assert.deepEqual(題, { 直した: '新しい版', 届いた: 'いま保存' }, '始めから在って雲に無い物だけを外す');
});

for (const 道 of ['fetchAndOverwriteFromCloud', 'syncSessions'])
  test(`${道}：読んでいる間にほかの端末が戻した記録・消したメンバーを、古い答えで元に戻さない（2026-12-31）`, async () => {
    const { store, 雲 } = 用意();
    const 団体の道 = `groups/${store.getState().activeGroupId}`;
    const 時 = Date.now() - 60000;
    const 戻した = {
      id: '戻した',
      title: 'ゴミ箱から戻した',
      date: 時,
      lastModified: 時,
      trashedAt: 時,
      archers: [],
      syncStatus: '同期済み',
    };
    const 消えた人 = { id: '消えた人', name: '消した人', lastModified: 時, syncStatus: '同期済み' };
    雲.置く(`${団体の道}/trash`, '戻した', 戻した);
    雲.置く(`${団体の道}/members`, '消えた人', 消えた人);
    store.setState({ trash: [戻した], members: [消えた人], sessions: [] });
    const 元 = 雲.api.getDocs;
    雲.api.getDocs = async (問い) => {
      const 返り = await 元(問い);
      // 読み終えるたびに、見張りがほかの端末の「戻す」「消す」を手元へ入れた形
      store.setState({
        trash: [],
        members: [],
        sessions: [Object.assign({}, 戻した, { trashedAt: undefined, lastModified: Date.now() })],
      });
      return 返り;
    };
    try {
      await store.getState()[道]();
    } finally {
      雲.api.getDocs = 元;
    }
    const s = store.getState();
    assert.ok(
      s.sessions.some((記) => 記.id === '戻した'),
      '戻した記録が履歴から消えた'
    );
    assert.ok(!s.trash.some((記) => 記.id === '戻した'), 'ゴミ箱に入れ直した');
    assert.ok(!s.members.some((人) => 人.id === '消えた人'), '消したメンバーが戻った');
  });

test('設定：電波が無いときに変えた期と順位の基準も送り待ちに積む（前は手元だけ変え、雲の値に戻された。2026-12-30）', async () => {
  const { store, 雲 } = 用意();
  雲.置く(設定の道, 'app_settings', { currentFreshmanTerm: 50 });
  雲.状態.オフライン = true;
  store.setState({ isNetworkOnline: false, currentFreshmanTerm: 50 });
  const 前の数 = 雲.記録.length;
  store.getState().updateCurrentFreshmanTerm(51);
  store.getState().setAnalysisRankingSetting('month', { type: 'count', value: 20 });
  await 待つ(20);
  const 積んだ = 雲.記録.slice(前の数).filter((一件) => 一件.種別 === 'setDoc');
  assert.equal(積んだ.length, 2, '送り待ちに積んでいない');
  assert.equal(積んだ[0].操作[0].値.currentFreshmanTerm, 51);
  // 変えた 1 つだけ（全部を送ると、ほかの端末が変えた別の期間の基準を、遅れて届いた古い値で戻す）
  assert.deepEqual(積んだ[1].操作[0].値.analysisRankingSettings, { month: { type: 'count', value: 20 } });
});

test('進級の確かめ：記録が無いときは基準年を控えるだけで、窓も出さない', async () => {
  // これが無いと、初めて使う団体がいきなり進級の窓を出してしまう
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1, 2]);
  await store.getState().checkAndAutoIncrementGrades();
  await 待つ(50);
  assert.equal(学年(雲, 'mem-1'), 1, '進級しない');
  assert.ok(雲.値(設定の道, 'app_settings').lastPromotionYear, '基準年だけ控える');
  assert.equal(store.getState().進級待ちの年, null);
});

test('進級の確かめ：去年進級した団体は、4 月からは窓を出す（学年は押すまで動かない）', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  // 前の版で「4月1日の自動進級」を入れていた団体
  雲.置く(設定の道, 'app_settings', { lastPromotionYear: 今年 - 1, autoPromotionEnabled: true });
  const 四月以降 = new Date().getMonth() + 1 >= 4;
  await store.getState().checkAndAutoIncrementGrades();
  await 待つ(50);
  assert.equal(学年(雲, 'mem-1'), 1, '自動では進級しない');
  assert.equal(store.getState().進級待ちの年, 四月以降 ? 今年 : null);
});

test('進級の確かめ：進級の確認を切っていれば窓を出さない', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  雲.置く(設定の道, 'app_settings', { lastPromotionYear: 今年 - 1, promotionCheck: false });
  await store.getState().checkAndAutoIncrementGrades();
  await 待つ(50);
  assert.equal(store.getState().進級待ちの年, null);
  assert.equal(store.getState().promotionCheck, false);
});

test('進級の確かめ：雲に届かず端末の控え（古い形）から答えたときは、何も決めず何も書かない（12/13 の点検）', async () => {
  // 控えは、進級した年も段 1 の項目も無い古い形。雲には去年の進級の年（今年の進級を待っている）と、ほかの端末が切った
  // 進級の確認がある。控えのまま「進級した年が無い」と決めて今年を書くと、その年の進級の窓が出なくなり、古い版の項目を
  // 書き足すと切った進級の確認を入れ直した
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  const 雲の設定 = {
    lastPromotionYear: 前の年度,
    promotionCheck: false,
    useTerm: true,
    autoPromotionEnabled: false,
  };
  雲.置く(設定の道, 'app_settings', Object.assign({}, 雲の設定));
  store.setState({ lastPromotionYear: 前の年度, promotionCheck: false, 進級待ちの年: null });
  const 元のgetDoc = 雲.api.getDoc;
  雲.api.getDoc = (参照) =>
    参照.道 === 設定の道 && 参照.id === 'app_settings'
      ? {
          exists: () => true,
          data: () => ({ currentFreshmanTerm: 50 }),
          id: 'app_settings',
          metadata: { fromCache: true },
        }
      : 元のgetDoc(参照);
  const 前の数 = 雲.記録.length;
  try {
    await store.getState().checkAndAutoIncrementGrades();
    await 待つ(50);
  } finally {
    雲.api.getDoc = 元のgetDoc;
  }
  assert.strictEqual(雲.記録.length, 前の数, '控えの答えで雲に書いた');
  assert.deepStrictEqual(雲.値(設定の道, 'app_settings'), 雲の設定, '雲の設定が変わった');
  assert.strictEqual(
    store.getState().lastPromotionYear,
    前の年度,
    '手元の進級した年を控えの答えで書き換えた'
  );
  assert.strictEqual(store.getState().promotionCheck, false, '手元の進級の確認を控えの答えで入れ直した');
});

test('進級の確かめ：段 1 より前の団体には項目を書き足し、古い版の自動進級を切る（団体ログインのときだけ）', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1]);
  雲.置く(設定の道, 'app_settings', { lastPromotionYear: 今年 - 1, currentFreshmanTerm: 53 });
  await store.getState().checkAndAutoIncrementGrades();
  await 待つ(50);
  const 設定 = 雲.値(設定の道, 'app_settings');
  assert.equal(設定.autoPromotionEnabled, false);
  assert.equal(設定.promotionCheck, true, '前の既定（自動進級が入）を引き継ぐ');
  assert.equal(設定.useTerm, true, '期を 2 以上に決めてある団体は期を使う');

  const 部員の端末 = 用意();
  名簿を置く(部員の端末.store, 部員の端末.雲, [1]);
  部員の端末.store.setState({ activeRole: 'member' });
  部員の端末.雲.置く(設定の道, 'app_settings', { lastPromotionYear: 今年 - 1 });
  await 部員の端末.store.getState().checkAndAutoIncrementGrades();
  await 待つ(50);
  assert.equal(
    部員の端末.雲.値(設定の道, 'app_settings').promotionCheck,
    undefined,
    '部員の端末からは書かない'
  );
});

test('設定：期を直しても、進級した年とタグの候補は送らない（写しの古い端末で戻さない。12/12）', async () => {
  // ほかの端末で今年度の進級が済んだのに、この端末の写しはまだ去年のまま（進級の直後・電波が無く送るのが遅れた）。
  // 前はここで期を直すと進級した年も手元の値で送り、雲が去年に戻って、もう一度進級できた
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [2]);
  雲.置く(設定の道, 'app_settings', {
    lastPromotionYear: 今年度,
    currentFreshmanTerm: 54,
    useTerm: true,
    tagTemplates: ['#試合', '#新しい目印'],
  });
  store.setState({ lastPromotionYear: 今年度 - 1, currentFreshmanTerm: 53, tagTemplates: ['#試合'] });
  await store.getState().updateCurrentFreshmanTerm(55);
  const 設定 = 雲.値(設定の道, 'app_settings');
  assert.equal(設定.currentFreshmanTerm, 55, '直した期は届く');
  assert.equal(設定.lastPromotionYear, 今年度, '進級した年を戻さない');
  assert.deepEqual(設定.tagTemplates, ['#試合', '#新しい目印'], 'ほかの端末が足したタグの候補を戻さない');
  const 結果 = await store.getState().進級する([]);
  assert.ok(結果.済んでいた, '今年度の進級は済んだまま（もう一度進級しない）');
  assert.equal(学年(雲, 'mem-1'), 2, '学年が 2 回上がらない');
});

test('設定：タグの候補を直しても、期は送らない（団体の端末でも。12/12）', async () => {
  const { store, 雲 } = 用意();
  雲.置く(設定の道, 'app_settings', { currentFreshmanTerm: 55, tagTemplates: ['#試合'] });
  store.setState({ currentFreshmanTerm: 54, tagTemplates: ['#試合'] });
  await store.getState().addTagTemplate('記録会');
  const 設定 = 雲.値(設定の道, 'app_settings');
  assert.deepEqual(設定.tagTemplates, ['#試合', '#記録会']);
  assert.equal(設定.currentFreshmanTerm, 55, 'ほかの端末が直した期（進級で進んだ期）を戻さない');
});

test('設定：タグの候補を足す・消すとき、ほかの端末が足した候補を古い一覧で消さない（1 つずつ送る。12/13 の点検）', async () => {
  // この端末の一覧は、ほかの端末が「#合宿」を足す前のまま。前は一覧を丸ごと送り、雲の「#合宿」を消した
  const { store, 雲 } = 用意();
  雲.置く(設定の道, 'app_settings', { tagTemplates: ['#試合', '#合宿'] });
  store.setState({ tagTemplates: ['#試合'] });
  await store.getState().addTagTemplate('記録会');
  assert.deepEqual(雲.値(設定の道, 'app_settings').tagTemplates, ['#試合', '#合宿', '#記録会'], '足すとき');
  await store.getState().removeTagTemplate('#試合');
  assert.deepEqual(雲.値(設定の道, 'app_settings').tagTemplates, ['#合宿', '#記録会'], '消すとき');
  assert.deepEqual(
    store.getState().tagTemplates,
    ['#記録会'],
    '手元はこの端末の一覧のまま（次の同期でそろう）'
  );
});

test('設定：初めからあるタグのまま（雲に候補がまだ無い）で 1 つ足す・消すと、残りのタグも雲に入る（12/31）', async () => {
  // 登録したばかりの団体の設定にはタグの候補が無い。前は足した 1 つだけ（消したときは空）が雲に入り、
  // それを受け取った全部の端末から、初めからある 5 つが消えた
  const 始め = 用意().store.getState().tagTemplates;
  assert.equal(始め.length, 5);
  for (const [する, 期待] of [
    [(店) => 店.addTagTemplate('記録会'), [...始め, '#記録会']],
    [(店) => 店.removeTagTemplate('#合宿'), 始め.filter((タグ) => タグ !== '#合宿')],
  ]) {
    const { store, 雲 } = 用意();
    雲.置く(設定の道, 'app_settings', { groupType: 'university', promotionCheck: true });
    await する(store.getState());
    assert.deepEqual(雲.値(設定の道, 'app_settings').tagTemplates, 期待);
    assert.deepEqual(store.getState().tagTemplates, 期待);
  }
});

test('設定：電波が無くても、団体の種類を変えると、無くなる学年の人がその場で「その他」になる（12/31）', async () => {
  // 前は雲の返事を待ってから学年を直した。電波が無いと返事が来ないので、戻る前にアプリを閉じると学年がそのまま残った
  const { store, 雲 } = 用意();
  store.setState({
    groupType: 'univ4',
    isNetworkOnline: false,
    members: [
      { id: 'm1', name: '四年', grade: 4, status: 'active' },
      { id: 'm2', name: '二年', grade: 2, status: 'active' },
    ],
  });
  雲.api.setDoc = () => new Promise(() => {}); // 電波が無いと返事が来ない
  store.getState().setGroupType('school3');
  await 待つ(20);
  assert.deepEqual(
    store.getState().members.map((人) => 人.grade),
    [0, 2]
  );
});

test('設定：電波の無いときに足したタグの候補も送り待ちに積み、次の同期で消えない（12/13 の点検）', async () => {
  // 前は電波が無いと送らず手元だけ変え、次の同期で雲の一覧（足す前）に戻されて消えた
  const { store, 雲 } = 用意();
  雲.置く(設定の道, 'app_settings', { tagTemplates: ['#試合'], lastPromotionYear: 今年度 });
  store.setState({ tagTemplates: ['#試合'], isNetworkOnline: false });
  雲.状態.オフライン = true;
  try {
    await store.getState().addTagTemplate('合宿');
  } finally {
    雲.状態.オフライン = false;
  }
  store.setState({ isNetworkOnline: true });
  await store.getState().checkAndAutoIncrementGrades();
  await 待つ(50);
  assert.deepEqual(store.getState().tagTemplates, ['#試合', '#合宿'], '次の同期で消えた');
  assert.deepEqual(雲.値(設定の道, 'app_settings').tagTemplates, ['#試合', '#合宿']);
});

// ──────────────────────────────────────────────────────────────
// 突き合わせ
// ──────────────────────────────────────────────────────────────
test('全件取得：ゴミ箱にあるものを履歴に出さない', async () => {
  // 削除の送信が途中で終わると、クラウドの記録とゴミ箱の両方に同じものが
  // 残る。このとき履歴に出してしまうと、消したはずの記録が復活して見える。
  const { store, 雲 } = 用意();
  雲.置く(ゴミ箱の道, 'ses-2', { id: 'ses-2', title: '練習2', lastModified: Date.now() });
  assert.ok(雲.中身(記録の道).includes('ses-2'), '記録側にも残っている状態を作る');
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-2'), undefined, '履歴に出さない');
  assert.ok(ゴミ箱を見る(store, 'ses-2'), 'ゴミ箱には出す');
});

test('全件取得：送信前の編集をクラウドの古い写しで上書きしない', async () => {
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  await store.getState().updateSession('ses-1', { title: '手元の編集' });
  await 待つ(900);
  雲.状態.オフライン = false; // 送信は失われたまま
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-1').title, '手元の編集', '編集が消えない');
});

test('全件取得：端末の時計が遅れていても、送信前の編集が消えない', async () => {
  // 手元の日時は端末の時計、クラウドの日時はサーバー時刻。端末の時計が
  // 数秒でも遅れていると「クラウドのほうが新しい」と判定され、直したばかりの
  // 内容が黙って元に戻っていた（しかも送信タイマーが戻された内容を送るため
  // 永久に失われる）。管理者モードでの履歴の編集が該当する。
  const { store, 雲 } = 用意();
  雲.置く(記録の道, 'ses-1', {
    id: 'ses-1',
    title: 'クラウドの内容',
    date: 1000,
    lastModified: Date.now() + 3000, // 端末の時計が3秒遅れている状態と同じ
    archers: [],
  });
  await store.getState().updateSession('ses-1', { title: '直したばかり' });
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '未同期');
  await store.getState().fetchAndOverwriteFromCloud(); // 送信の前に割り込む
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-1').title, '直したばかり', '編集が残る');
  await 待つ(900); // 送信タイマーが発火する
  assert.equal(雲.値(記録の道, 'ses-1').title, '直したばかり', 'クラウドへも届く');
});

test('同期：端末の時計が遅れていても、送信前の編集が消えない', async () => {
  const { store, 雲 } = 用意();
  雲.置く(記録の道, 'ses-1', {
    id: 'ses-1',
    title: 'クラウドの内容',
    date: 1000,
    lastModified: Date.now() + 3000,
    archers: [],
  });
  await store.getState().updateSession('ses-1', { title: '直したばかり' });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-1').title, '直したばかり');
  await 待つ(900);
  assert.equal(雲.値(記録の道, 'ses-1').title, '直したばかり');
});

test('全件取得：送信が済んでいれば、他の端末の新しい編集を受け取る', async () => {
  // 上の守りが効きすぎて、他の端末の編集が届かなくなっていないか
  const { store, 雲 } = 用意();
  雲.置く(記録の道, 'ses-1', {
    id: 'ses-1',
    title: '他の端末が直した',
    date: 1000,
    lastModified: Date.now() + 3000,
    archers: [],
  });
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-1').title, '他の端末が直した');
});

test('同期：送信できていない記録を送り直す', async () => {
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  await store.getState().updateSession('ses-1', { title: '未送信' });
  await 待つ(900);
  雲.状態.オフライン = false;
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(雲.値(記録の道, 'ses-1').title, '未送信', 'クラウドへ届く');
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '同期済み');
});

// ──────────────────────────────────────────────────────────────
// 見張りの窓の外の記録
// ──────────────────────────────────────────────────────────────
test('見張り：30日より前の記録は、見張りが動いても手元から消えない', async () => {
  // 見張りは直近30日・最大100件しか受け取らない。手元にあってその中に無い記録を
  // 「クラウドで消された」と一律に落としていたせいで、古い記録が履歴から消えていた
  const { store, 雲 } = 用意();
  const 今 = Date.now();
  const 古い = {
    id: 'ses-old',
    title: '40日前の練習',
    date: 今 - 40 * 86400000,
    lastModified: 今 - 40 * 86400000,
    serverCreatedTime: 今 - 40 * 86400000,
    syncStatus: '同期済み',
    archers: [],
  };
  雲.置く(記録の道, 古い.id, Object.assign({}, 古い));
  store.setState({ sessions: [...store.getState().sessions, Object.assign({}, 古い)] });
  await store.getState().listenToSessions();
  await 待つ(50);
  assert.ok(記録を見る(store, 'ses-old'), '40日前の記録が消えた');
  // 他の人の保存で見張りがもう一度動いても消えない
  雲.置く(記録の道, 'ses-9', { id: 'ses-9', title: '誰かの保存', date: 今, lastModified: 今 });
  雲.通知();
  await 待つ(100);
  assert.ok(記録を見る(store, 'ses-old'), '見張りが動いたら消えた');
  assert.ok(記録を見る(store, 'ses-9'), '新しい記録は届く');
});

// 前は「雲に在った印（serverCreatedTime）が付いていれば、見張りの窓から消えたら落とす」
// 分岐と、その印を手で付けた検査があった。印はどの版も書いておらず（5 月に復元した元の
// 圧縮コードでも読むだけ）、実際の端末では働いていなかったので分岐ごと外した（2026-09-24）。
// 雲で消えた記録は、ゴミ箱へ移ったこと（ゴミ箱の見張り）と、全件のそろえ直しで手元から外れる
test('見張り：ゴミ箱を通らずクラウドから消えた記録は、見張りでは落とさず、全件のそろえ直しで外れる', async () => {
  const { store, 雲 } = 用意();
  for (const s of store.getState().sessions) 雲.置く(記録の道, s.id, Object.assign({}, s));
  await store.getState().listenToSessions();
  await 待つ(50);
  雲.消す(記録の道, 'ses-2');
  雲.通知();
  await 待つ(100);
  assert.ok(記録を見る(store, 'ses-2'), '見張りの窓の外と見分けられないので、見張りでは落とさない');
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.ok(!記録を見る(store, 'ses-2'), '全件のそろえ直しで外れていない');
  assert.ok(記録を見る(store, 'ses-1'));
});

// ──────────────────────────────────────────────────────────────
// 個人ログインでの保存（電波が弱いとき）
// ──────────────────────────────────────────────────────────────
// 以前は「雲にすでにある記録か」を getDoc で確かめてから手元に確定していた。
// 電波が弱い（つながっているのに応答が来ない）と getDoc が返らず、保存が
// 終わらないまま記録表が残り、もう一度押せてしまった（2026-09-19）。
test('個人ログインの保存：雲が応答しなくても、手元にすぐ確定する', async () => {
  const { store, 雲 } = 用意();
  store.setState({ activeRole: 'member', myMemberId: 'm-1' });
  雲.状態.オフライン = true;
  雲.api.getDoc = () => new Promise(() => {}); // 応答が来ない
  const 既存 = store.getState().sessions.map((s) => s.id);
  射手を置く(store);
  let 終わった = false;
  store
    .getState()
    .saveSession('弱い電波', '', true, [], null)
    .then(() => (終わった = true));
  await 待つ(50);
  assert.ok(終わった, '保存が終わらない（雲の応答を待っている）');
  assert.equal(store.getState().archers.length, 0, '記録表が片付いていない');
  const s = 新しい記録(store, 既存);
  assert.ok(s, '履歴に入っていない');
  assert.equal(s.syncStatus, '未同期');
});

// ──────────────────────────────────────────────────────────────
// 同じものを何度も読まない・書かない
// ──────────────────────────────────────────────────────────────
test('リスナー：同じ中身が届いたときは、記録の配列を差し替えない（描き直し・控えの書き直しを起こさない）', async () => {
  const { store, 雲 } = 用意();
  await store.getState().listenToSessions();
  await 待つ(50);
  const 前 = store.getState().sessions;
  雲.通知(); // 何も変えずにもう一度届く（起動時の全件取得のあとと同じ）
  await 待つ(100);
  assert.strictEqual(store.getState().sessions, 前, '同じ中身なのに配列が差し替わっている');
  // 変わっていれば差し替わる
  雲.置く(記録の道, 'ses-1', { id: 'ses-1', title: '直した', date: Date.now(), lastModified: Date.now() });
  雲.通知();
  await 待つ(100);
  assert.notStrictEqual(store.getState().sessions, 前);
  assert.equal(記録を見る(store, 'ses-1').title, '直した');
});

test('起動時の同期（取りに行かない）：雲から取らずに、送れていない記録だけ送り直す', async () => {
  const { store, 雲 } = 用意();
  let 取りに行った = 0;
  const 元 = 雲.api.getDocs;
  // 数えるのは記録・名簿・ゴミ箱・卒業生の 4 つ。逆引き表の手入れ（ensurePersonalIds）は別の仕組み
  雲.api.getDocs = (...a) => {
    if (/[/](sessions|members|trash|alumni)$/.test((a[0] && a[0].道) || '')) 取りに行った++;
    return 元(...a);
  };
  // 電波が無いときに保存した記録が手元にある
  store.setState({
    sessions: [
      {
        id: 'ses-off',
        title: '電波なしの保存',
        date: Date.now(),
        lastModified: Date.now(),
        syncStatus: '未同期',
        archers: [],
      },
      ...store.getState().sessions,
    ],
  });
  await store.getState().syncSessions({ 取りに行かない: true });
  await 待つ(50);
  assert.equal(取りに行った, 0, '取りに行かないと言ったのに取りに行っている');
  assert.ok(雲.値(記録の道, 'ses-off'), '送れていない記録が送り直されていない');
  assert.equal(記録を見る(store, 'ses-off').syncStatus, '同期済み');
  // 何も言わなければ取りに行く（5 分ごとの保険）
  await store.getState().syncSessions();
  assert.ok(取りに行った > 0);
});

// ──────────────────────────────────────────────────────────────
// 差分の同期（前回から変わったものだけ取りにいく）
// ──────────────────────────────────────────────────────────────

test('差分の同期：ほかの端末の編集（lastModified が日時型）を取ってくる', async () => {
  // 境目を数で渡していたころは、日時型の lastModified に 1 件も当たらなかった
  //（Firestore の範囲の問い合わせは同じ型にしか当たらない。偽物も同じにしてある）
  const { store, 雲 } = 用意();
  const 今 = Date.now();
  store.setState({ lastSyncTime: 今 - 60000 });
  雲.置く(
    記録の道,
    'ses-1',
    Object.assign({}, 雲.値(記録の道, 'ses-1'), {
      title: 'ほかの端末で直した',
      lastModified: new 偽の日時(今),
    })
  );
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-1').title, 'ほかの端末で直した');
  assert.equal(typeof 記録を見る(store, 'ses-1').lastModified, 'number', '手元はミリ秒で持つ');
});

test('まとめて消す：300 件（1 件で 2 操作）でも、1 回 500 件を超えずに全部クラウドへ届く', async () => {
  const { store, 雲 } = 用意(300);
  const ids = store.getState().sessions.map((s) => s.id);
  await store.getState().deleteMultipleSessions(ids);
  await 待つ(100);
  assert.deepEqual(雲.中身(記録の道), [], '記録は全部消える');
  assert.equal(雲.中身(ゴミ箱の道).length, 300, 'ゴミ箱に全部入る');
  for (const 回 of 雲.記録.filter((x) => x.種別 === 'batch'))
    assert.ok(回.操作.length <= 500, `1 回に ${回.操作.length} 件`);
});

test('全件取得：電波が無く端末の控えから答えたときは、控えに無い手元の記録を消さない', async () => {
  // 控えに無い＝雲に無い、ではない。消すと差分の同期では戻らなかった（2026-10-15、Gemini の見直し）
  const { store, 雲 } = 用意();
  store.setState({
    sessions: [
      ...store.getState().sessions,
      {
        id: 'ses-old',
        title: '古い練習',
        date: 1000,
        lastModified: 1000,
        syncStatus: '同期済み',
        archers: [],
      },
    ],
    permanentlyDeleted: { 'ses-gone': Date.now() },
  });
  雲.状態.控えから答える = true;
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.ok(記録を見る(store, 'ses-old'), '控えに無い古い記録が消えた');
  assert.ok(store.getState().permanentlyDeleted['ses-gone'], '完全削除の控えを捨てた（よみがえる）');
  // 雲から読めたときは、これまでどおり雲に無いものを外す
  雲.状態.控えから答える = false;
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(記録を見る(store, 'ses-old'), undefined, '雲から読めたのに外さない');
});

test('復元：手元に同じ記録が残っていても（未同期のまま別の端末で捨てられた）二重にならず、届けば同期済みになる', async () => {
  const { store, 雲 } = 用意();
  const 元 = 記録を見る(store, 'ses-1');
  store.setState({ trash: [Object.assign({}, 元, { syncStatus: '同期済み' })] });
  await store.getState().restoreSession('ses-1');
  await 待つ(50);
  assert.equal(store.getState().sessions.filter((s) => s.id === 'ses-1').length, 1, '二重になった');
  assert.equal(記録を見る(store, 'ses-1').syncStatus, '同期済み', '届いたのに未同期のまま');
  assert.equal(雲.値(記録の道, 'ses-1').syncStatus, '同期済み', '雲に未同期と書いた');
});

test('履歴の編集：射手を直したら名前の一覧（archerNames）も作り直す', async () => {
  const { store } = 用意();
  await store
    .getState()
    .updateSession('ses-1', { archers: [{ id: 'a1', name: '差し替えた人', marks: ['○'] }] });
  assert.deepEqual(記録を見る(store, 'ses-1').archerNames, ['差し替えた人']);
});

test('進級：院生もいる部は、選んだ 4 年が M1 へ、ほかの 4 年と M2 は卒業', async () => {
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [4, 4, 6]);
  store.setState({ groupType: 'univGrad' });
  try {
    await store.getState().進級する({ 'mem-1': '院へ' });
    assert.equal(学年(雲, 'mem-1'), 5, 'M1 へ');
    assert.equal(部員(雲, 'mem-1').enrollment, undefined);
    assert.equal(部員(雲, 'mem-2').enrollment, '卒業');
    assert.equal(部員(雲, 'mem-3').enrollment, '卒業', 'M2 は卒業');
  } finally {
    store.setState({ groupType: null });
  }
});

test('部員の端末：届かなかった自分の弓具は、弓具だけ送り直す（団体が直した名前を戻さない）', async () => {
  const { store, 雲 } = 用意();
  const m = メンバーを置く(store, 雲);
  store.setState({ activeRole: 'member', myMemberId: 'mem-1' });
  雲.状態.オフライン = true;
  store.getState().addEquipment('mem-1', { weight: '14', note: '新しい弓' });
  await 待つ(50);
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '未同期');
  // 届かないうちに、団体が名前を直した
  雲.状態.オフライン = false;
  雲.置く(
    メンバーの道,
    'mem-1',
    Object.assign({}, m, { name: '団体が直した名前', lastModified: Date.now() })
  );
  await store.getState().syncSessions();
  await 待つ(50);
  const 雲の人 = 雲.値(メンバーの道, 'mem-1');
  assert.equal(雲の人.name, '団体が直した名前', '部員の端末が名前を古い写しで戻した');
  assert.equal(雲の人.grade, 2);
  assert.deepEqual(
    雲の人.equipments.map((e) => e.weight),
    ['14'],
    '弓具が届いていない'
  );
  assert.equal(メンバーを見る(store, 'mem-1').syncStatus, '同期済み');
});

test('部員の端末：弓具を足すときも、弓具だけを書く', async () => {
  const { store, 雲 } = 用意();
  const m = メンバーを置く(store, 雲);
  store.setState({ activeRole: 'member', myMemberId: 'mem-1' });
  // 端末の名簿は古く、雲では名前が直っている
  雲.置く(メンバーの道, 'mem-1', Object.assign({}, m, { name: '団体が直した名前' }));
  store.getState().addEquipment('mem-1', { weight: '15' });
  await 待つ(50);
  const 雲の人 = 雲.値(メンバーの道, 'mem-1');
  assert.equal(雲の人.name, '団体が直した名前');
  assert.deepEqual(
    雲の人.equipments.map((e) => e.weight),
    ['15']
  );
});

test('進級の確かめ：設定で進級の確認・年度の始まりの月を変えたら、その場で窓の出る・出ないを数え直す', async () => {
  const { store } = 用意();
  // 端末の控えから戻し終わるのを待つ（戻すあいだは数えない）
  while (!store.persist.hasHydrated()) await 待つ(5);
  const 学 = require('../src/gakunen');
  const 今日 = new Date();
  const 去年 = 今日.getFullYear() - 1;
  store.setState({ lastPromotionYear: 去年, promotionCheck: true, yearStartMonth: 1 });
  assert.equal(store.getState().進級待ちの年, 今日.getFullYear(), '1 月始まりなら今年の進級がまだ');
  store.setState({ promotionCheck: false });
  assert.equal(store.getState().進級待ちの年, null, '確認を切ったら窓を消す');
  store.setState({ promotionCheck: true });
  assert.equal(store.getState().進級待ちの年, 今日.getFullYear(), '入れ直したら出す');
  store.setState({ yearStartMonth: 12 });
  assert.equal(store.getState().進級待ちの年, 学.進級待ちの年(今日, 去年, true, 12), '月を変えたら数え直す');
  // 進級した年が無い（作ったばかりの団体）は同期の初めに任せる
  store.setState({ lastPromotionYear: null, 進級待ちの年: null });
  store.setState({ yearStartMonth: 1 });
  assert.equal(store.getState().進級待ちの年, null);
});

test('記録中のタグ：保存の窓から置いても、候補を押しても、ほかと同じ決まり（# を付け、同じものは 1 つ）でそろえる', () => {
  const { store } = 用意();
  store.getState().setCurrentSessionTags(['雨天', '#雨天', '＃審査', '', null]);
  assert.deepEqual(store.getState().currentSessionTags, ['#雨天', '#審査']);
  // 候補の「審査」を押すと外れ、「合宿」を押すと足される（# の有無によらない）
  store.getState().toggleCurrentSessionTag('審査');
  assert.deepEqual(store.getState().currentSessionTags, ['#雨天']);
  store.getState().toggleCurrentSessionTag('#合宿');
  assert.deepEqual(store.getState().currentSessionTags, ['#雨天', '#合宿']);
  store.getState().setCurrentSessionTags([]);
});

test('個人ID：4 桁の人は 6 字になり、前の 4 桁は逆引き表から消える（6 字の人はそのまま）', async () => {
  const { store, 雲 } = 用意();
  雲.置く(逆引きの道, '1234', { memberId: 'mem-1' });
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'mem-2' });
  store.setState({
    members: [
      { id: 'mem-1', name: '部員1', lastModified: 1 },
      { id: 'mem-2', name: '部員2', lastModified: 1 },
    ],
    alumni: [],
  });
  const 振った = await store.getState().ensurePersonalIds();
  await 待つ(80);
  assert.equal(振った.length, 1);
  assert.deepStrictEqual(振った[0].名前, '部員1', '一覧に名前が無い');
  const 表 = store.getState().個人IDの表;
  assert.match(表['mem-1'], /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(表['mem-2'], 'K7MP3X');
  assert.ok(!雲.中身(逆引きの道).includes('1234'), '前の 4 桁が逆引き表に残っている');
  assert.ok(雲.中身(逆引きの道).includes(表['mem-1']), '新しい ID が逆引き表に無い');
});

test('個人ID：振るのに失敗しても投げずに空の一覧で返す（裏で呼ぶので次に回す）', async () => {
  const { store, 雲 } = 用意();
  雲.置く(メンバーの道, 'mem-1', { id: 'mem-1', name: '部員1', lastModified: 1 });
  雲.置く(逆引きの道, '1234', { memberId: 'mem-1', 形: 2 });
  store.setState({ members: [{ id: 'mem-1', name: '部員1', lastModified: 1 }] });
  雲.状態.失敗させる = true;
  assert.deepStrictEqual(await store.getState().ensurePersonalIds(), []);
  雲.状態.失敗させる = false;
});

test('見張り：この端末でゴミ箱へ移してまだ雲に届いていない記録は、雲の便りが来ても一覧に戻さない（11/28）', async () => {
  const { store, 雲 } = 用意();
  for (const s of store.getState().sessions) 雲.置く(記録の道, s.id, Object.assign({}, s));
  await store.getState().listenToSessions();
  await 待つ(50);
  // ゴミ箱へ移したが、雲の削除はまだ（送り待ち）
  const 消す = 記録を見る(store, 'ses-2');
  store.setState({
    sessions: store.getState().sessions.filter((s) => s.id !== 'ses-2'),
    trash: [Object.assign({}, 消す, { pendingDelete: true, syncStatus: '未同期', deletedAt: Date.now() })],
  });
  // 雲にはまだ記録が残っていて、ほかの変化で便りが届く
  雲.置く(記録の道, 'ses-9', {
    id: 'ses-9',
    title: '誰かの保存',
    date: Date.now(),
    lastModified: Date.now(),
  });
  雲.通知();
  await 待つ(100);
  assert.ok(!記録を見る(store, 'ses-2'), 'ゴミ箱へ移した記録が一覧に戻った');
  assert.ok(記録を見る(store, 'ses-9'), 'ほかの記録は届く');
});

test('進級：雲に届かない（端末の控えからしか答えられない）ときは、控えの進級した年や名簿で上げない（12/13 の点検）', async () => {
  // ほかの端末で済んだばかりの進級が控えにまだ届いていないと、控えで確かめると「まだ」に見えて二重に上がる
  const { store, 雲 } = 用意();
  名簿を置く(store, 雲, [1, 2]);
  雲.状態.控えから答える = true;
  const 結果 = await store.getState().進級する([]);
  雲.状態.控えから答える = false;
  assert.ok(結果.誤り, '画面に出す文を返す');
  assert.equal(学年(雲, 'mem-1'), 1, 'クラウドの学年が動かない');
  assert.equal(学年(雲, 'mem-2'), 2);
  assert.equal(store.getState().members.find((m) => m.id === 'mem-1').grade, 1, '手元の学年も動かない');
  assert.equal(
    雲.値(設定の道, 'app_settings') && 雲.値(設定の道, 'app_settings').lastPromotionYear,
    undefined
  );
});

// ──────────────────────────────────────────────────────────────
// 部員の端末（役に「消す」のある人）が、消す・戻す（12/31）
// ──────────────────────────────────────────────────────────────
/** 運営の役の人の端末。決まりと同じく、2 件以上をまとめて移す・元から消さずに置く・移す前と中身が違うのは断る */
function 運営の端末(件数) {
  const 場 = 用意(件数);
  場.store.setState({
    activeRole: 'member',
    myMemberId: 'mem-1',
    役の設定: { 役: {}, 割り当て: { 'mem-1': 'unei' } },
  });
  const 比べる = ({ syncStatus: _1, lastModified: _2, deletedAt: _3, date: _4, ...中 }) =>
    JSON.stringify(Object.entries(中).sort());
  場.雲.状態.断る = (やること) => {
    const 置く = (やること.操作 || []).filter((o) => o.種類 === 'set' && /\/(sessions|trash)$/.test(o.道));
    if (置く.length > 1) return true;
    return 置く.some(({ 道, id, 値 }) => {
      const 元の道 = 道 === 記録の道 ? ゴミ箱の道 : 記録の道;
      const 元 = 場.雲.値(元の道, id);
      const 元も消す = やること.操作.some((o) => o.種類 === 'delete' && o.道 === 元の道 && o.id === id);
      return !元 || !元も消す || 比べる(元) !== 比べる(値);
    });
  };
  return 場;
}

test('運営の役の人が、まとめて消して、まとめて戻せる（決まりが見る数を超えないよう 1 件ずつ送る）', async () => {
  const { store, 雲 } = 運営の端末(20);
  const ids = store.getState().sessions.map((s) => s.id);
  await store.getState().deleteMultipleSessions(ids);
  await 待つ(20);
  assert.deepEqual([雲.中身(記録の道).length, 雲.中身(ゴミ箱の道).length], [0, 20]);
  await store.getState().restoreTrashItems(ids);
  await 待つ(20);
  assert.deepEqual([雲.中身(記録の道).length, 雲.中身(ゴミ箱の道).length], [20, 0]);
  assert.ok(store.getState().sessions.every((s) => s.syncStatus === '同期済み'));
});

test('手元の写しが古いまま運営の役の人が消したら、雲の新しい中身をそのままゴミ箱へ移す', async () => {
  const { store, 雲 } = 運営の端末(1);
  雲.置く(記録の道, 'ses-1', { ...雲.値(記録の道, 'ses-1'), title: 'ほかの端末が直した題' });
  await store.getState().deleteSession('ses-1');
  await 待つ(20);
  assert.equal(雲.値(記録の道, 'ses-1'), undefined);
  assert.equal(雲.値(ゴミ箱の道, 'ses-1').title, 'ほかの端末が直した題');
  assert.equal(雲.値(ゴミ箱の道, 'ses-1').syncStatus, 'trashed');
});

test('「直す」の無い役の人が、直してすぐ消したら、直しは入らないが、雲の中身のままゴミ箱へ移る', async () => {
  const { store, 雲 } = 運営の端末(1);
  store.getState().updateSession('ses-1', { title: '送る前の題' });
  await store.getState().deleteSession('ses-1');
  await 待つ(20);
  assert.equal(雲.値(記録の道, 'ses-1'), undefined, '記録の置き場に残った');
  assert.equal(雲.値(ゴミ箱の道, 'ses-1').title, '練習1');
  assert.deepEqual(
    store.getState().trash.map((s) => [s.id, s.title, s.syncStatus, s.pendingDelete]),
    [['ses-1', '練習1', '同期済み', undefined]]
  );
  assert.deepEqual(store.getState().直した項目の控え, {});
});

test('続けて 2 度消しても、ゴミ箱に入ったまま（雲から直に消さない。2027-01-01）', async () => {
  const { store, 雲 } = 用意();
  雲.状態.オフライン = true;
  store.getState().deleteSession('ses-2');
  store.getState().deleteSession('ses-2');
  store.getState().deleteMultipleSessions(['ses-2']);
  await 待つ(20);
  雲.状態.オフライン = false;
  assert.deepEqual(雲.中身(記録の道), ['ses-1', 'ses-2', 'ses-3'], '雲の記録を直に消した');
  await store.getState().syncSessions();
  await 待つ(50);
  assert.deepEqual(雲.中身(ゴミ箱の道), ['ses-2']);
  assert.equal(store.getState().countUnsynced(), 0);
});

test('運営の役の人が電波の無い所で戻した記録は、次の同期で、ゴミ箱から消すのと一緒に届く', async () => {
  const { store, 雲 } = 運営の端末(2);
  await store.getState().deleteMultipleSessions(['ses-1', 'ses-2']);
  await 待つ(20);
  const 断る = 雲.状態.断る;
  雲.状態.断る = () => 'unavailable';
  await store.getState().restoreTrashItems(['ses-1', 'ses-2']);
  await 待つ(20);
  雲.状態.断る = 断る;
  await store.getState().syncSessions({ 取りに行かない: true });
  await 待つ(50);
  assert.deepEqual([雲.中身(記録の道).length, 雲.中身(ゴミ箱の道).length], [2, 0]);
  assert.deepEqual(
    store.getState().sessions.map((s) => [s.syncStatus, s.送れない]),
    [
      ['同期済み', undefined],
      ['同期済み', undefined],
    ]
  );
});
