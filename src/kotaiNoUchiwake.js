'use strict';

const { UIConfig } = require('./uiConfig');

/**
 * 途中交代の内訳（計の欄に出す「名前 数」）と、それを収める計の欄の大きさ。
 *
 * 交代のある記録だけ、計の欄を広げて全員の名前と数をいつも出す。縦の表は欄を縦に、
 * 横の表は横に伸ばす（横で行を高くすると、記録中に ○× のマスがずれるため）。
 * 計を押すと合計だけの元の大きさに戻る（端末ごとに覚える。12/29 本人）。
 */

/** 引いた順の [{名, 始め, 的中}]。途中交代が無ければ空 */
function 交代の内訳(射手) {
  if (!射手 || 射手.isSeparator || 射手.isTotalCalculator) return [];
  const 交代 = 射手.substitutions || {};
  const 印たち = Array.isArray(射手.marks) ? 射手.marks : [];
  const 射番たち = Object.keys(交代)
    .map(Number)
    .filter((射番) => 射番 < 印たち.length)
    .sort((甲, 乙) => 甲 - 乙);
  if (!射番たち.length) return [];
  return [0, ...射番たち].map((始め, 番) => ({
    名: 番 === 0 ? 射手.name || '' : 交代[始め] || '?',
    始め,
    的中: 印たち.slice(始め, 射番たち[番] ?? 印たち.length).filter((印) => 印 === '○').length,
  }));
}

/** 表の中でいちばん多い、1 列の人数（交代が無ければ 0） */
const 交代の最多人数 = (一覧) =>
  (Array.isArray(一覧) ? 一覧 : []).reduce((多い, 射手) => Math.max(多い, 交代の内訳(射手).length), 0);

const 一行の高さ = 14;
/** 横の表は、欄の高さ（1 マス）に 3 行まで入る */
const 横の行数 = 3;
const 横の一段の幅 = 60;

/** 縦の表の計の欄の高さ（表示 100% のとき） */
const 計の高さ = (人数) => (人数 > 1 ? 24 + 一行の高さ * 人数 + 8 : UIConfig.headerHeight);
/** 横の表の計の欄の幅（表示 100% のとき） */
const 計の幅 = (人数) => (人数 > 1 ? 34 + 横の一段の幅 * Math.ceil(人数 / 横の行数) : UIConfig.cellWidth);

module.exports = { 交代の内訳, 交代の最多人数, 計の高さ, 計の幅, 一行の高さ, 横の行数, 横の一段の幅 };
