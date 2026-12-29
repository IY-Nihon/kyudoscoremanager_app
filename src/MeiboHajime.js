'use strict';

/**
 * 部員が 0 人の団体に、まずメンバーの登録をすすめる（2026-12-29 本人）。記録画面とメンバー画面の、何も無いところに出す。
 *
 * 登録したまま記録が 1 つも無い団体が 31 のうち 19 あり、そのうち 11 は部員が 0 人だった（notes の tsuzuki-shirabe-1229）。
 * 出すのは、メンバーを足せる人だけ。名簿がまだ雲から届いていないだけの端末で出さないよう、0 人だと雲で確かめてから出す
 */
const { View, Text, Pressable, StyleSheet, useWindowDimensions } = require('./rn');
const Icons = require('./ionicons-only');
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

/** 選ぶ札の 1 枚。何をする所かを、題の下に短く書く */
const 選ぶ札 = ({ 印, 題, 文, 主 = false, 低い, testID, onPress }) => (
  <Pressable
    accessibilityRole="button"
    aria-label={題}
    testID={testID}
    onPress={onPress}
    style={({ pressed }) => [
      styles.札,
      主 && { backgroundColor: 色.青 },
      低い && styles.低い札,
      pressed && { opacity: 0.8 },
    ]}
  >
    <Icons.Ionicons name={印} size={24} color={主 ? 色.白 : 色.青} />
    <View style={{ flex: 1 }}>
      <Text style={[styles.札の題, 主 && { color: 色.白 }]}>{題}</Text>
      <Text style={[styles.札の文, 主 && { color: 色.白 }]}>{文}</Text>
    </View>
    <Icons.Ionicons name="chevron-forward" size={18} color={主 ? 色.白 : 色.灰} />
  </Pressable>
);

/** @param {{ 一人ずつ: () => void }} props 「1人ずつ登録」を押したとき */
function はじめの名簿({ 一人ずつ }) {
  // 横向きのスマホは高さが足りない。札を横に並べて低くする（幅の狭い小さなスマホで並べると、字が縦に折れる）
  const 画面 = useWindowDimensions();
  const 低い = 画面.height < 480 && 画面.width >= 560;
  return (
    <View style={[styles.箱, 低い && styles.低い箱]} testID="はじめの名簿">
      <Text style={styles.題}>メンバーを登録しましょう</Text>
      <Text style={[styles.文, 低い && { marginBottom: 8 }]}>登録すると、記録を付けられます。</Text>
      <View style={低い ? styles.横に : styles.縦に}>
        <選ぶ札
          主
          印="people"
          題="名簿からまとめて登録"
          文="Excelやメモの文字を貼るだけ"
          低い={低い}
          testID="はじめの名簿-貼り付ける"
          onPress={() => useScoreStore.setState({ 名簿の窓: true })}
        />
        <選ぶ札
          印="person-add"
          題="1人ずつ登録"
          文="名前・学年・性別を入れる"
          低い={低い}
          testID="はじめの名簿-一人ずつ"
          onPress={一人ずつ}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  箱: {
    backgroundColor: 色.白,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  低い箱: { maxWidth: 640, paddingVertical: 6 },
  題: { fontSize: 20, fontWeight: 'bold', color: 色.文字 },
  文: { fontSize: 14, lineHeight: 20, color: 色.灰, marginTop: 4, marginBottom: 16 },
  縦に: { gap: 12 },
  横に: { flexDirection: 'row', gap: 12 },
  札: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 76,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: 色.地,
  },
  低い札: { flex: 1, minHeight: 64, paddingVertical: 8 },
  札の題: { fontSize: 16, fontWeight: 'bold', color: 色.文字 },
  札の文: { fontSize: 13, lineHeight: 18, color: 色.灰, marginTop: 2 },
});

module.exports = { はじめの名簿, use部員がまだ, 部員がまだか };
