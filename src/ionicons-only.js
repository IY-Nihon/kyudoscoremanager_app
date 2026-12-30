'use strict';

/**
 * アイコンは Ionicons だけを読む（2026-12-04 本人 ⑧「起動を速くするのは小さくするだけ」）。
 *
 * @expo/vector-icons の入口（index）を読むと、使っていない 18 の組（FontAwesome・MaterialIcons など）の
 * 字の対応表まで束に入り、合わせて約 400KB 重くなっていた。アプリで使うのは Ionicons だけなので、
 * その 1 つだけを取り出して、これまでと同じ形（Icons.Ionicons）で渡す。
 *
 * 画面からは require('./ionicons-only') で読む（@expo/vector-icons の入口を直に読まない。
 * test/ionicons-only.test.js が見張る）。ほかの組が要るようになったら、ここに 1 つずつ足す
 */
const Ionicons = require('@expo/vector-icons/Ionicons').default;

// 絵の字は意味のない文字なので、読み上げには渡さない（ボタンの名前にも混ざっていた。2026-12-31）。
// 絵だけのボタンには、押す部品のほうに aria-label を付ける
Ionicons.defaultProps = Object.assign({}, Ionicons.defaultProps, { 'aria-hidden': true });

module.exports = { Ionicons };
