'use strict';

const React = require('react');
const { useWindowDimensions } = require('./rn');

/** 字を打つ欄にいるか */
const 打っているか = () =>
  typeof document !== 'undefined' && /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');

/**
 * 横向きのスマホか（高さ 480 未満・幅 560 以上）。題や絞り込みで画面が埋まり、一覧がほとんど見えなくなるので、
 * 出欠・分析・履歴・メンバーは並べ方を替える（12/29・12/30 本人）。iPad・パソコン・縦向きは false。
 *
 * 窓の高さは、キーボードが出ると縮む（iPad の横向きは 480 を切る）。打っている最中に並べ方が替わると、検索の欄が
 * 作り直されて打てなくなるので、そのあいだは幅が変わる（回す）まで前のままにする（12/30）
 */
function use横長() {
  const 窓 = useWindowDimensions();
  const 前 = React.useRef({ 幅: 0, 横長: false });
  if (前.current.幅 !== 窓.width || !打っているか())
    前.current = { 幅: 窓.width, 横長: 窓.height < 480 && 窓.width >= 560 };
  return 前.current.横長;
}

module.exports = { use横長 };
