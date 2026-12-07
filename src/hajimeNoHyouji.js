'use strict';

/**
 * 記録表の最初の表示の大きさ（12/7 本人「10 射が縦に収まるでやってみて」）。
 * 初めて記録画面を開いたとき、記録表の区画の高さに 10 射ぶんの表（計の行・10 マス・名前の行）がちょうど収まる大きさにする。
 * 5% きざみで小さいほうへ丸め、拡大率の窓と同じ 25〜200% に収める。
 * 一度決めたら（自分で大きさを変えたときも）次からは決めない。前の版から使っている端末は、100% のままなら決め、
 * 自分で変えていれば決めない（12/7 本人。src/storeShared.js の 控えの置き場）。
 */
const { UIConfig } = require('./uiConfig');

const 縦に収める射数 = 10;
/** 表の上下の線の太さのぶん */
const 線のぶん = 4;
/** これより低い区画では決めない（スマホを横に持って開いたとき。約 250px で 40% に決まり、縦に戻しても小さいままだった。12/7 の点検） */
const 決める低さ = 360;

/**
 * @param {number} 空きの高さ 記録表の区画の高さ（px）
 * @returns {number | null} 倍率。高さが分からなければ null
 */
function 初めの表示の大きさ(空きの高さ) {
  if (!(空きの高さ >= 決める低さ)) return null;
  const 表の高さ = UIConfig.headerHeight + 縦に収める射数 * UIConfig.cellHeight + UIConfig.footerHeight + 線のぶん;
  const 倍 = Math.floor((空きの高さ / 表の高さ) * 20) / 20;
  return Math.max(0.25, Math.min(2, 倍));
}

module.exports = { 初めの表示の大きさ, 縦に収める射数, 決める低さ };
