/**
 * 書き出しの中身づくり（src/kakidashiNoHyou.js）の検査。
 *
 *   npm test
 *
 * 窓の部品の中にあったものを外へ出したので、選び方と行の組み方を押さえる。
 * 途中交代は人ごとに分け、個人の書き出しは自分の分だけ（交代で入った記録も含む）。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 書き出しのシートを作る } = require('../src/kakidashiNoHyou');

const 名簿 = [
  { id: 'm1', name: '山田 太郎', grade: 2, gender: '男子', termKi: 52 },
  { id: 'm2', name: '鈴木 花子', grade: 1, gender: '女子', termKi: 53 },
  { id: 'm3', name: '佐藤 次郎', grade: 3, gender: '男子', termKi: 51 },
];
// 8/1：山田の列に、5射目から鈴木が交代で入る。佐藤は別の列
const 交代の記録 = {
  id: 's1',
  date: new Date(2026, 7, 1, 10).getTime(),
  title: '午前練習',
  tags: ['正規練習'],
  archers: [
    {
      id: 'a1',
      name: '山田 太郎',
      memberId: 'm1',
      marks: ['○', '×', '○', '○', '○', '×', '×', '○'],
      substitutions: { 4: '鈴木 花子' },
      substitutionIds: { 4: 'm2' },
    },
    { id: 'sep', isSeparator: true, marks: [] },
    { id: 'a2', name: '佐藤 次郎', memberId: 'm3', marks: ['○', '○', '○', '○', '×', '×', '×', '×'] },
  ],
};
// 8/2：集計に含めない記録。山田と佐藤
const 含めない記録 = {
  id: 's2',
  date: new Date(2026, 7, 2, 10).getTime(),
  title: '遊び',
  includeInStats: false,
  archers: [
    { id: 'b1', name: '山田 太郎', memberId: 'm1', marks: ['○', '○', '×', '×'] },
    { id: 'b2', name: '佐藤 次郎', memberId: 'm3', marks: ['×', '×', '×', '×'] },
  ],
};
const 記録たち = [交代の記録, 含めない記録];

test('標準：途中交代は人ごとの行に分け、分母は実際に引いた数', () => {
  const { 記録の数, シートたち } = 書き出しのシートを作る(記録たち, { 範囲: 'all', 形: 'standard' }, 名簿);
  assert.strictEqual(記録の数, 2);
  const [本表, 外した表] = シートたち;
  assert.strictEqual(本表.name, '記録');
  // 日付・題・名前・学年・性別・期・的中・射数・率
  const 行 = 本表.rows.map((列) => 列.slice(0, 9));
  assert.deepStrictEqual(行, [
    ['2026-08-01', '午前練習', '山田 太郎', '2年', '男子', 52, 3, 4, 75],
    ['2026-08-01', '午前練習', '鈴木 花子', '1年', '女子', 53, 2, 4, 50],
    ['2026-08-01', '午前練習', '佐藤 次郎', '3年', '男子', 51, 4, 8, 50],
  ]);
  assert.strictEqual(外した表.name, '集計に含めない記録');
  assert.strictEqual(外した表.rows.length, 2);
});

test('個人：交代で入っただけの記録も書き出し、自分の行だけを出す', () => {
  // 鈴木は列の持ち主ではない。前は列の持ち主だけを見ていて、この記録が丸ごと落ちていた
  const { 記録の数, シートたち } = 書き出しのシートを作る(
    記録たち,
    { 範囲: 'all', 形: 'standard', 自分id: 'm2', 自分名: '鈴木 花子' },
    名簿
  );
  assert.strictEqual(記録の数, 1);
  assert.deepStrictEqual(
    シートたち[0].rows.map((列) => 列[2]),
    ['鈴木 花子']
  );
  assert.strictEqual(シートたち.length, 1, '含めない記録には鈴木がいないので、そのシートは作らない');
});

test('個人：集計に含めない記録のシートにも、他の人の成績を出さない', () => {
  const { シートたち } = 書き出しのシートを作る(
    記録たち,
    { 範囲: 'all', 形: 'standard', 自分id: 'm1', 自分名: '山田 太郎' },
    名簿
  );
  const 外した表 = シートたち[1];
  assert.deepStrictEqual(
    外した表.rows.map((列) => 列[2]),
    ['山田 太郎']
  );
});

test('印刷向け：交代で入っただけの人も行に出し、集計しない記録の日付は列にしない', () => {
  const { シートたち } = 書き出しのシートを作る(記録たち, { 範囲: 'all', 形: 'matrix' }, 名簿);
  const 本表 = シートたち[0];
  assert.strictEqual(本表.name, '集計');
  assert.deepStrictEqual(本表.headers, ['氏名', '学年', '的中率', '的中数', '総矢数', '8月1日']);
  // 学年の順（1 年が先）
  assert.deepStrictEqual(本表.rows, [
    ['鈴木 花子', '1年', 50, 2, 4, '2/4'],
    ['山田 太郎', '2年', 75, 3, 4, '3/4'],
    ['佐藤 次郎', '3年', 50, 4, 8, '4/8'],
  ]);
});

test('印刷向け：「メンバー以外を含める」なら、メンバー以外の人の数も入る（12/31。前は 0 と空だった）', () => {
  const 記録 = {
    id: 'g1',
    date: new Date(2026, 7, 5).getTime(),
    archers: [
      {
        id: 'a1',
        name: '山田 太郎',
        memberId: 名簿.find((人) => 人.name === '山田 太郎').id,
        marks: ['○', '×'],
      },
      { id: 'a2', name: '客 一', isGuest: true, marks: ['○', '○', '×', ''] },
    ],
  };
  const 行 = (条件) =>
    書き出しのシートを作る([記録], { 範囲: 'all', 形: 'matrix', ...条件 }, 名簿).シートたち[0].rows.find(
      (列) => 列[0] === '客 一'
    );
  assert.strictEqual(行({ 現役たち: 名簿 }), undefined, '含めなければ出さない');

  const [, , 率, 的中, 射数, 日] = 行({ 現役たち: 名簿, 部員以外を含める: true });
  assert.deepStrictEqual([Math.round(率), 的中, 射数, 日], [67, 2, 3, '2/3']);
});

test('詳しい条件：期間・タグ（すべて／いずれか）・言葉・メンバー名', () => {
  const 期間 = { 範囲: 'custom', 形: 'standard', 始め: new Date(2026, 7, 1), 終わり: new Date(2026, 7, 31) };
  const 数 = (条件) => 書き出しのシートを作る(記録たち, Object.assign({}, 期間, 条件), 名簿).記録の数;
  assert.strictEqual(数({}), 2);
  assert.strictEqual(数({ 終わり: new Date(2026, 7, 1) }), 1, '終わりの日は、その日の終わりまで入る');
  assert.strictEqual(数({ 選んだタグ: ['正規練習', '大会'], タグの論理: 'AND' }), 0);
  assert.strictEqual(数({ 選んだタグ: ['正規練習', '大会'], タグの論理: 'OR' }), 1);
  assert.strictEqual(数({ 言葉の絞り: '午前' }), 1);
  assert.strictEqual(数({ 言葉の絞り: '2026/08/02' }), 1, '日付にも当てる');
  assert.strictEqual(数({ 選んだ言葉: ['遊び', '午前練習'] }), 2);
  const 行 = 書き出しのシートを作る(記録たち, Object.assign({}, 期間, { 部員名の絞り: '鈴木' }), 名簿)
    .シートたち[0].rows;
  assert.deepStrictEqual(
    行.map((列) => 列[2]),
    ['鈴木 花子'],
    '名前の絞りも列ではなく人ごと'
  );
});

test('当たる記録が無ければ記録の数は 0', () => {
  const { 記録の数 } = 書き出しのシートを作る(記録たち, { 範囲: 'fiscal', 年度: 2020, 形: 'standard' }, 名簿);
  assert.strictEqual(記録の数, 0);
});

// ── 卒業生・メンバー以外を含めるか（2026-11-13 本人：どちらも既定は含めない）と、書き出す前の中身 ──
const { 書き出す内容 } = require('../src/kakidashiNoHyou');
const 現役たち = [名簿[0], 名簿[1]];
const 卒業生たち = [名簿[2]];
// 8/3：山田（今のメンバー）・佐藤（卒業生）・相手校の人（名簿に無い）
const まざった記録 = {
  id: 's3',
  date: new Date(2026, 7, 3, 10).getTime(),
  title: '練習試合',
  note: '相手校と 20 射',
  tags: ['試合'],
  archers: [
    { id: 'c1', name: '山田 太郎', memberId: 'm1', marks: ['○', '○', '×', '×'] },
    { id: 'c2', name: '佐藤 次郎', memberId: 'm3', marks: ['○', '×', '×', '×'] },
    { id: 'c3', name: '相手 一郎', marks: ['○', '○', '○', '×'] },
  ],
};
// 8/4：相手校の人だけ
const よその記録 = {
  id: 's4',
  date: new Date(2026, 7, 4, 10).getTime(),
  title: '相手校の立',
  archers: [{ id: 'd1', name: '相手 一郎', marks: ['○', '×', '×', '×'] }],
};
const 名前の列 = (条件) =>
  書き出しのシートを作る(
    [まざった記録, よその記録],
    { 範囲: 'all', 形: 'standard', ...条件 },
    名簿
  ).シートたち[0].rows.map((列) => 列[2]);

test('卒業生もメンバー以外も、スイッチを入れなければ書かない', () => {
  assert.deepStrictEqual(名前の列({ 現役たち, 卒業生たち }), ['山田 太郎']);
  assert.deepStrictEqual(名前の列({ 現役たち, 卒業生たち, 卒業生を含める: true }), [
    '山田 太郎',
    '佐藤 次郎',
  ]);
  assert.deepStrictEqual(名前の列({ 現役たち, 卒業生たち, 部員以外を含める: true }), [
    '山田 太郎',
    '相手 一郎',
    '相手 一郎',
  ]);
  // 名簿を渡さない呼び方（前からの形）は絞らない
  assert.strictEqual(名前の列({}).length, 4);
});

test('書き出す内容：書く人のいる記録だけを新しい順に。人数は書かれる人の数', () => {
  const 中身 = 書き出す内容([まざった記録, よその記録, 交代の記録], { 範囲: 'all', 現役たち, 卒業生たち });
  // 8/4 は相手校の人だけなので入らない
  assert.deepStrictEqual(
    中身.記録.map((一件) => [一件.日付, 一件.題, 一件.メモ, 一件.タグ, 一件.人数]),
    [
      ['2026/08/03', '練習試合', '相手校と 20 射', ['試合'], 1],
      ['2026/08/01', '午前練習', '', ['正規練習'], 2],
    ]
  );
  assert.strictEqual(中身.人数, 2);
  assert.strictEqual(new Date(中身.始め).getDate(), 1);
  assert.strictEqual(new Date(中身.終わり).getDate(), 3);
  const 全部 = 書き出す内容([まざった記録, よその記録], {
    範囲: 'all',
    現役たち,
    卒業生たち,
    卒業生を含める: true,
    部員以外を含める: true,
  });
  assert.strictEqual(全部.記録.length, 2);
  assert.strictEqual(全部.人数, 3);
});

// ── 名簿に残る卒業・退部の人は「卒業生」の組（2026-12-03 本人）──
const { 名簿を分ける } = require('../src/kakidashiNoHyou');

test('名簿を分ける：名簿に残る卒業・退部の人は卒業生の組。前の形の卒業の印も卒業生', () => {
  const 名簿に残る = [
    { id: 'n1', name: '今 一郎', grade: 2 },
    { id: 'n2', name: '卒 二郎', grade: 4, enrollment: '卒業' },
    { id: 'n3', name: '退 三郎', grade: 2, enrollment: '退部' },
    { id: 'n4', name: '戻 四郎', grade: 3, enrollment: '在籍', isAlumni: true },
    { id: 'n5', name: '古 五郎', grade: 4, isAlumni: true },
    null,
  ];
  const 卒業生の名簿 = [{ id: 'a1', name: '昔 六郎' }];
  const { 現役たち: 今, 卒業生たち: 卒 } = 名簿を分ける(名簿に残る, 卒業生の名簿);
  assert.deepStrictEqual(
    今.map((人) => 人.id),
    ['n1', 'n4']
  );
  assert.deepStrictEqual(
    卒.map((人) => 人.id),
    ['a1', 'n2', 'n3', 'n5']
  );
  // 渡さなくても落ちない
  assert.deepStrictEqual(名簿を分ける(undefined, undefined), { 現役たち: [], 卒業生たち: [] });
});

test('名簿に残る退部の人の射は、卒業生を含めるを入れたときだけ書く', () => {
  const 名簿に残る = [名簿[0], { ...名簿[2], enrollment: '退部' }];
  const 分けた = 名簿を分ける(名簿に残る, []);
  assert.deepStrictEqual(名前の列({ ...分けた }), ['山田 太郎']);
  assert.deepStrictEqual(名前の列({ ...分けた, 卒業生を含める: true }), ['山田 太郎', '佐藤 次郎']);
  // 前の分け方（名簿の人を全部今のメンバーにする）では、切っても出ていた
  assert.deepStrictEqual(名前の列({ 現役たち: 名簿に残る, 卒業生たち: [] }), ['山田 太郎', '佐藤 次郎']);
});

// 2026-12-19 本人：名簿で名前を直した人の、直す前の記録も今の名簿の名前で書く（行が 2 つの名前に分かれていた）。
// 部員を選んで書き出すときも、今の名前で直す前の記録まで拾う
test('書き出し：名前を直した人は、直す前の記録も今の名簿の名前で書き、今の名前で選べる', () => {
  const 名簿 = [{ id: 'm1', name: '渡辺 優', grade: 2 }];
  const 記録たち = [
    {
      id: 's1',
      date: new Date('2026-05-22T10:00:00').getTime(),
      archers: [{ memberId: 'm1', name: '渡辺 優樹', marks: ['○', '×', '○', '○'] }],
    },
    {
      id: 's2',
      date: new Date('2026-06-01T10:00:00').getTime(),
      archers: [{ memberId: 'm1', name: '渡辺 優', marks: ['×', '×', '○', '○'] }],
    },
  ];
  const 表 = 書き出しのシートを作る(記録たち, { 範囲: 'all', 形: 'standard' }, 名簿).シートたち[0];
  assert.deepStrictEqual(
    表.rows.map((r) => r[2]),
    ['渡辺 優', '渡辺 優']
  );
  const 選んだ = 書き出しのシートを作る(
    記録たち,
    {
      範囲: 'custom',
      始め: '2026-01-01',
      終わり: '2026-12-31',
      選んだ部員: ['渡辺 優'],
      現役たち: 名簿,
      卒業生たち: [],
    },
    名簿
  ).シートたち[0];
  assert.strictEqual(選んだ.rows.length, 2);
});

// 2026-12-19 点検：本表だけ今の名前になり、「集計に含めない記録」のシートと書き出す前の人数は直す前の名前で数えていた
test('書き出し：名前を直した人は、含めない記録のシートも今の名前・書き出す前の人数は 1 人', () => {
  const 名簿 = [{ id: 'm1', name: '渡辺 優', grade: 2 }];
  const 記録たち = [
    {
      id: 's1',
      date: new Date('2026-05-22T10:00:00').getTime(),
      includeInStats: false,
      archers: [{ memberId: 'm1', name: '渡辺 優樹', marks: ['○', '×', '○', '○'] }],
    },
    {
      id: 's2',
      date: new Date('2026-06-01T10:00:00').getTime(),
      archers: [{ memberId: 'm1', name: '渡辺 優', marks: ['×', '×', '○', '○'] }],
    },
  ];
  const 条件 = { 範囲: 'all', 形: 'standard', 現役たち: 名簿, 卒業生たち: [] };
  const シート = 書き出しのシートを作る(記録たち, 条件, 名簿).シートたち;
  const 外した = シート.find(
    (s) => s.rows.some((r) => r.includes('渡辺 優樹') || r.includes('渡辺 優')) && s !== シート[0]
  );
  assert.ok(外した, '含めない記録のシートがある');
  assert.ok(外した.rows.every((r) => !r.includes('渡辺 優樹')));
  assert.strictEqual(書き出す内容(記録たち, 条件).人数, 1);
});

test('同じ名前の人が 2 人いても、それぞれの学年・性別・期で書く（番号で引く）', () => {
  const 同名 = [
    { id: 'd1', name: '田中 実', grade: 4, gender: '男子', termKi: 50 },
    { id: 'd2', name: '田中 実', grade: 1, gender: '女子', termKi: 53 },
  ];
  const 記録 = {
    id: 'sd',
    date: new Date(2026, 7, 3, 10).getTime(),
    archers: [{ id: 'x', name: '田中 実', memberId: 'd2', marks: ['○', '×', '○', '○'] }],
  };
  const 条件 = { 範囲: 'all', 現役たち: 同名, 卒業生たち: [] };
  const [標準] = 書き出しのシートを作る([記録], { ...条件, 形: 'standard' }, 同名).シートたち;
  assert.deepStrictEqual(標準.rows[0].slice(2, 6), ['田中 実', '1年', '女子', 53]);
  const [印刷] = 書き出しのシートを作る([記録], { ...条件, 形: 'matrix' }, 同名).シートたち;
  assert.deepStrictEqual(印刷.rows[0].slice(0, 2), ['田中 実', '1年']);
});

test('印刷向け：別の年の同じ月日が並ぶときだけ、列の見出しに年も書く', () => {
  const 作る = (年) => ({
    id: 's' + 年,
    date: new Date(年, 3, 1, 10).getTime(),
    archers: [{ id: 'x', name: '山田 太郎', memberId: 'm1', marks: ['○', '×', '○', '○'] }],
  });
  const 見出し = (記録たち) =>
    書き出しのシートを作る(記録たち, { 範囲: 'all', 形: 'matrix' }, 名簿).シートたち[0].headers.slice(5);
  assert.deepStrictEqual(見出し([作る(2026)]), ['4月1日']);
  assert.deepStrictEqual(見出し([作る(2026), 作る(2025)]), ['2025年4月1日', '2026年4月1日']);
});
