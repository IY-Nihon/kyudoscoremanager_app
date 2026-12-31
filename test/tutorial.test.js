/**
 * 使い方の案内（チュートリアル）の検査。
 *
 *   npm test
 *
 * 案内どおりに押していくと、記録表がどういう形になるかを見る。
 * 「間隔」と「計」が隣り合うと外側の鍵は自分の列しか掴まない（仕様）ため、
 * 案内では隣り合わせにしない。順序を入れ替えたときにここで気づけるようにする。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する } = require('./helpers/storeHarness');
const { 手順を作る, 手が出せない, 見本の中身を作る } = require('../src/tutorialSteps');

// 案内の「操作」を、実際のストアの動きに置き換える
// 「部員を増やす」は別画面での登録で、盤面には効かないのでここには要らない
const 押した時の動き = {
  射手を増やす: (s) => s.addArcher(),
  間隔を足す: (s) => s.addSeparator(),
  計を足す: (s) => s.addTotalCalculator(),
  射数を変える: (s) => s.setShotsPerRound(8),
  表示を変える: (s) => s.setViewScale(1.2),
};

// 案内の順に、盤面を変える操作だけを流す
function 案内どおりに押す(役割) {
  const { store } = ストアを用意する();
  store.setState({ isHydrated: true, archers: [], shotsPerRound: 4, members: [] });
  const { 基本, 続き } = 手順を作る(役割);
  for (const 手順 of [...基本, ...続き]) {
    const 動き = 手順.操作 && 押した時の動き[手順.操作.種類];
    if (動き) 動き(store.getState());
  }
  return store.getState().archers;
}

for (const 役割 of ['group', 'member']) {
  test(`案内(${役割})：間隔と計が隣り合わない`, () => {
    const 列 = 案内どおりに押す(役割);
    const 印 = (c) => (c.isSeparator ? '間隔' : c.isTotalCalculator ? '計' : '射手');
    const 並び = 列.map(印);
    for (let i = 1; i < 列.length; i++) {
      const 効く = !列[i - 1].isSeparator && !列[i - 1].isTotalCalculator;
      if (列[i].isSeparator || 列[i].isTotalCalculator) {
        assert.ok(効く, `隣り合っていて鍵が効かない列がある: ${並び.join(' ')}`);
      }
    }
  });

  test(`案内(${役割})：出した鍵はすべて射手を掴む`, () => {
    const 列 = 案内どおりに押す(役割);
    const { store } = ストアを用意する();
    store.setState({
      isHydrated: true,
      shotsPerRound: 4,
      archers: 列.map((c) => Object.assign({}, c, { marks: ['', '', '', ''], lockedBlocks: {} })),
    });
    // 画面が鍵の印を出す条件（ArcherColumnView.js の 鍵が効く）と同じ判定
    const 鍵を出す列 = 列.filter((c, i) => {
      if (!c.isSeparator && !c.isTotalCalculator) return false;
      const 右どなり = 列[i - 1];
      return !!(i > 0 && 右どなり && !右どなり.isSeparator && !右どなり.isTotalCalculator);
    });
    assert.ok(鍵を出す列.length > 0, '案内のあいだに鍵の出る列が1つも作られていない');
    for (const c of 鍵を出す列) {
      store.getState().toggleLock(c.id, 0);
      const 掴んだ = store.getState().archers.filter((a) => a.lockedBlocks && a.lockedBlocks[0]);
      assert.ok(
        掴んだ.some((a) => !a.isSeparator && !a.isTotalCalculator),
        `${c.name} の鍵が射手を1人も掴んでいない`
      );
      store.getState().toggleLock(c.id, 0);
    }
  });
}

test('案内：基本の手順だけで、保存まで辿り着ける', () => {
  const { 基本 } = 手順を作る('group');
  const 種類 = 基本.map((h) => h.操作 && h.操作.種類).filter(Boolean);
  assert.ok(種類.includes('射手を増やす'), '射手を足す手順がない');
  assert.ok(種類.includes('○×を入れる'), '○×を入れる手順がない');
});

// 「とばす」があるので、前の手順を踏んでいる保証はない。どこを飛ばしても、
// 次の手順に押すものが在ることを確かめる（在らないと先へ進めなくなる）
const 下ごしらえする = (store, 種類) => {
  if (!種類) return;
  const s = store.getState();
  const 一覧 = s.archers || [];
  const 射手か = (a) => !!a && !a.isSeparator && !a.isTotalCalculator;
  if (種類 === '射手が1人') {
    if (!一覧.some(射手か)) s.addArcher();
    return;
  }
  if (種類 === '鍵が出る形') {
    const 出ている = 一覧.some((a, i) => (a.isSeparator || a.isTotalCalculator) && 射手か(一覧[i - 1]));
    if (出ている) return;
    if (!射手か(一覧[一覧.length - 1])) s.addArcher();
    s.addSeparator();
  }
};

// その手順で「押すもの」が在るか
const 押せるものがある = (store, 手順) => {
  const s = store.getState();
  const 一覧 = s.archers || [];
  const 射手か = (a) => !!a && !a.isSeparator && !a.isTotalCalculator;
  const 種類 = 手順.操作 && 手順.操作.種類;
  if (種類 === '名前を決める' || 種類 === '○×を入れる') return 一覧.some(射手か);
  if (種類 === '鍵をかける')
    return 一覧.some((a, i) => (a.isSeparator || a.isTotalCalculator) && 射手か(一覧[i - 1]));
  return true;
};

for (const 役割 of ['group', 'member']) {
  test(`案内(${役割})：どこを飛ばしても、次の手順に押すものが在る`, () => {
    const { 基本, 続き } = 手順を作る(役割, { 部員数: 3, 記録数: 0 });
    const 全手順 = [...基本, ...続き];

    // 「飛ばし始める場所」を1つずつ変えて、そこから先を全部飛ばす
    for (let 飛ばし始め = 0; 飛ばし始め <= 全手順.length; 飛ばし始め++) {
      const { store } = ストアを用意する();
      store.setState({ isHydrated: true, archers: [], shotsPerRound: 4, members: [] });
      for (let i = 0; i < 全手順.length; i++) {
        const 手順 = 全手順[i];
        下ごしらえする(store, 手順.下ごしらえ);
        assert.ok(
          押せるものがある(store, 手順),
          `${飛ばし始め}番目から飛ばすと、「${手順.題}」で押すものが無い`
        );
        // 飛ばし始め以降は操作しない（＝「とばす」を押した扱い）
        if (i >= 飛ばし始め) continue;
        const 動き = 手順.操作 && 押した時の動き[手順.操作.種類];
        if (動き) 動き(store.getState());
      }
    }
  });
}

// このチュートリアルが本当に要るのは、部員0人の作りたての団体。
// そこで「選択」に誰も出てこないまま止まると、案内の意味がなくなる
test('案内：部員0人の団体は、案内の中で実際に部員を登録できる', () => {
  const { 基本 } = 手順を作る('group', { 部員数: 0, 記録数: 0 });
  const 種類 = 基本.map((h) => h.操作 && h.操作.種類).filter(Boolean);

  const 登録の場所 = 種類.indexOf('部員を増やす');
  const 選択の場所 = 種類.indexOf('名前を決める');
  assert.ok(登録の場所 >= 0, '部員を実際に登録する手順がない（説明だけでは「選択」に誰も出ない）');
  assert.ok(登録の場所 < 選択の場所, '部員の登録は「選択」より前でなければならない');

  const 登録の手順 = 基本.find((h) => h.操作 && h.操作.種類 === '部員を増やす');
  assert.equal(登録の手順.目印, 'AI.ボタン', '部員登録の手順の目印はAI.ボタンでなければならない');
  assert.ok(
    登録の手順.文.some((v) => v.includes('AI')),
    '説明文にAIに関する案内が含まれていない'
  );

  // 登録を飛ばした人のために、その場で使える逃げ道を書いておく
  const 選択の文 = 基本.find((h) => h.操作 && h.操作.種類 === '名前を決める').文.join('\n');
  assert.ok(選択の文.includes('ゲスト登録'), '部員がいないときの逃げ道が案内されていない');
});

test('案内：すでに部員がいる団体には、部員の登録を強いない', () => {
  const { 基本 } = 手順を作る('group', { 部員数: 6, 記録数: 0 });
  const 種類 = 基本.map((h) => h.操作 && h.操作.種類).filter(Boolean);
  assert.ok(!種類.includes('部員を増やす'), '部員がいるのに登録させようとしている');
  const 選択の文 = 基本.find((h) => h.操作 && h.操作.種類 === '名前を決める').文.join('\n');
  assert.ok(!選択の文.includes('ゲスト登録'), '部員がいるのにゲスト登録を勧めている');
});

// 「選択」は、部員が全員すでに並んでいると誰も選べない（一覧では灰色の
// 「選択済」になる）。指示どおりに操作できないまま止まらないようにする
test('選択：選べる人がいないときは、操作を求めない', () => {
  const { 基本 } = 手順を作る('group', { 部員数: 1, 記録数: 0 });
  const 選択の手順 = 基本.find((h) => h.操作 && h.操作.種類 === '名前を決める');

  const 部員 = [{ id: 'm1', name: '山田 太郎' }];
  assert.equal(
    手が出せない(選択の手順, { members: 部員, archers: [{ id: 'a1', memberId: 'm1' }, { id: 'a2' }] }),
    true,
    '1人しかいない部員がもう並んでいるのに、選べと言っている'
  );
  assert.equal(
    手が出せない(選択の手順, { members: 部員, archers: [{ id: 'a1' }] }),
    false,
    'まだ割り当てていないのに、操作を取り上げている'
  );
  // 卒業生も選べる相手に数える
  assert.equal(
    手が出せない(選択の手順, {
      members: 部員,
      alumni: [{ id: 'x1', name: '卒業生1' }],
      archers: [{ id: 'a1', memberId: 'm1' }],
    }),
    false,
    '卒業生が選べるのに、操作を取り上げている'
  );
  // 部員が1人もいない団体は、ゲスト登録という手が残るので取り上げない…
  // わけではなく、選べる相手がいないので説明だけにする
  assert.equal(手が出せない(選択の手順, { members: [], archers: [{ id: 'a1' }] }), true);

  // 関係のない手順には効かない
  const 人の手順 = 基本.find((h) => h.操作 && h.操作.種類 === '射手を増やす');
  assert.equal(手が出せない(人の手順, { members: [], archers: [] }), false);
});

// 履歴・分析は、初めての人には空の画面しか出ない。そこだけ見本を添える
test('見本：記録が無いときだけ、履歴と分析に見本を添える', () => {
  const 見本たち = (記録数) => {
    const { 基本, 続き } = 手順を作る('group', { 部員数: 3, 記録数 });
    return [...基本, ...続き].map((h) => h.見本).filter(Boolean);
  };
  assert.deepEqual(見本たち(0), ['履歴', '分析'], '空のときは見本を出す');
  assert.deepEqual(見本たち(12), [], '記録があるのに見本を出している');
});

// 見本は、本物の履歴・分析の画面がそのまま読んで描く。
// 画面が期待する形と、出てくる数字を押さえておく
test('見本の中身：本物の画面が読める形になっている', () => {
  const 見本 = 見本の中身を作る(new Date(2026, 7, 14));

  assert.equal(見本.members.length, 3);
  assert.equal(見本.sessions.length, 7);
  assert.deepEqual(見本.alumni, []);
  assert.deepEqual(見本.trash, []);

  for (const s of 見本.sessions) {
    assert.ok(s.id && s.title, '記録に id と題が要る');
    assert.equal(typeof s.date, 'number', '日付は数値（並べ替えに使う）');
    assert.equal(s.shotCount, 4);
    assert.equal(s.includeInStats, true, '集計に入らないと分析に出ない');
    assert.equal(s.archers.length, 3);
    for (const a of s.archers) {
      assert.equal(a.marks.length, 4, '射数ぶんの○×が要る');
      assert.ok(
        見本.members.some((m) => m.id === a.memberId),
        '部員と結びついていないと、分析の順位に出ない'
      );
    }
  }

  // 分析の順位に出る数字。実画面で見えていた値と合わせてある
  const 的中 = (memberId) =>
    見本.sessions.reduce(
      (合計, s) =>
        合計 + s.archers.find((a) => a.memberId === memberId).marks.filter((x) => x === '○').length,
      0
    );
  assert.equal(的中('mihon-1'), 21, '山田 太郎 21/28 = 75.0%');
  assert.equal(的中('mihon-2'), 18, '鈴木 花子 18/28 = 64.3%');
  assert.equal(的中('mihon-3'), 16, '田中 一郎 16/28 = 57.1%');

  // 年度をまたぐと履歴の年度切り替えに出てこない。4月〜のいまの年度に収める
  const 年 = 見本.sessions.map((s) => new Date(s.date).getFullYear());
  assert.deepEqual([...new Set(年)], [2026]);
});

// 設定の「使い方を見る」からは、すでに使い込んだ人も開く。
// 「まだ1人もいません」「いまは空です」が事実と違って出ないようにする
test('案内：すでに部員や記録があるときは「まだ無い」と言わない', () => {
  const 全文 = (役割, 手持ち) => {
    const { 基本, 続き } = 手順を作る(役割, 手持ち);
    return [...基本, ...続き].flatMap((h) => [h.題, ...(h.文 || [])]).join('\n');
  };

  const 空 = 全文('group', { 部員数: 0, 記録数: 0 });
  assert.ok(空.includes('まだメンバーが1人も登録されていません。'), '空のときは今までどおり案内する');
  assert.ok(空.includes('まだ保存していないので、いまは空です。'));

  const 使用中 = 全文('group', { 部員数: 6, 記録数: 12 });
  assert.ok(
    !使用中.includes('まだメンバーが1人も登録されていません。'),
    'メンバーがいるのに「1人もいない」と出た'
  );
  assert.ok(!使用中.includes('まだ保存していないので、いまは空です。'), '記録があるのに「空」と出た');
  assert.ok(使用中.includes('いま6人が登録されています。'));
  assert.ok(使用中.includes('いま12件たまっています。'));

  // 省略しても落ちない（空とみなす）
  assert.ok(全文('member').length > 0);
});

// 個人ログインの履歴・分析は「自分が写っている記録」だけを出す。
// 案内の見本を出すかどうかも、その数で決めないと食い違う。
// 団体に記録があっても、自分が1件も写っていなければ画面は空のままで、
// 見本が出ないと「壊れている」ようにしか見えない
test('見える記録数：個人ログインでは、自分が写っている記録だけ数える', () => {
  const { 見える記録数 } = require('../src/syncRules');
  const 記録 = (射手たち) => ({ id: 'x', archers: 射手たち });
  const 一覧 = [
    記録([{ id: 'a1', name: '他人', memberId: 'm-other' }]),
    記録([{ id: 'a2', name: '別人', memberId: 'm-another' }]),
  ];

  assert.equal(見える記録数({ sessions: 一覧, activeRole: 'group' }), 2, '団体では全部数える');
  assert.equal(
    見える記録数({ sessions: 一覧, activeRole: 'member', myMemberId: 'm-me', myMemberName: '自分' }),
    0,
    '自分が写っていないのに数えている'
  );

  // 自分が写っていれば数える。氏名だけの一致でも、交代で入った場合でも
  const 自分入り = [
    ...一覧,
    記録([{ id: 'a3', name: '自分', memberId: undefined }]),
    記録([{ id: 'a4', name: '他人', memberId: 'm-other', substitutionIds: { 0: 'm-me' } }]),
  ];
  assert.equal(
    見える記録数({ sessions: 自分入り, activeRole: 'member', myMemberId: 'm-me', myMemberName: '自分' }),
    2,
    '氏名の一致と交代のぶんが数えられていない'
  );
});

test('案内：部員がいる場合といない場合のAI手順の整合性', () => {
  const { 基本: 空の基本 } = 手順を作る('group', { 部員数: 0, 記録数: 0 });
  const 部員0の手順 = 空の基本.find((h) => h.目印 === 'AI.ボタン');
  assert.ok(部員0の手順, '部員0人のときはAI.ボタンを指す');
  assert.equal(部員0の手順.操作.種類, '部員を増やす');

  const { 基本: 既存の基本 } = 手順を作る('group', { 部員数: 3, 記録数: 0 });
  const 部員ありの手順 = 既存の基本.find((h) => h.目印 === 'AI.ボタン');
  assert.ok(部員ありの手順, '部員がいるときもAIで追加できる説明がある');
  assert.equal(部員ありの手順.操作, undefined, '部員がいるときは操作を求めない');
});

test('使い方を選んで見る：「ようこそ」「以上です」以外の手順は、どれかのまとまりに入る（新しい手順を足したら tutorialSteps.js の 題とまとまり に足す）', () => {
  const { 手順を作る: 作る, まとまりの一覧 } = require('../src/tutorialSteps');
  for (const 役割 of ['group', 'member'])
    for (const 手持ち of [
      { 部員数: 0, 記録数: 0 },
      { 部員数: 5, 記録数: 3 },
    ]) {
      const { 基本, 続き } = 作る(役割, 手持ち);
      const 漏れ = [...基本, ...続き].filter(
        (一つ) => !一つ.まとまり && !['ようこそ', '以上です'].includes(一つ.題)
      );
      assert.deepEqual(
        漏れ.map((一つ) => 一つ.題),
        [],
        `${役割} でまとまりの無い手順`
      );
      const 一覧 = まとまりの一覧(基本, 続き);
      assert.ok(一覧.length >= 5);
      const 題たち = 一覧.flatMap((組) => 組.題たち);
      assert.equal(new Set(題たち).size, 題たち.length, '同じ題が 2 つのまとまりに入らない');
    }
});

// 役で記録を付けられない人（見るだけの役。2026-11-19）には、記録表を触る手順で操作を求めない（押しても入らない）。
// タブを移る手順はそのまま求める。役の無い個人ログイン（部員（自分））・団体には今までどおり求める
test('見るだけの役：記録表を触る手順は説明だけ。タブを移る手順はそのまま', () => {
  const { 基本, 続き } = 手順を作る('member', { 部員数: 3, 記録数: 2 });
  const 触る = 基本.find((h) => h.操作 && h.操作.種類 === '射手を増やす');
  const 移る = 続き.find((h) => h.操作 && h.操作.種類 === 'タブへ移動');
  assert.ok(触る && 移る, '個人の案内に「人」を押す手順かタブを移る手順が無い');
  const 見るだけ = { activeRole: 'member', myMemberId: 'm1', 役の設定: { 割り当て: { m1: 'miru' } } };
  assert.equal(手が出せない(触る, 見るだけ), true, '見るだけの役に「人」を押せと言っている');
  assert.equal(手が出せない(移る, 見るだけ), false, '見るだけの役からタブを移る操作を取り上げている');
  assert.equal(手が出せない(触る, { activeRole: 'member', myMemberId: 'm1', 役の設定: null }), false);
  assert.equal(手が出せない(触る, { activeRole: 'group' }), false);
});

// 運営など役のある個人ログインには、その役に関係のある団体向けの手順を出す（11/19 本人）。部品は src/yaku.js
const { 最初の役 } = require('../src/yaku');
const 役の部品 = (id) => 最初の役.find((役) => 役.id === id).部品;
const 題たち = ({ 基本, 続き }) => [...基本, ...続き].map((一つ) => 一つ.題);

test('運営の案内：メンバーの登録・出欠・管理者モード（役に合わせた文）を出し、自分の弓具は出さない', () => {
  const 手順 = 手順を作る('member', { 部員数: 6, 記録数: 3, 部品: 役の部品('unei') });
  const 題 = 題たち(手順);
  for (const 出る of ['メンバーはここで管理します', 'AIでもメンバーを登録できます', '出欠を管理できます'])
    assert.ok(題.includes(出る), `運営に「${出る}」が出ない`);
  assert.ok(!題.includes('自分の弓具を残せます'), '運営のメンバーのタブは名簿なのに自分の弓具を案内した');
  const 管理 = 手順.続き.find((一つ) => 一つ.題 === '編集したいときは管理者モードです');
  assert.ok(管理, '運営に管理者モードの案内が出ない');
  assert.ok(管理.文.includes('オンにすると、保存済みの記録をあとから編集できます。'));
  assert.ok(!管理.文.some((字) => 字.includes('初めてのときは')), '運営に合言葉を作る道を案内した');
  // 履歴・分析は全員の形（全員の記録が見えるので）
  assert.ok(題.includes('過去の記録を見返せます'));
  const 履歴 = 手順.続き.find((一つ) => 一つ.題 === '過去の記録を見返せます');
  assert.ok(履歴.文.includes('保存すると、ここに日付順で並びます。'));
  // 団体の口座の手順と、言い回しの違う管理者モード以外は同じ題が並ぶ
  assert.deepEqual(題, 題たち(手順を作る('group', { 部員数: 6, 記録数: 3 })));
});

test('役の部品の分だけ：メンバーだけの役は個人ID の文だけ、合言葉の要る部品の無い役には管理者モードを出さない', () => {
  const メンバーだけ = 手順を作る('member', { 部員数: 6, 記録数: 3, 部品: ['付ける', 'メンバー'] });
  const 管理 = メンバーだけ.続き.find((一つ) => 一つ.題 === '編集したいときは管理者モードです');
  assert.deepEqual(管理.文, [
    'オンにすると、メンバーの個人IDが見えるようになります（普段は隠してあります）。',
    'オンにするときに管理者の合言葉を聞かれます。',
    '使うときだけオンにして、済んだらオフにするのが安全です。',
  ]);
  assert.ok(!題たち(メンバーだけ).includes('出欠を管理できます'));
  const 出欠の係 = 題たち(手順を作る('member', { 部員数: 6, 記録数: 3, 部品: ['付ける', '出欠', '消す'] }));
  assert.ok(出欠の係.includes('出欠を管理できます'));
  assert.ok(
    !出欠の係.includes('編集したいときは管理者モードです'),
    '合言葉の要る部品が無いのに管理者モードを案内した'
  );
  assert.ok(!出欠の係.includes('メンバーはここで管理します'));
  assert.ok(出欠の係.includes('自分の弓具を残せます'));
});

test('部員（自分）は前と同じ。部員（全員）・見るだけは、履歴と分析を全員の形で案内する', () => {
  assert.deepEqual(
    手順を作る('member', { 部員数: 3, 記録数: 2, 部品: 役の部品('jibun') }),
    手順を作る('member', { 部員数: 3, 記録数: 2 })
  );
  for (const id of ['zenin', 'miru']) {
    const 手順 = 手順を作る('member', { 部員数: 3, 記録数: 0, 部品: 役の部品(id) });
    const 題 = 題たち(手順);
    assert.ok(題.includes('的中率の高い順に並びます'), `${id}：分析の見本が自分だけの形`);
    assert.ok(!題.includes('メンバーはここで管理します') && !題.includes('編集したいときは管理者モードです'));
  }
});

test('見るだけ（記録を付けられない役）：記録を付ける手順を出さず、基本の流れは履歴と分析を見返す（11/19 本人）', () => {
  const 手順 = 手順を作る('member', { 部員数: 3, 記録数: 0, 部品: 役の部品('miru') });
  const 全部 = [...手順.基本, ...手順.続き];
  assert.deepEqual(
    全部.filter((一つ) => 一つ.付ける).map((一つ) => 一つ.題),
    [],
    '見るだけに記録を付ける手順が残っている'
  );
  for (const 題 of [
    'まず射手を並べます',
    '○×は押して入力します',
    'その場で合計を出せます',
    '矢所（当たった場所）も残せます',
  ])
    assert.ok(!全部.some((一つ) => 一つ.題 === 題), `見るだけに「${題}」が出る`);
  const 基本の題 = 手順.基本.map((一つ) => 一つ.題);
  assert.deepEqual(基本の題, [
    'ようこそ',
    '過去の記録を見返せます',
    'たまるとこう並びます',
    '的中の移り変わりが見られます',
    '的中率の高い順に並びます',
  ]);
  const ライブ = 手順.続き.find((一つ) => 一つ.題 === 'ライブは見るだけでも入れます');
  assert.ok(ライブ && ライブ.文[0].includes('閲覧用'), '見るだけにライブを閲覧用で見る手順が無い');
  assert.ok(!ライブ.文.some((字) => 字.includes('記録用')), '見るだけに「記録用」を選べると案内した');
  assert.ok(!手順.分かれ道の文[0].includes('記録は取れます'));
  const 終わり = 手順.続き.at(-1);
  assert.ok(!終わり.文.includes('さっそく記録を始めてみてください。'));
  // 記録を付けられる人は前と同じ（分かれ道の文も）
  const 自分 = 手順を作る('member', { 部員数: 3, 記録数: 0 });
  assert.ok(自分.基本.some((一つ) => 一つ.題 === 'まず射手を並べます'));
  assert.equal(自分.分かれ道の文[0], 'これだけ分かれば、練習の記録は取れます。');
  assert.equal(手順を作る('group').分かれ道の文[0], 'これだけ分かれば、練習の記録は取れます。');
});
