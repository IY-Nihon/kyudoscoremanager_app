/** 団体の登録のメールを中継に送ってもらう（src/tourokuMail.js。2026-12-28） */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 登録のメールを送る, 中継から登録のメールを送る, 送らない文 } = require('../src/tourokuMail');
const { リンクの誤りの文 } = require('../src/touroku');

const 中身 = { メール: 'bu@school.ac.jp', 団体名: '○○弓道部', 種類: '大学' };
const 中継 = {
  中継のURL: 'https://chukei.example',
  中継がある: () => true,
  添える見出し: async () => ({ 'X-Firebase-AppCheck': 'shirushi' }),
};
const 返事 = (体, status = 200) => async () => new Response(typeof 体 === 'string' ? 体 : JSON.stringify(体), { status });

test('App Check の印を付けて頼み、送れたら true', async () => {
  let 頼み;
  const 送る = async (url, 中) => {
    頼み = { url, ...中 };
    return new Response(JSON.stringify({ 結果: '送った' }));
  };
  assert.strictEqual(await 中継から登録のメールを送る(中身, { 中継, 送る }), true);
  assert.strictEqual(頼み.url, 'https://chukei.example/touroku');
  assert.strictEqual(頼み.headers['X-Firebase-AppCheck'], 'shirushi');
  assert.deepStrictEqual(JSON.parse(頼み.body), 中身);
});

test('中継から送れないときは false（Firebase から送る）', async () => {
  for (const 送る of [
    返事({ 結果: '送れない' }, 503),
    返事({ error: 'この道はありません' }, 404),
    返事({ error: 'ログインの証がありません' }, 401),
    返事({ error: 'この端末の確かめに失敗しました', 印: 'appcheck' }, 401),
    返事('<html>', 502),
    返事('null'),
    返事({ 結果: 'toString' }),
    async () => {
      throw new TypeError('Failed to fetch');
    },
  ])
    assert.strictEqual(await 中継から登録のメールを送る(中身, { 中継, 送る }), false);
  const 呼ばない = () => assert.fail('中継が無いのに呼んだ');
  const 無い = { ...中継, 中継がある: () => false };
  assert.strictEqual(await 中継から登録のメールを送る(中身, { 中継: 無い, 送る: 呼ばない }), false);
});

test('送ってはいけないときは投げ、そのまま見せられる文が付く', async () => {
  for (const [結果, 文] of Object.entries(送らない文)) {
    const 誤り = await 中継から登録のメールを送る(中身, { 中継, 送る: 返事({ 結果 }, 429) }).catch((e) => e);
    assert.deepStrictEqual(リンクの誤りの文(誤り), { 期限切れ: false, 文 });
  }
});

test('登録のメールを数えるのは、Firebase から送れたときだけ（運営は Firebase の 1 日 5 通と比べて見る）', async () => {
  const 流す = async (送る, Firebase = async () => {}) => {
    const 跡 = [];
    const 回数 = { 一つ数える: (名) => 跡.push(名), 数えを送る: () => 跡.push('届ける') };
    const 誤り = await 登録のメールを送る(
      中身,
      async () => {
        跡.push('Firebase');
        await Firebase();
      },
      { 中継, 送る, 回数 }
    ).then(
      () => null,
      (e) => e
    );
    return { 跡, 誤り };
  };
  assert.deepStrictEqual(await 流す(返事({ 結果: '送った' })), { 跡: [], 誤り: null });
  assert.deepStrictEqual(await 流す(返事({ 結果: '送れない' }, 503)), {
    跡: ['Firebase', '登録のメール', '届ける'],
    誤り: null,
  });
  // 送ってはいけないときは、Firebase へも回さない
  const 断り = await 流す(返事({ 結果: '今日はもう' }, 429));
  assert.deepStrictEqual(断り.跡, []);
  assert.strictEqual(断り.誤り.見せる文, 送らない文.今日はもう);
  // Firebase も断ったら数えない。誤りはそのまま渡す（使い切りの案内を出すため）
  const 使い切り = Object.assign(new Error('x'), { code: 'auth/quota-exceeded' });
  const 両方だめ = await 流す(返事({ 結果: '送れない' }, 503), async () => {
    throw 使い切り;
  });
  assert.deepStrictEqual(両方だめ, { 跡: ['Firebase'], 誤り: 使い切り });
});
