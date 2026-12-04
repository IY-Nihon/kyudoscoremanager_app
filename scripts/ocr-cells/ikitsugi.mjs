/**
 * 主スレッドに一息つかせる。
 *
 * 端末の読み取りは全部が主スレッドの計算で、320 射の写真だと古い端末（CPU 6 倍遅い
 * 見当）で 13 秒、その間 1 回も画面が描き変わらなかった（2026-09-19 に実測）。
 * 重い段の間でここを await すると、押した反応や描き直しが割り込める。
 * 結果は変わらず、時間は数十 ms しか増えない。Node（学習・検査の道具）でも動く。
 *
 * 呼ぶたびに休むのではなく、前に休んでから 30ms 経っていたときだけ休む。
 * 休むこと自体に 1〜4ms かかる（setTimeout は 5 段重なると 4ms に切り上がる）ので、
 * 短い計算の中から何百回も呼ぶと、休む時間のほうが長くなる（列ごとの行の当てはめで
 * 実際にそうなり、1.1 秒が 3.7 秒になった）。
 * scheduler.yield があれば（Chrome 129〜）そちら。続きを優先して戻してくれる。
 *
 * ただし scheduler.yield だけで休むと、順番待ちの仕事より続きが先に戻るので、React の描き直し
 * （MessageChannel で順番を待つ）が読み終わるまで回ってこない。2026-12-04 に実測：CPU 6 倍遅い見当で
 * 27 秒読む間、待つ間の段（ocrDankai）も待った秒も 1 回も変わらなかった。setTimeout で休むと出た。
 * そこで 500ms に 1 回は setTimeout で休み、待っている描き直しを先に通す
 */
const 今 = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const 先に戻る休み = () =>
  typeof globalThis.scheduler !== 'undefined' && typeof globalThis.scheduler.yield === 'function'
    ? globalThis.scheduler.yield()
    : new Promise((r) => setTimeout(r, 0));
const 順番を譲る休み = () => new Promise((r) => setTimeout(r, 0));

let 前に休んだ = 0;
let 前に譲った = 0;

/** 前に休んでから 30ms 経っていれば、主スレッドに一息つかせる。500ms に 1 回は描き直しに順番を譲る */
export async function 息継ぎ() {
  if (今() > 締め切り) throw new Error(時間切れの訳);
  if (今() - 前に休んだ < 30) return;
  if (今() - 前に譲った >= 500) {
    await 順番を譲る休み();
    前に譲った = 今();
  } else await 先に戻る休み();
  前に休んだ = 今();
}

/**
 * 締め切り。過ぎたあとに 息継ぎ を呼ぶと「端末の読み取りが時間切れ」を投げ、重い段を途中で打ち切る。
 * 2026-10-23：アプリの記録画面を逆さに撮った写真で、板・紙・ノートを順に試して 5 分 22 秒かけたうえ
 * 読めず、○× つきで読み直したあとにも同じだけかけて、1 枚に 11 分かかった（PC で実測。本番は 10/20）。
 * Gemini の答えは 20 秒で来ていたので、端末をあきらめて AI の ○× を出すほうがずっと早い。
 */
let 締め切り = Infinity;
export const 時間切れの訳 = '端末の読み取りが時間切れ';
export function 締め切りを置く(ミリ秒) {
  締め切り = 今() + ミリ秒;
}
export function 締め切りを外す() {
  締め切り = Infinity;
}
export function 時間切れか(誤り) {
  return String((誤り && 誤り.message) || 誤り || '').includes(時間切れの訳);
}
