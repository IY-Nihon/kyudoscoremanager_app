'use strict';

/**
 * 今の団体の学年の決まり（src/gakunen.js）を画面で使うためのフック。
 * 団体の種類だけでなく、自分で決める学年・卒業するか・呼び方・年度の始まりの月が変わっても作り直す
 * （種類だけを見ていると、設定で学年を足しても、開いたままの画面の札が古いままになる）。
 */
const React = require('react');
const { useScoreStore } = require('./useScoreStore');
const 学 = require('./gakunen');

function use団体の決まり() {
  const 種類 = useScoreStore((状態) => 状態.groupType);
  const customGrades = useScoreStore((状態) => 状態.customGrades);
  const customGraduate = useScoreStore((状態) => 状態.customGraduate);
  const customWording = useScoreStore((状態) => 状態.customWording);
  const yearStartMonth = useScoreStore((状態) => 状態.yearStartMonth);
  // 学年の並びは中身（字）で比べる。設定が雲から届くたびに新しい配列になり、中身が同じでも決まりを作り直していたので、
  // 進級の窓が初めの状態に戻り、「上げない」と選んだ人が黙って消えていた（12/24）
  const 学年の字 = JSON.stringify(customGrades || []);
  return React.useMemo(
    () =>
      学.決まりを作る(種類, {
        customGrades: JSON.parse(学年の字),
        customGraduate,
        customWording,
        yearStartMonth,
      }),
    [種類, 学年の字, customGraduate, customWording, yearStartMonth]
  );
}

module.exports = { use団体の決まり };
