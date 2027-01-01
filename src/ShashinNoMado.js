'use strict';

/**
 * 読み取った元の写真を大きく見る窓（2027-01-02 本人「写真も見られるように」）。
 *
 * 開いたときは 1 枚が枠に収まる大きさ。2 本の指で広げる・狭める。パソコンや片手のときは右上の虫めがねでも変えられる。広げた写真は指（車・つまみ）で流す。
 * 写真は端末の中にあるもの（読み取りに使った uri）を出すだけで、どこにも送らない
 */
const React = require('react');
const { Modal, View, Image, TouchableOpacity, StyleSheet } = require('./rn');
const Icons = require('./ionicons-only');

const 倍の上限 = 5;
const はさむ = (倍) => Math.min(倍の上限, Math.max(1, 倍));

/** @param {{見える: boolean, 写真たち: {uri: string}[], 閉じる: () => void}} props */
function 写真の窓({ 見える, 写真たち, 閉じる }) {
  const 枠 = React.useRef(null);
  const [枠の広さ, 枠の広さを置く] = React.useState({ 横: 0, 縦: 0 });
  const [倍, 倍を置く] = React.useState(1);
  const いまの倍 = React.useRef(1);
  // 縦横の比（読むまでは 3:4 と見ておく）
  const [比, 比を置く] = React.useState({});
  React.useEffect(() => {
    if (!見える) return;
    いまの倍.current = 1;
    倍を置く(1);
    写真たち.forEach(({ uri }, 番) =>
      Image.getSize(
        uri,
        (横, 縦) => 横 && 縦 && 比を置く((前) => ({ ...前, [番]: 横 / 縦 })),
        () => {}
      )
    );
  }, [見える, 写真たち]);

  // 1 倍のときの 1 枚ずつの大きさ（枠に収まるいちばん大きい形）
  const 大きさたち = 写真たち.map((_, 番) => {
    const この比 = 比[番] || 0.75;
    const 横 = Math.min(枠の広さ.横, 枠の広さ.縦 * この比);
    return { 横, 縦: 横 / この比 };
  });
  const 広さ = React.useRef({ 枠: 枠の広さ, 中: { 横: 0, 縦: 0 } });
  広さ.current = {
    枠: 枠の広さ,
    中: {
      横: Math.max(0, ...大きさたち.map((大) => 大.横)),
      縦: 大きさたち.reduce((和, 大) => 和 + 大.縦, 0),
    },
  };
  // まだ画面に当てていない流す位置。1 コマのあいだに何度も広げると、当てる前の古い位置から数えてずれた
  const 望み = React.useRef(null);

  /** 倍を変える。見ている所（窓の中の x・y）が動かないように、流す位置も合わせる */
  const 変える = React.useCallback((次, x, y) => {
    const 箱 = 枠.current;
    const 新 = はさむ(次);
    const 旧 = いまの倍.current;
    if (新 === 旧) return;
    いまの倍.current = 新;
    倍を置く(新);
    if (!箱 || typeof 箱.scrollLeft !== 'number') return;
    const 今 = 望み.current || { 横: 箱.scrollLeft, 縦: 箱.scrollTop };
    // 枠より小さいあいだは真ん中に置くので、その余白を除いて数える
    const 余白 = (向き, 倍) => Math.max(0, (広さ.current.枠[向き] - 広さ.current.中[向き] * 倍) / 2);
    const 次の位置 = (向き, 所) =>
      Math.max(0, ((今[向き] + 所 - 余白(向き, 旧)) * 新) / 旧 + 余白(向き, 新) - 所);
    const 当てる前か = !!望み.current;
    望み.current = { 横: 次の位置('横', x), 縦: 次の位置('縦', y) };
    if (当てる前か) return;
    requestAnimationFrame(() => {
      箱.scrollLeft = 望み.current.横;
      箱.scrollTop = 望み.current.縦;
      望み.current = null;
    });
  }, []);

  const 枠を受ける = React.useCallback(
    (箱) => {
      枠.current = 箱;
      if (!箱 || !箱.addEventListener || 箱.__広げる) return;
      箱.__広げる = true;
      let 始め = null;
      const 間 = (指) => Math.hypot(指[0].clientX - 指[1].clientX, 指[0].clientY - 指[1].clientY);
      箱.addEventListener(
        'touchstart',
        (e) => {
          始め = e.touches.length === 2 ? { 間: 間(e.touches) || 1, 倍: いまの倍.current } : null;
        },
        { passive: true }
      );
      箱.addEventListener(
        'touchmove',
        (e) => {
          if (!始め || e.touches.length !== 2) return;
          e.preventDefault(); // 頁ごと広げさせない
          const 所 = 箱.getBoundingClientRect();
          変える(
            始め.倍 * (間(e.touches) / 始め.間),
            (e.touches[0].clientX + e.touches[1].clientX) / 2 - 所.left,
            (e.touches[0].clientY + e.touches[1].clientY) / 2 - 所.top
          );
        },
        { passive: false }
      );
    },
    [変える]
  );
  const 真ん中で = (次) => {
    const 箱 = 枠.current;
    変える(次, ((箱 && 箱.clientWidth) || 0) / 2, ((箱 && 箱.clientHeight) || 0) / 2);
  };

  return (
    <Modal aria-label="元の写真" visible={見える} transparent animationType="fade" onRequestClose={閉じる}>
      <View style={形.外} testID="元の写真の窓">
        <View style={形.上}>
          {[
            ['縮小', 'remove-circle-outline', () => 真ん中で(いまの倍.current / 1.5), 倍 <= 1],
            ['拡大', 'add-circle-outline', () => 真ん中で(いまの倍.current * 1.5), 倍 >= 倍の上限],
            ['閉じる', 'close', 閉じる, false],
          ].map(([名, 絵, 押す, 止める]) => (
            <TouchableOpacity
              key={名}
              accessibilityRole="button"
              aria-label={名}
              disabled={止める}
              onPress={押す}
              style={[形.ボタン, 止める && { opacity: 0.35 }]}
            >
              <Icons.Ionicons name={絵} size={28} color="#fff" />
            </TouchableOpacity>
          ))}
        </View>
        <View
          ref={枠を受ける}
          style={形.枠}
          onLayout={({ nativeEvent: { layout } }) => 枠の広さを置く({ 横: layout.width, 縦: layout.height })}
          testID="元の写真の枠"
        >
          <View style={形.中}>
            {写真たち.map(({ uri }, 番) => (
              <Image
                key={番}
                accessibilityLabel={写真たち.length > 1 ? `元の写真 ${番 + 1} 枚目` : '元の写真'}
                source={{ uri }}
                resizeMode="contain"
                style={{
                  width: 大きさたち[番].横 * 倍,
                  height: 大きさたち[番].縦 * 倍,
                  marginTop: 番 ? 8 : 0,
                  flexShrink: 0,
                }}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const 形 = StyleSheet.create({
  外: { flex: 1, backgroundColor: '#111' },
  上: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  ボタン: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // 縦にも横にも流す。1 本の指は流すだけ、2 本は上の手で広げる
  枠: { flex: 1, overflow: 'auto', touchAction: 'pan-x pan-y' },
  // 枠より小さいあいだは真ん中。大きくなったら余白は 0 になり、左上の端まで流せる
  中: { margin: 'auto', flexShrink: 0, alignItems: 'center' },
});

module.exports = { 写真の窓 };
