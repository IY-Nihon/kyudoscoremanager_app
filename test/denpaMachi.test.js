'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 届くまで待つ } = require('../src/denpaMachi');

const 短く = { ある: 40, 無い: 5 };

test('届けば true。断られたら、その誤りを投げる', async () => {
  assert.equal(await 届くまで待つ(Promise.resolve(), true, 短く), true);
  await assert.rejects(
    届くまで待つ(Promise.reject(new Error('permission-denied')), true, 短く),
    /permission/
  );
});

test('返事が来なければ、いつまでも待たずに false。電波が無いと分かっているときは早く見切る', async () => {
  const 来ない = new Promise(() => {});
  const 始め = Date.now();
  assert.equal(await 届くまで待つ(来ない, false, { ある: 5000, 無い: 5 }), false);
  assert.ok(Date.now() - 始め < 1000);
  assert.equal(await 届くまで待つ(来ない, true, 短く), false);
});

test('見切ったあとに断られても、受け手の無い誤りにならない', async () => {
  const 出た = [];
  const 受ける = (誤り) => 出た.push(誤り);
  process.on('unhandledRejection', 受ける);
  const 遅れて断られる = new Promise((_, 断る) => setTimeout(() => 断る(new Error('あとから')), 20));
  assert.equal(await 届くまで待つ(遅れて断られる, false, 短く), false);
  await new Promise((r) => setTimeout(r, 40));
  process.off('unhandledRejection', 受ける);
  assert.deepEqual(出た, []);
});
