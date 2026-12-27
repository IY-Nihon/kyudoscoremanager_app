'use strict';

const test = require('node:test');
const assert = require('node:assert');
const 登 = require('../src/touroku');

test('リンクの設定：団体名・種類・メールを住所に入れて運ぶ', () => {
  const 設定 = 登.リンクの設定('https://example.web.app/', { 団体名: '○○弓道部 A&B', 種類: '大学', メール: 'a+b@x.jp' });
  assert.equal(設定.handleCodeInApp, true);
  const 読んだ = 登.リンクを読む(設定.url + '&apiKey=k&oobCode=c&mode=signIn&lang=ja');
  assert.deepEqual(読んだ, { 団体名: '○○弓道部 A&B', 種類: '大学', メール: 'a+b@x.jp', リンクのログインか: true });
});

test('リンクを読む：登録の印が無い住所・壊れた住所は null', () => {
  assert.equal(登.リンクを読む('https://example.web.app/record'), null);
  assert.equal(登.リンクを読む('こわれた'), null);
  assert.equal(登.リンクを読む('https://example.web.app/?touroku=1&d=x').リンクのログインか, false);
});

test('印を外した住所：登録とリンクの印だけを外す', () => {
  assert.equal(登.印を外した住所('https://x.app/?touroku=1&d=a&s=b&e=c&mode=signIn&oobCode=z&apiKey=k&lang=ja'), '/');
  assert.equal(登.印を外した住所('https://x.app/?otameshi=1&touroku=1&e=c'), '/?otameshi=1');
});

test('送り直しまで：60 秒あける', () => {
  assert.equal(登.送り直しまで(11_000, 1_000), 50);
  assert.equal(登.送り直しまで(61_000, 1_000), 0);
  assert.equal(登.送り直しまで(5_000, null), 0);
  assert.equal(登.送り直しまで(0, 5_000), 0, '時計が戻っても待たせない');
});

test('リンクの誤りの文：期限切れ・使用済みは送り直しへ', () => {
  assert.equal(登.リンクの誤りの文({ code: 'auth/invalid-action-code' }).期限切れ, true);
  assert.equal(登.リンクの誤りの文({ code: 'auth/expired-action-code' }).期限切れ, true);
  assert.equal(登.リンクの誤りの文({ code: 'auth/network-request-failed' }).期限切れ, false);
});

test('送れなかった文：受け付けないアドレスは、送り直しではなく別のアドレスへ。ほかはリンクの誤りの文と同じ', () => {
  const 文 = 登.送れなかった文({ code: 'auth/invalid-email' });
  assert.match(文, /別のメールアドレス/);
  assert.doesNotMatch(文, /リンク|もう一度/);
  for (const 誤り of [{ code: 'auth/too-many-requests' }, { code: 'auth/network-request-failed' }, { 見せる文: '断り' }, null])
    assert.equal(登.送れなかった文(誤り), 登.リンクの誤りの文(誤り).文);
});

test('Google で作ろうとしたらもう団体があった：団体ID と団体名を添えて、作らずに入ったと知らせる（12/13 本人「出す」）', () => {
  const { Googleでもう団体がある文 } = require('../src/touroku');
  assert.equal(
    Googleでもう団体がある文({ 団体ID: '123456', 団体名: '○○弓道部' }),
    'このメールアドレスの団体（団体ID 123456「○○弓道部」）がもうあるので、新しくは作らずにその団体に入りました。1 つのメールアドレスで作れる団体は 1 つです。'
  );
  // 団体名が読めなかったときは名前を外す
  assert.equal(
    Googleでもう団体がある文({ 団体ID: '123456', 団体名: '' }),
    'このメールアドレスの団体（団体ID 123456）がもうあるので、新しくは作らずにその団体に入りました。1 つのメールアドレスで作れる団体は 1 つです。'
  );
});
test('メールのリンクの頁：種類を読み、登録のリンクは同じ住所の戻り先へだけ移す', () => {
  const { メールのリンクを読む, 登録の続きの住所 } = require('../src/touroku');
  assert.equal(メールのリンクを読む('https://a.app/?mode=verifyEmail&oobCode=x').種類, 'verifyEmail');
  assert.equal(メールのリンクを読む('https://a.app/?mode=verifyEmail'), null);
  assert.equal(メールのリンクを読む('https://a.app/?mode=nanika&oobCode=x'), null);
  const 戻り先 = 'https://a.app/?touroku=1&d=%E9%83%A8&e=a%40b.jp';
  const 読んだ = メールのリンクを読む(`https://a.app/?mode=signIn&oobCode=c&apiKey=k&lang=ja&continueUrl=${encodeURIComponent(戻り先)}`);
  const 先 = 登録の続きの住所(読んだ, 'https://a.app');
  const 登 = require('../src/touroku').リンクを読む(先);
  assert.deepEqual(登, { 団体名: '部', 種類: '', メール: 'a@b.jp', リンクのログインか: true });
  assert.equal(登録の続きの住所(読んだ, 'https://other.app'), null, '別の住所へは飛ばさない');
});
