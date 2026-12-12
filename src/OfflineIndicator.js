'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { View, Text, StyleSheet, Animated } = require('./rn');
const { useScoreStore } = require('./useScoreStore');
const Icons = require('./ionicons-only');
const { getShadowStyle } = require('./shadowStyle');
// 窓（Modal）より手前に描く層（アプリの帯と同じ）。「記録の情報を変える」の窓で保存を止めた札が、窓に隠れていた（12/12）
const { 帯の層 } = require('./AppDialog');

/**
 * 回線が切れた・戻ったことの知らせ（2026-12-04 本人「案C」）。
 *
 * 前はオフラインの間ずっと上（記録の「ライブ」のボタンの上半分）に重なって出ていた。
 * 今は切れたときに下へ 4 秒ほど「オフラインモード」を出して消し、戻ったら「つながりました」を同じように出す。
 * オフラインの間の目印は、記録の画面の赤いクラウドのマーク（そのまま）。
 * 切れたりつながったりを繰り返すときは、同じ知らせを 30 秒に 1 回までにする（何度も出さない）。
 * オフラインのために止めた操作の知らせ（店の オフラインの知らせ。「オフラインのため直せません」など）も、同じ札で出す（12/12 本人）
 */
const 出す長さ = 4000;
const 同じ知らせを出さない間 = 30000;

const OfflineIndicator = () => {
  const つながっている = useScoreStore((状態) => 状態.isNetworkOnline);
  const 止めた知らせ = useScoreStore((状態) => 状態.オフラインの知らせ);
  const [知らせ, 知らせを置く] = React.useState(null); // '切れた' | 'つながった' | { 文 }（止めた操作）| null
  const 見え具合 = React.useRef(new Animated.Value(0)).current;
  const 前の様子 = React.useRef(null);
  const 最後に出した = React.useRef({ 切れた: 0, つながった: 0 });
  const 消す時計 = React.useRef(null);
  const 動き = (値, 済んだら) =>
    Animated.timing(見え具合, {
      toValue: 値,
      duration: 300,
      useNativeDriver: typeof window === 'undefined',
    }).start(済んだら);
  const 下ろす = () => {
    if (消す時計.current) clearTimeout(消す時計.current);
    消す時計.current = null;
    動き(0, ({ finished }) => {
      if (finished) 知らせを置く(null);
    });
  };
  React.useEffect(() => {
    const 前 = 前の様子.current;
    前の様子.current = つながっている;
    // 開いたときは、つながっていないときだけ知らせる（「つながりました」は出さない）
    if (前 === null && つながっている) return;
    if (前 === つながっている) return;
    const 種 = つながっている ? 'つながった' : '切れた';
    const 今 = Date.now();
    if (今 - 最後に出した.current[種] < 同じ知らせを出さない間) {
      // 繰り返しのときは出さない。いま出ている知らせが様子と食い違うなら下ろす
      下ろす();
      return;
    }
    最後に出した.current[種] = 今;
    if (消す時計.current) clearTimeout(消す時計.current);
    知らせを置く(種);
    動き(1);
    消す時計.current = setTimeout(下ろす, 出す長さ);
  }, [つながっている]);
  // オフラインのために止めた操作の知らせ。押すたびに出し直す（時刻が変わる）
  React.useEffect(() => {
    if (!止めた知らせ || !止めた知らせ.文) return;
    if (消す時計.current) clearTimeout(消す時計.current);
    知らせを置く({ 文: 止めた知らせ.文 });
    動き(1);
    消す時計.current = setTimeout(下ろす, 出す長さ);
  }, [止めた知らせ && 止めた知らせ.時刻]);
  React.useEffect(
    () => () => {
      if (消す時計.current) clearTimeout(消す時計.current);
    },
    []
  );
  if (!知らせ) return null;
  const 切れた = 知らせ !== 'つながった';
  return (
    <帯の層>
      <Animated.View
        pointerEvents="none"
        accessibilityLiveRegion="polite"
        style={[
          styles.container,
          {
            opacity: 見え具合,
            transform: [{ translateY: 見え具合.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
          },
        ]}
      >
        <View style={[styles.badge, !切れた && styles.戻った]}>
          {/* Ionicons にそろえる。MaterialCommunityIcons はこの 1 つのために 1.3MB の字体を取り寄せていた */}
          <Icons.Ionicons
            name={切れた ? 'cloud-offline-outline' : 'cloud-done-outline'}
            size={16}
            color={色.白}
          />
          <Text style={styles.text}>
            {typeof 知らせ === 'object' ? 知らせ.文 : 切れた ? 'オフラインモード' : 'つながりました'}
          </Text>
        </View>
      </Animated.View>
    </帯の層>
  );
};
const styles = StyleSheet.create({
  // 下の帯（タブ）より上に出す。上に出すと記録の「ライブ」のボタンに重なった（QA の報告・12/4 に確かめた）
  container: { position: 'absolute', bottom: 84, left: 0, right: 0, alignItems: 'center', zIndex: 9999 },
  badge: Object.assign(
    {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 色.赤,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      gap: 6,
    },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.2,
      shadowRadius: 4,
      elevation: 4,
    })
  ),
  戻った: { backgroundColor: 色.緑 },
  text: { color: 色.白, fontSize: 12, fontWeight: '700' },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.OfflineIndicator = OfflineIndicator;
