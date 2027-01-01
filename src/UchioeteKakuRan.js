'use strict';

/**
 * 打っているあいだは手元だけで持ち、打ち終えた（欄を離れた・Enter・画面を離れた）ときに 1 回だけ書く欄（2027-01-02）。
 *
 * 前は設定の団体名と新入生の期を 1 字ごとに雲へ書いていて、打ち直しの途中の空や書きかけの名前が、ほかの端末にも
 * 出た（期は、字を消しただけで 0 期になった）。空や使えない値なら 書く の側で書かず、欄は元の値に戻る
 */
const React = require('react');
const { TextInput } = require('./rn');

/** @param {{値: string, 書く: (文: string) => void, [ほか: string]: any}} props 値 … いま保存してある値 */
function 打ち終えて書く欄({ 値, 書く, ...ほか }) {
  // null … 打っていない（保存してある値を出す）
  const [字, 字を置く] = React.useState(null);
  const 控え = React.useRef({ 字: null, 値, 書く });
  控え.current.値 = 値;
  控え.current.書く = 書く;
  const 決める = React.useCallback(() => {
    const { 字: 打った, 値: 今, 書く: 手 } = 控え.current;
    控え.current.字 = null;
    字を置く(null);
    if (打った !== null && 打った !== 今) 手(打った);
  }, []);
  // 欄を離れないまま画面が消えた・頁を閉じた
  React.useEffect(() => {
    const 場 = typeof window !== 'undefined' && window.addEventListener ? window : null;
    if (場) 場.addEventListener('pagehide', 決める);
    return () => {
      if (場) 場.removeEventListener('pagehide', 決める);
      決める();
    };
  }, [決める]);
  return (
    <TextInput
      {...ほか}
      value={字 === null ? 値 : 字}
      onChangeText={(文) => {
        控え.current.字 = 文;
        字を置く(文);
      }}
      onBlur={決める}
      onSubmitEditing={決める}
    />
  );
}

module.exports = { 打ち終えて書く欄 };
