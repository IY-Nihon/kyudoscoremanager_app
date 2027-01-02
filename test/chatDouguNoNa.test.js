/** AI チャットで動かす道具の名前が、模型に渡す宣言に全部あるか。無い名前は断るので、宣言し忘れると使えなくなる（2027-01-02） */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { 道具の宣言 } = require('../src/chatTools');

test('AIChatBot が動かす道具は、宣言にある', () => {
  const 字 = fs.readFileSync(path.join(__dirname, '../src/AIChatBot.js'), 'utf8');
  const 動かす = new Set([...字.matchAll(/call\.name === '(\w+)'/g)].map((当) => 当[1]));
  const 宣言 = new Set(
    道具の宣言(4)
      .flatMap((組) => 組.functionDeclarations)
      .map((一つ) => 一つ.name)
  );
  assert.ok(動かす.size > 15, '道具の枝を読み取れていない');
  assert.deepEqual(
    [...動かす].filter((名) => !宣言.has(名)),
    []
  );
  assert.deepEqual(
    [...宣言].filter((名) => !動かす.has(名)),
    []
  );
});
