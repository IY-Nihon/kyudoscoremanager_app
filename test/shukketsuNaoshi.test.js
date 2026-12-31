/**
 * 出欠の画面から、その人のその日の出欠を直すときの決まり（src/attendanceRules.js の その日の出欠を直す。2027-01-01 本人）。
 *
 * 出欠は記録ごとに入っていて、同じ日に記録がいくつもあることがある。画面が出すのは その日の出欠（まとめた 1 つ）なので、
 * 直したあとに その日の出欠 で読み直すと、押したものになることを総当たりで見る。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { その日の出欠, その日の出欠を直す, その日に引いたか } = require('../src/attendanceRules');

const 日 = '2026-12-10';
const 日時 = new Date(2026, 11, 10, 9).getTime();
const 今日 = '2026-12-31';
const 練習日 = { [日]: true };
const 人 = { id: 'm1', grade: 2 };
const 記録 = (id, 射手たち, 出欠) => ({ id, date: 日時, archers: 射手たち, attendance: 出欠 });
const 引いた行 = { id: 'a1', memberId: 'm1', marks: ['○', '×'] };
const 名だけの行 = { id: 'a1', memberId: 'm1', marks: ['', ''] };
const ほかの行 = { id: 'a2', memberId: 'm2', marks: ['○', '○'] };
const 当てる = (記録たち, 直す) =>
  記録たち.map((一つ) => {
    const 直した = 直す.find((物) => 物.id === 一つ.id);
    return 直した ? { ...一つ, attendance: 直した.attendance } : 一つ;
  });
const 読む = (記録たち) => その日の出欠(記録たち, 練習日, 人, 日, 今日);

test('どの組み合わせでも、直したあとに読み直すと押したものになる。ほかの人の出欠は変わらない', () => {
  const 印たち = [undefined, 'present', 'late', 'early', 'absent'];
  const 行たち = [[ほかの行], [引いた行, ほかの行], [名だけの行, ほかの行]];
  let 数 = 0;
  for (const 行1 of 行たち)
    for (const 行2 of 行たち)
      for (const 印1 of 印たち)
        for (const 印2 of 印たち)
          for (const 新しい of ['present', 'late', 'early', 'absent']) {
            const 記録たち = [
              記録('s1', 行1, 印1 ? { m1: 印1, m2: 'late' } : { m2: 'late' }),
              記録('s2', 行2, 印2 ? { m1: 印2 } : undefined),
            ];
            const 直す = その日の出欠を直す(記録たち, 'm1', 日, 新しい);
            const 言い方 = JSON.stringify([行1.length, 行2.length, 印1, 印2, 新しい]);
            if (新しい === 'absent' && その日に引いたか(記録たち, 'm1', 日)) {
              assert.strictEqual(直す, null, '引いた人を欠席にできてしまう ' + 言い方);
              continue;
            }
            const 後 = 当てる(記録たち, 直す);
            assert.strictEqual(読む(後), 新しい, 言い方);
            for (const 一つ of 後) {
              const 前の = (記録たち.find((物) => 物.id === 一つ.id).attendance || {}).m2;
              const 今の = (一つ.attendance || {}).m2;
              // 出欠の無かった記録に足すときは、引いた人を出席にしておく（下の検査）。それ以外は触らない
              assert.ok(
                今の === 前の || (前の === undefined && 今の === 'present'),
                'ほかの人が変わった ' + 言い方
              );
            }
            数++;
          }
  assert.ok(数 > 700, `${数} 通り`);
});

test('変わらないときは何も書かない。変えるのは要る記録だけ', () => {
  const 記録たち = [記録('s1', [引いた行], { m1: 'late' }), 記録('s2', [ほかの行], { m2: 'present' })];
  assert.deepEqual(その日の出欠を直す(記録たち, 'm1', 日, 'late'), []);
  assert.deepEqual(その日の出欠を直す(記録たち, 'm1', 日, 'present'), [
    { id: 's1', attendance: { m1: 'present' } },
  ]);
});

test('出欠の無かった記録に足すときは、引いた人（途中交代も）を出席にしておく', () => {
  // 1 人だけ印を付けると、履歴の「記録の情報を変える」でほかの引いた人が全員「欠席」に見えた
  const 交代の行 = { id: 'a3', memberId: 'm3', substitutionIds: { 1: 'm4' }, marks: ['○', '×'] };
  assert.deepEqual(その日の出欠を直す([記録('s1', [ほかの行, 交代の行])], 'm1', 日, 'late'), [
    { id: 's1', attendance: { m2: 'present', m3: 'present', m4: 'present', m1: 'late' } },
  ]);
});

test('印を足すのは、その人が出ている記録（無ければ、出欠のある記録）', () => {
  const 出欠あり = 記録('s1', [ほかの行], { m2: 'present' });
  const 出ている = 記録('s2', [引いた行], { m9: 'late' });
  assert.deepEqual(
    その日の出欠を直す([出欠あり, 出ている], 'm1', 日, 'early').map((物) => 物.id),
    ['s2']
  );
  assert.deepEqual(
    その日の出欠を直す([記録('s0', [ほかの行]), 出欠あり], 'm1', 日, 'early').map((物) => 物.id),
    ['s1']
  );
});

test('記録の無い日・ほかの日の記録だけのときは、直せない', () => {
  assert.strictEqual(その日の出欠を直す([], 'm1', 日, 'present'), null);
  assert.strictEqual(その日の出欠を直す([記録('s1', [ほかの行])], 'm1', '2026-12-11', 'present'), null);
});
