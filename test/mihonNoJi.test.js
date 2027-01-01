'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const 置き場 = path.join(__dirname, '..', 'src');

test('入力欄の見本の字に、薄い灰を指定しない（暗い画面で、打った字と見分けが付かなくなる）', () => {
  // 2027-01-02：13 か所で指定していて、メンバーの新規登録の「例: 山田 太郎」が、もう打ってあるように見えた。
  // 指定しなければ src/rn.js が 灰 を付ける
  const だめ = [];
  for (const 名 of fs.readdirSync(置き場).filter((一つ) => 一つ.endsWith('.js')))
    fs.readFileSync(path.join(置き場, 名), 'utf8')
      .split(/\r?\n/)
      .forEach((行, 番) => {
        const 指定 = 行.match(/placeholderTextColor=\{(.*)\}/);
        if (指定 && !/^(色|基本色)\.灰$/.test(指定[1])) だめ.push(`${名}:${番 + 1} ${指定[1]}`);
      });
  assert.deepStrictEqual(だめ, []);
});
