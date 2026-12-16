'use strict';
// 記録表の書き方を Gemini Decision に聞く（src/ocr/kakikata.js。2026-12-15）
const test = require('node:test');
const assert = require('node:assert');
const { 書き方を見分ける, 書き方を決める, 判定の体 } = require('../src/ocr/kakikata');

const 答え = (並び) => Object.fromEntries(並び.map(([n, i], 番) => [`k${番 + 1}`, { probabilities: { nisha: n, issha: i, nashi: Math.max(0, 1 - n - i) } }]));

test('確からしさの和の差が 2 以上なら決め、届かなければ決めない', () => {
  assert.equal(書き方を決める(答え(Array(9).fill([0.9, 0.1]))).書き方, '2射');
  assert.equal(書き方を決める(答え(Array(9).fill([0.1, 0.8]))).書き方, '1射');
  // 差 1.8（割れた）→ 決めない
  assert.equal(書き方を決める(答え([[0.6, 0.4], [0.6, 0.4], [0.6, 0.4], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.6, 0.4], [0.6, 0.4], [0.6, 0.4]])).書き方, '');
  // 印がほとんど写っていない
  assert.equal(書き方を決める(答え(Array(9).fill([0.05, 0.05]))).書き方, '');
  assert.equal(書き方を決める(undefined).書き方, '');
});

test('体は切り抜きごとに字と写真・問いを 1 つずつ（模型は gemini-decision-2）', () => {
  const 体 = 判定の体(['a', 'b', 'c']);
  assert.equal(体.model, 'gemini-decision-2');
  assert.equal(体.input.length, 6);
  assert.deepStrictEqual(Object.keys(体.questions), ['k1', 'k2', 'k3']);
  assert.deepStrictEqual(Object.keys(体.questions.k1.criteria), ['nisha', 'issha', 'nashi']);
  assert.equal(体.input[1].data, 'a');
});

test('中継の /v1beta/decisions に送り、答えから決める', async () => {
  const 送った = [];
  const 結果 = await 書き方を見分ける('写真', {
    切る: async (b, m, 分け) => Array(分け * 分け).fill('切'),
    送る: async (道, init) => {
      送った.push({ 道, 体: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ answers: 答え(Array(9).fill([0.1, 0.85])) }) };
    },
  });
  assert.equal(結果.書き方, '1射');
  assert.equal(送った[0].道, '/v1beta/decisions');
  assert.equal(Object.keys(送った[0].体.questions).length, 9);
});

test('失敗・断られた・待ちきれないときは書き方を決めない（投げない）', async () => {
  const 切る = async () => Array(9).fill('切');
  assert.equal((await 書き方を見分ける('写真', { 切る, 送る: async () => ({ ok: false, status: 429 }) })).書き方, '');
  assert.equal((await 書き方を見分ける('写真', { 切る, 送る: async () => { throw new Error('つながらない'); } })).書き方, '');
  assert.equal((await 書き方を見分ける('写真', { 切る: async () => { throw new Error('Canvas'); }, 送る: async () => ({}) })).書き方, '');
  const 遅い = await 書き方を見分ける('写真', { 切る, 待つ長さ: 30, 送る: (道, init) => new Promise((ok, 断る) => init.signal.addEventListener('abort', () => 断る(new Error('やめた')))) });
  assert.equal(遅い.書き方, '');
  assert.match(遅い.訳, /待ちきれなかった|やめた/);
});
