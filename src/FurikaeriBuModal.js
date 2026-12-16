'use strict';

/**
 * 部の年のふりかえりの窓（2026-12-17 本人「部のみんなで盛り上がる」「実際に作った画面で比較したい」）。
 * 比べるための 2 つの版：A＝今のアプリと同じ一覧、B＝1 枚に 1 つずつ大きく出してめくる。選ばれたほうだけ残す。
 */
const React = require('react');
const { View, Text, StyleSheet, Modal, Pressable, ScrollView, useWindowDimensions } = require('./rn');
const { 色 } = require('./iro.js');
const Icons = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');
const { 部の年を数える } = require('./furikaeriBu');

const 閉じるボタン = ({ 閉じる, 字の色 }) => (
  <Pressable testID="振返-閉じる" accessibilityRole="button" accessibilityLabel="閉じる" onPress={閉じる} style={styles.閉じる}>
    <Icons.Ionicons name="close" size={26} color={字の色} />
  </Pressable>
);

const 一覧 = ({ 数, 閉じる }) => (
  <View style={styles.A地} testID="振返A">
    <View style={styles.A頭}>
      <Text style={styles.A題}>{数.年}年の記録</Text>
      <閉じるボタン 閉じる={閉じる} 字の色={色.文字} />
    </View>
    <ScrollView contentContainerStyle={styles.A中}>
      <View style={[styles.A箱, { flexDirection: 'row', justifyContent: 'space-between' }]}>
        <View>
          <Text style={styles.A小}>部全体の的中</Text>
          <Text style={styles.A数}>{数.的中.toLocaleString('ja-JP')}中</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.A小}>的中率</Text>
          <Text style={[styles.A数, { color: 色.青 }]}>{数.率.toFixed(1)}%</Text>
        </View>
      </View>
      {数.部門.map((部門) => (
        <View key={部門.名} style={styles.A箱}>
          <Text style={styles.A名}>{部門.名}</Text>
          {部門.補足 ? <Text style={styles.A小}>{部門.補足}</Text> : null}
          {部門.上位.map((人) => (
            <View key={人.id} style={styles.A行}>
              <Text style={styles.A位}>{人.位}</Text>
              <Text style={styles.A人} numberOfLines={1}>
                {人.名前}
              </Text>
              <Text style={styles.A値}>{人.値}</Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  </View>
);

/** 1 枚ごとの地の色と字の色 */
const 紙の色 = [
  [色.振返_朱, 色.的の白],
  [色.振返_黄, 色.的の黒],
  [色.振返_青, 色.的の白],
  [色.振返_緑, 色.的の白],
  [色.振返_桃, 色.的の黒],
];

const めくる = ({ 数, 閉じる }) => {
  const [枚目, 枚目を置く] = React.useState(0);
  const { width, height } = useWindowDimensions();
  const 枚数 = 数.部門.length + 1;
  const 最後 = 枚目 === 枚数 - 1;
  const [地, 字] = 最後 ? [色.的の黒, 色.的の白] : 紙の色[枚目 % 紙の色.length];
  const 部門 = 数.部門[枚目];
  const 一位 = 部門 ? 部門.上位.filter((人) => 人.位 === 1) : [];
  // 名字と名前で行を分け、一番長い行が幅に入る大きさにする。同じ 1 位が並ぶときは小さく
  const 行たち = 一位.length === 1 ? String(一位[0].名前).split(/[\s　]+/) : 一位.map((人) => 人.名前);
  const 幅 = Math.min(width, 520) - 48;
  const 級 = Math.max(
    22,
    Math.min(height * 0.13, 96, 幅 / Math.max(...行たち.map((行) => 行.length), 1), (height * 0.34) / Math.max(行たち.length, 1) / 1.15)
  );
  const 字の形 = { color: 字 };
  return (
    <View style={[styles.B地, { backgroundColor: 地 }]} testID="振返B">
      <Pressable
        testID="振返-次へ"
        accessibilityRole="button"
        accessibilityLabel={最後 ? '終わる' : '次へ'}
        onPress={() => (最後 ? 閉じる() : 枚目を置く(枚目 + 1))}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.B枠} pointerEvents="box-none">
        <View style={styles.B頭}>
          <View style={styles.B進み}>
            {Array.from({ length: 枚数 }, (_, 番) => (
              <View key={番} style={{ flex: 1, height: 3, backgroundColor: 字, opacity: 番 <= 枚目 ? 1 : 0.35 }} />
            ))}
          </View>
          <閉じるボタン 閉じる={閉じる} 字の色={字} />
        </View>
        {最後 ? (
          <View style={styles.B中} pointerEvents="none">
            <Text style={[styles.B問い, 字の形]}>{数.年}年の一番</Text>
            <View style={{ flex: 1, justifyContent: 'center', gap: 14 }}>
              {数.部門.map((一つ) => {
                const 人 = 一つ.上位.filter((甲) => 甲.位 === 1);
                return (
                  <View key={一つ.名}>
                    <Text style={[styles.B小, 字の形]}>{一つ.名}</Text>
                    <View style={styles.B行}>
                      <Text style={[styles.B人, 字の形]} numberOfLines={1}>
                        {人[0].名前}
                        {人.length > 1 ? ` ほか${人.length - 1}人` : ''}
                      </Text>
                      <Text style={[styles.B人, 字の形, { flexShrink: 0 }]}>{人[0].値}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
            <Text style={[styles.B小, 字の形]}>
              {`部全体　${数.的中.toLocaleString('ja-JP')}中　的中率 ${数.率.toFixed(1)}%`}
            </Text>
          </View>
        ) : (
          <View style={styles.B中} pointerEvents="none">
            <Text style={[styles.B問い, 字の形]}>{`${数.年}年、\n${部門.名}`}</Text>
            <View style={{ flex: 1, justifyContent: 'center' }}>
              {行たち.slice(0, 5).map((行, 番) => (
                <Text key={番} style={{ color: 字, fontSize: 級, lineHeight: 級 * 1.15, fontWeight: 'bold' }}>
                  {行}
                </Text>
              ))}
              <Text style={[styles.B値, 字の形]}>{一位[0].値}</Text>
            </View>
            {部門.上位
              .filter((人) => 人.位 > 1)
              .slice(0, 4)
              .map((人) => (
                <View key={人.id} style={styles.B行}>
                  <Text style={[styles.B次点, 字の形, { flex: 1 }]} numberOfLines={1}>{`${人.位}位　${人.名前}`}</Text>
                  <Text style={[styles.B次点, 字の形]}>{人.値}</Text>
                </View>
              ))}
            {部門.補足 ? <Text style={[styles.B小, 字の形, { marginTop: 10 }]}>{部門.補足}</Text> : null}
          </View>
        )}
        <View style={styles.B足} pointerEvents="box-none">
          {枚目 > 0 ? (
            <Pressable testID="振返-戻る" accessibilityRole="button" onPress={() => 枚目を置く(枚目 - 1)} style={styles.B戻る}>
              <Text style={[styles.B小, 字の形]}>戻る</Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Text style={[styles.B小, 字の形, { lineHeight: 44 }]} pointerEvents="none">
            {最後 ? '押すと終わる' : '押すと次へ'}
          </Text>
        </View>
      </View>
    </View>
  );
};

const 部のふりかえりの窓 = ({ 版, 年, 閉じる }) => {
  const sessions = useScoreStore((店) => 店.sessions);
  const members = useScoreStore((店) => 店.members);
  const alumni = useScoreStore((店) => 店.alumni);
  const 数 = React.useMemo(
    () => 部の年を数える(sessions, [...(members || []), ...(alumni || [])], 年),
    [sessions, members, alumni, 年]
  );
  return (
    <Modal visible animationType="fade" onRequestClose={閉じる}>
      {!数 ? (
        <View style={styles.A地}>
          <View style={styles.A頭}>
            <Text style={styles.A題}>{年}年の記録はまだありません</Text>
            <閉じるボタン 閉じる={閉じる} 字の色={色.文字} />
          </View>
        </View>
      ) : 版 === 'A' ? (
        <一覧 数={数} 閉じる={閉じる} />
      ) : (
        <めくる 数={数} 閉じる={閉じる} />
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  閉じる: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  A地: { flex: 1, backgroundColor: 色.地 },
  A頭: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 8, paddingVertical: 10, backgroundColor: 色.白 },
  A題: { fontSize: 24, fontWeight: 'bold', color: 色.文字, flexShrink: 1 },
  A中: { padding: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  A箱: { backgroundColor: 色.白, borderRadius: 16, padding: 16 },
  A名: { fontSize: 15, fontWeight: 'bold', color: 色.文字, marginBottom: 4 },
  A小: { fontSize: 12, color: 色.灰_濃い, lineHeight: 18 },
  A数: { fontSize: 26, fontWeight: 'bold', color: 色.文字 },
  A行: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  A位: { width: 24, fontSize: 14, color: 色.灰_濃い },
  A人: { flex: 1, fontSize: 16, color: 色.文字 },
  A値: { fontSize: 16, fontWeight: 'bold', color: 色.文字 },
  B地: { flex: 1, alignItems: 'center' },
  B枠: { flex: 1, width: '100%', maxWidth: 520, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
  B頭: { flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: -12 },
  B進み: { flex: 1, flexDirection: 'row', gap: 4 },
  B中: { flex: 1, paddingTop: 16 },
  B問い: { fontSize: 26, lineHeight: 36, fontWeight: 'bold' },
  B値: { fontSize: 36, lineHeight: 48, fontWeight: 'bold', marginTop: 12 },
  B次点: { fontSize: 17, lineHeight: 28 },
  B小: { fontSize: 14, lineHeight: 22 },
  B行: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  B人: { fontSize: 20, lineHeight: 28, fontWeight: 'bold', flexShrink: 1 },
  B足: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 44, marginTop: 8 },
  B戻る: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
});

module.exports = { 部のふりかえりの窓 };
