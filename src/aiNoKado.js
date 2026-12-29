'use strict';

/**
 * AI のボタン（浮いている丸）が、いま左右どちらに寄せてあるか（2026-12-29）。
 *
 * ボタンは指で引いて四隅へ動かせる（AIChatBot.js）。横向きの出欠は、ボタンの側だけ一覧の端を空けて
 * 数字に重ねない。ボタンを動かしたら、空ける側もその場で移す
 */
const React = require('react');

let いま = 'right';
const 聞き手 = new Set();

const AIの側を知らせる = (側) => {
  if (側 === いま) return;
  いま = 側;
  聞き手.forEach((呼ぶ) => 呼ぶ());
};
const 聞く = (呼ぶ) => {
  聞き手.add(呼ぶ);
  return () => 聞き手.delete(呼ぶ);
};
const 読む = () => いま;
const useAIの側 = () => React.useSyncExternalStore(聞く, 読む, 読む);

module.exports = { AIの側を知らせる, useAIの側 };
