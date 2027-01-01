'use strict';

/**
 * どの画面が使われているかを、回数だけ数える（2026-12-23）。よく使われている画面から直すため。
 *
 * ■ 送るもの
 *   団体の ID と、画面の名前ごとの回数だけ。だれが開いたか（uid・氏名・個人ID）・端末・時刻は送らない。
 *   中継（kyudo-chukei の POST /kaisu）は、日と団体ごとに足すだけで、31 日で消す（ポリシーの第4条8）。
 *   名前を増やすときは、中継の 数える名前 にも足す（無い名前は、中継が黙って捨てる）
 * ■ 数え方
 *   下のタブが替わったら 1。30 分以上離れて戻ったら、いまの画面をもう 1（朝に開いたまま、夕方の練習で使った分）。
 *   AI は開いたら 1。登録のメールは送れたら 1（Firebase が 1 日に送れる数に近いかを見る）
 * ■ 送り方
 *   裏に回るたびに、たまった分を投げっぱなしで送る（sendBeacon）。答えは見ない。少しずれても困らない
 * ■ 運営者へ届いた物（2026-12-25）
 *   お問い合わせ・不具合の報告・団体の登録・団体の削除は、雲に書けたらすぐ「1 つあった」とだけ送る（団体の ID も付けない）。
 *   運営者は、これを見て雲を読みに行く。無料の読み取りの枠を使わずに、早く気づくため
 */
const 離れたとみなす長さ = 30 * 60 * 1000;

let 数 = {};
let いまの画面 = null;

function 一つ数える(名) {
  数[名] = (数[名] || 0) + 1;
}

/** 下のタブの画面。同じタブのまま呼ばれても増やさない */
function 画面を数える(名) {
  if (名 === いまの画面) return;
  いまの画面 = 名;
  一つ数える(名);
}

function 数えを送る() {
  if (!Object.keys(数).length) return;
  const { 中継のURL, 中継がある, 入っている団体 } = require('./geminiChukei');
  const { 共有の来客 } = require('./useScoreStore').useScoreStore.getState();
  // お試し・共有リンクで見に来た人は数えない
  if (!中継がある() || 共有の来客 || typeof navigator === 'undefined' || !navigator.sendBeacon) {
    数 = {};
    return;
  }
  // 受ける口があるのは、印（GET /shirase）に答える新しい中継だけ。まだなら持っておく
  if (!require('./shirase').印が読めているか()) return;
  if (navigator.sendBeacon(中継のURL + '/kaisu', JSON.stringify({ 団体: 入っている団体(), 数 }))) 数 = {};
}

/**
 * 運営者へ何か届いたことを、あったことだけ伝える。雲に書けたあとに呼ぶ。
 * 伝わらなくても、運営者はあとで気づける。呼んだ所（送り終えたところ）を失敗にしないように、投げない
 * @param {'お問い合わせ'|'不具合の報告'|'団体の登録'|'団体の削除'} 名
 */
function 届いたと伝える(名) {
  try {
    const { 中継のURL, 中継がある } = require('./geminiChukei');
    if (!中継がある()) return;
    const 印 = require('./shirase');
    if (!印.印が読めているか()) {
      // 開いてすぐ・通信が悪くて、まだ印が読めていない。読めたら伝える（前は黙って捨てていた。2027-01-02）
      const やめる = 印.購読(() => {
        やめる();
        届いたと伝える(名);
      });
      return;
    }
    navigator.sendBeacon(中継のURL + '/kaisu', JSON.stringify({ 数: { [名]: 1 } }));
  } catch {
    /* 伝わらないだけ */
  }
}

/** 裏に回ったら送り、戻ったら離れていた長さを見る。返す手でやめる */
function 見張りを始める() {
  if (typeof document === 'undefined') return () => {};
  let 離れた時刻 = 0;
  const 変わった = () => {
    if (document.hidden) {
      離れた時刻 = Date.now();
      数えを送る();
    } else if (いまの画面 && 離れた時刻 && Date.now() - 離れた時刻 >= 離れたとみなす長さ)
      一つ数える(いまの画面);
  };
  document.addEventListener('visibilitychange', 変わった);
  return () => document.removeEventListener('visibilitychange', 変わった);
}

module.exports = { 一つ数える, 画面を数える, 数えを送る, 届いたと伝える, 見張りを始める };
