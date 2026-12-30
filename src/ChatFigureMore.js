/**
 * AI アシスタントの答えの下に出す図の、2026-12-05 に足した 5 つの形（本人が見本を見て選んだ）。
 *   カード … 組分けを組ごとのカードで
 *   記録表 … 記録 1 件の ○× を、記録表の形で小さく（立ごとに少し空ける）
 *   マス目 … 出欠の月ごとの出席率を、色の濃さのマス目で
 *   帯 … 弓具を替えた日ごとの区切りと、その間の的中率
 *   小さな折れ線 … 人ごとの月の的中率を、小さな折れ線で並べる（縦の幅は全員で同じ。人どうしを比べられる）
 * 図の中身は src/chatFigures.js が道具の結果から作る。描けない形のときは何も出さない（ChatFigure の 図の守り が受ける）
 */
'use strict';

const React = require('react');
const { View, Text, ScrollView, StyleSheet } = require('./rn');
const { 図を言葉に, 並びを言葉に } = require('./yomiage');
const { 図の箱 } = require('./YomiageBuhin');
const Svgの部品 = require('react-native-svg');
const Svg = Svgの部品.default ?? Svgの部品;
const { 色 } = require('./iro');

function use幅() {
  const [幅, 幅を置く] = React.useState(0);
  const 測る = React.useCallback((出来事) => {
    const 測った = Math.floor(出来事.nativeEvent.layout.width);
    if (測った > 0) 幅を置く((前) => (前 === 測った ? 前 : 測った));
  }, []);
  return [幅, 測る];
}

const 率の字 = (値) => (値 == null || !Number.isFinite(Number(値)) ? '—' : `${Math.round(Number(値))}`);

/** 縦の幅。的中率は値のある所に寄せる（上下 3 の余白・10 刻み・0〜100 の中。折れ線と同じ決め方） */
function 縦の幅(値たち) {
  const 数 = 値たち.filter((v) => v != null && Number.isFinite(v));
  if (!数.length) return { 低: 0, 高: 100 };
  const 低 = Math.max(0, Math.floor((Math.min(...数) - 3) / 10) * 10);
  const 高 = Math.min(100, Math.max(低 + 10, Math.ceil((Math.max(...数) + 3) / 10) * 10));
  return { 低, 高 };
}

// ── カード（組分け） ──
/** これより多い人の記録表は、図の中を縦にスクロールする（12/22 本人） */
const そのまま出す人 = 30;
/** これより多い組は、図の中を縦にスクロールして見る（答えが長くなりすぎないように。12/22 本人） */
const そのまま出す組 = 12;
function カード({ 図, 大きく }) {
  const [幅, 測る] = use幅();
  if (!Array.isArray(図.組) || !図.組.length) return null;
  const 列 = 幅 >= 520 ? 4 : 幅 >= 360 || 大きく ? 3 : 2;
  const 字 = 大きく ? 14 : 12.5;
  const 並び = (
    <View style={styles.カードの並び} onLayout={測る}>
      {図.組.map((組, i) => (
        <View key={i} style={[styles.カード, { width: `${100 / 列 - 2}%` }]}>
          <Text style={[styles.カードの名, { fontSize: 字 }]}>{組.名}</Text>
          {組.添え ? <Text style={styles.カードの添え}>{組.添え}</Text> : null}
          {(組.人たち || []).map((名, j) => (
            <Text
              key={j}
              style={{ fontSize: 字, color: 色.文字, lineHeight: 字 + 6 }}
              numberOfLines={大きく ? undefined : 2}
            >
              {名}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
  // 大きく出した窓は、窓ごとスクロールする
  if (大きく || 図.組.length <= そのまま出す組) return 並び;
  return (
    <View>
      <ScrollView style={styles.カードの巻く所} nestedScrollEnabled testID="組分けの巻く所">
        {並び}
      </ScrollView>
      <Text style={styles.添え書き}>{`全 ${図.組.length} 組。スクロールすると続きが出ます`}</Text>
    </View>
  );
}

// ── 記録表（記録 1 件） ──
/**
 * 記録表・マス目の名前の幅。大きく出した窓では、いちばん長い名前に合わせて広げ、入らない分は折り返す
 * （前は大きく出しても「試作 さ…」と切れ、誰の行か分からなかった。12/24）
 */
function 名の列の幅(行たち, 大きく) {
  if (!大きく) return 62;
  const 長さ = Math.max(...行たち.map((行) => Array.from(String(行.名 || '')).length));
  return Math.max(62, Math.min(100, 長さ * 14 + 6));
}

function 記録表({ 図, 大きく }) {
  if (!Array.isArray(図.行) || !図.行.length) return null;
  const 立 = 図.立の射数 || 4;
  const 名の幅 = 名の列の幅(図.行, 大きく);
  const 升 = 大きく ? 22 : 15;
  const 字 = 大きく ? 14 : 12;
  const 射の数 = Math.max(...図.行.map((行) => (行.印たち || []).length));
  const 立の数 = Math.ceil(射の数 / 立);
  const 本体 = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View>
        <View style={styles.記録表の行}>
          <Text style={[styles.記録表の名, { width: 名の幅, fontSize: 11, color: 色.灰 }]} />
          {/* 計は名前のすぐ右（射が多い記録は右へ流すので、後ろに置くとスマホで見えなかった） */}
          <Text style={[styles.記録表の計, { fontSize: 11, color: 色.灰, fontWeight: 'normal' }]}>計</Text>
          {Array.from({ length: 立の数 }, (_, i) => (
            <Text
              key={i}
              style={{ width: 升 * 立, marginRight: 6, fontSize: 11, color: 色.灰, textAlign: 'center' }}
            >
              {i + 1}立
            </Text>
          ))}
        </View>
        {図.行.map((行, r) => {
          const 印たち = 行.印たち || [];
          const 中 = 印たち.filter((印) => 印 === '○').length;
          const 射 = 印たち.filter((印) => 印 === '○' || 印 === '×').length;
          return (
            <View key={r} style={[styles.記録表の行, r % 2 === 1 && { backgroundColor: 色.地 }]}>
              <Text
                style={[styles.記録表の名, { width: 名の幅, fontSize: 字 }]}
                numberOfLines={大きく ? undefined : 2}
              >
                {行.名}
              </Text>
              <Text style={[styles.記録表の計, { fontSize: 字 }]}>{射 ? `${中}/${射}` : '—'}</Text>
              {Array.from({ length: 立の数 }, (_, i) => (
                <View key={i} style={{ flexDirection: 'row', marginRight: 6 }}>
                  {Array.from({ length: 立 }, (__, j) => {
                    const 印 = 印たち[i * 立 + j] || '';
                    return (
                      <Text
                        key={j}
                        style={{
                          width: 升,
                          textAlign: 'center',
                          fontSize: 字,
                          color: 印 === '○' ? 色.文字 : 色.灰,
                        }}
                      >
                        {印 || '·'}
                      </Text>
                    );
                  })}
                </View>
              ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
  if (大きく || 図.行.length <= そのまま出す人) return 本体;
  return (
    <View>
      <ScrollView style={styles.カードの巻く所} nestedScrollEnabled testID="記録表の巻く所">
        {本体}
      </ScrollView>
      <Text style={styles.添え書き}>{`全 ${図.行.length} 人。スクロールすると続きが出ます`}</Text>
    </View>
  );
}

// ── マス目（出欠の月ごと） ──
function マス目({ 図, 大きく }) {
  const [幅, 測る] = use幅();
  if (!Array.isArray(図.列) || !図.列.length || !Array.isArray(図.行) || !図.行.length) return null;
  const 名の幅 = 名の列の幅(図.行, 大きく);
  // 大きく出した窓は、月が全部入る幅まで升を縮める（30 を割るときだけ横に流す）
  const 入る升 = 幅 > 0 ? Math.floor((幅 - 名の幅) / 図.列.length) - 2 : 40;
  const 升 = 大きく ? Math.max(30, Math.min(40, 入る升)) : 30;
  const 流す = 幅 > 0 && 名の幅 + (升 + 2) * 図.列.length > 幅 + 2;
  const 字 = 大きく ? 12 : 11;
  return (
    <View onLayout={測る}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={styles.マス目の行}>
            <Text style={[styles.マス目の名, { width: 名の幅 }]} />
            {図.列.map((名, i) => (
              <Text
                key={i}
                style={{ width: 升, marginRight: 2, fontSize: 11, color: 色.灰, textAlign: 'center' }}
              >
                {名}
              </Text>
            ))}
          </View>
          {図.行.map((行, r) => (
            <View key={r} style={styles.マス目の行}>
              <Text
                style={[styles.マス目の名, { width: 名の幅, fontSize: 大きく ? 14 : 12.5 }]}
                numberOfLines={大きく ? undefined : 2}
              >
                {行.名}
              </Text>
              {(行.値たち || []).map((値, i) => {
                const 濃さ = 値 == null ? 0 : Math.max(0.08, Math.min(1, 値 / 100));
                return (
                  <View
                    key={i}
                    style={{
                      width: 升,
                      height: 22,
                      marginRight: 2,
                      borderRadius: 4,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: 値 == null ? 色.地 : 色.青,
                      opacity: 値 == null ? 1 : 0.25 + 濃さ * 0.75,
                    }}
                  >
                    <Text style={{ fontSize: 字, color: 値 == null ? 色.灰 : 色.白, fontWeight: 'bold' }}>
                      {率の字(値)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
      <Text style={styles.添え書き}>
        {`色が濃いほど出席率が高い（数字は %）${流す ? '。横にスクロールできます' : ''}`}
      </Text>
    </View>
  );
}

// ── 帯（弓具の前後） ──
function 帯({ 図, 大きく }) {
  const [幅, 測る] = use幅();
  if (!Array.isArray(図.区切り) || !図.区切り.length) return null;
  const W = Math.max(200, 幅 || 280);
  const H = 大きく ? 220 : 160;
  const 左 = 28;
  const 下 = 34;
  const 上 = 16;
  const { 低, 高 } = 縦の幅(図.区切り.map((区) => 区.値));
  const 内の幅 = W - 左 - 4;
  const 一つ = 内の幅 / 図.区切り.length;
  const y = (v) => 上 + (1 - (v - 低) / (高 - 低)) * (H - 上 - 下);
  const 目盛 = Array.from({ length: Math.round((高 - 低) / 10) + 1 }, (_, i) => 低 + i * 10).filter(
    (_, i, 全) => 全.length <= 6 || i % 2 === 0
  );
  return (
    <View onLayout={測る} style={{ width: '100%' }}>
      {幅 > 0 ? (
        <図の箱 言葉={図を言葉に(図)}>
          <Svg width={W} height={H}>
            {目盛.map((v) => (
              <React.Fragment key={v}>
                <Svgの部品.Line x1={左} x2={W - 4} y1={y(v)} y2={y(v)} stroke={色.地_濃い} strokeWidth="1" />
                <Svgの部品.Text x={左 - 4} y={y(v) + 3} fontSize="10" fill={色.灰} textAnchor="end">
                  {v}
                </Svgの部品.Text>
              </React.Fragment>
            ))}
            {図.区切り.map((区, i) => {
              const x0 = 左 + i * 一つ;
              const 中 = x0 + 一つ / 2;
              return (
                <React.Fragment key={i}>
                  {i > 0 ? (
                    <Svgの部品.Line
                      x1={x0}
                      x2={x0}
                      y1={上}
                      y2={H - 下}
                      stroke={色.灰_薄い}
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  ) : null}
                  {区.値 != null ? (
                    <>
                      <Svgの部品.Rect
                        x={x0 + 3}
                        y={y(区.値)}
                        width={一つ - 6}
                        height={H - 下 - y(区.値)}
                        fill={色.青}
                        opacity={0.15}
                      />
                      <Svgの部品.Line
                        x1={x0 + 3}
                        x2={x0 + 一つ - 3}
                        y1={y(区.値)}
                        y2={y(区.値)}
                        stroke={色.青}
                        strokeWidth="2.5"
                      />
                      <Svgの部品.Text
                        x={中}
                        y={y(区.値) - 4}
                        fontSize="11"
                        fontWeight="bold"
                        fill={色.文字}
                        textAnchor="middle"
                      >
                        {`${Math.round(区.値 * 10) / 10}%`}
                      </Svgの部品.Text>
                    </>
                  ) : null}
                  <Svgの部品.Text x={中} y={H - 下 + 13} fontSize="10" fill={色.灰} textAnchor="middle">
                    {`${区.始め}〜`}
                  </Svgの部品.Text>
                  <Svgの部品.Text x={中} y={H - 下 + 26} fontSize="10" fill={色.文字} textAnchor="middle">
                    {String(区.名 || '').slice(0, 8)}
                  </Svgの部品.Text>
                </React.Fragment>
              );
            })}
          </Svg>
        </図の箱>
      ) : null}
    </View>
  );
}

// ── 小さな折れ線（人×月） ──
function 小さな折れ線({ 図, 大きく }) {
  const [幅, 測る] = use幅();
  if (!Array.isArray(図.系列) || !図.系列.length || !Array.isArray(図.名たち)) return null;
  const 名の幅 = 大きく ? 84 : 68;
  const 数の幅 = 40;
  const 線の幅 = Math.max(80, (幅 || 280) - 名の幅 - 数の幅 - 8);
  const 高さ = 大きく ? 34 : 26;
  // 縦の幅は全員で同じにする（人ごとに寄せると、小さな上下が大きく見えて比べられない）
  const { 低, 高 } = 縦の幅(図.系列.flatMap((系) => 系.値たち || []));
  const n = Math.max(1, 図.名たち.length - 1);
  const x = (i) => 3 + (i / n) * (線の幅 - 6);
  const y = (v) => 3 + (1 - (v - 低) / (高 - 低)) * (高さ - 6);
  return (
    <View onLayout={測る}>
      <View style={[styles.小さな行, { marginBottom: 2 }]}>
        <Text style={{ width: 名の幅 }} />
        <View style={{ width: 線の幅, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={styles.小さな端}>{図.名たち[0]}</Text>
          <Text style={styles.小さな端}>{図.名たち[図.名たち.length - 1]}</Text>
        </View>
      </View>
      {図.系列.map((系, r) => {
        const 値たち = 系.値たち || [];
        let 道 = '';
        let 筆 = false;
        値たち.forEach((v, i) => {
          if (v == null) {
            筆 = false;
            return;
          }
          道 += `${筆 ? ' L' : ' M'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
          筆 = true;
        });
        const 最後 = [...値たち].reverse().find((v) => v != null);
        const 最後の番 = 値たち.lastIndexOf(最後);
        return (
          <View key={r} style={[styles.小さな行, { minHeight: 高さ + 4 }]}>
            <Text style={{ width: 名の幅, fontSize: 大きく ? 14 : 12.5, color: 色.文字 }} numberOfLines={2}>
              {系.名}
            </Text>
            {幅 > 0 ? (
              <図の箱
                言葉={並びを言葉に(
                  値たち.map((値, i) => ({ 名: 図.名たち[i] || `${i + 1}番目`, 値 })),
                  '%'
                )}
              >
                <Svg width={線の幅} height={高さ}>
                  <Svgの部品.Line
                    x1={0}
                    x2={線の幅}
                    y1={高さ - 1}
                    y2={高さ - 1}
                    stroke={色.地_濃い}
                    strokeWidth="1"
                  />
                  <Svgの部品.Path
                    d={道}
                    fill="none"
                    stroke={色.青}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {最後 != null ? (
                    <Svgの部品.Circle cx={x(最後の番)} cy={y(最後)} r="3" fill={色.青} />
                  ) : null}
                </Svg>
              </図の箱>
            ) : (
              <View style={{ width: 線の幅 }} />
            )}
            <Text
              style={{ width: 数の幅, textAlign: 'right', fontSize: 12, color: 色.文字, fontWeight: 'bold' }}
            >
              {最後 == null ? '—' : `${Math.round(最後)}%`}
            </Text>
          </View>
        );
      })}
      <Text style={styles.添え書き}>{`縦の幅は全員同じ（${低}〜${高}%）。右の数字はいちばん新しい月`}</Text>
    </View>
  );
}

function 足した形の中身({ 図, 大きく }) {
  if (図.形 === 'カード') return <カード 図={図} 大きく={大きく} />;
  if (図.形 === '記録表') return <記録表 図={図} 大きく={大きく} />;
  if (図.形 === 'マス目') return <マス目 図={図} 大きく={大きく} />;
  if (図.形 === '帯') return <帯 図={図} 大きく={大きく} />;
  if (図.形 === '小さな折れ線') return <小さな折れ線 図={図} 大きく={大きく} />;
  return null;
}

const styles = StyleSheet.create({
  カードの並び: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  カード: { backgroundColor: 色.地, borderRadius: 10, padding: 8, marginBottom: 6 },
  カードの巻く所: { maxHeight: 320 },
  カードの名: { fontWeight: 'bold', color: 色.文字 },
  カードの添え: { fontSize: 11, color: 色.灰, marginBottom: 4 },
  記録表の行: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  記録表の名: { width: 62, color: 色.文字, paddingRight: 4 },
  記録表の計: { width: 40, textAlign: 'left', color: 色.文字, fontWeight: 'bold', marginRight: 4 },
  マス目の行: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  マス目の名: { width: 62, color: 色.文字, paddingRight: 4 },
  添え書き: { fontSize: 11, color: 色.灰, marginTop: 6 },
  小さな行: { flexDirection: 'row', alignItems: 'center' },
  小さな端: { fontSize: 10, color: 色.灰 },
});

module.exports = { 足した形の中身 };
