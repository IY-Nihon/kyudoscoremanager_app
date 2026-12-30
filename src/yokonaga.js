'use strict';

const { useWindowDimensions } = require('./rn');

/**
 * 横向きのスマホか（高さ 480 未満・幅 560 以上）。題や絞り込みで画面が埋まり、一覧がほとんど見えなくなるので、
 * 出欠・分析・履歴・メンバーは並べ方を替える（12/29・12/30 本人）。iPad・パソコン・縦向きは false
 */
function use横長() {
  const 窓 = useWindowDimensions();
  return 窓.height < 480 && 窓.width >= 560;
}

module.exports = { use横長 };
