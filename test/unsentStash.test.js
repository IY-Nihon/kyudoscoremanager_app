/**
 * ログアウトしても送れていない記録を残す控え（src/unsentStash.js）の検査。
 *
 *   npm test
 *
 * 2026-10-17、ログインが外れた端末でログアウトし、送れていない部内戦 27 人分が消えた。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const 控 = require('../src/unsentStash');

const 記録 = (id, 送った, 時刻 = 1) => ({
  id,
  syncStatus: 送った ? '同期済み' : '未同期',
  lastModified: 時刻,
});

test('送れていないものだけを団体ごとに残し、送ったものは残さない', () => {
  const 手元 = {
    sessions: [記録('a', false), 記録('b', true)],
    members: [記録('m', false)],
    alumni: [],
    trash: [],
  };
  const 控え = 控.控えに入れる({}, 'G1', 手元);
  assert.deepEqual(
    控え.G1.sessions.map((x) => x.id),
    ['a']
  );
  assert.deepEqual(
    控え.G1.members.map((x) => x.id),
    ['m']
  );
  assert.equal(控.件数(控え.G1), 2);
});

test('送れていないものが無ければ、控えは変えない', () => {
  const 元 = { G9: { sessions: [記録('z', false)] } };
  assert.strictEqual(控.控えに入れる(元, 'G1', { sessions: [記録('b', true)] }), 元);
});

test('同じ団体で入ったら、手元へ戻して未同期のまま送らせ、控えからは外す', () => {
  const 控え = 控.控えに入れる({}, 'G1', { sessions: [記録('a', false, 5)] });
  const { 控え: 後, 手元, 戻した数 } = 控.控えを戻す(控え, 'G1', { sessions: [記録('c', true)] });
  assert.equal(戻した数, 1);
  assert.deepEqual(手元.sessions.map((x) => x.id).sort(), ['a', 'c']);
  assert.equal(手元.sessions.find((x) => x.id === 'a').syncStatus, '未同期');
  assert.equal(後.G1, undefined);
});

test('別の団体で入ったときは戻さない（記録が混ざる）', () => {
  const 控え = 控.控えに入れる({}, 'G1', { sessions: [記録('a', false)] });
  const 結果 = 控.控えを戻す(控え, 'G2', { sessions: [] });
  assert.equal(結果.手元, null);
  assert.equal(控.件数(結果.控え.G1), 1, '控えは残ったまま');
});

test('鍵は団体の見える ID（大文字）と入り方。団体と個人では別の控えになる', () => {
  assert.equal(控.控えの鍵('abc123', 'secret-branch', 'member'), 'ABC123:member');
  assert.equal(控.控えの鍵(null, 'g1', 'group'), 'G1:group');
  assert.equal(控.控えの鍵(null, 'g1'), 'G1:group');
  assert.equal(控.控えの鍵(null, null, 'group'), null);
  assert.notEqual(控.控えの鍵('G1', null, 'group'), 控.控えの鍵('G1', null, 'member'));
});

test('同じ id が手元にもあれば、新しいほうを残す', () => {
  const 控え = 控.控えに入れる({}, 'G1', { sessions: [記録('a', false, 5)] });
  const { 手元 } = 控.控えを戻す(控え, 'G1', { sessions: [Object.assign(記録('a', true, 9), { 印: '雲' })] });
  assert.equal(手元.sessions.length, 1);
  assert.equal(手元.sessions[0].印, '雲');
});

test('個人ログインの鍵は本人ごと（2026-12-04）。本人の分からない呼び方は前の形のまま', () => {
  assert.equal(控.控えの鍵('abc123', 'x', 'member', 'm1'), 'ABC123:member:m1');
  assert.notEqual(控.控えの鍵('abc123', 'x', 'member', 'm1'), 控.控えの鍵('abc123', 'x', 'member', 'm2'));
  assert.equal(控.控えの鍵('abc123', 'x', 'member'), 'ABC123:member');
  assert.equal(控.控えの鍵('abc123', 'x', 'group', 'm1'), 'ABC123:group');
});

test('前の形の個人ログインの控えは、本人の分だけ戻し、ほかの人の分は控えに残す（12/4 の点検）', () => {
  const 控え = {
    'ABC123:member': {
      退避した時刻: 5,
      sessions: [
        { ...記録('a1', false), createdBy: 'A' },
        { ...記録('b1', false), createdBy: 'B' },
        記録('古い', false), // 作った人の印が無い（前の版の記録）
      ],
      members: [{ ...記録('B', false) }, { ...記録('A', false) }],
      alumni: [記録('卒', false)],
      trash: [{ ...記録('t1', false), createdBy: 'B' }],
    },
  };
  const 選ぶ = 控.前の形の控えから本人の分('B');
  const { 控え: 残り, 手元, 戻した数 } = 控.控えを戻す(控え, 'ABC123:member', { sessions: [] }, 選ぶ);
  assert.equal(戻した数, 3);
  assert.deepEqual(
    手元.sessions.map((一つ) => 一つ.id),
    ['b1']
  );
  assert.deepEqual(
    手元.members.map((一つ) => 一つ.id),
    ['B']
  );
  assert.deepEqual(
    手元.trash.map((一つ) => 一つ.id),
    ['t1']
  );
  // A の記録・印の無い記録・卒業生の行は、同じ鍵に残る（A か団体アカウントが入ったときに戻す）
  const 箱 = 残り['ABC123:member'];
  assert.deepEqual(箱.sessions.map((一つ) => 一つ.id).sort(), ['a1', '古い']);
  assert.deepEqual(
    箱.members.map((一つ) => 一つ.id),
    ['A']
  );
  assert.deepEqual(
    箱.alumni.map((一つ) => 一つ.id),
    ['卒']
  );
  assert.equal(箱.退避した時刻, 5);
  // 本人の分が無ければ、何も戻さず控えも変えない
  const 何も = 控.控えを戻す(控え, 'ABC123:member', {}, 控.前の形の控えから本人の分('C'));
  assert.equal(何も.手元, null);
  assert.equal(何も.控え, 控え);
  // 選ぶを渡さなければ、今までどおり全部戻して鍵を消す
  const 全部 = 控.控えを戻す(控え, 'ABC123:member', {});
  assert.equal(全部.戻した数, 7);
  assert.equal(全部.控え['ABC123:member'], undefined);
});

test('直した項目の控えも、送れていないものの分だけ一緒に残し、戻すときに戻す（12/12）', () => {
  const 状態 = {
    sessions: [記録('a', false, 5), 記録('b', true)],
    members: [記録('m', false, 5)],
    直した項目の控え: { a: { 項目: ['title'], 回: '1-1' }, b: { 項目: ['date'], 回: '2-1' } },
    直したメンバーの項目: { m: { 項目: ['grade'], 回: '3-1' } },
  };
  const 控え = 控.控えに入れる({}, 'G1', 状態);
  assert.deepEqual(
    控え.G1.直した項目の控え,
    { a: { 項目: ['title'], 回: '1-1' } },
    '送れていない記録の分だけ'
  );
  assert.deepEqual(控え.G1.直したメンバーの項目, { m: { 項目: ['grade'], 回: '3-1' } });
  const { 手元 } = 控.控えを戻す(控え, 'G1', { sessions: [], members: [], 直した項目の控え: {} });
  assert.deepEqual(手元.直した項目の控え, { a: { 項目: ['title'], 回: '1-1' } });
  assert.deepEqual(手元.直したメンバーの項目, { m: { 項目: ['grade'], 回: '3-1' } });
});

test('手元のほうが新しくて控えの中身を捨てたものは、直した項目の控えも戻さない（12/12）', () => {
  const 控え = 控.控えに入れる({}, 'G1', {
    sessions: [記録('a', false, 5)],
    直した項目の控え: { a: { 項目: ['title'], 回: '1-1' } },
  });
  const { 手元 } = 控.控えを戻す(控え, 'G1', { sessions: [記録('a', true, 9)] });
  assert.equal(手元.sessions[0].syncStatus, '同期済み', '手元の新しいほうが残る');
  assert.equal(手元.直した項目の控え, undefined, '捨てた中身の控えは戻さない');
});

test('選んで戻すときは、戻さなかったものの直した項目の控えを控えに残す（12/12）', () => {
  const 控え = 控.控えに入れる({}, 'G1:member', {
    members: [記録('m1', false, 5), 記録('m2', false, 5)],
    直したメンバーの項目: {
      m1: { 項目: ['equipments'], 回: '1-1' },
      m2: { 項目: ['equipments'], 回: '2-1' },
    },
  });
  const { 控え: 後, 手元 } = 控.控えを戻す(
    控え,
    'G1:member',
    { members: [] },
    控.前の形の控えから本人の分('m1')
  );
  assert.deepEqual(Object.keys(手元.直したメンバーの項目), ['m1']);
  assert.deepEqual(Object.keys(後['G1:member'].直したメンバーの項目), ['m2']);
});

test('控えを合わせる：このタブで変えた鍵は手元、変えていない鍵は置き場。両方で変えたら重ねる', () => {
  const { 控えを合わせる } = require('../src/unsentStash');
  const 箱 = (...ids) => ({ 退避した時刻: 1, sessions: ids.map((id) => ({ id, lastModified: 1 })) });
  const ids = (出, 鍵) => ((出[鍵] || {}).sessions || []).map((一つ) => 一つ.id);
  // ほかのタブが足した・消した分
  assert.deepEqual(ids(控えを合わせる({}, {}, { a: 箱('1') }), 'a'), ['1']);
  assert.deepEqual(控えを合わせる({ a: 箱('1') }, { a: 箱('1') }, {}), {});
  // このタブが足した・消した分
  assert.deepEqual(ids(控えを合わせる({}, { a: 箱('1') }, {}), 'a'), ['1']);
  assert.deepEqual(控えを合わせる({ a: 箱('1') }, {}, { a: 箱('1') }), {});
  // 両方
  assert.deepEqual(ids(控えを合わせる({}, { a: 箱('1') }, { a: 箱('2') }), 'a').sort(), ['1', '2']);
  // このタブで戻して消したあいだに、ほかのタブが足していたら、足した分ごと残す（同じ id は次に戻すとき新しいほうになる）
  assert.deepEqual(ids(控えを合わせる({ a: 箱('1') }, {}, { a: 箱('1', '2') }), 'a'), ['1', '2']);
});
