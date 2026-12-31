/**
 * 区分・自分で決める学年の並びを、2 台で同時に変えても、どちらの分も残る（2026-12-31 本人「直して」）。
 * 前は手元の並びを丸ごと送っていて、あとから届いたほうが残り、先に足した区分が消えた（src/narabiNoOkuri.js）
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
const 並 = require('../src/narabiNoOkuri');

const 団体 = 'g1';
const 道 = `groups/${団体}/config`;
const 初めの設定 = {
  promotionCheck: true,
  useTerm: false,
  autoPromotionEnabled: false,
  groupType: 'custom',
  divisions: [
    { id: 'a', name: '一般' },
    { id: 'b', name: '学生' },
  ],
  customGrades: [
    { value: 1, name: '初級' },
    { value: 2, name: '中級' },
  ],
};

const 端末 = async (既存の雲) => {
  const { store, 雲 } = ストアを用意する(既存の雲);
  if (!既存の雲) 雲.置く(道, 'app_settings', JSON.parse(JSON.stringify(初めの設定)));
  store.setState({ activeGroupId: 団体, activeRole: 'group', isHydrated: true, isNetworkOnline: true });
  await store.getState().listenToConfig();
  await 待つ(5);
  return { store, 雲, 店: () => store.getState() };
};
const 雲の設定 = (雲) => 雲.値(道, 'app_settings');
const 区分の名 = (元) => 元.divisions.map((区分) => 区分.name);
const 学年の名 = (元) => 元.customGrades.map((学年) => 学年.name);

/** 2 台目が、1 台目の変更を受け取る前に変える（見張りの知らせを止めた端末） */
const 二台 = async () => {
  const 甲 = await 端末();
  const 乙 = await 端末(甲.雲);
  乙.店().configUnsubscribe();
  乙.store.setState({ configUnsubscribe: null });
  return { 甲, 乙, 雲: 甲.雲 };
};

test('区分：2 台で同時に足す・動かす・消す・名前を直すと、どちらの分も残る', async () => {
  const { 甲, 乙, 雲 } = await 二台();
  assert.equal(甲.店().区分を足す('A チーム'), null);
  await 待つ(5);
  assert.equal(乙.店().区分を足す('B チーム'), null);
  乙.店().区分を動かす('b', -1);
  乙.店().区分の名前を直す('a', '社会人');
  await 待つ(10);
  assert.deepEqual(区分の名(雲の設定(雲)), ['学生', '社会人', 'A チーム', 'B チーム']);
  // 送った端末の手元も、雲の並びになる
  assert.deepEqual(区分の名(乙.店()), ['学生', '社会人', 'A チーム', 'B チーム']);
  甲.店().区分を消す('b');
  await 待つ(5);
  assert.deepEqual(区分の名(雲の設定(雲)), ['社会人', 'A チーム', 'B チーム']);
  for (const 台 of [甲, 乙]) assert.deepEqual(台.店().並びの送り待ち, []);
  // ほかの設定は触らない
  assert.equal(雲の設定(雲).groupType, 'custom');
  assert.equal(雲の設定(雲).autoPromotionEnabled, false);
});

test('学年：2 台で同時に足すと、値が重ならずにどちらも残る', async () => {
  const { 甲, 乙, 雲 } = await 二台();
  assert.equal(甲.店().学年を足す('上級'), null);
  await 待つ(5);
  assert.equal(乙.店().学年を足す('研究'), null);
  乙.店().学年の名前を直す(3, '研究生'); // まだ送り終えていない学年の名前を続けて直す
  await 待つ(10);
  assert.deepEqual(雲の設定(雲).customGrades, [
    { value: 1, name: '初級' },
    { value: 2, name: '中級' },
    { value: 3, name: '上級' },
    { value: 4, name: '研究生' },
  ]);
  乙.店().学年を動かす(4, -1);
  await 待つ(5);
  assert.deepEqual(学年の名(雲の設定(雲)), ['初級', '中級', '研究生', '上級']);
  乙.店().学年を消す(1);
  await 待つ(5);
  assert.deepEqual(学年の名(雲の設定(雲)), ['中級', '研究生', '上級']);
});

test('断る文は今までどおり（空・同じ名前）。端で動かしても何も送らない', async () => {
  const { 店, 雲 } = await 端末();
  assert.equal(店().区分を足す(' '), '区分の名前を入力してください');
  assert.equal(店().区分を足す('一般'), '「一般」はもうあります');
  assert.equal(店().区分の名前を直す('a', '学生'), '「学生」はもうあります');
  assert.equal(店().学年を足す(''), '学年の名前を入力してください');
  assert.equal(店().学年を足す('初級'), '「初級」はもうあります');
  assert.equal(店().学年の名前を直す(1, '中級'), '「中級」はもうあります');
  const 前 = JSON.stringify(雲の設定(雲));
  店().区分を動かす('a', -1);
  店().学年を動かす(2, 1);
  店().区分の名前を直す('a', '一般');
  await 待つ(5);
  assert.equal(JSON.stringify(雲の設定(雲)), 前);
  assert.deepEqual(店().並びの送り待ち, []);
});

test('電波が無いあいだの変更は端末に残り、戻ったら、ほかの端末の変更の上に当たる', async () => {
  const { 甲, 乙, 雲 } = await 二台();
  乙.store.setState({ isNetworkOnline: false });
  乙.店().区分を足す('B チーム');
  乙.店().学年を足す('研究');
  await 待つ(5);
  assert.deepEqual(区分の名(乙.店()), ['一般', '学生', 'B チーム'], '押したらすぐ出る');
  assert.deepEqual(区分の名(雲の設定(雲)), ['一般', '学生']);
  assert.equal(乙.店().並びの送り待ち.length, 2);
  甲.店().区分を足す('A チーム');
  await 待つ(5);
  // 雲の知らせが来ても、まだ送れていない分を重ねて出す（押した結果が消えて見えない）
  await 乙.店().listenToConfig();
  await 待つ(5);
  assert.deepEqual(区分の名(乙.店()), ['一般', '学生', 'A チーム', 'B チーム']);
  乙.store.setState({ isNetworkOnline: true });
  await 乙.店().syncSessions();
  await 待つ(10);
  assert.deepEqual(区分の名(雲の設定(雲)), ['一般', '学生', 'A チーム', 'B チーム']);
  assert.deepEqual(学年の名(雲の設定(雲)), ['初級', '中級', '研究']);
  assert.deepEqual(乙.店().並びの送り待ち, []);
});

test('別の団体へ入っているあいだは送らない。戻ったら送る', async () => {
  const { store, 雲, 店 } = await 端末();
  store.setState({ isNetworkOnline: false });
  店().区分を足す('A チーム');
  store.setState({ activeGroupId: 'g2', isNetworkOnline: true });
  await 店().並びの操作を送る();
  assert.equal(雲.値('groups/g2/config', 'app_settings'), undefined);
  assert.equal(店().並びの送り待ち.length, 1);
  store.setState({ activeGroupId: 団体 });
  await 店().並びの操作を送る();
  assert.deepEqual(区分の名(雲の設定(雲)), ['一般', '学生', 'A チーム']);
});

test('雲に断られたら、送り待ちから外して雲の並びに戻す', async () => {
  const { store, 雲, 店 } = await 端末();
  const 元 = 雲.api.runTransaction;
  雲.api.runTransaction = async () => {
    throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  };
  try {
    店().区分を足す('A チーム');
    await 待つ(10);
  } finally {
    雲.api.runTransaction = 元;
  }
  assert.deepEqual(店().並びの送り待ち, []);
  assert.deepEqual(区分の名(店()), ['一般', '学生']);
  assert.ok(store);
});

test('送り待ちは端末の控えに残る', async () => {
  const { store } = await 端末();
  const 写し = store.persist.getOptions().partialize({
    ...store.getState(),
    並びの送り待ち: [{ 印: 'x', 団体, 欄: 'divisions', 種: '消す', 鍵: 'a' }],
  });
  assert.equal(写し.並びの送り待ち.length, 1);
});

test('まとめて当てる：もう通らない操作は飛ばし、同じ操作を 2 回当てても増えない', () => {
  const 操作たち = [
    { 欄: 'divisions', 種: '足す', 鍵: 'c', 名前: 'A チーム' },
    { 欄: 'divisions', 種: '足す', 鍵: 'c', 名前: 'A チーム' },
    { 欄: 'divisions', 種: '足す', 鍵: 'd', 名前: '一般' }, // ほかの端末が先に足した同じ名前
    { 欄: 'divisions', 種: '動かす', 鍵: '無い', 向き: -1 },
    { 欄: 'divisions', 種: '直す', 鍵: '無い', 名前: '新しい' },
    { 欄: '知らない欄', 種: '足す', 鍵: 'e', 名前: 'x' },
  ];
  const { 変わった } = 並.まとめて当てる(初めの設定, 操作たち);
  assert.deepEqual(Object.keys(変わった), ['divisions']);
  assert.deepEqual(区分の名(変わった), ['一般', '学生', 'A チーム']);
});
