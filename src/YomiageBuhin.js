'use strict';

/**
 * 読み上げのための小さな部品（2026-12-31）。言葉の決まりは src/yomiage.js。
 *   読み上げの知らせ … 目には見えず、字が変わったら読み上げる。いつも置いておく（出すときに一緒に作ると読まれない）
 *   図の箱 … 中の絵（SVG）を 1 つの図として、文で読ませる
 */
const { View, Text } = require('./rn');

const 見えない = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 };

const 読み上げの知らせ = ({ 字, testID }) => (
  <View style={見えない} pointerEvents="none" role="status" aria-live="polite" testID={testID}>
    {/* 空のときは字の部品も置かない（VoiceOver が、空の所で「application status」と読んで止まった） */}
    {字 ? <Text>{字}</Text> : null}
  </View>
);

/**
 * 名たち・選んだ名・選ぶ を渡すと、左右の矢印キーで点を選べる（Escape で選ぶのをやめる）。
 * 選んだ点は、選んだ字(名) が返す文で知らせる。
 * 図を描く関数は、部品（<推移の図 />）としてでなく関数として呼ぶ。部品だと親が描き直すたびに作り直され、焦点が外れる
 */
const 図の箱 = ({ 言葉, style, children, 印, 名たち, 選んだ名, 選んだ字, 選ぶ }) => {
  const 選べる = !!選ぶ && !!印 && Array.isArray(名たち) && 名たち.length > 0;
  const 鍵を押した = (出来事) => {
    const 鍵 = 出来事.key || (出来事.nativeEvent && 出来事.nativeEvent.key);
    const 今 = 名たち.indexOf(選んだ名);
    let 次;
    if (鍵 === 'ArrowRight') 次 = 今 < 0 ? 0 : Math.min(名たち.length - 1, 今 + 1);
    else if (鍵 === 'ArrowLeft') 次 = 今 < 0 ? 名たち.length - 1 : Math.max(0, 今 - 1);
    else if (鍵 === 'Escape' && 今 >= 0) 次 = -1;
    else return;
    出来事.preventDefault();
    選ぶ(次 < 0 ? null : 名たち[次]);
  };
  return (
    <>
      <View
        role="img"
        testID={印}
        aria-label={選べる ? `${言葉} 左右の矢印キーで点を選べます。` : 言葉}
        style={style}
        {...(選べる ? { tabIndex: 0, onKeyDown: 鍵を押した } : null)}
      >
        {children}
      </View>
      {選べる ? <読み上げの知らせ 字={選んだ名 ? (選んだ字 ? 選んだ字(選んだ名) : 選んだ名) : ''} /> : null}
    </>
  );
};

module.exports = { 読み上げの知らせ, 図の箱 };
