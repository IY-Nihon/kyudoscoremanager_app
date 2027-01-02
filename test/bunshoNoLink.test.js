/**
 * 文書（README・docs/kaeru-mae-ni.md）から指しているファイルが、在ること。
 * 前は名前を変えたファイルを文書が指したまま残り、読んだ人が古い作りを前提に直すおそれがあった（2027-01-02）
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const 根 = path.resolve(__dirname, '..');

for (const 文書 of ['README.md', 'docs/kaeru-mae-ni.md', 'docs/plans/group-types-and-grades.md']) {
  test(`${文書} から指すファイルが在る`, () => {
    const 字 = fs.readFileSync(path.join(根, 文書), 'utf8');
    const 無い = [...字.matchAll(/\]\(([^)\s]+)\)/g)]
      .map((m) => m[1].split('#')[0])
      .filter((先) => 先 && !/^[a-z]+:/i.test(先))
      .filter((先) => !fs.existsSync(path.resolve(根, path.dirname(文書), decodeURIComponent(先))));
    assert.deepEqual([...new Set(無い)], []);
  });
}
