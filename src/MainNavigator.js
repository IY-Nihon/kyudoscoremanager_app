'use strict';

const 役の決まり = require('./yaku');
const { MeiboModal } = require('./MeiboModal');
const { 色: 基本色 } = require('./iro.js');
const themeMod = require('./theme');
const React = require('react');
const { View, Text, StyleSheet, Pressable, useWindowDimensions } = require('./rn');
const BottomTabs = require('@react-navigation/bottom-tabs');
const Navigation = require('@react-navigation/native');
const ReactNativeSafeAreaContext = require('react-native-safe-area-context');
const { useScoreStore } = require('./useScoreStore');
const { IS_WEB } = require('./IS_WEB');
const { 横向きのずれを戻す } = require('./zureModoshi');
const { getShadowStyle } = require('./shadowStyle');
const { RecordScreen } = require('./RecordScreen');
const { HistoryScreen } = require('./HistoryScreen');
const { AnalysisScreen } = require('./AnalysisScreen');
const { MemberScreen } = require('./MemberScreen');
const AttendanceScreen = require('./AttendanceScreen').AttendanceScreen;
const { SettingsScreen } = require('./SettingsScreen');
const { AIChatBot } = require('./AIChatBot');
const 案内 = require('./TutorialGuide');
const { 読み取りの届いた帯 } = require('./OcrTodoitaObi');
const { タブの絵 } = require('./tabIcons');
const { 絵のある画面 } = require('./tabIconShapes');
const { 並べ方を決める, 絵の大きさ, 絵と字の間, 字の大きさ } = require('./tabBarLayout');
const リンクの決まり = {
  prefixes: [
    'http://localhost:8081',
    'https://archery-record-app.web.app',
    'https://kyudoscoremanager.web.app',
  ],
  config: {
    screens: {
      '記録': 'record',
      '履歴': 'history',
      '分析': 'analysis',
      'メンバー': 'members',
      '出欠': 'attendance',
      '設定': 'settings',
    },
  },
  // 履歴の下に、入る前の「/」が残ることがある（窓を開いたまま読み込み直したとき。お試しの始まりなど）。「/」の画面が無いと、
  // 戻るでそこへ来ても画面が替わらず、住所だけが食い違い、次の戻るでアプリの外へ出た（2027-01-02）。記録の画面に合わせる
  getStateFromPath: (道, 決まり) =>
    Navigation.getStateFromPath(/^\/?(\?|$)/.test(道) ? '/record' : 道, 決まり),
};
const Tab = BottomTabs.createBottomTabNavigator();
/** タブに出す名前（tabBarLabel・title・画面の名前の順に） */
const タブの名前 = (descriptors, 道) => {
  const { options } = descriptors[道.key];
  return String(
    options.tabBarLabel !== undefined
      ? options.tabBarLabel
      : options.title !== undefined
        ? options.title
        : 道.name
  );
};
/** 今いないタブの文字と絵の色 */
const タブの字の色 = 基本色.文字_三;
/** 今いるタブの文字と絵の色 */
const 今のタブの字の色 = 基本色.黒;
const 画面の色 = () =>
  Object.assign({}, Navigation.DefaultTheme, {
    colors: Object.assign({}, Navigation.DefaultTheme.colors, {
      background: themeMod.mapColor(基本色.白, 'bg'),
      card: themeMod.mapColor(基本色.白, 'bg'),
      text: themeMod.mapColor(基本色.文字, 'text'),
      border: themeMod.mapColor(基本色.区切り, 'border'),
    }),
  });
const styles = StyleSheet.create({
  tabBarWrapper: Object.assign(
    { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1e3 },
    IS_WEB ? { backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' } : {}
  ),
  tabBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    height: 54,
    backgroundColor: 基本色.白,
  },
  tabItems: { flexDirection: 'row', backgroundColor: 基本色.地_濃い, borderRadius: 24, padding: 3 },
  // 左右の余白は、帯の幅に合わせて並べ方（tabBarLayout）が決める
  // 押す部品の見えない余白。帯（tabItems）の内側の余白 3px を越えて上下へ 5px ずつ広げ、押せる高さを 44px にする
  tabButtonHirosa: { paddingVertical: 5, marginVertical: -5 },
  tabButton: {
    paddingVertical: 8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButtonActive: Object.assign(
    { backgroundColor: 基本色.白 },
    getShadowStyle({
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.1,
      shadowRadius: 1,
      elevation: 2,
    })
  ),
  tabText: { fontSize: 字の大きさ, color: タブの字の色, fontWeight: '500' },
  // 絵のあとの名前。間は tabBarLayout の 絵と字の間 と同じ
  tabTextBesideIcon: { marginLeft: 絵と字の間 },
  // 絵の枠。タグの印はこの右上に重ねる
  tabIconBox: { width: 絵の大きさ, height: 絵の大きさ, alignItems: 'center', justifyContent: 'center' },
  // 絵だけのときの、今いないタブの名前。見えないが、押す先（ボタンぜんぶを覆う）と
  // 読み上げ・検査が名前で探す先として、字そのものは置いておく
  tabTextHidden: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0,
    fontSize: 字の大きさ,
  },
  tabTextActive: { fontWeight: 'bold', color: 基本色.黒 },
  tabButtonHover: { backgroundColor: 'rgba(255, 255, 255, 0.5)' },
  // 絵が無いタブ（今は無い）の印。名前のとなりに小さく出す
  badgeDotBesideText: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 基本色.青,
    marginLeft: 2,
    marginTop: -8,
  },
  // タグで絞っている印。絵の右上に重ねる（名前を出していないタブにも見える）
  badgeDot: {
    position: 'absolute',
    top: -3,
    right: -4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 基本色.青,
  },
});
/**
 * 上のタブの、キーボードで移ったときの枠（:focus-visible）を、広げた押す部品（四角）ではなく中の丸い箱に出す
 *（12/4 の点検・本人「直す」。押す部品を上下に広げたので、枠が帯から四角くはみ出していた）。web のときだけ
 */
function タブの枠を中へ() {
  if (typeof document === 'undefined' || !document.head || document.getElementById('uetab-waku')) return;
  const 型 = document.createElement('style');
  型.id = 'uetab-waku';
  型.textContent =
    '[data-uetab]:focus-visible{outline:none}' +
    `[data-uetab]:focus-visible>div{outline:2px solid ${基本色.青};outline-offset:1px}`;
  document.head.appendChild(型);
}
タブの枠を中へ();
/**
 * iPhone・iPad のホームバー（下の線）が、記録画面の下の道具の字に重なるのを避ける余白（2026-12-29）。
 * iOS は、頁を時計の帯と左右の切り欠きからは避けて置くが、下のホームバーは頁の上に重ねる。Safari の下の帯があるとき
 *（縦の Safari）は重ならないので、ホーム画面から開いたときと横向きだけ。ホームボタンのある iPhone（画面が 9:16）は除く
 */
function ホームバーの余白() {
  if (!IS_WEB || typeof document === 'undefined' || document.getElementById('homebar-yohaku')) return;
  const 型 = document.createElement('style');
  型.id = 'homebar-yohaku';
  型.textContent =
    '@supports (-webkit-touch-callout:none){' +
    '@media (max-device-aspect-ratio:1/2) and (display-mode:standalone),' +
    '(max-device-aspect-ratio:1/2) and (orientation:landscape),' +
    '(min-device-width:744px) and (display-mode:standalone){:root{--homebar:12px}}}';
  document.head.appendChild(型);
}
ホームバーの余白();
横向きのずれを戻す();

/**
 * 見えていないタブの画面へ、Tab キーで入らないようにする（2026-12-31）。一度開いたタブの画面は残していて、読み上げからは
 * 隠れている（aria-hidden）が、中のボタンや欄にはキーボードで移れた（記録から Tab を 150 回押すと 130 回が見えない所）。
 * inert を付けると、中身と流した位置はそのままで、焦点も押すことも受けなくなる。React Native Web の View は inert を
 * 渡さないので、DOM に直に付ける
 */
const 見えないと触れない箱 = ({ 名, children }) => {
  const 今ここ = Navigation.useIsFocused();
  const 箱 = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!IS_WEB || !箱.current) return;
    箱.current.inert = !今ここ;
    // 見えている画面を、読み上げの目印（main）にする。上のタブを飛ばして中身へ行ける
    if (今ここ) {
      箱.current.setAttribute('role', 'main');
      箱.current.setAttribute('aria-label', 名);
    } else {
      箱.current.removeAttribute('role');
      箱.current.removeAttribute('aria-label');
    }
  }, [今ここ, 名]);
  return (
    <View ref={箱} style={{ flex: 1 }}>
      {children}
    </View>
  );
};
const 画面の包み = ({ children, route: 道 }) => (
  <見えないと触れない箱 名={道.name}>{children}</見えないと触れない箱>
);

const 下の帯 = React.memo(({ state, descriptors, navigation: nav }) => {
  // 帯の幅で並べ方を決める。どのタブも「絵＋名前」にすると、団体の 6 タブは 340〜360px、
  // 個人の 5 タブは 305px ほど要る（最近の携帯の 360px 以上は収まる）。収まらない狭い端末だけ、
  // 絵だけにして、今いるタブだけ名前を出す（tabBarLayout）。前は名前だけの 6 タブが 320px の端末に
  // 収まらず、左右にはみ出していたので、字を 11px に詰めていた
  const 窓 = useWindowDimensions();
  // 帯そのものの幅。最初の 1 コマは窓の幅で見積もり、測れたら測った幅に直す
  // （web は画面の最大幅が 1000px で、窓より狭いことがある）
  const [測った幅, 測った幅を置く] = React.useState(null);
  const 名前たち = state.routes.map((道) => タブの名前(descriptors, 道));
  const 並べ方 = 並べ方を決める({ 名前たち, 幅: 測った幅 ?? 窓.width, 拡大: 窓.fontScale || 1 });
  const 絵だけ = 並べ方.型 === '絵だけ';
  const 履歴のタグ = useScoreStore((状態) => 状態.historySelectedTags || []);
  const 分析のタグ = useScoreStore((状態) => 状態.analysisSelectedTags || []);
  const 記録のタグ = useScoreStore((状態) => 状態.currentSessionTags || []);
  // タグで絞っているタブ（印を出す）
  const 絞っているタグ = { 記録: 記録のタグ, 履歴: 履歴のタグ, 分析: 分析のタグ };
  const 外の箱 = IS_WEB ? View : ReactNativeSafeAreaContext.SafeAreaView;
  return (
    <外の箱 style={[styles.tabBarWrapper, IS_WEB && { paddingTop: 0 }]} edges={['top', 'left', 'right']}>
      <View
        style={[styles.tabBarContainer, { height: 60 }]}
        onLayout={(出来事) => 測った幅を置く(Math.round(出来事.nativeEvent.layout.width))}
      >
        <View style={styles.tabItems} role="tablist">
          {state.routes.map((道, 番) => {
            const 字 = 名前たち[番];
            const 今ここ = state.index === 番;
            const 絵がある = 絵のある画面.includes(道.name);
            // 絵だけのときは、今いるタブだけ名前を出す。絵が無いタブは名前を出さないと分からない
            const 名前を出す = !絵だけ || 今ここ || !絵がある;
            const 色 = 今ここ ? 今のタブの字の色 : タブの字の色;
            const 印を出す = (絞っているタグ[道.name] || []).length > 0;
            return (
              <Pressable
                // 鍵は画面ごとの key（番目にしない）。番目だと、役が替わってタブが増えた・減ったとき（運営になって「出欠」が
                // 入るなど）、同じ部品が別の画面のタブに化け、そのとき押した「設定」が「出欠」へ移った（12/13。E2E の部員の役で再現）
                key={道.key}
                onPress={() => {
                  const 合図 = nav.emit({ type: 'tabPress', target: 道.key, canPreventDefault: true });
                  // 不具合の便りに載せる。どの画面で起きたかが分かると原因を絞れる
                  try {
                    require('./errorReporter').行動を残す('画面を移る', 道.name);
                  } catch {
                    /* 控えられなくても、画面の移動は止めない */
                  }
                  if (!(今ここ || 合図.defaultPrevented)) nav.navigate(道.name);
                }}
                // 絵だけのタブは名前が見えないので、読み上げが名前を言えるよう label を付ける
                role="tab"
                aria-selected={今ここ}
                aria-label={字}
                accessibilityLabel={字}
                accessibilityState={{ selected: 今ここ }}
                // 押す部品は見た目より上下に広い（押せる高さ 34→44px。12/4 本人）。見た目は中の箱が持つ。
                // Tab キーで移ったときの枠も中の丸い箱に出す（下の タブの枠を中へ）
                dataSet={{ uetab: '1' }}
                style={({ pressed }) => [styles.tabButtonHirosa, pressed && { opacity: 0.7 }]}
              >
                {({ hovered }) => (
                  <View
                    // 使い方の案内が指す先は見た目の箱（押す範囲を広げても、囲む枠は前と同じ）。繰り返しの中なのでフックは使えない
                    ref={(node) => 案内.setTutorialTargetNode(`タブ.${道.name}`, node)}
                    style={[
                      { paddingHorizontal: 並べ方.余白 },
                      styles.tabButton,
                      今ここ && styles.tabButtonActive,
                      !今ここ && hovered && styles.tabButtonHover,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {絵がある && (
                        <View style={styles.tabIconBox}>
                          <タブの絵 名前={道.name} 大きさ={絵の大きさ} 色={色} />
                          {印を出す && <View style={styles.badgeDot} />}
                        </View>
                      )}
                      {名前を出す && (
                        <Text
                          style={[
                            styles.tabText,
                            絵がある && styles.tabTextBesideIcon,
                            今ここ && styles.tabTextActive,
                          ]}
                        >
                          {字}
                        </Text>
                      )}
                      {!絵がある && 印を出す && <View style={styles.badgeDotBesideText} />}
                    </View>
                    {!名前を出す && (
                      <Text selectable={false} style={styles.tabTextHidden}>
                        {字}
                      </Text>
                    )}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    </外の箱>
  );
});
/**
 * 写真の読み取りの窓を閉じたあとに届いた読み取りの帯を、どの画面にいても出す（2026-11-28 本人「どの画面にいても出して」）。
 * 中身は店の 読み取りの帯（記録画面の窓が置く）。［見る］で記録画面へ移り、記録画面が合図を受けて窓を開く。
 * × は帯を隠すだけ（2027-01-02 本人「帯だけ消して結果は残す」）。結果は、写真の窓をもう一度開けば見られる。帯の印（隠した）は
 * 残すので、15 分たつと今までどおり片付く（src/RecordScreen.js・src/AttendanceScreen.js の時計）
 */
const 読み取りの届いた帯の置き場 = ({ 航路のref }) => {
  const 写真の帯 = useScoreStore((状態) => 状態.読み取りの帯);
  // 出欠の画面の予定表の読み取り（2026-12-05 本人）。写真の帯が出ている間は後に回す
  const 予定表の帯 = useScoreStore((状態) => 状態.予定表の帯);
  const 見せる = (帯) => !!帯 && !帯.隠した;
  if (!見せる(写真の帯) && 見せる(予定表の帯))
    return (
      <読み取りの届いた帯
        届いた={予定表の帯}
        見る={() => {
          if (航路のref.isReady()) 航路のref.navigate('出欠');
          useScoreStore.setState({ 予定表の帯: null });
        }}
        隠す={() => useScoreStore.setState({ 予定表の帯: { ...予定表の帯, 隠した: true } })}
      />
    );
  const 届いた = 見せる(写真の帯) ? 写真の帯 : null;
  return (
    <読み取りの届いた帯
      届いた={届いた}
      見る={() => {
        if (航路のref.isReady()) 航路のref.navigate('記録');
        useScoreStore.setState((前) => ({
          読み取りの帯: null,
          読み取りの窓を開く合図: 前.読み取りの窓を開く合図 + 1,
        }));
      }}
      隠す={() => useScoreStore.setState({ 読み取りの帯: { ...写真の帯, 隠した: true } })}
    />
  );
};
const MainNavigator = () => {
  // 出欠のタブは、団体の口座と、役に「出欠・練習日」のある個人ログイン（src/yaku.js・2026-11-19）
  const 出欠を出す = useScoreStore((状態) => 役の決まり.できるか(状態, '出欠'));
  // 共有リンクだけで来ている人。団体のデータを何も持っていないので、
  // 履歴・分析・設定を出しても中身が無い。記録の画面だけにする
  const 来客 = useScoreStore((状態) => 状態.共有の来客);
  const 画面名を控える = useScoreStore((状態) => 状態.setCurrentRouteName);
  const 帯を描く = React.useCallback((渡す) => <下の帯 {...渡す} />, []);
  const リンク = React.useMemo(() => リンクの決まり, []);
  const 航路のref = Navigation.useNavigationContainerRef();
  const 画面が決まった = () => {
    const 今の道 = 航路のref.getCurrentRoute();
    if (!今の道) return;
    画面名を控える(今の道.name);
    require('./kaisu').画面を数える(今の道.name);
  };
  return (
    <Navigation.NavigationContainer
      ref={航路のref}
      theme={画面の色()}
      linking={リンク}
      onStateChange={画面が決まった}
      onReady={画面が決まった}
    >
      {/* tabBarPosition：帯は上に浮かせてあるので見た目は変わらないが、中の順番も本文より先になる。無いと読み上げで
      タブの次へ進んでも本文に行けず「次はありません」になった（2026-12-31 本物の TalkBack で見つけた） */}
      <Tab.Navigator
        tabBar={帯を描く}
        screenOptions={{ headerShown: false, tabBarPosition: 'top' }}
        screenLayout={画面の包み}
      >
        <Tab.Screen name="記録" component={RecordScreen} />
        {!来客 && <Tab.Screen name="履歴" component={HistoryScreen} />}
        {!来客 && <Tab.Screen name="分析" component={AnalysisScreen} />}
        {/* 個人ログインでも出す。自分の弓具を登録・編集するための入口で、 */
        /* ここが無いと画面まで辿り着けない（権限だけ許しても届かなかった）。 */
        /* 一覧で他人を開こうとすると MemberScreen 側が断り、弓具の欄も */
        /* 自分のぶんしか出さない */}
        {!来客 && <Tab.Screen name="メンバー" component={MemberScreen} />}
        {!来客 && 出欠を出す && <Tab.Screen name="出欠" component={AttendanceScreen} />}
        {!来客 && <Tab.Screen name="設定" component={SettingsScreen} />}
      </Tab.Navigator>
      <読み取りの届いた帯の置き場 航路のref={航路のref} />
      {/* 来客には出さない。相談役は団体の記録を見て答える作りで、 */
      /* 案内は団体の画面を順に指してまわる。どちらも来客には中身が無い */}
      {!来客 && <AIChatBot />}
      {/* 名簿の貼り付け。記録・メンバーのどちらからも開く（2026-12-29） */}
      {!来客 && <MeiboModal />}
      {/* 使い方の案内。画面を移動しながら指すので、移動用の ref を渡す */}
      {!来客 && <案内.TutorialOverlay navRef={航路のref} />}
    </Navigation.NavigationContainer>
  );
};
Object.defineProperty(exports, '__esModule', { value: true });
exports.MainNavigator = MainNavigator;
