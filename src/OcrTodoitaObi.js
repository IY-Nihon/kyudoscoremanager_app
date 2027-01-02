/**
 * 画面の下に出す「〇〇の読み取りが完了しました［見る］×」の帯（どの画面にいても出す。置くのは src/MainNavigator.js。11/28）。
 * 文は src/ocrMatsu.js の 届いた帯の文。
 *
 * 写真の読み取りの窓を、答えが届く前に閉じても読み続ける（2026-11-20 本人「閉じても読み続ける」）。
 * 閉じたあとに届いたら、この帯で知らせる。［見る］で窓を開くと、届いた結果（確かめの画面）が出る。
 * 読めなかったときも知らせる（［見る］で、同じ写真と訳の出た窓が開く。そのまま読み直せる）。
 * × は帯を隠すだけで、結果は残る（窓をもう一度開けば出る。2027-01-02 本人。前は黙って捨てていた）。帯は知らせの帯（1.5 秒で消える・指を通す）とは別で、押せる。
 * 帯（トースト）は Modal に入れない（RN-web の Modal が焦点を取り戻す。覚え書きのとおり）
 */
'use strict';

const { 色 } = require('./iro.js');
const { View, Text, Pressable } = require('./rn');
const { 押しやすく } = require('./oshiyasuku');
const Icons = require('./ionicons-only');
const { 届いた帯の文 } = require('./ocrMatsu');

/**
 * @param {{ 届いた: null | { 成功: boolean, モード: string }, 見る: () => void, 隠す: () => void }} props
 */
function 読み取りの届いた帯({ 届いた, 見る, 隠す }) {
  if (!届いた) return null;
  const 文 = 届いた帯の文(届いた);
  return (
    <View
      testID="読み取りの届いた帯"
      accessibilityRole="alert"
      aria-live="polite"
      style={{ position: 'absolute', left: 12, right: 12, bottom: 88, alignItems: 'center', zIndex: 20 }}
      pointerEvents="box-none"
    >
      <View
        style={{
          width: '100%',
          maxWidth: 480,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: 色.白,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: 色.区切り,
          paddingVertical: 10,
          paddingLeft: 14,
          paddingRight: 10,
        }}
      >
        <Icons.Ionicons
          name={届いた.成功 ? 'checkmark-circle' : 'alert-circle'}
          size={20}
          color={届いた.成功 ? 色.青 : 色.赤}
        />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: 'bold', color: 色.黒, lineHeight: 20 }}>{文}</Text>
        <Pressable
          testID="読み取りの届いた帯-見る"
          onPress={見る}
          accessibilityRole="button"
          accessibilityLabel={`${文}。見る`}
          hitSlop={8}
          style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: 色.青 }}
        >
          <Text style={{ fontSize: 14, fontWeight: 'bold', color: 色.白 }}>見る</Text>
        </Pressable>
        <Pressable
          testID="読み取りの届いた帯-閉じる"
          onPress={隠す}
          accessibilityRole="button"
          accessibilityLabel="知らせを閉じる（読み取りの結果は残る）"
          aria-label="知らせを閉じる（読み取りの結果は残る）"
          style={押しやすく}
        >
          <Icons.Ionicons name="close" size={22} color={色.灰} />
        </Pressable>
      </View>
    </View>
  );
}

module.exports = { 読み取りの届いた帯 };
