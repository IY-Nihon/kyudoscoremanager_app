/**
 * 運営者から、1 つの団体だけへのお知らせ（団体の文書の notice。12/25 本人「その団体だけにお知らせを出す」）。
 *
 *   npm test
 *
 * 見たいこと：
 *   ・団体の文書の見張りが受けて、消えたら消える。ログアウトした・別の団体に入った端末に、前の団体への文が残らない
 *   ・団体でログインしている人だけに出す分は、個人で入った人に出さない
 *   ・終わりを過ぎたもの・形の違うものは出さない
 * 出し方（5 秒さわらずに待つ・✕ で閉じる）は、全部の団体への帯と同じ（test/shirase.test.js）
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 検査の合言葉 } = require('./helpers/storeHarness');
const { 団体だけの帯 } = require('../src/shirase');

const 今 = new Date(2026, 11, 25, 15, 0).getTime();
const 文 = '記録の保存に失敗が続いています。電波のよい所で、アプリを開き直してください。';
const お知らせ = { id: 'a', text: 文, to: 'all', at: 今 - 1000, until: 今 + 1000 };

test('帯の形にする。終わりを過ぎたら出さない。終わりが無ければ、消すまで', () => {
  const 出る = { id: 'a', 文, 種: 'お知らせ', だれから: '弓道部的中ノートの運営者から、この団体へ' };
  assert.deepEqual(団体だけの帯(お知らせ, 'member', 今), 出る);
  assert.equal(団体だけの帯(お知らせ, 'member', 今 + 1000), null);
  assert.deepEqual(団体だけの帯({ ...お知らせ, until: null }, 'member', 今 + 1e12), 出る);
});

test('団体でログインしている人だけに出す分は、個人で入った人には出さない。知らない宛てなら、広く出さない', () => {
  for (const to of ['group', 'だれか', undefined]) {
    assert.equal(団体だけの帯({ ...お知らせ, to }, 'member', 今), null, String(to));
    assert.equal(団体だけの帯({ ...お知らせ, to }, 'group', 今).id, 'a', String(to));
  }
});

test('無い・形が違うなら出さない', () => {
  for (const 値 of [null, undefined, 'x', [], {}, { ...お知らせ, id: 1 }, { ...お知らせ, text: '' }])
    assert.equal(団体だけの帯(値, 'group', 今), null, JSON.stringify(値));
});

test('団体の文書の見張りが受ける。消えたら消える。ログアウトしても、別の団体に入っても、持ち越さない', async () => {
  const { store, 雲 } = ストアを用意する();
  const 店 = () => store.getState();
  store.setState({ activeGroupId: '100001', activeRole: 'group', isHydrated: true });
  雲.置く('groups', '100001', { groupName: '見本高校', liveSecret: 検査の合言葉, notice: お知らせ });
  await 店().listenToConfig();
  assert.deepEqual(店().団体のお知らせ, お知らせ);

  const { api } = 雲;
  const 書く = (欄) => api.setDoc(api.doc({}, 'groups', '100001'), 欄, { merge: true });
  await 書く({ notice: api.deleteField() });
  assert.equal(店().団体のお知らせ, null);

  await 書く({ notice: お知らせ });
  assert.deepEqual(店().団体のお知らせ, お知らせ);
  店().setAuth(null, null, null, null);
  assert.equal(店().団体のお知らせ, null, 'ログアウトしたのに残った');

  store.setState({ activeGroupId: '100001', 団体のお知らせ: お知らせ });
  店().setAuth('100002', 'group', null, 'b@example.jp', '100002');
  assert.equal(店().activeGroupId, '100002');
  assert.equal(店().団体のお知らせ, null, '別の団体に持ち越した');
});
