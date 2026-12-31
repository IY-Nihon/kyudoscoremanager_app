'use strict';
/**
 * 束の中継の宛先の確かめ（scripts/chukei-atesaki.mjs。書き出しの台本と、配る直前の verify-hosting-bundle.mjs が使う）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const 読む = () => import('../scripts/chukei-atesaki.mjs');
// 束の中の形（src/geminiChukei.js の String(process.env.EXPO_PUBLIC_GEMINI_CHUKEI_URL || '') が置き換わったもの）
const 束 = (宛先) => `const t=String(${JSON.stringify(宛先)}).trim().replace(/\\/+$/,''),r=()=>!!t;`;

test('中継の宛先：接続先の雲と合っていれば通す', async () => {
  const { 中継の宛先の誤り } = await 読む();
  assert.strictEqual(
    中継の宛先の誤り(束('https://kyudo-gemini-chukei.kyudo-chukei.workers.dev'), 'kyudoscoremanager'),
    null
  );
  assert.strictEqual(
    中継の宛先の誤り(束('https://kyudo-gemini-chukei-stg.kyudo-chukei.workers.dev'), 'kyudoscoremanager-stg'),
    null
  );
  assert.strictEqual(
    中継の宛先の誤り(束('http://127.0.0.1:8788'), 'kyudoscoremanager-stg', { 手元: true }),
    null
  );
});

test('中継の宛先：無い（10/17）・本番と検証の取り違え（11/28）・知らない雲は止める', async () => {
  const { 中継の宛先の誤り } = await 読む();
  assert.match(中継の宛先の誤り(束(''), 'kyudoscoremanager'), /見つからない/);
  assert.match(
    中継の宛先の誤り(束('https://kyudo-gemini-chukei-stg.kyudo-chukei.workers.dev'), 'kyudoscoremanager'),
    /来るべき kyudo-gemini-chukei\.kyudo-chukei/
  );
  assert.ok(
    中継の宛先の誤り(束('https://kyudo-gemini-chukei.kyudo-chukei.workers.dev'), 'kyudoscoremanager-stg')
  );
  assert.ok(中継の宛先の誤り(束('http://127.0.0.1:8788'), 'kyudoscoremanager-stg'));
  assert.match(中継の宛先の誤り(束('https://kyudo-gemini-chukei.kyudo-chukei.workers.dev'), 'other'), /不明/);
});
