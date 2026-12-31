'use strict';
// 記録の形の指示文（○× を書かせない版）の検査。ocrKatachi.test.js（ノートの形）とは別
const test = require('node:test');
const assert = require('node:assert/strict');
const { 記録の形の指示文 } = require('../src/ocrPrompts');

test('形の指示文は ○× を書かせず、ncells・x0・x1 を求める', () => {
  const 文 = 記録の形の指示文({ 向き: '右から' });
  assert.ok(!/"cells":\[/.test(文), 'cells の例を出さない');
  assert.match(文, /"ncells":10/);
  assert.match(文, /"x0":120,"x1":480/);
  assert.match(文, /等間隔に割り振らないでください/);
});

test('端末が数えた人数を渡すと、板ごとの人数を必ず合わせるよう頼む', () => {
  const 文 = 記録の形の指示文({ 列の数たち: [8, 8] });
  assert.match(文, /1つ目は 8 人、2つ目は 8 人/);
});

// 書き方（2026-12-15）：Gemini Decision が見分けた 1 マスの射数を渡すと、その書き方だけの説明にし、cellStyle を決めて書く
const fs = require('node:fs');
const path = require('node:path');
test('書き方を渡さなければ今までどおり（2 通りの説明・cellStyle は AI が決める）', () => {
  const 文 = 記録の形の指示文({ 向き: '右から' });
  assert.match(文, /【表の形は2通りあります】/);
  assert.match(文, /cellStyle は、1つのマスに何射ぶん入るかです/);
  assert.match(文, /ノートは4/);
  assert.match(文, /手書きのノートの見開き/);
});

test('書き方 2射（板・黒板・大会の用紙）：板の説明だけ・cellStyle は "2射"・ノートの話を出さない', () => {
  const 文 = 記録の形の指示文({ 向き: '右から', 書き方: '2射' });
  assert.match(文, /ホワイトボード・黒板・大会の記録用紙のどれかです（機械で見分け済み）/);
  assert.match(文, /cellStyle は必ず "2射"/);
  assert.match(文, /・cellStyle は "2射" です。/);
  assert.ok(!/表の形は2通り|ノート|1射/.test(文), 'ノート・1射の話を出さない');
});

test('書き方 1射（ノート・紙）：ノートの説明・cellStyle は "1射"・出力の例も 1射', () => {
  const 文 = 記録の形の指示文({ 向き: '右から', 書き方: '1射' });
  assert.match(文, /手書きのノートか紙の記録です（機械で見分け済み）/);
  assert.match(文, /・cellStyle は "1射" です。/);
  assert.match(文, /"cellStyle":"1射"/);
  assert.match(文, /手書きのノートの見開き/);
  assert.ok(!/表の形は2通り|"2射"/.test(文));
});

test('書き方ごとの文は、測った指示文（hakari の nisha・issha）と同じ（手元にあるときだけ）', (t) => {
  const 置き場 = path.join(__dirname, '../../hakari/keishiki/shiji');
  if (!fs.existsSync(置き場)) return t.skip('hakari が無い');
  const 揃える = (s) => s.replace(/\r\n/g, '\n').split('\n').filter((l) => !/^4\. 日付を探したか|^あなたは弓道/.test(l)).join('\n').trim();
  for (const [書き方, 名] of [['2射', 'nisha'], ['1射', 'issha']]) {
    const 測った = 揃える(fs.readFileSync(path.join(置き場, 名 + '.txt'), 'utf8'));
    const 今 = 揃える(記録の形の指示文({ 向き: '右から', 書き方 }));
    assert.equal(今, 測った, 名);
  }
});
