'use strict';

/**
 * 押せる範囲の広い切り替えスイッチ（2026-12-04 本人「スイッチの周りを広げる」）。
 *
 * RN-web の Switch は、見た目の 40×20 の中を押したときだけ切り替わる（4px 外を押しても効かない。12/4 に測った）。
 * 見た目はそのままに、上下左右へ見えない余白（広さ px）を付け、そこを押しても切り替わるようにする。
 * 余白は負の外の余白で打ち消すので、並びの大きさは変わらない。
 *
 * 余白の受け手は Switch の「後ろ」に敷いた押す面。Switch そのものを押したときは Switch が切り替え、押した合図は
 * 押す面へは届かない（兄弟なので）。二重に切り替わらない。押す面は読み上げ・Tab の対象にしない（Switch が受け持つ）。
 * props は Switch にそのまま渡す。オンのつまみは白（指定しないと、RN-web の既定の青緑になり、オフの白とそろわない。
 * 2027-01-02 本人）
 */
const { View, Pressable, Switch, StyleSheet } = require('./rn');
const { 色 } = require('./iro.js');

const 既定の広さ = 12;

function HiroiSwitch(props) {
  const { 広さ = 既定の広さ, value, onValueChange, disabled } = props;
  const スイッチに渡す = Object.assign({ activeThumbColor: 色.白 }, props);
  delete スイッチに渡す.広さ;
  const 押せる = !disabled && typeof onValueChange === 'function';
  return (
    <View style={{ padding: 広さ, margin: -広さ, alignItems: 'center', justifyContent: 'center' }}>
      <Pressable
        accessible={false}
        focusable={false}
        aria-hidden
        tabIndex={-1}
        disabled={!押せる}
        onPress={() => {
          if (押せる) onValueChange(!value);
        }}
        style={StyleSheet.absoluteFill}
        testID="スイッチの周り"
      />
      <Switch {...スイッチに渡す} />
    </View>
  );
}

module.exports = { HiroiSwitch };
