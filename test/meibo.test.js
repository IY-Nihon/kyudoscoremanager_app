// 名簿の貼り付け：ファイルを字にする・送らない列を外す・AI の答えを確かめる（2026-12-29）。名前はどれも架空
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ファイルを字にする, 送る字にする } = require('../src/meiboMoji');
const 読 = require('../src/meiboYomitori');
const 学 = require('../src/gakunen');
const { zipSync, strToU8 } = require('fflate');

const 大学 = 学.決まりを作る('univ4', {});
const 字 = (文) => new Uint8Array(Buffer.from(文, 'utf8'));

/** 小さな xlsx。マスは { 番地: 字 } */
function xlsx(シートたち) {
  const 共有 = [];
  const 袋 = {};
  シートたち.forEach((シート, 番) => {
    const 行たち = {};
    for (const [番地, 値] of Object.entries(シート.マス)) {
      共有.push(値);
      const 行 = 番地.replace(/\D/g, '');
      行たち[行] = (行たち[行] || '') + `<c r="${番地}" t="s"><v>${共有.length - 1}</v></c>`;
    }
    袋[`xl/worksheets/sheet${番 + 1}.xml`] = strToU8(
      `<worksheet><sheetData>${Object.entries(行たち)
        .map(([行, 中]) => `<row r="${行}">${中}</row>`)
        .join(
          ''
        )}</sheetData>${(シート.結合 || []).map((一つ) => `<mergeCell ref="${一つ}"/>`).join('')}</worksheet>`
    );
  });
  袋['xl/sharedStrings.xml'] = strToU8(
    `<sst>${共有.map((値) => (値.startsWith('<') ? `<si>${値}</si>` : `<si><t>${値}</t></si>`)).join('')}</sst>`
  );
  袋['xl/workbook.xml'] = strToU8(
    `<workbook><sheets>${シートたち
      .map(
        (シート, 番) =>
          `<sheet name="${シート.題}" sheetId="${番 + 1}"${シート.隠す ? ' state="hidden"' : ''} r:id="r${番 + 1}"/>`
      )
      .join('')}</sheets></workbook>`
  );
  袋['xl/_rels/workbook.xml.rels'] = strToU8(
    `<Relationships>${シートたち.map((_, 番) => `<Relationship Id="r${番 + 1}" Target="worksheets/sheet${番 + 1}.xml"/>`).join('')}</Relationships>`
  );
  return zipSync(袋);
}

test('Excel：結合した学年を全員に入れ、漢字の読みは混ぜず、隠したシートと連絡先の列は読まない', () => {
  const 出 = ファイルを字にする(
    '名簿.xlsx',
    xlsx([
      {
        題: '部員',
        マス: {
          A1: '学年',
          B1: '氏名',
          C1: '電話番号',
          A2: '1年',
          B2: '<t>山田 太郎</t><rPh sb="0" eb="2"><t>ヤマダ</t></rPh>',
          C2: '090-0000-0001',
          B3: '佐藤 &amp; 花子',
          C3: '090-0000-0002',
        },
        結合: ['A2:A3'],
      },
      { 題: '昔', 隠す: true, マス: { A1: '鈴木 一郎' } },
    ])
  );
  assert.equal(出, '学年\t氏名\n1年\t山田 太郎\n1年\t佐藤 & 花子');
});

test('Excel：シートが 2 枚なら、シートの名を付ける（学年ごとに分けた名簿）', () => {
  const 出 = ファイルを字にする(
    '名簿.xlsx',
    xlsx([
      { 題: '1年', マス: { A1: '山田 太郎' } },
      { 題: '2年', マス: { A1: '林 蓮' } },
    ])
  );
  assert.equal(出, '■ 1年\n山田 太郎\n\n■ 2年\n林 蓮');
});

test('CSV：Shift_JIS も UTF-8（BOM つき）も読む', () => {
  // 「氏名,学年」「林,1」の Shift_JIS
  const sjis = new Uint8Array([
    0x8e, 0x81, 0x96, 0xbc, 0x2c, 0x8a, 0x77, 0x94, 0x4e, 0x0d, 0x0a, 0x97, 0xd1, 0x2c, 0x31,
  ]);
  assert.equal(ファイルを字にする('a.csv', sjis), '氏名\t学年\n林\t1');
  assert.equal(
    ファイルを字にする('a.csv', 字('\uFEFF氏名,備考\n"林, 蓮","a""b"')),
    '氏名\t備考\n林, 蓮\ta"b'
  );
});

test('開いた大きさは合わせて 20MB まで。シートを重ねた小さなファイルで端末を固まらせない', () => {
  const fflate = require('fflate');
  // 1 枚 8MB（1 枚だけなら上限の内）のシートを 4 枚重ねる。縮めた大きさは数十 KB
  const 重い = strToU8(`<worksheet>${' '.repeat(8 * 1024 * 1024)}</worksheet>`);
  const 袋 = fflate.unzipSync(xlsx([{ 題: '名簿', マス: { A1: '氏名' } }]));
  for (let 番 = 2; 番 <= 5; 番++) 袋[`xl/worksheets/sheet${番}.xml`] = 重い;
  const 中身 = zipSync(袋);
  assert.ok(中身.length < 1024 * 1024, '縮めた大きさは小さいはず');
  const 元の = fflate.unzipSync;
  let 開いた = 0;
  fflate.unzipSync = (...引数) => {
    const 出 = 元の(...引数);
    開いた = Object.values(出).reduce((和, 一つ) => 和 + 一つ.length, 0);
    return 出;
  };
  try {
    require('../src/meiboMoji').xlsxを開く(中身);
  } finally {
    fflate.unzipSync = 元の;
  }
  assert.ok(開いた > 0 && 開いた <= 20 * 1024 * 1024, `開いた大きさ ${開いた}`);
});

test('読めないファイルは、画面にそのまま出せる文で断る', () => {
  assert.throws(
    () => ファイルを字にする('名簿.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])),
    /\.xlsxで保存し直す/
  );
  assert.throws(() => ファイルを字にする('名簿.pdf', 字('%PDF')), /Excel（.xlsx）とCSV/);
  assert.throws(
    () => ファイルを字にする('こわれた.xlsx', new Uint8Array([0x50, 0x4b, 1, 2])),
    /文字を読めませんでした。/
  );
  assert.throws(() => ファイルを字にする('空.csv', 字('')), /文字を読めませんでした。/);
});

test('送る字：貼った表の連絡先の列と、文の中の電話・メール・郵便番号を外す。名前・学年・期・日付は残す', () => {
  const 出 = 送る字にする(
    '氏名\t住所\t学年\n山田 太郎\t東京都千代田区1-1\t1\n\n林 蓮 09000000001 ren@example.com 〒100-0001 2年 79期 4/1'
  );
  assert.equal(出, '氏名\t学年\n山田 太郎\t1\n\n林 蓮    2年 79期 4/1');
});

test('学年に直す：団体の種類に無い学年・決められない学年は空（1 年とみなさない）', () => {
  const 種 = (id) => 学.決まりを作る(id, {});
  for (const [字, 決まり, 値] of [
    ['1年', 大学, 1],
    ['２年生', 大学, 2],
    ['三年', 大学, 3],
    ['4', 大学, 4],
    ['B4', 大学, 4],
    ['学部2年', 大学, 2],
    ['M1', 大学, null],
    ['高2', 大学, null],
    ['5年', 大学, null],
    ['', 大学, null],
    ['専攻科1年', 大学, null],
    ['79期', 大学, null],
    ['M1', 種('univGrad'), 5],
    ['高2', 種('school3'), 2],
    ['高2', 種('ikkan6'), 5],
    ['中3', 種('ikkan6'), 3],
    ['2年', 種('ikkan6'), null],
    ['本科5年', 種('kosen5'), 5],
  ])
    assert.equal(読.学年に直す(字, 決まり), 値, `${字}（${決まり.種類}）`);
});

const 人 = (name, grade = '1年', gender = '') => ({ name, grade, gender });
const 見る = (members, 元, 足す = {}) =>
  読.答えを確かめる({ members, excluded: 足す.excluded, questions: 足す.questions }, 元, {
    決まり: 大学,
    名簿: 足す.名簿,
  });

test('確かめる：名簿に無い名前・もういる人は、初めから外しておく', () => {
  const { 行たち } = 見る(
    [人('山田 太郎', '1年', '男'), 人('幻 太郎'), 人('林 蓮')],
    '山田太郎 1年 男\n林 蓮 1年',
    {
      名簿: [{ name: '林　蓮' }],
    }
  );
  assert.deepEqual(
    行たち.map((行) => [行.名前, 行.学年, 行.性別, 行.外す]),
    [
      ['山田 太郎', 1, '男子', false],
      ['幻 太郎', 1, '未設定', true],
      ['林 蓮', 1, '未設定', true],
    ]
  );
  assert.match(行たち[1].注意, /元の名簿に無い/);
  assert.match(行たち[2].注意, /同じ名前の人がいます/);
});

test('確かめる：AI が外した人は訳つきで外して並べ、名簿に無い名前は出さない', () => {
  const { 行たち } = 見る([人('山田 太郎')], '山田 太郎 1年\n林 蓮 退部', {
    excluded: [
      { name: '林 蓮', reason: '退部' },
      { name: '居ない 人', reason: 'OB' },
    ],
  });
  assert.equal(行たち.length, 2);
  assert.deepEqual(
    [行たち[1].名前, 行たち[1].学年, 行たち[1].外す, 行たち[1].注意],
    ['林 蓮', null, true, '退部']
  );
});

test('確かめる：AI が落とした人・合計と合わない人数を知らせる', () => {
  const 表 = '氏名\t学年\t備考\n山田 太郎\t1\t初心者\n林 蓮\t1\t経験者\n合計 2名';
  const 落とした = 見る([人('山田 太郎')], 表).知らせ;
  assert.match(落とした[0], /2人とありますが、読み取ったのは1人/);
  assert.match(落とした[1], /林 蓮/);
  assert.deepEqual(見る([人('山田 太郎'), 人('林 蓮')], 表).知らせ, []);
  // 姓と名を別の行に書いた名簿は、抜けたことにしない
  assert.deepEqual(見る([人('山田 太郎')], '1年\n山田\n太郎').知らせ, []);
});

test('答えを取り出す：考えの字・```json を外し、崩れた形は null', () => {
  const 返り = (...parts) => ({ candidates: [{ content: { parts } }] });
  assert.deepEqual(
    読.答えを取り出す(返り({ text: '考え', thought: true }, { text: '```json\n{"members":[]}\n```' })),
    { members: [] }
  );
  assert.equal(読.答えを取り出す(返り({ text: '{"members":[' })), null);
  assert.equal(読.答えを取り出す({}), null);
});

test('見出しの無い名簿でも、電話・メール・住所を字の形で外す。名前と学年は残す（2026-12-29）', () => {
  const { 送る字にする } = require('../src/meiboMoji');
  const 詰 = (字) => 送る字にする(字).replace(/ +/g, ' ').trim();
  for (const 連絡先 of [
    '090-1234-5678',
    '09012345678',
    '０９０−１２３４−５６７８',
    '(03)1234-5678',
    '03(1234)5678',
    '9012345678',
    '+81 90-1234-5678',
    'taro＠example.com',
    'taro@example.com',
    '〒100-0001',
    '東京都千代田区丸の内1-1-1',
    '神奈川県横浜市西区みなとみらい２丁目３番',
  ])
    assert.equal(詰(`山田 太郎 ${連絡先} 1年`), '山田 太郎 1年', 連絡先);
  for (const 名簿 of [
    '中村 太郎 2-1',
    '町田市子 3年',
    '01 山田 太郎 2年',
    '2026年4月1日現在\n1年 京都 花子',
    '04 4 2304 佐藤 太郎',
    '01234 2 2304 佐藤 太郎',
    '2026-04-01 1008 佐藤 太郎 4年',
    '東京都市大学 弓道部\n1年 市川 都築',
    '広島県立〇〇高校 2年 村田 蓮',
  ])
    assert.equal(送る字にする(名簿), 名簿);
});

test('表の題や中身の「連絡先」で、名前や備考の列を外さない（2026-12-29）', () => {
  const { 送る字にする } = require('../src/meiboMoji');
  const 表 = (...行たち) => 行たち.map((行) => 行.join('\t')).join('\n');
  const 中 = [
    ['氏名', '学年', '電話'],
    ['山田 太郎', '1', '090-1234-5678'],
  ];
  for (const 題 of [
    ['部員連絡先', '', ''],
    ['連絡先', '', ''],
    ['部員名簿・連絡先', '部員名簿・連絡先', '部員名簿・連絡先'],
    ['緊急連絡先一覧', '2026年度', ''],
  ])
    assert.match(送る字にする(表(題, ...中)), /氏名\t学年\n山田 太郎\t1$/, 題[0]);
  assert.equal(
    送る字にする(表(['氏名', '学年', '備考'], ['山田 太郎', '1', '連絡先変更'], ['林 蓮', '2', '退部'])),
    表(['氏名', '学年', '備考'], ['山田 太郎', '1', '連絡先変更'], ['林 蓮', '2', '退部'])
  );
  // 二段の見出しは、上の段でも下の段でも外す
  assert.equal(
    送る字にする(
      表(
        ['部員', '部員', '保護者', '保護者'],
        ['氏名', '学年', '氏名', '続柄'],
        ['山田 太郎', '1', '山田 一郎', '父']
      )
    ),
    表(['部員', '部員'], ['氏名', '学年'], ['山田 太郎', '1'])
  );
});

test('表の並びがいろいろでも、名前と学年を消さず、住所の列を送らない（2026-12-29 厳しい見直し）', () => {
  const { 送る字にする } = require('../src/meiboMoji');
  const 表 = (...行たち) => 行たち.map((行) => 行.join('\t')).join('\n');
  const 住所 = '千代田区1-1';
  const 注 = ['注', '意'];
  for (const [題, 字, 残る, 消える] of [
    [
      '下の表は列の並びが違う',
      表(['氏名', '学年', '電話'], ['山田 太郎', '1', 'x'], ['番号', '学年', '氏名'], ['1', '2', '林 蓮']),
      ['山田 太郎', '林 蓮'],
      ['x'],
    ],
    [
      '下の表にだけ住所',
      表(['氏名', '学年', ''], ['山田 太郎', '1', ''], ['氏名', '学年', '住所'], ['林 蓮', '2', 住所]),
      ['林 蓮'],
      [住所],
    ],
    [
      '題の横に日付',
      表(['緊急連絡先', '', '2026/4/1'], ['学年', '氏名', '電話'], ['3', '山田 太郎', 'x']),
      ['山田 太郎', '学年', '3\t'],
      ['x'],
    ],
    [
      '見出しが 8 行目',
      表(注, 注, 注, 注, 注, 注, 注, ['氏名', '住所'], ['山田 太郎', 住所]),
      ['山田 太郎'],
      [住所],
    ],
    ['見出しが「部員住所」', 表(['氏名', '部員住所'], ['山田 太郎', 住所]), ['山田 太郎'], [住所]],
    [
      '途中に 1 マスの行',
      表(['氏名', '学年', '住所'], ['山田 太郎', '1', 住所], ['2年'], ['林 蓮', '2', 住所]),
      ['林 蓮', '2年'],
      [住所],
    ],
    [
      '備考の「連絡先変更」',
      表(['生徒氏名', '備考'], ['山田 太郎', '連絡先変更'], ['林 蓮', '退部']),
      ['退部'],
      [],
    ],
    ['見出しが無く、備考に「メール不可」', 表(['山田 太郎', 'メール不可'], ['林 蓮', '退部']), ['退部'], []],
  ]) {
    const 出 = 送る字にする(字);
    for (const 片 of 残る) assert.ok(出.includes(片), `${題}：${片} が消えた → ${出}`);
    for (const 片 of 消える) assert.ok(!出.includes(片), `${題}：${片} が残った → ${出}`);
  }
});

test('長い字を貼っても固まらない（前は英数字 20 万字で 53 秒）', () => {
  const { 送る字にする } = require('../src/meiboMoji');
  for (const 字 of ['a'.repeat(1e5), '東京都市'.repeat(25000), '0'.repeat(1e5), '+81' + '9-'.repeat(5e4)]) {
    const 始め = Date.now();
    送る字にする(字);
    assert.ok(Date.now() - 始め < 2000, 字.slice(0, 8));
  }
});

test('Excel の「Unicode テキスト」（UTF-16）を読む', () => {
  const { ファイルを字にする } = require('../src/meiboMoji');
  const 中身 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('氏名\t学年\n山田 太郎\t1', 'utf16le')]);
  assert.equal(ファイルを字にする('a.txt', new Uint8Array(中身)), '氏名\t学年\n山田 太郎\t1');
});

test('AI が作った学年・性別・2 人目は使わない', () => {
  const { 答えを確かめる } = require('../src/meiboYomitori');
  const 決まり = require('../src/gakunen').決まりを作る('univGrad', {});
  const 見る = (members, 字) =>
    答えを確かめる({ members, excluded: [], questions: [] }, 字, { 決まり }).行たち;
  const 人 = { name: '山田 太郎', grade: '3年', gender: '男' };
  assert.deepEqual([見る([人], '山田 太郎')[0].学年, 見る([人], '山田 太郎')[0].性別], [null, '未設定']);
  assert.deepEqual([見る([人], 'Ⅲ 山田 太郎 ♂')[0].学年, 見る([人], 'Ⅲ 山田 太郎 ♂')[0].性別], [3, '男子']);
  assert.deepEqual(
    見る([人, 人], '3年 山田 太郎 男').map((行) => 行.外す),
    [false, true]
  );
  assert.deepEqual(
    見る([人, 人], '3年 山田 太郎 男\n3年 山田 太郎 男').map((行) => 行.外す),
    [false, false]
  );
});

test('表の題を「読み取れていない人」と知らせない。名字だけの阿部・服部は知らせる', () => {
  const { 残った行 } = require('../src/meiboYomitori');
  assert.deepEqual(残った行('部員連絡先\n緊急連絡先一覧\n弓道部\n山田 太郎\n服部', ['山田 太郎']), ['服部']);
});

test('空の行・空白入りの見出し・長い見出しでも、住所の列を送らない（2026-12-29 3 回目の見直し）', () => {
  const { 送る字にする } = require('../src/meiboMoji');
  const 表 = (...行たち) => 行たち.map((行) => 行.join('\t')).join('\n');
  const 住所 = '千代田区1-1';
  const 空 = ['', '', ''];
  for (const [題, 字, 名前たち] of [
    [
      '空の行のあとも同じ表',
      表(['氏名', '学年', '住所'], ['山田 太郎', '1', 住所], 空, ['林 蓮', '2', 住所]),
      ['山田 太郎', '林 蓮'],
    ],
    ['空白入りの見出し', 表(['氏\u3000名', '住\u3000所'], ['山田 太郎', 住所]), ['山田 太郎']],
    ['長い見出し', 表(['氏名', '緊急連絡先（保護者の携帯番号）'], ['山田 太郎', 住所]), ['山田 太郎']],
    [
      '空の行の下に「氏名」の無い別の表',
      表(
        ['氏名', '学年', '住所'],
        ['山田 太郎', '1', 住所],
        空,
        ['番号', '学年', '生徒'],
        ['1', '2', '林 蓮']
      ),
      ['山田 太郎', '林 蓮'],
    ],
  ]) {
    const 出 = 送る字にする(字);
    for (const 名 of 名前たち) assert.ok(出.includes(名), `${題}：${名} が消えた → ${出}`);
    assert.ok(!出.includes(住所), `${題}：住所が残った → ${出}`);
  }
});

test('記号で区切った名前を「元の名簿に無い」としない。両方に書かれた人は外すほうに合わせる（2026-12-29）', () => {
  const { 答えを確かめる } = require('../src/meiboYomitori');
  const 決まり = require('../src/gakunen').決まりを作る('univGrad', {});
  const 見る = (members, excluded, 字) =>
    答えを確かめる({ members, excluded, questions: [] }, 字, { 決まり }).行たち;
  for (const [元, 名] of [
    ['山田、太郎', '山田 太郎'],
    ['山田,太郎', '山田 太郎'],
    ['李・明', '李 明'],
    ['葛\u{E0100}城 花', '葛城 花'],
  ])
    assert.equal(見る([{ name: 名, grade: '1年' }], [], `1年 ${元}`)[0].外す, false, 元);
  const 林 = { name: '林 蓮', grade: '1年' };
  const 退部 = { name: '林 蓮', reason: '退部' };
  assert.deepEqual(
    見る([林], [退部], '1年 林 蓮 退部').map((行) => [行.外す, 行.注意]),
    [[true, '退部']]
  );
  assert.deepEqual(
    見る([林], [退部], '1年 林 蓮\n2年 林 蓮 退部').map((行) => 行.外す),
    [false, true]
  );
  assert.deepEqual(見る([null, 1, { name: '…' }], [null], '…'), []);
  // 見出しだけの行を「読み取れていない人」と言わない
  const { 残った行 } = require('../src/meiboYomitori');
  assert.deepEqual(残った行('先輩\n林 蓮\n現役\n退部者\n佐藤 花子', ['林 蓮']), ['佐藤 花子']);
  // ほかの人の名前の中に、同じ字の並びがある
  const 東海林 = { name: '東海林 蓮', grade: '2年' };
  const 字 = '1年 林 蓮 退部\n2年 東海林 蓮';
  assert.deepEqual(
    見る([林, 東海林], [退部], 字).map((行) => [行.名前, 行.外す]),
    [
      ['林 蓮', true],
      ['東海林 蓮', false],
    ]
  );
  assert.deepEqual(
    見る([林, 林, 東海林], [], 字).map((行) => 行.外す),
    [false, true, false]
  );
});

test('確かめる画面の並び：足りない人を上に集め、学年ごとに分ける。直している人は元の組に置く（2026-12-29 案A）', () => {
  const { 組に分ける, 組の鍵 } = require('../src/meiboYomitori');
  const { 決まりを作る } = require('../src/gakunen');
  const 大学 = 決まりを作る('univ4', {});
  const 人 = (鍵, 学年, 名前 = 鍵, 外す = false) => ({ 鍵, 名前, 学年, 外す });
  const 並び = (行たち, 決まり, 開いた) =>
    組に分ける(行たち, 決まり, 開いた).map((組) => [組.鍵, 組.人たち.map((行) => 行.鍵).join('')]);
  const 行たち = [
    人('a', 2),
    人('b', 0),
    人('c', 1),
    人('d', null),
    人('e', 1, ' '),
    人('f', 1, 'f', true),
    人('g', 2),
  ];
  assert.deepEqual(並び(行たち, 大学), [
    ['名前', 'e'],
    ['学年', 'd'],
    [1, 'c'],
    [2, 'ag'],
    [0, 'b'],
  ]);
  // 2 年の a を直していて、1 年に変えた・名前を消した途中。完了 までは 2 年のまま
  const 途中 = 行たち.map((行) => (行.鍵 === 'a' ? { ...行, 学年: 1, 名前: '' } : 行));
  assert.deepEqual(並び(途中, 大学, { 鍵: 'a', 組: 組の鍵(行たち[0], 大学) })[3], [2, 'ag']);
  assert.deepEqual(並び([人('a', 0), 人('b', null)], 決まりを作る('club', {})), [['全員', 'ab']]);
  assert.deepEqual(並び([人('a', 6)], 大学), [['学年', 'a']], '学年が無くなっても落ちない');
});

test('Excel：空の字を <si/> と書くファイルでも、あとの名前がずれない（12/30 の読み直しで見つけた）', () => {
  const { zipSync, strToU8 } = require('fflate');
  const 字 = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>氏名</t></si><si/><si ><t/></si><si><t>山田 太郎</t></si></sst>',
    'xl/worksheets/sheet1.xml':
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>' +
      '<c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row></sheetData></worksheet>',
  };
  const 中身 = zipSync(Object.fromEntries(Object.entries(字).map(([道, 値]) => [道, strToU8(値)])));
  assert.deepEqual(require('../src/meiboMoji').xlsxを開く(中身)[0].表, [['氏名', '', '', '山田 太郎']]);
});

test('名前を直した・外した人を戻したあとの注意：重なりが無くなれば消え、メンバーにいる名前にすれば出る（2027-01-01）', () => {
  const 読 = require('../src/meiboYomitori');
  const 人 = (name, 足す = {}) => ({ name, grade: '1', gender: '男', ...足す });
  const { 行たち } = 読.答えを確かめる(
    { members: [人('山田 太郎'), 人('山田 太郎'), 人('佐藤'), 人('高木')], excluded: [] },
    '山田 太郎 男 1年\n山田 太郎 男 1年\n佐藤 男 1年\n高木 男 1年',
    { 名簿: [{ name: '高木' }] }
  );
  const 名簿 = [{ name: '高木' }, null, {}];
  const 注意 = (並び) => 並び.map((行) => 行.注意);
  const 重なり = '名簿に同じ名前が2人以上います';
  assert.deepEqual(注意(行たち), [重なり, 重なり, '', '同じ名前の人がいます']);
  const 変える = (並び, 番, 変更) =>
    読.注意を見直す(
      並び.map((行, i) => (i === 番 ? { ...行, ...変更 } : 行)),
      名簿
    );
  // 片方の名前を直すと、もう片方の注意も消える
  const 直した = 変える(行たち, 1, { 名前: '山田 次郎' });
  assert.deepEqual(注意(直した), ['', '', '', '同じ名前の人がいます']);
  // メンバーにいる人・ほかの行と同じ名前にすると出る。空にしたら出さない（名前の無い組に並ぶ）
  assert.deepEqual(注意(変える(直した, 2, { 名前: '高木' })).slice(2), [
    '同じ名前の人がいます',
    '同じ名前の人がいます',
  ]);
  assert.deepEqual(注意(変える(直した, 2, { 名前: '山田　次郎' })).slice(0, 3), ['', 重なり, 重なり]);
  assert.equal(変える(直した, 2, { 名前: ' ' })[2].注意, '');
  // 外してある人の訳はそのまま。戻しても、まだ同じ名前の人がいるので残る
  assert.equal(変える(直した, 3, { 外す: false })[3].注意, '同じ名前の人がいます');
  // 元の名簿に無い名前の注意は、名前を直すまで残る
  const 無い = [{ 鍵: 'a', 名前: '林', 読んだ名前: '林', 外す: false, 注意: '元の名簿に無い名前です' }];
  assert.equal(読.注意を見直す(無い, [])[0].注意, '元の名簿に無い名前です');
  assert.equal(読.注意を見直す([{ ...無い[0], 名前: '小林' }], [])[0].注意, '');
});
