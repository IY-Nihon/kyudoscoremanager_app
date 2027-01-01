/**
 * 記録を消す・戻すのと、ほかの端末の直しが重なったとき（2027-01-01 本人「配信の前に直す」）。
 *
 * 消すほうが勝つのは前のまま。ゴミ箱に入る中身は、雲のいちばん新しいものにする。前は、消した端末の手元の写しを
 * そのままゴミ箱に置いていて、圏外のあいだにほかの端末が直した題や ○× が、戻しても無かった。
 * 台は test/helpers/futariNoDai.js（電波が切れる偽の Firestore を 2 台で使う）
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { 二台, 進める } = require('./helpers/futariNoDai');

const 二台で = (名, 中身) =>
  test(名, async () => {
    const 台 = await 二台();
    try {
      await 中身(台);
    } finally {
      台.片付ける();
    }
  });

/** 1 人目の ○× を 1 マス直す */
const 押す = (台, 番, id, どこ, 印) =>
  台.店(番).updateSession(id, {
    archers: 台.記録(番, id).archers.map((射手, 順) => ({
      ...射手,
      marks: 順 ? 射手.marks : 射手.marks.map((前, 何) => (何 === どこ ? 印 : 前)),
    })),
  });
const ゴミ箱の = (台, 番, id) => 台.店(番).trash.find((記録) => 記録.id === id);
/** 雲と 2 台の、記録とゴミ箱が、思ったとおりか。中身 は { 題, 印 }（印は 1 人目の ○×） */
const 確かめる = (台, id, どちら, 中身, 文 = '') => {
  const [在る, 無い] = どちら === '記録' ? ['sessions', 'trash'] : ['trash', 'sessions'];
  const 見る = (記録, 所) => {
    assert.ok(記録, `${文}${所}：${どちら}に無い`);
    if (!中身) return;
    assert.strictEqual(記録.title, 中身.題, `${文}${所}：題`);
    assert.strictEqual(記録.archers[0].marks.map((印) => 印 || '_').join(''), 中身.印, `${文}${所}：○×`);
  };
  見る(台.雲(在る).get(id), '雲');
  assert.ok(!台.雲(無い).has(id), `${文}雲：${無い} にも残っている`);
  for (const 番 of [0, 1]) {
    const 店 = 台.店(番);
    見る(
      店[在る].find((記録) => 記録.id === id),
      '端末' + 番
    );
    assert.ok(!店[無い].some((記録) => 記録.id === id), `${文}端末${番}：${無い} にも残っている`);
    assert.strictEqual(店.countUnsynced(), 0, `${文}端末${番}：送り残し`);
    assert.deepStrictEqual(店.直した項目の控え, {}, `${文}端末${番}：控えが残っている`);
  }
};

for (const id of ['近い', '古い'])
  for (const 開き直すか of [false, true])
    二台で(
      `圏外で消した記録を、ほかの端末が直していたら、直した中身でゴミ箱に入る（${id}記録${開き直すか ? '・開き直す' : ''}）`,
      async (台) => {
        台.電波を切る(0);
        台.店(0).deleteSession(id);
        await 進める(1000);
        台.店(1).updateSession(id, { title: '直した題' });
        押す(台, 1, id, 2, '○');
        await 進める(3000);
        if (開き直すか) {
          台.閉じる(0);
          await 台.開く(0);
        }
        台.電波を戻す(0);
        await 進める(20000);
        確かめる(台, id, 'ゴミ箱', { 題: '直した題', 印: '○×○_' });
        台.店(1).restoreSession(id);
        await 進める(5000);
        確かめる(台, id, '記録', { 題: '直した題', 印: '○×○_' }, '戻す：');
      }
    );

二台で('まだ送れていない自分の直しも、ほかの端末の直しも、消した記録に入る', async (台) => {
  for (const [待つ, 相手の待つ] of [
    [0, 0],
    [100, 0],
    [400, 300],
    [820, 0],
    [860, 700],
  ]) {
    const 文 = `${待つ}・${相手の待つ} ミリ秒：`;
    押す(台, 0, '近い', 3, '○');
    台.店(1).updateSession('近い', { title: '相手の題' + 待つ });
    await 進める(待つ);
    台.店(0).deleteSession('近い');
    await 進める(相手の待つ);
    const 相手も押せた = !!台.記録(1, '近い');
    if (相手も押せた) 押す(台, 1, '近い', 2, '×');
    await 進める(6000);
    確かめる(台, '近い', 'ゴミ箱', { 題: '相手の題' + 待つ, 印: 相手も押せた ? '○××○' : '○×_○' }, 文);
    台.店(1).restoreSession('近い');
    await 進める(5000);
    確かめる(台, '近い', '記録', null, 文 + '戻す：');
    押す(台, 0, '近い', 3, '');
    押す(台, 0, '近い', 2, '');
    await 進める(5000);
  }
});

二台で('ほかの端末が消した記録に、直しを送っているあいだに押した ○× も、ゴミ箱の記録に入る', async (台) => {
  let 二つ目も押せた = 0;
  for (let 間 = 790; 間 <= 930; 間 += 20) {
    押す(台, 1, '近い', 2, '×');
    台.店(0).deleteSession('近い');
    await 進める(間);
    const 押せた = !!台.記録(1, '近い');
    if (押せた) 押す(台, 1, '近い', 3, '○');
    二つ目も押せた += 押せた ? 1 : 0;
    await 進める(6000);
    確かめる(台, '近い', 'ゴミ箱', { 題: '近い記録', 印: 押せた ? '○××○' : '○××_' }, `${間} ミリ秒：`);
    台.店(1).restoreSession('近い');
    await 進める(5000);
    押す(台, 0, '近い', 2, '');
    押す(台, 0, '近い', 3, '');
    await 進める(5000);
  }
  assert.ok(二つ目も押せた >= 2, '前提：送っているあいだに押せている');
});

二台で('圏外で戻した記録を、ほかの端末が先に戻して直していたら、直したほうが残る', async (台) => {
  台.店(1).deleteSession('古い');
  await 進める(4000);
  台.電波を切る(0);
  台.店(0).restoreSession('古い');
  await 進める(1000);
  台.店(1).restoreSession('古い');
  await 進める(2000);
  台.店(1).updateSession('古い', { title: '直した題' });
  押す(台, 1, '古い', 2, '○');
  await 進める(3000);
  台.電波を戻す(0);
  await 進める(20000);
  確かめる(台, '古い', '記録', { 題: '直した題', 印: '○×○_' });
});

二台で('圏外で消して戻した記録を、ほかの端末が直していたら、直したほうが残る', async (台) => {
  台.電波を切る(0);
  台.店(0).deleteSession('古い');
  await 進める(500);
  台.店(0).restoreSession('古い');
  await 進める(500);
  台.店(1).updateSession('古い', { title: '直した題' });
  await 進める(3000);
  台.電波を戻す(0);
  await 進める(20000);
  確かめる(台, '古い', '記録', { 題: '直した題', 印: '○×__' });
});

二台で('続けて消す・戻すを押しても、最後に押したほうになる', async (台) => {
  for (const 間 of [0, 20, 40, 60, 90, 150, 400])
    for (const 回数 of [2, 3]) {
      const 文 = `${間} ミリ秒・${回数} 回：`;
      for (let 回 = 0; 回 < 回数; 回++) {
        if (回 % 2) 台.店(0).restoreSession('近い');
        else 台.店(0).deleteSession('近い');
        await 進める(間);
      }
      await 進める(6000);
      確かめる(台, '近い', 回数 % 2 ? 'ゴミ箱' : '記録', { 題: '近い記録', 印: '○×__' }, 文);
      if (回数 % 2) 台.店(1).restoreSession('近い');
      await 進める(4000);
    }
});

二台で('圏外で消して、ゴミ箱からも完全に消すと、つながったあと雲からも消える', async (台) => {
  台.電波を切る(0);
  台.店(0).deleteSession('近い');
  台.店(0).deleteSession('古い');
  await 進める(500);
  台.店(0).deleteTrashItems(['近い']);
  await 進める(500);
  台.店(0).emptyTrash();
  await 進める(2000);
  台.電波を戻す(0);
  await 進める(20000);
  for (const id of ['近い', '古い']) {
    assert.ok(!台.雲('sessions').has(id), `${id}：雲の記録に残っている`);
    assert.ok(!台.雲('trash').has(id), `${id}：雲のゴミ箱に残っている`);
    assert.ok(!台.記録(0, id) && !ゴミ箱の(台, 0, id), id);
  }
  // 30 日より前の記録（古い）は、ほかの端末にはゴミ箱の便りでしか消えたことが届かない
  for (const id of ['近い', '古い']) assert.ok(!台.記録(1, id), `${id}：ほかの端末からも消える`);
});

二台で('圏外で付けた記録を、圏外のまま消す・消して戻すと、つながったあとその形で雲に入る', async (台) => {
  台.電波を切る(0);
  const 付ける = (題) => {
    台.store(0).setState({
      archers: [
        { id: 'z' + 題, memberId: 'm1', name: '人1', gender: '男子', grade: 1, marks: ['○', '', '', ''] },
      ],
      shotsPerRound: 4,
    });
    台.店(0).saveSession(題, '', true, [], {});
    return 台.店(0).sessions.find((記録) => 記録.title === 題).id;
  };
  const [甲, 乙] = ['消すだけ', '消して戻す'].map(付ける);
  await 進める(1000);
  台.店(0).deleteSession(甲);
  台.店(0).deleteSession(乙);
  await 進める(1000);
  台.店(0).restoreSession(乙);
  await 進める(1000);
  台.電波を戻す(0);
  await 進める(20000);
  確かめる(台, 甲, 'ゴミ箱', { 題: '消すだけ', 印: '○___' }, '甲：');
  確かめる(台, 乙, '記録', { 題: '消して戻す', 印: '○___' }, '乙：');
});

二台で('まとめて消す・まとめて戻すでも、ほかの端末の直しが残る', async (台) => {
  台.電波を切る(0);
  台.店(0).deleteMultipleSessions(['近い', '古い']);
  await 進める(500);
  台.店(1).updateSession('近い', { title: '近いの直し' });
  台.店(1).updateSession('古い', { title: '古いの直し' });
  await 進める(3000);
  台.電波を戻す(0);
  await 進める(20000);
  確かめる(台, '近い', 'ゴミ箱', { 題: '近いの直し', 印: '○×__' });
  確かめる(台, '古い', 'ゴミ箱', { 題: '古いの直し', 印: '○×__' });
  台.店(0).restoreTrashItems(['近い', '古い']);
  await 進める(5000);
  確かめる(台, '近い', '記録', { 題: '近いの直し', 印: '○×__' });
  確かめる(台, '古い', '記録', { 題: '古いの直し', 印: '○×__' });
});

二台で(
  '消した直後に、消す前の雲を読んだ同期の答えが遅れて返っても、履歴に戻らない（戻すときも同じ）',
  async (台) => {
    台.店(1).updateSession('近い', { title: '新しい題' });
    await 進める(3000);
    const 口 = 台.口(0);
    const 元の = { ...口 };
    const 待つ = (ミリ秒) => new Promise((済んだ) => setTimeout(済んだ, ミリ秒));
    // 移す取引は少し遅れて届く。そのあいだに読んだ答えは、移し終わってから返る
    口.runTransaction = (...引数) => 待つ(200).then(() => 元の.runTransaction(...引数));
    口.getDocs = async (問い) => {
      const 返り = await 元の.getDocs(問い);
      await 待つ(3000);
      return 返り;
    };
    for (const 読み直す of ['fetchAndOverwriteFromCloud', 'syncSessions'])
      for (const [操作, どちら] of [
        ['deleteSession', 'ゴミ箱'],
        ['restoreSession', '記録'],
      ]) {
        台.店(0)[操作]('近い');
        台.店(0)[読み直す]();
        await 進める(1000);
        確かめる(台, '近い', どちら, { 題: '新しい題', 印: '○×__' }, `${読み直す}・届いた：`);
        await 進める(6000);
        確かめる(台, '近い', どちら, { 題: '新しい題', 印: '○×__' }, `${読み直す}・答えのあと：`);
      }
  }
);

/** 雲にも、2 台の履歴とゴミ箱にも無く、送り残しも無いこと */
const どこにも無い = (台, id, 文 = '') => {
  for (const 置き場 of ['sessions', 'trash']) {
    assert.ok(!台.雲(置き場).has(id), `${文}雲：${置き場} に在る`);
    for (const 番 of [0, 1])
      assert.ok(!台.店(番)[置き場].some((記録) => 記録.id === id), `${文}端末${番}：${置き場} に在る`);
  }
  for (const 番 of [0, 1]) {
    assert.strictEqual(台.店(番).countUnsynced(), 0, `${文}端末${番}：送り残し`);
    assert.deepStrictEqual(台.店(番).直した項目の控え, {}, `${文}端末${番}：控えが残っている`);
  }
};
for (const id of ['近い', '古い'])
  for (const 開き直すか of [false, true])
    二台で(
      `ほかの端末が完全に消した記録を、圏外だった端末があとから消しても、ゴミ箱に戻らない（${id}記録${開き直すか ? '・開き直す' : ''}）`,
      async (台) => {
        押す(台, 0, id, 2, '○'); // 送れていない直しごと圏外になる
        台.電波を切る(0);
        台.店(1).deleteSession(id);
        await 進める(2000);
        台.店(1).deleteTrashItems([id]);
        await 進める(2000);
        台.店(0).deleteSession(id);
        await 進める(1000);
        if (開き直すか) {
          台.閉じる(0);
          await 台.開く(0);
        }
        台.電波を戻す(0);
        await 進める(20000);
        どこにも無い(台, id);
      }
    );

二台で(
  '閉じているあいだに完全に消された古い記録が履歴に残っていて、それを消しても、ゴミ箱に戻らない',
  async (台) => {
    台.閉じる(0);
    台.店(1).deleteSession('古い');
    await 進める(2000);
    台.店(1).emptyTrash();
    await 進める(2000);
    // 前の版の端末が消したときは、知らせ（src/storeKieta.js）が無い
    for (const id of [...台.雲('changes').keys()]) if (id !== 'sessions') 台.雲('changes').delete(id);
    await 台.開く(0);
    await 進める(8000);
    assert.ok(台.記録(0, '古い'), '前提：知らせが無ければ、30 日より前の記録は全件のそろえ直しまで残る');
    台.店(0).deleteSession('古い');
    await 進める(5000);
    どこにも無い(台, '古い');
  }
);

二台で(
  'まだ雲に送れていない記録は、圏外で消す・戻す・消すと押しても、ゴミ箱に残る（消えたものと取り違えない）',
  async (台) => {
    台.電波を切る(0);
    台.store(0).setState({
      archers: [
        { id: 'z1', memberId: 'm1', name: '人1', gender: '男子', grade: 1, marks: ['○', '', '', ''] },
      ],
      shotsPerRound: 4,
    });
    台.店(0).saveSession('圏外の記録', '', true, [], {});
    const { id } = 台.店(0).sessions.find((記録) => 記録.title === '圏外の記録');
    await 進める(500);
    assert.ok(台.溜まりを失う(0).length > 0, '前提：まだ送れていない');
    台.店(0).deleteSession(id);
    await 進める(500);
    台.店(0).restoreSession(id);
    await 進める(500);
    押す(台, 0, id, 1, '×');
    await 進める(1500);
    台.店(0).deleteSession(id);
    await 進める(500);
    台.閉じる(0);
    await 台.開く(0);
    台.電波を戻す(0);
    await 進める(20000);
    assert.ok(台.雲('trash').has(id), '雲：どこにも無い');
    確かめる(台, id, 'ゴミ箱', { 題: '圏外の記録', 印: '○×__' });
  }
);

二台で('完全に消されたのと、圏外で戻したのが重なったら、戻した記録が残る（前と同じ）', async (台) => {
  台.店(1).deleteSession('近い');
  await 進める(3000);
  台.電波を切る(0);
  台.店(0).restoreSession('近い');
  台.店(1).deleteTrashItems(['近い']);
  await 進める(3000);
  台.電波を戻す(0);
  await 進める(20000);
  assert.ok(台.雲('sessions').has('近い'));
  for (const 番 of [0, 1]) assert.ok(台.記録(番, '近い'), '端末' + 番);
});

// 完全に消したことの知らせ（src/storeKieta.js。2027-01-01 本人「この形で直してよい」）
const 完全に消す = async (台, 番, id) => {
  台.店(番).deleteSession(id);
  await 進める(2000);
  台.店(番).deleteTrashItems([id]);
  await 進める(2000);
};
for (const id of ['近い', '古い'])
  二台で(
    `閉じているあいだに完全に消された記録は、次に開いたときに履歴から外れる（${id}記録）`,
    async (台) => {
      台.閉じる(0);
      await 完全に消す(台, 1, id);
      await 台.開く(0);
      await 進める(8000);
      どこにも無い(台, id);
    }
  );

二台で('圏外のあいだに完全に消された古い記録は、つながったときに履歴から外れる', async (台) => {
  台.電波を切る(0);
  await 完全に消す(台, 1, '古い');
  await 進める(60000);
  assert.ok(台.記録(0, '古い'), '前提：圏外なので、まだ分からない');
  台.電波を戻す(0);
  await 進める(15000);
  どこにも無い(台, '古い');
});

二台で('圏外で消して完全に消した古い記録も、つながったあと、閉じていた端末から外れる', async (台) => {
  台.閉じる(1);
  台.電波を切る(0);
  await 完全に消す(台, 0, '古い');
  台.電波を戻す(0);
  await 進める(10000);
  await 台.開く(1);
  await 進める(8000);
  どこにも無い(台, '古い');
});

二台で('ゴミ箱を空にしたときも、消えた古い記録がほかの端末から外れる', async (台) => {
  台.閉じる(0);
  台.店(1).deleteMultipleSessions(['古い', '近い']);
  await 進める(2000);
  台.店(1).emptyTrash();
  await 進める(2000);
  await 台.開く(0);
  await 進める(8000);
  for (const id of ['古い', '近い']) どこにも無い(台, id);
});

二台で('完全に消したあとに戻された記録は、知らせがあっても外さない', async (台) => {
  // 端末 0 は、消えたあと（完全に消される前）の写しをゴミ箱に持ったまま圏外で戻す
  台.店(1).deleteSession('古い');
  await 進める(3000);
  台.電波を切る(0);
  台.店(0).restoreSession('古い');
  台.店(1).deleteTrashItems(['古い']);
  await 進める(3000);
  台.電波を戻す(0);
  await 進める(15000);
  台.閉じる(1);
  await 台.開く(1);
  await 進める(400000); // 5 分ごとの同期も通る
  for (const 番 of [0, 1]) assert.ok(台.記録(番, '古い'), '端末' + 番);
  assert.ok(台.雲('sessions').has('古い'));
});

// 直した直後・圏外のあいだに、ほかの端末が完全に消した。消すほうが勝つ（2027-01-01 本人「直して」。前は、直した
// 端末に「未同期」で残り、次の同期で雲にも戻っていた）
for (const id of ['近い', '古い']) {
  二台で(
    `圏外のあいだに完全に消された記録は、まだ送れていない直しがあっても戻らない（${id}記録）`,
    async (台) => {
      押す(台, 0, id, 2, '○');
      台.電波を切る(0);
      await 完全に消す(台, 1, id);
      台.電波を戻す(0);
      await 進める(20000);
      どこにも無い(台, id, '5 分待たずに');
      assert.deepStrictEqual(台.店(0).直した項目の控え, {});
      await 進める(330000);
      どこにも無い(台, id, '5 分ごとの同期のあと');
    }
  );
  for (const 直す所 of ['○×', '題'])
    二台で(`${直す所}を直した直後に、ほかの端末が完全に消した記録は戻らない（${id}記録）`, async (台) => {
      for (const 箱 of ['sessions', 'trash']) 台.便りを遅らせる(0, 箱, 900); // 消えたことがまだ届いていない端末
      台.店(1).deleteSession(id);
      await 進める(300);
      assert.ok(台.記録(0, id), '前提：まだ履歴に見えている');
      if (直す所 === '題') 台.店(0).updateSession(id, { title: '直した題' });
      else 押す(台, 0, id, 2, '○');
      台.店(1).emptyTrash();
      await 進める(20000);
      どこにも無い(台, id);
      await 進める(330000);
      どこにも無い(台, id, '5 分ごとの同期のあと');
    });
}

二台で('開いたまま眠っていた端末は、起きたあとの 5 分ごとの同期で、消えた古い記録が外れる', async (台) => {
  // 眠っているあいだ：見張りに何も届かない（電波が切れたことにも気づかない）
  台.眠る(0);
  await 完全に消す(台, 1, '古い');
  await 進める(70 * 60 * 1000);
  assert.ok(台.記録(0, '古い'), '前提：眠っているあいだは分からない');
  台.起きる(0);
  await 進める(330000);
  どこにも無い(台, '古い');
});

二台で('雲に在るかを聞いているあいだに、ほかの端末が戻した記録は外さない', async (台) => {
  台.閉じる(0);
  await 完全に消す(台, 1, '古い');
  await 台.開く(0);
  // 「雲に無い」と答えが出てから手元に届くまでのあいだに、戻した記録の便りが先に届いた形
  const 口 = 台.口(0);
  const 元の = 口.getDocs;
  let 差し込んだ = false;
  口.getDocs = async (問い) => {
    const 返り = await 元の(問い);
    if (!差し込んだ && 問い.絞り.some((一つ) => 一つ.比べ === 'in')) {
      差し込んだ = true;
      台.store(0).setState((前) => ({
        sessions: 前.sessions.map((記録) =>
          記録.id === '古い' ? { ...記録, lastModified: Date.now(), title: '戻した' } : 記録
        ),
      }));
    }
    return 返り;
  };
  await 進める(8000);
  assert.ok(差し込んだ, '前提：雲に在るかを聞いた');
  assert.strictEqual(台.記録(0, '古い')?.title, '戻した');
});

二台で('知らせを雲に断られても（決まりが前の版）、完全に消すこと自体は届く', async (台) => {
  const 口 = 台.口(1);
  const 元の = 口.setDoc;
  let 断った = 0;
  口.setDoc = (参照, ...ほか) => {
    if (!/\/changes$/.test(参照.道)) return 元の(参照, ...ほか);
    断った++;
    return Promise.reject(Object.assign(new Error('断られた'), { code: 'permission-denied' }));
  };
  await 完全に消す(台, 1, '近い');
  await 進める(5000);
  assert.ok(断った > 0, '前提：断られた');
  どこにも無い(台, '近い');
  assert.ok(!台.店(1).入り直しが要る, '入り直しの窓が出る');
});

// 30 日より前の記録は見張りの窓に入らないので、戻ったことは次の同期（5 分ごと）まで分からなかった（2027-01-01）
for (const id of ['近い', '古い'])
  二台で(`ほかの端末がゴミ箱から戻した記録は、開いている端末の履歴にもすぐ戻る（${id}記録）`, async (台) => {
    台.店(0).deleteSession(id);
    await 進める(5000);
    assert.ok(!台.記録(1, id) && 台.店(1).trash.some((記録) => 記録.id === id), '前提：ゴミ箱に移った');
    台.店(0).restoreSession(id);
    await 進める(6000);
    assert.ok(台.記録(1, id), '履歴にもゴミ箱にも無い');
    assert.ok(!台.店(1).trash.some((記録) => 記録.id === id));
  });

二台で('ゴミ箱を空にしたときは、開いている端末に記録が戻らない', async (台) => {
  台.店(0).deleteMultipleSessions(['古い', '近い']);
  await 進める(5000);
  台.店(0).emptyTrash();
  await 進める(20000);
  for (const id of ['古い', '近い']) どこにも無い(台, id);
});

// 確かめの窓を開いているあいだに、ほかの端末がその記録を戻した（2027-01-01。2 台の画面をでたらめに押す検査で見つけた）
for (const id of ['近い', '古い'])
  二台で(
    `「完全に削除」の窓を開いているあいだに、ほかの端末が戻した記録は消えない（${id}記録）`,
    async (台) => {
      台.店(1).deleteSession(id);
      await 進める(5000);
      assert.ok(
        台.店(0).trash.some((記録) => 記録.id === id),
        '前提：端末 0 のゴミ箱に在る'
      );
      台.店(1).restoreSession(id);
      await 進める(5000);
      台.店(0).deleteTrashItems([id]); // 開いたままだった窓で押す
      await 進める(20000);
      for (const 番 of [0, 1]) assert.ok(台.記録(番, id), '端末' + 番);
      assert.deepStrictEqual(台.店(0).permanentlyDeleted, {});
      // 7 日ごとの全件のそろえ直しでも、雲から消さない
      台.店(0).fetchAndOverwriteFromCloud();
      await 進める(5000);
      assert.ok(台.雲('sessions').has(id), '雲から消えた');
      for (const 番 of [0, 1]) assert.ok(台.記録(番, id), '端末' + 番);
    }
  );

// 戻した記録は「履歴に戻った」と「ゴミ箱から消えた」の便りが別々に届く。その間は、手元のゴミ箱にも履歴にも在る
for (const 押す物 of ['完全に削除', '空にする'])
  二台で(`戻した便りが半分だけ届いた所で「${押す物}」を押しても、戻した記録は消えない`, async (台) => {
    台.店(1).deleteMultipleSessions(['古い', '近い']);
    await 進める(5000);
    const 前のゴミ箱 = 台.店(0).trash;
    台.店(1).restoreSession('古い');
    await 進める(5000);
    台.store(0).setState({ trash: 前のゴミ箱 }); // ゴミ箱の便りだけ、まだ届いていない形
    if (押す物 === '空にする') 台.店(0).emptyTrash();
    else {
      台.店(0).deleteTrashItems(['古い']);
      台.店(1).deleteTrashItems(['近い']);
    }
    // 押した直後に見る。偽の雲は変わっていない問いにも便りを出し直すので、あとで見ると治っている（本物は出さない）
    assert.ok(!台.店(0).permanentlyDeleted['古い'], '戻した記録を「完全に消した」と控えた');
    await 進める(20000); // ゴミ箱の見張りだけが、もう一度動く
    for (const 番 of [0, 1]) assert.ok(台.記録(番, '古い'), '端末' + 番);
    assert.ok(!台.店(0).permanentlyDeleted['古い']);
    どこにも無い(台, '近い');
  });

// 同じ取引で書いた「履歴」と「ゴミ箱」の便りは、見張りごとに 300〜400 ミリ秒離れて届く（2027-01-01 に検証環境で測った）。
// その間に、先に書かれた別の記録の便りが来ると、移したばかりの記録がまだ前の置き場に在るように見える
二台で('続けて戻した 2 つの記録は、ゴミ箱の便りが遅れて届いても、どちらも履歴に出る', async (台) => {
  台.店(1).deleteMultipleSessions(['古い', '近い']);
  await 進める(5000);
  台.便りを遅らせる(0, 'trash', 350);
  台.店(1).restoreSession('近い');
  await 進める(120);
  台.店(1).restoreSession('古い');
  await 進める(20000);
  for (const id of ['近い', '古い']) for (const 番 of [0, 1]) assert.ok(台.記録(番, id), `端末${番} ${id}`);
  assert.deepStrictEqual(台.店(0).trash, []);
});
二台で(
  '3 つ続けて戻した記録は、ゴミ箱の便りが何通遅れて届いても、いったん出た履歴から消えない',
  async (台) => {
    const { lastModified: _時刻, ...中身 } = 台.記録(1, '古い');
    const api = 台.口(1);
    const 三つ目 = api.doc({}, `groups/100001/sessions/三つ目`);
    api.setDoc(三つ目, { ...中身, id: '三つ目', title: '三つ目', lastModified: api.serverTimestamp() });
    await 進める(5000);
    const idたち = ['近い', '三つ目', '古い'];
    台.店(1).deleteMultipleSessions(idたち);
    await 進める(5000);
    台.便りを遅らせる(0, 'trash', 450);
    const 出た = new Set();
    for (let 回 = 0; 回 < 60; 回++) {
      if (回 < 6 && 回 % 2 === 0) 台.店(1).restoreSession(idたち[回 / 2]);
      await 進める(50);
      for (const id of idたち) {
        if (台.記録(0, id)) 出た.add(id);
        else assert.ok(!出た.has(id), `${id} が、いったん出たあとに消えた（${回 * 50} ミリ秒）`);
      }
    }
    assert.strictEqual(出た.size, 3);
    assert.deepStrictEqual(台.店(0).trash, []);
  }
);
二台で('続けて直して消した記録は、履歴の便りが遅れて届いても、履歴に戻らない', async (台) => {
  押す(台, 1, '古い', 0, '○');
  await 進める(5000);
  台.便りを遅らせる(0, 'sessions', 350);
  押す(台, 1, '近い', 0, '○');
  await 進める(950); // 直しは 0.8 秒まとめてから送る
  台.店(1).deleteSession('古い');
  await 進める(20000);
  for (const 番 of [0, 1]) {
    assert.ok(!台.記録(番, '古い'), '履歴に残った 端末' + 番);
    assert.ok(
      台.店(番).trash.some((記録) => 記録.id === '古い'),
      'ゴミ箱に無い 端末' + 番
    );
  }
});
二台で('時計の進んだ端末で直した記録も、ほかの端末が消したら、履歴から外れてゴミ箱に出る', async (台) => {
  // 直したあとは、雲の時刻の便りが来るまで、端末の時計の時刻が残ることがある
  const 進んだ時刻 = Date.now() + 5 * 60 * 1000;
  台.store(0).setState((前) => ({
    sessions: 前.sessions.map((記録) => ({ ...記録, lastModified: 進んだ時刻 })),
  }));
  台.店(1).deleteMultipleSessions(['古い', '近い']);
  await 進める(2000);
  assert.deepStrictEqual(台.店(0).sessions, []);
  assert.deepStrictEqual(
    台
      .店(0)
      .trash.map((記録) => 記録.id)
      .sort(),
    ['古い', '近い']
  );
});
二台で('捨ててすぐ戻した記録も、ゴミ箱の便りが遅れて届いたあと、少し待てば履歴に出る', async (台) => {
  台.便りを遅らせる(0, 'trash', 450);
  台.店(1).deleteSession('古い');
  await 進める(120);
  台.店(1).restoreSession('古い');
  await 進める(10000);
  for (const 番 of [0, 1]) assert.ok(台.記録(番, '古い'), '端末' + 番);
  assert.deepStrictEqual(台.店(0).trash, []);
});
// 印は、履歴の便りが来れば消える。便りが来る前に直すと、直しが次の同期（5 分ごと）まで送られなかった
二台で('戻すのと完全に消すのが重なって入れ直した記録も、そのあとの直しがすぐ雲に届く', async (台) => {
  台.店(1).deleteSession('近い');
  await 進める(5000);
  台.便りを遅らせる(1, 'sessions', 450);
  台.店(0).deleteTrashItems(['近い']);
  台.店(1).restoreSession('近い');
  for (let i = 0; i < 40 && 台.記録(1, '近い').syncStatus === '未同期'; i++) await 進める(10);
  const 戻した = 台.記録(1, '近い');
  assert.ok(戻した.syncStatus === '同期済み' && 台.雲('sessions').has('近い'), '前提：入れ直した');
  for (const 印 of ['pendingRestore', 'pendingDelete', '雲に在った']) assert.ok(!戻した[印], 印);
  台.店(1).updateSession('近い', { title: '直した題' });
  await 進める(3000);
  assert.strictEqual(台.雲('sessions').get('近い').title, '直した題');
  assert.strictEqual(台.記録(1, '近い').syncStatus, '同期済み');
});
二台で('ゴミ箱が 200 件を超える団体でも、ほかの端末が戻した記録は履歴に出る', async (台) => {
  台.店(1).deleteSession('古い');
  await 進める(5000);
  const api = 台.口(1);
  const 捨てた = 台.雲('trash').get('古い');
  for (let 番 = 0; 番 < 205; 番++)
    api.setDoc(api.doc({}, `groups/100001/trash/詰め物${番}`), { ...捨てた, id: `詰め物${番}` });
  await 進める(20000);
  台.店(1).restoreSession('古い');
  await 進める(10000);
  for (const 番 of [0, 1]) {
    assert.ok(台.記録(番, '古い'), '履歴に無い 端末' + 番);
    assert.ok(!台.店(番).trash.some((記録) => 記録.id === '古い'), 'ゴミ箱に残った 端末' + 番);
  }
});

// 電波が弱くて送れなかった直し・捨てた・戻したは、次の同期（5 分ごと）を待たずに送り直す（src/storeOkurinaoshi.js）
二台で('気づかない短い電波の切れのあいだに直した・消した記録も、戻ってすぐ雲に届く', async (台) => {
  台.眠る(1); // 雲とのやり取りだけが止まり、アプリは気づかない
  押す(台, 1, '古い', 2, '○');
  台.店(1).deleteSession('近い');
  await 進める(5000);
  assert.ok(
    台.雲('sessions').has('近い') && 台.記録(1, '古い').syncStatus === '未同期',
    '前提：まだ届いていない'
  );
  台.起きる(1);
  await 進める(30000);
  assert.strictEqual(台.雲('sessions').get('古い').archers[0].marks[2], '○');
  assert.strictEqual(台.記録(1, '古い').syncStatus, '同期済み');
  assert.ok(台.雲('trash').has('近い') && !台.雲('sessions').has('近い'));
  台.眠る(1);
  台.店(1).restoreSession('近い');
  await 進める(5000);
  台.起きる(1);
  await 進める(30000);
  assert.ok(台.雲('sessions').has('近い') && !台.雲('trash').has('近い'));
});
二台で('電波が長く弱いときは、送り直す間を空けていき、戻ったら届く', async (台) => {
  台.眠る(1);
  押す(台, 1, '古い', 2, '○');
  await 進める(100000);
  台.起きる(1);
  await 進める(90000);
  assert.strictEqual(台.雲('sessions').get('古い').archers[0].marks[2], '○');
});
二台で('気づかない短い電波の切れのあいだに足した区分も、戻ってすぐ雲に届く', async (台) => {
  台.眠る(1);
  台.店(1).区分を足す('遠的');
  await 進める(5000);
  台.起きる(1);
  await 進める(30000);
  assert.deepStrictEqual(
    (台.雲('config').get('app_settings').divisions || []).map((区分) => 区分.name),
    ['遠的']
  );
  assert.deepStrictEqual(台.店(1).並びの送り待ち, []);
});

// 消してすぐ戻したとき、消す前の雲を写した「履歴」の便りが、遅れて届く（ほかの端末が別の記録を直すと来る）。その写しは
// 使わないが、前は手元で戻したばかりの記録まで一緒に外し、雲へ送る前に「戻す」が消えて、記録がゴミ箱に残った（2027-01-01。
// e2e/trashRestoreDelete.spec.mjs が 12 回に 3 回落ちた）
for (const id of ['近い', '古い'])
  二台で(`消してすぐ戻した記録は、遅れて届いた消す前の便りで外れない（${id}記録）`, async (台) => {
    // 便りが届くのと「戻す」が雲に届くのの前後が決まらないので、押す時間を少しずつずらして繰り返す
    for (let 間 = 820; 間 <= 1120; 間 += 20) {
      台.便りを遅らせる(0, 'sessions', 900);
      台.店(1).updateSession(id === '近い' ? '古い' : '近い', { title: `ほかの記録を直した ${間}` });
      await 進める(790); // 直した分は 0.8 秒あとに送られる
      台.店(0).deleteSession(id);
      await 進める(間);
      台.店(0).restoreSession(id);
      await 進める(20000);
      確かめる(台, id, '記録', undefined, `${間} ミリ秒：`);
      assert.strictEqual(台.店(0).countUnsynced(), 0);
    }
  });

// 消して・戻して・また消すのを続けて押すと、1 回目に消したときのゴミ箱の便りが、2 回目の「消す」を送る前に届く。前は
// それを見て「送り終えた」と取り違え、2 回目の「消す」が送られなかった。続けて完全に削除すると、雲の履歴に残り、開き直すと
// 戻ってきた（2027-01-01。e2e/trashRestoreDelete.spec.mjs が 24 回に 3 回落ちた）
const 続けて押す間 = [150, 300, 500].flatMap((遅れ) =>
  [150, 300].flatMap((戻すまで) =>
    [20, 80].flatMap((消すまで) => [20, 100].map((完全まで) => [遅れ, 戻すまで, 消すまで, 完全まで]))
  )
);
for (const 完全に of [false, true])
  test(`続けて消す・戻す・消す${完全に ? '・完全に削除' : ''}と押しても、最後に押したとおりになる`, async () => {
    for (const [遅れ, 戻すまで, 消すまで, 完全まで] of 続けて押す間) {
      const 訳 = `便り ${遅れ}・押す間 ${戻すまで}／${消すまで}／${完全まで}：`;
      // 往復の長さ（乱数）も間合いのうち。起きる形が入るように、種を間合いから決める
      const 台 = await 二台(遅れ + 戻すまで + 消すまで + 完全まで);
      try {
        台.便りを遅らせる(0, 'trash', 遅れ);
        台.店(0).deleteSession('古い');
        await 進める(戻すまで);
        台.店(0).restoreSession('古い');
        await 進める(消すまで);
        台.店(0).deleteSession('古い');
        await 進める(完全まで);
        // 自分の「戻した」の便りが遅れて届いた一瞬は、ゴミ箱に見えない（押せない）。すぐに出る
        const 押せる = 完全に && !!ゴミ箱の(台, 0, '古い');
        if (押せる) 台.店(0).deleteTrashItems(['古い']);
        await 進める(20000);
        if (押せる) どこにも無い(台, '古い', 訳);
        else 確かめる(台, '古い', 'ゴミ箱', undefined, 訳);
      } finally {
        台.片付ける();
      }
    }
  });

二台で(
  'ほかの端末が捨ててすぐ完全に消した記録は、捨てる前の「履歴」の便りが遅れて届いても戻らない',
  async (台) => {
    台.店(1).updateSession('古い', { title: '先に直した' }); // 30 日より前の記録は、変わったあとだけ見張りに入る
    await 進める(5000);
    台.便りを遅らせる(0, 'sessions', 1600);
    台.店(1).updateSession('近い', { title: 'ほかの記録を直した' });
    await 進める(950); // 直した分は 0.8 秒あとに送られ、捨てる前の「古い」も入った便りになる（届くのは 1.6 秒あと）
    台.店(1).deleteSession('古い');
    await 進める(300);
    台.店(1).deleteTrashItems(['古い']);
    await 進める(20000);
    どこにも無い(台, '古い');
  }
);
