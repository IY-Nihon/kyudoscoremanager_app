/**
 * 記録の絞り込みと、図の点ごとの数え方。履歴・分析の画面で使う（2027-01-02 に画面から分けた）。
 * 画面にも雲にも触れない（test/kirokuNoShibori.test.js）
 */
'use strict';

const 学 = require('./gakunen');
const 集 = require('./statsRules');
const 検索 = require('./kensaku');

const 月すべて = 'すべて';
const 数の日時 = (記録) => (typeof 記録.date === 'number' ? 記録.date : Number(記録.date));
const 年月の札 = (日付) => `${日付.getFullYear()}/${String(日付.getMonth() + 1).padStart(2, '0')}`;

/** 選んだタグで絞る。'AND' は全部、ほかはどれか 1 つ。選んでいなければ元のまま（同じ一覧）を返す */
function タグで絞る(記録たち, 選んだ, 合わせ方) {
  if (!選んだ || 選んだ.length === 0) return 記録たち;
  return 記録たち.filter((記録) => {
    const タグたち = 記録.tags || [];
    return 合わせ方 === 'AND'
      ? 選んだ.every((タグ) => タグたち.includes(タグ))
      : 選んだ.some((タグ) => タグたち.includes(タグ));
  });
}

/** その年度に記録のある月（'2026/04' の形。古い順） */
function 記録のある月(記録たち, 年度) {
  const 集めた = new Set();
  for (const 記録 of 記録たち) {
    const 日付 = new Date(記録.date);
    if (学.年度(日付) === 年度) 集めた.add(年月の札(日付));
  }
  return [...集めた].sort((甲, 乙) => 甲.localeCompare(乙));
}

/** 履歴の検索の文に当たるか。題・メモ・日付・列の名前（区切りのチーム名も）・途中交代で入った人の名前を見る */
function 検索に当たる記録か(記録, 文) {
  const 当たる = (中身) => 検索.検索に当たる(中身, 文);
  const 射手たち = 記録.archers || [];
  const 並び = Array.isArray(射手たち)
    ? 射手たち
    : typeof 射手たち === 'object'
      ? Object.values(射手たち)
      : [];
  return (
    並び.some((射手) => [射手?.name, ...Object.values((射手 && 射手.substitutions) || {})].some(当たる)) ||
    [記録.title, 記録.note, ...検索.日付の言い方(数の日時(記録))].some(当たる)
  );
}

/**
 * 履歴の一覧に出す記録（新しい順）。検索の文があれば年度・月では絞らず、全部から探す
 * @param {any[]} 記録たち
 * @param {{年度: number, 月: string, 検索の文: string}} 範囲 月は '2026/04' か 月すべて（年度を一続きで見る）
 */
function 履歴の範囲(記録たち, { 年度, 月, 検索の文 }) {
  const 検索中 = 検索の文.trim().length > 0;
  return (記録たち || [])
    .filter((記録) => {
      if (!記録) return false;
      const 日時 = 数の日時(記録);
      if (isNaN(日時)) return false;
      if (検索中) return 検索に当たる記録か(記録, 検索の文);
      const 日付 = new Date(日時);
      return 学.年度(日付) === 年度 && (月 === 月すべて || 年月の札(日付) === 月);
    })
    .sort((甲, 乙) => 乙.date - 甲.date);
}

/**
 * 分析の期間に入る記録か。種類ごとに要る値だけを見る
 * @param {{種類: string, 年?: number, 月?: number, 年度?: number, 始め?: number, 終わり?: number}} 期間
 */
function 分析の期間に入るか(記録, 期間, 今 = Date.now()) {
  const 日 = new Date(記録.date);
  if (期間.種類 === '直近30日') return 今 - 記録.date <= 30 * 86400000;
  if (期間.種類 === '月ごと') return 日.getFullYear() === 期間.年 && 日.getMonth() + 1 === 期間.月;
  if (期間.種類 === '年度') return 学.年度(日) === 期間.年度;
  if (期間.種類 === '期間指定') {
    日.setHours(0, 0, 0, 0);
    return (
      日.getTime() >= new Date(期間.始め).setHours(0, 0, 0, 0) &&
      日.getTime() <= new Date(期間.終わり).setHours(23, 59, 59, 999)
    );
  }
  return true;
}

/** 推移の図の点の札。刻み … 'day'・'month'・ほかは年度 */
function 点の札(日時, 刻み) {
  const 日付 = new Date(日時);
  const 年月 = `${日付.getFullYear()}/${日付.getMonth() + 1}`;
  return 刻み === 'day' ? `${年月}/${日付.getDate()}` : 刻み === 'month' ? 年月 : `${学.年度(日付)}年度`;
}
/** 札の形から刻みを読む（点の札 の逆） */
const 札の刻み = (札) => (札.endsWith('年度') ? 'year' : 札.split('/').length === 2 ? 'month' : 'day');

/** 押した点（札）の期間の記録だけ。押していなければ全部 */
const 点の期間で絞る = (記録たち, 札) =>
  札 ? (記録たち || []).filter((記録) => 記録 && 点の札(記録.date, 札の刻み(札)) === 札) : 記録たち || [];

/** その人の矢所（○×の付いた射だけ）。数えるのは id だけ（名前で拾うと、1 つの射が 2 人に入る） */
function その人の矢所(記録たち, 部員ID) {
  const 出 = [];
  for (const 記録 of 記録たち)
    for (const 射手 of (記録 && Array.isArray(記録.archers) && 記録.archers) || [])
      ((射手 && 射手.arrowLocations) || []).forEach((所, 番) => {
        const mark = 射手.marks ? 射手.marks[番] : undefined;
        if (所 && (mark === '○' || mark === '×') && 集.その人の射か(射手, 番, 部員ID))
          出.push(Object.assign({}, 所, { mark, shotIndex: 番 }));
      });
  return 出;
}

/** その人の的中率の推移（古い順。引いていない点は出さない）。details は点を押したときに出す記録の一覧 */
function 推移を数える(記録たち, 部員ID, 刻み) {
  if (!部員ID) return [];
  const 点たち = new Map();
  for (const 記録 of 記録たち) {
    let 中り = 0;
    let 射数 = 0;
    for (const 射手 of Array.isArray(記録.archers) ? 記録.archers : [])
      ((射手 && 射手.marks) || []).forEach((印, 番) => {
        if ((印 !== '○' && 印 !== '×') || !集.その人の射か(射手, 番, 部員ID)) return;
        射数++;
        if (印 === '○') 中り++;
      });
    const 札 = 点の札(記録.date, 刻み);
    if (!点たち.has(札)) 点たち.set(札, { label: 札, hits: 0, shots: 0, date: 記録.date, details: [] });
    if (射数 === 0) continue;
    const 点 = 点たち.get(札);
    点.hits += 中り;
    点.shots += 射数;
    点.details.push({
      sessionId: 記録.id,
      date: new Date(記録.date).toLocaleDateString('ja-JP'),
      title: 記録.title || '無題の練習',
      stats: `${中り}/${射数} (${((中り / 射数) * 100).toFixed(0)}%)`,
    });
  }
  return [...点たち.values()]
    .filter((点) => 点.shots > 0)
    .map((点) => Object.assign(点, { rate: (点.hits / 点.shots) * 100 }))
    .sort((甲, 乙) => 甲.date - 乙.date);
}

/** 順位の並び：的中率の高い順、同じなら射数の多い順 */
const 順位の順 = (甲, 乙) => (Math.abs(乙.rate - 甲.rate) > 0.01 ? 乙.rate - 甲.rate : 乙.shots - 甲.shots);

/**
 * 並べた人に順位を付ける。射数の下限に足りない人は順位に入れない。的中率も射数も同じなら同じ順位
 * @param {any[]} 並んだ人たち 順位の順 に並べたもの
 * @param {{type?: string, value?: number}} 決め方 'count' は射数、ほかは最多の射数に対する割合
 */
function 順位に分ける(並んだ人たち, 決め方) {
  const { type = 'ratio', value = 0 } = 決め方 || {};
  const 最多 = Math.max(...並んだ人たち.map((人) => 人.shots), 0);
  const 下限 = type === 'count' ? value : Math.floor(最多 * (type === 'ratio' ? value : 0));
  const 入る = 並んだ人たち.filter((人) => 人.shots >= 下限);
  let 順位 = 1;
  return {
    最多,
    下限,
    順位つき: 入る.map((人, 番) => {
      const 前 = 入る[番 - 1];
      if (前 && !(Math.abs(人.rate - 前.rate) < 0.01 && 人.shots === 前.shots)) 順位 = 番 + 1;
      return Object.assign({}, 人, { displayRank: 順位 });
    }),
    入らない: 並んだ人たち.filter((人) => 人.shots < 下限),
  };
}

module.exports = {
  月すべて,
  タグで絞る,
  記録のある月,
  検索に当たる記録か,
  履歴の範囲,
  分析の期間に入るか,
  点の札,
  点の期間で絞る,
  その人の矢所,
  推移を数える,
  順位の順,
  順位に分ける,
};
