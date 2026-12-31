/**
 * 名簿（メンバー・卒業生・弓具）の検査。
 *
 *   npm test
 *
 * 記録側で直した「通信できないときに手元の操作がクラウドへ届かない」問題が、
 * 名簿側にも同じ形で残っていないかを確かめる。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');

const 団体 = '100001';
const 名簿の道 = `groups/${団体}/members`;
const 逆引きの道 = `groups/${団体}/member_lookup`;

const 部員 = (o) =>
  Object.assign(
    {
      id: 'mem-1',
      name: '部員1',
      gender: '男性',
      grade: 1,
      personalId: '1011',
      equipments: [],
      lastModified: 1000,
      syncStatus: '同期済み',
    },
    o
  );

async function 用意(既存の雲) {
  const { store, 雲, 知らせ } = ストアを用意する(既存の雲);
  await 待つ(30); // 起動時の自動処理を先に済ませる
  store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    members: [],
    alumni: [],
    sessions: [],
    trash: [],
    permanentlyDeleted: {},
    lastSyncTime: null,
  });
  return { store, 雲, 知らせ };
}

const 名簿 = (store) => store.getState().members;
const 一人 = (store, id = 'mem-1') => 名簿(store).find((m) => m.id === id);

// ──────────────────────────────────────────────────────────────
test('追加：メンバーを足すとクラウドへ届く', async () => {
  const { store, 雲 } = await 用意();
  store.getState().addMember('新入部員', '女性', 1);
  await 待つ(50);

  const 手元 = 名簿(store);
  assert.equal(手元.length, 1);
  assert.equal(手元[0].name, '新入部員');
  assert.equal(雲.中身(名簿の道).length, 1, 'クラウドにも1件');
  // 個人ID は名簿の文書に置かず、逆引き表に振る（部員の端末からほかの人の ID が見えないように。2026-11-04）
  assert.ok(!('personalId' in 手元[0]), '名簿に個人ID を置いた');
  assert.ok(!('personalId' in 雲.値(名簿の道, 手元[0].id)), '雲の名簿に個人ID を置いた');
  const 振った = store.getState().個人IDの表[手元[0].id];
  assert.match(振った, /^[A-HJKMNP-Z2-9]{6}$/, '個人ID が大文字と数字の 6 字で振られる');
  assert.equal(
    雲.値(名簿の道.replace(/members$/, 'member_lookup'), 振った).memberId,
    手元[0].id,
    '逆引き表に載る'
  );
});

test('追加：団体ログインか、メンバーを管理できる役でなければ足せない', async () => {
  const { store, 知らせ, 雲 } = await 用意();
  store.setState({ activeRole: 'member' });
  store.getState().addMember('部員', '男性', 1);
  await 待つ(30);

  assert.equal(名簿(store).length, 0, '手元に増えていない');
  assert.equal(雲.中身(名簿の道).length, 0, 'クラウドにも増えていない');
  assert.ok(
    知らせ.some((x) => x.includes('メンバーを管理できる役')),
    '理由が案内される'
  );
});

test('追加：通信できなくても手元には残り、送り直しで届く', async () => {
  const { store, 雲 } = await 用意();
  雲.状態.オフライン = true;
  store.getState().addMember('圏外で追加', '男性', 2);
  await 待つ(50);

  assert.equal(名簿(store).length, 1, '手元には出る');
  assert.equal(一人(store, 名簿(store)[0].id).syncStatus, '未同期');

  雲.状態.オフライン = false;
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(名簿(store)[0].syncStatus, '同期済み', '送り直しで届く');
});

// ──────────────────────────────────────────────────────────────
test('編集：名前を変えるとクラウドへ届く', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  store.getState().updateMember('mem-1', { name: '改名後' });
  await 待つ(400); // 300ms の待ち合わせを通す

  assert.equal(一人(store).name, '改名後');
  assert.equal(雲.値(名簿の道, 'mem-1').name, '改名後');
});

test('編集：期を使わない団体で直しても、クラウドへ届く（期が undefined になって断られていた）', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員({ termKi: 52 }));
  store.setState({ members: [部員({ termKi: 52 })], useTerm: false });

  // メンバーの画面は、期を使わない団体では termKi: undefined を付けて送る
  store.getState().updateMember('mem-1', { name: '改名後', gender: '男性', grade: 2, termKi: undefined });
  await 待つ(400);

  assert.equal(雲.値(名簿の道, 'mem-1').name, '改名後', 'クラウドへ届く');
  assert.equal(一人(store).syncStatus, '同期済み');
  assert.equal(一人(store).termKi, 52, '期は前のまま');
});

test('編集：通信できないときは未同期のまま残り、送り直しで届く', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  雲.状態.オフライン = true;
  store.getState().updateMember('mem-1', { name: '圏外で改名' });
  await 待つ(400);
  assert.equal(一人(store).name, '圏外で改名');
  assert.equal(一人(store).syncStatus, '未同期');

  雲.状態.オフライン = false;
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(雲.値(名簿の道, 'mem-1').name, '圏外で改名', 'クラウドへ届く');
});

// ──────────────────────────────────────────────────────────────
test('削除：メンバーを消すとクラウドからも消える', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  store.getState().deleteMember('mem-1');
  await 待つ(50);

  assert.equal(名簿(store).length, 0, '手元から消える');
  assert.equal(雲.値(名簿の道, 'mem-1'), undefined, 'クラウドからも消える');
});

test('削除：逆引き表からも消えて、その個人IDでは入れなくなる', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  雲.置く(逆引きの道, '1011', { memberId: 'mem-1', updatedAt: 1 });
  store.setState({ members: [部員()] });

  store.getState().deleteMember('mem-1');
  await 待つ(80);

  assert.equal(雲.中身(逆引きの道).length, 0, '逆引き表からも消える');
});

test('削除：圏外で消しても、通信が戻れば削除が届く', async () => {
  // 圏外のときは Firestore が手元に貯めて後で送るので、これは通る
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  雲.状態.オフライン = true;
  store.getState().deleteMember('mem-1');
  await 待つ(50);
  assert.equal(名簿(store).length, 0, '手元からは消えている');

  雲.状態.オフライン = false;
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(名簿(store).length, 0, '戻ってこない');
});

test('削除：送信が失われても、次の受信で復活しない', async () => {
  // 送信が失われる場面（複数タブで貯め置きが効かない・タブを閉じた等）でも
  // 消したままにする。記録側の permanentlyDeleted と同じ考え方で、
  // 消したことを控えに残し、クラウドから消えるまで消し直す。
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  雲.状態.失敗させる = true; // 送信が届かないまま失われる
  store.getState().deleteMember('mem-1');
  await 待つ(50);
  assert.equal(名簿(store).length, 0, '手元からは消えている');
  assert.ok(雲.値(名簿の道, 'mem-1'), 'クラウドには残ったまま');
  assert.ok(store.getState().deletedMembers['mem-1'], '消したことを覚えている');

  雲.状態.失敗させる = false;
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(80);

  assert.equal(名簿(store).length, 0, '復活しない');
  assert.equal(雲.値(名簿の道, 'mem-1'), undefined, 'クラウドからも消し直される');
});

test('削除：クラウドから消えたら控えを手放す（際限なく増えない）', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  store.getState().deleteMember('mem-1');
  await 待つ(50);
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(80);

  assert.deepEqual(store.getState().deletedMembers, {}, '控えが空になる');
});

test('削除：見張りが受け取っても、消したメンバーは戻さない', async () => {
  const { store, 雲 } = await 用意();
  雲.置く(名簿の道, 'mem-1', 部員());
  store.setState({ members: [部員()] });

  雲.状態.失敗させる = true;
  store.getState().deleteMember('mem-1');
  await 待つ(50);
  雲.状態.失敗させる = false;

  await store.getState().listenToMembers();
  await 待つ(80);

  assert.equal(名簿(store).length, 0, '見張り経由でも戻らない');
});

// ──────────────────────────────────────────────────────────────
test('弓具：消すとクラウドへ届く', async () => {
  const { store, 雲 } = await 用意();
  const 弓具 = [
    { id: 'eq-1', weight: 15, date: 1000 },
    { id: 'eq-2', weight: 17, date: 2000 },
  ];
  雲.置く(名簿の道, 'mem-1', 部員({ equipments: 弓具 }));
  store.setState({ members: [部員({ equipments: 弓具 })] });

  store.getState().deleteEquipment('mem-1', 'eq-1');
  await 待つ(80);

  assert.deepEqual(
    一人(store).equipments.map((e) => e.id),
    ['eq-2'],
    '手元から消える'
  );
  assert.deepEqual(
    雲.値(名簿の道, 'mem-1').equipments.map((e) => e.id),
    ['eq-2'],
    'クラウドからも消える'
  );
});

test('弓具：通信できないときは未同期のまま残り、送り直しで届く', async () => {
  const { store, 雲 } = await 用意();
  const 弓具 = [{ id: 'eq-1', weight: 15, date: 1000 }];
  雲.置く(名簿の道, 'mem-1', 部員({ equipments: 弓具 }));
  store.setState({ members: [部員({ equipments: 弓具 })] });

  雲.状態.オフライン = true;
  store.getState().deleteEquipment('mem-1', 'eq-1');
  await 待つ(80);
  assert.equal(一人(store).equipments.length, 0, '手元からは消える');
  assert.equal(一人(store).syncStatus, '未同期');

  雲.状態.オフライン = false;
  await store.getState().syncSessions();
  await 待つ(50);
  assert.equal(雲.値(名簿の道, 'mem-1').equipments.length, 0, 'クラウドへ届く');
});

// ──────────────────────────────────────────────────────────────
test('受信：クラウドで消えたメンバーは手元からも消える', async () => {
  const { store } = await 用意();
  store.setState({ members: [部員()] });
  // クラウドには居ない状態で全件取得する
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(名簿(store).length, 0);
});

test('受信：送信前のメンバーは、クラウドに無くても消さない', async () => {
  const { store } = await 用意();
  store.setState({ members: [部員({ id: 'mem-9', syncStatus: '未同期' })] });
  await store.getState().fetchAndOverwriteFromCloud();
  await 待つ(50);
  assert.equal(名簿(store).length, 1, 'まだ送っていないので残る');
});

test('まとめて足す：1 回の一括で全員が雲へ届き、全員に別の個人ID が付く（2026-12-29 名簿の貼り付け）', async () => {
  const { store, 雲 } = await 用意();
  const 数 = store.getState().メンバーをまとめて足す([
    { 名前: ' 山田 太郎 ', 性別: '男子', 学年: 1 },
    { 名前: '佐藤 花子', 性別: '女子', 学年: 2 },
    { 名前: '林 蓮', 性別: '未設定', 学年: 0 },
    { 名前: '  ', 性別: '未設定', 学年: 1 },
  ]);
  assert.equal(数, 3, '名前の無い人は足さない');
  await 待つ(80);
  assert.deepEqual(
    名簿(store).map((人) => [人.name, 人.grade, 人.gender, 人.syncStatus]),
    [
      ['山田 太郎', 1, '男子', '同期済み'],
      ['佐藤 花子', 2, '女子', '同期済み'],
      ['林 蓮', 0, '未設定', '同期済み'],
    ]
  );
  assert.equal(雲.中身(名簿の道).length, 3);
  const 持ち主 = 雲.中身(逆引きの道).map((番号) => 雲.値(逆引きの道, 番号).memberId);
  assert.deepEqual(
    持ち主.sort(),
    名簿(store)
      .map((人) => 人.id)
      .sort()
  );
});

test('まとめて足す：メンバーを管理できない個人ログインでは足せない', async () => {
  const { store } = await 用意();
  store.setState({ activeRole: 'member', myMemberId: 'mem-1' });
  assert.equal(store.getState().メンバーをまとめて足す([{ 名前: '山田 太郎', 性別: '男子', 学年: 1 }]), 0);
  assert.equal(名簿(store).length, 0);
});

test('まとめて足す：200 人でも全員が雲へ届き、個人ID が重ならない', async () => {
  const { store, 雲 } = await 用意();
  const 人たち = Array.from({ length: 200 }, (_, 番) => ({ 名前: `部員 ${番}`, 性別: '未設定', 学年: 1 }));
  assert.equal(store.getState().メンバーをまとめて足す(人たち), 200);
  await 待つ(300);
  assert.equal(雲.中身(名簿の道).length, 200);
  const 番号たち = 雲.中身(逆引きの道);
  assert.equal(new Set(番号たち.map((番号) => 雲.値(逆引きの道, 番号).memberId)).size, 200);
  assert.ok(名簿(store).every((人) => 人.syncStatus === '同期済み'));
});

test('まとめて足す：電波が無いときに登録しても消えず、戻ってからの同期で全員が届く', async () => {
  const { store, 雲 } = await 用意();
  雲.状態.オフライン = true;
  store.setState({ isNetworkOnline: false });
  store.getState().メンバーをまとめて足す([
    { 名前: '山田 太郎', 性別: '男子', 学年: 1 },
    { 名前: '佐藤 花子', 性別: '女子', 学年: 2 },
  ]);
  await 待つ(50);
  assert.equal(名簿(store).length, 2, '手元に残る');
  assert.ok(名簿(store).every((人) => 人.syncStatus === '未同期'));
  雲.状態.オフライン = false;
  store.setState({ isNetworkOnline: true });
  await store.getState().syncSessions();
  await 待つ(150);
  assert.equal(雲.中身(名簿の道).length, 2);
  assert.equal(名簿(store).length, 2, '2 重に入らない');
  // 個人ID は、同期の 0.5 秒あとに付く（storeSync の ensurePersonalIds）
  await 待つ(700);
  assert.equal(雲.中身(逆引きの道).length, 2, '個人ID も付く');
});

test('まとめて足す：合言葉を入れていない運営の役の人は、名簿と個人ID の行を 1 人ずつ同じ一括で書く', async () => {
  const { store, 雲 } = await 用意();
  const 役 = require('../src/yaku');
  store.setState({ activeRole: 'member', myMemberId: 'mem-x' });
  const 元 = 役.できるか;
  役.できるか = (状態, 事) =>
    事 === 'メンバーを管理する' ? true : 事 === '個人IDを見る' ? false : 元(状態, 事);
  try {
    assert.equal(
      store.getState().メンバーをまとめて足す([
        { 名前: '山田 太郎', 性別: '男子', 学年: 1 },
        { 名前: '佐藤 花子', 性別: '女子', 学年: 2 },
      ]),
      2
    );
    await 待つ(80);
  } finally {
    役.できるか = 元;
  }
  assert.equal(雲.中身(名簿の道).length, 2);
  assert.equal(雲.中身(逆引きの道).length, 2);
});

// 合言葉を入れていない運営の役の人は、名簿に足すのと同じ一括でだけ個人ID の行を作れる（決まり）。足したときに届かず、
// あとで送り直すと名簿だけが届き、その人は団体の端末が開くまで個人ID で入れなかった（2027-01-01）
async function 合言葉の無い運営(手) {
  const { store, 雲 } = await 用意();
  const 役 = require('../src/yaku');
  store.setState({ activeRole: 'member', myMemberId: 'mem-x' });
  const 元 = 役.できるか;
  役.できるか = (状態, 事) =>
    事 === 'メンバーを管理する' ? true : 事 === '個人IDを見る' ? false : 元(状態, 事);
  try {
    await 手(store, 雲);
  } finally {
    役.できるか = 元;
  }
}

test('合言葉を入れていない運営の役の人：足した人を同期で送り直すときも、個人ID の行を一緒に書く', () =>
  合言葉の無い運営(async (store, 雲) => {
    雲.状態.失敗させる = true;
    store.getState().addMember('山田 太郎', '男子', 1);
    store.getState().addMember('佐藤 花子', '女子', 2);
    await 待つ(50);
    assert.equal(雲.中身(名簿の道).length, 0);
    雲.状態.失敗させる = false;
    await store.getState().syncSessions();
    await 待つ(150);
    assert.equal(雲.中身(名簿の道).length, 2);
    assert.equal(雲.中身(逆引きの道).length, 2, '個人ID が付いていない');
    assert.ok(名簿(store).every((人) => 人.syncStatus === '同期済み'));
    await store.getState().syncSessions();
    await 待つ(150);
    assert.equal(雲.中身(逆引きの道).length, 2, '2 つ目の個人ID を作っている');
  }));

test('合言葉を入れていない運営の役の人：もう雲にいる人は、決まりに断られたら名簿だけを送る', () =>
  合言葉の無い運営(async (store) => {
    const { 行と一緒に足す } = require('../src/storeMembers');
    const { Firestore } = require('../src/kumo');
    const 元の一括 = Firestore.writeBatch;
    const 元の一つ = Firestore.setDoc;
    const 一つずつ = [];
    const 転ぶ一括 = (誤り) => () => ({
      set: () => {},
      update: () => {},
      delete: () => {},
      commit: () => Promise.reject(誤り),
    });
    Firestore.writeBatch = 転ぶ一括(Object.assign(new Error('断られた'), { code: 'permission-denied' }));
    Firestore.setDoc = async (道, 中身) => void 一つずつ.push(中身.name);
    try {
      await 行と一緒に足す(store.getState, { id: 'm9', name: '高木', syncStatus: '未同期' });
      assert.deepEqual(一つずつ, ['高木']);
      Firestore.writeBatch = 転ぶ一括(new Error('通信'));
      await assert.rejects(行と一緒に足す(store.getState, { id: 'm9', name: '高木' }), /通信/);
      assert.equal(一つずつ.length, 1, '通信の失敗では、名簿だけを送らない');
    } finally {
      Firestore.writeBatch = 元の一括;
      Firestore.setDoc = 元の一つ;
    }
  }));
