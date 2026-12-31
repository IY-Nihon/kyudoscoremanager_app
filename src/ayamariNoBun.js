/**
 * 誤りのうち、そのまま画面に出してよい文だけを返す（2027-01-01）。
 *
 * アプリが自分で投げた誤りは日本語の文なのでそのまま出す。Firebase やブラウザの誤りは英語で、使う人には何をすれば
 * よいか分からないので、代わりの文にする。前は 4 つの画面で英語の文がそのまま出ることがあった
 */
'use strict';

const つながらない文 = '通信できませんでした。電波の良い場所で、もう一度お試しください。';

/**
 * @param {any} 誤り
 * @param {string} 代わりの文 英語の誤りのときに出す文
 */
function 画面に出せる文(誤り, 代わりの文) {
  const 文 = String((誤り && 誤り.message) || (typeof 誤り === 'string' ? 誤り : ''));
  // 上流の住所の入った文（AI の部品の誤りなど）は、日本語が混ざっていても出さない
  if (/[ぁ-んァ-ヶ一-龠]/.test(文) && !/https?:\/\//.test(文)) return 文;
  const 符号 = String((誤り && 誤り.code) || '');
  if (/network|unavailable|deadline-exceeded/.test(符号) || /network|failed to fetch|load failed/i.test(文))
    return つながらない文;
  return 代わりの文;
}

module.exports = { 画面に出せる文, つながらない文 };
