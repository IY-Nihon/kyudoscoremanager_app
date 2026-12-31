/**
 * 3 段目（2026-11-19 本人）：役に「全員を見る」の無い個人ログイン（部員（自分））は、記録を中継（/jibun）から自分の行だけ
 * 受け取る（src/jibunKiroku.js・src/storeSync.js）。記録かゴミ箱を書いた端末は「記録が変わった印」を置く（src/storeShared.js）。
 *
 *   npm test
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
const 自分の記録 = require('../src/jibunKiroku');

const 団体 = '100001';
const 記録の道 = `groups/${団体}/sessions`;
const ゴミ箱の道 = `groups/${団体}/trash`;
const 印の道 = `groups/${団体}/changes`;

/** 中継の口（src/geminiChukei.js）を偽物にする。戻す手を返す */
function 中継を差し替える(偽) {
  const 場所 = path.join(__dirname, '..', 'src', 'geminiChukei.js');
  const 前 = require.cache[場所];
  const m = new Module(場所, null);
  m.filename = 場所;
  m.loaded = true;
  m.exports = 偽;
  require.cache[場所] = m;
  return () => {
    if (前) require.cache[場所] = 前;
    else delete require.cache[場所];
  };
}

/** 偽の中継。答え(体) が返す中身を 200 で返す（null なら 404＝/jibun が無い） */
function 偽の中継(答え) {
  const 呼んだ = [];
  return {
    呼んだ,
    中継がある: () => true,
    中継へfetch: async (道, 頼み) => {
      const 体 = JSON.parse(頼み.body);
      呼んだ.push({ 道, 体 });
      const 中身 = 答え(体);
      if (中身 === null) return new Response('{}', { status: 404 });
      if (中身 && 中身.__状態) return new Response(JSON.stringify(中身), { status: 中身.__状態 });
      return new Response(JSON.stringify(中身), { status: 200 });
    },
  };
}

const 時 = (分) => Date.parse('2026-11-19T00:00:00Z') + 分 * 60000;
const 自分の列 = (marks = ['○']) => ({ id: 'a1', name: '山田 太郎', memberId: 'm1', marks });

function 部員の店(足す = {}) {
  const { store, 雲 } = ストアを用意する();
  store.setState({
    activeGroupId: 団体,
    activeRole: 'member',
    myMemberId: 'm1',
    myMemberName: '山田 太郎',
    役の設定: null,
    isHydrated: true,
    isNetworkOnline: true,
    sessions: [],
    members: [],
    alumni: [],
    trash: [],
    permanentlyDeleted: {},
    deletedMembers: {},
    lastSyncTime: null,
    ...足す,
  });
  // 雲の記録とゴミ箱を直接読んだかを数える（部員（自分）は読まない）
  const 読んだ道 = [];
  const 元 = 雲.api.getDocs;
  雲.api.getDocs = async (集まり) => {
    読んだ道.push(集まり.道);
    return 元(集まり);
  };
  return { store, 雲, 読んだ道 };
}

test('中継から取る：続きを読み、次のページは中継の 次の件 を頼む。id は 5 件ずつ。中継が無い・/jibun が無いときと断られたときは同期の誤りの形', async () => {
  let 番 = 0;
  const 中継 = 偽の中継((体) => {
    if (体.形 === 'id') return { 記録: 体.ids.map((id) => ({ id, archers: [] })), 外す: [] };
    番 += 1;
    return 番 === 1
      ? {
          記録: [{ id: 's1' }],
          外す: ['x'],
          消えた: [{ id: 't', 時: 5 }],
          続き: { 名: 'n' },
          境目: { 記録: 10, ごみ箱: 5 },
          次の件: 17,
        }
      : { 記録: [{ id: 's2' }], 外す: [], 消えた: [], 続き: null, 境目: { 記録: 7, ごみ箱: 0 } };
  });
  const ids = Array.from({ length: 31 }, (_, i) => 'k' + i);
  const 出 = await 自分の記録.中継から取る({ 団体, 形: '差分', 境目: { 記録: 3 }, ids }, { 中継 });
  assert.deepStrictEqual(
    出.記録たち.map((r) => r.id).slice(0, 2),
    ['s1', 's2'],
    '続きのページを読んでいない'
  );
  assert.strictEqual(出.記録たち.length, 2 + 31);
  assert.deepStrictEqual(出.外す, ['x']);
  assert.deepStrictEqual(出.境目, { 記録: 10, ごみ箱: 5 }, 'ページをまたいで大きい方を取っていない');
  assert.strictEqual(出.idで取れた, true);
  const id頼み = 中継.呼んだ.filter((一つ) => 一つ.体.形 === 'id');
  assert.deepStrictEqual(
    id頼み.map((一つ) => 一つ.体.ids.length),
    [5, 5, 5, 5, 5, 5, 1]
  );
  assert.deepStrictEqual(中継.呼んだ[1].体.続き, { 名: 'n' });
  // 最初のページは件を頼まず（中継が小さく決める）、次のページは中継の 次の件 を頼む
  assert.strictEqual(中継.呼んだ[0].体.件, undefined);
  assert.strictEqual(中継.呼んだ[1].体.件, 17);
  assert.deepStrictEqual(中継.呼んだ[0].体.境目, { 記録: 3, ごみ箱: 0 });
  // /jibun が無い（404）・宛先の無い束：通信の誤りの形（入り直しの窓は出さない。前は直接読む道に戻った。12/11 に外した）
  for (const 中継 of [偽の中継(() => null), { 中継がある: () => false }]) {
    await assert.rejects(
      () => 自分の記録.中継から取る({ 団体, 形: '全部' }, { 中継 }),
      (誤り) => 誤り.code === 'unavailable'
    );
    await assert.rejects(
      () => 自分の記録.idで取る({ 団体, ids: ['s1'] }, { 中継 }),
      (誤り) => 誤り.code === 'unavailable'
    );
  }
  // 所属の証が無い（403）は入り直しの案内につながる形
  await assert.rejects(
    () =>
      自分の記録.中継から取る(
        { 団体, 形: '全部' },
        { 中継: 偽の中継(() => ({ __状態: 403, error: '無い' })) }
      ),
    (誤り) => 誤り.code === 'permission-denied'
  );
});

test('中継が App Check の印で断った（401・印 appcheck）ときは、入り直しの案内にしない。印が取れないままのときだけ前のとおり（11/20 夜の見直し）', async () => {
  const 印で断る = () =>
    偽の中継(() => ({ __状態: 401, error: 'この端末の確かめに失敗しました', 印: 'appcheck' }));
  // 開いてすぐ印が間に合わなかっただけ：通信が切れていただけの形（便りに送らず、戻った・引いたときに取り直す）
  await assert.rejects(
    () =>
      自分の記録.中継から取る({ 団体, 形: '全部' }, { 中継: 印で断る(), 印が取れていないか: () => false }),
    (誤り) => 誤り.code === 'unavailable'
  );
  // 印の取り直しが失敗し続けている：入り直しの案内（印の断りの文を添える。src/ReloginModal.js）
  await assert.rejects(
    () => 自分の記録.中継から取る({ 団体, 形: '全部' }, { 中継: 印で断る(), 印が取れていないか: () => true }),
    (誤り) => 誤り.code === 'permission-denied'
  );
  // 証の誤り（印の断りでない 401）は今までどおり
  await assert.rejects(
    () =>
      自分の記録.中継から取る(
        { 団体, 形: '全部' },
        { 中継: 偽の中継(() => ({ __状態: 401, error: '証が正しくない' })), 印が取れていないか: () => false }
      ),
    (誤り) => 誤り.code === 'unauthenticated'
  );
});

test('外すものを外す：写っていない記録とゴミ箱へ移った記録を外す。送れていない記録と、移したあとに戻した記録は残す', () => {
  const 記録たち = [
    { id: 'a', lastModified: 1 },
    { id: 'b', lastModified: 1 },
    { id: 'c', lastModified: 100 },
    { id: 'd', syncStatus: '未同期', lastModified: 1 },
    { id: 'e', lastModified: 1 },
  ];
  const 残り = 自分の記録.外すものを外す(記録たち, {
    外す: ['a', 'd'],
    消えた: [
      { id: 'b', 時: 50 },
      { id: 'c', 時: 50 },
    ],
  });
  assert.deepStrictEqual(
    残り.map((r) => r.id),
    ['c', 'd', 'e']
  );
});

test('部員（自分）の差分の同期：記録は中継から自分の行だけ。雲の記録とゴミ箱は読まない。外す・ゴミ箱へ移った記録を外す', async () => {
  const 中継 = 偽の中継((体) => ({
    記録: [
      {
        id: 's1',
        date: 時(0),
        lastModified: 時(30),
        archers: [自分の列(['○', '×'])],
        archerNames: ['山田 太郎'],
      },
    ],
    外す: ['s2'],
    消えた: [{ id: 's3', 時: 時(20) }],
    続き: null,
    境目: { 記録: 時(30), ごみ箱: 時(20) },
    __体: 体,
  }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store, 雲, 読んだ道 } = 部員の店({
      雲の境目: { 団体, 記録: 時(10), 部員: 0, ごみ箱: 時(5), 卒業生: 0 },
      全部そろえた時刻: Date.now(),
      sessions: [
        { id: 's1', date: 時(0), lastModified: 時(10), archers: [自分の列(['○'])], syncStatus: '同期済み' },
        // 前の版で届いていた、ほかの人だけの記録（ほかの人の行が手元に残っている）
        {
          id: 's2',
          date: 時(0),
          lastModified: 時(10),
          archers: [{ name: '佐藤 花子', memberId: 'm2' }],
          syncStatus: '同期済み',
        },
        { id: 's3', date: 時(0), lastModified: 時(10), archers: [自分の列()], syncStatus: '同期済み' },
        // 送れていない記録は残して送る
        { id: 's4', date: 時(0), lastModified: Date.now(), archers: [自分の列()], syncStatus: '未同期' },
      ],
      trash: [{ id: 'old', archers: [{ name: '佐藤 花子' }], syncStatus: '同期済み' }],
    });
    await store.getState().syncSessions();
    await 待つ(50);
    const 状 = store.getState();
    assert.deepStrictEqual(中継.呼んだ[0].体, {
      団体,
      形: '差分',
      境目: { 記録: 時(10), ごみ箱: 時(5) },
    });
    assert.ok(
      !読んだ道.includes(記録の道) && !読んだ道.includes(ゴミ箱の道),
      '部員（自分）が雲の記録かゴミ箱を直接読んだ'
    );
    assert.deepStrictEqual(状.sessions.map((r) => r.id).sort(), ['s1', 's4']);
    assert.deepStrictEqual(
      状.sessions.find((r) => r.id === 's1').archers[0].marks,
      ['○', '×'],
      '中継の版にしていない'
    );
    assert.deepStrictEqual(状.trash, [], 'ゴミ箱（ほかの人の記録）を手元に残した');
    assert.strictEqual(状.雲の境目.記録, 時(30));
    assert.strictEqual(状.雲の境目.ごみ箱, 時(20));
    assert.ok(雲.値(記録の道, 's4'), '送れていない記録を送っていない');
    // 書けたあと、記録が変わった印を置く
    assert.ok(雲.値(印の道, 'sessions'), '記録を送ったのに印を置いていない');
    // 5 分ごとの同期（記録は取らない）では中継を呼ばない
    const 呼んだ数 = 中継.呼んだ.length;
    await store.getState().syncSessions({ 記録は取らない: true });
    await 待つ(20);
    assert.strictEqual(中継.呼んだ.length, 呼んだ数, '5 分ごとの同期で中継を呼んだ');
    assert.strictEqual(store.getState().雲の境目.記録, 時(30), '記録を取らない同期で境目が動いた');
  } finally {
    戻す();
  }
});

test('部員（自分）の全件の取り込み：中継の全部で置き換え、ほかの人の記録とゴミ箱を手元に残さない', async () => {
  const 中継 = 偽の中継(() => ({
    記録: [{ id: 's1', date: 時(0), lastModified: 時(30), archers: [自分の列()] }],
    外す: [],
    続き: null,
    境目: { 記録: 時(30), ごみ箱: 時(7) },
  }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store, 読んだ道 } = 部員の店({
      sessions: [
        {
          id: 's2',
          date: 時(0),
          lastModified: 時(10),
          archers: [{ name: '佐藤 花子', memberId: 'm2' }],
          syncStatus: '同期済み',
        },
      ],
      trash: [{ id: 'old', archers: [], syncStatus: '同期済み' }],
    });
    await store.getState().fetchAndOverwriteFromCloud();
    const 状 = store.getState();
    assert.strictEqual(中継.呼んだ[0].体.形, '全部');
    assert.ok(!読んだ道.includes(記録の道) && !読んだ道.includes(ゴミ箱の道), '雲の記録かゴミ箱を直接読んだ');
    assert.deepStrictEqual(
      状.sessions.map((r) => r.id),
      ['s1']
    );
    assert.deepStrictEqual(状.trash, []);
    assert.strictEqual(状.雲の境目.記録, 時(30));
    assert.strictEqual(状.雲の境目.ごみ箱, 時(7));
    assert.ok(状.全部そろえた時刻 > 0);
  } finally {
    戻す();
  }
});

test('/jibun が無い（404）ときは雲から直接読まず、同期の誤りにする（入り直しの窓は出さない）。全員を見る役は中継を呼ばない', async () => {
  const 古い = 偽の中継(() => null);
  const 戻す = 中継を差し替える(古い);
  try {
    const { store, 読んだ道 } = 部員の店();
    await store.getState().fetchAndOverwriteFromCloud();
    assert.ok(!読んだ道.includes(記録の道), '決まりで断られる直接の読みに戻った');
    assert.strictEqual(store.getState().syncStatus, '同期エラー');
    assert.ok(!store.getState().入り直しが要る, '入り直しの窓を出した');
    const 全員 = 部員の店({ 役の設定: { 割り当て: { m1: 'zenin' } } });
    const 呼んだ数 = 古い.呼んだ.length;
    await 全員.store.getState().fetchAndOverwriteFromCloud();
    assert.strictEqual(古い.呼んだ.length, 呼んだ数, '全員を見る役が中継を呼んだ');
    assert.ok(全員.読んだ道.includes(記録の道));
  } finally {
    戻す();
  }
});

test('部員（自分）の見張り：記録ではなく「記録が変わった印」を見張り、印が進んだら中継から取り直す', async () => {
  const 中継 = 偽の中継(() => ({ 記録: [], 外す: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store, 雲 } = 部員の店({
      雲の境目: { 団体, 記録: 時(10), 部員: 0, ごみ箱: 0, 卒業生: 0 },
      全部そろえた時刻: Date.now(),
    });
    await 雲.api.setDoc(雲.api.doc(null, 印の道, 'sessions'), { at: 雲.api.serverTimestamp() });
    await store.getState().listenToSessions();
    await store.getState().listenToTrash();
    assert.strictEqual(中継.呼んだ.length, 0, '見張りを付けただけで取りに行った');
    // ほかの端末が記録を書いた（印が進む）
    await 待つ(5);
    await 雲.api.setDoc(雲.api.doc(null, 印の道, 'sessions'), { at: 雲.api.serverTimestamp() });
    await 待つ(1700);
    assert.strictEqual(中継.呼んだ.length, 1, '印が進んだのに中継から取り直さない');
    store.getState().stopListeningToSessions();
  } finally {
    戻す();
  }
});

test('印の見張りが断られたら（決まりを配る前に開いた端末）、少しあとで張り直す（間を延ばしながら）。止めたら張り直さない（11/20 の更新の検査）', async () => {
  const 中継 = 偽の中継(() => ({ 記録: [], 外す: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } }));
  const 戻す = 中継を差し替える(中継);
  // 時計を差し替える（30 秒待たずに確かめる）
  const 元の時計 = global.setTimeout;
  const 待ちの長さ = [];
  global.setTimeout = (手, 長さ, ...残り) => {
    if (長さ >= 30 * 1000) {
      待ちの長さ.push(長さ);
      return 元の時計(手, 5, ...残り);
    }
    return 元の時計(手, 長さ, ...残り);
  };
  try {
    const { store, 雲 } = 部員の店({
      雲の境目: { 団体, 記録: 時(10), 部員: 0, ごみ箱: 0, 卒業生: 0 },
      全部そろえた時刻: Date.now(),
      lastSyncTime: Date.now(),
    });
    // 前の決まり：印を読めない
    雲.状態.見張りを断る = (道) => 道 === 印の道;
    await store.getState().listenToSessions();
    await 待つ(30);
    assert.ok(待ちの長さ.length >= 2, '断られた見張りを張り直していない');
    assert.ok(待ちの長さ[1] > 待ちの長さ[0], '張り直しの間を延ばしていない');
    // 決まりを配った：次の張り直しで見張れる → ほかの端末の保存で取り直す
    雲.状態.見張りを断る = null;
    await 待つ(30);
    await 雲.api.setDoc(雲.api.doc(null, 印の道, 'sessions'), { at: 雲.api.serverTimestamp() });
    await 待つ(1700);
    assert.strictEqual(中継.呼んだ.length, 1, '張り直したあとの印で中継から取り直さない');
    // 止めたら、もう張り直さない
    雲.状態.見張りを断る = (道) => 道 === 印の道;
    store.getState().stopListeningToSessions();
    const 止めたときの数 = 待ちの長さ.length;
    await 待つ(30);
    assert.strictEqual(待ちの長さ.length, 止めたときの数, '止めたあとも張り直した');
  } finally {
    global.setTimeout = 元の時計;
    戻す();
  }
});

test('部員（自分）の送り直しが断られたら、中継に id で聞いて雲にもう届いていれば同期済み（自分の写っていない記録は 外す に入れば届いている）', async () => {
  // 中継は日付をミリ秒で返す（jibun.mjs の 値に。日時型は Date.parse）。again は雲の版のあとで保存し直した手元の版
  const 中継 = 偽の中継((体) =>
    体.形 === 'id'
      ? {
          記録: 体.ids
            .filter((id) => ['mine', 'diff', 'again'].includes(id))
            .map((id) => ({
              id,
              title: id === 'diff' ? '別の練習' : '練習',
              date: 時(0),
              archers: [自分の列()],
            })),
          外す: 体.ids.filter((id) => id === 'blank'),
        }
      : { 記録: [], 外す: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } }
  );
  const 戻す = 中継を差し替える(中継);
  try {
    const 未送 = (id) => ({
      id,
      title: '練習',
      // again は雲の版のあとで直して保存し直した版（保存のたびに日付を付け直す）
      date: id === 'again' ? 時(30) : 時(0),
      lastModified: 時(1),
      archers: id === 'blank' ? [{ id: 'b1', name: '', marks: ['○'] }] : [自分の列()],
      syncStatus: '未同期',
    });
    const { store, 雲 } = 部員の店({ sessions: ['mine', 'blank', 'diff', 'again'].map(未送) });
    雲.状態.断る = (やること) => (やること.操作 || []).some((一つ) => 一つ.道 === 記録の道);
    await store.getState().syncSessions({ 取りに行かない: true });
    await 待つ(150);
    const 手元 = (id) => store.getState().sessions.find((一つ) => 一つ.id === id);
    assert.strictEqual(手元('mine').syncStatus, '同期済み', '雲にもう届いていたのに送れない');
    assert.strictEqual(
      手元('blank').syncStatus,
      '同期済み',
      '自分の写っていない記録（中継の 外す に入る）が届いた扱いにならない'
    );
    assert.strictEqual(手元('diff').送れない, true, '題の違う雲の写しを届いた扱いにした');
    assert.strictEqual(
      手元('again').送れない,
      true,
      '日付の違う（あとで保存し直した）版を届いた扱いにした（直しが黙って消える）'
    );
    // 1 件ずつ聞く（送る順は記録の並び＝日付の新しい順なので、順は見ない）
    assert.deepStrictEqual(
      中継.呼んだ
        .filter((一つ) => 一つ.体.形 === 'id')
        .map((一つ) => 一つ.体.ids)
        .sort(),
      [['again'], ['blank'], ['diff'], ['mine']]
    );
  } finally {
    戻す();
  }
});

test('団体の端末が記録かゴミ箱を書いたら、書けたあとに記録が変わった印を置く（ほかの置き場では置かない）', async () => {
  const { store, 雲 } = ストアを用意する();
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    sessions: [{ id: 's1', date: 時(0), lastModified: Date.now(), archers: [], syncStatus: '未同期' }],
    members: [],
    alumni: [],
    trash: [],
  });
  await store.getState().syncSessions();
  await 待つ(50);
  assert.ok(雲.値(記録の道, 's1'));
  const 印 = 雲.値(印の道, 'sessions');
  assert.ok(印 && 印.at, '記録を送ったのに印を置いていない');
  assert.deepStrictEqual(Object.keys(印), ['at'], '印に時刻のほかの欄を書いた');
});

test('中継へ届かないときは、通信が切れていただけの形（unavailable）。電波が無いと分かっていれば中継を呼ばない', async () => {
  const 届かない = {
    中継がある: () => true,
    中継へfetch: async () => {
      throw new TypeError('Failed to fetch');
    },
  };
  await assert.rejects(
    () => 自分の記録.中継から取る({ 団体, 形: '全部' }, { 中継: 届かない }),
    (誤り) => 誤り.code === 'unavailable'
  );
  const 中継 = 偽の中継(() => ({ 記録: [], 外す: [], 続き: null, 境目: {} }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store } = 部員の店({
      isNetworkOnline: false,
      雲の境目: { 団体, 記録: 1, 部員: 0, ごみ箱: 0, 卒業生: 0 },
      全部そろえた時刻: Date.now(),
    });
    await store.getState().syncSessions();
    await 待つ(20);
    assert.strictEqual(中継.呼んだ.length, 0, '電波が無いのに中継を呼んだ');
    assert.notStrictEqual(store.getState().syncStatus, '同期エラー');
  } finally {
    戻す();
  }
});

test('起動の取り込み：中継でそろえていない部員（自分）の端末は、全部を中継から取り直す。次の起動は差分（11/20 の見直し）', async () => {
  const 中継 = 偽の中継(() => ({
    // 端末に何も残らないと、次の起動も全件になる（前からの決まり）。自分の記録を 1 件返す
    記録: [{ id: 'mine', date: 時(0), lastModified: 時(40), archers: [自分の列()] }],
    外す: [],
    続き: null,
    境目: { 記録: 時(40), ごみ箱: 0 },
  }));
  const 戻す = 中継を差し替える(中継);
  try {
    // 3 段目より前の控え：境目に取り方が無い（直接読んでそろえた）。ほかの人の記録が残っている
    const { store } = 部員の店({
      雲の境目: { 団体, 記録: 時(10), 部員: 0, ごみ箱: 0, 卒業生: 0 },
      全部そろえた時刻: Date.now(),
      sessions: [
        {
          id: 'old',
          date: 時(0),
          lastModified: 時(5),
          archers: [{ name: '佐藤 花子', memberId: 'm2', marks: ['○'] }],
          syncStatus: '同期済み',
        },
      ],
    });
    await store.getState().起動時に取り込む();
    assert.strictEqual(中継.呼んだ[0].体.形, '全部', '中継でそろえていないのに差分で済ませた');
    assert.deepStrictEqual(
      store.getState().sessions.map((r) => r.id),
      ['mine'],
      '前に届いていたほかの人の記録が残った'
    );
    assert.strictEqual(store.getState().雲の境目.取り方, '中継');
    // 次の起動は差分（境目の取り方は差分の同期でも引き継ぐ）
    await store.getState().起動時に取り込む();
    assert.strictEqual(中継.呼んだ.at(-1).体.形, '差分');
    assert.strictEqual(store.getState().雲の境目.取り方, '中継');
  } finally {
    戻す();
  }
});

test('起動の取り込み：閉じている間に役が替わっていたら、雲の役で取り方を決める（控えの古い役で直接読まない）', async () => {
  const 中継 = 偽の中継(() => ({ 記録: [], 外す: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store, 雲, 読んだ道 } = 部員の店({ 役の設定: { 役: {}, 割り当て: { m1: 'zenin' } } });
    // 雲では部員（自分）に替わっている
    await 雲.api.setDoc(雲.api.doc(null, `groups/${団体}/config`, 'roles'), { 役: {}, 割り当て: {} });
    await store.getState().起動時に取り込む();
    assert.deepStrictEqual(store.getState().役の設定, { 役: {}, 割り当て: {} });
    assert.ok(中継.呼んだ.length > 0, '雲の役（部員（自分））なのに中継を呼ばない');
    assert.ok(!読んだ道.includes(記録の道), '控えの古い役で記録を直接読んだ');
  } finally {
    戻す();
  }
});

test('全員を見る役に上がったら、中継でそろえた控え（ほかの人の列が空）を雲の記録で全部そろえ直す（12/31）', async () => {
  // 前は、閉じている間に上がると差分だけで済ませ、ほかの人の列が空のまま最長 7 日残った。運営の役の人が
  // その記録の ○× を直すと、空の列ごと雲へ送って、ほかの人の ○× を消すおそれがあった
  const ほかの人 = { id: 'a2', name: '佐藤 花子', memberId: 'm2', marks: ['○', '×'] };
  const 控え = () => ({
    雲の境目: { 団体, 取り方: '中継', 記録: 時(20), 部員: 0, ごみ箱: 0, 卒業生: 0 },
    全部そろえた時刻: Date.now(),
    sessions: [
      {
        id: 's1',
        date: 時(0),
        lastModified: 時(5),
        syncStatus: '同期済み',
        archers: [自分の列(), { id: 'a2', name: '', marks: [], substitutions: {}, substitutionIds: {} }],
      },
    ],
  });
  const 役 = { 役: {}, 割り当て: { m1: 'unei' } };
  const 道たち = {
    // 閉じている間に上がった
    起動: async (store, 雲) => {
      await 雲.api.setDoc(雲.api.doc(null, `groups/${団体}/config`, 'roles'), 役);
      await store.getState().起動時に取り込む();
    },
    // 開いている間に上がったが、そのときの取り直しに失敗した。次の同期（5 分ごと・引いて更新）でそろえ直す
    次の同期: async (store) => {
      store.setState({ 役の設定: 役 });
      await store.getState().syncSessions();
      await 待つ(50);
    },
  };
  for (const [名, する] of Object.entries(道たち)) {
    const { store, 雲 } = 部員の店(控え());
    雲.置く(記録の道, 's1', { id: 's1', date: 時(0), lastModified: 時(5), archers: [自分の列(), ほかの人] });
    await する(store, 雲);
    assert.equal(store.getState().sessions[0].archers[1].name, '佐藤 花子', 名);
    assert.deepEqual(store.getState().sessions[0].archers[1].marks.slice(0, 2), ['○', '×'], 名);
    assert.equal(store.getState().雲の境目.取り方, '直接', 名);
  }
});

test('見張りを付ける前に印が進んでいたら、付けたときに取り直す（最後の同期より新しい印）', async () => {
  const 中継 = 偽の中継(() => ({ 記録: [], 外す: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store, 雲 } = 部員の店({
      雲の境目: { 団体, 取り方: '中継', 記録: 時(10), 部員: 0, ごみ箱: 0, 卒業生: 0 },
      全部そろえた時刻: Date.now(),
      lastSyncTime: Date.now() - 60000,
    });
    await 雲.api.setDoc(雲.api.doc(null, 印の道, 'sessions'), { at: 雲.api.serverTimestamp() });
    await store.getState().listenToSessions();
    await 待つ(1700);
    assert.strictEqual(中継.呼んだ.length, 1, '最後の同期より新しい印なのに取り直さない');
    store.getState().stopListeningToSessions();
  } finally {
    戻す();
  }
});

test('中継から取る：呼びすぎ（429）で断られたら、待って同じページから送り直す。続けば誤り（11/20）', async () => {
  let 回 = 0;
  const 中継 = 偽の中継((体) => {
    回 += 1;
    if (回 <= 2) return { __状態: 429, error: '呼びすぎです' };
    return { 記録: [{ id: 's1' }], 外す: [], 続き: null, 境目: { 記録: 1, ごみ箱: 0 }, __体: 体 };
  });
  const 待った = [];
  const 出 = await 自分の記録.中継から取る(
    { 団体, 形: '全部' },
    { 中継, 待つ: async (ミリ秒) => void 待った.push(ミリ秒) }
  );
  assert.deepStrictEqual(
    出.記録たち.map((r) => r.id),
    ['s1']
  );
  assert.strictEqual(待った.length, 2, '断られたのに待たずに送った');
  assert.ok(待った.every((ミリ秒) => ミリ秒 >= 10000));
  // ずっと断られたら誤り（同期の誤りの形）
  const ずっと = 偽の中継(() => ({ __状態: 429, error: '呼びすぎです' }));
  await assert.rejects(
    () => 自分の記録.中継から取る({ 団体, 形: '全部' }, { 中継: ずっと, 待つ: async () => {} }),
    (誤り) => 誤り.code === 'resource-exhausted'
  );
});

test('中継から記録を取れなくても、送れていない記録は雲へ送る。同期は誤りにして、入り直しの窓は出さない（12/11 本人）', async () => {
  const 落ちた = 偽の中継(() => ({ __状態: 503, error: '混んでいます' }));
  const 戻す = 中継を差し替える(落ちた);
  try {
    const 記録 = { id: 's9', title: '練習', date: Date.now() - 1000, lastModified: Date.now(), archers: [] };
    const { store, 雲 } = 部員の店({ sessions: [Object.assign({}, 記録, { syncStatus: '未同期' })] });
    await store.getState().syncSessions();
    await 待つ(50);
    assert.ok(落ちた.呼んだ.length > 0, '中継を呼んでいない');
    assert.ok(雲.値(記録の道, 's9'), '中継が落ちているあいだ、送れていない記録を送らなかった');
    assert.strictEqual(store.getState().syncStatus, '同期エラー');
    assert.ok(!store.getState().入り直しが要る, '入り直しの窓を出した');
    assert.ok(
      store.getState().sessions.some((一つ) => 一つ.id === 's9'),
      '取れなかったのに手元の記録を消した'
    );
  } finally {
    戻す();
  }
});

test('取り込みの途中（中継が答えたあと、取り込みが終わる前）にほかの端末が保存したら、見張りを付けたときに取り直す', async () => {
  const 中継 = 偽の中継(() => ({ 記録: [], 外す: [], 続き: null, 境目: { 記録: 時(10), ごみ箱: 0 } }));
  const 戻す = 中継を差し替える(中継);
  try {
    const { store, 雲 } = 部員の店();
    const 元 = 中継.中継へfetch;
    中継.中継へfetch = async (...引数) => {
      const 答え = await 元(...引数);
      if (中継.呼んだ.length > 1) return 答え;
      await 待つ(5);
      await 雲.api.setDoc(雲.api.doc(null, 印の道, 'sessions'), { at: 雲.api.serverTimestamp() });
      await 待つ(5);
      return 答え;
    };
    await store.getState().fetchAndOverwriteFromCloud();
    assert.strictEqual(中継.呼んだ.length, 1);
    await store.getState().listenToSessions();
    await 待つ(1700);
    assert.strictEqual(中継.呼んだ.length, 2, '取り込みの途中の保存を、もう取ったものと取り違えた');
    store.getState().stopListeningToSessions();
  } finally {
    戻す();
  }
});

test('中継の返事が来なければ、待ちきって通信の誤りにする（前は時間切れが無く、同期が止まった。2026-12-30）', async () => {
  const 中継 = {
    中継がある: () => true,
    中継へfetch: (道, 頼み) =>
      new Promise((_, 断る) => 頼み.signal.addEventListener('abort', () => 断る(頼み.signal.reason))),
  };
  const 生かす = setTimeout(() => {}, 5000); // AbortSignal.timeout だけでは node が先に終わる
  try {
    await assert.rejects(
      自分の記録.中継から取る({ 団体, 形: '差分' }, { 中継, 待つ長さ: 20 }),
      (誤り) => 誤り.code === 'unavailable'
    );
  } finally {
    clearTimeout(生かす);
  }
});

test('途中で切れた答えは、空の答えとして受け取らない（全部を取るときに手元の記録を外さない。2026-12-30）', async () => {
  const 中継 = {
    中継がある: () => true,
    中継へfetch: async () => new Response('{"記録":[{"id":"s1"', { status: 200 }),
  };
  await assert.rejects(
    自分の記録.中継から取る({ 団体, 形: '全部' }, { 中継 }),
    (誤り) => 誤り.code === 'unavailable'
  );
});

test('部員（自分）：ほかの端末が完全に消した記録の知らせを見たら、中継に聞いて、雲に無い記録だけ外す（2027-01-01）', async () => {
  const 中継 = 偽の中継((体) =>
    体.形 === 'id'
      ? { 記録: [{ id: 's2', archers: [自分の列()], lastModified: 時(2) }], 外す: ['s1'] }
      : { 記録: [], 外す: [], 消えた: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } }
  );
  const 戻す = 中継を差し替える(中継);
  try {
    const 記録 = (id, 足す) => ({
      id,
      lastModified: 時(2),
      syncStatus: '同期済み',
      archers: [自分の列()],
      ...足す,
    });
    const { store, 雲, 読んだ道 } = 部員の店({
      雲の境目: { 団体, 取り方: '中継', 記録: 時(10), 部員: 0, ごみ箱: 時(5), 卒業生: 0 },
      全部そろえた時刻: Date.now(),
      sessions: [記録('s1'), 記録('s2'), 記録('s3'), 記録('s4', { syncStatus: '未同期' })],
    });
    雲.置く(印の道, 'sessions', { at: 雲.api.Timestamp.fromMillis(時(25)) });
    雲.置く(印の道, 'kieta-abc123', {
      at: 雲.api.Timestamp.fromMillis(時(20)),
      ids: ['s1', 's2', 's4', 'hoka'],
    });
    await store.getState().syncSessions();
    await 待つ(50);
    const id頼み = 中継.呼んだ.filter((一つ) => 一つ.体.形 === 'id' && 一つ.体.ids.includes('s1'));
    assert.deepStrictEqual(
      id頼み.map((一つ) => 一つ.体.ids),
      [['s1', 's2']],
      '手元に在って送るものの無い記録だけを、1 回で聞く'
    );
    assert.deepStrictEqual(
      store
        .getState()
        .sessions.map((r) => r.id)
        .sort(),
      ['s2', 's3', 's4']
    );
    assert.ok(!読んだ道.includes(記録の道), '部員（自分）が雲の記録を直接読んだ');
    // 見た所は、完全に消した知らせの時刻だけで進める（記録が変わった印の新しい時刻では進めない）
    assert.strictEqual(store.getState().雲の境目.消えた, 時(20));
    // 同じ知らせで、もう一度は聞かない
    await store.getState().syncSessions();
    await 待つ(50);
    assert.strictEqual(中継.呼んだ.filter((一つ) => (一つ.体.ids || []).includes('s2')).length, 1);
  } finally {
    戻す();
  }
});
