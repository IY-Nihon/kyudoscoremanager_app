'use strict';

/**
 * 部の年のふりかえり（src/FurikaeriBuModal.js）の数え方。画面にも雲にも触れない。
 * 1 射が誰のものか・集計に入れる記録かは statsRules の決まりのまま。期間はその年の 1〜12 月。
 */
const { その射の部員id, 引いた射か, 集計に入れるか, 成績を数える } = require('./statsRules');

/** 前半と後半を比べるときに、それぞれ要る射数（少ないと偶然で大きく動く） */
const 比べる射数 = 100;

/**
 * ふりかえる年。出すのは年末年始だけ：12 月はその年、1 月 15 日までは前の年。ほかの時期は null（入口を出さない。
 * 年の途中や明けてすぐは記録が少なく、見るものが無い。2026-12-17 本人「半月程」「（16 日からの新しい年は）いる？」）。
 * @param {Date} 今
 * @returns {number|null}
 */
function ふりかえる年(今) {
  if (今.getMonth() === 11) return 今.getFullYear();
  return 今.getMonth() === 0 && 今.getDate() <= 15 ? 今.getFullYear() - 1 : null;
}

/** 多い順の上位。同じ数は同じ順位（1・1・3）。0 は載せない。同じ順位の途中では切らない */
function 順位を付ける(人たち, 値を読む, 人数 = 3) {
  const 並び = 人たち
    .map((人) => ({ 人, 値: 値を読む(人) }))
    .filter((一つ) => 一つ.値 > 0)
    .sort((甲, 乙) => 乙.値 - 甲.値);
  return 並び
    .map((一つ) => ({ ...一つ, 位: 並び.findIndex((他) => 他.値 === 一つ.値) + 1 }))
    .filter((一つ) => 一つ.位 <= 人数);
}

/**
 * @param {any[]} 記録たち 団体の記録（絞らずに渡す）
 * @param {{id:any, name:string}[]} 名簿 部員と卒業生
 * @param {number} 年
 * @returns {any} 誰も引いていなければ null
 */
function 部の年を数える(記録たち, 名簿, 年) {
  const 期間 = (Array.isArray(記録たち) ? 記録たち : [])
    .filter((記録) => 集計に入れるか(記録) && Array.isArray(記録.archers) && new Date(記録.date).getFullYear() === 年)
    .sort((甲, 乙) => new Date(甲.date).getTime() - new Date(乙.date).getTime());
  const 人たち = new Map(
    (名簿 || []).map((部員) => [
      String(部員.id),
      { id: String(部員.id), 名前: 部員.name, 射: 0, 的中: 0, 続き: 0, 連中: 0, 日: new Set(), 半: [{ 射: 0, 的中: 0 }, { 射: 0, 的中: 0 }] },
    ])
  );
  const 部の日 = new Set();
  for (const 記録 of 期間) {
    const 日時 = new Date(記録.date);
    const 日 = `${日時.getMonth()}/${日時.getDate()}`;
    for (const 射手 of 記録.archers) {
      if (!射手 || 射手.isSeparator || 射手.isTotalCalculator) continue;
      (Array.isArray(射手.marks) ? 射手.marks : []).forEach((印, 射目) => {
        if (!引いた射か(印)) return;
        const 人 = 人たち.get(String(その射の部員id(射手, 射目)));
        if (!人) return;
        const 半 = 人.半[日時.getMonth() < 6 ? 0 : 1];
        人.射++;
        半.射++;
        人.日.add(日);
        部の日.add(日);
        if (印 === '○') {
          人.的中++;
          半.的中++;
          人.続き++;
          人.連中 = Math.max(人.連中, 人.続き);
        } else 人.続き = 0;
      });
    }
  }
  const 引いた人 = [...人たち.values()]
    .filter((人) => 人.射)
    .map((人) => {
      const [前, 後] = 人.半.map((半) => (半.射 >= 比べる射数 ? (半.的中 / 半.射) * 100 : null));
      return { ...人, 日数: 人.日.size, 前, 後, 伸び: 前 !== null && 後 !== null ? 後 - 前 : 0, 皆中: 成績を数える(期間, 人.id).patterns.kaichu };
    });
  if (!引いた人.length) return null;
  const 射 = 引いた人.reduce((計, 人) => 計 + 人.射, 0);
  const 的中 = 引いた人.reduce((計, 人) => 計 + 人.的中, 0);
  const 整 = (値) => Math.round(値);
  const 部門 = [
    { 名: '一番中てた人', 補足: '', 値: (人) => 人.的中, 書く: (人) => 人.的中.toLocaleString('ja-JP'), 単位: '中' },
    { 名: '一番長い連中', 補足: '日をまたいで数える', 値: (人) => 人.連中, 書く: (人) => String(人.連中), 単位: '連中' },
    { 名: '一番皆中した人', 補足: '', 値: (人) => 人.皆中, 書く: (人) => String(人.皆中), 単位: '回' },
    // 画面に出る差が 1 以上の人だけ（「+0%」を「伸びた」と言わない）
    { 名: '一番伸びた人', 補足: '前半と後半の的中率の差', 値: (人) => (整(人.伸び) >= 1 ? 人.伸び : 0), 書く: (人) => `+${整(人.伸び)}`, 単位: '%' },
    { 名: '一番練習に来た人', 補足: '', 値: (人) => 人.日数, 書く: (人) => String(人.日数), 単位: '日' },
  ]
    .map(({ 名, 補足, 値, 書く, 単位 }) => ({
      名,
      補足,
      単位,
      上位: 順位を付ける(引いた人, 値).map(({ 人, 位 }) => ({ 位, id: 人.id, 名前: 人.名前, 値: 書く(人) })),
    }))
    .filter((一つ) => 一つ.上位.length);
  return { 年, 射, 的中, 率: (的中 / 射) * 100, 人数: 引いた人.length, 日数: 部の日.size, 部門 };
}

module.exports = { 部の年を数える, ふりかえる年, 順位を付ける, 比べる射数 };
