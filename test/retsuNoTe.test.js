/**
 * 記録表の列を直す計算（src/retsuNoTe.js）。記録画面と履歴の両方で使うので、ここで確かめる（2027-01-02）
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const 列 = require('../src/retsuNoTe');
const { 立の鍵を掛け替える } = require('../src/tachiNoKagi');

/** 渡した列を書き換えていないか（店の中の物を直に書き換えると、画面が描き直されない） */
const 凍らせる = (物) => {
  if (物 && typeof 物 === 'object') Object.values(Object.freeze(物)).forEach(凍らせる);
  return 物;
};
const 射手 = (足す = {}) =>
  凍らせる({ id: 'a', memberId: 'm1', name: '甲', bowWeight: '14', marks: ['○', '×', '', '○'], ...足す });

test('印は 空 → ○ → × → 空 と回る。ほかの射は触らない', () => {
  let 今 = 射手({ marks: ['', '○'] });
  const 出た = [];
  for (let i = 0; i < 4; i++) {
    今 = 凍らせる(列.印を進めた列(今, 0));
    出た.push(今.marks.join('|'));
  }
  assert.deepEqual(出た, ['○|○', '×|○', '|○', '○|○']);
  assert.equal(列.印を進めた列(射手({ marks: [null] }), 0).marks[0], '○', '空が null でも ○ から');
});

test('人を当てると、その人の弓具の履歴でいちばん新しい弓力が入る。前の人の弓力は残らない', () => {
  const 乙 = 凍らせる({
    id: 'm2',
    name: '乙',
    gender: '女子',
    grade: 2,
    equipments: [
      { date: 30, memo: '弦だけ替えた' },
      { date: 10, weight: '9' },
      { date: 20, weight: '11' },
    ],
  });
  const 直した = 列.部員を当てた列(射手({ isGuest: true }), 乙);
  assert.deepEqual(
    [直した.memberId, 直した.name, 直した.gender, 直した.grade, 直した.isGuest, 直した.bowWeight],
    ['m2', '乙', '女子', 2, false, '11']
  );
  assert.deepEqual(直した.marks, ['○', '×', '', '○']);
  assert.equal(列.部員を当てた列(射手(), { id: 'm3', name: '丙' }).bowWeight, '');
  assert.equal(列.今の弓力(null), undefined);
});

test('名簿に無い人の名前にすると、メンバーの控えも弓力も外れる。空の名前は、だれもいない列', () => {
  const 客 = 列.名前だけの列(射手(), 'お客さん');
  assert.deepEqual(
    [客.name, 客.isGuest, 客.memberId, 客.bowWeight, 客.grade],
    ['お客さん', true, undefined, '', 0]
  );
  assert.deepEqual([列.名前だけの列(射手(), '').name, 列.名前だけの列(射手(), '').isGuest], ['', false]);
});

test('途中交代：入れる・名前だけの人に替える・外す', () => {
  const 入れた = 凍らせる(列.交代を書いた列(射手(), 2, '乙', 'm2'));
  assert.deepEqual([入れた.substitutions, 入れた.substitutionIds], [{ 2: '乙' }, { 2: 'm2' }]);
  const 客に = 凍らせる(列.交代を書いた列(入れた, 2, '客', undefined));
  assert.deepEqual([客に.substitutions, 客に.substitutionIds], [{ 2: '客' }, {}], '前の人の id を残さない');
  assert.deepEqual(列.交代を書いた列(客に, 2, '').substitutions, {});
  assert.ok(!('substitutionIds' in 列.交代を書いた列(射手(), 2, '')), '外すだけで空の控えを足さない');
});

test('射数を減らすと、切り捨てた射の○×・矢所・途中交代も落ちる。増やすと空が足される', () => {
  const 元 = 射手({
    substitutions: { 1: '乙', 3: '丙' },
    substitutionIds: { 1: 'm2', 3: 'm3' },
    arrowLocations: [null, { x: 1 }, null, { x: 2 }],
  });
  const 減 = 列.射数を合わせた列(元, 2);
  assert.deepEqual(減.marks, ['○', '×']);
  assert.deepEqual([減.substitutions, 減.substitutionIds], [{ 1: '乙' }, { 1: 'm2' }]);
  assert.deepEqual(減.arrowLocations, [null, { x: 1 }]);
  const 増 = 列.射数を合わせた列(元, 6);
  assert.deepEqual(増.marks, ['○', '×', '', '○', '', '']);
  assert.equal(増.substitutions, 元.substitutions, '落とす物が無ければ元のまま');
  assert.deepEqual(列.射数を合わせた列({ id: 'x' }, 2).marks, ['', '']);
});

test('射数を減らすと○×が消えるか：消える射に○×があるときだけ', () => {
  const 表 = [射手({ marks: ['○', '', '', ''] }), { isSeparator: true }, null];
  assert.equal(列.射数で消えるか(表, 2), false);
  assert.equal(列.射数で消えるか([...表, 射手()], 2), true);
  assert.equal(列.射数で消えるか(undefined, 2), false);
});

test('その id の列だけを直し、ほかの列は同じ物のまま（描き直しを増やさない）', () => {
  const 表 = 凍らせる([射手(), null, { id: 'b', marks: [] }]);
  const 直した = 列.その列だけ(表, 'a', (一つ) => ({ ...一つ, name: '直した' }));
  assert.equal(直した[0].name, '直した');
  assert.equal(直した[1], null);
  assert.equal(直した[2], 表[2]);
});

test('立の鍵：押した列から左へ、区切りか計の手前まで。時刻は渡したときだけ付く', () => {
  const 表 = 凍らせる([
    { id: 'a' },
    { id: '区', isSeparator: true },
    { id: 'b', lockedBlocks: { 1: true } },
    { id: 'c' },
    { id: '計', isTotalCalculator: true },
  ]);
  const 直した = 立の鍵を掛け替える(表, 3, 0, true);
  assert.deepEqual(
    直した.map((一つ) => 一つ.lockedBlocks),
    [undefined, undefined, { 1: true, 0: true }, { 0: true }, undefined]
  );
  assert.ok(直した.every((一つ) => !('lastModified' in 一つ)));
  // 計の列で押すと、計もその立も
  assert.deepEqual(
    立の鍵を掛け替える(表, 4, 0, true, 5).map((一つ) => 一つ.lastModified),
    [undefined, undefined, 5, 5, 5]
  );
});
