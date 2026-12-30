'use strict';

const React = require('react');
const { useWindowDimensions } = require('./rn');

/** 画面のキーボードが出るかもしれないか（指で触る端末か、字を打つ欄にいる） */
const キーボードかも = () =>
  typeof document !== 'undefined' &&
  ((typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || ''));

/**
 * 並べ方を決めるための、窓の幅と高さ。高さは、キーボードが出て縮んでも前のまま（回して幅が変わったら測り直す）。
 *
 * 窓の高さは、キーボードが出ると縮む。それで並べ方が替わると、字を打つ欄が作り直されて打てなくなる
 *（12/30。途中交代の検索はスマホの縦向きで、履歴とメンバーの検索は iPad の横向きで起きた）
 */
function use並べる窓() {
  const { width: 幅, height: 高さ } = useWindowDimensions();
  const 前 = React.useRef({ 幅: 0, 高さ: 0 });
  if (前.current.幅 !== 幅 || 前.current.高さ < 高さ || !キーボードかも()) 前.current = { 幅, 高さ };
  return 前.current;
}

/**
 * 横向きのスマホか（高さ 480 未満・幅 560 以上）。題や絞り込みで画面が埋まり、一覧がほとんど見えなくなるので、
 * 出欠・分析・履歴・メンバーは並べ方を替える（12/29・12/30 本人）。iPad・パソコン・縦向きは false
 */
function use横長() {
  const { 幅, 高さ } = use並べる窓();
  return 高さ < 480 && 幅 >= 560;
}

module.exports = { use並べる窓, use横長 };
