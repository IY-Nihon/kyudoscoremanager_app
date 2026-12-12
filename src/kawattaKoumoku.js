'use strict';
/**
 * 窓で直した中身から、開いたときの値と同じ項目を外す（変えた項目だけを雲へ送る。2026-12-12 の見直し）。
 *
 * 記録の情報の窓（src/EditSessionModal.js）は、日付・題・メモ・集計・射数・タグ・出欠をいつも全部渡していた。
 * 全部を送ると、窓を開いている間にほかの端末が直した項目（日付など）を、開いたときの古い値で戻した。
 * 射手（archers）は射数を変えたときだけ入るので、比べずに残す。
 *
 * @param {object} 変更 窓の今の値（項目の名前 → 値）
 * @param {object} 開いたとき 窓を開いたときの値（同じ形）
 * @returns {object} 変えた項目だけ
 */
function 変えた項目だけ(変更, 開いたとき) {
  const 前 = 開いたとき || {};
  const 出 = {};
  for (const 鍵 of Object.keys(変更 || {})) {
    if (鍵 === 'archers' || JSON.stringify(変更[鍵]) !== JSON.stringify(前[鍵])) 出[鍵] = 変更[鍵];
  }
  return 出;
}

module.exports = { 変えた項目だけ };
