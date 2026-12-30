/**
 * 団体の登録のメールを、中継（kyudo-chukei の POST /touroku）に送ってもらう（2026-12-28）。
 *
 * Firebase が送る登録のメールは、無料のプランでは 1 日 5 通まで。中継は窓口の Gmail から送る（1 日 80 通）。
 * リンクは中継の返事にも入らない（持つ人は、そのアドレスの口座に入れる）。届くのはメールでだけ。
 * 中継から送れないとき（まだ置いていない・1 日の数を使い切った・電波など）は false を返し、
 * 呼ぶ側（src/LoginScreen.js の リンクを送る）が今までどおり Firebase から送る。
 */
'use strict';

const { 使い捨ての断り } = require('./suteMail');

/** 中継の返事を待つ長さ（中継は送る側を 25 秒まで待つ） */
const 待つ長さ = 30_000;

/** ほかの道でも送らないもの。文はそのまま見せる（src/touroku.js の リンクの誤りの文） */
const 送らない文 = {
  使い捨て: 使い捨ての断り,
  止め: 'いまは、新しい団体の登録を止めています。時間を置いてもう一度お試しください。',
  続けすぎ: '続けて送りすぎました。しばらく待ってから、もう一度お試しください。',
  今日はもう:
    'このメールアドレスには、今日はもう送れません。届いているメールのリンクを押すか、明日もう一度お試しください。',
};

/**
 * @param {{ メール: string, 団体名: string, 種類: string }} 中身
 * @param {{ 中継?: { 中継のURL: string, 中継がある: () => boolean, 添える見出し: Function }, 送る?: typeof fetch }} [道具] 検査用
 * @returns {Promise<boolean>} 送れたら true。false なら Firebase から送る
 * @throws 送ってはいけないとき（見せる文 が付く）
 */
async function 中継から登録のメールを送る(
  中身,
  { 中継 = require('./geminiChukei'), 送る = (...引数) => fetch(...引数) } = {}
) {
  if (!中継.中継がある()) return false;
  let 結果;
  try {
    // 開いてすぐは App Check の印がまだ無いことがある。無ければ中継が断るので、長めに待つ
    const 見出し = await 中継.添える見出し(10_000);
    const 返り = await 送る(`${中継.中継のURL}/touroku`, {
      method: 'POST',
      headers: { ...見出し, 'Content-Type': 'application/json' },
      body: JSON.stringify(中身),
      ...(typeof AbortSignal !== 'undefined' && AbortSignal.timeout && { signal: AbortSignal.timeout(待つ長さ) }),
    });
    結果 = (await 返り.json()).結果;
  } catch {
    return false;
  }
  if (Object.prototype.hasOwnProperty.call(送らない文, 結果))
    throw Object.assign(new Error(`登録のメールを送れない：${結果}`), { 見せる文: 送らない文[結果] });
  return 結果 === '送った';
}

/**
 * 登録のメールを送る。まず中継、だめなら Firebase から。
 * 回数を数えるのは Firebase から送ったときだけ：運営はこの数を Firebase の 1 日 5 通と比べて「使い切りそう」と気づく。
 * 中継から送れた分まで数えると、使い切っていないのに鳴る（宛先は送らない。src/kaisu.js）
 */
async function 登録のメールを送る(中身, Firebaseから送る, { 回数 = require('./kaisu'), ...道具 } = {}) {
  if (await 中継から登録のメールを送る(中身, 道具)) return;
  await Firebaseから送る();
  回数.一つ数える('登録のメール');
  回数.数えを送る();
}

module.exports = { 登録のメールを送る, 中継から登録のメールを送る, 送らない文 };
