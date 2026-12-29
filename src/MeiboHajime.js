'use strict';

/**
 * 部員が 0 人の団体に、まずメンバーの登録をすすめる（2026-12-29 本人）。記録画面とメンバー画面の、何も無いところに出す。
 *
 * 登録したまま記録が 1 つも無い団体が 31 のうち 19 あり、そのうち 11 は部員が 0 人だった（notes の tsuzuki-shirabe-1229）。
 * 出すのは、メンバーを足せる人だけ。名簿がまだ雲から届いていないだけの端末で出さないよう、0 人だと雲で確かめてから出す
 */
const { View, Text, Pressable, StyleSheet, useWindowDimensions } = require('./rn');
const { 色 } = require('./iro.js');
const { useScoreStore } = require('./useScoreStore');
const 役の決まり = require('./yaku');

/** 部員が 0 人だと確かめた団体で、メンバーを足せる人か */
const 部員がまだか = (状態) =>
  !状態.共有の来客 &&
  !!状態.activeGroupId &&
  状態.名簿を確かめた団体 === 状態.activeGroupId &&
  (状態.members || []).length === 0 &&
  役の決まり.できるか(状態, 'メンバーを管理する');

const use部員がまだ = () => useScoreStore(部員がまだか);

/** @param {{ 一人ずつ: () => void }} props 「1人ずつ入れる」を押したとき */
function はじめの名簿({ 一人ずつ }) {
  // 横向きのスマホは高さが足りず、題が上に隠れる。ボタンを横に並べて低くする
  const 低い = useWindowDimensions().height < 480;
  return (
    <View style={[styles.箱, 低い && styles.低い箱]} testID="はじめの名簿">
      <Text style={styles.題}>まず、メンバーを登録しましょう</Text>
      <Text style={styles.文}>メンバーを入れると、記録を付けられます。</Text>
      <View style={低い ? styles.横に : styles.縦に}>
        <Pressable
          accessibilityRole="button"
          testID="はじめの名簿-貼り付ける"
          onPress={() => useScoreStore.setState({ 名簿の窓: true })}
          style={({ pressed }) => [
            styles.押す所,
            低い && { flex: 1 },
            styles.主,
            pressed && { opacity: 0.8 },
          ]}
        >
          <Text style={[styles.字, { color: 色.白 }]}>名簿を貼り付ける</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="はじめの名簿-一人ずつ"
          onPress={一人ずつ}
          style={({ pressed }) => [styles.押す所, 低い && { flex: 1 }, pressed && { opacity: 0.8 }]}
        >
          <Text style={[styles.字, { color: 色.青 }]}>1人ずつ入れる</Text>
        </Pressable>
      </View>
      <Text style={styles.添え}>ExcelやLINEの名簿を、そのまま貼れます。</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  箱: {
    backgroundColor: 色.白,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    gap: 10,
  },
  低い箱: { maxWidth: 480, paddingVertical: 6, gap: 6 },
  縦に: { gap: 10 },
  横に: { flexDirection: 'row', gap: 10 },
  題: { fontSize: 18, fontWeight: 'bold', color: 色.文字, textAlign: 'center' },
  文: { fontSize: 14, color: 色.文字_二, textAlign: 'center', marginBottom: 6 },
  押す所: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 色.青,
    alignItems: 'center',
    justifyContent: 'center',
  },
  主: { backgroundColor: 色.青 },
  字: { fontSize: 16, fontWeight: 'bold' },
  添え: { fontSize: 13, color: 色.灰, textAlign: 'center' },
});

module.exports = { はじめの名簿, use部員がまだ, 部員がまだか };
