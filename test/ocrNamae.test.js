/**
 * 名寄せ（src/ocrNamae.js）。Gemini の照合（roster）を主にした決まりと、重なりの扱い。
 * 名前は架空。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { 名簿で名寄せ, 重なりを外す, matchArcherName, 当たった名前 } = require('../src/ocrNamae');

const 名簿 = [
  { id: 'm1', name: '山田 太郎', isAlumni: false },
  { id: 'm2', name: '佐藤 次郎', isAlumni: false },
  { id: 'm3', name: '†鈴木 三郎†', isAlumni: false },
  { id: 'm4', name: '渡辺 四郎', isAlumni: false },
  { id: 'm5', name: '渡邉 五郎', isAlumni: false },
  { id: 'm6', name: '田中 六郎', isAlumni: false },
  { id: 'a1', name: '窪田 七郎', isAlumni: true },
];

test('roster が名簿の表記なら、その人に寄る（記号付きの表記も）', () => {
  assert.strictEqual(名簿で名寄せ('山田', '山田', 名簿).match.id, 'm1');
  assert.strictEqual(名簿で名寄せ('鈴木', '†鈴木', 名簿).match.id, 'm3');
  assert.strictEqual(名簿で名寄せ('山田', '山田(太)', 名簿).match.id, 'm1');
  assert.strictEqual(名簿で名寄せ('山田', '山田 太郎', 名簿).match.id, 'm1');
});

test('roster が null なら、編集距離では寄せない（相手校の選手が部員に化けない）', () => {
  // 文字比較だけだと 近藤 → 佐藤 になっていた（12/22 からは文字比較でも 2 字の 1 字違いは「もしかして」）
  assert.strictEqual(matchArcherName('近藤', 名簿).status, 'ambiguous');
  assert.strictEqual(名簿で名寄せ('近藤', null, 名簿).status, 'guest');
  assert.strictEqual(名簿で名寄せ('田村', null, 名簿).status, 'guest');
  // 完全一致・姓の一致だけは認める（Gemini が見落としても救う）
  assert.strictEqual(名簿で名寄せ('佐藤', null, 名簿).match.id, 'm2');
});

test('roster が無い（古い返事）なら、これまでの文字比較のまま', () => {
  // 12/22 から、2 字の名字の 1 字違い（近藤→佐藤）は文字比較でも決めずに「もしかして」
  assert.strictEqual(名簿で名寄せ('近藤', undefined, 名簿).status, 'ambiguous');
});

test('roster が複数の人に当たるなら「もしかして」', () => {
  const r = 名簿で名寄せ('渡邊', '渡邉', 名簿);
  // 渡邉 → 正規化で 渡辺 になり、渡辺と渡邉の2人に当たる
  assert.strictEqual(r.status, 'ambiguous');
  assert.deepStrictEqual(r.options.map((o) => o.id).sort(), ['m4', 'm5']);
});

test('roster が付いていても、読めた字が名簿の姓と違うなら「もしかして」で止める', () => {
  // 「田」だけ読めて Gemini が 田中 に寄せた／「菊原」を 柏原 に寄せた、は人に決めてもらう
  const r = 名簿で名寄せ('田', '田中', 名簿);
  assert.strictEqual(r.status, 'ambiguous');
  assert.deepStrictEqual(
    r.options.map((o) => o.id),
    ['m6']
  );
  assert.strictEqual(名簿で名寄せ('山由', '山田', 名簿).status, 'ambiguous');
  // 姓と同じなら決まり（氏名まで読めていても）
  assert.strictEqual(名簿で名寄せ('山田太郎', '山田', 名簿).status, 'matched');
});

test('roster が名簿に無い表記（作ったもの）なら、読めた文字で厳しく照合', () => {
  assert.strictEqual(名簿で名寄せ('佐藤', '佐籐', 名簿).match.id, 'm2');
  assert.strictEqual(名簿で名寄せ('近藤', '佐籐', 名簿).status, 'guest');
});

test('空なら empty', () => {
  assert.strictEqual(名簿で名寄せ('', null, 名簿).status, 'empty');
});

test('同じ人に2行が寄ったら、読めた文字が名簿と同じ行を残し、ほかは「もしかして」に落とす', () => {
  const rows = [
    { rawText: '山田', status: 'matched', match: 名簿[0] },
    { rawText: '佐藤', status: 'matched', match: 名簿[1] },
    // 相手校の「山本」を「山田」と読み違えた行（roster も 山田）
    { rawText: '山由', status: 'matched', match: 名簿[0] },
  ];
  const 出 = 重なりを外す(rows);
  assert.strictEqual(出[0].status, 'matched');
  assert.strictEqual(出[1].status, 'matched');
  assert.strictEqual(出[2].status, 'ambiguous');
  assert.deepStrictEqual(
    出[2].options.map((o) => o.id),
    ['m1']
  );
  assert.strictEqual(出[2].rawText, '山由');
});

test('重なり: どちらも読めた文字が名簿と同じなら、先の行を残す', () => {
  const rows = [
    { rawText: '山田', status: 'matched', match: 名簿[0] },
    { rawText: '山田', status: 'matched', match: 名簿[0] },
  ];
  const 出 = 重なりを外す(rows);
  assert.strictEqual(出[0].status, 'matched');
  assert.strictEqual(出[1].status, 'ambiguous');
});

test('異体字：旧字・異体字は新字とみなして照らす。斎と斉・龍と竜・晄と晃は別の字（2026-11-02 に表を見て決めた）', () => {
  const { normalize } = require('../src/ocrNamae');
  assert.strictEqual(normalize('齋木'), '斎木', '齋 は 斎 の旧字（前は 斉 にしていた）');
  assert.strictEqual(normalize('齊木'), '斉木');
  assert.strictEqual(normalize('斎木'), '斎木');
  assert.strictEqual(normalize('龍也'), '龍也');
  assert.strictEqual(normalize('晄'), '晄');
  assert.strictEqual(normalize('濵田 冨士夫'), '浜田富士夫');
  assert.strictEqual(normalize('\uFA10本'), '塚本', '互換の字（見た目が同じ別の符号）');
  assert.strictEqual(normalize('山\uFA11 𠮷男'), '山崎吉男', '4 バイトの字（𠮷）も 1 字として置く');
  // 写真の「齋木」が部員の「斎木」に寄る。名簿に 斎木 と 斉木 の両方がいても取り違えない
  const 二人 = [
    { id: 's1', name: '斎木 一郎', isAlumni: false },
    { id: 's2', name: '斉木 二郎', isAlumni: false },
  ];
  assert.strictEqual(名簿で名寄せ('齋木', '斎木 一郎', 二人).match.id, 's1');
  assert.strictEqual(名簿で名寄せ('斉木', '斉木 二郎', 二人).match.id, 's2');
});

test('当たった名前：名寄せの結果の match から名前を取る（読み取りの改善の記録に残す名前。11/20 まで空だった）', () => {
  assert.strictEqual(当たった名前(matchArcherName('山田', 名簿)), '山田 太郎');
  assert.strictEqual(当たった名前(名簿で名寄せ('佐藤', '佐藤 次郎', 名簿)), '佐藤 次郎');
  // 当たらなかった・迷った・空のマスは空
  assert.strictEqual(当たった名前(名簿で名寄せ('田村', null, 名簿)), '');
  assert.strictEqual(当たった名前(matchArcherName('渡', 名簿)), '');
  assert.strictEqual(当たった名前(matchArcherName('', 名簿)), '');
  assert.strictEqual(当たった名前(undefined), '');
  // 同じ人に寄った 2 行目（もしかして）は空
  const 重なり = 重なりを外す([
    { rawText: '山田', ...matchArcherName('山田', 名簿) },
    { rawText: '山田', ...matchArcherName('山田', 名簿) },
  ]);
  assert.deepStrictEqual(重なり.map(当たった名前), ['山田 太郎', '']);
});

test('姓＋識別子（括弧書き）は異体字でもそろえて照らす。前は 齋藤(健) が別の人（斎藤 光太郎）に決まっていた', () => {
  const 二人 = [
    { id: 'x1', name: '斎藤 光太郎', isAlumni: false },
    { id: 'x2', name: '斎藤 健', isAlumni: false },
    { id: 'x3', name: '山田 太郎', isAlumni: false },
  ];
  assert.strictEqual(matchArcherName('齋藤(健)', 二人).match.id, 'x2');
  assert.strictEqual(matchArcherName('齋藤(光)', 二人).match.id, 'x1');
  // 識別子に当たる人がいなければ、同じ姓の人から選んでもらう（前は 斎藤 光太郎 に決まっていた）
  const r = matchArcherName('齋藤(太)', 二人);
  assert.strictEqual(r.status, 'ambiguous');
  assert.deepStrictEqual(r.options.map((o) => o.id).sort(), ['x1', 'x2']);
});

test('1 字だけの部分一致では決めずに「もしかして」（前は 山 → 山田 太郎 に決まっていた）', () => {
  const r = matchArcherName('山', 名簿);
  assert.strictEqual(r.status, 'ambiguous');
  assert.deepStrictEqual(
    r.options.map((o) => o.id),
    ['m1']
  );
  // 2 字以上の部分一致は今までどおり決める
  assert.strictEqual(matchArcherName('山田太', 名簿).match.id, 'm1');
});

test('照合（roster）の人の 姓(名の頭) と読めた字が同じなら決める（前は「もしかして」で止めていた）', () => {
  assert.strictEqual(名簿で名寄せ('山田(太)', '山田 太郎', 名簿).match.id, 'm1');
  assert.strictEqual(名簿で名寄せ('山田（太）', '山田 太郎', 名簿).match.id, 'm1');
  // 名の頭が違えば「もしかして」のまま
  assert.strictEqual(名簿で名寄せ('山田(次)', '山田 太郎', 名簿).status, 'ambiguous');
  // 異体字でも同じ字とみなす
  const 斎藤 = [{ id: 'x1', name: '斎藤 光太郎', isAlumni: false }];
  assert.strictEqual(名簿で名寄せ('齋藤(光)', '斎藤 光太郎', 斎藤).match.id, 'x1');
});

test('2 字の名字で 1 字だけ違う名前は決めずに「もしかして」に出す（高木→大木。12/22）', () => {
  const 名簿 = [{ id: 'o1', name: '大木 裕翔' }, { id: 't1', name: '田中 一郎' }];
  const r = matchArcherName('高木', 名簿);
  assert.strictEqual(r.status, 'ambiguous');
  assert.deepStrictEqual(r.options.map((x) => x.id), ['o1']);
  assert.strictEqual(当たった名前(r), '');
  // 3 字の名字の 1 字違いは今までどおり寄せる
  assert.strictEqual(matchArcherName('佐々本', [{ id: 's1', name: '佐々木 花子' }]).status, 'matched');
});
