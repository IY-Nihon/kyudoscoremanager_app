'use strict';
/**
 * 記録の情報の窓は、変えた項目だけを送る（src/kawattaKoumoku.js。2026-12-12 の見直し）。
 * 全部を送ると、窓を開いている間にほかの端末が直した項目（日付など）を、開いたときの古い値で戻した。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { 変えた項目だけ, 出欠を重ねる, タグを重ねる, メンバーの変えた項目 } = require('../src/kawattaKoumoku');

const 開いたとき = {
  title: '練習',
  note: '',
  shotCount: 8,
  includeInStats: true,
  date: 1700000000000,
  tags: ['正規練習'],
  attendance: { m1: 'present', m2: 'absent' },
};

test('題だけ変えたら、題だけ送る（日付・タグ・出欠などは送らない）', () => {
  const 今 = Object.assign({}, 開いたとき, {
    title: '直した題',
    tags: ['正規練習'],
    attendance: { m1: 'present', m2: 'absent' },
  });
  assert.deepStrictEqual(変えた項目だけ(今, 開いたとき), { title: '直した題' });
});

test('何も変えなければ空（書き込まない）', () => {
  assert.deepStrictEqual(変えた項目だけ(JSON.parse(JSON.stringify(開いたとき)), 開いたとき), {});
});

test('タグ・出欠は中身で比べる（並びや 1 人の違いも変えたことになる）', () => {
  const 今 = Object.assign({}, 開いたとき, {
    tags: ['正規練習', '大会'],
    attendance: { m1: 'present', m2: 'present' },
  });
  assert.deepStrictEqual(Object.keys(変えた項目だけ(今, 開いたとき)).sort(), ['attendance', 'tags']);
});

test('射手（archers）は射数を変えたときだけ入るので、比べずに送る', () => {
  const 今 = Object.assign({}, 開いたとき, { shotCount: 12, archers: [{ id: 'a1', marks: [] }] });
  assert.deepStrictEqual(Object.keys(変えた項目だけ(今, 開いたとき)).sort(), ['archers', 'shotCount']);
});

test('出欠がまだ無い記録は、出た人を出席にして見せた分を送る（前と同じく残す）', () => {
  const 今 = Object.assign({}, 開いたとき, { attendance: { m1: 'present' } });
  const 前 = Object.assign({}, 開いたとき, { attendance: {} });
  assert.deepStrictEqual(変えた項目だけ(今, 前), { attendance: { m1: 'present' } });
});

test('出欠：自分が変えた人だけを重ね、窓を開いている間にほかの端末が付けた分は残す（2026-12-31）', () => {
  // 前は 1 人だけ直しても、全員分を開いたときの値で書き戻した
  const 開いた = { m1: 'present', m2: 'absent' };
  const 自分 = { m1: 'late', m2: 'absent' };
  assert.deepStrictEqual(出欠を重ねる(開いた, 自分, { m1: 'present', m2: 'early', m3: 'present' }), {
    m1: 'late',
    m2: 'early',
    m3: 'present',
  });
  // 同じ人を両方が変えたら、後から保存したほう
  assert.deepStrictEqual(出欠を重ねる(開いた, 自分, { m1: 'early', m2: 'absent' }), 自分);
  // 記録に出欠がまだ無ければ、窓に見せたまま（出た人を出席にして見せている）
  assert.deepStrictEqual(出欠を重ねる(開いた, 開いた, {}), 開いた);
  assert.deepStrictEqual(出欠を重ねる(開いた, 開いた, undefined), 開いた);
});

test('タグ：自分が足した・外した分だけを重ね、ほかの端末が付けた分は残す（2026-12-31）', () => {
  assert.deepStrictEqual(タグを重ねる(['#甲', '#乙'], ['#乙', '#自'], ['#甲', '#乙', '#相']), [
    '#乙',
    '#相',
    '#自',
  ]);
  // ほかの端末が触っていなければ、窓のタグのまま
  assert.deepStrictEqual(タグを重ねる(['#甲', '#乙'], ['#甲', '#乙', '#自'], ['#甲', '#乙']), [
    '#甲',
    '#乙',
    '#自',
  ]);
  // 自分が何もしていなければ、記録の今のまま。両方が同じタグを足しても 1 つ
  assert.deepStrictEqual(タグを重ねる(['#甲'], ['#甲'], ['#相']), ['#相']);
  assert.deepStrictEqual(タグを重ねる([], ['#同'], ['#同']), ['#同']);
});

test('メンバー：名前だけ直したら名前だけ。学年を変えたら、変えていない期も送る（2026-12-31）', () => {
  const 人 = { id: 'm1', name: '甲野', gender: '男子', grade: 2, termKi: 60, divisionIds: ['k1'] };
  const 窓 = { name: '甲野', gender: '男子', grade: 2, termKi: 60, divisionIds: ['k1'] };
  const 見る = (直し, 元 = 人, 期を使う = true) => メンバーの変えた項目({ ...窓, ...直し }, 元, 期を使う);
  assert.deepStrictEqual(見る({}), {});
  assert.deepStrictEqual(見る({ name: '乙野' }), { name: '乙野' });
  // 留年：学年を戻し、期は手で元のまま
  assert.deepStrictEqual(見る({ grade: 1 }), { grade: 1, termKi: 60 });
  assert.deepStrictEqual(見る({ termKi: 61 }), { termKi: 61 });
  // 期を空にしたら、店が学年から決め直すので学年を送る
  assert.deepStrictEqual(見る({ termKi: undefined }), { grade: 2 });
  // 期を使わない団体（窓は undefined を渡す）では、期も学年も足さない
  assert.deepStrictEqual(見る({ termKi: undefined }, 人, false), {});
  assert.deepStrictEqual(見る({ termKi: undefined, name: '乙' }, { ...人, termKi: null }, false), {
    name: '乙',
  });
});
