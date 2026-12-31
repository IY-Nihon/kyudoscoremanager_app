// 期間の「始め」と「終わり」（分析の期間・書き出しの詳しい条件）。選んでいない間は「今月の 1 日」から「今日」まで。
//
// 前は、画面を初めて出した日を覚えたままで、アプリを開いたまま日をまたぐと、その日の記録が期間から漏れた
//（画面はタブを移っても残る。分析は読み込み直しの控えにも入っていた。2026-12-31）
'use strict';

const React = require('react');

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

module.exports = { 期間の端, use期間の端 };
