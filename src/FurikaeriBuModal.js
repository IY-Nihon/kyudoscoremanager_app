'use strict';

/**
 * 部の年のふりかえりの窓（2026-12-17 本人「部のみんなで盛り上がる」。一覧と 1 枚ずつめくる版を作って見比べ、一覧を選んだ。
 * めくる版は枝 furikaeri の b135fc7）。部門ごとのタイルに、数字を主役にして 1 位を大きく見せる（12/17 本人が 3 つの見た目から選んだ）。
 * 数え方は src/furikaeriBu.js
 */
const React = require('react');
const { View, Text, StyleSheet, Modal, Pressable, ScrollView } = require('./rn');
const { 色 } = require('./iro.js');
const Icons = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');
const { 部の年を数える } = require('./furikaeriBu');

/** 部門 1 つのタイル。数字を主役に、1 位の名前、2・3 位を小さく */
const タイル = ({ 部門, 大きい }) => {
  const 一位 = 部門.上位.filter((人) => 人.位 === 1);
  const 次 = 部門.上位.filter((人) => 人.位 > 1);
  return (
    <View style={[styles.タイル, 大きい && styles.タイル_大]}>
      <Text style={styles.名}>{部門.名}</Text>
      <Text style={[styles.数, 大きい && styles.数_大]} numberOfLines={1}>
        {一位[0].値}
        <Text style={styles.単位}> {部門.単位}</Text>
      </Text>
      {一位.map((人) => (
        <Text key={人.id} style={[styles.一位, 大きい && styles.一位_大]} numberOfLines={1}>
          {人.名前}
        </Text>
      ))}
      <View style={styles.次}>
        {次.map((人) => (
          <View key={人.id} style={styles.次の行}>
            <Text style={styles.次の字}>{人.位}</Text>
            <Text style={[styles.次の字, { flex: 1 }]} numberOfLines={1}>
              {人.名前}
            </Text>
            <Text style={styles.次の数}>{人.値}</Text>
          </View>
        ))}
      </View>
      {部門.補足 ? <Text style={styles.補足}>{部門.補足}</Text> : null}
    </View>
  );
};

const 部のふりかえりの窓 = ({ 年, 閉じる }) => {
  const sessions = useScoreStore((店) => 店.sessions);
  const members = useScoreStore((店) => 店.members);
  const alumni = useScoreStore((店) => 店.alumni);
  const 数 = React.useMemo(
    () => 部の年を数える(sessions, [...(members || []), ...(alumni || [])], 年),
    [sessions, members, alumni, 年]
  );
  return (
    <Modal aria-label={`${年}年のふりかえり`} visible animationType="slide" onRequestClose={閉じる}>
      <View style={styles.地} testID="振返の窓">
        <View style={styles.頭}>
          <View style={styles.幅}>
            <View style={styles.題の行}>
              <Text style={styles.題}>{年}年のふりかえり</Text>
              <Pressable testID="振返-閉じる" accessibilityRole="button" accessibilityLabel="閉じる" onPress={閉じる} style={styles.閉じる}>
                <Icons.Ionicons name="close" size={26} color={色.文字} />
              </Pressable>
            </View>
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.中}>
          {!数 ? (
            <Text style={styles.無い}>この年の記録はまだありません</Text>
          ) : (
            <View style={styles.幅}>
              <View style={styles.部}>
                <Text style={styles.部の字}>部全体</Text>
                <Text style={styles.部の数}>
                  {`${数.的中.toLocaleString('ja-JP')}中`}
                  <Text style={styles.部の字}>{` / ${数.射.toLocaleString('ja-JP')}射\u3000${数.率.toFixed(1)}%`}</Text>
                </Text>
              </View>
              <View style={styles.並び}>
                {数.部門.map((部門, 番) => (
                  // 1 つ目は横いっぱい。残りが奇数なら最後も横いっぱいにして、空きを作らない
                  <タイル
                    key={部門.名}
                    部門={部門}
                    大きい={番 === 0 || (番 === 数.部門.length - 1 && 数.部門.length % 2 === 0)}
                  />
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  地: { flex: 1, backgroundColor: 色.地 },
  幅: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 12 },
  頭: { backgroundColor: 色.地 },
  題の行: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingLeft: 4 },
  題: { fontSize: 22, fontWeight: 'bold', color: 色.文字 },
  閉じる: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  中: { paddingTop: 0, paddingBottom: 24 },
  無い: { textAlign: 'center', color: 色.灰_濃い, marginTop: 60, fontSize: 15 },
  部: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8, paddingHorizontal: 4, marginBottom: 10 },
  部の字: { fontSize: 13, fontWeight: 'normal', color: 色.灰_濃い },
  部の数: { fontSize: 16, fontWeight: 'bold', color: 色.文字 },
  並び: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  タイル: { flexGrow: 1, flexBasis: '45%', minWidth: 0, backgroundColor: 色.白, borderRadius: 16, padding: 14 },
  タイル_大: { flexBasis: '100%' },
  名: { fontSize: 13, lineHeight: 18, color: 色.灰_濃い },
  数: { fontSize: 38, lineHeight: 46, fontWeight: 'bold', color: 色.青, letterSpacing: -1 },
  数_大: { fontSize: 56, lineHeight: 64, letterSpacing: -2 },
  単位: { fontSize: 15, letterSpacing: 0, color: 色.青 },
  一位: { fontSize: 18, lineHeight: 26, fontWeight: 'bold', color: 色.文字 },
  一位_大: { fontSize: 24, lineHeight: 32 },
  次: { marginTop: 8 },
  次の行: { flexDirection: 'row', gap: 6 },
  次の字: { fontSize: 13, lineHeight: 21, color: 色.灰_濃い },
  次の数: { fontSize: 13, lineHeight: 21, fontWeight: 'bold', color: 色.灰_濃い },
  補足: { fontSize: 11, lineHeight: 16, color: 色.灰_濃い, marginTop: 6 },
});

module.exports = { 部のふりかえりの窓 };
