/**
 * 圏外で記録を消した・戻したあと、送る前に役から「消す」が外れたとき（2027-01-01 本人「直して」）。
 *
 * 前は、決まりに断られたまま「未同期」が残り、その端末だけ記録が見えない（戻したほうは、その端末だけ見える）まま
 * だった。いまは取りやめて、雲に在る所へ戻す（src/storeTorikeshi.js）
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { 二台, 進める } = require('./helpers/futariNoDai');

const 役 = (部品) => ({ 役: { kakari: { 名: '係', 部品 } }, 割り当て: { m2: 'kakari' } });
const 消せる = ['付ける', '直す', '消す'];
const 消せない = ['全員を見る', '付ける'];
/** 雲の役の設定を変える（団体の端末 0 から） */
const 役を変える = (台, 部品) => 台.口(0).setDoc(台.口(0).doc({}, 'groups/100001/config/roles'), 役(部品));

/** 端末 1 を、「消す」のある役の部員にする。雲は、決まりと同じく、役に無い消す・戻すを断る */
const 二台で = (名, 中身) =>
  test(名, async () => {
    const 台 = await 二台();
    try {
      役を変える(台, 消せる);
      台.store(1).setState({ activeRole: 'member', myMemberId: 'm2', 役の設定: 役(消せる) });
      await 進める(3000);
      const 口 = 台.口(1);
      const 断る = (r) => {
        if (!/\/(sessions|trash)$/.test(r.道)) return;
        if (!台.雲('config').get('roles').役.kakari.部品.includes('消す'))
          throw Object.assign(new Error('決まりに断られた'), { code: 'permission-denied' });
      };
      const 元の取引 = 口.runTransaction;
      口.runTransaction = (db, 手) =>
        元の取引(db, (取引) =>
          手({
            get: 取引.get,
            set: (r, ...他) => (断る(r), 取引.set(r, ...他)),
            update: 取引.update,
            delete: (r) => (断る(r), 取引.delete(r)),
          })
        );
      await 中身(台);
    } finally {
      台.片付ける();
    }
  });
const ゴミ箱の = (台, 番, id) => 台.店(番).trash.find((記録) => 記録.id === id);
const 印が無い = (記録) => {
  for (const 印 of ['pendingDelete', 'pendingRestore', '雲に在った', '送れない']) assert.ok(!記録[印], 印);
};
/** 圏外で手を打ち、そのあいだに役が変わって、つながる */
const 圏外のあいだに = async (台, 手, 部品 = 消せない) => {
  台.電波を切る(1);
  手(台.店(1));
  await 進める(2000);
  役を変える(台, 部品);
  await 進める(2000);
  台.電波を戻す(1);
  await 進める(20000);
};

for (const id of ['近い', '古い'])
  二台で(`消したあとに「消す」が外れたら、記録は履歴に戻る（${id}記録）`, async (台) => {
    await 圏外のあいだに(台, (店) => 店.deleteSession(id));
    const 手元の = 台.記録(1, id);
    assert.ok(手元の, '履歴に戻っていない');
    assert.strictEqual(手元の.syncStatus, '同期済み');
    印が無い(手元の);
    assert.ok(!('deletedAt' in 手元の));
    assert.ok(!ゴミ箱の(台, 1, id));
    assert.ok(台.雲('sessions').has(id) && !台.雲('trash').has(id));
  });

二台で('戻したあとに「消す」が外れたら、記録はゴミ箱に戻る', async (台) => {
  台.店(0).deleteSession('古い');
  await 進める(5000);
  await 圏外のあいだに(台, (店) => 店.restoreSession('古い'));
  assert.ok(!台.記録(1, '古い'), '履歴に残った');
  assert.strictEqual(ゴミ箱の(台, 1, '古い').syncStatus, '同期済み');
  印が無い(ゴミ箱の(台, 1, '古い'));
  assert.ok(台.雲('trash').has('古い') && !台.雲('sessions').has('古い'));
});

二台で('取りやめた記録には、そのあいだにほかの端末が直した中身が入っている', async (台) => {
  台.電波を切る(1);
  台.店(1).deleteSession('古い');
  台.店(0).updateSession('古い', { title: '直した題' });
  await 進める(3000);
  役を変える(台, 消せない);
  await 進める(1000);
  台.電波を戻す(1);
  await 進める(20000);
  assert.strictEqual(台.記録(1, '古い').title, '直した題');
});

二台で('まだ雲に送れていない記録を消したあとに「消す」が外れたら、履歴に戻って雲に入る', async (台) => {
  await 圏外のあいだに(台, (店) => {
    台.store(1).setState((前) => ({
      sessions: [{ ...前.sessions[0], id: '新しい', title: '新しい', syncStatus: '未同期' }, ...前.sessions],
    }));
    店.deleteSession('新しい');
  });
  await 進める(330000); // 5 分ごとの同期
  assert.ok(台.記録(1, '新しい'), '無くなった');
  印が無い(台.記録(1, '新しい'));
  assert.strictEqual(台.雲('sessions').get('新しい').title, '新しい');
});

二台で('消したあとに「消す」が外れ、ほかの端末が完全に消していたら、履歴にもゴミ箱にも出ない', async (台) => {
  台.電波を切る(1);
  台.店(1).deleteSession('古い');
  台.店(0).deleteSession('古い');
  await 進める(3000);
  台.店(0).emptyTrash();
  役を変える(台, 消せない);
  await 進める(3000);
  台.電波を戻す(1);
  await 進める(20000);
  assert.ok(!台.記録(1, '古い') && !ゴミ箱の(台, 1, '古い'));
  assert.ok(!台.雲('sessions').has('古い') && !台.雲('trash').has('古い'));
});

二台で('完全に削除したあとに「消す」が外れたら、ゴミ箱にまた出る', async (台) => {
  台.店(0).deleteSession('古い');
  await 進める(5000);
  // 送り待ちの書き込みが断られた形（雲には届かない）
  const 口 = 台.口(1);
  const 元の一括 = 口.writeBatch;
  口.writeBatch = (...引数) =>
    Object.assign(元の一括(...引数), {
      commit: () => Promise.reject(Object.assign(new Error('断られた'), { code: 'permission-denied' })),
    });
  await 圏外のあいだに(台, (店) => 店.deleteTrashItems(['古い']));
  assert.ok(ゴミ箱の(台, 1, '古い'), 'ゴミ箱に出ない');
  assert.deepStrictEqual(台.店(1).permanentlyDeleted, {});
});

二台で('端末の役の情報が古いだけで、雲の役に「消す」があるなら、取りやめずに送る', async (台) => {
  台.電波を切る(1);
  台.店(1).deleteSession('古い');
  await 進める(1000);
  // 役の便りがまだ来ていない端末（前の役のまま）
  台.store(1).setState({ 役の設定: 役(消せない) });
  台.起きる(1);
  台.store(1).setState({ isNetworkOnline: true });
  台.店(1).送れない移しを取りやめる();
  await 進める(5000);
  assert.ok(ゴミ箱の(台, 1, '古い'), '取りやめてしまった');
  台.store(1).setState({ 役の設定: 役(消せる) });
  台.店(1).syncSessions();
  await 進める(10000);
  assert.ok(台.雲('trash').has('古い') && !台.雲('sessions').has('古い'));
});

二台で('「直す」は残っている役なら、消す直前の直しは残って雲に届く', async (台) => {
  await 圏外のあいだに(
    台,
    (店) => {
      台.store(1).setState({ isNetworkOnline: true }); // 圏外と気づく前に直した形（圏外では直せない）
      店.updateSession('古い', { title: '消す直前の題' });
      台.store(1).setState({ isNetworkOnline: false });
      店.deleteSession('古い');
    },
    ['付ける', '直す']
  );
  assert.strictEqual(台.記録(1, '古い')?.title, '消す直前の題');
  assert.strictEqual(台.記録(1, '古い').syncStatus, '同期済み');
  印が無い(台.記録(1, '古い'));
  assert.strictEqual(台.雲('sessions').get('古い').title, '消す直前の題');
  assert.deepStrictEqual(台.店(1).直した項目の控え, {});
});

二台で('自分の記録だけを見る役になったら、中継で受け取った自分の行だけの記録に戻る', async (台) => {
  const 自分の記録 = 台.部品(1, 'jibunKiroku.js');
  const 自分の行だけ = (id) => {
    const 記録 = 台.雲('sessions').get(id);
    const 行 = ((記録 && 記録.archers) || []).filter((射手) => 射手.memberId === 'm2');
    return 行.length ? { ...記録, id, date: 記録.date.toMillis?.() ?? 記録.date, archers: 行 } : null;
  };
  const 分ける = (ids) => ({
    記録たち: ids.map(自分の行だけ).filter(Boolean),
    外す: ids.filter((id) => !自分の行だけ(id)),
  });
  自分の記録.idで取る = async ({ ids }) => 分ける(ids);
  自分の記録.中継から取る = async () => ({
    ...分ける([...台.雲('sessions').keys()]),
    消えた: [],
    境目: { 記録: 0, ごみ箱: 0 },
    idで取れた: true,
  });
  // 「古い」にだけ、自分（m2）の行を足しておく
  台.店(0).updateSession('古い', {
    archers: [
      ...台.記録(0, '古い').archers,
      { id: 'b', memberId: 'm2', name: '人2', gender: '男子', grade: 2, marks: ['○', '', '', ''] },
    ],
  });
  await 進める(5000);
  await 圏外のあいだに(台, (店) => 店.deleteMultipleSessions(['古い', '近い']), ['付ける']);
  const 戻った = 台.記録(1, '古い');
  assert.deepStrictEqual(
    戻った.archers.map((射手) => 射手.memberId),
    ['m2'],
    'ほかの人の行が残った'
  );
  assert.strictEqual(戻った.syncStatus, '同期済み');
  assert.ok(!台.記録(1, '近い'), '自分の写っていない記録が出た');
  assert.deepStrictEqual(台.店(1).trash, []);
  assert.ok(台.雲('sessions').has('古い') && 台.雲('sessions').has('近い'));
  assert.strictEqual(台.雲('sessions').get('古い').archers.length, 2, '雲のほかの人の行を消した');
  assert.strictEqual(台.店(1).countUnsynced(), 0);
});

二台で('自分で作った記録なら、「付ける」だけになっても、消す直前の直しは残って雲に届く', async (台) => {
  const 直してから消す = (id) => (店) => {
    台.store(1).setState((前) => ({
      isNetworkOnline: true,
      sessions: 前.sessions.map((一つ) => (一つ.id === '古い' ? { ...一つ, createdBy: 'm2' } : 一つ)),
    }));
    店.updateSession(id, { title: '消す直前の題' });
    台.store(1).setState({ isNetworkOnline: false });
    店.deleteSession(id);
  };
  await 圏外のあいだに(台, (店) => ['古い', '近い'].forEach((id) => 直してから消す(id)(店)));
  assert.strictEqual(台.雲('sessions').get('古い').title, '消す直前の題');
  // ほかの人の記録は、もう直せないので雲の中身に戻る
  assert.strictEqual(台.記録(1, '近い').title, '近い記録');
  assert.strictEqual(台.雲('sessions').get('近い').title, '近い記録');
  assert.strictEqual(台.店(1).countUnsynced(), 0);
});

// 部員（自分）は記録もゴミ箱も直接読めない（決まり）。前は、消された記録を丸ごと送り直して雲に戻していた
二台で('自分の記録だけを見る役の人が、消されたばかりの自分の記録を直しても、記録は戻らない', async (台) => {
  const 口 = 台.口(1);
  const 今の取引 = 口.runTransaction;
  口.runTransaction = (db, 手) =>
    今の取引(db, (取引) =>
      手({
        ...取引,
        get: () =>
          Promise.reject(Object.assign(new Error('決まりに断られた'), { code: 'permission-denied' })),
      })
    );
  for (const 箱 of ['sessions', 'trash']) 台.便りを遅らせる(1, 箱, 900);
  台.store(1).setState({ 役の設定: 役(['付ける']) });
  台.店(0).deleteSession('古い');
  await 進める(300);
  assert.ok(台.記録(1, '古い'), '前提：まだ見えている');
  台.店(1).updateSession('古い', { title: '直した題' });
  await 進める(330000);
  assert.ok(!台.雲('sessions').has('古い'), '雲の履歴に戻った');
  assert.ok(台.雲('trash').has('古い'));
  assert.ok(!台.記録(1, '古い'));
  assert.deepStrictEqual(台.店(1).直した項目の控え, {});
});
