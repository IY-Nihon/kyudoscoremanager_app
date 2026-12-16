'use strict';
/**
 * 記録表の写真の「書き方」（1 マスに 2 射を重ねて書くか、1 マスに 1 射ずつか）を Gemini Decision に聞く（2026-12-15 本人「Decision 1 で見分ける」。
 * 12/17 本人：既定は Decision 2・予備は 1。予備へ移るのは中継：3.5 秒で答えない・混んでいる・上限のとき。どちらの答えも同じ境目で決める）。
 *
 * 写真のまん中を 3×3 に切った 9 枚を 1 回で送り（中継の /v1beta/decisions）、切り抜きごとに「2 射を重ねる／1 マス 1 射／印が無い」を
 * 選ばせる。確からしさを足し、差が 境目 以上なら書き方を決める。割れたとき・返らないとき・失敗したときは ''（今までの指示文で、
 * AI が cellStyle を決める）。決まった書き方は 記録の形の指示文 の 書き方 に渡す。
 *
 * 測ったこと（hakari/keishiki。notes 詳しく/kiroku-keishiki-decision-1210.md・ocr-konpon-1211.md）
 * ・この聞き方（12/10 の KIJUN=g）で 130 枚中 129 枚が合う。崩した写真 156 枚も入れて、差 2 未満を戻すと外れ 0（戻るのは 2 割ほど）
 * ・ノートは ○ を何本もの平行な斜線で塗りつぶして書く。2 射の印は丸に斜線が「1 本だけ」。これを書き分けないとノートを 2 射と取り違えた
 * ・12/17 に同じ写真と作り物 340 回：Decision 2 は決まる 339・外れ 0（中央 1.8 秒・99% が 5.7 秒）、1 は決まる 265・外れ 0（1.4 秒）
 */

const 判定の模型 = 'gemini-decision-2';
/** 2 射と 1 射の確からしさの和の差がこれ未満なら決めない */
const 境目 = 2;
/** 中継の答えを待つ長さ（ミリ秒。既定の 3.5 秒＋予備の分）。過ぎたら今までの指示文で読む */
const 待つ長さ = 6000;
const 分け = 3;

const 基準 = {
  nisha:
    '丸の中に斜線が「1本だけ」入った印（⦸）や、丸の中にもう1つ丸がある印（◎）が、いくつも並んでいる（1つのマスに2射ぶんを重ねて書く書き方）',
  issha:
    '1つのマスに印が1つずつ：○（中を何本もの平行な斜線で塗りつぶした丸も ○）か ×。丸に斜線が1本だけの印や ◎ はほとんど無い',
  nashi: '的中の印（○・×・◎）が写っていない、または小さすぎて見えない',
};

/** 切り抜き（JPEG の base64）の並びから、中継へ送る体を作る */
function 判定の体(切り抜きたち) {
  const input = [];
  const questions = {};
  切り抜きたち.forEach((切り抜き, 番) => {
    const n = 番 + 1;
    input.push(
      { type: 'text', text: `\n切り抜き${n}:\n` },
      { type: 'image', data: 切り抜き, mime_type: 'image/jpeg', resolution: 'medium' }
    );
    questions[`k${n}`] = {
      type: 'choice',
      instructions: `切り抜き${n} に写っている弓道の的中の印は、どちらの書き方ですか。`,
      criteria: 基準,
    };
  });
  return { model: 判定の模型, input, questions };
}

/**
 * Decision の答え（answers）から書き方を決める。
 * @returns {{書き方:''|'2射'|'1射', 二射:number, 一射:number}}
 */
function 書き方を決める(answers) {
  let 二射 = 0;
  let 一射 = 0;
  for (const 答え of Object.values(answers || {})) {
    const 確 = (答え && 答え.probabilities) || {};
    二射 += Number(確.nisha) || 0;
    一射 += Number(確.issha) || 0;
  }
  const 差 = 二射 - 一射;
  const 書き方 = 差 >= 境目 ? '2射' : -差 >= 境目 ? '1射' : '';
  return { 書き方, 二射: Math.round(二射 * 100) / 100, 一射: Math.round(一射 * 100) / 100 };
}

/**
 * 写真の書き方を聞く。失敗しても投げない（書き方 '' を返す）。
 * @param {string} base64 写真（1 枚目）
 * @param {{切る:(base64:string, mime:string|undefined, 分け:number)=>Promise<string[]>, 送る:(道:string, init:any)=>Promise<any>, mime?:string, 待つ長さ?:number, 今?:()=>number}} 道具
 * @returns {Promise<{書き方:''|'2射'|'1射', 秒:number, 二射?:number, 一射?:number, 訳?:string}>}
 */
async function 書き方を見分ける(base64, 道具) {
  const 今 = (道具 && 道具.今) || Date.now;
  const 始め = 今();
  const 秒 = () => Math.round((今() - 始め) / 100) / 10;
  const 止め = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let 時計 = null;
  try {
    const 切り抜きたち = await 道具.切る(base64, 道具.mime, 分け);
    const 締め切り = new Promise((_, 断る) => {
      時計 = setTimeout(() => {
        if (止め) 止め.abort();
        断る(new Error('待ちきれなかった'));
      }, 道具.待つ長さ ?? 待つ長さ);
    });
    const 返り = await Promise.race([
      道具.送る('/v1beta/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(判定の体(切り抜きたち)),
        ...(止め ? { signal: 止め.signal } : {}),
      }),
      締め切り,
    ]);
    if (!返り || !返り.ok) return { 書き方: '', 秒: 秒(), 訳: '状態 ' + (返り && 返り.status) };
    const j = await Promise.race([返り.json(), 締め切り]);
    return { ...書き方を決める(j && j.answers), 秒: 秒() };
  } catch (誤り) {
    return { 書き方: '', 秒: 秒(), 訳: String((誤り && 誤り.message) || 誤り) };
  } finally {
    if (時計) clearTimeout(時計);
  }
}

module.exports = { 書き方を見分ける, 書き方を決める, 判定の体, 境目, 待つ長さ };
