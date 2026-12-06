'use strict';

/**
 * お試しモードの AI（12/6 深夜 本人：質問例だけ、架空の部の記録から作った答えと図を返す。自由な質問には
 * 「お試しでは質問例だけ答えます」）。本物の模型（Gemini）にも中継にも送らない（中継は本番と枠を共有している）。
 *
 * ■ 形
 * AIChatBot の model（generateContentStream）をこの偽物に替える。質問例ごとに決まった道具を呼ばせ、
 * 道具の計算・図は AIChatBot の本物の道（chatStats・chatAggregate・chatTeams・chatFigures）をそのまま通す。
 * 返ってきた結果から、ここで文を組む。数字は道具の返りのまま（書き写さない・計算し直さない）。
 *
 * ■ 見分け方
 * 質問例は押すと入力欄に入り、編集してから送れる（名前や月を変えられる）。文の形（パターン）で見分け、
 * 名前・月はそこから読む。形に合わない文は「お試しでは質問例だけ答えます」。
 */

const { qaData } = require('./chatKnowledge');

const 断りの文 = 'お試しでは質問例だけ答えます';

const 二桁 = (数) => String(数).padStart(2, '0');
/** 端末の日付（YYYY-MM-DD）。世界標準時で読むと日本の朝が前の日になる */
const 日付の字 = (日) => `${日.getFullYear()}-${二桁(日.getMonth() + 1)}-${二桁(日.getDate())}`;
/** その月の初日と末日 */
const 月の範囲 = (年, 月) => ({
  dateFrom: `${年}-${二桁(月)}-01`,
  dateTo: 日付の字(new Date(年, 月, 0)),
});
/** '2026/12/5' や '2026-12-05' を「12/5」に */
const 月日 = (字) => {
  const 合 = String(字 || '').match(/\d{4}[-/](\d{1,2})[-/](\d{1,2})/);
  return 合 ? `${Number(合[1])}/${Number(合[2])}` : String(字 || '');
};
const 率 = (数) => (Number.isFinite(数) ? `${Math.round(数 * 10) / 10}%` : '—');
const 差の字 = (数) => `${数 > 0 ? '+' : '−'}${Math.abs(Math.round(数 * 10) / 10)}ポイント`;
/** Q&A（src/chatKnowledge.js）の答えの部分 */
const QAの答え = (番) => {
  const 問答 = qaData.find((一つ) => 一つ.t.startsWith(番 + ':'));
  return 問答 ? 問答.t.replace(/^[^\n]*\n\s*A:\s*/, '') : '';
};

/** 射位の答えの締め。その射位の率と全体の率の差で言い分ける（その射位のほうが 3 ポイントより低ければ言わない） */
const 締めの一文 = (人, 射位) => {
  const 差 = 人.的中率 - 人.全体の的中率;
  if (差 > 3)
    return `\n\n${人.名前}さんは全体（${率(人.全体の的中率)}）より${射位}で当てていて、${射位}を任せやすそうです。`;
  if (差 >= -3) return `\n\n${人.名前}さんは${射位}でも全体と変わらず当てていて、${射位}を任せやすそうです。`;
  return '';
};

/** 道具が断った・見つからないとき（名前の打ち間違いなど）の文。無ければ null */
const 断りか = (結果) => {
  if (!結果) return '答えを作れませんでした。';
  if (結果.error) return String(結果.error);
  if (結果.success === false) return String(結果.message || '答えを作れませんでした。');
  return null;
};

/**
 * 質問例の形と、呼ぶ道具・答えの文。
 *   形   … 正規表現（空白を詰めた文に当てる）
 *   道具 … (合った, いま) => [{ name, args }]
 *   図   … 図を出す（自動で出ていなければ showFigure を呼ぶ）
 *   文   … (結果たち: {道具の名: 返り}, 合った, いま) => 答えの文
 *   答え … 道具を呼ばずに返す文（使い方）
 */
const 質問たち = [
  {
    形: /^(.+?)さんの最近の調子は[？?]?$/,
    道具: (合) => [{ name: 'getDetailedMemberStats', args: { memberName: 合[1] } }],
    文: (結) => {
      const 人 = 結.getDetailedMemberStats;
      const 断り = 断りか(人);
      if (断り) return 断り;
      const 全体 = parseFloat(人.totalHitRate);
      const 最近 = parseFloat(人.recentHitRate);
      const 向き =
        最近 - 全体 >= 3
          ? '最近は全体より当たっていて、上り調子です。'
          : 全体 - 最近 >= 3
            ? '最近は全体より少し下がっています。'
            : '最近も全体とほぼ同じで、安定しています。';
      const 直近 = (人.recentSessionsDetail || [])
        .slice(0, 5)
        .map((記) => `・${月日(記.date)} ${記.title}（${記.position}）${記.result} ${記.marks}`)
        .join('\n');
      return (
        `${人.name}さんの全期間の的中率は ${人.totalHitRate}（${人.totalArrows}射・${人.totalSessions}回）、最近は ${人.recentHitRate} です。${向き}` +
        (人.kaichuCount ? `皆中は ${人.kaichuCount} 回ありました。` : '') +
        (直近 ? `\n\n直近の記録\n${直近}` : '')
      );
    },
  },
  {
    形: /^(\d{4})年(\d{1,2})月の的中率が高い順に(\d+)人教えて$/,
    道具: (合) => [
      {
        name: 'getAllMembersStats',
        args: { ...月の範囲(Number(合[1]), Number(合[2])), sortBy: '的中率', limit: Number(合[3]) || 3 },
      },
    ],
    図: true,
    文: (結, 合) => {
      const 全 = 結.getAllMembersStats;
      const 断り = 断りか(全);
      if (断り) return 断り;
      const 月 = `${合[1]}年${Number(合[2])}月`;
      if (!全.数えた記録の件数 || !(全.順位 || []).length) return `${月}の記録はまだありません。`;
      const 行 = 全.順位
        .map((人) => `${人.順位}位 ${人.名前} ${率(人.的中率)}（${人.的中}/${人.射数}）`)
        .join('\n');
      return (
        `${月}の的中率が高い順です（${全.数えた記録の件数}回の記録から）。\n${行}\n\n` +
        `部全体は ${率(全.団体全体.的中率)}（${全.団体全体.的中}/${全.団体全体.射数}）でした。`
      );
    },
  },
  {
    形: /^(.+?)さんの矢所の傾向を教えて$/,
    道具: (合) => [{ name: 'getArrowLocationStats', args: { memberName: 合[1] } }],
    文: (結) => {
      const 矢 = 結.getArrowLocationStats;
      const 断り = 断りか(矢);
      if (断り) return 断り;
      if (!矢.arrowCount)
        return `${矢.message || ''}\nお試しの部は矢所を記録していません。設定の「矢所も記録する」をオンにして記録すると、矢所の中心やまとまり、外れ矢の抜ける向きをお答えできます。`.trim();
      return `${矢.name}さんの矢所は ${矢.arrowCount} 本ぶんあります（的中 ${矢.hitCount} 本・${矢.hitRate}）。`;
    },
  },
  {
    形: /^団体全体の的中率はいまどれくらい[？?]?$/,
    道具: () => [{ name: 'aggregateStats', args: { groupBy: ['月'] } }],
    文: (結) => {
      const 集 = 結.aggregateStats;
      const 断り = 断りか(集);
      if (断り) return 断り;
      const 月たち = (集.一覧 || []).slice(-3).reverse();
      const 月の行 = 月たち
        .map((一つ) => `${Number(String(一つ.月).slice(5))}月 ${率(一つ.的中率)}`)
        .join('、');
      return (
        `この1年の部全体の的中率は ${率(集.全体.的中率)}（${集.全体.的中}/${集.全体.射数}・${集.全体.記録の数}回）です。` +
        (月の行 ? `\n最近の月は、${月の行}でした。` : '')
      );
    },
  },
  {
    形: /^最近的中率が落ちている人は[？?]?$/,
    道具: () => [{ name: 'compareMemberStats', args: { sortBy: '下がった', limit: 5 } }],
    図: true,
    文: (結) => {
      const 比 = 結.compareMemberStats;
      const 断り = 断りか(比);
      if (断り) return 断り;
      const 下がった = (比.一覧 || []).filter((人) => 人.差 < 0);
      const 期間 = `${月日(比.今の期間.始め)}〜${月日(比.今の期間.終わり)} と、その前の ${月日(比.前の期間.始め)}〜${月日(比.前の期間.終わり)} を比べました。`;
      if (!下がった.length) return `${期間}的中率が下がった人はいません。`;
      return (
        `${期間}下がり幅の大きい順です。\n` +
        下がった
          .map(
            (人, 番) =>
              `${番 + 1}. ${人.名前} ${率(人.前の期間.的中率)} → ${率(人.今の期間.的中率)}（${差の字(人.差)}）`
          )
          .join('\n') +
        `\n\n部全体は ${率(比.全体.前の期間.的中率)} → ${率(比.全体.今の期間.的中率)}（${差の字(比.全体.差)}）です。`
      );
    },
  },
  {
    形: /^月ごとの的中率の推移を教えて$/,
    道具: () => [{ name: 'aggregateStats', args: { groupBy: ['月'] } }],
    図: true,
    文: (結) => {
      const 集 = 結.aggregateStats;
      const 断り = 断りか(集);
      if (断り) return 断り;
      const 一覧 = (集.一覧 || []).filter((一つ) => 一つ.射数 > 0);
      if (!一覧.length) return '記録がまだありません。';
      const 高 = 一覧.reduce((甲, 乙) => (乙.的中率 > 甲.的中率 ? 乙 : 甲));
      const 低 = 一覧.reduce((甲, 乙) => (乙.的中率 < 甲.的中率 ? 乙 : 甲));
      const 月名 = (一つ) => `${String(一つ.月).slice(0, 4)}年${Number(String(一つ.月).slice(5))}月`;
      return (
        `この1年の部全体の的中率は ${率(集.全体.的中率)} です。いちばん高かったのは ${月名(高)}（${率(高.的中率)}）、` +
        `いちばん低かったのは ${月名(低)}（${率(低.的中率)}）でした。` +
        `最初の月 ${率(一覧[0].的中率)} から最近の月 ${率(一覧[一覧.length - 1].的中率)} へ動いています。`
      );
    },
  },
  {
    形: /^後半の4射で崩れる人は[？?]?$/,
    道具: () => [
      {
        name: 'compareShotRanges',
        args: { firstFrom: 1, firstTo: 4, secondFrom: 5, secondTo: 8, sortBy: '後が下がった', limit: 5 },
      },
    ],
    文: (結) => {
      const 比 = 結.compareShotRanges;
      const 断り = 断りか(比);
      if (断り) return 断り;
      const 崩れ = (比.一覧 || []).filter((人) => 人.差 < 0);
      if (!崩れ.length) return `${比.前の射の範囲}と${比.後の射の範囲}で、後半に下がる人はいませんでした。`;
      return (
        `各記録の${比.前の射の範囲}と${比.後の射の範囲}を比べ、後半に下がる幅の大きい順に並べました。\n` +
        崩れ
          .map(
            (人, 番) =>
              `${番 + 1}. ${人.名前} ${率(人.前の射.的中率)} → ${率(人.後の射.的中率)}（${差の字(人.差)}）`
          )
          .join('\n')
      );
    },
  },
  {
    形: /^チーム戦をしたいので、?(\d+)人ずつ的中率がそろうように組を分けて$/,
    道具: (合) => [{ name: 'makeBalancedTeams', args: { teamSize: Number(合[1]) || 3 } }],
    文: (結) => {
      const 組 = 結.makeBalancedTeams;
      const 断り = 断りか(組);
      if (断り) return 断り;
      const 見込み = (組.組 || []).map((一つ) => 一つ.見込みの的中率).filter(Number.isFinite);
      return (
        `${組.一組の人数}人ずつ、見込みの的中率がそろうように ${組.組の数} 組に分けました（${組.組の人数の内訳}）。` +
        (見込み.length
          ? `組の見込みの的中率は ${率(Math.min(...見込み))}〜${率(Math.max(...見込み))} の間です。`
          : '') +
        ((組.余った人 || []).length ? `組に入らなかった人：${組.余った人.join('・')}` : '') +
        '\n見込みの的中率は、一人ひとりの的中率を、射数が少ないほど部全体の率に寄せた数字です。'
      );
    },
  },
  ...['大前', '落'].map((射位) => ({
    形: new RegExp(射位 === '大前' ? '^大前に向いているのは誰[？?]?$' : '^落で的中率が高いのは誰[？?]?$'),
    道具: () => [{ name: 'getPositionStats', args: { position: 射位 } }],
    文: (結) => {
      const 射 = 結.getPositionStats;
      const 断り = 断りか(射);
      if (断り) return 断り;
      const 順 = (射.その射位の順位 || []).slice(0, 5);
      if (!順.length) return `${射位}で引いた記録がありません。`;
      return (
        `${射位}で引いたときの成績が良い順です（射数の少ない人は全体の率に寄せた「見込み」で並べています）。\n` +
        順
          .map(
            (人) =>
              `${人.順位}. ${人.名前} ${射位}で ${率(人.的中率)}（${人.的中}/${人.射数}）・全体 ${率(人.全体の的中率)}`
          )
          .join('\n') +
        締めの一文(順[0], 射位)
      );
    },
  })),
  {
    形: /^直近(\d+)回の練習の的中率を教えて$/,
    道具: (合) => [{ name: 'getSessionsByDate', args: { recentCount: Number(合[1]) || 3 } }],
    文: (結) => {
      const 記 = 結.getSessionsByDate;
      const 断り = 断りか(記);
      if (断り) return 断り;
      if (!(記.sessions || []).length) return '記録がまだありません。';
      return (
        '直近の練習の部全体の的中率です。\n' +
        記.sessions
          .map((一つ) => `・${月日(一つ.date)} ${一つ.title} ${一つ.hitRate}（${一つ.totalArrows}射）`)
          .join('\n')
      );
    },
  },
  {
    形: /^先月いちばん的中が多かった日は[？?]?$/,
    道具: (合, いま) => {
      const 先月 = new Date(いま.getFullYear(), いま.getMonth() - 1, 1);
      return [
        {
          name: 'getSessionsByDate',
          args: { ...月の範囲(先月.getFullYear(), 先月.getMonth() + 1), sortBy: '的中数' },
        },
      ];
    },
    文: (結) => {
      const 記 = 結.getSessionsByDate;
      const 断り = 断りか(記);
      if (断り) return 断り;
      const 一 = (記.sessions || [])[0];
      if (!一) return '先月の記録はありません。';
      const 的中 = Math.round((parseFloat(一.hitRate) / 100) * 一.totalArrows);
      return `先月いちばん的中が多かったのは ${月日(一.date)} の${一.title}で、部全体で ${的中} 中（${一.totalArrows}射・${一.hitRate}）でした。`;
    },
  },
  {
    形: /^(\d)年生は何人[？?]?(男女の内訳も)?$/,
    道具: (合) => [{ name: 'listMembers', args: { grade: Number(合[1]) } }],
    文: (結, 合) => {
      const 名 = 結.listMembers;
      const 断り = 断りか(名);
      if (断り) return 断り;
      if (!名.人数) return `${合[1]}年生はいません。`;
      const 内訳 = Object.entries(名.性別ごと || {})
        .map(([性, 数]) => `${性} ${数}人`)
        .join('・');
      return `${合[1]}年生は ${名.人数} 人です${内訳 ? `（${内訳}）` : ''}。`;
    },
  },
  {
    // 部員の追加は確かめのカードが出る（押すまで足さない）。お試しでは見本の人で見せる
    形: /^新しい部員を追加して/,
    道具: () => [{ name: 'addMember', args: { name: '中川 陽菜', grade: 1, gender: 'female' } }],
  },
  {
    形: /^(記録|履歴|分析|メンバー|出欠|設定)の画面を開いて$/,
    道具: (合) => [{ name: 'navigateToScreen', args: { screenName: 合[1] } }],
  },
  { 形: /^使い方の案内を見せて$/, 道具: () => [{ name: 'startTutorial', args: {} }] },
  // 使い方（Q&A の答えをそのまま）
  { 形: /^メンバー全員の矢所を見るには[？?]?$/, 答え: () => QAの答え('Q86') },
  { 形: /^記録データをExcelで書き出すには[？?]?$/, 答え: () => QAの答え('Q79') },
  { 形: /^画面をダークモードに変えるには[？?]?$/, 答え: () => QAの答え('Q85') },
  {
    形: /^ライブ記録の使い方を教えて$/,
    答え: () => QAの答え('Q53') + '\n\n※ ライブはお試しでは使えません。団体を作ると使えます。',
  },
  { 形: /^写真から記録を読み取るには[？?]?$/, 答え: () => QAの答え('Q61') },
  { 形: /^記録表を横向きにするには[？?]?$/, 答え: () => QAの答え('Q58') },
  { 形: /^過去の記録を編集するには[？?]?$/, 答え: () => QAの答え('Q11') },
  { 形: /^立ちごとの計と総計の出し方は[？?]?$/, 答え: () => QAの答え('Q74') },
];

/** 質問に合う質問例の形。無ければ null */
function 質問を見分ける(文) {
  // 全角の空白は半角に、続く空白は 1 つに（名前の姓と名の間の空白は残す）
  const 詰めた = String(文 || '')
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const 質問 of 質問たち) {
    const 合 = 詰めた.match(質問.形);
    if (合) return { 質問, 合: 合.map((字) => (typeof 字 === 'string' ? 字.trim() : 字)) };
  }
  return null;
}

/** 会話（contents）から、いま答えている質問と、そのあと返ってきた道具の結果を読む */
function 会話を読む(会話) {
  let 質問の番 = -1;
  for (let i = 会話.length - 1; i >= 0; i--) {
    const 一つ = 会話[i];
    if (一つ && 一つ.role === 'user' && (一つ.parts || []).some((部品) => typeof 部品.text === 'string')) {
      質問の番 = i;
      break;
    }
  }
  const 質問 = 質問の番 >= 0 ? 会話[質問の番].parts.map((部品) => 部品.text || '').join('') : '';
  const 結果たち = {};
  let 図を頼んだ = false;
  for (const 一つ of 会話.slice(質問の番 + 1)) {
    for (const 部品 of 一つ.parts || []) {
      if (部品.functionResponse) {
        if (部品.functionResponse.name === 'showFigure') 図を頼んだ = true;
        else 結果たち[部品.functionResponse.name] = 部品.functionResponse.response;
      }
    }
  }
  return { 質問, 結果たち, 図を頼んだ, 道具を呼んだ: 会話.length - 1 > 質問の番 };
}

/** 次に返す部品（道具の呼び出しか、答えの文） */
function 次の部品(会話, いま) {
  const 読み = 会話を読む(会話);
  const 見分け = 質問を見分ける(読み.質問);
  if (!見分け) return [{ text: 断りの文 }];
  const { 質問, 合 } = 見分け;
  if (質問.答え) return [{ text: 質問.答え(合) }];
  if (!読み.道具を呼んだ) {
    return 質問.道具(合, いま).map((呼び) => ({ functionCall: { name: 呼び.name, args: 呼び.args } }));
  }
  // 図：既定の形がまだ出ていなければ showFigure を 1 回だけ呼ぶ（AIChatBot が 図にするとき を添えてくる）
  if (質問.図 && !読み.図を頼んだ) {
    const 図の分 = Object.values(読み.結果たち)
      .map((結果) => 結果 && 結果.図にするとき)
      .find((分) => 分 && 分.source && !分.出した形);
    if (図の分) return [{ functionCall: { name: 'showFigure', args: { source: 図の分.source } } }];
  }
  return [{ text: 質問.文 ? 質問.文(読み.結果たち, 合, いま) : '' }];
}

/** 流し読みの 1 かけら（SDK の形） */
const かけら = (部品たち) => ({
  candidates: [{ content: { role: 'model', parts: 部品たち }, finishReason: 'STOP' }],
  text: () =>
    部品たち
      .filter((部品) => typeof 部品.text === 'string')
      .map((部品) => 部品.text)
      .join(''),
});

/**
 * AIChatBot の model の代わり。generateContentStream({ contents }) だけ持つ
 * @param {{ いま?: () => Date, 待ち?: number }} 設定 待ち … 考えている間（ミリ秒）。検査では 0
 */
function お試しの模型(設定 = {}) {
  const いま = 設定.いま || (() => new Date());
  const 待ち = Number.isFinite(設定.待ち) ? 設定.待ち : 400;
  return {
    async generateContentStream({ contents }) {
      const 部品たち = 次の部品(contents || [], いま());
      if (待ち) await new Promise((決着) => setTimeout(決着, 待ち));
      const 一つ = かけら(部品たち);
      return {
        stream: (async function* () {
          yield 一つ;
        })(),
        response: Promise.resolve(一つ),
      };
    },
  };
}

module.exports = { お試しの模型, 質問を見分ける, 次の部品, 断りの文 };
