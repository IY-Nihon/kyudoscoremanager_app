// GitHub の E2E で、検査用ブラウザの故障だけをやり直す見分け（scripts/e2e-kowareta.mjs）
const test = require('node:test');
const assert = require('node:assert/strict');

const 作る = (名, 落ちた, ...回) => ({ 名, 落ちた, 回: 回.map(([通った, 故障]) => ({ 通った, 故障 })) });

test('落ちた回の全部に故障の印がある検査だけ、やり直す', async () => {
  const { 分ける } = await import('../scripts/e2e-kowareta.mjs');
  const { やり直す, 本物 } = 分ける([
    作る('通った', false, [true, false]),
    作る('2 回とも故障', true, [false, true], [false, true]),
    作る('1 回は故障、1 回はアプリ', true, [false, true], [false, false]),
    作る('アプリ', true, [false, false], [false, false]),
    作る('一度も流れていない', true),
  ]);
  assert.deepStrictEqual(
    やり直す.map((x) => x.名),
    ['2 回とも故障']
  );
  assert.deepStrictEqual(
    本物.map((x) => x.名),
    ['1 回は故障、1 回はアプリ', 'アプリ', '一度も流れていない']
  );
});

test('故障の印は、ブラウザが書いた文だけに当たる', async () => {
  const { 故障の印 } = await import('../scripts/e2e-kowareta.mjs');
  assert.match('ERROR: WebKit encountered an internal error. This is a WebKit bug.', 故障の印);
  assert.match("g_atomic_rc_box_release_full: assertion 'real_box->magic == G_BOX_MAGIC' failed", 故障の印);
  // 正しく動いた回にも必ず出る行
  assert.doesNotMatch(
    'WebKitWebView is-controlled-by-automation set but automation is not allowed',
    故障の印
  );
  assert.doesNotMatch('locator.click: Timeout 30000ms exceeded.', 故障の印);
});

test('やり直して通った検査：落ちた回の全部に印があれば故障、無ければ「見に行く」', async () => {
  const { 揺れを分ける } = await import('../scripts/e2e-kowareta.mjs');
  const 検査 = (名, 落ちた, 回) => ({ 名, 落ちた, 回: 回.map(([通った, 故障]) => ({ 通った, 故障 })) });
  assert.deepStrictEqual(
    揺れを分ける([
      検査('ずっと通った', false, [[true, false]]),
      検査('ブラウザの故障', false, [
        [false, true],
        [true, false],
      ]),
      検査('印なし', false, [
        [false, false],
        [true, false],
      ]),
      検査('落ちたまま', true, [
        [false, false],
        [false, true],
      ]),
    ]),
    [
      { 名: 'ブラウザの故障', 故障: true },
      { 名: '印なし', 故障: false },
    ]
  );
});
