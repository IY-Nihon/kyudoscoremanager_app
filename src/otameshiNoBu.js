'use strict';

/**
 * お試しモードの架空の部（部員 40 人・1 年分の記録）を作る。端末の中だけで使い、雲には書かない。
 * 形は検証環境の撮影用の団体を作る台本（scripts/seed-homepage-shots.mjs）と同じ。名前はよくある姓と名の組み合わせ
 * （12/6 深夜 本人）。種を決めて引くので、何度開いても同じ部になる（今日の日付から 1 年さかのぼる）。
 */

/** 部の種類（ログイン画面で選ぶ）→ 団体の種類（src/gakunen.js）・部の名前・練習する曜日（0＝日） */
const 部の決まり = Object.freeze({
  高校: { 種類ID: 'school3', 名前: 'お試し高校 弓道部', 学年たち: [1, 2, 3], 曜日: [1, 3, 5, 6] },
  大学: { 種類ID: 'univ4', 名前: 'お試し大学 弓道部', 学年たち: [1, 2, 3, 4], 曜日: [2, 4, 6] },
  一般: { 種類ID: 'club', 名前: 'お試し弓道会', 学年たち: [], 曜日: [0, 3] },
});

const 姓たち =
  '佐藤 鈴木 高橋 田中 伊藤 渡辺 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 斎藤 清水 山崎 森 池田 橋本 阿部 石川 山下 中島 石井 小川 前田 岡田 長谷川 藤田 後藤 近藤 村上 遠藤 青木 坂本'.split(
    ' '
  );
const 男の名 = '翔太 大輝 蓮 湊 陽翔 悠真 樹 大和 颯 健太 拓海 優斗 陸 海斗 隼人 直樹 和也 誠 亮 智也'.split(
  ' '
);
const 女の名 =
  '結衣 陽菜 美咲 葵 さくら 莉子 芽依 澪 紬 楓 七海 彩花 優花 真由 千尋 遥 舞 菜々子 美月 愛'.split(' ');

/** 決まった並びの乱数（0 以上 1 未満） */
function 乱数(種) {
  let s = 種 >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

const 一日 = 24 * 3600 * 1000;
/** 日本時間の YYYY-MM-DD */
const 日本の日付 = (ミリ秒) => {
  const d = new Date(ミリ秒 + 9 * 3600 * 1000);
  const 二桁 = (数) => String(数).padStart(2, '0');
  return `${d.getUTCFullYear()}-${二桁(d.getUTCMonth() + 1)}-${二桁(d.getUTCDate())}`;
};
/** 日本時間のその日の 0 時（ms） */
const 日本の0時 = (ミリ秒) => {
  const d = new Date(ミリ秒 + 9 * 3600 * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 9 * 3600 * 1000;
};
/** 日本時間の曜日（0＝日） */
const 日本の曜日 = (ミリ秒) => new Date(ミリ秒 + 9 * 3600 * 1000).getUTCDay();

/**
 * 架空の部を作る。
 * @param {'高校'|'大学'|'一般'} 種類
 * @param {number} [今] 今の時刻（ms）。記録は昨日までの 1 年分
 */
function 架空の部を作る(種類, 今 = Date.now()) {
  const 決まり = 部の決まり[種類] || 部の決まり.大学;
  const 引く = 乱数(20261206 + Object.keys(部の決まり).indexOf(種類) * 7919);
  const 今年 = new Date(今 + 9 * 3600 * 1000).getUTCFullYear();

  // 部員 40 人。姓は重ねず、名は性別ごとに引く（男 22・女 18）
  const 使った名 = new Set();
  const 部員 = 姓たち.map((姓, 番) => {
    const 男 = 番 % 9 < 5;
    const 名たち = 男 ? 男の名 : 女の名;
    let 名 = 名たち[Math.floor(引く() * 名たち.length)];
    while (使った名.has(姓 + 名)) 名 = 名たち[Math.floor(引く() * 名たち.length)];
    使った名.add(姓 + 名);
    const 学年たち = 決まり.学年たち;
    const 学年 = 学年たち.length ? 学年たち[番 % 学年たち.length] : 0;
    return {
      id: `mem-ot-${String(番 + 1).padStart(2, '0')}`,
      // 姓名の間に空白（メンバーの欄の決まり「姓名の間にスペースを入力してください」と同じ形）
      name: `${姓} ${名}`,
      grade: 学年,
      gender: 男 ? '男子' : '女子',
      termKi: null,
      ...(学年たち.length ? {} : { joinedYear: 今年 - Math.floor(引く() * 15) }),
      lastModified: 今,
      syncStatus: '同期済み',
    };
  });
  // 人ごとの地力（的中率 30〜72%）と出席のしやすさ。1 年生（学年の無い会は 3 人に 1 人）は 1 年で伸びる
  const 人の性質 = 部員.map((人, 番) => ({
    地力: 0.3 + 引く() * 0.42,
    伸び: 人.grade === 1 || (!決まり.学年たち.length && 番 % 3 === 0) ? 0.12 + 引く() * 0.1 : 引く() * 0.04,
    出席: (決まり.学年たち.length ? 0.78 : 0.55) + 引く() * 0.18,
  }));

  // 練習日：昨日から 1 年さかのぼり、決まった曜日。月の最後の土・日は記録会（20 射）
  const 練習日 = [];
  const 記録 = [];
  const 昨日 = 日本の0時(今) - 一日;
  for (let 日 = 昨日 - 364 * 一日; 日 <= 昨日; 日 += 一日) {
    const 曜日 = 日本の曜日(日);
    if (!決まり.曜日.includes(曜日)) continue;
    const 日付 = 日本の日付(日);
    const 記録会 = (曜日 === 0 || 曜日 === 6) && 日本の日付(日 + 7 * 一日).slice(5, 7) !== 日付.slice(5, 7);
    const 射数 = 記録会 ? 20 : 8;
    const 進み = (日 - (昨日 - 364 * 一日)) / (364 * 一日);
    const 来た人 = [];
    部員.forEach((人, 番) => {
      const 性 = 人の性質[番];
      if (引く() > 性.出席) return;
      const 率 = Math.min(0.92, Math.max(0.08, 性.地力 + 性.伸び * 進み + (引く() - 0.5) * 0.12));
      来た人.push({
        id: `a${来た人.length + 1}`,
        name: 人.name,
        memberId: 人.id,
        gender: 人.gender,
        grade: 人.grade,
        marks: Array.from({ length: 射数 }, () => (引く() < 率 ? '○' : '×')),
        isSeparator: false,
        isTotalCalculator: false,
        isGuest: false,
      });
    });
    // 立ち順は日ごとに入れ替え、5 人ずつの立にする（間に区切り。記録画面の「間隔」と同じ形）。
    // 1 列のままだと射位が「23番」になり、大前・落が成り立たない
    for (let i = 来た人.length - 1; i > 0; i--) {
      const j = Math.floor(引く() * (i + 1));
      [来た人[i], 来た人[j]] = [来た人[j], 来た人[i]];
    }
    const 射手たち = [];
    来た人.forEach((射手, 番) => {
      if (番 > 0 && 番 % 5 === 0)
        射手たち.push({
          id: `s${番}`,
          name: '',
          gender: '未設定',
          grade: 0,
          marks: [],
          isSeparator: true,
          isTotalCalculator: false,
          isGuest: false,
        });
      射手たち.push(射手);
    });
    練習日.push(日付);
    記録.push({
      id: `ses-ot-${日付.replace(/-/g, '')}`,
      date: 日 + 18 * 3600 * 1000,
      title: 記録会 ? '記録会' : '通常練習',
      note: '',
      shotCount: 射数,
      includeInStats: true,
      tags: [記録会 ? '#記録会' : '#正規練習'],
      archerNames: 来た人.map((射手) => 射手.name),
      archers: 射手たち,
      createdBy: 'group',
      lastModified: 日 + 20 * 3600 * 1000,
      syncStatus: '同期済み',
    });
  }

  return {
    鍵: 'otameshi',
    公開ID: '000000',
    名前: 決まり.名前,
    種類ID: 決まり.種類ID,
    設定: {
      groupType: 決まり.種類ID,
      promotionCheck: false,
      useTerm: false,
      autoPromotionEnabled: false,
      lastPromotionYear: 今年,
      tagTemplates: ['#正規練習', '#記録会', '#自主稽古'],
    },
    部員,
    記録,
    練習日,
  };
}

module.exports = { 架空の部を作る, 部の決まり };
