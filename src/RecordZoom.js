'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { View, ScrollView, StyleSheet, Text, Modal, Pressable, TouchableOpacity } = require('./rn');
const { IS_WEB } = require('./IS_WEB');
// 見た目の決まりは、切り出した窓と分け合うので別のファイル（2026-10-05）
const { styles } = require('./recordStyles');
const ExpoHaptics = require('expo-haptics');
const Icons = require('./ionicons-only');

/**
 * 記録画面の「表示の拡大率」の窓（2026-10-05 に RecordScreen.js から切り出した。動きは変えていない）。
 * バーを触った位置を倍率に直す（1% きざみ）か、一覧から選ぶ。幅は 拡大の下〜拡大の上（記録画面が決める）
 */
const 拡大率の窓 = ({
  setViewScale,
  倍率,
  拡大選択中,
  拡大を選ぶ,
  拡大の下,
  拡大の上,
  横に並べる,
  並べ方を変える,
}) => {
  // 拡大率のバーの幅。指の位置を倍率に直すのに使う
  const [溝の幅, 溝の幅を置く] = React.useState(0);
  // バーのどこを触ったかを倍率に直す。1%きざみで止める
  const 触った所を倍率に = (横の位置) => {
    if (!溝の幅) return 倍率;
    const 割合 = Math.min(1, Math.max(0, 横の位置 / 溝の幅));
    const 生 = 拡大の下 + 割合 * (拡大の上 - 拡大の下);
    return Math.round(生 * 100) / 100;
  };
  const 倍率を割合に = (倍) => Math.min(1, Math.max(0, (倍 - 拡大の下) / (拡大の上 - 拡大の下)));
  const バーを動かす = (出来事) => {
    const 倍 = 触った所を倍率に(出来事.nativeEvent.locationX);
    if (Math.abs(倍 - 倍率) > 0.001) setViewScale(倍);
  };
  return (
    <>
      <Modal
        aria-label="表示"
        visible={拡大選択中}
        transparent
        animationType="fade"
        onRequestClose={() => 拡大を選ぶ(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            alignItems: 'center',
            paddingBottom: 40,
            paddingTop: 16,
          }}
        >
          {/* 背景は「中身の親」ではなく「兄弟」にしてある。 */
          /* 親にすると、バーを掴んで離したときの click が背景まで伝わり、 */
          /* 倍率を合わせるたびに閉じてしまう */}
          <Pressable
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.4)',
            }}
            onPress={() => 拡大を選ぶ(false)}
          />
          {/* 横向きのスマホでは画面に収まらず、下の倍率とキャンセルに届かなかった（2026-09-26）。 */
          /* 窓は画面の高さまでに縮め、倍率の並びだけを流す（見出しとバーは上に残す） */}
          <View
            style={{
              width: '90%',
              maxWidth: 400,
              flexShrink: 1,
              backgroundColor: 色.白,
              borderRadius: 14,
              overflow: 'hidden',
            }}
          >
            {/* 記録表の並べ方。前は下の段の「横へ」。狭い画面で「人・間隔・計・画像」がつぶれるので、ここへ移した（2027-01-02） */}
            <View style={styles.並べ方の行}>
              {[
                [false, '縦に並べる', 'phone-portrait-outline', '並べ方-縦'],
                [true, '横に並べる', 'phone-landscape-outline', '並べ方-横'],
              ].map(([横, 名, 絵, 印]) => (
                <Pressable
                  key={印}
                  testID={印}
                  accessibilityRole="button"
                  aria-pressed={!!横に並べる === 横}
                  onPress={() => 並べ方を変える(横)}
                  style={({ hovered }) => [
                    styles.並べ方の札,
                    hovered && IS_WEB && { backgroundColor: 色.地 },
                    !!横に並べる === 横 && { backgroundColor: 色.青の地_4, borderColor: 色.青 },
                  ]}
                >
                  <Icons.Ionicons name={絵} size={18} color={!!横に並べる === 横 ? 色.青 : 色.灰} />
                  <Text
                    style={{
                      fontSize: 15,
                      color: !!横に並べる === 横 ? 色.青 : 色.灰,
                      fontWeight: !!横に並べる === 横 ? 'bold' : 'normal',
                    }}
                  >
                    {名}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View
              style={{
                paddingTop: 12,
                paddingBottom: 12,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: 色.区切り,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 13, color: 色.灰, fontWeight: '600' }}>表示の大きさ</Text>
            </View>
            {/* バーでも動かせるようにする。⊖ ⊕ は 5% ずつ */}
            <View style={styles.バーの行}>
              <TouchableOpacity
                onPress={() => setViewScale(Math.max(拡大の下, Math.round((倍率 - 0.05) * 20) / 20))}
                disabled={倍率 <= 拡大の下 + 0.001}
                accessible
                accessibilityRole="button"
                accessibilityLabel="表示を小さくする"
                aria-label="表示を小さくする"
                // 押せる範囲は外側（左）へも広げる。バーの側へは広げない（バーを掴みにくくなる）
                style={[styles.zoomBtn, styles.zoomBtn減]}
              >
                <Icons.Ionicons
                  name="remove-circle-outline"
                  size={24}
                  color={倍率 <= 拡大の下 + 0.001 ? 色.灰_薄い : 色.青}
                />
              </TouchableOpacity>
              <View
                style={styles.溝の当たり}
                onLayout={(出来事) => 溝の幅を置く(出来事.nativeEvent.layout.width)}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={バーを動かす}
                onResponderMove={バーを動かす}
              >
                <View style={styles.溝} />
                <View style={[styles.溝の済み, { width: `${倍率を割合に(倍率) * 100}%` }]} />
                <View style={[styles.つまみ, { left: `${倍率を割合に(倍率) * 100}%` }]} />
              </View>
              <TouchableOpacity
                onPress={() => setViewScale(Math.min(拡大の上, Math.round((倍率 + 0.05) * 20) / 20))}
                disabled={倍率 >= 拡大の上 - 0.001}
                accessible
                accessibilityRole="button"
                accessibilityLabel="表示を大きくする"
                aria-label="表示を大きくする"
                // 右には「100%」の字がある（間 8px）。押せる範囲は字に重ならない 7px まで
                style={[styles.zoomBtn, styles.zoomBtn増, { paddingRight: 8, marginRight: -7 }]}
              >
                <Icons.Ionicons
                  name="add-circle-outline"
                  size={24}
                  color={倍率 >= 拡大の上 - 0.001 ? 色.灰_薄い : 色.青}
                />
              </TouchableOpacity>
              <Text style={styles.バーの数字}>{Math.round(倍率 * 100)}%</Text>
            </View>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((倍) => (
                <Pressable
                  key={`zoom-option-${倍}`}
                  style={({ hovered }) => [
                    {
                      padding: 16,
                      alignItems: 'center',
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: 色.区切り,
                    },
                    hovered && IS_WEB && { backgroundColor: 色.地 },
                    Math.abs(倍率 - 倍) < 0.01 && { backgroundColor: 色.青の地_4 },
                  ]}
                  onPress={() => {
                    setViewScale(倍);
                    ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                    拡大を選ぶ(false);
                  }}
                >
                  <Text
                    style={{
                      fontSize: 20,
                      color: 色.青,
                      fontWeight: Math.abs(倍率 - 倍) < 0.01 ? 'bold' : 'normal',
                    }}
                  >
                    {Math.round(倍 * 100)}%{倍 === 1 ? '（標準）' : ''}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                style={({ hovered }) => [
                  { padding: 16, alignItems: 'center' },
                  hovered && IS_WEB && { backgroundColor: 色.地 },
                ]}
                onPress={() => 拡大を選ぶ(false)}
              >
                <Text style={{ fontSize: 17, color: 色.灰 }}>キャンセル</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
};

module.exports = { 拡大率の窓 };
