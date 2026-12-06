'use strict';

/**
 * お試しモードの写真の読み取り（12/6 深夜 本人：見本の答えを返す）。写真は読まず、AI（中継）にも送らない。
 *   記録表   … 架空の部の現役から 10 人・2 立（5 人ずつ）・8 射。迷ったマス（黄色の枠）も 1 つ見せる
 *   立ち順表 … 同じ 10 人を 2 立に
 *   予定表   … 選んだ月の、部の練習の曜日
 * 名前は名簿の表記のまま渡すので、名寄せで必ず当たる。
 */

const { 部の決まり } = require('./otameshiNoBu');

const 知らせの文 = 'お試しでは写真を読まず、見本の答えを出しています';

/** 名前の並びから、見本に出す 10 人（毎回同じ人） */
const 十人 = (部員たち) =>
  (Array.isArray(部員たち) ? 部員たち : [])
    .filter((人) => 人 && 人.name)
    .slice()
    .sort((甲, 乙) => String(甲.id).localeCompare(String(乙.id)))
    .filter((_, 番) => 番 % 3 === 0)
    .slice(0, 10);

/** 記録表の読み取りの行（OCRRecordModal の applyRecordMatching に渡す形） */
function 見本の記録の行(部員たち, 射数 = 8) {
  const 数 = Math.max(4, Math.min(20, Number(射数) || 8));
  return 十人(部員たち).map((人, 番) => ({
    name: 人.name,
    roster: 人.name,
    marks: Array.from({ length: 数 }, (_, 射目) => ((番 * 7 + 射目 * 3) % 5 < 3 ? '○' : '×')),
    // 端末の読み取りが迷ったマス。押して直せることを見せる
    迷い: Array.from({ length: 数 }, (_, 射目) => 番 === 2 && 射目 === 1),
    チーム番号: 0,
    立の人数: 0,
    チーム名: '',
  }));
}

/** 立ち順表の読み取り（OCRRecordModal の applyMatching に渡す形）。5 人ずつの立 */
function 見本の立ち順(部員たち) {
  const 人たち = 十人(部員たち).map((人) => 人.name);
  const 立たち = [];
  for (let i = 0; i < 人たち.length; i += 5) 立たち.push({ seats: 人たち.slice(i, i + 5) });
  return 立たち;
}

/** 予定表の読み取りの返り（中継の fetch の返りと同じ形）。選んだ月の、部の練習の曜日 */
function 見本の予定表の返り(年, 月, 部の種類) {
  const 曜日 = (部の決まり[部の種類] || 部の決まり['大学']).曜日;
  const 日たち = [];
  const 末日 = new Date(Number(年), Number(月), 0).getDate();
  for (let 日 = 1; 日 <= 末日; 日++) {
    if (!曜日.includes(new Date(Number(年), Number(月) - 1, 日).getDay())) continue;
    日たち.push({
      date: `${年}-${String(月).padStart(2, '0')}-${String(日).padStart(2, '0')}`,
      reason: '練習',
    });
  }
  const 中身 = { candidates: [{ content: { parts: [{ text: JSON.stringify(日たち) }] } }] };
  return {
    ok: true,
    status: 200,
    json: () => Promise.resolve(中身),
    text: () => Promise.resolve(JSON.stringify(中身)),
  };
}

module.exports = { 見本の記録の行, 見本の立ち順, 見本の予定表の返り, 知らせの文 };
