// 個人ID の形（src/kojinId.js）。6 字（I・L・O・0・1 を除く大文字と数字）。4 桁は 12/3 から使えない
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const 個 = require('../src/kojinId');

test('使う字に見間違えやすい字（I・L・O・0・1）が無い', () => {
  for (const 字 of 'ILO01') assert.ok(!個.使う字.includes(字), 字);
  assert.equal(個.使う字.length, 31);
});

test('作った ID は 6 字で、使っている ID と重ならない', () => {
  const 使用中 = [];
  for (let 回 = 0; 回 < 200; 回++) {
    const id = 個.個人IDを作る(使用中);
    assert.match(id, 個.新しい形);
    assert.ok(!使用中.includes(id));
    使用中.push(id);
  }
  assert.throws(() => 個.個人IDを作る([], {}), /乱数/);
});

test('4 桁はもう使えない（12/3 から。12/4 に期限の日付を外した）。逆引き表には載せておく', () => {
  assert.equal(個.使える個人IDか('1234'), false);
  assert.equal(個.使える個人IDか('K7MP3X'), true);
  assert.equal(個.使える個人IDか('k7mp3x'), false, '小文字はそろえてから');
  assert.equal(個.使える個人IDか('IL0O1A'), false);
  assert.equal(個.個人IDの形か('1234'), true);
  assert.equal(個.個人IDの形か('あ'), false);
});

test('決まり：4 桁の証はいつでも止める（legacyIdUsable は外した）', () => {
  const 決まり = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
  assert.doesNotMatch(決まり, /function legacyIdUsable/, '期限の過ぎた legacyIdUsable が残っている');
  // 4 桁で入った証は止める（isClaimedMember）。6 字の形は、証を書く中継が確かめる
  //（kyudo-chukei の /kojin。決まりは端末に証を書かせない）
  assert.match(
    決まり,
    /&& !string\(claim\(\)\.data\.get\('personalId', ''\)\)\.matches\('\^\[0-9\]\{4\}\$'\)/,
    '4 桁の証を止めていない'
  );
  assert.match(
    決まり,
    /match \/member_claims\/\{uid\} \{[^}]*allow create, update: if false;/,
    '端末が証を書ける'
  );
});
