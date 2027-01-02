/**
 * チャットボットに渡す成績の集計の検査。
 *
 *   npm test
 *
 * 元は模型に「名前|率|的中/総」を人数ぶん並べて渡し、並べ替えも
 * 絞り込みも模型にさせていた。数字の取り違えはそこで起きるので、
 * 数えるのも並べるのもここで済ませ、その正しさをここで押さえる。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 全員の成績 } = require('../src/chatStats');

const 人 = (name, o) => Object.assign({ id: name, name, grade: 1 }, o);
const 記録 = (date, archers) => ({ date, archers });
const 射手 = (o) => Object.assign({ id: 'x', name: '', marks: [], memberId: null }, o);

test('的中と射数を数える（○と×だけ数え、空欄は数えない）', () => {
  const r = 全員の成績(
    [人('山田')],
    [記録(1000, [射手({ memberId: '山田', marks: ['○', '×', '', '○'] })])],
    {}
  );
  assert.equal(r.一覧[0].的中, 2);
  assert.equal(r.一覧[0].射数, 3, '空欄は射数に数えない');
  assert.equal(r.一覧[0].的中率, 66.7);
});

test('途中交代のぶんは、交代した人の側に数える', () => {
  const r = 全員の成績(
    [人('山田'), 人('田中')],
    [
      記録(1000, [
        射手({
          memberId: '山田',
          name: '山田',
          marks: ['○', '○', '×', '×'],
          substitutions: { 2: '田中' },
          substitutionIds: { 2: '田中' },
        }),
      ]),
    ],
    { 並び: '名前' }
  );
  const 見る = (名) => r.一覧.find((x) => x.名前 === 名);
  assert.equal(見る('山田').射数, 2, '交代までが山田の射');
  assert.equal(見る('山田').的中, 2);
  assert.equal(見る('田中').射数, 2, '交代からが田中の射');
  assert.equal(見る('田中').的中, 0);
});

test('順位を付けて返す。率が同じなら、たくさん引いた人が上', () => {
  const r = 全員の成績(
    [人('少ない'), 人('多い')],
    [
      記録(1000, [
        射手({ memberId: '少ない', marks: ['○', '×'] }),
        射手({ memberId: '多い', marks: ['○', '×', '○', '×', '○', '×', '○', '×'] }),
      ]),
    ],
    {}
  );
  assert.equal(r.一覧[0].名前, '多い', '同率なら射数の多い人が上');
  assert.equal(r.一覧[0].順位, 1);
  assert.equal(r.一覧[1].順位, 2);
});

test('3射だけの100%が、たくさん引いた人を追い越さない（最小射数）', () => {
  const 記録たち = [
    記録(1000, [
      射手({ memberId: 'まぐれ', marks: ['○', '○', '○'] }),
      射手({ memberId: '本命', marks: Array(40).fill('○').concat(Array(10).fill('×')) }),
    ]),
  ];
  const 素 = 全員の成績([人('まぐれ'), 人('本命')], 記録たち, {});
  assert.equal(素.一覧[0].名前, 'まぐれ', '素のままなら率で上に来る');

  const 絞る = 全員の成績([人('まぐれ'), 人('本命')], 記録たち, { 最小射数: 10 });
  assert.equal(絞る.一覧[0].名前, '本命', '最小射数で外せる');
  assert.equal(絞る.射数が足りず外した人数, 1);
});

test('期間で絞れる', () => {
  const r = 全員の成績(
    [人('山田')],
    [
      記録(1000, [射手({ memberId: '山田', marks: ['○', '○'] })]),
      記録(9000, [射手({ memberId: '山田', marks: ['×', '×'] })]),
    ],
    { 期間: { 始め: 5000, 終わり: 10000 } }
  );
  assert.equal(r.数えた記録, 1);
  assert.equal(r.一覧[0].的中, 0, '期間の外は数えない');
});

test('件数で上位だけ返せる', () => {
  const r = 全員の成績(
    [人('a'), 人('b'), 人('c')],
    [
      記録(1000, [
        射手({ memberId: 'a', marks: ['○', '○'] }),
        射手({ memberId: 'b', marks: ['○', '×'] }),
        射手({ memberId: 'c', marks: ['×', '×'] }),
      ]),
    ],
    { 件数: 2 }
  );
  assert.equal(r.一覧.length, 2);
  assert.equal(r.人数, 3, '外した人数ではなく、絞る前の人数を伝える');
});

test('一度も引いていない人は一覧に出さない', () => {
  const r = 全員の成績(
    [人('引いた'), 人('休み')],
    [記録(1000, [射手({ memberId: '引いた', marks: ['○'] })])],
    {}
  );
  assert.equal(r.一覧.length, 1);
  assert.equal(r.一覧[0].名前, '引いた');
});

test('団体全体の的中率も返す（模型に足し算をさせない）', () => {
  const r = 全員の成績(
    [人('a'), 人('b')],
    [記録(1000, [射手({ memberId: 'a', marks: ['○', '×'] }), 射手({ memberId: 'b', marks: ['○', '○'] })])],
    {}
  );
  assert.equal(r.全体.的中, 3);
  assert.equal(r.全体.射数, 4);
  assert.equal(r.全体.的中率, 75);
});

test('氏名では拾わない。部員IDの無い射は誰の成績にも入らない', () => {
  // 以前は氏名でも拾っていたため、分析画面の順位（IDだけで判定）と数字が
  // 食い違っていた。同姓同名や異体字（渡邊／渡辺）で別人を同一視する危険もある
  const r = 全員の成績(
    [人('山田 太郎')],
    [記録(1000, [射手({ memberId: null, name: '山田太郎', marks: ['○'] })])],
    {}
  );
  assert.equal(r.一覧.length, 0, '氏名だけで入った射を部員の成績に混ぜている');
});

test('部員IDが付いていれば、氏名が違っていても数える', () => {
  // 改名したあとの古い記録でも、IDで正しくその人に付く
  const 本人 = 人('山田太郎');
  const r = 全員の成績(
    [本人],
    [記録(1000, [射手({ memberId: 本人.id, name: '旧姓太郎', marks: ['○', '×'] })])],
    {}
  );
  assert.equal(r.一覧[0].射数, 2);
});

test('記録が無くても落ちない', () => {
  const r = 全員の成績([人('山田')], [], {});
  assert.equal(r.一覧.length, 0);
  assert.equal(r.全体.的中率, null);
});

// ── 足した道具の検査 ──────────────────────────────────────────
const { 出欠の集計, 記録をさがす, 射位ごとの成績 } = require('../src/chatStats');

test('出欠：出席・遅刻・早退は「来た」に数え、欠席と分けて率を出す', () => {
  const r = 出欠の集計(
    [人('山田')],
    [
      { date: 1, attendance: { 山田: 'present' } },
      { date: 2, attendance: { 山田: 'late' } },
      { date: 3, attendance: { 山田: 'early' } },
      { date: 4, attendance: { 山田: 'absent' } },
    ],
    {}
  );
  const x = r.一覧[0];
  assert.equal(x.出席, 1);
  assert.equal(x.遅刻, 1);
  assert.equal(x.早退, 1);
  assert.equal(x.欠席, 1);
  assert.equal(x.来た回数, 3, '遅刻・早退も来たうちに数える');
  assert.equal(x.出席率, 75);
});

test('出欠：出欠を付けていない記録は数に入れない', () => {
  // 全員欠席として数えると、出席率が実態より低く出る
  const r = 出欠の集計(
    [人('山田')],
    [{ date: 1, attendance: { 山田: 'present' } }, { date: 2 }, { date: 3, attendance: {} }],
    {}
  );
  assert.equal(r.出欠を付けた記録の件数, 1);
  assert.equal(r.出欠が付いていない記録の件数, 2);
  assert.equal(r.一覧[0].出席率, 100, '付いていない回で率が下がってはいけない');
});

test('出欠：一度も名前が出ない人は一覧に出さない', () => {
  const r = 出欠の集計([人('山田'), 人('幽霊')], [{ date: 1, attendance: { 山田: 'present' } }], {});
  assert.equal(r.一覧.length, 1);
  assert.equal(r.一覧[0].名前, '山田');
});

test('出欠：正規練習日があれば、出欠画面と同じく練習日ごとに数える（記録に出ていれば来た、無ければ欠席）', () => {
  // 9 月に記録が 2 件しか無い団体で「来た回数 2 回・出席率 100%」が 8 人並んだ（2026-09-20）。
  // 練習日 4 日（1 日は未来）で、山田は 2 日出て 1 日休み
  const 日 = (文) => new Date(文 + 'T10:00:00').getTime();
  const r = 出欠の集計(
    [人('山田'), Object.assign(人('佐藤'), { grade: 2 })],
    [
      { date: 日('2026-09-06'), archers: [{ memberId: '山田' }, { memberId: '佐藤' }] },
      { date: 日('2026-09-13'), archers: [{ memberId: '山田' }] },
    ],
    {
      期間: { 始め: 日('2026-09-01'), 終わり: new Date('2026-09-30').getTime() + 86400000 },
      練習日: { '2026-08-30': {}, '2026-09-06': {}, '2026-09-13': {}, '2026-09-17': {}, '2026-09-27': {} },
      今日: '2026-09-20',
    }
  );
  assert.equal(r.数え方, '練習日');
  assert.equal(r.練習日数, 3, '期間の外の練習日と、まだ来ていない 27 日は数えない');
  const 山田 = r.一覧.find((x) => x.名前 === '山田');
  assert.equal(山田.来た回数, 2);
  assert.equal(山田.欠席, 1, '記録の無い練習日は欠席');
  assert.equal(山田.出席率, 66.7, '分母は今日までの練習日数（未来の 27 日は入れない）');
  const 佐藤 = r.一覧.find((x) => x.名前 === '佐藤');
  assert.equal(佐藤.来た回数, 1);
  assert.equal(佐藤.出席率, 33.3);
  assert.equal(r.一覧[0].名前, '山田', '出席率の順');
});

test('出欠：期間に一度も来ていない人は順位に入れず、別に返す。性別・学年で絞れる（2026-10 の AI のログ）', () => {
  // 「欠席が多いのは誰」の上位が、106 日中 106 回欠席の人（コーチ・もう来ていない部員）で埋まっていた。
  // 「男子で欠席が多いのは誰」には、絞る道具が無くて答えられなかった
  const 日 = (文) => new Date(文 + 'T10:00:00').getTime();
  const 部員たち = [
    Object.assign(人('山田'), { gender: 'male', grade: 1 }),
    Object.assign(人('佐藤'), { gender: 'female', grade: 2 }),
    Object.assign(人('鈴木'), { gender: 'male', grade: 2 }),
    Object.assign(人('幽霊'), { gender: 'male', grade: 3 }),
  ];
  const 記録たち = [
    { date: 日('2026-09-06'), archers: [{ memberId: '山田' }, { memberId: '佐藤' }, { memberId: '鈴木' }] },
    { date: 日('2026-09-13'), archers: [{ memberId: '佐藤' }] },
  ];
  const 注文 = {
    期間: { 始め: 日('2026-09-01'), 終わり: new Date('2026-09-30').getTime() + 86400000 },
    練習日: { '2026-09-06': {}, '2026-09-13': {} },
    今日: '2026-09-20',
    並び: '欠席',
  };
  const r = 出欠の集計(部員たち, 記録たち, 注文);
  assert.deepEqual(r.一覧.map((x) => x.名前).sort(), ['佐藤', '山田', '鈴木']);
  assert.deepEqual(r.一度も来ていない人, [{ 名前: '幽霊', 学年: 3, 欠席: 2, 練習日数: 2 }]);

  const 男子 = 出欠の集計(部員たち, 記録たち, Object.assign({}, 注文, { 性別: '男子' }));
  assert.deepEqual(男子.一覧.map((x) => x.名前).sort(), ['山田', '鈴木']);
  assert.equal(男子.一度も来ていない人.length, 1);
  assert.equal(男子.絞り込み.性別, '男子');

  const 二年 = 出欠の集計(部員たち, 記録たち, Object.assign({}, 注文, { 学年: 2 }));
  assert.deepEqual(二年.一覧.map((x) => x.名前).sort(), ['佐藤', '鈴木']);
  assert.equal(二年.一度も来ていない人.length, 0);
  assert.equal(
    出欠の集計(部員たち, 記録たち, Object.assign({}, 注文, { 性別: 'female' })).一覧[0].名前,
    '佐藤'
  );
});

test('出欠：練習日が期間に無ければ、前のまま記録の出欠の印で数える', () => {
  const r = 出欠の集計([人('山田')], [{ date: 1, attendance: { 山田: 'present' } }], {
    練習日: { '2030-01-01': {} },
    期間: { 始め: 0, 終わり: 10 },
  });
  assert.equal(r.数え方, '記録の出欠');
  assert.equal(r.一覧[0].出席率, 100);
});

test('検索：題・覚え書き・目印・出ている人の名前のどれでも見つかる', () => {
  const 記録たち = [
    { id: 's1', date: 1000, title: '春季大会', archers: [] },
    { id: 's2', date: 2000, title: '練習', note: '雨で中断', archers: [] },
    { id: 's3', date: 3000, title: '練習', tags: ['審査'], archers: [] },
    { id: 's4', date: 4000, title: '練習', archers: [{ name: '山田 太郎', marks: [] }] },
  ];
  assert.equal(記録をさがす(記録たち, { 言葉: '大会' }).一覧[0].id, 's1');
  assert.equal(記録をさがす(記録たち, { 言葉: '雨' }).一覧[0].id, 's2');
  assert.equal(記録をさがす(記録たち, { 言葉: '審査' }).一覧[0].id, 's3');
  assert.equal(記録をさがす(記録たち, { 言葉: '山田太郎' }).一覧[0].id, 's4', '空白違いでも見つかる');
});

test('検索：新しい順に返し、件数で絞れる', () => {
  const 記録たち = [
    { id: 'a', date: 1000, title: '練習', archers: [] },
    { id: 'b', date: 3000, title: '練習', archers: [] },
    { id: 'c', date: 2000, title: '練習', archers: [] },
  ];
  const r = 記録をさがす(記録たち, { 言葉: '練習', 件数: 2 });
  assert.equal(r.見つかった件数, 3, '絞る前の件数も伝える');
  assert.deepEqual(
    r.一覧.map((x) => x.id),
    ['b', 'c'],
    '新しい順'
  );
});

test('射位：先頭が大前、最後が落。区切りごとに数え直し、合計は数えない', () => {
  const r = 射位ごとの成績(
    [],
    [
      {
        date: 1000,
        archers: [
          { name: '前', marks: ['○', '○'] },
          { isSeparator: true },
          { name: '中', marks: ['○', '×'] },
          { name: '後', marks: ['×', '×'] },
          { isTotalCalculator: true },
        ],
      },
    ],
    {}
  );
  const 見る = (名) => r.一覧.find((x) => x.名前 === 名);
  assert.equal(見る('前').射位ごと[0].射位, '大前');
  assert.equal(見る('後').射位ごと[0].射位, '落');
  // 区切りより後ろは別の立ち（板が 2 つ写った記録の 2 枚目）。先頭がまた大前
  assert.equal(見る('中').射位ごと[0].射位, '大前', '区切りごとに数え直す');
});

test('射位：同じ人でも、射位ごとに分けて数える', () => {
  const r = 射位ごとの成績(
    [],
    [
      {
        date: 1,
        archers: [
          { name: '山田', marks: ['○', '○'] },
          { name: '他', marks: ['×'] },
        ],
      },
      {
        date: 2,
        archers: [
          { name: '他', marks: ['×'] },
          { name: '山田', marks: ['×', '×'] },
        ],
      },
    ],
    {}
  );
  const 山田 = r.一覧.find((x) => x.名前 === '山田');
  const 位 = Object.fromEntries(山田.射位ごと.map((x) => [x.射位, x.的中率]));
  assert.equal(位['大前'], 100, '大前では2射2中');
  assert.equal(位['落'], 0, '落では2射0中');
  assert.equal(山田.全体の射数, 4);
});

test('射位：名前を指定すると、その人たちだけ返す', () => {
  const r = 射位ごとの成績(
    [],
    [
      {
        date: 1,
        archers: [
          { name: '山田', marks: ['○'] },
          { name: '田中', marks: ['○'] },
        ],
      },
    ],
    { 名前たち: ['山田'] }
  );
  assert.equal(r.一覧.length, 1);
  assert.equal(r.一覧[0].名前, '山田');
});

test('射位：「集計に含めない」にした記録は数えない（全員の成績と揃える）', () => {
  const 記録たち = [
    { date: 1, includeInStats: true, archers: [{ memberId: '山田', name: '山田', marks: ['○', '○'] }] },
    { date: 2, includeInStats: false, archers: [{ memberId: '山田', name: '山田', marks: ['×', '×'] }] },
  ];
  const r = 射位ごとの成績([], 記録たち, {});
  const 山田 = r.一覧.find((x) => x.名前 === '山田');
  assert.equal(山田.全体の射数, 2, '外した記録の射まで数えている');
  assert.equal(山田.全体の的中率, 100);

  // 同じ記録を順位側に渡したときと、射数が一致すること
  const 順位 = 全員の成績([{ id: '山田', name: '山田', grade: 1 }], 記録たち, {});
  assert.equal(順位.一覧[0].射数, 山田.全体の射数, '順位と射位別で射数が食い違う');
});

test('射位：この項目が無い古い記録は、これまでどおり数える', () => {
  const r = 射位ごとの成績([], [{ date: 1, archers: [{ name: '山田', marks: ['○'] }] }], {});
  assert.equal(r.一覧.find((x) => x.名前 === '山田').全体の射数, 1);
});

// ── AI チャットの不具合を洗った（2026-09-20） ──────────────────────────
const { 一人の成績, 名前で選ぶ, 期間にする, 日付の始まり, 日付の終わり } = require('../src/chatStats');

test('期間の日付は端末の時刻で読む（世界標準時で読むと月初の朝練が落ちる）', () => {
  const 始め = 日付の始まり('2026-09-01');
  const d = new Date(始め);
  assert.deepEqual([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()], [2026, 9, 1, 0]);
  const 終わり = 日付の終わり('2026-09-30');
  const e = new Date(終わり + 1);
  assert.deepEqual([e.getFullYear(), e.getMonth() + 1, e.getDate(), e.getHours()], [2026, 10, 1, 0]);
  // 9/1 の朝 8 時の記録が 9 月に入り、10/1 の朝 8 時の記録は入らない
  const 期間 = 期間にする('2026-09-01', '2026-09-30');
  const 朝練 = new Date(2026, 8, 1, 8).getTime();
  const 翌月 = new Date(2026, 9, 1, 8).getTime();
  assert.ok(朝練 >= 期間.始め && 朝練 <= 期間.終わり);
  assert.ok(!(翌月 >= 期間.始め && 翌月 <= 期間.終わり));
  assert.deepEqual(期間にする(undefined, undefined), { 始め: 0, 終わり: Infinity });
});

test('名前で選ぶ：同じ名前が先、無ければ含む・含まれる。2 人以上当たれば決めない', () => {
  const 名簿 = [人('山田 太郎'), 人('山田 花子'), 人('☆鈴木 一郎☆'), 人('田')];
  assert.equal(名前で選ぶ(名簿, '鈴木').人.name, '☆鈴木 一郎☆');
  assert.equal(名前で選ぶ(名簿, '山田太郎').人.name, '山田 太郎', '空白を除いて同じ');
  const 迷う = 名前で選ぶ(名簿, '山田');
  assert.equal(迷う.人, null);
  assert.deepEqual(
    迷う.候補.map((x) => x.name),
    ['山田 太郎', '山田 花子']
  );
  assert.equal(名前で選ぶ(名簿, '').人, null);
});

test('一人の成績：射位は区切りと計を除いた並びで見る（計が末尾でも落を数える）', () => {
  const 日 = (文, 時 = 10) => new Date(文 + 'T' + String(時).padStart(2, '0') + ':00:00').getTime();
  const 名簿 = [人('山田'), 人('佐藤'), 人('鈴木')];
  const 記録たち = [
    {
      id: 's1',
      date: 日('2026-09-13'),
      title: '9/13',
      archers: [
        { memberId: '山田', name: '山田', marks: ['○', '○', '×', '○'] },
        { memberId: '佐藤', name: '佐藤', marks: ['×', '×', '×', '×'] },
        { memberId: '鈴木', name: '鈴木', marks: ['○', '×', '○', '○'] },
        { isTotalCalculator: true, marks: [] },
      ],
    },
    {
      id: 's2',
      date: 日('2026-09-06'),
      title: '9/6',
      archers: [
        { isSeparator: true, marks: [] },
        { memberId: '鈴木', name: '鈴木', marks: ['○', '○', '○', '○'] },
        { memberId: '山田', name: '山田', marks: ['×', '○', '×', '×'] },
      ],
    },
  ];
  const 鈴木 = 一人の成績(名簿, 記録たち, '鈴木');
  assert.equal(鈴木.totalSessions, 2);
  assert.equal(鈴木.ochiHitRate, '75.0%', '9/13 は計を除いた並びの落');
  assert.equal(鈴木.omaeHitRate, '100.0%', '9/6 は区切りの次が大前（2 人なので落は数えない）');
  assert.equal(鈴木.kaichuCount, 1);
  assert.deepEqual(
    鈴木.recentSessionsDetail.map((x) => [x.date, x.position, x.marks, x.result]),
    [
      ['2026-09-13', '落', '○×○○', '3/4'],
      ['2026-09-06', '大前', '○○○○', '4/4'],
    ],
    '日付の新しい順'
  );
  const 山田 = 一人の成績(名簿, 記録たち, '山田');
  assert.equal(山田.firstShotHitRate, '50.0%');
  assert.equal(山田.totalHitRate, '50.0%');
});

test('一人の成績：名簿に無い名前は断り、記録に出ていればゲストの旨。複数当たれば聞き返す', () => {
  const 名簿 = [人('山田 太郎'), 人('山田 花子')];
  const 記録たち = [{ id: 's1', date: 1, archers: [{ name: '相手校 一郎', marks: ['○'] }] }];
  assert.match(一人の成績(名簿, 記録たち, '相手校').error, /ゲスト/);
  assert.equal(一人の成績(名簿, 記録たち, '誰も').error, '選手が見つかりませんでした。');
  const 迷う = 一人の成績(名簿, 記録たち, '山田');
  assert.match(迷う.error, /2 人います/);
  assert.deepEqual(迷う.候補, ['山田 太郎', '山田 花子']);
});

test('射位ごとの成績：名前の絞り込みは短い名前でも当たる', () => {
  const 記録たち = [
    {
      date: 1,
      archers: [
        { memberId: 'n', name: '☆鈴木 一郎☆', marks: ['○', '×'] },
        { memberId: 't', name: '高橋', marks: ['○', '○'] },
      ],
    },
  ];
  const r = 射位ごとの成績([], 記録たち, { 名前たち: ['鈴木'] });
  assert.deepEqual(
    r.一覧.map((x) => x.名前),
    ['☆鈴木 一郎☆']
  );
});

test('一人の成績：期間を渡せばその範囲だけ（皆中も同じ範囲）', () => {
  const 日 = (文) => new Date(文 + 'T10:00:00').getTime();
  const 名簿 = [人('山田')];
  const 記録たち = [
    {
      id: 's1',
      date: 日('2026-08-30'),
      archers: [{ memberId: '山田', name: '山田', marks: ['○', '○', '○', '○'] }],
    },
    {
      id: 's2',
      date: 日('2026-09-06'),
      archers: [{ memberId: '山田', name: '山田', marks: ['×', '×', '×', '○'] }],
    },
  ];
  const 全部 = 一人の成績(名簿, 記録たち, '山田');
  assert.equal(全部.期間, '全期間');
  assert.equal(全部.totalArrows, 8);
  assert.equal(全部.kaichuCount, 1);
  const 九月 = 一人の成績(名簿, 記録たち, '山田', 期間にする('2026-09-01', '2026-09-30'));
  assert.equal(九月.期間, '指定の期間だけ');
  assert.equal(九月.totalArrows, 4);
  assert.equal(九月.totalHitRate, '25.0%');
  assert.equal(九月.kaichuCount, 0);
  assert.equal(九月.totalSessions, 1);
});

test('参加回数：目印で絞った記録に、部員ごとに何回出たかを数える（交代で入った人も、同じ記録は 1 回）', () => {
  const { 参加回数を数える } = require('../src/chatStats');
  const 人たち = [
    { id: 'm1', name: '甲', grade: 2 },
    { id: 'm2', name: '乙', grade: 1 },
    { id: 'm3', name: '丙', grade: 3 },
  ];
  const 記録たち = [
    {
      id: 'r1',
      date: Date.UTC(2026, 8, 1),
      title: '自主練',
      tags: ['#自主稽古'],
      archers: [{ memberId: 'm1' }, { memberId: 'm2' }, { isSeparator: true }],
    },
    {
      id: 'r2',
      date: Date.UTC(2026, 8, 2),
      title: '自主練',
      tags: ['#自主稽古'],
      archers: [{ memberId: 'm1' }, { memberId: 'm1' }],
    },
    { id: 'r3', date: Date.UTC(2026, 8, 3), title: '練習', tags: [], archers: [{ memberId: 'm3' }] },
    {
      id: 'r4',
      date: Date.UTC(2026, 8, 4),
      title: 'x',
      tags: ['#自主稽古'],
      archers: [{ memberId: 'm9', substitutionIds: { 0: 'm3' } }],
    },
  ];
  const 結果 = 参加回数を数える(人たち, 記録たち, { 言葉: '#自主稽古' });
  assert.equal(結果.数えた記録, 3);
  assert.deepEqual(
    結果.一覧.map((行) => [行.名前, 行.回数, 行.順位]),
    [
      ['甲', 2, 1],
      ['乙', 1, 2],
      ['丙', 1, 2], // 同じ回数なら同じ順位
    ],
    '同じ記録に 2 回出ても 1 回。交代で入った人も数える。目印の無い記録は数えない'
  );
});

test('参加回数：記録が 20 件を超えても、全部を数える', () => {
  const { 参加回数を数える } = require('../src/chatStats');
  const 記録たち = Array.from({ length: 30 }, (_, i) => ({
    id: `r${i}`,
    date: 1000 + i,
    title: '自主練',
    tags: ['#自主稽古'],
    archers: [{ memberId: 'm1' }],
  }));
  const 結果 = 参加回数を数える([{ id: 'm1', name: '甲', grade: 1 }], 記録たち, { 言葉: '#自主稽古' });
  assert.equal(結果.一覧[0].回数, 30);
});

test('タグで絞る：含まれる言葉で当てる。# は付けても付けなくてもよい', () => {
  const { タグで絞る } = require('../src/chatStats');
  const 記録たち = [
    { id: 's1', tags: ['#自主稽古'] },
    { id: 's2', tags: ['#試合', '#春季'] },
    { id: 's3', tags: [] },
    { id: 's4' },
  ];
  assert.deepEqual(
    タグで絞る(記録たち, ['自主']).記録たち.map((x) => x.id),
    ['s1'],
    '一部の言葉で当たる'
  );
  assert.deepEqual(
    タグで絞る(記録たち, ['#自主稽古']).記録たち.map((x) => x.id),
    ['s1'],
    '# 付きでも'
  );
  assert.deepEqual(
    タグで絞る(記録たち, '試合').記録たち.map((x) => x.id),
    ['s2'],
    '文字列 1 つでも'
  );
});

test('タグで絞る：複数渡すと、すべてに当たる記録だけ。何も渡さなければ絞らない', () => {
  const { タグで絞る } = require('../src/chatStats');
  const 記録たち = [
    { id: 's2', tags: ['#試合', '#春季'] },
    { id: 's5', tags: ['#試合'] },
  ];
  assert.deepEqual(
    タグで絞る(記録たち, ['試合', '春季']).記録たち.map((x) => x.id),
    ['s2']
  );
  const 絞らない = タグで絞る(記録たち, []);
  assert.equal(絞らない.絞った, false);
  assert.equal(絞らない.記録たち.length, 2);
  assert.equal(タグで絞る(記録たち, ['  ', '#']).絞った, false, '空の言葉は無いのと同じ');
});

test('タグで絞る：当たる記録が無いとき、使えるタグを返す（模型が選び直せる）', () => {
  const { タグで絞る } = require('../src/chatStats');
  const 結果 = タグで絞る(
    [
      { id: 's1', tags: ['#自主稽古'] },
      { id: 's2', tags: ['#試合'] },
    ],
    ['合宿']
  );
  assert.equal(結果.絞った, true);
  assert.equal(結果.当たった件数, 0);
  assert.deepEqual(結果.使えるタグ, ['#自主稽古', '#試合']);
});

test('タグで絞った記録で成績を数えると、そのタグの記録だけの的中率になる', () => {
  const { タグで絞る, 全員の成績 } = require('../src/chatStats');
  const 人 = { id: 'm1', name: '甲', grade: 1 };
  const 記録 = (id, tags, marks) => ({
    id,
    date: 1000,
    tags,
    archers: [{ memberId: 'm1', name: '甲', marks }],
  });
  const 記録たち = [
    記録('s1', ['#自主稽古'], ['○', '○', '×', '○']),
    記録('s2', ['#試合'], ['×', '×', '×', '○']),
  ];
  const 全部 = 全員の成績([人], 記録たち, { 最小射数: 1 });
  const 自主 = 全員の成績([人], タグで絞る(記録たち, ['自主']).記録たち, { 最小射数: 1 });
  assert.equal(全部.一覧[0].射数, 8);
  assert.equal(自主.一覧[0].射数, 4);
  assert.equal(自主.一覧[0].的中, 3);
});

test('タグで絞る：どのタグに当たったかを返す（部分一致なので、複数のタグに当たることがある）', () => {
  const { タグで絞る } = require('../src/chatStats');
  const 記録たち = [
    { id: 's1', tags: ['#正規練習'] },
    { id: 's2', tags: ['#自主練習', '#春季'] },
    { id: 's3', tags: ['#試合'] },
  ];
  const 結果 = タグで絞る(記録たち, ['練習']);
  assert.equal(結果.当たった件数, 2);
  assert.deepEqual(
    結果.当たったタグ,
    ['#正規練習', '#自主練習'],
    '付いていても当たらないタグ（#春季）は入れない'
  );
  assert.deepEqual(タグで絞る(記録たち, []).当たったタグ, []);
});

test('矢所の成績：部員の矢所の着弾位置・まとまり・外れ矢の傾向が正しく計算される', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '山田 太郎', grade: 2 }];
  const 記録たち = [
    {
      id: 's1',
      date: new Date('2026-10-01').getTime(),
      archers: [
        {
          memberId: 'm1',
          name: '山田 太郎',
          marks: ['○', '○', '×', '×'],
          arrowLocations: [
            { x: 0.2, y: -0.3 }, // 右上 ○
            { x: 0.1, y: -0.2 }, // 右上 ○
            { x: 0.5, y: -0.6 }, // 右上（大きく外れ） ×
            { x: 0.4, y: -0.5 }, // 右上（外れ） ×
          ],
        },
      ],
    },
  ];

  const 結果 = 矢所の成績(人たち, 記録たち, '山田 太郎');
  assert.equal(結果.arrowCount, 4);
  assert.equal(結果.hitCount, 2);
  assert.equal(結果.missCount, 2);
  assert.equal(結果.hitRate, '50%');
  assert.equal(結果.overallTrend.direction, '右上寄り');
  assert.ok(結果.overallTrend.grouping.includes('集まり') || 結果.overallTrend.grouping.includes('まとま'));
  assert.equal(結果.missTrend.direction, '右上寄り');
  assert.ok(結果.summaryText.includes('右上寄り'));
});

test('矢所の成績：矢所が無い部員には適切なメッセージが返る', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '佐藤 花子', grade: 1 }];
  const 記録たち = [{ id: 's1', date: 1000, archers: [{ memberId: 'm1', name: '佐藤 花子', marks: ['○'] }] }];
  const 結果 = 矢所の成績(人たち, 記録たち, '佐藤 花子');
  assert.equal(結果.arrowCount, 0);
  assert.ok(結果.message.includes('矢所の記録はありません'));
});

test('矢所の成績：期間やタグ、的の種類で絞り込みができる', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '山田 太郎', grade: 2 }];
  const 記録たち = [
    {
      id: 's1',
      date: new Date('2026-10-01T10:00:00').getTime(),
      tags: ['#自主稽古'],
      archers: [
        {
          memberId: 'm1',
          name: '山田 太郎',
          marks: ['○', '○'],
          arrowLocations: [
            { x: 0.1, y: 0.1, targetType: 'kasumi36' },
            { x: 0.2, y: 0.2, targetType: 'kasumi36' },
          ],
        },
      ],
    },
    {
      id: 's2',
      date: new Date('2026-10-05T10:00:00').getTime(),
      tags: ['#試合'],
      archers: [
        {
          memberId: 'm1',
          name: '山田 太郎',
          marks: ['○', '×'],
          arrowLocations: [
            { x: -0.1, y: -0.1, targetType: 'hoshi24' },
            { x: -0.5, y: -0.5, targetType: 'hoshi24' },
          ],
        },
      ],
    },
  ];

  // 期間で絞る（10/05 だけ）
  const 期間結果 = 矢所の成績(人たち, 記録たち, '山田 太郎', {
    dateFrom: '2026-10-05',
    dateTo: '2026-10-05',
  });
  assert.equal(期間結果.arrowCount, 2);
  assert.equal(期間結果.hitCount, 1);
  assert.equal(期間結果.missCount, 1);

  // タグで絞る（#自主稽古 だけ）
  const タグ結果 = 矢所の成績(人たち, 記録たち, '山田 太郎', { tags: ['自主'] });
  assert.equal(タグ結果.arrowCount, 2);
  assert.equal(タグ結果.hitCount, 2);

  // 的の種類で絞る（hoshi24 だけ）
  const 的結果 = 矢所の成績(人たち, 記録たち, '山田 太郎', { targetType: 'hoshi24' });
  assert.equal(的結果.arrowCount, 2);
  assert.equal(的結果.overallTrend.direction, '左上寄り');
});

test('矢所の成績：交代で途中から引いた射手の矢所が正しく集計される', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [
    { id: 'm1', name: '山田 太郎', grade: 2 },
    { id: 'm2', name: '佐藤 次郎', grade: 1 },
  ];
  const 記録たち = [
    {
      id: 's1',
      date: 1000,
      archers: [
        {
          memberId: 'm2',
          name: '佐藤 次郎',
          marks: ['○', '×', '○', '○'],
          substitutionIds: { 2: 'm1', 3: 'm1' }, // 3本目と4本目は山田
          arrowLocations: [
            { x: 0.1, y: 0.1 }, // 佐藤
            { x: 0.2, y: 0.2 }, // 佐藤
            { x: -0.2, y: -0.2 }, // 山田
            { x: -0.3, y: -0.3 }, // 山田
          ],
        },
      ],
    },
  ];

  const 山田結果 = 矢所の成績(人たち, 記録たち, '山田 太郎');
  assert.equal(山田結果.arrowCount, 2, '交代で引いた2本だけ集計される');
  assert.equal(山田結果.overallTrend.direction, '左上寄り');

  const 佐藤結果 = 矢所の成績(人たち, 記録たち, '佐藤 次郎');
  assert.equal(佐藤結果.arrowCount, 2, '交代前の2本だけ集計される');
  assert.equal(佐藤結果.overallTrend.direction, '右下寄り');
});

test('矢所の成績：皆中（外れ矢なし）と全外れ（的中なし）の傾向が正しく判定される', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '山田 太郎', grade: 2 }];

  // 皆中
  const 皆中記録 = [
    {
      id: 's1',
      date: 1000,
      archers: [
        {
          memberId: 'm1',
          name: '山田 太郎',
          marks: ['○', '○'],
          arrowLocations: [
            { x: 0.05, y: 0.05 },
            { x: 0.08, y: 0.02 },
          ],
        },
      ],
    },
  ];
  const 皆中結果 = 矢所の成績(人たち, 皆中記録, '山田 太郎');
  assert.equal(皆中結果.hitRate, '100%');
  assert.equal(皆中結果.missCount, 0);
  assert.equal(皆中結果.missTrend.direction, 'なし（すべて的中）');
  assert.ok(皆中結果.summaryText.includes('皆中'));

  // 全外れ
  const 全外れ記録 = [
    {
      id: 's2',
      date: 2000,
      archers: [
        {
          memberId: 'm1',
          name: '山田 太郎',
          marks: ['×', '×'],
          arrowLocations: [
            { x: 0.8, y: -0.8 },
            { x: 0.9, y: -0.7 },
          ],
        },
      ],
    },
  ];
  const 全外れ結果 = 矢所の成績(人たち, 全外れ記録, '山田 太郎');
  assert.equal(全外れ結果.hitRate, '0%');
  assert.equal(全外れ結果.hitCount, 0);
  assert.equal(全外れ結果.hitTrend.direction, '的中なし');
  assert.equal(全外れ結果.missTrend.direction, '右上寄り');
});

test('矢所の成績：同姓同名・複数候補やゲスト、不在選手への対応', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [
    { id: 'm1', name: '山田 太郎', grade: 2 },
    { id: 'm2', name: '山田 花子', grade: 1 },
  ];
  const 記録たち = [
    {
      id: 's1',
      date: 1000,
      archers: [{ name: 'ゲスト選手', marks: ['○'], arrowLocations: [{ x: 0, y: 0 }] }],
    },
  ];

  // 複数候補
  const 迷う = 矢所の成績(人たち, 記録たち, '山田');
  assert.match(迷う.error, /2 人います/);
  assert.deepEqual(迷う.候補, ['山田 太郎', '山田 花子']);

  // ゲスト
  const ゲスト = 矢所の成績(人たち, 記録たち, 'ゲスト');
  assert.match(ゲスト.error, /ゲストとして入力されているため/);

  // 不在
  const 不在 = 矢所の成績(人たち, 記録たち, '鈴木');
  assert.equal(不在.error, '選手が見つかりませんでした。');
});

test('矢所の成績：的の中心（星）付近に集まっているときの判定', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '山田 太郎', grade: 2 }];
  const 記録たち = [
    {
      id: 's1',
      date: 1000,
      archers: [
        {
          memberId: 'm1',
          name: '山田 太郎',
          marks: ['○', '○'],
          arrowLocations: [
            { x: 0.02, y: -0.03 },
            { x: -0.01, y: 0.04 },
          ],
        },
      ],
    },
  ];
  const 結果 = 矢所の成績(人たち, 記録たち, '山田 太郎');
  assert.equal(結果.overallTrend.direction, '的の中心付近');
  assert.ok(結果.summaryText.includes('的の中心付近'));
});

test('チームごとの的中：区切りのチーム名ごとに ○× を数え、計の列は数えない。区切りが無ければ null', () => {
  const { チームごとの的中 } = require('../src/chatStats');
  const 記録 = {
    archers: [
      { isSeparator: true, teamName: 'A大' },
      { marks: ['○', '×', '○', ''] },
      { marks: ['○'] },
      { isTotalCalculator: true, marks: ['', ''] },
      { isSeparator: true, teamName: 'B大' },
      { marks: ['×', '×'] },
    ],
  };
  assert.deepStrictEqual(チームごとの的中(記録), [
    { チーム: 'A大', 人数: 2, 的中: 3, 射数: 4, 的中率: '75%' },
    { チーム: 'B大', 人数: 1, 的中: 0, 射数: 2, 的中率: '0%' },
  ]);
  assert.strictEqual(チームごとの的中({ archers: [{ marks: ['○'] }] }), null);
});

test('題で絞る：題・覚え書きの言葉で記録を絞る（全角半角・空白は無視）', () => {
  const { 題で絞る } = require('../src/chatStats');
  const 記録たち = [
    { title: '男子リーグ戦 第五節' },
    { title: '練習', memo: 'リーグ戦の前' },
    { title: '自主練' },
  ];
  assert.strictEqual(題で絞る(記録たち, 'リーグ戦').当たった件数, 2);
  assert.strictEqual(題で絞る(記録たち, '').絞った, false);
});

test('矢所の成績：「統計に含めない」にした記録の矢所は数えない（ほかの集計とそろえる）', () => {
  const { 矢所の成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '山田 太郎', grade: 2 }];
  const 射手 = (o) =>
    Object.assign(
      {
        memberId: 'm1',
        name: '山田 太郎',
        marks: ['○', '×'],
        arrowLocations: [
          { x: 0.1, y: 0.1 },
          { x: 0.5, y: 0.5 },
        ],
      },
      o
    );
  const 記録たち = [
    { id: 's1', date: new Date('2026-10-01').getTime(), archers: [射手()] },
    { id: 's2', date: new Date('2026-10-02').getTime(), includeInStats: false, archers: [射手()] },
  ];
  assert.equal(矢所の成績(人たち, 記録たち, '山田 太郎').arrowCount, 2);
});

test('一人の成績：一射・一手・三射の成績と、いつの記録かを返す（分析の「的中の型」と同じ数え方）', () => {
  // 2026-10-13、画面に「一手 0中／2射」と出ているのに、AI は道具に無くて「見当たらない」と答え、撤回した
  const { 一人の成績: 一人 } = require('../src/chatStats');
  const 日 = (文) => new Date(文 + 'T10:00:00').getTime();
  const 名簿 = [{ id: '柏', name: '柏原' }];
  const 記録たち = [
    {
      id: 'a',
      date: 日('2026-09-01'),
      title: '合宿',
      archers: [{ memberId: '柏', name: '柏原', marks: ['×', '×'] }],
    },
    {
      id: 'b',
      date: 日('2026-09-02'),
      title: '一本',
      archers: [{ memberId: '柏', name: '柏原', marks: ['○'] }],
    },
    {
      id: 'c',
      date: 日('2026-09-03'),
      title: '三本',
      archers: [{ memberId: '柏', name: '柏原', marks: ['○', '×', '○'] }],
    },
    {
      id: 'd',
      date: 日('2026-09-04'),
      title: '四本',
      archers: [{ memberId: '柏', name: '柏原', marks: ['○', '○', '○', '○'] }],
    },
  ];
  const r = 一人(名簿, 記録たち, '柏原');
  assert.equal(r.oneHand.手の数, 1);
  assert.equal(r.oneHand.的中率, '0.0%');
  assert.deepEqual(
    r.oneHand.記録.map((x) => [x.title, x.marks]),
    [['合宿', '××']]
  );
  assert.equal(r.oneHand.型[0].型, '××');
  assert.equal(r.oneShot.射数, 1);
  assert.equal(r.oneShot.的中率, '100.0%');
  assert.deepEqual(
    r.oneShot.記録.map((x) => x.title),
    ['一本']
  );
  assert.deepEqual(
    r.threeShots.記録.map((x) => [x.title, x.marks]),
    [['三本', '○×○']]
  );
  assert.equal(r.threeShots.的中率, '66.7%');
  assert.equal(r.kaichuCount, 1);
});

// ── 記録の要約（getSessionsByDate が AI に渡す形） ──
const { 記録の要約 } = require('../src/chatStats');

test('記録の要約：人ごとの並びと的中数。途中交代は交代した人に、区切りと計の列は数えない', () => {
  const 要約 = 記録の要約({
    id: 'r1',
    date: new Date(2026, 9, 3, 7, 0).getTime(),
    title: '朝練',
    tags: ['#立'],
    archers: [
      { name: '山田', marks: ['○', '×', '○', '○'], substitutions: { 2: '佐藤' } },
      { isSeparator: true, name: 'A大', teamName: 'A大', marks: [] },
      { name: '', marks: ['×', ''] },
      // 計の列に ○× が入っている記録が本番にある。全体の的中率に足さない
      { isTotalCalculator: true, name: '計', marks: ['○', '○', '○', '○'] },
    ],
  });
  assert.strictEqual(要約.date, '2026/10/3');
  assert.strictEqual(要約.archers, '山田:○×(1/2), 佐藤:○○(2/2), ゲスト:×(0/1)');
  assert.strictEqual(要約.totalArrows, 5);
  assert.strictEqual(要約.hitRate, '60.0%');
  assert.deepStrictEqual(要約.tags, ['#立']);
  assert.ok(要約.チームごと, 'チームに分けた記録はチームごとの的中も添える');
});

test('記録の要約：載せない名前は人ごとの一覧から外し、チームも を偽にするとチームごとを添えない', () => {
  const 要約 = 記録の要約(
    {
      id: 'r2',
      date: 0,
      archers: [
        { name: '山田', marks: ['○', '○'], substitutions: { 1: '（他の人）' } },
        { isSeparator: true, name: '---', marks: [] },
      ],
    },
    { 載せない名前: '（他の人）', チームも: false }
  );
  assert.strictEqual(要約.archers, '山田:○(1/1)');
  assert.strictEqual(要約.title, '無題');
  assert.strictEqual(要約.チームごと, undefined);
});

test('題で絞る：覚え書きは保存の項目（note）で当たる（前は memo を見ていて当たらなかった。2026-11-12）', () => {
  const { 題で絞る } = require('../src/chatStats');
  const 記録たち = [
    { id: 'a', title: '練習', note: '審査の前の調整' },
    { id: 'b', title: '練習', note: '' },
  ];
  const r = 題で絞る(記録たち, '審査');
  assert.strictEqual(r.当たった件数, 1);
  assert.strictEqual(r.記録たち[0].id, 'a');
});

test('学年：数字の無い字（全員）は絞らない（前は学年 0 の人だけになった。2026-11-12）', () => {
  const { 人を絞る } = require('../src/chatStats');
  const 部 = [
    { id: '1', name: '甲', grade: 1 },
    { id: '2', name: '乙', grade: 0 },
    { id: '3', name: '丙', grade: 3 },
  ];
  assert.strictEqual(人を絞る(部, { 学年: '全員' }).length, 3);
  assert.strictEqual(人を絞る(部, { 学年: '1年' }).length, 1);
  assert.strictEqual(人を絞る(部, { 学年: 0 }).length, 1);
});

test('計算：全角のカンマは桁の区切り、数字の間の空白は詰めずに断る（2026-11-12）', () => {
  const { 計算する } = require('../src/chatCalc');
  assert.strictEqual(計算する('1，000+1').答え, 1001);
  assert.ok(計算する('1 2 + 3').error);
  assert.strictEqual(計算する('12 + 3').答え, 15);
});

test('聞き返し（2026-12-03 本人）：名前が違えば名前だけ。同じ名前（字の違いだけも）には学年・区分、それでも同じなら最後に来た日を添える', () => {
  const 区分たち = [{ id: 'd1', name: 'A班' }];
  const 名簿 = [
    人('田中 太郎', { id: 't2', grade: 2, divisionIds: ['d1'] }),
    人('田中 太郎', { id: 't1', grade: 1 }),
    人('齋藤 花子', { id: 's1', grade: 3 }),
    人('斎藤 花子', { id: 's2', grade: 3 }),
    人('山田 一郎', { id: 'y1', grade: 2 }),
    人('山田 次郎', { id: 'y2', grade: 2 }),
  ];
  const 記録たち = [
    {
      id: 'r1',
      date: new Date(2026, 10, 3).getTime(),
      archers: [{ memberId: 's1', name: '齋藤 花子', marks: ['○'] }],
    },
    {
      id: 'r2',
      date: new Date(2026, 10, 20).getTime(),
      archers: [{ memberId: 's2', name: '斎藤 花子', marks: ['×'] }],
    },
  ];
  const 選び = { 区分たち };
  // 同姓同名：学年と区分
  const 田中 = 一人の成績(名簿, 記録たち, '田中太郎', undefined, 選び);
  assert.deepEqual(田中.候補, ['田中 太郎（2年・A班）', '田中 太郎（1年）']);
  assert.match(田中.error, /grade/);
  // 「2年の田中」：学年で決まる
  assert.equal(一人の成績(名簿, 記録たち, '田中太郎', undefined, { 区分たち, 絞り: '2年' }).error, undefined);
  assert.equal(一人の成績(名簿, 記録たち, '田中太郎', undefined, { 区分たち, 絞り: 'A班' }).error, undefined);
  assert.equal(一人の成績(名簿, 記録たち, '田中太郎', undefined, { 区分たち, 絞り: '1' }).error, undefined);
  // 字の違いだけで学年も同じ：最後に来た日
  const 斎藤 = 一人の成績(名簿, 記録たち, 'さいとう', undefined, 選び);
  assert.equal(斎藤.error, '選手が見つかりませんでした。', '読みでは引かない');
  const 斎藤2 = 一人の成績(名簿, 記録たち, '斉藤花子', undefined, 選び);
  assert.equal(斎藤2.error, '選手が見つかりませんでした。', '斉と斎は別の字');
  const 斎藤3 = 一人の成績(名簿, [], '斎藤', undefined, 選び);
  assert.deepEqual(斎藤3.候補, [
    '齋藤 花子（3年・まだ記録に出ていない）',
    '斎藤 花子（3年・まだ記録に出ていない）',
  ]);
  const 斎藤4 = 一人の成績(名簿, 記録たち, '斎藤', undefined, 選び);
  assert.deepEqual(斎藤4.候補, [
    '齋藤 花子（3年・最後に来た日 2026年11月3日）',
    '斎藤 花子（3年・最後に来た日 2026年11月20日）',
  ]);
  // 名前が違えば名前だけ（前のまま）
  const 山田 = 一人の成績(名簿, 記録たち, '山田', undefined, 選び);
  assert.deepEqual(山田.候補, ['山田 一郎', '山田 次郎']);
  assert.doesNotMatch(山田.error, /grade/);
});

// 2026-12-19 本人：20 射の記録で立ごとに 2 本だけ引いた人が、一手に出なかった。立（4 マス）ごとに見る
test('一射・一手：20 射の記録でも、立ごとに 2 本だけ引いた立は一手', () => {
  const 名簿 = [{ id: '戸', name: '戸田' }];
  const 記録たち = [
    {
      id: 'a',
      date: new Date('2026-12-01T10:00:00').getTime(),
      title: '練習',
      archers: [
        {
          memberId: '戸',
          name: '戸田',
          marks: ['○', '×', '', '', '○', '×', '', '', '', '○', '', '', '×', '×', '○', '×'],
        },
      ],
    },
  ];
  const { 一人の成績: 一人 } = require('../src/chatStats');
  const r = 一人(名簿, 記録たち, '戸田');
  assert.equal(r.oneHand.手の数, 2);
  assert.equal(r.oneHand.的中率, '50.0%');
  assert.equal(r.oneShot.射数, 1);
});

// 2026-12-19：名簿で名前を直した人の、直す前の射が別の人として並んでいた。ID があれば今の名簿の名前で束ねる
test('射位ごとの成績：名前を直した人は、直す前の記録も今の名前で 1 人に束ねる', () => {
  const { 射位ごとの成績 } = require('../src/chatStats');
  const 人たち = [{ id: 'm1', name: '渡辺 優' }];
  const 記録たち = [
    { date: 1, archers: [{ memberId: 'm1', name: '渡辺 優樹', marks: ['○', '×', '○', '○'] }] },
    { date: 2, archers: [{ memberId: 'm1', name: '渡辺 優', marks: ['×', '×', '○', '○'] }] },
  ];
  const { 一覧 } = 射位ごとの成績(人たち, 記録たち, {});
  assert.deepStrictEqual(
    一覧.map((x) => [x.名前, x.全体の射数]),
    [['渡辺 優', 8]]
  );
});

test('順位は丸める前の率で並べる（分析画面と同じ。69.79% と 69.77% は丸めると同じ 69.8%）', () => {
  const 印 = (中, 総) => Array.from({ length: 総 }, (_, i) => (i < 中 ? '○' : '×'));
  const r = 全員の成績(
    [人('多'), 人('少')],
    [
      記録(1000, [
        射手({ memberId: '多', marks: 印(120, 172) }),
        射手({ memberId: '少', marks: 印(67, 96) }),
      ]),
    ],
    {}
  );
  assert.deepStrictEqual(
    r.一覧.map((行) => 行.名前),
    ['少', '多']
  );
});

test('出欠の集計：前の年度を聞かれたら、まだ入っていなかった今の 1 年生は「一度も来ていない人」にも載せない（2026-12-31）', () => {
  const { 入部の手がかり } = require('../src/attendanceRules');
  const 名簿 = [
    { id: 'n', name: '新人', grade: 1 },
    { id: 'r', name: '留年', grade: 1 },
    { id: 't', name: '三年', grade: 3 },
    { id: 'k', name: '来ない三年', grade: 3 },
  ];
  const 日時 = (年, 月, 日) => new Date(年, 月 - 1, 日, 10).getTime();
  const 記録たち = [
    { date: 日時(2025, 10, 5), archers: [{ memberId: 't' }, { memberId: 'r' }] },
    { date: 日時(2026, 10, 5), archers: [{ memberId: 't' }] },
  ];
  const 注文 = {
    練習日: { '2025-10-05': true, '2025-10-12': true, '2026-10-05': true },
    今日: '2026-12-31',
    手がかり: 入部の手がかり({ lastPromotionYear: 2026, promotionCheck: true }, new Date(2026, 11, 31)),
  };
  const 名 = (並び) => 並び.map((行) => 行.名前).sort();
  const { 期間にする } = require('../src/chatStats');
  const 去年 = 出欠の集計(名簿, 記録たち, { ...注文, 期間: 期間にする('2025-04-01', '2026-03-31') });
  assert.deepEqual(名(去年.一覧), ['三年', '留年']);
  assert.deepEqual(名(去年.一度も来ていない人), ['来ない三年']);
  assert.deepEqual(名(去年.まだ入部していなかった人), ['新人'], '名指しで聞かれたら理由を答えられる');
  // 今年度まで含むなら、今までどおり全員
  const 今まで = 出欠の集計(名簿, 記録たち, { ...注文, 期間: 期間にする('2025-04-01', '2026-12-31') });
  assert.deepEqual(名(今まで.一度も来ていない人), ['新人', '来ない三年']);
  assert.ok(!('まだ入部していなかった人' in 今まで));
});

test('出欠の集計：練習日数に、まだ来ていない予定の日と、記録の無い今日を入れない（2026-12-31）', () => {
  const { 期間にする } = require('../src/chatStats');
  const 記録たち = ['2026-12-24', '2026-12-28'].map((日) => ({
    date: new Date(日 + 'T10:00').getTime(),
    archers: [{ memberId: 't', marks: ['○'] }],
  }));
  const 練習日 = Object.fromEntries(
    ['2026-12-24', '2026-12-28', '2026-12-31', '2027-01-10', '2027-01-12'].map((日) => [日, true])
  );
  const 結果 = 出欠の集計([{ id: 't', name: '三年', grade: 3 }], 記録たち, {
    期間: 期間にする('2026-04-01', '2027-03-31'),
    練習日,
    今日: '2026-12-31',
  });
  assert.equal(結果.一覧[0].練習日数, 2);
  assert.equal(結果.一覧[0].出席率, 100);
  assert.equal(結果.練習日数, 2, '前は予定の日も入れて 5 日と言っていた');
});

test('出欠の集計：数える練習日がまだ無い期間では、全員を「一度も来ていない人」にしない（2026-12-31）', () => {
  const { 期間にする, 出欠を月ごとに } = require('../src/chatStats');
  const 人たち = [{ id: 't', name: '三年', grade: 3 }];
  const 注文 = {
    期間: 期間にする('2027-01-01', '2027-01-31'),
    練習日: { '2027-01-05': true, '2027-01-09': true },
    今日: '2027-01-05',
  };
  const 朝 = 出欠の集計(人たち, [], 注文);
  assert.deepEqual([朝.数え方, 朝.練習日数, 朝.一覧, 朝.一度も来ていない人], ['練習日', 0, [], []]);
  assert.deepEqual(出欠を月ごとに(人たち, [], 注文).一覧, []);
  // 次の日になれば、記録の無い 5 日は欠席
  const 次の日 = 出欠の集計(人たち, [], { ...注文, 今日: '2027-01-06' });
  assert.equal(次の日.練習日数, 1);
  assert.deepEqual(次の日.一度も来ていない人, [{ 名前: '三年', 学年: 3, 欠席: 1, 練習日数: 1 }]);
});
