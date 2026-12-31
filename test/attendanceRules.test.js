/**
 * 出欠の自動判定の決まり（src/attendanceRules.js）。
 *
 * 直した不具合：途中交代で入った人が欠席にされていた。
 * 交代で入った人は archer.memberId には出てこず、substitutionIds にだけ出てくる。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { 射に出ているか, 出ていた部員たち } = require('../src/attendanceRules');

test('射手そのものとして立っていれば、出ている', () => {
  const 射手 = { id: 'a1', memberId: 'm1', substitutionIds: {} };
  assert.strictEqual(射に出ているか(射手, 'm1'), true);
});

test('立っていない人は、出ていない', () => {
  const 射手 = { id: 'a1', memberId: 'm1', substitutionIds: {} };
  assert.strictEqual(射に出ているか(射手, 'm2'), false);
});

test('途中交代で入った人も、出ていると数える', () => {
  // 2立目から m9 に代わった
  const 射手 = { id: 'a1', memberId: 'm1', substitutions: { 1: '交代 太郎' }, substitutionIds: { 1: 'm9' } };
  assert.strictEqual(射に出ているか(射手, 'm9'), true, '交代で入った人が欠席にされている');
  assert.strictEqual(射に出ているか(射手, 'm1'), true, '交代で抜けた人も、前半は引いている');
});

test('交代が何回もあっても、それぞれ数える', () => {
  const 射手 = { id: 'a1', memberId: 'm1', substitutionIds: { 1: 'm9', 2: 'm7' } };
  for (const id of ['m1', 'm9', 'm7']) {
    assert.strictEqual(射に出ているか(射手, id), true, id + ' が数えられていない');
  }
  assert.strictEqual(射に出ているか(射手, 'm5'), false);
});

test('ゲストの交代（部員IDなし）は数えない', () => {
  // ゲストは substitutions に名前だけ入り、substitutionIds には入らない
  const 射手 = { id: 'a1', memberId: 'm1', substitutions: { 1: 'ゲスト 花子' }, substitutionIds: {} };
  assert.strictEqual(射に出ているか(射手, 'm9'), false);
});

test('id が数字と文字で食い違っていても、同じ人として数える', () => {
  const 射手 = { id: 'a1', memberId: 1, substitutionIds: { 1: 9 } };
  assert.strictEqual(射に出ているか(射手, '1'), true);
  assert.strictEqual(射に出ているか(射手, '9'), true);
});

test('中身が欠けていても落ちない', () => {
  assert.strictEqual(射に出ているか(null, 'm1'), false);
  assert.strictEqual(射に出ているか({ memberId: 'm1' }, null), false);
  assert.strictEqual(射に出ているか({ memberId: 'm1' }, ''), false);
  assert.strictEqual(射に出ているか({}, 'm1'), false);
  assert.strictEqual(射に出ているか({ memberId: 'm1', substitutionIds: null }, 'm1'), true);
});

test('出ていた部員たちは、交代も含めて重なりなく返す', () => {
  const 射手たち = [
    { memberId: 'm1', substitutionIds: { 1: 'm9' } },
    { memberId: 'm2', substitutionIds: {} },
    { memberId: 'm9', substitutionIds: {} }, // 別の的にも立っている
    null,
    { memberId: '', substitutionIds: { 0: '' } },
  ];
  assert.deepStrictEqual(出ていた部員たち(射手たち), ['m1', 'm9', 'm2']);
});

test('出ていた部員たちは、中身が無くても落ちない', () => {
  assert.deepStrictEqual(出ていた部員たち(null), []);
  assert.deepStrictEqual(出ていた部員たち([]), []);
});

// ── 出欠画面と同じ数え方（AI チャットの出欠の集計もこれを使う。2026-09-20） ──
const { 日付の文字, その日の出欠, 練習日で数える } = require('../src/attendanceRules');
const 日 = (文) => new Date(文 + 'T10:00:00').getTime();

test('日付の文字：数・文字列・Timestamp 風のどれでも YYYY-MM-DD にし、読めなければ null', () => {
  assert.strictEqual(日付の文字(日('2026-09-06')), '2026-09-06');
  assert.strictEqual(日付の文字('2026-09-06T10:00:00'), '2026-09-06');
  assert.strictEqual(日付の文字({ seconds: Math.floor(日('2026-09-06') / 1000) }), '2026-09-06');
  assert.strictEqual(日付の文字({ toDate: () => new Date(日('2026-09-06')) }), '2026-09-06');
  assert.strictEqual(日付の文字('でたらめ'), null);
  assert.strictEqual(日付の文字(null), null);
});

test('その日の出欠：記録に出ていれば出席、印だけなら印、記録の無い練習日は現役だけ欠席、未来は無し', () => {
  const 練習日 = { '2026-09-06': {}, '2026-09-13': {}, '2026-09-27': {} };
  const 記録たち = [
    { date: 日('2026-09-06'), archers: [{ memberId: 'a' }], attendance: { b: 'late' } },
    { date: 日('2026-09-13'), archers: [], attendance: { a: 'absent', b: 'early' } },
  ];
  const 今日 = '2026-09-20';
  const 現役 = { id: 'a', grade: 2 };
  const 卒業 = { id: 'c', grade: 5 };
  assert.strictEqual(
    その日の出欠(記録たち, 練習日, 現役, '2026-09-06', 今日),
    'present',
    '射手として出ている'
  );
  assert.strictEqual(
    その日の出欠(記録たち, 練習日, { id: 'b', grade: 1 }, '2026-09-06', 今日),
    'late',
    '印だけ'
  );
  assert.strictEqual(その日の出欠(記録たち, 練習日, 現役, '2026-09-13', 今日), 'absent', '印が欠席');
  assert.strictEqual(
    その日の出欠(記録たち, 練習日, 卒業, '2026-09-13', 今日),
    'none',
    '記録はあるが印の無い卒業生は無し'
  );
  assert.strictEqual(その日の出欠(記録たち, 練習日, 現役, '2026-09-27', 今日), 'none', '未来の練習日');
  assert.strictEqual(
    その日の出欠(記録たち, 練習日, 現役, '2026-09-10', 今日),
    'none',
    '練習日でも記録でもない日'
  );
  assert.strictEqual(
    その日の出欠(記録たち, { ...練習日, '2026-09-08': {} }, 現役, '2026-09-08', 今日),
    'absent',
    '記録の無い練習日'
  );
});

test('その日の出欠：射っていても遅刻・早退の印はそのまま（2026-12-03 本人）。欠席の印は出席に、出席率は変わらない', () => {
  const 練習日 = { '2026-09-06': {}, '2026-09-13': {}, '2026-09-14': {}, '2026-09-15': {} };
  const 記録たち = [
    { date: 日('2026-09-06'), archers: [{ memberId: 'a' }], attendance: { a: 'late' } },
    // 同じ日の 2 つ目の記録で（途中交代で）射っていても、1 つ目の印を見る
    { date: 日('2026-09-13'), archers: [], attendance: { a: 'early' } },
    { date: 日('2026-09-13'), archers: [{ memberId: 'x', substitutionIds: { 2: 'a' } }] },
    // 射っていれば欠席の印は付け間違い（1 本も引いていなければ欠席の印どおり。2026-12-19 本人）
    {
      date: 日('2026-09-14'),
      archers: [{ memberId: 'a', marks: ['○', '×', '', ''] }],
      attendance: { a: 'absent' },
    },
    { date: 日('2026-09-15'), archers: [{ memberId: 'a' }], attendance: { a: 'present' } },
  ];
  const 今日 = '2026-09-20';
  const 人 = { id: 'a', grade: 2 };
  assert.strictEqual(その日の出欠(記録たち, 練習日, 人, '2026-09-06', 今日), 'late');
  assert.strictEqual(その日の出欠(記録たち, 練習日, 人, '2026-09-13', 今日), 'early', '交代で入っても');
  assert.strictEqual(
    その日の出欠(記録たち, 練習日, 人, '2026-09-14', 今日),
    'present',
    '欠席の印は付け間違い'
  );
  assert.strictEqual(その日の出欠(記録たち, 練習日, 人, '2026-09-15', 今日), 'present');
  const [数] = 練習日で数える([人], 記録たち, 練習日, { 今日 });
  assert.deepStrictEqual(
    { 出席: 数.出席, 遅刻: 数.遅刻, 早退: 数.早退, 欠席: 数.欠席, 来た回数: 数.来た回数, 出席率: 数.出席率 },
    { 出席: 2, 遅刻: 1, 早退: 1, 欠席: 0, 来た回数: 4, 出席率: 100 }
  );
});

test('練習日で数える：来た回数と出席率は出欠画面と同じ（分母は今日までの練習日数）', () => {
  // 9 月の練習日 4 日（うち 1 日は未来）。a は 2 日出て 1 日休み、b は 1 日だけ
  const 練習日 = { '2026-09-06': {}, '2026-09-13': {}, '2026-09-17': {}, '2026-09-27': {} };
  const 記録たち = [
    { date: 日('2026-09-06'), archers: [{ memberId: 'a' }, { memberId: 'b' }] },
    { date: 日('2026-09-13'), archers: [{ memberId: 'a' }] },
    // 練習日でない日の記録は数えない
    { date: 日('2026-09-10'), archers: [{ memberId: 'b' }] },
  ];
  const 出 = 練習日で数える(
    [
      { id: 'a', grade: 1, name: 'A' },
      { id: 'b', grade: 2, name: 'B' },
      { id: 'c', grade: 5, name: 'C' },
    ],
    記録たち,
    練習日,
    { 今日: '2026-09-20' }
  );
  assert.deepStrictEqual(
    出.map((x) => [x.部員.name, x.来た回数, x.欠席, x.練習日数, Math.round(x.出席率)]),
    [
      ['A', 2, 1, 3, 67],
      ['B', 1, 2, 3, 33],
      // 卒業生は、記録のある日に印が無ければ「無し」、記録そのものが無い練習日だけ「欠席」。分母は来た＋欠席
      ['C', 0, 1, 1, 0],
    ]
  );
});

test('練習日で数える：始め・終わりで練習日を絞れる', () => {
  const 練習日 = { '2026-08-30': {}, '2026-09-06': {}, '2026-10-04': {} };
  const 記録たち = [{ date: 日('2026-09-06'), archers: [{ memberId: 'a' }] }];
  const 出 = 練習日で数える([{ id: 'a', grade: 1 }], 記録たち, 練習日, {
    始め: '2026-09-01',
    終わり: '2026-09-30',
    今日: '2026-10-10',
  });
  assert.strictEqual(出[0].練習日数, 1);
  assert.strictEqual(出[0].来た回数, 1);
});

test('その日の出欠：記録があるのに印が無い日の欠席は、出席率の分母と同じ見方（その年度に現役だったか）で決める（A11）', () => {
  const { その日の出欠, 練習日で数える } = require('../src/attendanceRules');
  const 卒業した人 = { id: 'm1', name: '卒業', grade: 4, enrollment: '卒業', leftYear: 2025 };
  const 記録 = [
    { id: 's1', date: new Date(2025, 5, 2, 10).getTime(), archers: [{ memberId: 'ほかの人', marks: [] }] },
  ];
  const 練習日 = { '2025-06-02': true };
  // 今の在籍だけで見ると、卒業した人の欠席にならない（前の形）
  assert.equal(その日の出欠(記録, 練習日, 卒業した人, '2025-06-02', '2026-11-04'), 'none');
  // その年度に現役だったなら欠席
  assert.equal(
    その日の出欠(記録, 練習日, 卒業した人, '2025-06-02', '2026-11-04', () => true),
    'absent'
  );
  const [数] = 練習日で数える([卒業した人], 記録, 練習日, { 今日: '2026-11-04', 現役か: () => true });
  assert.equal(数.欠席, 1, '出席率の数え方でも欠席に数えていない');
});

// 2026-12-19：本番で、欠席の印の人が立ち順に名前だけ残っていて（1 本も引いていない）、出欠画面で出席になっていた
test('その日の出欠：行に名前があっても 1 本も引かず欠席の印なら欠席。引いていれば出席', () => {
  const 練習日 = { '2026-12-01': {} };
  const 今日 = '2026-12-19';
  const 人 = { id: 'a', grade: 2 };
  const 記録 = (marks, 印) => [
    { date: 日('2026-12-01'), archers: [{ memberId: 'a', marks }], attendance: { a: 印 } },
  ];
  assert.strictEqual(
    その日の出欠(記録(['', '', '', ''], 'absent'), 練習日, 人, '2026-12-01', 今日),
    'absent'
  );
  assert.strictEqual(
    その日の出欠(記録(['○', '', '', ''], 'absent'), 練習日, 人, '2026-12-01', 今日),
    'present'
  );
  assert.strictEqual(
    その日の出欠(記録(['', '', '', ''], 'present'), 練習日, 人, '2026-12-01', 今日),
    'present'
  );
  assert.strictEqual(
    その日の出欠(記録(['', '', '', ''], undefined), 練習日, 人, '2026-12-01', 今日),
    'present'
  );
  // 同じ日のほかの記録で出席の印なら、出席のまま（2026-12-19 本人）
  const 二つ = [
    {
      date: 日('2026-12-01'),
      archers: [{ memberId: 'a', marks: ['', '', '', ''] }],
      attendance: { a: 'present' },
    },
    { date: 日('2026-12-01'), archers: [], attendance: { a: 'absent' } },
  ];
  assert.strictEqual(その日の出欠(二つ, 練習日, 人, '2026-12-01', 今日), 'present');
});

// 2026-12-31 本人「うん、出さないように変えて。だけど1年生で留年した人とかはどうなるの?」
test('前の年度には、まだ入っていなかった人を出さない。留年した人・途中から入った人は消さない', () => {
  const { まだいなかった人たち, 入部の手がかり } = require('../src/attendanceRules');
  const 今日 = new Date(2026, 11, 31);
  const 手 = (状態 = {}) => 入部の手がかり({ lastPromotionYear: 2026, promotionCheck: true, ...状態 }, 今日);
  const 新人 = { id: '新人', grade: 1 };
  const 二年 = { id: '二年', grade: 2 };
  const 留年 = { id: '留年', grade: 1 };
  const 卒業 = { id: '卒業', grade: 4, enrollment: '卒業', leftYear: 2024 };
  const その他 = { id: 'その他', grade: 0 };
  const 名簿 = [新人, 二年, 留年, 卒業, その他];
  const 記録たち = [
    { date: 日('2025-10-05'), archers: [{ memberId: '二年' }], attendance: { 新人: 'absent' } },
    { date: 日('2026-05-10'), archers: [{ memberId: '新人' }] },
  ];
  const 消える = (年度, 記, 状態, 人たち = 名簿) =>
    [...まだいなかった人たち(人たち, 記, 年度, 手(状態))].sort();
  // 期を使わない部：学年から逆算する。今年度の記録・欠席の印だけでは、いたことにならない
  assert.deepEqual(消える(2025, 記録たち), ['新人', '留年'].sort());
  assert.deepEqual(消える(2024, 記録たち), ['二年', '新人', '留年'].sort());
  assert.deepEqual(消える(2026, 記録たち), [], '今年度は誰も消さない');
  // 留年した人は、その年度までの記録に 1 回でも出ていれば出す（途中交代・遅刻の印も）
  for (const 記録 of [
    { date: 日('2025-06-01'), archers: [{ memberId: '留年' }] },
    { date: 日('2024-06-01'), archers: [{ memberId: 'x', substitutionIds: { 2: '留年' } }] },
    { date: 日('2025-06-01'), archers: [], attendance: { 留年: 'late' } },
    { date: 日('2026-03-31'), archers: [{ memberId: '留年' }] },
  ])
    assert.deepEqual(消える(2025, [...記録たち, 記録]), ['新人'], JSON.stringify(記録));
  // 期を使う部：留年しても期は変わらないので、記録が無くても分かる
  const 期つき = [
    { ...新人, termKi: 54 },
    { ...留年, termKi: 53 },
  ];
  const 期の部 = { useTerm: true, currentFreshmanTerm: 54 };
  assert.deepEqual(消える(2025, [], 期の部, 期つき), ['新人']);
  assert.deepEqual(
    消える(2025, [], { currentFreshmanTerm: 54 }, 期つき),
    ['新人', '留年'].sort(),
    '期を使わない部では見ない'
  );
});

test('前の年度の出欠：4 月に進級を済ませるまでは、去年の学年として数える', () => {
  const { まだいなかった人たち, 入部の手がかり } = require('../src/attendanceRules');
  const 四月 = new Date(2027, 3, 2);
  const 消える = (状態, 年度) => [
    ...まだいなかった人たち([{ id: 'a', grade: 1 }], [], 年度, 入部の手がかり(状態, 四月)),
  ];
  const まだ = { lastPromotionYear: 2026, promotionCheck: true };
  assert.deepEqual(消える(まだ, 2026), [], '進級の前は、まだ 2026 年度の 1 年生');
  assert.deepEqual(消える(まだ, 2025), ['a']);
  assert.deepEqual(消える({ ...まだ, lastPromotionYear: 2027 }, 2026), ['a'], '進級のあとの 1 年生は新入生');
});

test('今日の練習日は、その日の記録が入るまで数えない。日が変われば、記録が無くても欠席（2026-12-31 本人）', () => {
  const 人 = { id: 't', grade: 3 };
  const 休んだ人 = { id: 'y', grade: 3 };
  const 記録 = (日付) => ({ date: 日(日付), archers: [{ memberId: 't', marks: ['○'] }] });
  const 前の = [記録('2026-12-24'), 記録('2026-12-26'), 記録('2026-12-28')];
  const 練習日 = { '2026-12-24': 1, '2026-12-26': 1, '2026-12-28': 1, '2026-12-31': 1, '2027-01-05': 1 };
  const 数 = (記録たち, 今日) =>
    練習日で数える([人, 休んだ人], 記録たち, 練習日, { 今日 }).map((行) => [
      行.来た回数,
      行.欠席,
      行.練習日数,
    ]);
  assert.deepEqual(数(前の, '2026-12-31'), [
    [3, 0, 3],
    [0, 3, 3],
  ]);
  assert.equal(その日の出欠(前の, 練習日, 人, '2026-12-31', '2026-12-31'), 'none');
  // 記録が入ったら、来た人は出席、いない人は欠席
  const 入った = [...前の, 記録('2026-12-31')];
  assert.deepEqual(数(入った, '2026-12-31'), [
    [4, 0, 4],
    [0, 4, 4],
  ]);
  // 記録が無いまま日が変わった
  assert.deepEqual(数(前の, '2027-01-01'), [
    [3, 1, 4],
    [0, 4, 4],
  ]);
});

test('最終確認の初めの印：現役は欠席、立っていた人は出席。卒業・退部した人は、立っていたときだけ入れる（2026-12-31）', () => {
  const { 最終確認の初めの印 } = require('../src/attendanceRules');
  const 名簿 = [
    { id: '現', grade: 1 },
    { id: '来', grade: 2 },
    { id: '退', grade: 2, enrollment: '退部' },
    { id: '卒', grade: 3, enrollment: '卒業' },
    { id: '卒来', grade: 3, enrollment: '卒業' },
  ];
  const 盤面 = [
    { id: 'a', memberId: '来', marks: ['○'] },
    { id: 'b', memberId: '卒来', marks: ['×'] },
    { isSeparator: true, id: 's' },
  ];
  assert.deepEqual(最終確認の初めの印(名簿, 盤面), { 現: 'absent', 来: 'present', 卒来: 'present' });
  assert.deepEqual(最終確認の初めの印(null, null), {});
});
