// 店の、部員の役（src/storeYaku.js）と紹介への掲載の許可（src/storeListing.js）の書き込み（2027-01-01）。
// 画面の流れは e2e（yaku・listingConsent）が見るので、ここでは手元と雲の中身・断る場面・送れないときだけを見る
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');

const 団体 = '100001';
const 設定の道 = `groups/${団体}/config`;

async function 用意(状態 = {}) {
  const 台 = ストアを用意する();
  await 待つ(5); // 起動の読み込みが済むまで（済むと管理者モードは切れる）
  台.store.setState({
    activeGroupId: 団体,
    activeRole: 'group',
    isAdminMode: true,
    isNetworkOnline: true,
    役の設定: { 役: {}, 割り当て: {} },
    ...状態,
  });
  return { ...台, 今: () => 台.store.getState(), 雲の: (id) => 台.雲.値(設定の道, id) || {} };
}
/** 見込みの誤りを画面に流さない */
async function 黙って(する) {
  const 元 = console.error;
  console.error = () => {};
  try {
    return await する();
  } finally {
    console.error = 元;
  }
}

test('役を作って割り当て、消すと、手元と雲の両方で割り当ても外れる（ほかの役は残る）', async () => {
  const { 今, 雲の } = await 用意();
  const { id } = 今().役を置く({ 名: ' 記録係 ', 部品: ['直す'] });
  const { id: 別 } = 今().役を置く({ 名: '会計', 部品: [] });
  assert.ok(id && 別 && id !== 別);
  今().役を割り当てる('m1', id);
  今().役を割り当てる('m2', 別);
  await 待つ();
  assert.equal(今().役の設定.役[id].名, '記録係', '前後の空きは取る');
  assert.ok(今().役の設定.役[id].部品.includes('全員を見る'), '直すには見る力も要る');
  assert.equal(雲の('roles').割り当て.m1, id);

  assert.deepEqual(今().役を消す(id), {});
  await 待つ();
  for (const 中 of [今().役の設定, 雲の('roles')]) {
    assert.equal(id in 中.役, false);
    assert.deepEqual(中.割り当て, { m2: 別 });
    assert.equal(中.役[別].名, '会計');
  }
});

test('部員（自分）を割り当てると、割り当ての行ごと消える。無い役は断る', async () => {
  const { 今, 雲の } = await 用意();
  今().役を割り当てる('m1', 'zenin');
  await 待つ();
  assert.equal(雲の('roles').割り当て.m1, 'zenin');
  今().役を割り当てる('m1', 'jibun');
  await 待つ();
  assert.deepEqual(今().役の設定.割り当て, {});
  assert.deepEqual(雲の('roles').割り当て, {});
  assert.match(今().役を割り当てる('m1', 'nai').誤り, /その役はありません/);
});

test('役を決められない人・最初からある役・同じ名前は断り、雲へ何も送らない', async () => {
  for (const 状態 of [{ isAdminMode: false }, { activeRole: 'member' }, { activeGroupId: null }]) {
    const { 今, 雲 } = await 用意(状態);
    const 前 = 雲.記録.length;
    assert.ok(今().役を置く({ 名: '記録係', 部品: [] }).誤り);
    assert.ok(今().役を消す('x').誤り);
    assert.ok(今().役を割り当てる('m1', 'zenin').誤り);
    assert.equal(雲.記録.length, 前);
  }
  const { 今, 雲 } = await 用意();
  const 前 = 雲.記録.length;
  assert.match(今().役を消す('unei').誤り, /最初からある役/);
  assert.ok(今().役を置く({ 名: '運営', 部品: [] }).誤り);
  assert.equal(雲.記録.length, 前);
});

test('雲に断られたら（管理者の印が切れた）、知らせて管理者モードを切る', async () => {
  const { 今, 雲, 知らせ } = await 用意();
  雲.状態.断る = () => true;
  await 黙って(async () => {
    今().役を置く({ 名: '記録係', 部品: [] });
    await 待つ(5);
  });
  assert.equal(今().isAdminMode, false);
  assert.ok(知らせ.length >= 1);
});

const 答え = { 載せ方: '団体名', 載せる名前: ' 弓道部 ', ホームページ: true, 他校への案内: false };

test('掲載の答えは雲に残り、手元にも同じ中身。別の団体に入り直したら無いものとして扱う', async () => {
  const { 今, 雲の, store } = await 用意();
  assert.deepEqual(await 今().掲載の許可を答える(答え), {});
  assert.equal(雲の('listing').載せる名前, '弓道部');
  assert.equal(雲の('listing').ホームページ, true);
  assert.equal('団体ID' in 雲の('listing'), false, '手元だけの印は雲へ送らない');
  assert.equal(今().いまの掲載の許可().載せ方, '団体名');
  store.setState({ activeGroupId: '100002' });
  assert.equal(今().いまの掲載の許可(), null);
});

test('掲載の答え：個人ログイン・圏外・欠けた答えは断る。送れなければ、手元も答えていないまま', async () => {
  for (const [状態, 出す答え, 文] of [
    [{ activeRole: 'member' }, 答え, /団体ログイン/],
    [{ isNetworkOnline: false }, 答え, /電波/],
    [{}, { ...答え, 載せる名前: ' ' }, /名前/],
  ])
    assert.match((await (await 用意(状態)).今().掲載の許可を答える(出す答え)).誤り, 文);
  const { 今, 雲 } = await 用意();
  雲.状態.断る = () => true;
  assert.match((await 黙って(() => 今().掲載の許可を答える(答え))).誤り, /保存できませんでした/);
  assert.equal(今().いまの掲載の許可(), null);
});

test('札：10 件たまった団体に出す。別の端末で答えていれば出さない。この起動ではもう一度出さない', async () => {
  const 記録たち = Array.from({ length: 12 }, (_, 番) => ({
    id: `s${番}`,
    date: Date.now() - (60 - 番) * 86400000,
    archers: [{ id: 'a', name: '甲', marks: ['○'] }],
  }));
  const 一 = await 用意({ sessions: 記録たち });
  assert.equal(await 一.今().掲載の札を出すか確かめる(), true);
  assert.equal(一.雲の('listing').聞いた回数, 1);
  assert.equal(await 一.今().掲載の札を出すか確かめる(), false, '同じ起動で 2 度目');

  const 二 = await 用意({ sessions: 記録たち });
  二.雲.置く(設定の道, 'listing', { 載せ方: '載せない', 答えた日時: Date.now() });
  assert.equal(await 二.今().掲載の札を出すか確かめる(), false, '別の端末で答えた');
  const 三 = await 用意({ sessions: 記録たち });
  assert.equal(await 三.今().掲載の札を出すか確かめる({ 止める: true }), false, '案内の途中など');
  const 四 = await 用意({ sessions: 記録たち.slice(0, 2) });
  assert.equal(await 四.今().掲載の札を出すか確かめる(), false, '記録が少ない');
});
