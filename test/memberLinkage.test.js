/**
 * メンバーの名前・性別・学年を直したとき、過去の記録表にも写ること（useScoreStore.updateMember）。
 *
 *   npm test
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');

const 団体 = '100001';
const 名簿の道 = `groups/${団体}/members`;
const 記録の道 = `groups/${団体}/sessions`;
const ごみ箱の道 = `groups/${団体}/trash`;

const 部員 = (o) =>
  Object.assign(
    {
      id: 'mem-1',
      name: '旧姓 太郎',
      gender: '男性',
      grade: 2,
      personalId: '1011',
      equipments: [],
      lastModified: 1000,
      syncStatus: '同期済み',
    },
    o
  );
const 射手 = (o) =>
  Object.assign(
    { id: 'a1', name: '旧姓 太郎', gender: '男性', grade: 2, memberId: 'mem-1', marks: ['○', '×'] },
    o
  );
const 記録 = (id, 射手たち, o) =>
  Object.assign(
    {
      id,
      date: 1700000000000,
      title: '練習',
      archers: 射手たち,
      archerNames: 射手たち.map((x) => x.name),
      lastModified: 1000,
    },
    o
  );

async function 用意(記録たち, ごみ箱 = []) {
  const { store, 雲 } = ストアを用意する();
  await 待つ(30);
  雲.置く(名簿の道, 'mem-1', 部員());
  for (const r of 記録たち) 雲.置く(記録の道, r.id, r);
  for (const r of ごみ箱) 雲.置く(ごみ箱の道, r.id, r);
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    members: [部員()],
    alumni: [],
    sessions: 記録たち.map((r) => Object.assign({}, r)),
    trash: ごみ箱.map((r) => Object.assign({}, r)),
    permanentlyDeleted: {},
    lastSyncTime: null,
  });
  return { store, 雲 };
}

test('名前と性別を変えると、過去の記録の射手にも写る（手元とクラウドの両方）', async () => {
  const { store, 雲 } = await 用意([
    記録('s1', [射手()]),
    記録('s2', [射手({ id: 'a2' }), 射手({ id: 'a3', name: '他人', memberId: 'mem-2' })]),
  ]);
  store.getState().updateMember('mem-1', { name: '新姓 太郎', gender: '女性' });
  await 待つ(500);
  for (const id of ['s1', 's2']) {
    const 手元 = store.getState().sessions.find((s) => s.id === id);
    const 太郎 = 手元.archers.find((a) => a.memberId === 'mem-1');
    assert.equal(太郎.name, '新姓 太郎', `${id} の手元の名前`);
    assert.equal(太郎.gender, '女性', `${id} の手元の性別`);
    assert.ok(
      手元.archerNames.includes('新姓 太郎') && !手元.archerNames.includes('旧姓 太郎'),
      `${id} の archerNames`
    );
    assert.equal(
      雲.値(記録の道, id).archers.find((a) => a.memberId === 'mem-1').name,
      '新姓 太郎',
      `${id} のクラウドの名前`
    );
  }
  const 他人 = store
    .getState()
    .sessions.find((s) => s.id === 's2')
    .archers.find((a) => a.memberId === 'mem-2');
  assert.equal(他人.name, '他人', '別の人は変わらない');
});

test('ゴミ箱の記録にも写る', async () => {
  const { store, 雲 } = await 用意([], [記録('t1', [射手()])]);
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(500);
  assert.equal(store.getState().trash[0].archers[0].name, '新姓 太郎');
  assert.equal(雲.値(ごみ箱の道, 't1').archers[0].name, '新姓 太郎');
});

test('途中交代で入った記録の名前も写る', async () => {
  const 交代あり = 射手({
    memberId: 'mem-9',
    name: '元の人',
    substitutionIds: { 1: 'mem-1' },
    substitutions: { 1: '旧姓 太郎' },
  });
  const { store, 雲 } = await 用意([記録('s1', [交代あり])]);
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(500);
  const 手元 = store.getState().sessions[0].archers[0];
  assert.equal(手元.substitutions[1], '新姓 太郎', '交代の名前');
  assert.equal(手元.name, '元の人', '本来の射手は変わらない');
  assert.equal(雲.値(記録の道, 's1').archers[0].substitutions[1], '新姓 太郎');
});

test('学年を変えたときも、過去の記録の学年が写る（今の作りの確認）', async () => {
  const { store } = await 用意([記録('s1', [射手()])]);
  store.getState().updateMember('mem-1', { grade: 3 });
  await 待つ(500);
  assert.equal(store.getState().sessions[0].archers[0].grade, 3);
});

test('記録が多いメンバー（600 件）でも、クラウドへは少しずつ（1 回 500 件を超えず、画面を止めない大きさ）全部届く', async () => {
  const 多い = Array.from({ length: 600 }, (_, i) => 記録(`s${i}`, [射手({ id: `a${i}` })]));
  const { store, 雲 } = await 用意(多い);
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  assert.equal(
    store.getState().sessions.filter((s) => s.archers[0].name === '新姓 太郎').length,
    600,
    '手元はすぐ全部'
  );
  const 届いた = () => 多い.filter((r) => 雲.値(記録の道, r.id).archers[0].name === '新姓 太郎').length;
  // 5 件ずつ 30ms あけて送る：600 件で 120 回、4〜5 秒かかる
  for (let i = 0; i < 100 && 届いた() < 600; i++) await 待つ(100);
  assert.equal(届いた(), 600, 'クラウドにも全部届く');
  const 取引 = 雲.記録.filter((x) => x.種別 === 'transaction');
  assert.equal(取引.length, 600, '1 件ずつ、雲を読んでから直す');
  assert.ok(!雲.記録.some((x) => x.種別 === 'batch' && x.操作.length > 5), '一度に多く送らない');
});

test('ほかの端末で直したばかりの項目（日付・○×・題）を、手元の古い写しで戻さない（12/11 の不具合）', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()]), 記録('s2', [射手({ id: 'a2' })])]);
  // ほかの端末が、雲の s1 の日付・題・○× を直した。この端末はまだ取り込んでいない（手元は古い写し）
  const 直した日付 = 1700000000000 - 2 * 86400000;
  雲.置く(
    記録の道,
    's1',
    記録('s1', [射手({ marks: ['×', '×'] })], { date: 直した日付, title: '直した題', lastModified: 5000 })
  );
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(500);
  const 雲のs1 = 雲.値(記録の道, 's1');
  assert.equal(雲のs1.archers[0].name, '新姓 太郎', '名前は直る');
  assert.equal(雲のs1.date, 直した日付, '日付を手元の古い写しで戻した');
  assert.equal(雲のs1.title, '直した題', '題を戻した');
  assert.deepStrictEqual(雲のs1.archers[0].marks, ['×', '×'], '○× を戻した');
  assert.equal(雲.値(記録の道, 's2').archers[0].name, '新姓 太郎', 'ほかの記録も直る');
});

test('メンバーを直した直後に、別の団体へ入り直したら、続きは送らない', async () => {
  const 多い = Array.from({ length: 40 }, (_, i) => 記録(`s${i}`, [射手({ id: `a${i}` })]));
  const { store, 雲 } = await 用意(多い);
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(40);
  store.setState({ activeGroupId: '999999' });
  await 待つ(600);
  const 届いた = 多い.filter((r) => 雲.値(記録の道, r.id).archers[0].name === '新姓 太郎').length;
  assert.ok(届いた < 40, `別の団体に入ったあとも送り続けた（${届いた} 件）`);
});

test('いま記録している盤面と、取り消しの控えにも写る（保存前の記録の画面が古い名前のまま残らない）', async () => {
  const { store } = await 用意([]);
  const 盤 = [射手(), 射手({ id: 'a2', name: '他人', memberId: 'mem-2' })];
  store.setState({
    archers: 盤,
    historyStack: [[射手({ marks: [] })]],
    redoStack: [[射手({ marks: ['○'] })]],
  });
  store.getState().updateMember('mem-1', { name: '新姓 太郎', gender: '女性' });
  await 待つ(100);
  const 今 = store.getState();
  assert.equal(今.archers[0].name, '新姓 太郎', '盤面の名前');
  assert.equal(今.archers[0].gender, '女性', '盤面の性別');
  assert.equal(今.archers[1].name, '他人', '別の人は変わらない');
  assert.equal(今.historyStack[0][0].name, '新姓 太郎', '取り消しの控え');
  assert.equal(今.redoStack[0][0].name, '新姓 太郎', 'やり直しの控え');
});

test('盤面に出ていない人を直しても、盤面は触らない（無駄に書き換えない）', async () => {
  const { store } = await 用意([]);
  const 盤 = [射手({ id: 'a2', name: '他人', memberId: 'mem-2' })];
  store.setState({ archers: 盤 });
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(100);
  assert.strictEqual(store.getState().archers, 盤, '同じ配列のまま');
});

// ───── 取りこぼしの自動修正（名前のずれを直す） ─────
const 桐原 = () => 部員({ id: 'mem-1', name: '桐原 光' });
const 古い名前の記録 = (id, o) =>
  記録(
    id,
    [
      射手({ id: id + 'a', name: '元気な桐原 光', marks: ['○', '×', '○'] }),
      射手({ id: id + 'b', name: '山田 花子', memberId: 'mem-2', marks: ['×'] }),
    ],
    o
  );

async function ずれた団体(記録たち, ごみ箱 = [], 手元だけの設定) {
  const { store, 雲 } = ストアを用意する();
  await 待つ(30);
  雲.置く(名簿の道, 'mem-1', 桐原());
  雲.置く(名簿の道, 'mem-2', 部員({ id: 'mem-2', name: '山田 花子' }));
  for (const r of 記録たち) 雲.置く(記録の道, r.id, r);
  for (const r of ごみ箱) 雲.置く(ごみ箱の道, r.id, r);
  store.setState(
    Object.assign(
      {
        activeGroupId: 団体,
        activeRole: 'group',
        isHydrated: true,
        isNetworkOnline: true,
        isLiveActive: false,
        members: [桐原(), 部員({ id: 'mem-2', name: '山田 花子' })],
        alumni: [],
        sessions: 記録たち.map((r) => Object.assign({}, r)),
        trash: ごみ箱.map((r) => Object.assign({}, r)),
        permanentlyDeleted: {},
        lastSyncTime: null,
      },
      手元だけの設定 || {}
    )
  );
  return { store, 雲 };
}

test('取りこぼし：前の名前が残った記録を、雲の最新を読んで名前だけ直す（○× は残る）', async () => {
  const { store, 雲 } = await ずれた団体(
    [古い名前の記録('s1'), 古い名前の記録('s2')],
    [古い名前の記録('t1')]
  );
  // 雲の ○× は手元より新しい（ほかの端末が足した）。手元の古い写しで上書きしてはいけない
  雲.置く(
    記録の道,
    's1',
    Object.assign({}, 古い名前の記録('s1'), {
      archers: [
        射手({ id: 's1a', name: '元気な桐原 光', marks: ['○', '×', '○', '○'] }),
        射手({ id: 's1b', name: '山田 花子', memberId: 'mem-2', marks: ['×'] }),
      ],
    })
  );
  await store.getState().名前のずれを直す();
  await 待つ(50);
  const s1 = 雲.値(記録の道, 's1');
  assert.equal(s1.archers[0].name, '桐原 光', '雲の名前');
  assert.deepEqual(
    s1.archers[0].marks,
    ['○', '×', '○', '○'],
    '雲の最新の ○× が残る（手元の古い写しで上書きしない）'
  );
  assert.deepEqual(s1.archerNames, ['桐原 光', '山田 花子']);
  assert.equal(雲.値(記録の道, 's2').archers[0].name, '桐原 光');
  assert.equal(雲.値(ごみ箱の道, 't1').archers[0].name, '桐原 光', 'ゴミ箱の記録も');
  // トランザクションで直したあとも、記録が変わった印を置く（部員（自分）の端末にすぐ届く。3 段目・11/20 の見直し）
  assert.ok(雲.値(`groups/${団体}/changes`, 'sessions'), '名前を直したのに、記録が変わった印を置いていない');
  assert.equal(store.getState().sessions[0].archers[0].name, '桐原 光', '手元にも写る');
  assert.deepEqual(store.getState().sessions[0].archers[0].marks, ['○', '×', '○'], '手元の ○× は触らない');
});

test('取りこぼし：ゲスト（結び付き無し）と、名簿に居ない人は触らない', async () => {
  const ゲスト入り = 記録('g1', [
    射手({ id: 'g1a', name: '元気な桐原 光', memberId: undefined, isGuest: true }),
    射手({ id: 'g1b', name: '消えた人', memberId: 'mem-9' }),
  ]);
  const { store, 雲 } = await ずれた団体([ゲスト入り]);
  await store.getState().名前のずれを直す();
  await 待つ(50);
  assert.equal(雲.値(記録の道, 'g1').archers[0].name, '元気な桐原 光');
  assert.equal(雲.値(記録の道, 'g1').archers[1].name, '消えた人');
  assert.equal(雲.記録.filter((x) => x.種別 === 'transaction').length, 0, '書いていない');
});

test('取りこぼし：手元に送信待ちの編集がある記録は触らない（こちらの書き込みで古い扱いにしない）', async () => {
  const { store, 雲 } = await ずれた団体([
    古い名前の記録('s1', { syncStatus: '未同期' }),
    古い名前の記録('s2'),
  ]);
  await store.getState().名前のずれを直す();
  await 待つ(50);
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '元気な桐原 光', '送信待ちの記録は、そのまま');
  assert.equal(雲.値(記録の道, 's2').archers[0].name, '桐原 光');
});

test('取りこぼし：団体ログインの端末だけ・通信できるときだけ・ライブ中は動かない', async () => {
  for (const [名, 設定] of [
    ['個人ログイン', { activeRole: 'member' }],
    ['通信できない', { isNetworkOnline: false }],
    ['ライブ中', { isLiveActive: true }],
  ]) {
    const { store, 雲 } = await ずれた団体([古い名前の記録('s1')], [], 設定);
    await store.getState().名前のずれを直す();
    await 待つ(30);
    assert.equal(雲.値(記録の道, 's1').archers[0].name, '元気な桐原 光', `${名}では書かない`);
  }
});

test('取りこぼし：ずれが無ければ何も書かない。直したあとの 2 度目も書かない', async () => {
  const { store, 雲 } = await ずれた団体([古い名前の記録('s1')]);
  await store.getState().名前のずれを直す();
  await 待つ(30);
  const 回数 = () => 雲.記録.filter((x) => x.種別 === 'transaction').length;
  assert.equal(回数(), 1);
  await store.getState().名前のずれを直す(); // 60 秒の間隔と、ずれが無いことで書かない
  await 待つ(30);
  assert.equal(回数(), 1, '2 度目は書かない');
});

test('取りこぼし：同期で雲から読んだあと、自動で直る（団体の管理者が開くだけで直る）', async () => {
  const { store, 雲 } = ストアを用意する();
  await 待つ(30);
  雲.置く(名簿の道, 'mem-1', 桐原());
  雲.置く(名簿の道, 'mem-2', 部員({ id: 'mem-2', name: '山田 花子' }));
  雲.置く(記録の道, 's1', 古い名前の記録('s1'));
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    isLiveActive: false,
    members: [],
    alumni: [],
    sessions: [],
    trash: [],
    permanentlyDeleted: {},
    lastSyncTime: null,
  });
  await store.getState().syncSessions();
  assert.equal(
    store.getState().sessions.find((s) => s.id === 's1').archers[0].name,
    '元気な桐原 光',
    '同期の直後は、雲のまま（前の名前）'
  );
  await 待つ(2600); // 同期のあとの 2 秒の待ちを通す
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '桐原 光', '雲が直る');
  assert.equal(store.getState().sessions.find((s) => s.id === 's1').archers[0].name, '桐原 光', '手元も直る');
});

test('取りこぼし：直している最中にメンバーの名前が直されても、前の名前に戻さない', async () => {
  const 記録たち = Array.from({ length: 8 }, (_, i) => 古い名前の記録('s' + i));
  const { store, 雲 } = await ずれた団体(記録たち);
  // 直し始めてすぐ、メンバーの名前をさらに直す（雲の名簿と手元の名簿を、新しい名前にする）
  const 走る = store.getState().名前のずれを直す();
  store.setState({
    members: store.getState().members.map((m) => (m.id === 'mem-1' ? { ...m, name: '桐原 光 改' } : m)),
  });
  await 走る;
  await 待つ(100);
  const 古い名前のまま = 記録たち.filter((r) => 雲.値(記録の道, r.id).archers[0].name === '桐原 光').length;
  assert.equal(
    古い名前のまま,
    0,
    '直している最中に変わった名前を、前の名前で上書きした: ' + 古い名前のまま + ' 件'
  );
  assert.equal(雲.値(記録の道, 's7').archers[0].name, '桐原 光 改');
});

test('取りこぼし：別の団体に入り直したら、続きは直さない', async () => {
  const 記録たち = Array.from({ length: 30 }, (_, i) => 古い名前の記録('s' + i));
  const { store, 雲 } = await ずれた団体(記録たち);
  const 走る = store.getState().名前のずれを直す();
  store.setState({ activeGroupId: '999999' });
  await 走る;
  await 待つ(100);
  const 直った = 記録たち.filter((r) => 雲.値(記録の道, r.id).archers[0].name === '桐原 光').length;
  assert.ok(直った < 30, '別の団体に入ったあとも直し続けた（' + 直った + ' 件）');
});

// ── 名前の送り残し（12/12 本人「直して」）──────────────────────────────────────────
// 雲の記録は取引（雲を読んでから射手だけ直す）で直すので、電波が無いと書けない。直す先を端末に控え、
// 電波が戻ったとき・同期が終わったときに送り直す（前は書けなかった記録が雲に前の名前のまま残り、
// 名前を直した端末では手元の記録がもう新しい名前なので、名前のずれを直す も見つけられなかった）

test('送り残し：電波が無くて書けなかった記録の名前は、電波が戻ったら送り直す', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()]), 記録('s2', [射手({ id: 'a2' })])]);
  雲.状態.オフライン = true;
  store.setState({ isNetworkOnline: false });
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(300);
  assert.equal(store.getState().sessions[0].archers[0].name, '新姓 太郎', '手元はすぐ');
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '旧姓 太郎', '電波が無いので雲はまだ');
  assert.equal(store.getState().名前の送り残し.length, 2, '直す先を控える');
  assert.deepStrictEqual(
    store.persist.getOptions().partialize(store.getState()).名前の送り残し,
    store.getState().名前の送り残し,
    '控えは端末に残す（閉じても消えない）'
  );
  // 電波が戻った
  雲.状態.オフライン = false;
  store.setState({ isNetworkOnline: true });
  await store.getState().名前の送り残しを送る();
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '新姓 太郎');
  assert.equal(雲.値(記録の道, 's2').archers[0].name, '新姓 太郎');
  assert.deepStrictEqual(store.getState().名前の送り残し, [], '送れたら外す');
});

test('送り残し：電波はあるのに書けなかったときも残し、同期が終わったら送り直す', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()])]);
  雲.状態.失敗させる = true;
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(300);
  assert.equal(store.getState().名前の送り残し.length, 1, '書けなかった先は残る');
  雲.状態.失敗させる = false;
  await store.getState().syncSessions();
  for (let i = 0; i < 20 && store.getState().名前の送り残し.length; i++) await 待つ(50);
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '新姓 太郎', '同期のあとに送り直す');
  assert.deepStrictEqual(store.getState().名前の送り残し, []);
});

test('送り残し：送り直しで写すのは直した項目だけ（名前だけ直したのに、昔の記録の学年を今の学年で上書きしない）', async () => {
  // 1 年生のときの記録。いまは 2 年生
  const { store, 雲 } = await 用意([記録('s1', [射手({ grade: 1 })])]);
  雲.状態.オフライン = true;
  store.setState({ isNetworkOnline: false });
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(300);
  雲.状態.オフライン = false;
  store.setState({ isNetworkOnline: true });
  await store.getState().名前の送り残しを送る();
  const 雲の射手 = 雲.値(記録の道, 's1').archers[0];
  assert.equal(雲の射手.name, '新姓 太郎');
  assert.equal(雲の射手.grade, 1, '学年はそのまま');
});

test('送り残し：送るまでに続けて直したら、送るときの最後の値を送る', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()])]);
  雲.状態.オフライン = true;
  store.setState({ isNetworkOnline: false });
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  store.getState().updateMember('mem-1', { name: '新姓 次郎', gender: '女性' });
  await 待つ(300);
  assert.equal(store.getState().名前の送り残し.length, 1, '同じ記録は 1 つにまとめる');
  assert.deepStrictEqual([...store.getState().名前の送り残し[0].項目].sort(), ['gender', 'name']);
  雲.状態.オフライン = false;
  store.setState({ isNetworkOnline: true });
  await store.getState().名前の送り残しを送る();
  const 雲の射手 = 雲.値(記録の道, 's1').archers[0];
  assert.equal(雲の射手.name, '新姓 次郎');
  assert.equal(雲の射手.gender, '女性');
});

test('送り残し：決まりに断られた先は（何度送っても通らないので）外す。雲は触らない', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()])]);
  雲.状態.断る = () => true;
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(300);
  assert.deepStrictEqual(store.getState().名前の送り残し, []);
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '旧姓 太郎');
});

test('送り残し：送るのはいま入っている団体の分だけ。ほかの団体の分は残す', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()])]);
  store.setState({
    名前の送り残し: [{ 団体: '999999', 置き場: 'sessions', id: 'x1', 部員ID: 'mem-1', 項目: ['name'] }],
  });
  await store.getState().名前の送り残しを送る();
  assert.equal(store.getState().名前の送り残し.length, 1);
  assert.ok(!雲.記録.some((x) => x.種別 === 'transaction'), '雲へは何も送らない');
});

test('送り残し：送っている最中にもう一度直したら、送り終えても控えから外さず、あとの名前も送る', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()])]);
  雲.状態.遅延 = 200; // 1 回目の取引が雲へ届く前に、もう一度直す
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  await 待つ(50);
  store.getState().updateMember('mem-1', { name: '新姓 次郎' });
  for (let i = 0; i < 40 && store.getState().名前の送り残し.length; i++) await 待つ(50);
  assert.equal(雲.値(記録の道, 's1').archers[0].name, '新姓 次郎', 'あとの名前が雲に残る');
  assert.deepStrictEqual(store.getState().名前の送り残し, []);
});

test('送り残し：射手に性別・学年が無くても（undefined を書かずに）名前が雲に届く', async () => {
  const 欠けた射手 = { id: 'a1', name: '旧姓 太郎', memberId: 'mem-1', marks: ['○', '×'] };
  const { store, 雲 } = await 用意([記録('s1', [欠けた射手])]);
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  for (let i = 0; i < 20 && store.getState().名前の送り残し.length; i++) await 待つ(50);
  const 雲の射手 = 雲.値(記録の道, 's1').archers[0];
  assert.equal(雲の射手.name, '新姓 太郎');
  assert.ok(!('gender' in 雲の射手) && !('grade' in 雲の射手), '直していない項目を作った');
  assert.deepStrictEqual(store.getState().名前の送り残し, []);
});

test('送り残し：直して送れていない記録（雲にある・未同期）でも、名前の変更は雲に届く（同期は直した項目しか送らない）', async () => {
  const { store, 雲 } = await 用意([記録('s1', [射手()], { syncStatus: '同期済み' })]);
  雲.状態.失敗させる = true;
  await store.getState().updateSession('s1', { title: '直した題' });
  await 待つ(1000);
  assert.equal(store.getState().sessions[0].syncStatus, '未同期', '題が送れていない');
  雲.状態.失敗させる = false;
  store.getState().updateMember('mem-1', { name: '新姓 太郎' });
  for (let i = 0; i < 20 && store.getState().名前の送り残し.length; i++) await 待つ(50);
  await store.getState().syncSessions();
  for (let i = 0; i < 20 && Object.keys(store.getState().直した項目の控え).length; i++) await 待つ(50);
  const 雲のs1 = 雲.値(記録の道, 's1');
  assert.equal(雲のs1.title, '直した題', '題が届く');
  assert.equal(雲のs1.archers[0].name, '新姓 太郎', '名前の変更が雲に届かない');
});
