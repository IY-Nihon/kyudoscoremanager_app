/** 記録表に出す名前（src/formatMemberName.js）。姓の人数は名簿ごとに 1 回だけ数えて覚える（2027-01-02） */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { formatMemberName } = require('../src/formatMemberName');

test('同じ姓の人がいるときだけ、名の頭を足す', () => {
  const 名簿 = [{ name: '佐藤 湊' }, { name: '佐藤\u3000蓮' }, { name: '山田 太郎' }, { name: '' }, {}];
  assert.equal(formatMemberName('佐藤 湊', 名簿), '佐藤(湊)');
  assert.equal(formatMemberName('佐藤\u3000蓮', 名簿), '佐藤(蓮)');
  assert.equal(formatMemberName(' 山田 太郎 ', 名簿), '山田');
  assert.equal(formatMemberName('佐藤', 名簿), '佐藤');
  assert.equal(formatMemberName('constructor 一', 名簿), 'constructor');
  assert.equal(formatMemberName('', 名簿), '');
  assert.equal(formatMemberName('佐藤 湊', undefined), '佐藤');
});

test('名簿が変わったら数え直す', () => {
  const 前 = [{ name: '佐藤 湊' }];
  assert.equal(formatMemberName('佐藤 湊', 前), '佐藤');
  assert.equal(formatMemberName('佐藤 湊', [...前, { name: '佐藤 蓮' }]), '佐藤(湊)');
  前.push({ name: '佐藤 蓮' });
  assert.equal(formatMemberName('佐藤 湊', 前), '佐藤(湊)');
});
