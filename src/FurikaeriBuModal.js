'use strict';

/**
 * 部の年のふりかえりの窓（2026-12-17 本人「部のみんなで盛り上がる」。一覧と 1 枚ずつめくる版を作って見比べ、一覧を選んだ。
 * めくる版は枝 furikaeri の b135fc7）。部全体の数を頭に大きく、部門ごとに 1 位を大きく見せる。
 * 数え方は src/furikaeriBu.js
 */
const React = require('react');
const { View, Text, StyleSheet, Modal, Pressable, ScrollView } = require('./rn');
const { 色 } = require('./iro.js');
const Icons = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');
const { 部の年を数える } = require('./furikaeriBu');

const 順位の行 = ({ 人 }) => {
  const 一位 = 人.位 === 1;
  return (
    <View style={[styles.行, 一位 && styles.行_一位]}>
      <Text style={[styles.位, 一位 && styles.字_一位]}>{人.位}</Text>
      <Text style={[styles.人, 一位 && styles.人_一位]} numberOfLines={1}>
        {人.名前}
      </Text>
      <Text style={[styles.値, 一位 && styles.値_一位]}>{人.値}</Text>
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
    <Modal visible animationType="slide" onRequestClose={閉じる}>
      <View style={styles.地} testID="振返の窓">
        <View style={styles.頭}>
          <View style={styles.幅}>
            <View style={styles.題の行}>
              <Text style={styles.題}>{年}年の記録</Text>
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
              <Text style={styles.部の小}>部のみんなで</Text>
              <Text style={styles.部の数} adjustsFontSizeToFit numberOfLines={1}>
                {数.的中.toLocaleString('ja-JP')}
                <Text style={styles.部の単位}> 中</Text>
              </Text>
              <View style={styles.部の行}>
                {[
                  [`${数.率.toFixed(1)}%`, '的中率'],
                  [数.射.toLocaleString('ja-JP'), '射'],
                  [`${数.日数}日`, '練習した日'],
                ].map(([値, 名]) => (
                  <View key={名} style={{ flex: 1 }}>
                    <Text style={styles.部の値}>{値}</Text>
                    <Text style={styles.部の小}>{名}</Text>
                  </View>
                ))}
              </View>
              {数.部門.map((部門) => (
                <View key={部門.名} style={styles.部門}>
                  <View style={styles.部門の頭}>
                    <Text style={styles.部門の名}>{部門.名}</Text>
                    {部門.補足 ? <Text style={styles.補足}>{部門.補足}</Text> : null}
                  </View>
                  {部門.上位.map((人) => (
                    <順位の行 key={人.id} 人={人} />
                  ))}
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  地: { flex: 1, backgroundColor: 色.白 },
  幅: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20 },
  頭: { borderBottomWidth: 1, borderBottomColor: 色.地_濃い },
  題の行: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52 },
  題: { fontSize: 17, fontWeight: 'bold', color: 色.文字 },
  閉じる: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  中: { paddingTop: 24, paddingBottom: 40 },
  無い: { textAlign: 'center', color: 色.灰_濃い, marginTop: 60, fontSize: 15 },
  部の小: { fontSize: 13, lineHeight: 20, color: 色.灰_濃い },
  部の数: { fontSize: 60, lineHeight: 70, fontWeight: 'bold', color: 色.文字, letterSpacing: -1.5 },
  部の単位: { fontSize: 24, letterSpacing: 0 },
  部の行: { flexDirection: 'row', gap: 12, marginTop: 12 },
  部の値: { fontSize: 20, lineHeight: 26, fontWeight: 'bold', color: 色.文字 },
  部門: { marginTop: 36 },
  部門の頭: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 10, marginBottom: 10 },
  部門の名: { fontSize: 20, lineHeight: 28, fontWeight: 'bold', color: 色.文字 },
  補足: { fontSize: 12, lineHeight: 18, color: 色.灰_濃い },
  行: { flexDirection: 'row', alignItems: 'center', height: 44, marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: 色.地_濃い },
  行_一位: { height: 68, marginHorizontal: 0, marginBottom: 4, paddingHorizontal: 14, borderRadius: 10, borderBottomWidth: 0, backgroundColor: 色.青_濃い },
  位: { width: 26, fontSize: 15, color: 色.文字 },
  人: { flex: 1, fontSize: 16, color: 色.文字 },
  値: { fontSize: 16, fontWeight: 'bold', color: 色.文字, marginLeft: 8 },
  字_一位: { color: 色.的の白, fontSize: 17, fontWeight: 'bold' },
  人_一位: { color: 色.的の白, fontSize: 24, fontWeight: 'bold' },
  値_一位: { color: 色.的の白, fontSize: 22 },
});

module.exports = { 部のふりかえりの窓 };
