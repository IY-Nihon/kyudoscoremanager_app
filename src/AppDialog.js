'use strict';

const { 色 } = require('./iro.js');
/**
 * アプリの中で出す確認・お知らせの窓。
 *
 * ブラウザの window.confirm / window.alert は、見た目がアプリと揃わず、
 * 出る位置も機種によって違う。ここを通せば、どの画面から呼んでも
 * 同じ形の窓が画面の中に出る。
 *
 * 呼び口は Alert と同じ形にしてある（alertBridge.js が中でこれを呼ぶ）。
 *   出す('題', '文')                          … OKだけの知らせ
 *   出す('題', '文', [{ text, onPress, style }]) … 選ばせる確認
 *
 * ボタンが無い／1つだけのものは「知らせ」なので、押す手間を増やさないよう
 * 画面下の帯（トースト）で出して自動で消す。2つ以上あるものだけ窓で止める。
 */

Object.defineProperty(exports, '__esModule', { value: true });

const React = require('react');
const { useState, useEffect, useRef } = React;
const { Text, StyleSheet, View, Modal, Pressable, ScrollView, Animated } = require('./rn');
const { IS_WEB } = require('./IS_WEB');
// 帯か窓かの決まりは純粋な関数なので外に出してある。
// アプリが実際に出す文から選んだもので、node --test から確かめている（test/dialogRules.test.js）
const { 窓で止めるか, 帯の長さ, 帯の時計をつくる, 戻るで押すボタン } = require('./dialogRules');

/**
 * 帯を出す層。web では body の直下に、画面いっぱいの固定の箱を作って、その中へ描く。
 *
 * ■ なぜ Modal に入れないか（2026-10-03）
 * 以前は帯も Modal の中に描いていた（あとから開く窓より手前に出すため）。ところが
 * react-native-web の Modal は、いちばん手前の Modal の外へ焦点が移ると、中へ戻す囲い
 * （ModalFocusTrap）を持つ。帯が出ている 2.6〜6 秒のあいだ、下の入力欄を押しても焦点が取れず、
 * キーボードが出ない・字が打てなかった（ログインに失敗した帯が出ている間は、IDを打ち直せない。
 * 窓の中でも同じで、メンバーの編集の窓で名前を空にして保存した帯のあいだ、名前の欄に打てない）。
 * 帯の Modal に role=dialog・aria-modal が付き、読み上げでも窓として扱われていた。
 *
 * 2026-08-29 には「帯の下の入力欄が押せない」を、容器に pointer-events: none を付けて直した。
 * 押せても焦点が戻される、という残りがこちら。帯は読ませるだけで、押させない・焦点も取らない。
 * 焦点にも指にも関わらない箱に描く。
 *
 * ■ 重なり
 * 箱は帯を出すときに作って body の末尾に置き、消すときに外す。RNW の Modal は 9999 なので、
 * 10000 にして、帯が出ている間に開いた窓にも隠れないようにする（Modal のままだと DOM の順で、
 * あとから開いた窓が上に来た）。
 *
 * 端末（web 以外）では箱を作らず、そのまま重ねる。
 */
const 帯の層 = ({ children }) => {
  const [箱, 箱を置く] = useState(null);
  useEffect(() => {
    if (!IS_WEB || typeof document === 'undefined') return undefined;
    const 新しい箱 = document.createElement('div');
    新しい箱.setAttribute('data-testid', 'アプリの帯の層');
    Object.assign(新しい箱.style, {
      position: 'fixed',
      top: '0',
      right: '0',
      bottom: '0',
      left: '0',
      zIndex: '10000',
      pointerEvents: 'none',
    });
    document.body.appendChild(新しい箱);
    箱を置く(新しい箱);
    return () => {
      if (新しい箱.parentNode) 新しい箱.parentNode.removeChild(新しい箱);
    };
  }, []);
  if (!IS_WEB) return children;
  return 箱 ? require('react-dom').createPortal(children, 箱) : null;
};

// 窓（Modal）より手前に描く層。オフラインの札（src/OfflineIndicator.js）も使う（窓を開いたまま出す知らせが、窓に隠れていた。12/12）
exports.帯の層 = 帯の層;

/** 帯の見た目。出るとき 300 ミリ秒かけて濃くなる（前の Modal の fade と同じ） */
const 帯の見た目 = ({ 字 }) => {
  const 濃さ = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(濃さ, { toValue: 1, duration: 300, useNativeDriver: false }).start();
  }, [濃さ]);
  return (
    <Animated.View
      style={[styles.帯, { opacity: 濃さ }]}
      pointerEvents="none"
      testID="アプリの帯"
      role="status"
      aria-live="polite"
    >
      <Text style={styles.帯の字}>{字}</Text>
    </Animated.View>
  );
};

// 画面側（アプリの窓）が入れ替わっても届くよう、購読の形にしておく
let 聞き手 = null;
let 待ち = [];

/** 窓を出す。Alert.alert と同じ引数 */
function 出す(題, 文, ボタン) {
  const 要求 = { 題: 題 || '', 文: 文 || '', ボタン: Array.isArray(ボタン) ? ボタン : [] };
  if (聞き手) 聞き手(要求);
  else 待ち.push(要求); // まだ描かれていないときは覚えておく
}
// 検査（e2e/dialog.spec.mjs）から帯を出す口。窓（Modal）を開いたまま帯が読めるか・帯の間も窓の中の欄に字が打てるかを
// 確かめる。前はメンバーの名前が空のときの帯で見ていたが、入力漏れは欄の下に出すようになった（2026-11-26 U5）
if (typeof globalThis !== 'undefined') globalThis.__帯を出す = (文) => 出す('お知らせ', 文);

/** 画面の根っこに1つだけ置く */
const アプリの窓 = () => {
  const [いま, 置く] = useState(null);
  const [帯, 帯を置く] = useState(null);
  // 窓が開いている間に次の窓が来たら、順番に待たせる。前は後の窓で上書きして、前の確認（ボタンの答えを待つ側）が
  // 消えていた。いま出している窓は、聞き手（一度だけ作る）からも見えるよう参照にも持つ
  const 出している = useRef(null);
  const 窓の待ち = useRef([]);
  const 窓を置く = (窓) => {
    出している.current = 窓;
    置く(窓);
  };
  const 次の窓へ = () => 窓を置く(窓の待ち.current.shift() || null);
  // 帯を消す時計。掛け直すときに前のぶんを止める面倒は部品が持つ
  const 時計 = useRef(null);
  if (時計.current === null) 時計.current = 帯の時計をつくる(setTimeout, clearTimeout);

  useEffect(() => {
    聞き手 = (要求) => {
      if (窓で止めるか(要求)) {
        // ボタンが無い長い知らせは、閉じる手が要る。OK を1つ足す
        const 窓 = 要求.ボタン.length ? 要求 : { ...要求, ボタン: [{ text: 'OK' }] };
        if (出している.current) 窓の待ち.current.push(窓);
        else 窓を置く(窓);
      } else {
        const 字 = 要求.文 || 要求.題;
        帯を置く(字);
        時計.current.掛ける(帯の長さ(字), () => 帯を置く(null));
        // 1つだけのボタンにも onPress があれば呼ぶ（従来と同じ動き）
        if (要求.ボタン[0] && 要求.ボタン[0].onPress) {
          要求.ボタン[0].onPress();
        }
      }
    };
    const 残り = 待ち;
    待ち = [];
    残り.forEach((要求) => 聞き手(要求));
    return () => {
      聞き手 = null;
      時計.current.片付ける();
    };
  }, []);
  // ボタンが3つ以上のときは縦に積む
  const 縦に積む = !!いま && いま.ボタン.length > 2;

  return (
    <>
      {/*
        どちらも「出すときだけ置く」。Modal は置かれたときに body の末尾へ場所を作る。場所には
        重なりの指定が無いので、先に置いたものほど下になる。ずっと置いておくと、あとから開いた
        部員の窓などに隠れて、見えているのに押せなくなる。
        帯は Modal に入れない。焦点も指も取らない専用の箱（帯の層）に描く（理由は帯の層の説明）。
      */}
      {帯 ? (
        <帯の層>
          <帯の見た目 字={帯} />
        </帯の層>
      ) : null}
      {いま ? (
        <Modal
          aria-label={いま ? いま.題 : 'お知らせ'}
          visible
          transparent
          animationType="fade"
          // 戻るボタンで閉じたら「やめる」を押したのと同じ（ボタンが 1 つならそのボタン）。次の窓があれば出す
          onRequestClose={() => {
            const ボタン = 戻るで押すボタン(出している.current && 出している.current.ボタン);
            次の窓へ();
            if (ボタン && ボタン.onPress) ボタン.onPress();
          }}
        >
          <View style={styles.背景}>
            <View style={styles.札} testID="アプリの窓">
              {いま.題 ? <Text style={styles.題}>{いま.題}</Text> : null}
              {/* 登録完了の控えのように長い文が来る。画面からはみ出して
                ボタンが押せなくならないよう、文だけを中でスクロールさせる */}
              {いま.文 ? (
                <ScrollView style={styles.文の枠} contentContainerStyle={styles.文の中}>
                  <Text style={styles.文}>{いま.文}</Text>
                </ScrollView>
              ) : null}
              <View style={[styles.ボタンの列, 縦に積む && styles.ボタンの列縦]}>
                {いま.ボタン.map((ボタン, 番) => (
                  <Pressable
                    key={`${ボタン.text}-${番}`}
                    testID={`窓のボタン-${ボタン.text}`}
                    style={[styles.ボタン, 番 > 0 && (縦に積む ? styles.仕切り縦 : styles.仕切り)]}
                    onPress={() => {
                      次の窓へ();
                      if (ボタン.onPress) ボタン.onPress();
                    }}
                  >
                    <Text
                      style={[
                        styles.ボタンの字,
                        ボタン.style === 'cancel' && styles.打ち消し,
                        ボタン.style === 'destructive' && styles.危ない,
                      ]}
                    >
                      {ボタン.text}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  背景: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 8,
  },
  // 低い画面（横向き）でも「OK」が画面の外に出ないよう、高さは画面まで。縮むのは文の枠だけ（12/29）
  札: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '100%',
    backgroundColor: 色.白,
    borderRadius: 14,
    overflow: 'hidden',
  },
  題: { fontSize: 17, fontWeight: 'bold', color: 色.文字, paddingHorizontal: 20, paddingTop: 20 },
  文の枠: { maxHeight: 320, flexShrink: 1 },
  文の中: { padding: 20 },
  文: { fontSize: 15, color: 色.文字, lineHeight: 22 },
  ボタンの列: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 色.区切り,
  },
  // ボタンが3つ以上のときは縦に積む。横3等分だと長い文字が折り返して詰まる
  ボタンの列縦: { flexDirection: 'column' },
  ボタン: { flex: 1, padding: 16, alignItems: 'center' },
  仕切り: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: 色.区切り },
  仕切り縦: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 色.区切り },
  ボタンの字: { fontSize: 17, color: 色.青, fontWeight: 'bold' },
  打ち消し: { fontWeight: 'normal' },
  危ない: { color: 色.赤 },
  帯: {
    position: 'absolute',
    // 記録画面には自前の帯（bottom:100）がある。近いと同時に出たとき
    // 重なって読めないので、こちらは十分に離す
    bottom: 156,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20000,
  },
  帯の字: {
    backgroundColor: 'rgba(0,0,0,0.8)',
    color: 色.白,
    fontSize: 14,
    fontWeight: 'bold',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    overflow: 'hidden',
    maxWidth: '90%',
  },
});

exports.出す = 出す;
exports.アプリの窓 = アプリの窓;
