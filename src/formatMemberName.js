/**
 * 部員の表示名を作る。同じ姓の人が複数いるときだけ、名の頭文字を足す。
 */
'use strict';

// 名簿ごとに、姓の人数を 1 回だけ数えて覚える（名簿は直すたびに新しい並びになる）。前は 1 人の名前を出すたびに名簿を全部
// 数え直し、記録表を 1 回描くのに 射手 × 名簿 かかっていた（2027-01-02）
const 数えた = new WeakMap();
const 姓を取る = (名) => 名.trim().split(/[\s\u3000]+/)[0];
const 姓の人数 = (名簿) => {
  const 前 = 数えた.get(名簿);
  if (前 && 前.長さ === 名簿.length) return 前.表;
  const 表 = new Map();
  for (const 人 of 名簿) {
    if (!人 || !人.name) continue;
    const 姓 = 姓を取る(人.name);
    表.set(姓, (表.get(姓) || 0) + 1);
  }
  数えた.set(名簿, { 長さ: 名簿.length, 表 });
  return 表;
};

/**
 * @param {string} 氏名 「姓 名」の形。空白は半角でも全角でもよい
 * @param {Array<{name?: string}>} 名簿 同じ姓が居るかを見る相手
 * @returns {string} 姓だけ。同じ姓が2人以上いれば「姓(名の頭文字)」
 */
const formatMemberName = (氏名, 名簿) => {
  if (!氏名) return '';
  // 空白は半角（\s）でも全角（\u3000）でも区切る
  const 片 = 氏名.trim().split(/[\s\u3000]+/);
  const 姓 = 片[0];
  const 名 = 片.length > 1 ? 片.slice(1).join('') : '';
  const 同じ姓の人数 = (名簿 && 名簿.length > 0 && 姓の人数(名簿).get(姓)) || 0;
  if (同じ姓の人数 > 1 && 名) {
    const 頭文字 = 名.trim().charAt(0);
    return 頭文字 ? `${姓}(${頭文字})` : 姓;
  }
  return 姓;
};

Object.defineProperty(exports, '__esModule', { value: true });
exports.formatMemberName = formatMemberName;
