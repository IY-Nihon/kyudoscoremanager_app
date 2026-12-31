/**
 * ログアウトの確認の文言の検査。
 *
 *   npm test
 *
 * 送れていない記録は、ログアウトしても消さずに端末へ残す（src/unsentStash.js）。
 * 何件が残り、いつ送られるかが文言から分かることが要点。
 * 2026-10-17 までは「未送信の記録を削除してログアウト」しか選べず、記録が消えた。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  保存していない記録があるか,
  logoutMessage,
  logoutButtonLabel,
  logoutButtonsDisabled,
  shouldTrySendFirst,
  段階,
} = require('../src/logoutPrompt');

test('未送信が無ければ、今までどおり尋ねるだけ', () => {
  assert.equal(logoutMessage(段階.確認, 0), 'ログアウトしますか？');
  assert.equal(logoutButtonLabel(段階.確認), 'ログアウト');
  assert.equal(shouldTrySendFirst(段階.確認, 0), false, '送信は試さない');
});

test('未送信があれば、件数と「端末に残す・次に送る」を伝える。消えるとは言わない', () => {
  const 文 = logoutMessage(段階.確認, 3);
  assert.match(文, /3件/, '件数が出る');
  assert.match(文, /この端末に残/, '残すことが分かる');
  assert.match(文, /同じ団体でログインすると送られます/, 'いつ送られるかが分かる');
  assert.doesNotMatch(文, /失われ|削除/, '消える言い方をしない');
  assert.equal(logoutButtonLabel(段階.確認), 'ログアウト');
  assert.equal(shouldTrySendFirst(段階.確認, 3), true, 'まず送信を試す');
});

test('記録画面に保存していない記録があれば、消えることを言う（2026-12-30 本人）', () => {
  const 断り = '記録画面の○×がまだ保存されていません。\nログアウトすると消えます。';
  assert.equal(logoutMessage(段階.確認, 0, true), 断り);
  const 両方 = logoutMessage(段階.確認, 3, true);
  assert.match(両方, /3件.*この端末に残/, '送れていない記録は残ることも言う');
  assert.ok(両方.endsWith(断り));
  assert.equal(logoutMessage(段階.送信中, 3, true), '送信しています...');
});

test('保存していない記録：○×が 1 つでもあれば。名前だけ・空・計の列・ライブの途中は数えない', () => {
  const 射手 = (marks, 足す = {}) => ({ id: 'a', name: '部員1', marks, ...足す });
  assert.equal(保存していない記録があるか({ archers: [射手(['', '○'])] }), true);
  assert.equal(保存していない記録があるか({ archers: [射手(['', ''])] }), false, '名前だけ');
  assert.equal(保存していない記録があるか({ archers: [] }), false);
  assert.equal(保存していない記録があるか({}), false);
  assert.equal(保存していない記録があるか({ archers: [射手(['○'], { isSeparator: true })] }), false);
  assert.equal(
    保存していない記録があるか({ archers: [射手(['○'])], isLiveActive: true }),
    false,
    'ライブの盤面は雲に残る'
  );
});

test('履歴の記録を直している途中：開いただけなら言わない。直した所か、元の盤面に○×があれば言う', () => {
  const 記録 = [{ id: 'a', name: '部員1', marks: ['○', '×'] }];
  const 編集 = (控えの射手) => ({ id: 's1', 開いた射手: 記録, 控え: { archers: 控えの射手 } });
  const 写し = JSON.parse(JSON.stringify(記録));
  assert.equal(保存していない記録があるか({ archers: 写し, 履歴の編集: 編集([]) }), false, '開いただけ');
  const 直した = [{ ...写し[0], marks: ['×', '×'] }];
  assert.equal(保存していない記録があるか({ archers: 直した, 履歴の編集: 編集([]) }), true);
  assert.equal(保存していない記録があるか({ archers: 写し, 履歴の編集: 編集(記録) }), true, '元の盤面');
});

test('送信中は、押せないようにする', () => {
  assert.equal(logoutMessage(段階.送信中, 3), '送信しています...');
  assert.equal(logoutButtonLabel(段階.送信中), '送信中...');
  assert.equal(logoutButtonsDisabled(段階.送信中), true);
});

test('送信できたら、その旨を出してから抜ける', () => {
  assert.equal(logoutMessage(段階.送信済み, 0), '送信できました。ログアウトします。');
  assert.equal(logoutButtonsDisabled(段階.送信済み), true, '二度押しできない');
});

test('送れなかったら、端末に残したことを出してから抜ける（削除のボタンは無い）', () => {
  const 文 = logoutMessage(段階.失敗, 3);
  assert.match(文, /送れなかった3件は、この端末に残しました/);
  assert.doesNotMatch(文, /失われ|削除/);
  assert.equal(logoutButtonsDisabled(段階.失敗), true, '抜ける途中は押せない');
  assert.equal(shouldTrySendFirst(段階.失敗, 3), false, '送信は試し直さない');
  for (const 段 of Object.values(段階)) assert.doesNotMatch(logoutButtonLabel(段), /削除/);
});
