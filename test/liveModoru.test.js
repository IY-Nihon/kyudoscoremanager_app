/**
 * ライブへ戻る（useScoreStore の ライブに戻る）。
 *
 * アプリを閉じて開き直すと、ライブの状態（isLiveActive など）は端末に残らないので
 * ライブから抜けた形になり、記録表にはライブを始めた時点の○×だけが残っていた。
 * 守りたいこと：
 *   ・始めた／入ったときに ライブの続き が控えられ、終えると消える
 *   ・続いているライブへは、同じ立場（主催／参加・見るだけ）で戻れる
 *   ・終わっていた（節点が無い・finished）なら、記録表を片付けて控えを捨てる
 *   ・確かめられない（つながらない）なら、記録表も控えもそのまま
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 検査の合言葉, 待つ } = require('./helpers/storeHarness');

const 団体 = '100001';
const ライブ名 = '朝練';
const 道 = `live_sessions/${検査の合言葉}/${ライブ名}/state`;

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

function 端末(既存のライブ, 射手たち, 続き) {
  const { store, ライブ } = ストアを用意する(undefined, 既存のライブ);
  store.setState({
    activeGroupId: 団体,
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
    shotsPerRound: 4,
    isLiveActive: false,
    isHost: false,
    liveSessionName: null,
    lastPushedTimestamp: 0,
    lastResetHandled: 0,
    historyStack: [],
    redoStack: [],
    ライブの続き: 続き || null,
  });
  return { store, ライブ };
}

test('始めると控えが残り、終えると消える', async () => {
  const { store } = 端末(null, [射手()]);
  assert.equal(await store.getState().startLiveSync(ライブ名), '開始した');
  assert.deepEqual(store.getState().ライブの続き, {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: true,
    見るだけ: false,
    よそ: false,
    団体: 団体,
  });
  store.getState().stopLiveSync(true);
  assert.equal(store.getState().ライブの続き, null);
});

test('入ると控えが残る（参加・見るだけ）', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名, true);
  await 待つ(10);
  const 続き = 参.store.getState().ライブの続き;
  assert.equal(続き.名前, ライブ名);
  assert.equal(続き.主催, false);
  assert.equal(続き.見るだけ, true);
});

test('戻る：続いているライブへ、参加者として戻ると盤面が届く', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  主.store.getState().toggleMark('a1', 0);
  await 待つ(10);
  // 閉じて開き直した参加者の体：ライブの状態は無く、控えだけ在る。記録表は古い
  const 参 = 端末(主.ライブ, [射手({ marks: ['', '', '', ''] })], {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: false,
    見るだけ: false,
    よそ: false,
    団体: 団体,
  });
  assert.equal(await 参.store.getState().ライブに戻る(), '戻った');
  await 待つ(10);
  assert.equal(参.store.getState().isLiveActive, true);
  assert.equal(参.store.getState().isHost, false);
  assert.equal(参.store.getState().liveSessionName, ライブ名);
  assert.equal(参.store.getState().archers[0].marks[0], '○', '主催者が付けた○が届いている');
});

test('戻る：主催者だったなら主催に戻る', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  await 待つ(10);
  const 開き直し = 端末(主.ライブ, [射手()], {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: true,
    見るだけ: false,
    よそ: false,
    団体: 団体,
  });
  assert.equal(await 開き直し.store.getState().ライブに戻る(), '戻った');
  await 待つ(10);
  assert.equal(開き直し.store.getState().isLiveActive, true);
  assert.equal(開き直し.store.getState().isHost, true);
});

test('戻る：ライブが無い（片付けられた・期限切れ）なら、保存していない記録表は残してライブから抜ける', async () => {
  const { store } = 端末(null, [射手({ marks: ['○', '×', '', ''] })], {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: false,
    見るだけ: false,
    よそ: false,
    団体: 団体,
  });
  // 節点が無い（配ったリンクの期限が切れて片付けられた・手で消された・14 日の片付け）。保存されたとは限らない（A33）
  assert.equal(await store.getState().ライブに戻る(), 'ライブが無い');
  assert.equal(store.getState().isLiveActive, false);
  assert.deepEqual(
    store.getState().archers.map((a) => a.marks),
    [['○', '×', '', '']],
    '保存していない記録表が消えた'
  );
  assert.equal(store.getState().ライブの続き, null);
});

test('戻る：finished の節点でも終わっていた扱い', async () => {
  const { store, ライブ } = 端末(null, [射手({ marks: ['○', '×', '', ''] })], {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: false,
    見るだけ: false,
    よそ: false,
    団体: 団体,
  });
  ライブ.置く(道, { status: 'finished', timestamp: 1, archers: [] });
  assert.equal(await store.getState().ライブに戻る(), '終わっていた');
  assert.deepEqual(store.getState().archers, []);
  assert.equal(store.getState().ライブの続き, null);
});

test('戻る：確かめられなければ、記録表も控えもそのまま', async () => {
  const { store, ライブ } = 端末(null, [射手({ marks: ['○', '×', '', ''] })], {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: false,
    見るだけ: false,
    よそ: false,
    団体: 団体,
  });
  const 元の = ライブ.api.get;
  ライブ.api.get = () => {
    throw new Error('偽の通信失敗');
  };
  assert.equal(await store.getState().ライブに戻る(), '確認できない');
  ライブ.api.get = 元の;
  assert.equal(store.getState().archers[0].marks[0], '○');
  assert.ok(store.getState().ライブの続き);
});

test('戻る：控えの団体が違えば、控えを捨てるだけ', async () => {
  const { store } = 端末(null, [射手({ marks: ['○', '×', '', ''] })], {
    名前: ライブ名,
    枝: null,
    閲覧枝: null,
    主催: false,
    見るだけ: false,
    よそ: false,
    団体: '999999',
  });
  await store.getState().ライブに戻る();
  assert.equal(store.getState().ライブの続き, null);
  assert.equal(store.getState().archers[0].marks[0], '○', '記録表は触らない');
});

// ── 届く前に閉じた ○×（2027-01-02）─────────────────────────────
// 電波が弱い・圏外のときに付けた ○× は、届く前にアプリが閉じる（スマホは裏に回したアプリをよく落とす）と、戻るときに
// 雲の盤面で上書きされて消えた
const 閉じる前 = async () => {
  const 主 = 端末(null, [射手(), 射手({ id: 'a2', name: '二人目' })]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 端末(主.ライブ, []);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);
  return { 主, 参 };
};
/** 端末に残した控えから開き直した体（届いていない送りは、閉じた端末ごと無くなる） */
const 開き直す = (ライブ, 前の店) => {
  const { archers, ライブの続き } = JSON.parse(JSON.stringify(前の店.getState()));
  return 端末(ライブ, archers, ライブの続き);
};
const 印たち = (store) => store.getState().archers.map((a) => a.marks.join(','));

test('戻る：圏外で付けた ○× は、届く前に閉じても、戻ったら入り直して相手にも届く', async () => {
  const { 主, 参 } = await 閉じる前();
  参.store.getState().toggleMark('a1', 0);
  await 待つ(10);
  assert.equal(参.store.getState().ライブの続き.未達, undefined, '届いた分が残っている');
  主.ライブ.状態.オフライン = true;
  参.store.getState().toggleMark('a1', 0); // ○ → ×
  参.store.getState().toggleMark('a2', 1); // ○
  参.store.getState().toggleMark('a2', 2); // ○ → ×
  参.store.getState().toggleMark('a2', 2);
  await 待つ(10);
  const 開 = 開き直す(主.ライブ, 参.store);
  主.ライブ.状態.オフライン = false;
  assert.equal(await 開.store.getState().ライブに戻る(), '戻った');
  await 待つ(20);
  assert.deepEqual(印たち(開.store), ['×,,,', ',○,×,']);
  assert.deepEqual(印たち(主.store), ['×,,,', ',○,×,']);
  assert.equal(開.store.getState().ライブの続き.未達, undefined, '入れ直して届いたのに残っている');
});

test('戻る：閉じているあいだにほかの人が直したマスは、古い手で戻さない', async () => {
  const { 主, 参 } = await 閉じる前();
  主.ライブ.状態.オフライン = true;
  参.store.getState().toggleMark('a1', 0);
  参.store.getState().toggleMark('a1', 1);
  await 待つ(10);
  const 開 = 開き直す(主.ライブ, 参.store);
  主.ライブ.状態.オフライン = false;
  主.store.getState().toggleMark('a1', 0);
  主.store.getState().toggleMark('a1', 0); // ×
  await 待つ(10);
  await 開.store.getState().ライブに戻る();
  await 待つ(20);
  assert.deepEqual(印たち(開.store), ['×,○,,', ',,,']);
  assert.deepEqual(印たち(主.store), ['×,○,,', ',,,']);
});

test('戻る：開き直したあと、つながる前に付けた ○× も残る', async () => {
  const { 主, 参 } = await 閉じる前();
  const 開 = 開き直す(主.ライブ, 参.store);
  const 読む = 主.ライブ.api.get;
  主.ライブ.api.get = () => Promise.reject(new Error('Client is offline'));
  assert.equal(await 開.store.getState().ライブに戻る(), '確認できない');
  開.store.getState().toggleMark('a2', 3);
  主.ライブ.api.get = 読む;
  assert.equal(await 開.store.getState().ライブに戻る(), '戻った');
  await 待つ(20);
  assert.deepEqual(印たち(開.store), [',,,', ',,,○']);
  assert.deepEqual(印たち(主.store), [',,,', ',,,○']);
});

test('戻る：同じマスを続けて押し、途中の手だけ届いて閉じても、最後の印になる', async () => {
  const { 主, 参 } = await 閉じる前();
  主.ライブ.状態.オフライン = true;
  参.store.getState().toggleMark('a1', 0); // ○
  参.store.getState().toggleMark('a1', 0); // ×
  await 待つ(10);
  const 開 = 開き直す(主.ライブ, 参.store);
  主.ライブ.状態.オフライン = false;
  主.ライブ.置く(`${道}/marks_by_id/a1/0`, '○'); // 1 手目だけ雲に着いていた
  await 開.store.getState().ライブに戻る();
  await 待つ(20);
  assert.deepEqual(印たち(主.store), ['×,,,', ',,,']);
});

/** 雲の返事（見張りに届く便り）を、放すまで止める端末を作る */
const 便りの遅い端末 = (ライブ) => {
  const 元の口 = ライブ.口を作る;
  const 待ち = [];
  let 止める = true;
  ライブ.口を作る = (...引) => {
    const 口 = 元の口.apply(ライブ, 引);
    return Object.assign({}, 口, {
      onValue: (場所, 受ける, ...残り) =>
        口.onValue(場所, (返り) => (止める ? 待ち.push(() => 受ける(返り)) : 受ける(返り)), ...残り),
    });
  };
  const 台 = 端末(ライブ, []);
  ライブ.口を作る = 元の口;
  return Object.assign(台, {
    放す: () => {
      止める = false;
      待ち.splice(0).forEach((動かす) => 動かす());
    },
  });
};

test('参加した直後、盤面が届く前に人を足しても、みんなの記録表を置き換えない', async () => {
  const 主 = 端末(null, [射手({ marks: ['○', '', '', ''] }), 射手({ id: 'a2', name: '二人目' })]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 便りの遅い端末(主.ライブ);
  参.store.getState().joinLiveSync(ライブ名);
  参.store.getState().addArcher(0, '女子');
  await 待つ(10);
  参.放す();
  await 待つ(20);
  const 名たち = (store) => store.getState().archers.map((a) => a.name);
  assert.deepEqual(名たち(主.store).filter(Boolean), ['一人目', '二人目'], 'いた人が消えた');
  assert.equal(名たち(主.store).length, 3);
  assert.deepEqual(名たち(参.store), 名たち(主.store));
  assert.equal(主.store.getState().archers.find((a) => a.id === 'a1').marks[0], '○');
});

test('戻った直後、盤面が届く前に人を足しても、閉じているあいだの ○× と人を古い盤面で消さない', async () => {
  const { 主, 参 } = await 閉じる前();
  const { archers, ライブの続き } = JSON.parse(JSON.stringify(参.store.getState()));
  主.store.getState().toggleMark('a1', 0);
  主.store.getState().addArcher(2, '男子');
  await 待つ(10);
  const 開 = 便りの遅い端末(主.ライブ);
  開.store.setState({ archers, ライブの続き });
  await 開.store.getState().ライブに戻る();
  開.store.getState().addArcher(0, '女子');
  await 待つ(10);
  開.放す();
  await 待つ(20);
  assert.equal(主.store.getState().archers.length, 4, '閉じているあいだに足した人が消えた');
  assert.equal(主.store.getState().archers.find((a) => a.id === 'a1').marks[0], '○', '○ が消えた');
  assert.equal(開.store.getState().archers.length, 4);
});

/** 送りも便りも、圏外のあいだは溜まり、つながったら順に流れる端末を作る */
const 圏外にできる端末 = (ライブ) => {
  const 元の口 = ライブ.口を作る;
  const 関 = { 圏外: false, 溜まり: [] };
  ライブ.口を作る = (...引) => {
    const 口 = 元の口.apply(ライブ, 引);
    const 溜める =
      (名) =>
      (...渡) =>
        関.圏外 ? new Promise((解く) => 関.溜まり.push(() => 解く(口[名](...渡)))) : 口[名](...渡);
    return Object.assign({}, 口, {
      update: 溜める('update'),
      set: 溜める('set'),
      runTransaction: 溜める('runTransaction'),
      onValue: (場所, 受ける, ...残り) =>
        口.onValue(場所, (返り) => (関.圏外 ? 関.溜まり.push(() => 受ける(返り)) : 受ける(返り)), ...残り),
    });
  };
  const 台 = 端末(ライブ, []);
  ライブ.口を作る = 元の口;
  return Object.assign(台, {
    圏外にする: () => (関.圏外 = true),
    つなぐ: () => {
      関.圏外 = false;
      関.溜まり.splice(0).forEach((動かす) => 動かす());
    },
  });
};

test('保存されて終わったライブは、圏外だった端末が人を足していても、続いていることに戻らない（2027-01-02）', async () => {
  const 主 = 端末(null, [射手(), 射手({ id: 'a2', name: '二人目' })]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 圏外にできる端末(主.ライブ);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);
  参.圏外にする();
  参.store.getState().toggleMark('a2', 0);
  参.store.getState().addArcher(1, '女子');
  await 主.store.getState().saveSession('朝', '', true, [], {});
  await 待つ(2300); // 保存した端末の片付け
  参.つなぐ();
  await 待つ(20);
  assert.equal(主.ライブ.値(道).status, 'finished', '終わったライブが続いていることになった');
  await 待つ(4200);
  assert.deepEqual(
    Object.keys(主.ライブ.値(道)).sort(),
    ['status', 'timestamp', 'updated_at'],
    '名前や ○× が残った'
  );
  assert.equal(参.store.getState().isLiveActive, false, '終わったライブに残っている');
  await 主.store.getState().fetchActiveLiveSessions();
  assert.deepEqual(主.store.getState().liveSessionsList, []);
});

test('枝ごと片付いたライブに、圏外だった端末の送りが届いても、1 人だけのライブとして残らない（2027-01-02）', async () => {
  const 主 = 端末(null, [射手()]);
  await 主.store.getState().startLiveSync(ライブ名);
  const 参 = 圏外にできる端末(主.ライブ);
  参.store.getState().joinLiveSync(ライブ名);
  await 待つ(10);
  参.圏外にする();
  参.store.getState().toggleMark('a1', 0);
  参.store.getState().addArcher(1, '女子');
  主.store.getState().stopLiveSync(true);
  主.ライブ.消す(`live_sessions/${検査の合言葉}/${ライブ名}`);
  参.つなぐ();
  await 待つ(20);
  assert.equal(参.store.getState().isLiveActive, false);
  assert.equal(参.store.getState().archers.length, 2, '手元の記録表は残す');
  assert.equal(参.store.getState().archers[0].marks[0], '○');
});

// 圏外の端末が付けているあいだに、ほかの端末が保存したとき（2027-01-02 本人「記録表を残して知らせる」）
test('保存されて終わったとき：届いていない ○× があれば、記録表を残して抜ける。無ければ、いつもどおり片付ける', async () => {
  for (const 付ける of [true, false]) {
    const 主 = 端末(null, [射手()]);
    await 主.store.getState().startLiveSync(ライブ名);
    const 参 = 圏外にできる端末(主.ライブ);
    参.store.getState().joinLiveSync(ライブ名);
    await 待つ(10);
    参.圏外にする();
    if (付ける) 参.store.getState().toggleMark('a1', 1);
    await 主.store.getState().saveSession('朝', '', true, [], {});
    参.つなぐ();
    await 待つ(20);
    assert.equal(参.store.getState().isLiveActive, false);
    assert.deepEqual(印たち(参.store), 付ける ? [',○,,'] : []);
  }
});

test('戻る：届く前に閉じた ○× があるのに保存されて終わっていたら、記録表を残す', async () => {
  const { 主, 参 } = await 閉じる前();
  主.ライブ.状態.オフライン = true;
  参.store.getState().toggleMark('a1', 0);
  await 待つ(10);
  const 開 = 開き直す(主.ライブ, 参.store);
  主.ライブ.状態.オフライン = false;
  await 主.store.getState().saveSession('朝', '', true, [], {});
  await 待つ(20);
  assert.equal(await 開.store.getState().ライブに戻る(), '終わっていた');
  assert.deepEqual(印たち(開.store), ['○,,,', ',,,']);
  assert.equal(開.store.getState().ライブの続き, null);
});
