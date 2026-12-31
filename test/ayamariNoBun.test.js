// 誤りの文を画面に出すとき、英語の文をそのまま出さない（src/ayamariNoBun.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const { 画面に出せる文, つながらない文 } = require('../src/ayamariNoBun');

const 誤り = (文, 符号) => Object.assign(new Error(文), 符号 ? { code: 符号 } : {});

test('アプリが投げた日本語の文は、そのまま出す', () => {
  assert.equal(画面に出せる文(誤り('入力内容を確認してください'), '代わり'), '入力内容を確認してください');
  assert.equal(画面に出せる文('個人IDを読めませんでした', '代わり'), '個人IDを読めませんでした');
});

test('英語の文は代わりの文にする。通信の誤りは、電波のことを伝える', () => {
  assert.equal(
    画面に出せる文(誤り('Firebase: Error (auth/internal-error).', 'auth/internal-error'), '代わり'),
    '代わり'
  );
  assert.equal(
    画面に出せる文(誤り('Missing or insufficient permissions.', 'permission-denied'), '代わり'),
    '代わり'
  );
  for (const 一つ of [
    誤り('Firebase: Error (auth/network-request-failed).', 'auth/network-request-failed'),
    誤り('Failed to get document because the client is offline.', 'unavailable'),
    new TypeError('Failed to fetch'),
    new TypeError('Load failed'),
  ])
    assert.equal(画面に出せる文(一つ, '代わり'), つながらない文);
});

test('文が無い・上流の住所が混ざった文は、代わりの文にする', () => {
  for (const 一つ of [
    null,
    undefined,
    {},
    new Error(''),
    誤り('Error fetching from https://example.com/v1: 上限です'),
  ])
    assert.equal(画面に出せる文(一つ, '代わり'), '代わり');
});
