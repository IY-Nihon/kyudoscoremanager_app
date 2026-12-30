'use strict';

/**
 * 画面より高くならない窓の箱（2026-12-29）。中身が入りきらないときだけ、箱の中が縦に流れる。
 *
 * 横向きのスマホ（高さ 260〜340px）や小さい iPhone では、中身の高さのままの窓が画面の上下にはみ出し、題も
 * 「キャンセル」も見えず、流すこともできなかった（書き出し・保存・合言葉・お試しの選び など）。
 * style は今までの箱（View）のものをそのまま渡す。余白と並べ方は中身へ、ほかは箱へ分ける。
 * 親は高さの決まった入れ物（flex: 1 の幕）であること
 */
const { ScrollView, StyleSheet } = require('./rn');

const 中身の決まり = /^(padding|alignItems|justifyContent|gap|rowGap|columnGap)/;

function 流せる窓({ style, children, ...残り }) {
  const 外 = {};
  const 中 = {};
  for (const [鍵, 値] of Object.entries(StyleSheet.flatten(style) || {}))
    (中身の決まり.test(鍵) ? 中 : 外)[鍵] = 値;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      {...残り}
      style={[{ maxHeight: '100%' }, 外, { flexGrow: 0, flexShrink: 1 }]}
      contentContainerStyle={中}
    >
      {children}
    </ScrollView>
  );
}

module.exports = { 流せる窓 };
