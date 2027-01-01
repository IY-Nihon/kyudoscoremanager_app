'use strict';

const { 色 } = require('./iro.js');
/**
 * react-native の部品を、ここ 1 か所から取る。
 *
 *   const { View, Text, StyleSheet } = require('./rn');
 *
 * ■ なぜ直接 require('react-native') しないか
 * ダークモードのため、素のままでは困る部品が 3 つある：
 *   Text / TextInput … 色を書いていない字は react-native-web が黒を当てるので、暗い
 *                      背景で読めなくなる。CSS の継承ではなく Text 自身のスタイルで黒が
 *                      入るので親では救えない。既定の文字色をスタイルの先頭に差し込む
 *                      （呼び出し側の style は後ろなので、明示した色は従来どおり勝つ）
 *   StyleSheet       … create() の結果をゲッターにして、描く時点の配色で変換する。
 *                      react-native-web の create は呼んだ時点で色を確定させてしまい、
 *                      あとから切り替えに追従できない。RN 0.76 以降 create() は実質
 *                      恒等関数なので、素のオブジェクトを style に渡すのは正当
 * Alert も素のものは使わない。ブラウザでは何も出ないので、アプリの中の窓（AppDialog）へ流す。
 *
 * それ以外は react-native のものをそのまま通す。遅延の getter なので、使わない部品は
 * 読み込まれない。以前は部品ごとに View.js Text.js … と 18 個の橋渡しファイルがあった
 * （ソースマップから復元したときの名残）。2026-09-19 にここ 1 つにまとめた。
 *
 * 色の変換そのものは src/theme.js。JSX のインライン指定（style={{ color }} など）は
 * babel の jsxImportSource（src/theme-runtime）が変換する。ライトモードでは
 * どちらも引数をそのまま返すので、費用はほぼ無い。
 *
 * theme.js はここを使わない（こちらが theme.js を使うので、逆向きにすると輪になる）。
 * useScoreStore.js も画面に触れないので、AppState だけ素の react-native から取る。
 */

const RN = require('react-native');
const React = require('react');
const theme = require('./theme');

const 暗い字 = { color: 色.白 };
// 見本の字（placeholder）の色。欄ごとに指定しない：薄い灰（灰_薄い）を指定していた 13 か所は、暗い画面で打った字と
// 見分けが付かず、明るい画面では薄すぎた（2027-01-02）
const 書き入れの薄字 = 色.灰;

const { 押す所の足し物, 押せる字の足し物 } = require('./yomiage');
const { 半角にする } = require('./totonoeru');

const Text = React.forwardRef(function Text(渡された, ref) {
  const 足し = 押せる字の足し物(渡された);
  const props = 足し ? Object.assign({}, 渡された, 足し) : 渡された;
  if (!theme.isDark()) return React.createElement(RN.Text, Object.assign({ ref }, props));
  const style = props.style == null ? 暗い字 : [暗い字, props.style];
  return React.createElement(RN.Text, Object.assign({ ref }, props, { style }));
});
Text.displayName = 'Text';

const 比べる字 = (値) => 半角にする(値).toUpperCase();

// 画面が全角を半角に、小文字を大文字に整える欄では、打っている間は打ったままの字を見せる（欄を離れたら整えた字）。
// 日本語入力の途中で字を書き換えると、確定のときにもう一度入り「Ｋ７」が「KK77」になった（12/31）
const TextInput = React.forwardRef(function TextInput(渡された, ref) {
  const [打った字, 打った字を置く] = React.useState(/** @type {string|null} */ (null));
  const { value, onChangeText, onBlur } = 渡された;
  const props =
    value == null
      ? 渡された
      : Object.assign({}, 渡された, {
          value: 打った字 !== null && 比べる字(打った字) === 比べる字(value) ? 打った字 : value,
          onChangeText: (字) => {
            打った字を置く(字);
            if (onChangeText) onChangeText(字);
          },
          onBlur: (出来事) => {
            打った字を置く(null);
            if (onBlur) onBlur(出来事);
          },
        });
  // 見本の字（placeholder）の色が未指定だと、打った字と同じ色になる。明るい画面では真っ黒で、もう入力して
  // あるように見えた（12/31。前は暗い画面でだけ灰色にしていた）
  const 足す = props.placeholderTextColor == null ? { placeholderTextColor: 書き入れの薄字 } : {};
  if (theme.isDark()) 足す.style = props.style == null ? 暗い字 : [暗い字, props.style];
  return React.createElement(RN.TextInput, Object.assign({ ref }, props, 足す));
});
TextInput.displayName = 'TextInput';

const StyleSheet = Object.create(RN.StyleSheet);
StyleSheet.create = function create(styles) {
  const 出 = {};
  for (const 鍵 of Object.keys(styles)) {
    const 値 = styles[鍵];
    Object.defineProperty(出, 鍵, {
      enumerable: true,
      configurable: true,
      get() {
        return theme.mapStyle(値);
      },
    });
  }
  return 出;
};

/**
 * 窓。開いているあいだは、戻るボタンで onRequestClose を呼んで閉じる（src/backToClose.js）。
 * 素のままだと、窓を開いたまま戻るを押すと前のタブへ移り、窓が開いたまま残る。
 * 閉じる手（onRequestClose）を渡していない窓は、戻るで閉じない（今までどおり）
 *
 * 開いたときの焦点は、窓そのもの（role=dialog）に当てる（tabIndex: -1）。素のままだと、いちばん初めの部品
 * ＝窓の外の「押すと閉じる幕」に当たり、TalkBack が名前の無い物として読み、2 回たたくと窓が閉じた。
 * 窓に当たれば、aria-label の題を読む（2026-12-31 仮想の Android の本物の TalkBack で見つけた）
 */
const { 戻るで閉じる } = require('./backToClose');
let 窓の枠を消した = false;
/** 窓に焦点が当たったときの、画面いっぱいの青い枠を出さない（押せる物ではないので、枠は要らない） */
const 窓の枠を消す = () => {
  if (窓の枠を消した || typeof document === 'undefined') return;
  窓の枠を消した = true;
  const 札 = document.createElement('style');
  札.textContent = '[aria-modal=true]:focus{outline:none}';
  document.head.appendChild(札);
};
const Modal = React.forwardRef(function Modal(props, ref) {
  戻るで閉じる(props.visible !== false, props.onRequestClose);
  窓の枠を消す();
  return React.createElement(RN.Modal, Object.assign({ ref, tabIndex: -1 }, props));
});
Modal.displayName = 'Modal';

/** 押す部品。読み上げの役割（ボタン）と状態を足す（src/yomiage.js・2026-12-31） */
const 押す部品 = (名) => {
  const 部品 = React.forwardRef(function 押す(props, ref) {
    return React.createElement(RN[名], Object.assign({ ref }, props, 押す所の足し物(props)));
  });
  部品.displayName = 名;
  return 部品;
};
const Pressable = 押す部品('Pressable');
const TouchableOpacity = 押す部品('TouchableOpacity');

const 差し替え = {
  Text,
  TextInput,
  StyleSheet,
  Modal,
  Pressable,
  TouchableOpacity,
  Alert: require('./alertBridge').default,
};

for (const 名 of Object.keys(RN)) {
  if (名 in 差し替え) continue;
  Object.defineProperty(exports, 名, { enumerable: true, get: () => RN[名] });
}
Object.assign(exports, 差し替え);
