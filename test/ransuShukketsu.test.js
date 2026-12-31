/**
 * 乱数で作った部（在籍・卒業・退部、同姓同名、途中交代、出欠の印、練習日）の出欠を、素朴に数えた答えと突き合わせる
 *（2026-12-31）。出欠の画面（練習日で数える）・AI の期間の集計・AI の月ごとの合計が、どれも同じ数になること。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  練習日で数える,
  その年度に現役だったか,
  入部の手がかり,
  まだいなかった人たち,
} = require('../src/attendanceRules');
const { 出欠の集計, 出欠を月ごとに, 期間にする } = require('../src/chatStats');

const 今日 = '2026-12-31';
const 今 = new Date(2026, 11, 31);
const 日の字 = (日) =>
  `${日.getFullYear()}-${String(日.getMonth() + 1).padStart(2, '0')}-${String(日.getDate()).padStart(2, '0')}`;

function 部を作る(種) {
  let s = 種 * 104729;
  const 次 = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const 整 = (n) => Math.floor(次() * n);
  const 人たち = Array.from({ length: 4 + 整(6) }, (無, 番) => {
    const 目 = 次();
    const 抜けた =
      目 < 0.15
        ? { enrollment: '卒業', leftYear: 2024 + 整(3) }
        : 目 < 0.25
          ? { enrollment: '退部', leftYear: 2024 + 整(3) }
          : {};
    return {
      id: 'm' + 番,
      name: 次() < 0.2 ? '山田' : '部員' + 番,
      grade: 1 + 整(4),
      gender: 次() < 0.5 ? '男子' : '女子',
      ...抜けた,
    };
  });
  const 日 = () => new Date(2025, 3 + 整(21), 1 + 整(28), 整(24), 整(60));
  const 記録たち = Array.from({ length: 整(25) }, (無, 番) => {
    const 印たち = {};
    人たち.forEach((人) => {
      if (次() < 0.4) 印たち[人.id] = ['present', 'late', 'early', 'absent', 'none'][整(5)];
    });
    return {
      id: 'k' + 番,
      date: 日().getTime(),
      ...(次() < 0.7 ? { attendance: 印たち } : {}),
      archers: Array.from({ length: 整(6) }, () => ({
        memberId: 人たち[整(人たち.length)].id,
        marks: Array.from({ length: 4 }, () => ['○', '×', ''][次() < 0.3 ? 2 : 整(2)]),
        ...(次() < 0.2 ? { substitutionIds: { [整(4)]: 人たち[整(人たち.length)].id } } : {}),
      })),
    };
  });
  const 練習日 = {};
  記録たち.forEach((記録) => {
    if (次() < 0.7) 練習日[日の字(new Date(記録.date))] = true;
  });
  for (let 回 = 整(12); 回 > 0; 回--) 練習日[日の字(日())] = true;
  // 今日が練習日の部。3 つに 1 つは、今日の記録も入っている
  if (種 % 2) 練習日[今日] = true;
  if (種 % 3 === 0)
    記録たち.push({
      id: '今日',
      date: 今.getTime() + 36e5 * 10,
      archers: [{ memberId: 'm0', marks: ['○'] }],
    });
  return { 人たち, 記録たち, 練習日 };
}

/** 決まり（src/attendanceRules.js の その日の出欠）を、別の書き方で 1 日ずつ素朴に見る */
function 素朴に(人, { 記録たち, 練習日 }, 始め, 終わり) {
  const 数 = { 来た: 0, 欠席: 0 };
  for (const 日 of Object.keys(練習日)) {
    if (日 < 始め || 日 > 終わり) continue;
    const その日 = 記録たち.filter((記録) => 日の字(new Date(記録.date)) === 日);
    if (!その日.length) {
      if (日 < 今日) 数.欠席++; // 今日は、記録が入るまで数えない
      continue;
    }
    const 印 = その日.map((記録) => (記録.attendance || {})[人.id]).filter((字) => 字 && 字 !== 'none');
    let [居る, 引いた] = [false, false];
    for (const 記録 of その日)
      for (const 列 of 記録.archers) {
        const 替わり = 列.substitutionIds || {};
        if (列.memberId === 人.id || Object.values(替わり).includes(人.id)) 居る = true;
        let 持ち主 = 列.memberId;
        列.marks.forEach((字, 番) => {
          if (替わり[番]) 持ち主 = 替わり[番];
          if (字 && 持ち主 === 人.id) 引いた = true;
        });
      }
    const 欠席の印 = 印.includes('absent');
    const 出席の印 = 印.some((字) => 字 !== 'absent');
    if (居る && !(欠席の印 && !出席の印 && !引いた)) 数.来た++;
    else if (居る) 数.欠席++;
    else if (印.length) 数.印だけ = (数.印だけ || 0) + 1;
    else {
      const 年度 = Number(日.slice(5, 7)) >= 4 ? Number(日.slice(0, 4)) : Number(日.slice(0, 4)) - 1;
      if (!人.enrollment || 年度 <= 人.leftYear) 数.欠席++;
    }
  }
  return 数;
}

test('乱数の部の出欠：画面・AI の年度・AI の月ごとの合計・素朴に数えた答えが同じ', () => {
  const 食い違い = [];
  for (let 種 = 1; 種 <= 150; 種++) {
    const 部 = 部を作る(種);
    const { 人たち, 記録たち, 練習日 } = 部;
    const 手がかり = 入部の手がかり({ lastPromotionYear: 2026, promotionCheck: true }, 今);
    for (const [年度, 始め, 終わり] of [
      [2025, '2025-04-01', '2026-03-31'],
      [2026, '2026-04-01', '2027-03-31'],
    ]) {
      const その年度の日 = Object.fromEntries(
        Object.entries(練習日).filter(([日]) => 日 >= 始め && 日 <= 終わり)
      );
      if (!Object.keys(その年度の日).length) continue;
      const 画面 = 練習日で数える(人たち, 記録たち, その年度の日, {
        今日,
        現役か: (人) => その年度に現役だったか(人, 年度, 0, 今),
      });
      const いなかった = まだいなかった人たち(人たち, 記録たち, 年度, 手がかり);
      const 見せる = 画面.filter(
        (行) =>
          // 数える日がまだ無い部（練習日が今日だけ）は、画面は 0/0 で並べ、AI は誰も並べない
          行.練習日数 > 0 && ((!行.部員.enrollment && !いなかった.has(行.部員.id)) || 行.来た回数 > 0)
      );
      const 注文 = { 期間: 期間にする(始め, 終わり), 練習日, 今日, 手がかり };
      const 年 = 出欠の集計(人たち, 記録たち, 注文);
      const AI = [...年.一覧, ...年.一度も来ていない人.map((行) => ({ ...行, 来た回数: 0 }))];
      const 形 = (名前, 来た回数, 欠席) => `${名前}/${来た回数}/${欠席}`;
      const 甲 = 見せる.map((行) => 形(行.部員.name, 行.来た回数, 行.欠席)).sort();
      const 乙 = AI.map((行) => 形(行.名前, 行.来た回数, 行.欠席)).sort();
      if (甲.join() !== 乙.join())
        食い違い.push({ 種, 年度, 何: '画面と AI', 画面: 甲.join(' '), AI: 乙.join(' ') });
      for (const 行 of 画面) {
        const 素 = 素朴に(行.部員, 部, 始め, 終わり);
        if (素.印だけ) continue; // 出ていない日の印どうしの重なり（遅刻と欠席など）は、順で決まるので見ない
        if (素.来た !== 行.来た回数 || 素.欠席 !== 行.欠席)
          食い違い.push({ 種, 年度, 人: 行.部員.id, 何: '素朴', 素, 画面: [行.来た回数, 行.欠席] });
      }
      const 月 = 出欠を月ごとに(人たち, 記録たち, 注文);
      if (月.数え方 !== '練習日') continue; // 練習日の無い月は、記録の印で数えるので比べない
      const 合計 = 月.一覧.reduce(
        (計, 人) => 計 + 人.月ごと.reduce((小計, 一月) => 小計 + 一月.来た回数, 0),
        0
      );
      const 年の合計 = AI.reduce((計, 行) => 計 + 行.来た回数, 0);
      if (合計 !== 年の合計) 食い違い.push({ 種, 年度, 何: '月ごとの合計', 合計, 年の合計 });
    }
  }
  assert.deepEqual(食い違い.slice(0, 5), [], `${食い違い.length} 件の食い違い`);
});
