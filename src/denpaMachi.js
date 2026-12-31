// 雲への書き込みが届くのを、区切って待つ。
//
// Firestore の書き込みは、電波が無いと失敗にならず、戻るまで返事が来ない（書いた中身は端末に残り、電波が戻ると
// 自動で送られる）。返事をずっと待つと「送信中」「保存中」の幕が閉じられなくなる（2026-12-31 に、お問い合わせと
// 予定表の保存・招待リンクで見つけた）
'use strict';

/** 待つ長さ（ミリ秒）。端末が「電波が無い」と言っているときは、すぐ見切る */
const 待つ長さ = { ある: 15000, 無い: 1500 };

/**
 * @param {Promise<any>} 書き込み 失敗したときは、そのまま投げる
 * @param {boolean} 電波がある 店の isNetworkOnline
 * @param {{ある: number, 無い: number}} [長さ] 検査で差し替える
 * @returns {Promise<boolean>} 届いたら true。待っても返事が無ければ false（電波が戻ると送られる）
 */
async function 届くまで待つ(書き込み, 電波がある, 長さ = 待つ長さ) {
  let 札;
  try {
    return await Promise.race([
      Promise.resolve(書き込み).then(() => true),
      new Promise((解決) => {
        札 = setTimeout(() => 解決(false), 電波がある ? 長さ.ある : 長さ.無い);
      }),
    ]);
  } finally {
    clearTimeout(札);
  }
}

module.exports = { 届くまで待つ, 待つ長さ };
