/**
 * ライブ記録（Realtime Database）の検査。
 *
 *   npm test
 *
 * 偽の RTDB を相手に、端末を2台まで作って動かす。これまでライブ同期は
 * 検査が1件も無く、偽物も空実装だったため一度も確かめられていなかった。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 検査の合言葉, 待つ } = require('./helpers/storeHarness');

const 団体 = '100001';
const ライブ名 = '朝練';
const 道 = `live_sessions/${検査の合言葉}/${ライブ名}/state`;
const 本数 = 4;

const 射手 = (o) =>
  Object.assign(
    {
      id: 'a1',
      name: '一人目',
      gender: '男性',
      grade: 1,
      marks: ['', '', '', ''],
      lockedBlocks: {},
      substitutions: {},
      substitutionIds: {},
      arrowLocations: [null, null, null, null],
      lastModified: 1000,
    },
    o
  );

function 端末(既存のライブ, 射手たち) {
  const { store, ライブ, 知らせ } = ストアを用意する(undefined, 既存のライブ);
  store.setState({
    activeGroupId: 団体,
    // ライブは合言葉の枝に置く。無いと送信が入口で帰る（storeHarness を参照）
    ライブの合言葉: { 団体: 団体, 合言葉: 検査の合言葉 },
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    members: [],
    alumni: [],
    sessions: [],
    trash: [],
    permanentlyDeleted: {},
    archers: 射手たち || [],
    shotsPerRound: 本数,
    isLiveActive: false,
    isHost: false,
    liveSessionName: null,
    lastPushedTimestamp: 0,
    lastResetHandled: 0,
    historyStack: [],
    redoStack: [],
  });
  return { store, ライブ, 知らせ };
}

const 手元の射手 = (store, id = 'a1') => store.getState().archers.find((a) => a.id === id);

// ──────────────────────────────────────────────────────────────
test('開始：同名が無ければ開始できる', async () => {
  const { store, ライブ } = 端末(null, [射手()]);
  assert.equal(await store.getState().startLiveSync(ライブ名), '開始した');
  assert.equal(store.getState().isLiveActive, true);
  assert.ok(ライブ.値(道), 'RTDB に載っている');
});

test('開始：同名があれば開始しない', async () => {
  const { store, ライブ } = 端末(null, [射手()]);
  ライブ.置く(`live_sessions/${検査の合言葉}/${ライブ名}/state`, { status: 'active', timestamp: 1 });
  assert.equal(await store.getState().startLiveSync(ライブ名), '同名あり');
  assert.equal(store.getState().isLiveActive, false);
});

test('開始：確かめられなければ開始しない（進行中のライブを潰さない）', async () => {
  // 元は確認が例外で失敗しても、そのまま作成へ進んで同名のライブを上書きしていた
  const { store, ライブ } = 端末(null, [射手()]);
  ライブ.置く(道, { status: 'active', timestamp: 1, archers: [射手({ marks: ['○', '', '', ''] })] });
  ライブ.状態.失敗させる = true;
  const 元の = ライブ.api.get;
  ライブ.api.get = () => {
    throw new Error('偽の通信失敗');
  };
  assert.equal(await store.getState().startLiveSync(ライブ名), '確認できない');
  assert.equal(store.getState().isLiveActive, false, 'ライブを始めていない');
  assert.deepEqual(ライブ.値(道).archers[0].marks, ['○', '', '', ''], '進行中の内容が残っている');
  ライブ.api.get = 元の;
});

test('主催：見張りが断られたら（期限切れなど）、ライブから離れて知らせ、記録は残す', async () => {
  const { store, ライブ, 知らせ } = 端末(null, [射手()]);
  // 同名を確かめたすぐあとに、枝の期限が切れる（見張りは付けたとたんに断られる）
  const 元の = ライブ.api.get;
  ライブ.api.get = (参照) => {
    const 返り = 元の(参照);
    ライブ.置く(`live_limits/${検査の合言葉}`, 1);
    return 返り;
  };
  await store.getState().startLiveSync(ライブ名);
  ライブ.api.get = 元の;
  await 待つ(10);
  assert.equal(store.getState().isLiveActive, false);
  assert.equal(store.getState().archers.length, 1, '手元の記録が消えた');
  assert.match(JSON.stringify(知らせ), /お手元の記録は残っています/);
});

// ──────────────────────────────────────────────────────────────
test('矢所：主催者が置いた矢所が相手に届く', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  主.store.getState().updateArrowLocation('a1', 1, { x: 12, y: 34 });
  await 待つ(10);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);

  assert.deepEqual(手元の射手(参.store).arrowLocations, [null, { x: 12, y: 34 }, null, null]);
});

test('矢所：相手が1本記録しても、手元の矢所が消えない', async () => {
  // 直す前は、送信の項目に矢所が無く受信側を土台にしていたため、
  // 誰かが1本入れるたびに参加者全員の矢所が消えていた
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);

  参.store.getState().updateArrowLocation('a1', 0, { x: 5, y: 5 });
  await 待つ(10);
  const 参の矢所 = 手元の射手(参.store).arrowLocations;
  assert.deepEqual(参の矢所, [{ x: 5, y: 5 }, null, null, null], '前提：矢所が入っている');

  主.store.getState().updateMark('a1', 3, '○');
  await 待つ(10);

  assert.deepEqual(手元の射手(参.store).arrowLocations, 参の矢所, '矢所が残っている');
  assert.equal(手元の射手(参.store).marks[3], '○', '○は届いている');
});

test('矢所：○× を空に戻すと矢所も消え、取り消すと両方戻る（2 台とも。2026-12-31）', async () => {
  // ○× だけを送っていたので、雲に残った矢所がすぐ返ってきて、消したはずの矢所が全員の画面と保存した記録に残った
  const { 主, 参 } = await 二台([射手({ marks: ['', '×', '', ''] })]);
  主.store.getState().updateArrowLocation('a1', 1, { x: 12, y: 34 });
  await 待つ(10);
  参.store.getState().toggleMark('a1', 1); // × → 空
  await 待つ(10);
  for (const 台 of [主, 参]) {
    assert.equal(手元の射手(台.store).marks[1], '');
    assert.deepEqual(手元の射手(台.store).arrowLocations, [null, null, null, null]);
  }
  await 主.store.getState().sharedUndo(-1);
  await 待つ(10);
  for (const 台 of [主, 参]) {
    assert.equal(手元の射手(台.store).marks[1], '×');
    assert.deepEqual(手元の射手(台.store).arrowLocations[1], { x: 12, y: 34 });
  }
});

test('矢所：自分の送信の返りで、自分の矢所を消さない', async () => {
  // 主催者側にある「自分の送信の返りは見ない」判定が参加者側に無く、
  // 参加者は○を1つ入れるたびに自分の矢所を消していた
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);

  参.store.getState().updateArrowLocation('a1', 2, { x: 7, y: 8 });
  await 待つ(10);
  参.store.getState().updateMark('a1', 0, '×');
  await 待つ(10);

  assert.deepEqual(手元の射手(参.store).arrowLocations, [null, null, { x: 7, y: 8 }, null]);
});

test('返り：雲に断られた射手の追加は、次の通知で雲に合わせて消える（相手と食い違ったまま残さない）', async () => {
  // 前は「自分の送信の返りでは一覧を入れ替えない」決まりで、断られた射手を手元にだけ
  // 残していた。本物の Realtime Database は断られた書き込みを手元からも取り消すので、
  // 届いた盤面を正にすると、雲と同じ 1 人に戻る（2026-09-26）
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);
  assert.equal(参.store.getState().archers.length, 1);

  主.ライブ.状態.失敗させる = true;
  参.store.getState().addArcher();
  await 待つ(10);
  主.ライブ.状態.失敗させる = false;

  参.store.getState().updateMark('a1', 0, '○');
  await 待つ(20);

  assert.deepEqual(
    参.store.getState().archers.map((a) => a.id),
    主.store.getState().archers.map((a) => a.id),
    '2 台の顔ぶれが食い違った'
  );
  assert.equal(手元の射手(主.store).marks[0], '○');
});

// ── 2 台が同時に操作したとき（2026-09-26 に 2 台の e2e で再現した不具合）─────────
// 前は盤面をまとめて送る操作のたびに archers と shotsPerRound をまるごと書き、
// 受け取る側は自分の送信の返り（timestamp が自分のもの）では ○× しか取り込まなかった。
// 相手の連打の最中に射数を増やすと、相手の端末だけ射数が戻ったまま残った。
// 遅延を入れて、互いの書き込みがまだ届いていないうちに次を送る形を作る

/** 主催者と参加者の 2 台を、同じ射手たちで入れておく */
async function 二台(射手たち) {
  const 主 = 端末(null, 射手たち);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  return { 主, 参 };
}
/** 2 台の盤面（並び・名前・部員・射数・○×）がそろっているか */
function そろっている(主, 参) {
  const 形 = (store) =>
    JSON.stringify({
      射数: store.getState().shotsPerRound,
      列: store
        .getState()
        .archers.map((a) => [a.id, a.name || '', a.memberId || '', (a.marks || []).join('・')]),
    });
  assert.equal(形(参.store), 形(主.store), '2 台の盤面が食い違った');
}

test('同時：相手が連打している最中に射数を増やしても、2 台とも増えた射数になる', async () => {
  const { 主, 参 } = await 二台([射手()]);
  主.ライブ.状態.遅延 = 30;
  参.store.getState().toggleMark('a1', 0);
  主.store.getState().setShotsPerRound(8);
  await 待つ(10);
  // 主催者の射数が参加者に届くときも、参加者のまだ届いていない書き込みが残っている
  参.store.getState().toggleMark('a1', 1);
  await 待つ(150);
  主.ライブ.状態.遅延 = 0;
  assert.equal(参.store.getState().shotsPerRound, 8, '参加者の射数が戻ったまま');
  assert.equal(手元の射手(参.store).marks.length, 8);
  assert.deepEqual(手元の射手(主.store).marks.slice(0, 2), ['○', '○'], '連打の手が落ちた');
  そろっている(主, 参);
});

test('同時：2 台が別々の射手の人を選んでも、両方の選択が残る', async () => {
  const { 主, 参 } = await 二台([射手({ id: 'a1' }), 射手({ id: 'a2', name: '' })]);
  主.ライブ.状態.遅延 = 30;
  主.store.getState().setArcherMember('a1', { id: 'm1', name: '甲', gender: '男性', grade: 1 });
  参.store.getState().setArcherMember('a2', { id: 'm2', name: '乙', gender: '女性', grade: 2 });
  await 待つ(150);
  主.ライブ.状態.遅延 = 0;
  assert.equal(手元の射手(主.store, 'a1').memberId, 'm1');
  assert.equal(手元の射手(主.store, 'a2').memberId, 'm2', '参加者の選択が主催者に届いていない');
  assert.equal(手元の射手(参.store, 'a1').memberId, 'm1', '主催者の選択が参加者に届いていない');
  そろっている(主, 参);
});

test('同時：2 台が人を足しても、両方の人が残り、並びもそろう', async () => {
  const { 主, 参 } = await 二台([射手()]);
  主.ライブ.状態.遅延 = 30;
  主.store.getState().addArcher();
  参.store.getState().addArcher();
  await 待つ(150);
  主.ライブ.状態.遅延 = 0;
  assert.equal(主.store.getState().archers.length, 3, '足した人が消えた');
  そろっている(主, 参);
});

test('同時：片方が人を消し、もう片方が別の人を選んでも、両方が効く', async () => {
  const { 主, 参 } = await 二台([
    射手({ id: 'a1' }),
    射手({ id: 'a2', name: '' }),
    射手({ id: 'a3', name: '' }),
  ]);
  主.ライブ.状態.遅延 = 30;
  主.store.getState().deleteArcher('a3');
  参.store.getState().setArcherMember('a2', { id: 'm2', name: '乙', gender: '女性', grade: 2 });
  await 待つ(150);
  主.ライブ.状態.遅延 = 0;
  assert.deepEqual(
    主.store.getState().archers.map((a) => a.id),
    ['a1', 'a2'],
    '消した人が戻った・残した人が消えた'
  );
  assert.equal(手元の射手(主.store, 'a2').memberId, 'm2');
  そろっている(主, 参);
});

test('送信：○× だけを変える操作では、射手の一覧を書かない（相手の人の選択を古い一覧で戻さない）', async () => {
  const { 主 } = await 二台([射手()]);
  const 前 = 主.ライブ.記録.length;
  主.store.getState().clearArcherMarks('a1');
  主.store.getState().toggleMark('a1', 2);
  await 待つ(10);
  const 一覧を書いた = 主.ライブ.記録
    .slice(前)
    .filter((x) => (x.種別 === 'transaction' && /\/archers$/.test(x.道)) || (x.値 && 'archers' in x.値));
  assert.equal(一覧を書いた.length, 0, '○× だけの操作で射手の一覧を書いた');
});

test('矢所：受信に矢所が無い（古い版の相手）ときも手元を消さない', async () => {
  const { store, ライブ } = 端末(null, [射手({ arrowLocations: [{ x: 1, y: 1 }, null, null, null] })]);
  await store.getState().startLiveSync(ライブ名);
  await 待つ(10);

  // 古い版のアプリが送ってくる形（arrowLocations を持たない）を直に置く
  ライブ.置く(道, {
    status: 'active',
    timestamp: Date.now() + 1000,
    shotsPerRound: 本数,
    archers: [{ id: 'a1', name: '一人目', grade: 1, lastModified: Date.now() + 1000 }],
    marks_by_id: { a1: ['', '', '', '○'] },
    archer_timestamps: { a1: Date.now() + 1000 },
  });
  await 待つ(10);

  assert.deepEqual(手元の射手(store).arrowLocations, [{ x: 1, y: 1 }, null, null, null]);
  assert.equal(手元の射手(store).marks[3], '○', '相手の記録は受け取っている');
});

// ──────────────────────────────────────────────────────────────
test('○×：届いた盤面を正にする。雲の行が古い内容に変わったら、手元もそれに合わせる（食い違ったまま残さない）', async () => {
  // 前は「手元の行のほうが新しければ手元を残す」決まりで、この検査もそれを確かめていた。
  // それでは雲と手元が食い違ったまま残り、ほかの端末と見え方が違ってしまう
  //（2026-09-26 に 2 台の連打で再現した不具合と同じ形）。いまは ○× は届いた盤面を正にし、
  // 古い行で相手の手を消さないことは、送る側（変わったますだけを書く）で守る（下の検査）
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);

  // 参加者が入力し、その直後に古い内容の更新が2回届く場面を作る
  参.store.getState().updateMark('a1', 0, '○');
  await 待つ(10);
  const 入れた日時 = 手元の射手(参.store).lastModified;

  for (let i = 0; i < 2; i++) {
    主.ライブ.置く(道, {
      status: 'active',
      timestamp: Date.now() + i,
      shotsPerRound: 本数,
      archers: [射手({ lastModified: 入れた日時 - 500 })],
      marks_by_id: { a1: ['', '', '', ''] },
      archer_timestamps: { a1: 入れた日時 - 500 },
    });
    await 待つ(5);
  }

  assert.equal(手元の射手(参.store).marks[0], '', '雲の盤面に合わせていない（食い違ったまま）');
  assert.equal(手元の射手(参.store).lastModified, 入れた日時, '日時が巻き戻った');
});

test('○×：2 台が同じ射手の別のますを同時に入れても、両方に両方の手が出る（行まるごとで選ばない）', async () => {
  // 2026-09-26 に 2 台の e2e で再現した不具合。雲には 1 ますずつ書くので両方の手が載るのに、
  // 受け取る側が射手の行まるごとを新しいほうに決めていたため、片方の端末に相手の手が出なかった
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  // 届くのを遅らせて、互いの手を受け取る前に入れる
  主.ライブ.状態.遅延 = 30;
  主.store.getState().toggleMark('a1', 0);
  参.store.getState().toggleMark('a1', 2);
  await 待つ(120);
  主.ライブ.状態.遅延 = 0;
  for (const [名, 端] of [
    ['主', 主],
    ['参', 参],
  ]) {
    assert.deepStrictEqual(手元の射手(端.store).marks, ['○', '', '○', ''], `${名}に両方の手が出ていない`);
  }
  assert.deepStrictEqual(主.ライブ.値(道).marks_by_id.a1, ['○', '', '○', '']);
});

test('○×：盤面をまとめて送る操作でも変わったますだけを書く（受け取る前の相手の手を古い行で消さない）', async () => {
  const 主 = 端末(null, [射手({ marks: ['', '×', '', ''] })]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  // 参加者の ○ が主催者へ届く前に、主催者がその人の ○× を消す（盤面をまとめて送る操作）
  主.ライブ.状態.遅延 = 30;
  参.store.getState().toggleMark('a1', 0);
  主.store.getState().clearArcherMarks('a1');
  await 待つ(120);
  主.ライブ.状態.遅延 = 0;
  // 主催者が消したのは自分に見えていた × だけ。届いていなかった ○ は残り、2 台がそろう
  assert.deepStrictEqual(主.ライブ.値(道).marks_by_id.a1, ['○', '', '', ''], '古い行で相手の手を消した');
  for (const [名, 端] of [
    ['主', 主],
    ['参', 参],
  ]) {
    assert.deepStrictEqual(手元の射手(端.store).marks, ['○', '', '', ''], `${名}の見え方が雲と違う`);
  }
});

test('抜ける：主催者と参加者で分けず、どちらが抜けてもライブは残る', async () => {
  // 仕様。抜けるのは手元だけで、残った人はそのまま続けられる。
  // ライブを終わらせるのは「終了・保存」か、参加一覧から消したときだけ
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  assert.equal(参.store.getState().isLiveActive, true, '前提：参加できている');

  // 参加者が抜けても残る
  参.store.getState().stopLiveSync();
  await 待つ(20);
  assert.equal(主.store.getState().isLiveActive, true, '主催者は続いている');
  assert.notEqual(主.ライブ.値(道), null, '節点も残っている');

  // 主催者が抜けても残る
  主.store.getState().stopLiveSync();
  await 待つ(20);
  assert.equal(主.store.getState().isLiveActive, false, '抜けたのは手元だけ');
  assert.notEqual(主.ライブ.値(道), null, 'ライブは終わらせない');
  assert.notEqual(主.ライブ.値(道).status, 'finished', '終了扱いにもしない');
});

// ──────────────────────────────────────────────────────────────
const 日 = 24 * 60 * 60 * 1000;

test('共有履歴はライブの枝の外に置く（一覧の取得に付いてこない）', async () => {
  // 中に置くと、参加一覧が live_sessions/{団体} を丸ごと読むときに履歴まで
  // 降りてくる。実測で 47KB のうち 43KB が履歴だった
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  主.store.getState().updateMark('a1', 0, '○');
  await 待つ(20);

  assert.equal(主.store.getState().historySharedLen, 1, '前提：1手ぶん積まれている');
  assert.notEqual(主.ライブ.値(`live_history/${検査の合言葉}/${ライブ名}/0`), null, '外の枝に入っている');
  assert.equal(主.ライブ.値(`live_sessions/${検査の合言葉}/${ライブ名}/history`), null, '中には入っていない');

  // 取り消しは外の枝から読めている
  主.store.getState().undo();
  await 待つ(20);
  assert.equal(主.store.getState().archers[0].marks[0], '', '取り消しは効く');
});

test('片付け：ライブを消すと、外に置いた共有履歴も消える', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  主.store.getState().updateMark('a1', 0, '○');
  await 待つ(20);
  assert.notEqual(主.ライブ.値(`live_history/${検査の合言葉}/${ライブ名}/0`), null, '前提：履歴がある');

  assert.equal(await 主.store.getState().deleteLiveSession(ライブ名), '消した');
  await 待つ(20);

  assert.equal(主.ライブ.値(`live_sessions/${検査の合言葉}/${ライブ名}`), null, 'ライブが消える');
  assert.equal(主.ライブ.値(`live_history/${検査の合言葉}/${ライブ名}`), null, '履歴も消える');
});

test('片付け：断られたら「消せない」、圏外で返事が無ければ「届いていない」。どちらも消えたとは言わない', async () => {
  // 断りを黙って捨てていて、消えていないのに一覧から外れていた（2027-01-02）
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(20);
  主.store.setState({ liveSessionsList: [ライブ名] });
  主.ライブ.状態.失敗させる = true;
  assert.equal(await 主.store.getState().deleteLiveSession(ライブ名), '消せない');
  assert.deepEqual(主.store.getState().liveSessionsList, [ライブ名], '一覧に残る');

  主.ライブ.状態.失敗させる = false;
  主.ライブ.状態.オフライン = true;
  主.store.setState({ isNetworkOnline: false });
  assert.equal(await 主.store.getState().deleteLiveSession(ライブ名), '届いていない');

  主.ライブ.状態.オフライン = false;
  主.store.setState({ isNetworkOnline: true });
  assert.equal(await 主.store.getState().deleteLiveSession(ライブ名), '消した');
  assert.deepEqual(主.store.getState().liveSessionsList, []);
});

test('一覧：最終更新から14日を過ぎたライブは出さず、消す', async () => {
  // ライブはどちらが抜けても残る作りなので、放っておくと使われなくなった
  // ものが溜まり続ける
  const 端 = 端末();
  const いま = Date.now();
  端.ライブ.置く(`live_sessions/${検査の合言葉}/先月の練習/state`, {
    status: 'active',
    timestamp: いま - 20 * 日,
  });
  端.ライブ.置く(`live_sessions/${検査の合言葉}/今朝/state`, { status: 'active', timestamp: いま - 60000 });

  await 端.store.getState().fetchActiveLiveSessions();

  assert.deepEqual(端.store.getState().liveSessionsList, ['今朝'], '古いほうは出さない');
  assert.equal(端.ライブ.値(`live_sessions/${検査の合言葉}/先月の練習`), null, '古いほうは消えている');
  assert.notEqual(端.ライブ.値(`live_sessions/${検査の合言葉}/今朝`), null, '新しいほうは残す');
});

test('一覧：サーバーの時計に合わせられないときは、古くても消さない', async () => {
  // 時差が取れないと、判定は端末の時計に落ちる。時計が未来にずれた端末では
  // 全部が「14日超」に見える。消すと保存前の盤面ごと戻らないので、
  // 一覧から外すだけに留める（時計が合えば次の取得で戻ってくる）
  const 端 = 端末();
  端.ライブ.消す('.info/serverTimeOffset');
  const いま = Date.now();
  端.ライブ.置く(`live_sessions/${検査の合言葉}/先月の練習/state`, {
    status: 'active',
    timestamp: いま - 20 * 日,
  });
  端.ライブ.置く(`live_history/${検査の合言葉}/先月の練習/0`, { at: いま - 20 * 日 });

  await 端.store.getState().fetchActiveLiveSessions();

  assert.deepEqual(端.store.getState().liveSessionsList, [], '古いものは一覧に出さない');
  assert.notEqual(
    端.ライブ.値(`live_sessions/${検査の合言葉}/先月の練習`),
    null,
    '時計が合っていないのに消してしまった'
  );
  assert.notEqual(
    端.ライブ.値(`live_history/${検査の合言葉}/先月の練習`),
    null,
    '共有履歴まで消してしまった'
  );
});

test('一覧：最終更新が新しい順に並べる', async () => {
  const 端 = 端末();
  const いま = Date.now();
  端.ライブ.置く(`live_sessions/${検査の合言葉}/おととい/state`, {
    status: 'active',
    timestamp: いま - 2 * 日,
  });
  端.ライブ.置く(`live_sessions/${検査の合言葉}/さっき/state`, { status: 'active', timestamp: いま - 60000 });
  端.ライブ.置く(`live_sessions/${検査の合言葉}/昨日/state`, { status: 'active', timestamp: いま - 1 * 日 });

  await 端.store.getState().fetchActiveLiveSessions();

  assert.deepEqual(端.store.getState().liveSessionsList, ['さっき', '昨日', 'おととい']);
});

test('一覧：判定にはサーバーが打った日時を使う（端末の時計に頼らない）', async () => {
  // 端末の時計が大きく狂っていると、使用中のライブを「古い」と見なして
  // 消しかねない。timestamp は書いた端末の時計、updated_at はサーバーの時計
  const 端 = 端末();
  const いま = Date.now();
  端.ライブ.置く(`live_sessions/${検査の合言葉}/時計がずれた端末/state`, {
    status: 'active',
    timestamp: いま - 30 * 日, // 端末の時計が30日遅れている
    updated_at: いま - 60000, // サーバーから見れば1分前
  });
  端.ライブ.置く(`live_sessions/${検査の合言葉}/本当に古い/state`, {
    status: 'active',
    timestamp: いま - 60000, // 端末の時計は進んでいる
    updated_at: いま - 30 * 日, // サーバーから見れば30日前
  });

  await 端.store.getState().fetchActiveLiveSessions();

  assert.ok(
    端.store.getState().liveSessionsList.includes('時計がずれた端末'),
    '端末の時計が遅れていても消さない'
  );
  assert.notEqual(端.ライブ.値(`live_sessions/${検査の合言葉}/時計がずれた端末`), null, '節点も残す');
  assert.ok(!端.store.getState().liveSessionsList.includes('本当に古い'), 'サーバー基準で古いものは出さない');
  assert.equal(
    端.ライブ.値(`live_sessions/${検査の合言葉}/本当に古い`),
    null,
    'サーバー基準で古いものは消す'
  );
});

test('一覧：最終更新が分からないライブは消さない', async () => {
  // 判断できないものを消すほうが危ない
  const 端 = 端末();
  端.ライブ.置く(`live_sessions/${検査の合言葉}/日時なし/state`, { status: 'active' });

  await 端.store.getState().fetchActiveLiveSessions();

  assert.deepEqual(端.store.getState().liveSessionsList, ['日時なし'], '一覧には出す');
  assert.notEqual(端.ライブ.値(`live_sessions/${検査の合言葉}/日時なし`), null, '消さない');
});

test('終了：参加者がライブ節点を作り直さない', async () => {
  // 直す前は finished を受けたあと reset を送り返しており、届くのが遅れると
  // 主催者が消した節点を作り直して、幽霊セッションが一覧に残っていた
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);

  // 参加者の書き込みが遅れて届く場面を作る。主催者は終了の2秒後に節点を消すので、
  // 遅れた書き込みは「消したあと」に届く
  主.ライブ.状態.遅延 = 40;
  主.ライブ.置く(道, { status: 'finished', timestamp: Date.now() + 5000 });
  await 待つ(10);

  assert.equal(参.store.getState().isLiveActive, false, '参加者のライブが終わっている');
  主.ライブ.消す(`live_sessions/${検査の合言葉}/${ライブ名}`); // 主催者の後始末
  await 待つ(80); // 遅れていた書き込みが届くのを待つ
  主.ライブ.状態.遅延 = 0;

  assert.equal(主.ライブ.値(`live_sessions/${検査の合言葉}/${ライブ名}`), null, '節点が作り直されていない');
});

test('リセット：受け取ったリセットを送り返さない', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);

  const 前の書き込み数 = 主.ライブ.記録.length;
  主.ライブ.置く(道, {
    status: 'active',
    timestamp: Date.now() + 1000,
    reset_at: Date.now() + 1000,
    shotsPerRound: 本数,
    archers: [],
  });
  await 待つ(20);

  assert.equal(主.store.getState().archers.length, 0, 'リセットは効いている');
  assert.equal(主.ライブ.記録.length, 前の書き込み数, '送り返していない');
});

// ── 盤面が空になったこと・片付けが、相手にも届くか（2026-12-31）──
// 本物の Realtime Database は空の配列を消すので、列の無い盤面は archers の無い形で届く
const 列の名 = (端) => 端.store.getState().archers.map((一人) => 一人.name + 一人.marks.join(''));
const 主と参 = async (主の射手, 参の射手 = []) => {
  const 主 = 端末(null, 主の射手);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  const 参 = 端末(主.ライブ, 参の射手);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  return [主, 参];
};

test('空の盤面：最後の列を消す・取り消す・やり直すが、相手にも届く', async () => {
  const [主, 参] = await 主と参([射手({ marks: ['○', '', '', ''] })]);
  const 前 = 列の名(主);
  主.store.getState().deleteArcher('a1');
  await 待つ(20);
  assert.deepEqual([列の名(主), 列の名(参)], [[], []], '最後の列を消した');
  主.store.getState().undo();
  await 待つ(40);
  assert.deepEqual([列の名(主), 列の名(参)], [前, 前], '取り消した');
  参.store.getState().redo();
  await 待つ(40);
  assert.deepEqual([列の名(主), 列の名(参)], [[], []], '相手がやり直した');
});

test('交代と鍵：相手が 2 射目の交代・2 立目の鍵を付けた記録を、受け取った側が保存しても、射の持ち主がずれない', async () => {
  // 本物の Realtime Database は { 1: '二' } を [ <穴>, '二' ] で返す（src/nisenoKumo.js の 写し）
  const { その射の部員id } = require('../src/statsRules');
  const [主, 参] = await 主と参([射手({ memberId: 'm1', marks: ['○', '○', '○', '○'] })]);
  主.store.getState().setSubstitution('a1', 1, '二人目', 'm2');
  主.store.getState().toggleLock('a1', 1);
  await 待つ(20);
  assert.deepEqual(参.store.getState().archers[0].substitutions, { 1: '二人目' });
  await 参.store.getState().saveSession('朝の記録', '', true, []);
  const 保存した = 参.store.getState().sessions[0].archers[0];
  assert.deepEqual(保存した.substitutions, { 1: '二人目' });
  assert.deepEqual(保存した.substitutionIds, { 1: 'm2' });
  assert.deepEqual(保存した.lockedBlocks, { 1: true });
  assert.deepEqual(
    [0, 1, 3].map((射) => その射の部員id(保存した, 射)),
    ['m1', 'm2', 'm2']
  );
});

test('空の盤面：まだ列の無いライブに入ると、手元に残っていた記録表は消える', async () => {
  const [主, 参] = await 主と参([], [射手({ id: 'z9', name: '前の盤面' })]);
  assert.deepEqual([列の名(主), 列の名(参)], [[], []]);
});

test('空の盤面：印の無い「archers が無い」便り（一覧がまだ着いていない）では、手元の盤面を消さない', async () => {
  const [主] = await 主と参([射手()]);
  const { archers: _一覧, ...残り } = 主.ライブ.値(道);
  主.ライブ.置く(道, Object.assign(残り, { timestamp: Date.now() + 5 }));
  await 待つ(20);
  assert.equal(列の名(主).length, 1);
});

test('片付け：時計の進んだ端末が一度片付けていても、そのあとの相手の片付けが届く', async () => {
  const 主 = 端末(null, []);
  const 本当の今 = Date.now;
  Date.now = () => 本当の今() + 60 * 60 * 1000;
  try {
    主.store.getState().resetCurrentSession();
  } finally {
    Date.now = 本当の今;
  }
  主.store.setState({ archers: [射手()] });
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  参.store.getState().resetCurrentSession();
  await 待つ(20);
  assert.deepEqual([列の名(主), 列の名(参)], [[], []]);
  assert.notEqual(
    主.store.getState().lastResetHandled,
    主.store.getState().lastPushedTimestamp,
    '知らせも出る'
  );
});

test('片付け：片付けと足し直しが 1 つの便りで届いても（圏外から戻った）、主催の盤面に足し直した列が出る', async () => {
  const [主] = await 主と参([射手()]);
  const 今 = Date.now() + 50;
  主.ライブ.置く(
    道,
    Object.assign({}, 主.ライブ.値(道), {
      reset_at: 今,
      timestamp: 今,
      archers: [射手({ id: 'b1', name: '足し直した人' })],
      marks_by_id: { b1: ['○', '', '', ''] },
      history_len: 2,
      history_max: 2,
    })
  );
  await 待つ(20);
  assert.deepEqual(列の名(主), ['足し直した人○']);
  assert.equal(主.store.getState().historySharedLen, 2, '取り消せる手の数');
});

test('片付け：片付けのあったライブに入った人は、取り消しがすぐ押せて、「リセットしました」は出ない', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  主.store.getState().resetCurrentSession();
  await 待つ(10);
  主.store.getState().addArcher(0, '男子');
  await 待つ(20);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  const 参の = 参.store.getState();
  assert.equal(参の.historySharedLen, 主.store.getState().historySharedLen);
  assert.ok(参の.historySharedLen > 0, '前提：取り消せる手がある');
  assert.equal(参の.lastResetHandled, 参の.lastPushedTimestamp, '入る前の片付けは知らせない');
});

test('入り直し：最後に書いたのが自分でも、参加した直後に盤面が出る', async () => {
  // 自分の送信の返りを無視する判定が、参加して最初の1通にも当たっていた。
  // 当たると、誰かが次に何かするまで盤面が空のままになる
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);

  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  assert.equal(参.store.getState().archers.length, 1, '前提：一度は届いている');

  // 参加者が最後の書き込み手になる
  参.store.getState().updateMark('a1', 0, '○');
  await 待つ(20);
  assert.equal(
    参.ライブ.値(道).timestamp,
    参.store.getState().lastPushedTimestamp,
    '前提：最後に書いたのは参加者'
  );

  // 退出して入り直す
  参.store.getState().stopLiveSync();
  await 待つ(10);
  assert.equal(参.store.getState().archers.length, 0, '前提：退出で盤面が消える');

  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);

  assert.equal(参.store.getState().archers.length, 1, '入り直してすぐ盤面が出る');
  assert.equal(参.store.getState().archers[0].marks[0], '○', '○× も揃っている');
});

// ──────────────────────────────────────────────────────────────
// 自分の送信の返りの扱い。
// 返りを「スナップショットごと」捨てると、同時に書いた相手の○×まで
// 道連れになる。かといって素通しにすると、返りには矢所が載っていないので
// 手元の矢所が消える。両方を同時に満たす必要がある。
// ──────────────────────────────────────────────────────────────

/** 主催者としてライブに入った端末を作る */
async function 主催の端末(射手たち) {
  const { store, ライブ } = 端末(null, 射手たち);
  assert.equal(await store.getState().startLiveSync(ライブ名), '開始した');
  return { store, ライブ };
}

test('受信：相手が射数を減らしたら、手元の○×も射数までに収まる', async () => {
  // 受け取りの正規化は、短い○×は伸ばすが長いほうは切らない。
  // 相手が8射→4射に減らしたとき、手元の射手のほうが新しいと、射数だけ4に
  // なって○×は8のまま残る。はみ出したますは画面に出ないのに、的中数は
  // marks を丸ごと数えるので数に入ってしまう
  const 八射 = ['', '', '', '', '○', '○', '○', '○'];
  const { store, ライブ } = await 主催の端末([射手({ marks: 八射, lastModified: 9999 })]);
  store.setState({ shotsPerRound: 8 });
  await 待つ(10);

  // 相手が射数を4に減らした通知。射手そのものは手元のほうが新しい
  ライブ.置く(道, {
    status: 'active',
    timestamp: (store.getState().lastPushedTimestamp || 0) + 1234,
    archers: [射手({ marks: ['', '', '', ''], lastModified: 1000 })],
    marks_by_id: { a1: ['', '', '', ''] },
    archer_timestamps: { a1: 1000 },
    shotsPerRound: 4,
  });
  await 待つ(10);

  const 手元 = 手元の射手(store);
  assert.equal(store.getState().shotsPerRound, 4, '前提：射数は4になっている');
  assert.equal(手元.marks.length, 4, `○×が ${手元.marks.length} 個のまま残った`);
  assert.equal(手元.marks.filter((m) => m === '○').length, 0, '画面に出ない○が的中数に入る');
});

test('送信：盤面を片付けたあと、同じ記録を読み込み直すと相手にも出る', async () => {
  // 「サーバーに載っていると分かっている○×」の控えは、片付けでも捨てないと
  // いけない。片付けはサーバーの marks_by_id を空にするのに、控えだけ前の
  // ままだと「前と同じだから送らなくてよい」と誤って判断する。
  //
  // 保存して片付けたあと、同じ盤面を丸ごと載せ直す（前は loadSession。今は履歴の記録を記録画面で開くと
  // 盤面を丸ごと入れ替える）と、○×が片付ける前と一字一句同じになる。ここで送信が飛ぶ
  const { store, ライブ } = await 主催の端末([射手({ marks: ['○', '×', '', ''] })]);
  await 待つ(10);
  assert.deepEqual(ライブ.値(道).marks_by_id.a1, ['○', '×', '', ''], '前提：載っている');

  store.getState().resetCurrentSession(!0);
  await 待つ(10);
  assert.ok(!(ライブ.値(道).marks_by_id || {}).a1, '前提：片付けで消えている');

  // 読み込み直しで、片付ける前とまったく同じ盤面が戻る
  store.setState({ archers: [射手({ marks: ['○', '×', '', ''] })] });
  // 何か1つ触れば盤面ごと送られる（性別の変更は○×に触らない）
  store.getState().setArcherGender('a1', '女性');
  await 待つ(10);

  assert.deepEqual(
    (ライブ.値(道).marks_by_id || {}).a1,
    ['○', '×', '', ''],
    '読み込み直した○×が相手に届いていない'
  );
});

test('返り：自分の送信が返ってきても、手元の矢所は消えない', async () => {
  // 1射ごとの送信は marks_by_id だけを書き、archers は前のまま。
  // その返りをそのまま当てると、矢所を持たない archers で上書きしてしまう
  const 矢所 = [{ x: 0.1, y: 0.2 }];
  const { store, ライブ } = await 主催の端末([射手({ marks: ['○', '', '', ''], arrowLocations: 矢所 })]);

  const 送った時刻 = store.getState().lastPushedTimestamp;
  ライブ.置く(道, {
    status: 'active',
    timestamp: 送った時刻, // 自分の返り
    archers: [射手({ marks: ['', '', '', ''] })], // 矢所を持たない
    marks_by_id: { a1: ['○', '', '', ''] },
    archer_timestamps: { a1: 2000 },
    shotsPerRound: 本数,
  });

  assert.deepEqual(手元の射手(store).arrowLocations, 矢所, '手元の矢所が消えた');
});

test('返り：自分の返りでも、同じ通知に載った相手の○×は取り込む', async () => {
  // 2台がほぼ同時に書くと、state.timestamp は後に書いたほうの時刻になる。
  // その通知には先に書いたほうの marks_by_id も入っている。
  // 丸ごと捨てると、相手の○×が永久に届かない
  const { store, ライブ } = await 主催の端末([
    射手({ id: 'a1', marks: ['', '', '', ''] }),
    射手({ id: 'a2', name: '二人目', marks: ['', '', '', ''] }),
  ]);

  const 送った時刻 = store.getState().lastPushedTimestamp;
  ライブ.置く(道, {
    status: 'active',
    timestamp: 送った時刻, // 自分の返り
    archers: [
      射手({ id: 'a1', marks: ['', '', '', ''] }),
      射手({ id: 'a2', name: '二人目', marks: ['', '', '', ''] }),
    ],
    // 相手（a2 を持つ端末）の手が同じ通知に載っている
    marks_by_id: { a2: ['○', '', '', ''] },
    archer_timestamps: { a2: Date.now() + 5000 },
    shotsPerRound: 本数,
  });

  const a2 = store.getState().archers.find((a) => a.id === 'a2');
  assert.equal(a2.marks[0], '○', '相手の○×が届いていない');
});

test('送信：ライブを移ったら、○×は最初から載せ直す', async () => {
  // 「サーバーに載っていると分かっている○×」の控えをライブ間で持ち越すと、
  // 次のライブで「前と同じ」と見なして送らず、参加者の画面に○×が出ない
  const { store, ライブ } = 端末(null, [射手({ marks: ['○', '×', '', ''] })]);

  assert.equal(await store.getState().startLiveSync('一つ目'), '開始した');
  await 待つ(10);
  assert.deepEqual(
    ライブ.値(`live_sessions/${検査の合言葉}/一つ目/state`).marks_by_id.a1,
    ['○', '×', '', ''],
    '前提：一つ目には載っている'
  );

  store.getState().stopLiveSync();
  await 待つ(10);

  // 同じ盤面で別のライブを始める（stopLiveSync は盤面も片付けるので置き直す）
  store.setState({ archers: [射手({ marks: ['○', '×', '', ''] })] });
  assert.equal(await store.getState().startLiveSync('二つ目'), '開始した');
  await 待つ(10);

  const 二つ目 = ライブ.値(`live_sessions/${検査の合言葉}/二つ目/state`);
  assert.ok(二つ目 && 二つ目.marks_by_id, '二つ目に marks_by_id が無い');
  assert.deepEqual(二つ目.marks_by_id.a1, ['○', '×', '', ''], '二つ目に○×が載っていない');
});

// ── 合言葉が団体と結びついていること ────────────────────────
// ライブを置く枝は団体ごとの合言葉（src/liveSecret.js）。合言葉は端末に残るので、
// 団体を移ったあとも前のものが手元にある。照合を外すと、移った先の練習を
// 前の団体の枝へ書き込み、向こうの部員に見えてしまう

test('合言葉：前の団体のものは使わない（移った先の○×を流さない）', async () => {
  const { store, ライブ } = 端末(null, [射手()]);
  await store.getState().startLiveSync(ライブ名);
  assert.ok(ライブ.値(道), '前提：合言葉の枝に載っている');

  // 開始のときに、空の○×が一度だけ載る。そのあとの1射が載らないことを見る
  const 前の印 = JSON.stringify((ライブ.値(道) || {}).marks_by_id || null);

  // 別の団体へ移る。合言葉は端末に残ったまま、という形にする
  store.setState({ activeGroupId: '100002' });
  store.getState().updateMark('a1', 0, '○');
  await 待つ(10);

  const 後の印 = JSON.stringify((ライブ.値(道) || {}).marks_by_id || null);
  assert.equal(後の印, 前の印, '移ったあとの○×が、前の団体の枝に入っている');
  assert.ok(!後の印.includes('○'), '前の団体の枝に ○ が入っている');
});

test('合言葉：団体が合っていれば、これまでどおり送れる', async () => {
  // 上の検査が「いつでも送らない」で通ってしまわないための対（逆さの確かめ）
  const { store, ライブ } = 端末(null, [射手()]);
  await store.getState().startLiveSync(ライブ名);
  store.getState().updateMark('a1', 0, '○');
  await 待つ(10);

  const 印 = (ライブ.値(道) || {}).marks_by_id;
  assert.ok(印 && 印.a1, '同じ団体なのに○×が送られていない');
  assert.ok(JSON.stringify(印).includes('○'), '同じ団体なのに ○ が届いていない');
});

// ── つないでいる台数 ────────────────────────────────────────
// 電波の切れる弓道場で「相手に届いているか」を見るための表示（src/livePresence.js）。
// 少なく出るのがいちばん困る。届いていないと誤解させるため

const 在席の道 = (名前) => `live_presence/${検査の合言葉}/${名前 || ライブ名}`;
// 偽のRTDBは、子を消しても空の親を残す（本物は親ごと消える）。
// 見たいのは在席が幾つ載っているかなので、数で見る
const 在席の数 = (ライブ, 名前) => Object.keys(ライブ.値(在席の道(名前)) || {}).length;

test('台数：主催者が始めると1台になる', async () => {
  const { store, ライブ } = 端末(null, [射手()]);
  await store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  assert.equal(store.getState().ライブの接続台数, 1);
  assert.equal(在席の数(ライブ), 1, '在席が置かれていない');
});

test('台数：参加者が入ると2台になり、両方から見える', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);

  assert.equal(主.store.getState().ライブの接続台数, 2, '主催者から2台に見えない');
  assert.equal(参.store.getState().ライブの接続台数, 2, '参加者から2台に見えない');
});

test('台数：抜けると相手の画面から減る', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);
  assert.equal(主.store.getState().ライブの接続台数, 2, '前提：2台');

  参.store.getState().stopLiveSync();
  await 待つ(10);
  assert.equal(主.store.getState().ライブの接続台数, 1, '抜けたのに減っていない');
  assert.equal(参.store.getState().ライブの接続台数, 0, '抜けた側に台数が残っている');
});

test('台数：回線が切れたら、サーバー側の約束で在席が消える', async () => {
  // アプリごと落ちても消えるように onDisconnect に任せてある。
  // 任せていないと、落ちた端末が「まだ居る」と出続ける
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  assert.equal(在席の数(主.ライブ), 1, '前提：在席がある');

  主.ライブ.切る();
  assert.equal(在席の数(主.ライブ), 0, '切れても在席が残っている');
});

test('台数：つなぎ直したら約束を掛け直す', async () => {
  // onDisconnect は一度きり。掛け直さないと、二度目に切れた端末が残り続ける
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  assert.ok(主.ライブ.約束の数() > 0, '前提：約束がある');

  (主.ライブ.切る(), assert.equal(主.ライブ.約束の数(), 0, '切れたら約束は消える（本物と同じ）'));
  主.ライブ.つなぐ();
  await 待つ(10);
  assert.ok(主.ライブ.約束の数() > 0, 'つなぎ直したのに約束を掛け直していない');

  // 二度目に切れても、ちゃんと消えること
  主.ライブ.切る();
  assert.equal(在席の数(主.ライブ), 0, '二度目に切れたときに在席が残っている');
});

test('台数：ライブが終わったら在席の見張りも在席も残さない', async () => {
  // 残ると、抜けたあとも書き続けて、相手の画面に居ないはずの台が出る。
  // 時差の見張り（.info/serverTimeOffset）はわざと外さない作りなので、
  // 在席の道に付いた見張りだけを見る
  const 在席の見張り = (ライブ) =>
    ライブ.見張りの道().filter((道) => String(道).includes('live_presence')).length;
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  assert.ok(在席の見張り(主.ライブ) > 0, '前提：在席を見張っている');

  主.store.getState().stopLiveSync();
  await 待つ(10);
  assert.equal(在席の見張り(主.ライブ), 0, '在席の見張りが残っている');
  assert.equal(在席の数(主.ライブ), 0, '在席が残っている');
});

test('○×：雲が空きの多い行を { "3": "○" } の形で返しても、盤面をまとめて送るとき触っていない射手のますを書かない', async () => {
  // 控えを雲の生の形のまま取ると手元の並びと食い違い、別の射手を触っただけで
  // この射手の空きますまで '' で書いて、届く前の相手の手を消していた（2026-10-15、Gemini の見直し）
  const 主 = 端末(null, [射手(), 射手({ id: 'a2', name: '二人目' })]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  const 今の = 主.ライブ.値(道);
  主.ライブ.置く(
    道,
    Object.assign({}, 今の, {
      timestamp: Date.now() + 1000,
      marks_by_id: Object.assign({}, 今の.marks_by_id, { a1: { 3: '○' } }),
    })
  );
  await 待つ(10);
  assert.deepStrictEqual(手元の射手(主.store).marks, ['', '', '', '○'], '前提：受け取っている');
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(20);
  // 参加者の a1 の 2 射目が主催者へ届く前に、主催者が別の射手（a2）の○×を消す
  主.ライブ.状態.遅延 = 30;
  参.store.getState().toggleMark('a1', 1);
  主.store.getState().clearArcherMarks('a2');
  await 待つ(120);
  主.ライブ.状態.遅延 = 0;
  const 雲の行 = 主.ライブ.値(道).marks_by_id.a1;
  const 行 = Array.isArray(雲の行) ? 雲の行 : Object.assign(['', '', '', ''], 雲の行);
  assert.equal(行[1], '○', '触っていない射手の、届く前の相手の手を消した');
  assert.equal(行[3], '○');
});

test('合言葉を用意する：端末の控えから答えた団体の文書に合言葉が無くても作らず、雲の合言葉を使う（上書きしてライブを割らない。12/13 の点検）', async () => {
  const { store, 雲 } = ストアを用意する();
  store.setState({ activeGroupId: 団体, activeRole: 'group', ライブの合言葉: null });
  // 店は団体の文書を doc(db, 'groups/100001') で指す。偽の雲はこの形を { 道: 'groups/100001', id: null } で持つ
  const 団体の道 = `groups/${団体}`;
  // 雲には、ほかの端末が作った合言葉がある。この端末の控えは、ライブを使う前の古い団体の文書（合言葉が無い）
  const 雲の合言葉 = 'cloud-live-secret-0123456789';
  雲.置く(団体の道, null, { groupName: '検査', liveSecret: 雲の合言葉 });
  const 元のgetDoc = 雲.api.getDoc;
  let 控えで答えた = 0;
  雲.api.getDoc = (参照) => {
    // 1 回目だけ、Firestore がまだつながっていない形（控えから答える）
    if (参照.道 === 団体の道 && 控えで答えた === 0) {
      控えで答えた++;
      return {
        exists: () => true,
        data: () => ({ groupName: '検査' }),
        id: 団体,
        metadata: { fromCache: true },
      };
    }
    return 元のgetDoc(参照);
  };
  try {
    const 合言葉 = await store.getState().ライブの合言葉を用意する();
    assert.equal(控えで答えた, 1, '前提：1 回目は控えから答えた');
    assert.equal(合言葉, 雲の合言葉, '雲の合言葉を使っていない');
    assert.equal(雲.値(団体の道, null).liveSecret, 雲の合言葉, '雲の合言葉を上書きした');
  } finally {
    雲.api.getDoc = 元のgetDoc;
  }
});

/** 場所取り（runTransaction）の返事を待つあいだに回線が切れた形。本物と同じく送り直さず、disconnect で断る */
const 回線を切る = (ライブ, 何回, 当てはまる) => {
  const 元 = ライブ.api.runTransaction;
  let 残り = 何回;
  ライブ.api.runTransaction = (参照, ...渡) =>
    当てはまる.test(参照.道) && 残り-- > 0 ? Promise.reject(new Error('disconnect')) : 元(参照, ...渡);
};

test('回線：人を足した送りの途中で切れても、つながったら送り直して消えない（2027-01-02）', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);
  回線を切る(主.ライブ, 2, /archers$/);
  参.store.getState().addArcher(1, '女子');
  await 待つ(20);
  参.store.getState().toggleMark('a1', 0);
  await 待つ(20);
  assert.equal(主.store.getState().archers.length, 2, '足した人が相手に届かない');
  assert.equal(参.store.getState().archers.length, 2, '足した人が消えた');
});

test('回線：○× の送りの途中で切れても、その手を取り消せる（2027-01-02）', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  回線を切る(主.ライブ, 1, /history_len$/);
  主.store.getState().toggleMark('a1', 0);
  await 待つ(20);
  主.store.getState().undo();
  await 待つ(30);
  assert.equal(主.store.getState().archers[0].marks[0], '', '取り消せない');
});

test('回線：中身の無い番号があっても、もう一度押せば飛び越えて取り消せる（2027-01-02）', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  主.store.getState().toggleMark('a1', 0);
  await 待つ(20);
  // 番号だけ進み、控えを書く前に端末が閉じた
  const 道 = `live_sessions/${主.store.getState().ライブの合言葉.合言葉}/${ライブ名}/state`;
  const 今の = 主.ライブ.値(道).history_len;
  主.ライブ.置く(`${道}/history_len`, 今の + 1);
  主.ライブ.置く(`${道}/history_max`, 今の + 1);
  await 待つ(10);
  主.store.getState().undo();
  await 待つ(2400);
  assert.equal(
    主.store.getState().archers[0].marks[0],
    '○',
    '1 回目は、まだ届いていないだけかもしれないので動かさない'
  );
  主.store.getState().undo();
  await 待つ(2400);
  assert.equal(主.store.getState().archers[0].marks[0], '', '取り消しが止まったまま');
});
