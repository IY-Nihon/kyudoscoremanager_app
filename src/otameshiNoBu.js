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

  // 矢の癖（的の中心からのずれ・散らばり）。矢所は直近 3 か月の全員の全射に付ける（12/7 本人）
  const 矢の癖 = 部員.map(() => {
    const 角 = 引く() * 2 * Math.PI;
    const 寄り = 引く() * 0.25;
    return { x: Math.cos(角) * 寄り, y: Math.sin(角) * 寄り, 散り: 0.28 + 引く() * 0.14 };
  });
  /** 正規分布の乱数（平均 0・幅 1） */
  const 揺れ = () => Math.sqrt(-2 * Math.log(1 - 引く())) * Math.cos(2 * Math.PI * 引く());
  const 二桁に = (数) => Math.round(数 * 100) / 100;
  /**
   * 1 射の矢所（的の中心が 0・縁が 1。src/ArrowLocationPopover.js と同じ）。的は星的 36cm（本番で使われている的）。
   * 本番の矢所（12/7 に読むだけで集計）は、○ が中心から 0.6 前後（1 割が 0.18 まで・9 割が 0.9 まで）、
   * × が 1.06〜1.43。○ は的の内、× は的の外に置く（入れる画面と同じ決まり）
   */
  const 矢所を作る = (番, 印) => {
    const 癖 = 矢の癖[番];
    if (印 === '○') {
      for (let 回 = 0; 回 < 20; 回++) {
        const x = 癖.x + 揺れ() * 癖.散り;
        const y = 癖.y + 揺れ() * 癖.散り;
        if (Math.hypot(x, y) <= 0.97) return { x: 二桁に(x), y: 二桁に(y), targetType: 'hoshi36' };
      }
      return { x: 二桁に(癖.x), y: 二桁に(癖.y), targetType: 'hoshi36' };
    }
    // 外れは癖の向きに寄せる（癖が小さい人はばらける）
    const 癖の角 = Math.atan2(癖.y, 癖.x);
    const 角 = Math.hypot(癖.x, 癖.y) > 0.1 && 引く() < 0.5 ? 癖の角 + 揺れ() * 0.8 : 引く() * 2 * Math.PI;
    const 距離 = Math.min(1.7, 1.04 + Math.abs(揺れ()) * 0.22);
    return { x: 二桁に(Math.cos(角) * 距離), y: 二桁に(Math.sin(角) * 距離), targetType: 'hoshi36' };
  };

  // 記録の種類（タグ・射数）。タグは本番でよく使われているもの（12/7 に読むだけで集計。団体ごとの言葉は使わない）
  const 種類たち = {
    正規練習: { 射数: 12, 来る: 1 },
    部内戦: { 射数: 20, 来る: 1.1 },
    自主稽古: { 射数: 8, 来る: 0.3 },
    合宿: { 射数: 20, 来る: 1.15 },
    大会: { 射数: 12, 来る: 0 },
    練習試合: { 射数: 20, 来る: 0 },
  };
  // 大会と練習試合は、地力の上の人から出る（大会 10 人・練習試合 15 人）
  const 上手な順 = 部員.map((人, 番) => 番).sort((a, b) => 人の性質[b].地力 - 人の性質[a].地力);
  const 学生 = 決まり.学年たち.length > 0;
  // 自主稽古の曜日：練習の無い曜日のうち、日曜を除いた最初の日
  const 自主の曜日 = [1, 2, 3, 4, 5, 6].find((曜) => !決まり.曜日.includes(曜));
  /** その日の記録の種類（無ければ null）。月の第何週かで決める */
  const 日の種類 = (日) => {
    const 曜日 = 日本の曜日(日);
    const 日付 = 日本の日付(日);
    const 月 = Number(日付.slice(5, 7));
    const 何日 = Number(日付.slice(8, 10));
    const 第何 = Math.ceil(何日 / 7);
    if (学生 && 月 === 8 && 何日 >= 10 && 何日 <= 12) return '合宿';
    if (曜日 === 0 && 第何 === 2 && [5, 6, 9, 10, 11, 2].includes(月)) return '大会';
    if (曜日 === 0 && 第何 === 3 && [4, 7, 12, 3].includes(月)) return '練習試合';
    if (決まり.曜日.includes(曜日)) {
      const 月末 = 日本の日付(日 + 7 * 一日).slice(5, 7) !== 日付.slice(5, 7);
      return (曜日 === 0 || 曜日 === 6) && 月末 ? '部内戦' : '正規練習';
    }
    if (曜日 === 自主の曜日 && 引く() < 0.6) return '自主稽古';
    return null;
  };

  // 練習日：昨日から 1 年さかのぼり、決まった曜日（出欠で数える日）。記録はそのほかに自主稽古・大会・練習試合・合宿の日もある
  const 練習日 = [];
  const 記録 = [];
  const 昨日 = 日本の0時(今) - 一日;
  const 矢所の始め = 昨日 - 91 * 一日;
  for (let 日 = 昨日 - 364 * 一日; 日 <= 昨日; 日 += 一日) {
    const 種 = 日の種類(日);
    if (!種) continue;
    const 曜日 = 日本の曜日(日);
    const 日付 = 日本の日付(日);
    const { 射数, 来る } = 種類たち[種];
    const 進み = (日 - (昨日 - 364 * 一日)) / (364 * 一日);
    const 出る人 =
      種 === '大会' ? new Set(上手な順.slice(0, 10)) : 種 === '練習試合' ? new Set(上手な順.slice(0, 15)) : null;
    const 矢所も = 日 >= 矢所の始め;
    const 来た人 = [];
    部員.forEach((人, 番) => {
      const 性 = 人の性質[番];
      if (出る人 ? !出る人.has(番) || 引く() > 0.92 : 引く() > Math.min(0.97, 性.出席 * 来る)) return;
      const 率 = Math.min(0.92, Math.max(0.08, 性.地力 + 性.伸び * 進み + (引く() - 0.5) * 0.12));
      const 印 = Array.from({ length: 射数 }, () => (引く() < 率 ? '○' : '×'));
      来た人.push({
        id: `a${来た人.length + 1}`,
        name: 人.name,
        memberId: 人.id,
        gender: 人.gender,
        grade: 人.grade,
        marks: 印,
        ...(矢所も ? { arrowLocations: 印.map((一つ) => 矢所を作る(番, 一つ)) } : {}),
        isSeparator: false,
        isTotalCalculator: false,
        isGuest: false,
      });
    });
    // 大会・練習試合の日は出欠で数えない（出る人だけが行く）
    if (決まり.曜日.includes(曜日) && !出る人) 練習日.push(日付);
    if (!来た人.length) continue;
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
    記録.push({
      id: `ses-ot-${日付.replace(/-/g, '')}`,
      date: 日 + (種 === '大会' || 種 === '練習試合' ? 13 : 18) * 3600 * 1000,
      title: 種,
      note: '',
      shotCount: 射数,
      includeInStats: true,
      tags: [`#${種}`],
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
      tagTemplates: ['#正規練習', '#自主稽古', '#部内戦', '#大会', '#練習試合', '#合宿'],
    },
    部員,
    記録,
    練習日,
  };
}

module.exports = { 架空の部を作る, 部の決まり };
