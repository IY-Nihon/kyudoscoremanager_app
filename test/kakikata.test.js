'use strict';
// 記録表の書き方を Gemini Decision に聞く（src/ocr/kakikata.js。2026-12-15）
const test = require('node:test');
const assert = require('node:assert/strict');
const { 書き方を見分ける, 書き方を決める, 判定の体 } = require('../src/ocr/kakikata');

const 答え = (nisha, issha) => ({ kaki: { probabilities: { nisha, issha, nashi: Math.max(0, 1 - nisha - issha) } } });

test('確からしさの差が 0.8 以上なら決め、届かなければ決めない', () => {
  assert.equal(書き方を決める(答え(0.95, 0.03)).書き方, '2射');
  assert.equal(書き方を決める(答え(0.04, 0.94)).書き方, '1射');
  // 予備の Decision 1 が外した写真の差は 0.68 まであった → 決めない
  assert.equal(書き方を決める(答え(0.83, 0.15)).書き方, '');
  // 印がほとんど写っていない
  assert.equal(書き方を決める(答え(0.05, 0.05)).書き方, '');
  assert.equal(書き方を決める(undefined).書き方, '');
  assert.equal(書き方を決める({}).書き方, '');
});

test('体は写真 1 枚と問い 1 つ（模型は gemini-decision-2）', () => {
  const 体 = 判定の体('a');
  assert.equal(体.model, 'gemini-decision-2');
  assert.deepStrictEqual(体.input, [{ type: 'image', data: 'a', mime_type: 'image/jpeg', resolution: 'high' }]);
  assert.deepStrictEqual(Object.keys(体.questions), ['kaki']);
  assert.deepStrictEqual(Object.keys(体.questions.kaki.criteria), ['nisha', 'issha', 'nashi']);
});

test('中継の /v1beta/decisions に送り、答えから決める', async () => {
  const 送った = [];
  const 結果 = await 書き方を見分ける('写真', {
    縮める: async () => '縮',
    送る: async (道, init) => {
      送った.push({ 道, 体: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ answers: 答え(0.04, 0.95) }) };
    },
  });
  assert.equal(結果.書き方, '1射');
  assert.equal(送った[0].道, '/v1beta/decisions');
  assert.equal(送った[0].体.input[0].data, '縮');
});

test('失敗・断られた・待ちきれないときは書き方を決めない（投げない）', async () => {
  const 縮める = async () => '縮';
  assert.equal((await 書き方を見分ける('写真', { 縮める, 送る: async () => ({ ok: false, status: 429 }) })).書き方, '');
  assert.equal((await 書き方を見分ける('写真', { 縮める, 送る: async () => { throw new Error('つながらない'); } })).書き方, '');
  assert.equal((await 書き方を見分ける('写真', { 縮める: async () => { throw new Error('Canvas'); }, 送る: async () => ({}) })).書き方, '');
  const 遅い = await 書き方を見分ける('写真', { 縮める, 待つ長さ: 30, 送る: (道, init) => new Promise((ok, 断る) => init.signal.addEventListener('abort', () => 断る(new Error('やめた')))) });
  assert.equal(遅い.書き方, '');
  assert.match(遅い.訳, /待ちきれなかった|やめた/);
});
