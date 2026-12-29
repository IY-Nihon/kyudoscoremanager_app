'use strict';

/**
 * iOS 26 で、ホーム画面から開いて横向きにすると、ページが縦のときの時計の帯のぶん（62px）下へずれたままになることがある
 *（scrollY が -62。12/30 に iPhone 17 Pro Max のシミュレーターで、横にした 21 回のうち 8 回）。
 * 下の道具と「終了・保存」がほとんど隠れ、待っても押しても戻らないが、流す位置を 0 にすると戻る。
 * 向きが変わった直後はまだ動いている途中のことがあるので、少し待って 2 度見る。負でないときは触らない
 */
function 横向きのずれを戻す(窓 = typeof window === 'undefined' ? null : window) {
  if (!窓 || typeof 窓.addEventListener !== 'function' || typeof 窓.scrollTo !== 'function') return;
  const 戻す = () => {
    if (窓.scrollY < 0) 窓.scrollTo(0, 0);
  };
  窓.addEventListener('resize', () => {
    窓.setTimeout(戻す, 300);
    窓.setTimeout(戻す, 1000);
  });
}

module.exports = { 横向きのずれを戻す };
