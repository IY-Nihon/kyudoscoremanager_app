'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { View, Text, TouchableOpacity } = require('./rn');
// 「その射は誰のものか」の決まりは1か所に寄せてある（src/statsRules.js）
const 集 = require('./statsRules');
// 弓具を変えた前後で的中率がどう動いたか（src/equipmentTrend.js）
const 弓 = require('./equipmentTrend');
const Icons = require('./ionicons-only');
// 見た目の決まりは分析画面と同じ
const { styles } = require('./analysisStyles');

/*
 * 分析画面の部品（2026-10-05 に AnalysisScreen.js から移した。動きは変えていない）。
 * 分析画面と部員の詳細の窓（AnalysisMemberDetail.js）の両方で使う。
 */

/**
 * 弓具の履歴がまだ無い人に出す案内。
 *
 * 何も出さないと、この節そのものが在ることに気づけない。
 * 記録するところ（メンバー → 弓具管理）だけを伝える。
 */
function 弓具の案内() {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ fontSize: 14, fontWeight: 'bold', color: 色.文字_三, marginBottom: 4 }}>
        弓具を変えた前後
      </Text>
      <Text style={{ fontSize: 11, color: 色.灰, lineHeight: 16 }}>
        まだ弓具の記録がありません。メンバーの画面で「弓具管理」から弓力・矢・弦の変更を残すと、その前後の的中がここに並びます。
      </Text>
    </View>
  );
}
/**
 * 的中の型の節。「三中のうちどこで抜いたか」を並べる。
 *
 * 結果分布（皆中・三中…）は中り数までしか見ないので、同じ三中でも
 * 「留矢を抜いた」のか「初矢を抜いた」のかが分からなかった。
 *
 * 数える決まりは statsRules（型を並べる）に置いてある。ここは並べるだけ。
 * 個人の詳細と、部員として入ったときの自分の画面の2か所から呼ぶ。
 *
 * 比較中は人数ぶん並べる。誰の型かが分かるよう、名前の見出しを付ける
 * （もとは「16通りを人数ぶん並べても読めない」として出していなかったが、
 *  本人の分だけが残るので、かえって紛らわしかった）。
 *
 * @param {any} 成績 statsRules.成績を数える の返り
 * @param {string|null} 期間の名 推移の点を押しているときの期間（見出しに出す）
 * @param {string|null} 誰の 比較中に出す名前の見出し。単体で見るときは渡さない
 */
function 型の節(成績, 期間の名, 誰の) {
  // 開く・畳むを覚える部品にした。比較中は人ぶん並ぶので、名前で鍵を分ける
  return <型の節の部品 key={誰の ? `型:${誰の}` : '型'} 成績={成績} 期間の名={期間の名} 誰の={誰の} />;
}
/**
 * 型の節の中身。見出しを押すと開く（既定は畳む）。
 *
 * もとは常に開いていたが、16通りが縦に並ぶと個人の詳細が長くなり、
 * 下の弓具の節まで遠かった。畳んでいる間は、要点だけを1行で出す。
 *
 * 4射の型のほかに、一射のとき（立で1本しか引いていないとき）と一手のとき（立で2本だけ
 * 引いた記録）の的中率も出す（2026-09-14 に使う人が求めた。「人たちで一本しか
 * 引いていないとき」の的中率）。一手は1本目が甲矢・2本目が乙矢なので、どちらを
 * 抜いたかを言える（四つ矢では甲矢・乙矢が2回ずつ現れて区別できないが、一手の中なら決まる）
 */
function 型の節の部品({ 成績, 期間の名, 誰の }) {
  const [開いている, set開いている] = React.useState(false);
  const 並び = 集.型を並べる((成績 || {}).型 || {});
  const 一射 = (成績 || {}).一射 || { shots: 0, hits: 0 };
  const 一手 = (成績 || {}).一手 || { shots: 0, hits: 0, 型: {} };
  const 手の並び = 集.一手の型を並べる(一手.型 || {});
  if (!並び.length && !一射.shots && !一手.shots) return null;
  // 中り数ごとにまとめて、見出しを1回だけ出す。
  // 型ごとに「三中」を繰り返すと、同じ字が縦に並んで読みにくい
  const 束 = [];
  for (const 型1つ of 並び) {
    const 尻 = 束[束.length - 1];
    if (尻 && 尻.中り === 型1つ.中り) 尻.型たち.push(型1つ);
    else 束.push({ 中り: 型1つ.中り, 呼び名: 型1つ.呼び名, 型たち: [型1つ] });
  }
  const 手の数 = 手の並び.reduce((計, 型1つ) => 計 + 型1つ.回数, 0);
  const 立ちの数 = 並び.reduce((計, 型1つ) => 計 + 型1つ.回数, 0);
  const 率 = (数) => (数.shots > 0 ? ((数.hits / 数.shots) * 100).toFixed(1) + '%' : null);
  const 立ちの皆中 = 並び.find((型1つ) => 型1つ.型 === '○○○○');
  // 畳んでいる間の要点。開かなくても、いちばん見たい数字は分かるように。
  // 無いものは出さない（「一射 —」が並ぶと、何が無いのか分からない）
  const 要点 = [
    一射.shots > 0 ? `一射 ${率(一射)}` : null,
    一手.shots > 0 ? `一手 ${率(一手)}` : null,
    立ちの数 > 0 ? `皆中 ${Math.round(((立ちの皆中 ? 立ちの皆中.回数 : 0) / 立ちの数) * 100)}%` : null,
  ]
    .filter(Boolean)
    .join('　');
  return (
    <View style={{ marginBottom: 20 }}>
      <TouchableOpacity
        testID="的中の型の見出し"
        accessibilityRole="button"
        accessibilityState={{ expanded: 開いている }}
        aria-expanded={開いている}
        accessibilityLabel={誰の ? `的中の型 — ${誰の}` : 期間の名 ? `的中の型 (${期間の名})` : '的中の型'}
        onPress={() => set開いている(!開いている)}
        style={styles.型の見出しの行}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.sectionSubTitle, { marginBottom: 0 }]}>
            {/* 比較中は誰の型かが分からないと読めないので、名前を見出しに出す */}
            {誰の ? `的中の型 — ${誰の}` : 期間の名 ? `的中の型 (${期間の名})` : '的中の型'}
          </Text>
          {!開いている && (
            <Text style={styles.型の要点の行} numberOfLines={1}>
              {要点 + '　押すと開く'}
            </Text>
          )}
        </View>
        <Icons.Ionicons name={開いている ? 'chevron-up' : 'chevron-down'} size={18} color={色.灰} />
      </TouchableOpacity>
      {開いている && (
        <View style={[styles.patternsCardDash, { marginTop: 12 }]}>
          {/* 一射のとき。立で1本しか引いていないときの的中率（2026-12-19 から立ごとに数える） */}
          <Text style={styles.型の区切り}>一射のとき（立で1本だけ引いたとき）</Text>
          <View style={styles.型の行}>
            <Text style={styles.型の要点}>的中率</Text>
            <Text style={一射.shots > 0 ? styles.型の回数 : styles.型の無し}>
              {一射.shots > 0 ? 率(一射) + '（' + 一射.hits + '中／' + 一射.shots + '射）' : 'まだありません'}
            </Text>
          </View>
          {/* 一手のとき。立で2本だけ引いたときの的中率と、2射の型 */}
          <Text style={styles.型の区切り}>
            {'一手のとき（立で2本だけ引いたとき）' + (手の数 > 0 ? '　' + 手の数 + '手' : '')}
          </Text>
          <View style={styles.型の行}>
            <Text style={styles.型の要点}>的中率</Text>
            <Text style={一手.shots > 0 ? styles.型の回数 : styles.型の無し}>
              {一手.shots > 0 ? 率(一手) + '（' + 一手.hits + '中／' + 一手.shots + '射）' : 'まだありません'}
            </Text>
          </View>
          {手の並び.map((型1つ) => (
            <View key={'手' + 型1つ.型} style={styles.型の行}>
              <Text style={styles.型の印}>{型1つ.型}</Text>
              <Text style={styles.型の要点} numberOfLines={1}>
                {型1つ.要点 ? 型1つ.呼び名 + '　' + 型1つ.要点 : 型1つ.呼び名}
              </Text>
              <Text style={styles.型の回数}>
                {型1つ.回数}
                {'手 '}
                {Math.round(型1つ.割合)}%
              </Text>
            </View>
          ))}
          {/* 4射単位。立ちの型 */}
          {束.length > 0 && <Text style={styles.型の区切り}>{'4射単位（立ち）　' + 立ちの数 + '立'}</Text>}
          {束.map((組) => (
            <View key={組.中り} style={styles.型の組}>
              <Text style={styles.型の見出し}>
                {組.呼び名} {組.型たち.reduce((計, 型1つ) => 計 + 型1つ.回数, 0)}立
              </Text>
              {組.型たち.map((型1つ) => (
                <View key={型1つ.型} style={styles.型の行}>
                  <Text style={styles.型の印}>{型1つ.型}</Text>
                  <Text style={styles.型の要点} numberOfLines={1}>
                    {型1つ.要点 || ''}
                  </Text>
                  <Text style={styles.型の回数}>
                    {型1つ.回数}
                    {'立 '}
                    {Math.round(型1つ.割合)}%
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
      {開いている && (
        <Text style={{ fontSize: 11, color: 色.灰, marginTop: 8, lineHeight: 16 }}>
          ※
          4射単位の割合は同じ中り数の中での割合です（三中のうち、その抜き方が何割か）。一手のときの型の割合は、その手すべての中での割合です。
        </Text>
      )}
    </View>
  );
}
/**
 * 弓具を変えた前後の節。個人の詳細に出す。
 *
 * 数字は「弓具のせい」を意味しない。前後で動いても、時期・体調・相手が
 * 絡む。射数が少なければなお揺れる。だから射数も一緒に出し、
 * 言い切らない言葉を添える（src/equipmentTrend.js の 見立ての言葉）
 */
function 弓具の節(人, 記録たち) {
  const 並び = 弓.弓具の移り変わり(人, 記録たち);
  // 履歴が無い人には、どこで記録するかだけ出す。
  // 何も出さないと、この節そのものが在ることに気づけない
  // （実際「分析で見たい」と二度言われた。作ってあったが空だった）
  if (!並び.length) return 弓具の案内();
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ fontSize: 14, fontWeight: 'bold', color: 色.文字_三, marginBottom: 4 }}>
        弓具を変えた前後
      </Text>
      <Text style={{ fontSize: 11, color: 色.灰, marginBottom: 10, lineHeight: 16 }}>
        その弓具を使っていた間の成績です。次に変えた日の前日までを数えます。的中の動きが弓具のせいとは限りません。
      </Text>
      {並び.map((一件) => (
        <View
          key={一件.変更.id || String(一件.変更.date)}
          style={{ backgroundColor: 色.地, borderRadius: 8, padding: 10, marginBottom: 8 }}
        >
          <Text style={{ fontSize: 13, fontWeight: 'bold', color: 色.文字 }}>
            {new Date(一件.変更.date).toLocaleDateString('ja-JP') +
              '　' +
              (一件.変更.weight ? 一件.変更.weight + 'kg へ' : 一件.種類)}
          </Text>
          {一件.変更.note ? (
            <Text style={{ fontSize: 12, color: 色.文字_二, marginTop: 2 }}>{一件.変更.note}</Text>
          ) : null}
          <Text style={{ fontSize: 12, color: 色.文字_二, marginTop: 4, lineHeight: 17 }}>
            {弓.見立ての言葉(一件)}
          </Text>
        </View>
      ))}
    </View>
  );
}
// 比較相手を見分ける色。グラフ・矢所・立ち順別・結果分布で同じ順に使う
// （別々に書いていたころは、増やしたときに片方だけ色がずれる心配があった）。
// 名前も隣に出るので、色は補助の手がかり。明るい面でも暗い面でも読める色を選ぶ。
// 緑・橙・黄をそのまま使っていたころは、白いカードの上で比が 2.2／2.2／1.5 しかなく、
// 名前も丸も薄くて追えなかった。濃いほうを置いて、暗い面では theme.js が鮮やかな色に戻す。
// 色覚によって同じに見える組も避ける。元は最後が #8B6D00（黄土）で、#C93400（濃い橙）と
// D型で隔たり2.6しかなく、ほぼ同じ色に見えていた。#0000CF に替えて 14.1 まで広げてある。
// 健常色覚での最小は 25.9 のまま変わらない（scripts で測って決めた）
const 比較の色たち = [色.桃, 色.緑_濃い, 色.橙_濃い, 色.紫, 色.青緑, 色.藍, 色.青_極];

/** 矢所の傾向で選べる的の種類（矢所を入れる窓・設定と同じ 3 つ） */
const 的の選び = [
  { label: '霞的(尺二寸)', value: 'kasumi36' },
  { label: '星的(尺二寸)', value: 'hoshi36' },
  { label: '星的(八寸)', value: 'hoshi24' },
];

/** 立ち（4 射）の結果の区分。画面に出す順 */
const 立ちの結果の区分 = [
  { label: '皆中', key: 'kaichu', color: 色.橙, 字の色: 色.橙_文字 },
  { label: '三中', key: 'sanchu', color: 色.緑, 字の色: 色.緑_濃い },
  { label: '羽分', key: 'hake', color: 色.青 },
  { label: '一中', key: 'icchu', color: 色.藍 },
  { label: '残念', key: 'zannen', color: 色.赤 },
];

/**
 * 立ちの結果分布の棒（皆中〜残念の回数と、全部の中の割合）。分析の画面と個人の詳細で使う。
 * 回数が 1 回でもあれば、棒は細くても見えるようにする（3% は残す）
 * @param {{patterns: {kaichu?: number, sanchu?: number, hake?: number, icchu?: number, zannen?: number}}} 引数
 */
function 立ちの結果の棒たち({ patterns }) {
  const 全部 = Object.values(patterns).reduce((甲, 乙) => 甲 + 乙, 0);
  return 立ちの結果の区分.map((区分) => {
    const 回数 = patterns[区分.key] || 0;
    const 占める割合 = 全部 > 0 ? (回数 / 全部) * 100 : 0;
    return (
      <View key={区分.key} style={styles.patternLine}>
        <View style={{ width: 45 }}>
          <Text style={styles.patternLabelText}>{区分.label}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.barContainer}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.max(占める割合, 回数 > 0 ? 3 : 0)}%`, backgroundColor: 区分.color },
              ]}
            />
          </View>
        </View>
        <View style={{ width: 50, alignItems: 'flex-end' }}>
          <Text style={styles.patternValueText}>{回数}回</Text>
        </View>
      </View>
    );
  });
}

/**
 * 何人かを 1 人 1 行で並べて比べる表（立ち順別の的中率・立ちの結果分布）。
 * 前は 2 つの表が同じ形の写しだった（2027-01-02 に 1 つにした。見た目は変えていない）
 * @param {{人たち: {name: string, 色: string, 表: any}[], 列たち: {key: any, 見出し: string, 見出しの色: string}[],
 *   数の名: string, 数を出す: (表: any) => number, マスを出す: (表: any, 列: any) => {字: string, 添え?: string, 有る: boolean, 地: string},
 *   狭い画面: boolean, 字の大きさ: number, 上下の余白: number}} 中身 マスの 有る が false なら字を薄く出す
 */
function 比べる表({ 人たち, 列たち, 数の名, 数を出す, マスを出す, 狭い画面, 字の大きさ, 上下の余白 }) {
  const 名の幅 = 狭い画面 ? 52 : 64;
  const 数の幅 = 狭い画面 ? 28 : 34;
  return (
    <View style={styles.patternsCard}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 6 }}>
        <View style={{ width: 名の幅 }} />
        {列たち.map((列) => (
          <View key={列.key} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 10, fontWeight: 'bold', color: 列.見出しの色 }}>{列.見出し}</Text>
          </View>
        ))}
        <View style={{ width: 数の幅, alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 10, color: 色.灰 }}>{数の名}</Text>
        </View>
      </View>
      {人たち.map((人, 番) => (
        <View key={番} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
          <View style={{ width: 名の幅, paddingRight: 4, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, marginRight: 4, backgroundColor: 人.色 }} />
            <Text style={{ flex: 1, fontSize: 11, fontWeight: 'bold', color: 色.文字 }} numberOfLines={1}>
              {人.name}
            </Text>
          </View>
          {列たち.map((列) => {
            const マス = マスを出す(人.表, 列);
            return (
              <View
                key={列.key}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 上下の余白,
                  marginHorizontal: 1,
                  borderRadius: 6,
                  backgroundColor: マス.地,
                }}
              >
                <Text
                  style={{
                    fontSize: 字の大きさ,
                    fontWeight: '600',
                    color: マス.有る ? 色.文字 : 色.灰_薄い,
                  }}
                  numberOfLines={1}
                >
                  {マス.字}
                </Text>
                {マス.添え ? (
                  // 副次テキスト。暗いテーマでは #EBEBF5 に変わる。#48484A は変換表に無く、暗い面の上で沈む
                  <Text style={{ fontSize: 9, color: 色.文字_二 }} numberOfLines={1}>
                    {マス.添え}
                  </Text>
                ) : null}
              </View>
            );
          })}
          <View style={{ width: 数の幅, alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 11, color: 色.灰 }}>{String(数を出す(人.表))}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** '#RRGGBB' を薄く敷く色（rgba）にする */
const 淡く = (色, 濃さ) => {
  const 数 = parseInt(色.slice(1), 16);
  return `rgba(${(数 >> 16) & 255}, ${(数 >> 8) & 255}, ${数 & 255}, ${濃さ})`;
};

/** 立ち順別（1〜4射目）の的中率を、何人かで比べる表。人.表 は 成績の perShotStats */
function 立ち順別を比べる表({ 人たち, 狭い画面 }) {
  const 率 = (数) => (数 && 数.shots > 0 ? (数.hits / 数.shots) * 100 : 0);
  const 射目たち = [0, 1, 2, 3];
  // 濃さは、この表の中でいちばん高い率を基準にする。決め打ちの目盛だと、的中率が低い団体では全部同じ薄さになる
  const 最大 = Math.max(0, ...人たち.flatMap((人) => 射目たち.map((番) => 率(人.表[番]))));
  return (
    <比べる表
      人たち={人たち}
      列たち={射目たち.map((番) => ({ key: 番, 見出し: `${番 + 1}射目`, 見出しの色: 色.文字_三 }))}
      数の名="射数"
      数を出す={(表) => 射目たち.reduce((計, 番) => 計 + ((表[番] && 表[番].shots) || 0), 0)}
      マスを出す={(表, { key }) => {
        const 数 = 表[key] || { shots: 0, hits: 0 };
        const 有る = 数.shots > 0;
        return {
          字: `${率(数).toFixed(0)}%`,
          添え: 狭い画面 ? '' : `${数.hits}/${数.shots}`,
          有る,
          地: 有る && 最大 > 0 ? `rgba(0, 122, 255, ${0.06 + (率(数) / 最大) * 0.36})` : 'transparent',
        };
      }}
      狭い画面={狭い画面}
      字の大きさ={狭い画面 ? 12 : 13}
      上下の余白={4}
    />
  );
}

/** 立ちの結果分布（皆中〜残念）を、何人かで比べる表。人.表 は 成績の patterns。濃さは、その人の中での多い少ない */
function 分布を比べる表({ 人たち, 狭い画面 }) {
  const 全部 = (表) => Object.values(表).reduce((甲, 乙) => 甲 + 乙, 0);
  return (
    <比べる表
      人たち={人たち}
      列たち={立ちの結果の区分.map((区分) => ({
        key: 区分.key,
        見出し: 区分.label,
        見出しの色: 区分.字の色 || 区分.color,
        色: 区分.color,
      }))}
      数の名="立数"
      数を出す={全部}
      マスを出す={(表, { key, 色: 区分の色 }) => {
        const 回 = 表[key] || 0;
        return {
          字: String(回),
          有る: 回 > 0,
          地: 回 > 0 ? 淡く(区分の色, 0.1 + (回 / 全部(表)) * 0.45) : 'transparent',
        };
      }}
      狭い画面={狭い画面}
      字の大きさ={13}
      上下の余白={6}
    />
  );
}

module.exports = {
  立ち順別を比べる表,
  分布を比べる表,
  弓具の案内,
  型の節,
  型の節の部品,
  弓具の節,
  比較の色たち,
  立ちの結果の区分,
  立ちの結果の棒たち,
  的の選び,
};
