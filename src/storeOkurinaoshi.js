'use strict';

/**
 * 電波が弱くて送れなかった記録（直した・捨てた・戻した）と、区分・学年の並びの変更を、間を空けて送り直す（2027-01-01）。
 *
 * 記録は、雲の今の中身を読んで重ねる取引で送る（storeShared の 直した項目を送る、storeUtsushi の 移しを送る）。取引は
 * Firestore の送り待ちの列に入らず、電波が切れていると失敗で終わる。端末が「つながっている」と言い続けるほど短い
 * 切れや弱い電波では、つながり直したときの同期（storeSync の setupNetworkListener）も走らないので、送り直しは
 * 次の同期（5 分ごと・アプリに戻ったとき）までなかった。
 */
const { 場 } = require('./storeShared');
const { 送れていないものがあるか } = require('./syncRules');
const { 自分の分だけか } = require('./yaku');

/** 送り直すまでの間（秒）。続けて送れなければ延ばし、使い切ったら 5 分ごとの同期に任せる */
const 間たち = [10, 20, 40, 80, 160];
/** これだけ何も頼まれなければ、次はまた短い間から */
const 数え直す間 = 10 * 60 * 1000;
/** 送り直しても同じ答えになる誤り（決まりに断られた・雲に無い・中身がおかしい） */
const 送り直しても同じか = (誤り) =>
  /permission-denied|not-found|unauthenticated|invalid-argument/.test(String((誤り && 誤り.code) || ''));

/** まだ送れていないものが残っているか（記録・名簿と、区分・学年の並びの変更） */
const 残っているか = (中身) => 送れていないものがあるか(中身) || (中身.並びの送り待ち || []).length > 0;

/** 5 分ごとの同期と同じ頼み方（記録を直接読めない役は、中継を呼ばない。storeSync の startPeriodicSync） */
const 定時の選び = (中身) => (自分の分だけか(中身) ? { 記録は取らない: true } : { 時計から: true });

let 時計 = null;
let 回 = 0;
let 前に頼まれた = 0;

/**
 * 送れなかったときに呼ぶ。何件失敗しても、送り直しの予約は 1 つ
 * @param {() => any} 状態 店の中身を返す関数
 * @param {any} 誤り 送れなかった訳
 */
function 送り直しを頼む(状態, 誤り) {
  if (時計 !== null || 送り直しても同じか(誤り)) return;
  // 端末が圏外と分かっているなら、つながったときの同期が送る
  if (!状態().isNetworkOnline) return;
  if (Date.now() - 前に頼まれた > 数え直す間) 回 = 0;
  前に頼まれた = Date.now();
  if (回 >= 間たち.length) return;
  const 団体 = 状態().activeGroupId;
  const 走る = () => {
    時計 = null;
    if (状態().activeGroupId !== 団体 || !状態().isNetworkOnline || !残っているか(状態())) {
      回 = 0;
      return;
    }
    // ほかの同期の途中なら、飛ばされるので少し待つ
    if (場.同期している) return 予約する(2);
    回 += 1;
    // 送り直しだけの同期（雲を読まない）。ただし同期エラーが出ているときは、読まずに「同期済み」へ変えないよう、
    // 5 分ごとの同期と同じく取りにも行く
    const 選び = 状態().syncStatus !== '同期エラー' ? { 取りに行かない: true } : 定時の選び(状態());
    Promise.resolve(状態().syncSessions(選び)).catch((誤り2) =>
      console.warn('[Store] 送り直しに失敗:', 誤り2)
    );
  };
  const 予約する = (秒) => {
    時計 = setTimeout(走る, 秒 * 1000);
    // 単体の検査（Node）で、この予約だけが残って終わらないのを防ぐ。ブラウザの時計には無い
    const 予約 = /** @type {any} */ (時計);
    if (予約 && typeof 予約.unref === 'function') 予約.unref();
  };
  予約する(間たち[回]);
}

module.exports = { 送り直しを頼む };
