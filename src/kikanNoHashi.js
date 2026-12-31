// 画面で見ている期間・年月・年度。選んでいない間は「今月の 1 日から今日まで」「今月」「今年度」で、日が変わると動く。
//
// 前は、画面を初めて出した日を覚えたままで、アプリを開いたまま日・月・年度をまたぐと、その日の記録が期間から漏れ、
// 履歴・分析・出欠・書き出しが前の月や前の年度のまま出た（画面はタブを移っても残る。分析と履歴は読み込み直しの
// 控えにも入っていた。2026-12-31）
'use strict';

const React = require('react');
const 学 = require('./gakunen');

/**
 * @param {Date|null} 選んだ始め 選んでいなければ null
 * @param {Date|null} 選んだ終わり
 * @param {Date} 今
 */
function 期間の端(選んだ始め, 選んだ終わり, 今) {
  return {
    始め: 選んだ始め || new Date(今.getFullYear(), 今.getMonth(), 1),
    終わり: 選んだ終わり || 今,
  };
}

const 今日の字 = () => new Date().toDateString();

/** 今日の日付の字。日が変わったら、画面に戻ったときか 1 分以内に描き直す（変わらなければ描き直さない） */
function use今日() {
  const [, 描き直す] = React.useState(今日の字);
  React.useEffect(() => {
    const 見る = () => 描き直す(今日の字());
    const 時計 = setInterval(見る, 60 * 1000);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', 見る);
    return () => {
      clearInterval(時計);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', 見る);
    };
  }, []);
  return 今日の字();
}

/** @param {{始め?: number, 終わり?: number}} [控え] 前に選んでいた日時（ミリ秒。選んでいなければ 0） */
function use期間の端(控え = {}) {
  const [選んだ始め, 始めを置く] = React.useState(() => (控え.始め ? new Date(控え.始め) : null));
  const [選んだ終わり, 終わりを置く] = React.useState(() => (控え.終わり ? new Date(控え.終わり) : null));
  // 日が変わったときだけ作り直す（描き直しのたびに違う Date を渡すと、数え直しが走る）
  const 今日 = use今日();
  const 端 = React.useMemo(
    () => 期間の端(選んだ始め, 選んだ終わり, new Date()),
    [選んだ始め, 選んだ終わり, 今日]
  );
  return {
    ...端,
    始めを置く,
    終わりを置く,
    /** 控えに残す値。選んでいないものは 0 */
    控える値: {
      始め: 選んだ始め ? 選んだ始め.getTime() : 0,
      終わり: 選んだ終わり ? 選んだ終わり.getTime() : 0,
    },
  };
}

/**
 * 見ている年月。動かして今月に戻ったら、また「選んでいない」に戻す
 * @param {{年: number, 月: number}|null} [控え] 前に選んでいた年月（選んでいなければ null）
 */
function use見ている年月(控え = null) {
  const [選んだ, 選ぶ] = React.useState(控え);
  use今日();
  const 今 = new Date();
  const 今月 = { 年: 今.getFullYear(), 月: 今.getMonth() + 1 };
  const { 年, 月 } = 選んだ || 今月;
  return {
    年,
    月,
    /** 月の数だけ前後に動かす */
    動かす: (/** @type {number} */ 差) => {
      const 先 = new Date(年, 月 - 1 + 差, 1);
      const 次 = { 年: 先.getFullYear(), 月: 先.getMonth() + 1 };
      選ぶ(次.年 === 今月.年 && 次.月 === 今月.月 ? null : 次);
    },
    控える値: 選んだ,
  };
}

/**
 * 見ている年度。今年度を選んだら「選んでいない」に戻す
 * @param {number|null} [控え] 前に選んでいた年度（選んでいなければ null）
 */
function use見ている年度(控え = null) {
  const [選んだ, 選ぶ] = React.useState(控え);
  use今日();
  const 今年度 = 学.年度(new Date());
  const 年度 = 選んだ === null ? 今年度 : 選んだ;
  return {
    年度,
    置く: (/** @type {number} */ 値) => 選ぶ(値 === 今年度 ? null : 値),
    控える値: 選んだ,
  };
}

module.exports = { 期間の端, use期間の端, use見ている年月, use見ている年度 };
