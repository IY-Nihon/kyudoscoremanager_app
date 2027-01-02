'use strict';

const { 色: 基本色 } = require('./iro.js');
const 役の決まり = require('./yaku');
const React = require('react');
const {
  View,
  ScrollView,
  Text,
  Pressable,
  TouchableOpacity,
  AppState,
  Animated,
  PanResponder,
  useWindowDimensions,
} = require('./rn');
const { IS_WEB } = require('./IS_WEB');
const { use横流し } = require('./yokoNagashi');
const { useScoreStore } = require('./useScoreStore');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
// 見た目の決まりは、切り出した窓と分け合うので別のファイル（2026-10-05）
const { styles } = require('./recordStyles');
// ライブを始める・入るときの名前の窓は別のファイル（2026-10-05）
const { ライブ名を決める窓 } = require('./RecordLiveName');
// 表示の拡大率（バーと一覧）の窓も別のファイル（2026-10-05）
const { 拡大率の窓 } = require('./RecordZoom');
// 射数の窓（一覧・自由入力・減らすときの確認）も別のファイル（2026-10-05）
const { 射数の一覧の窓, 射数を減らす確認の窓, 射数の自由入力の窓 } = require('./RecordShots');
// ライブを始めるか入るかの窓と、入り方（記録する・見るだけ）の窓も別のファイル（2026-10-05）
const { ライブを始めるか入るかの窓, 参加のしかたの窓 } = require('./RecordLiveJoin');
// リセット・アプリ内の確認・チーム名の窓も別のファイル（2026-10-05）
const { リセットの確認の窓, アプリ内の確認の窓, チーム名の窓 } = require('./RecordDialogs');
const 案内 = require('./TutorialGuide');
const 在 = require('./livePresence');
const { ArcherColumnView } = require('./ArcherColumnView');
const 組 = require('./teamGrouping');
const { LabelColumn } = require('./LabelColumn');
const { UIConfig } = require('./uiConfig');
const ExpoHaptics = require('expo-haptics');
const { ArcherActionModal } = require('./ArcherActionModal');
const Icons = require('./ionicons-only');
const { SaveSessionModal } = require('./SaveSessionModal');
const { はじめの名簿, use部員がまだ } = require('./MeiboHajime');
// 使い慣れた団体に、保存の直後に「紹介に載せてよいか」を 1 回聞く札（2026-10-09。src/listingConsent.js）
const { 掲載の札 } = require('./ListingConsentCard');
const { 進級の窓, 進級待ちの帯 } = require('./PromotionModal');
const { 学年の組 } = require('./shinkyuNoErabi');
const AttendanceCheckModal = require('./AttendanceCheckModal').AttendanceCheckModal;
const { ManualSubstitutionModal } = require('./ManualSubstitutionModal');
const 窓 = require('./AppDialog');
const { 戻るで閉じる } = require('./backToClose');
const 航 = require('@react-navigation/native');
const { formatMemberName } = require('./formatMemberName');
const { 名の欄の読み } = require('./a11yLabels');
const { ArrowLocationPopover } = require('./ArrowLocationPopover');
const { OCRRecordModal, 区切りを作る } = require('./OCRRecordModal');
const { LiveShareModal } = require('./LiveShareModal');
const 期限 = require('./liveShare');
const { 列の見立てを作る } = require('./retsuNoMitate');
// 計の見せ方の名前（履歴の詳細の帯と同じものを使う）
const { 見せ方の名 } = require('./keiNoMisekataObi');
/**
 * ライブの帯に出す「あと30分で期限切れ」。
 *
 * 残りは時間で減るので、こちらから数え直さないと止まって見える。数え直しは
 * この小さな部品の中だけで起きるようにしてある（記録画面の中に置くと、数え直す
 * たびに記録表ぜんぶが描き直る）。いつ起きればよいかは liveShare の
 * 次に数え直すまで が決める（帯に出るころまでは眠り、出てからは 30 秒ごと）。
 * 近いときだけ出す。ずっと出していると場所を取るだけで読まれなくなる
 */
const 期限の帯 = React.memo(({ ライブの期限 }) => {
  const [いま, いまを進める] = React.useState(() => Date.now());
  React.useEffect(() => {
    const 次 = 期限.次に数え直すまで(ライブの期限, いま);
    if (次 === null) return;
    const 札 = setTimeout(() => いまを進める(Date.now()), 次);
    return () => clearTimeout(札);
  }, [ライブの期限, いま]);
  const 期限の残り = 期限.期限の短い文言(ライブの期限, いま);
  if (!期限の残り) return null;
  // 字は最小限にして、意味は色で持たせる。帯は1行なので、長い文を入れるとライブ名が潰れる
  return (
    <View style={styles.liveLimit}>
      <Icons.Ionicons name="time-outline" size={10} color={基本色.白} />
      <Text style={styles.liveLimitText}>{期限の残り}</Text>
    </View>
  );
});
const RecordScreen = () => {
  const {
    archers = [],
    shotsPerRound = 8,
    syncStatus = 'IDLE',
    isNetworkOnline = true,
    offlineSaveWarning: オフライン保存の警告 = null,
    再ログインの案内 = null,
    addArcher,
    addSeparator,
    setSeparatorTeam: 区切りにチーム名を付ける,
    toggleTotalScope: 合計の範囲を切り替える,
    列を動かす,
    列を並べ替える,
    addTotalCalculator,
    undo,
    redo,
    historyStack = [],
    redoStack = [],
    saveSession,
    setShotsPerRound,
    viewScale = 1,
    setViewScale,
    isLiveActive = false,
    isHost = false,
    liveSessionName,
    resetCurrentSession,
    members = [],
    lastResetHandled,
    historyNoticeAt: 共有履歴の知らせ,
    historyNoticeKind: 共有履歴の種類,
    historySharedLen: 共有履歴の位置,
    historySharedMax: 共有履歴の上限,
    activeGroupId,
    activeArrowLocationEdit,
    setActiveArrowLocationEdit,
    保存時に出欠を確認する = true,
    鍵を開けた時刻 = 0,
    閉じたますを押した時刻 = 0,
    閲覧でますを押した時刻 = 0,
    横に並べる = false,
    set横に並べる,
    帯を畳む: 畳む覚え = false,
    set帯を畳む,
    帯の取っ手は左 = false,
    set帯の取っ手は左,
    ライブは見るだけ = false,
    履歴の編集 = null,
    履歴の編集を終える,
    sessions: 記録たち = [],
  } = useストアの一部([
    'archers',
    'shotsPerRound',
    'syncStatus',
    'isNetworkOnline',
    'offlineSaveWarning',
    '再ログインの案内',
    'addArcher',
    'addSeparator',
    'setSeparatorTeam',
    'toggleTotalScope',
    '列を動かす',
    '列を並べ替える',
    'addTotalCalculator',
    'undo',
    'redo',
    'historyStack',
    'redoStack',
    'saveSession',
    'setShotsPerRound',
    'viewScale',
    'setViewScale',
    'isLiveActive',
    'isHost',
    'liveSessionName',
    'resetCurrentSession',
    'members',
    'lastResetHandled',
    'historyNoticeAt',
    'historyNoticeKind',
    'historySharedLen',
    'historySharedMax',
    'activeGroupId',
    'activeArrowLocationEdit',
    'setActiveArrowLocationEdit',
    '保存時に出欠を確認する',
    '鍵を開けた時刻',
    '閉じたますを押した時刻',
    '閲覧でますを押した時刻',
    '横に並べる',
    'set横に並べる',
    '帯を畳む',
    'set帯を畳む',
    '帯の取っ手は左',
    'set帯の取っ手は左',
    'ライブは見るだけ',
    '履歴の編集',
    '履歴の編集を終える',
    'sessions',
  ]);
  // 送れていないものが残っている間は、雲の印を青のままにする。真偽が変わったときだけ描き直す
  const 送れていない = useScoreStore(require('./syncRules').送れていないものがあるか);
  const 航路 = 航.useNavigation();
  // ライブ中の帯。主催者は押して配る窓を開けるので、押せる部品にする
  const ライブの帯 = isHost ? TouchableOpacity : View;
  const 倍率 = typeof viewScale === 'number' && !isNaN(viewScale) && viewScale > 0 ? viewScale : 1;
  // 読み込み（isHydrated）を待つのは App.js。読み込むまで画面ごと出さないので、ここでは待たない
  //（ここで return すると、下のフックの数が描画ごとに変わって落ちる）
  // ライブに何台つないでいるか。電波の切れる弓道場で、
  // 相手に届いているかをその場で見るために出す（src/livePresence.js）
  const 接続の文言 = 在.台数の文言(useScoreStore((状態) => 状態.ライブの接続台数));
  // ライブをURLで配る窓。主催者だけが開ける
  const [共有の窓, 共有の窓を出す] = React.useState(false);
  // 共有リンクだけで来ている人。団体の名簿を持っていない
  const 来客 = useScoreStore((状態) => 状態.共有の来客);
  // 部員が 0 人の団体には、記録の前にメンバーの登録をすすめる（2026-12-29 本人）
  const 部員がまだ = use部員がまだ();
  // よその団体のライブに共有リンクで入っているか。保存はさせない
  const よその団体 = useScoreStore((状態) => 状態.よその団体のライブ);
  // 配ったリンクの期限。帯に「あと30分」を出す（期限の帯。数え直しはあちらの中で起きる）
  const ライブの期限 = useScoreStore((状態) => 状態.いまのライブの期限);
  const [人の窓, 人の窓を出す] = React.useState(false);
  const [選んだ射手ID, 選んだ射手IDを置く] = React.useState(null);
  const [選んだ射手の順, 選んだ射手の順を置く] = React.useState(0);
  const [保存の窓, 保存の窓を出す] = React.useState(false);
  // 出欠の窓が閉じきるのを待って保存の窓を出す予約（下の AttendanceCheckModal）
  const 保存の窓の予約 = React.useRef(null);
  React.useEffect(() => () => clearTimeout(保存の窓の予約.current), []);
  const [交代の窓, 交代の窓を出す] = React.useState(false);
  const [知らせ, 知らせを置く] = React.useState(null);
  const [警告を閉じた, 警告を閉じる] = React.useState(false);
  const 扱ったリセット = React.useRef(lastResetHandled); // 開く前の片付けは知らせない
  const 共有履歴を出した = React.useRef(0);
  const 鍵の知らせを出した = React.useRef(0);
  // 使い方の案内が指す先
  const 案内の人ボタン = 案内.useTutorialTarget('記録.人');
  const 案内の記録表 = 案内.useTutorialTarget('記録.表');
  const 案内の射数 = 案内.useTutorialTarget('記録.射数');
  const 案内の拡大 = 案内.useTutorialTarget('記録.拡大');
  const 案内の間隔 = 案内.useTutorialTarget('記録.間隔');
  const 案内の計 = 案内.useTutorialTarget('記録.計');
  const 案内のリセット = 案内.useTutorialTarget('記録.リセット');
  const 案内の画像 = 案内.useTutorialTarget('記録.画像');
  const 案内の取り消し = 案内.useTutorialTarget('記録.取り消し');
  const 案内のライブボタン = 案内.useTutorialTarget('記録.ライブ');
  const 案内の保存ボタン = 案内.useTutorialTarget('記録.保存');
  // ライブ中は全員で1本の共有履歴を使うので、押せるかどうかも
  // 共有の目印で決める。手元の履歴だけで見ると、ライブ中に
  // やり直しが永久に押せないままになる
  const ライブの知らせに任せる = !!(isLiveActive && liveSessionName);
  const 戻せる = ライブの知らせに任せる ? (共有履歴の位置 || 0) > 0 : historyStack.length > 0;
  const 進める = ライブの知らせに任せる
    ? (共有履歴の位置 || 0) < (共有履歴の上限 || 0)
    : redoStack.length > 0;
  const [リセットの窓, リセットの窓を出す] = React.useState(false);
  // 区切りにチーム名を付ける窓（リーグの大学名）。
  // どの区切りを触っているかと、入力中の文字を持つ
  const [チーム名を付ける区切り, setチーム名を付ける区切り] = React.useState(null);
  const [チーム名の下書き, setチーム名の下書き] = React.useState('');
  const [射数を減らす確認, 射数を減らす確認を出す] = React.useState(false);
  const [減らす先の射数, 減らす先の射数を置く] = React.useState(8);
  const [射数の入力窓, 射数の入力窓を出す] = React.useState(false);
  const [射数の下書き, 射数の下書きを置く] = React.useState('');
  // スマホの縦ほどの幅。下の段の「人・間隔・計・画像」に幅を渡す（2027-01-02 本人「案B」）
  const 細い = useWindowDimensions().width < 600;
  const [ライブの選び窓, ライブの選び窓を出す] = React.useState(false);
  const [ライブの種類, ライブの種類を置く] = React.useState(null);
  const [ライブ名の下書き, ライブ名の下書きを置く] = React.useState('');
  const [ライブ名の窓, ライブ名の窓を出す] = React.useState(false);
  const [showAttendance, setShowAttendance] = React.useState(false);
  const [tempAttendance, setTempAttendance] = React.useState(null);
  const [showOCRModal, setShowOCRModal] = React.useState(false);
  // 読んでいる途中で閉じた写真の読み取りが、閉じたあとに届いた（{ 成功, モード }）。帯で知らせ、[見る] で窓を開く。
  // 出しておく長さが過ぎたら、預けた結果を捨てる合図を窓へ送る（2026-11-20 本人「閉じても読み続ける」。× は帯を隠すだけ）。
  // 帯はどの画面にいても出す（店に置き、src/MainNavigator.js が描く。11/28 本人）。［見る］は記録画面へ移って合図で窓を開く
  const 読み取りの帯 = useScoreStore((状態) => 状態.読み取りの帯);
  const 読み取りを捨てる合図 = useScoreStore((状態) => 状態.読み取りを捨てる合図);
  const 読み取りの窓を開く合図 = useScoreStore((状態) => 状態.読み取りの窓を開く合図);
  // ログアウトで記録画面が外れると、預けた結果も消える。帯を消し、そのあとに届いても出さない（次に入った人に、中身の無い
  // 「読み取りが完了しました」を見せない。2026-12-31）
  const 外れた = React.useRef(false);
  const 読み取りの帯を置く = (届いた) => {
    if (!外れた.current) useScoreStore.setState({ 読み取りの帯: 届いた });
  };
  React.useEffect(() => {
    外れた.current = false;
    return () => {
      外れた.current = true;
      if (useScoreStore.getState().読み取りの帯) useScoreStore.setState({ 読み取りの帯: null });
      require('./ocrMatsu').預けた読み取りを置く(false);
    };
  }, []);
  React.useEffect(() => {
    if (!読み取りの帯) return undefined;
    const 時計 = setTimeout(
      () =>
        useScoreStore.setState((前) => ({
          読み取りの帯: null,
          読み取りを捨てる合図: 前.読み取りを捨てる合図 + 1,
        })),
      require('./ocrMatsu').帯を出しておく長さ
    );
    return () => clearTimeout(時計);
  }, [読み取りの帯]);
  // 帯の［見る］（ほかの画面から来たときも）：届いた結果の窓を開く。ほかの画面から来たときは、記録画面に移り終えてから開く
  //（移る途中で開くと、住所の書き替えが窓の「戻る」の履歴とぶつかり、開いた窓がすぐ閉じた。11/28 の E2E）
  const 記録画面にいる = 航.useIsFocused();
  const 窓を開いた合図 = React.useRef(読み取りの窓を開く合図);
  React.useEffect(() => {
    if (読み取りの窓を開く合図 === 窓を開いた合図.current || !記録画面にいる) return undefined;
    窓を開いた合図.current = 読み取りの窓を開く合図;
    読み取りの帯を置く(null);
    setTimeout(() => setShowOCRModal(true), 0);
    return undefined;
  }, [読み取りの窓を開く合図, 記録画面にいる]);
  // 参加のしかたを聞いている最中のライブ名。null なら聞いていない
  const [参加のしかたを聞く, 参加のしかたを聞くを置く] = React.useState(null);
  // アプリ内の確認。{ 文, 実行 } を入れると出る。ブラウザの確認窓は使わない
  const [確認, 確認を置く] = React.useState(null);
  const 閉じた知らせを出した = React.useRef(0);
  const 閲覧の知らせを出した = React.useRef(0);
  const 上の横流し = React.useRef(null);
  const 下の横流し = React.useRef(null);
  // パソコンのマウスの車でも表を横へ流す（縦に流せないときだけ。流せるときは横の棒の上で回したときだけ。src/yokoNagashi.js）
  const 縦の流し = React.useRef(null);
  const 上の横の手 = use横流し({ 写す先: 上の横流し, 縦の流し, 棒あり: true });
  const 下の横の手 = use横流し({ 写す先: 下の横流し, 縦の流し });
  const 横並びの縦 = React.useRef(null);
  const 横並びの横の手 = use横流し({ 縦の流し: 横並びの縦, 棒あり: true });
  // 知らせを消す時計は 1 つだけ。続けて知らせたとき、前の知らせの時計が後の知らせを早く消さないように止めてから掛け直す
  const 知らせの時計 = React.useRef(null);
  const 知らせる = (文) => {
    if (知らせの時計.current) clearTimeout(知らせの時計.current);
    知らせを置く(文);
    知らせの時計.current = setTimeout(() => {
      知らせの時計.current = null;
      知らせを置く(null);
    }, 1500);
  };
  // 出欠の窓・保存の窓を開いているあいだに記録表が空になった（ほかの端末がライブを保存した・リセットした）。
  // 閉じて知らせる。前は窓が残り、そのまま「保存」を押すと 0 人の記録が履歴に入った（12/31）
  const 保存へ進んでいる = 保存の窓 || showAttendance;
  // この端末で保存したときも記録表は空になる。そのときは出さない
  const 自分で保存した = React.useRef(false);
  React.useEffect(() => {
    if (archers.length) {
      自分で保存した.current = false;
      return;
    }
    if (自分で保存した.current || !(保存へ進んでいる || 保存の窓の予約.current)) return;
    clearTimeout(保存の窓の予約.current);
    保存の窓の予約.current = null;
    setShowAttendance(false);
    保存の窓を出す(false);
    知らせる('記録表が空になったので、保存をやめました');
  }, [archers.length, 保存へ進んでいる]);
  // 履歴の記録を記録画面で直しているあいだの戻る（ブラウザ・Android）。黙って前の画面（アプリの外のことも）へ出ず、
  // キャンセルと同じく「変更を破棄しますか」を聞き、破棄なら履歴へ戻る（12/8 本人）。
  // 窓の仕組み（src/backToClose.js）に、閉じない窓として載せる。戻るで呼ばれたあと積み直されるので、聞く窓はその後に出す
  // （先に出すと、聞く窓の履歴の上に積み直しが乗り、次の戻るで聞く窓が閉じずにもう一度聞いた）
  const 履歴の編集をやめて戻る = (保存する) => {
    if (履歴の編集を終える(保存する) === false) return;
    知らせる(保存する ? '履歴の記録に保存しました' : '編集する前の記録表に戻しました');
    航路.navigate('履歴');
  };
  const 編集をやめるか聞く = () => {
    setTimeout(
      () =>
        窓.出す('変更を破棄しますか', '変えたところは履歴に残りません。', [
          { text: '続ける', style: 'cancel' },
          { text: '変更を破棄', style: 'destructive', onPress: () => 履歴の編集をやめて戻る(false) },
        ]),
      350
    );
  };
  // 載せるのは記録タブへ移り終えてから。移る途中（react-navigation が history.go で記録タブの履歴へ戻る）に積むと、その戻りで消えた
  const 編集中で記録画面 = !!履歴の編集 && 記録画面にいる;
  const [編集の戻りを受ける, 編集の戻りを受けるを置く] = React.useState(false);
  React.useEffect(() => {
    if (!編集中で記録画面) {
      編集の戻りを受けるを置く(false);
      return undefined;
    }
    // もう窓（計の見せ方など）が開いていたら、閉じるまで待つ。その上に載せると、戻るで窓が閉じずに「変更を破棄しますか」を
    // 聞いた（2027-01-02。移ってすぐ窓を開いたとき）
    let 時計 = null;
    const 受け始める = () => {
      if (require('./backToClose').窓が重なっているか()) 時計 = setTimeout(受け始める, 300);
      else 編集の戻りを受けるを置く(true);
    };
    時計 = setTimeout(受け始める, 800);
    return () => clearTimeout(時計);
  }, [編集中で記録画面]);
  戻るで閉じる(
    編集中で記録画面 && 編集の戻りを受ける,
    編集中で記録画面 ? 編集をやめるか聞く : undefined,
    true
  );
  React.useEffect(
    () => () => {
      if (知らせの時計.current) clearTimeout(知らせの時計.current);
    },
    []
  );
  // 計の列を押して見せ方が変わったら、何に変わったかを帯で知らせる（開いたときの値では出さない）
  const 計の見せ方 = useScoreStore((状態) => 状態.計の見せ方);
  const 前の計の見せ方 = React.useRef(計の見せ方);
  React.useEffect(() => {
    if (前の計の見せ方.current === 計の見せ方) return;
    前の計の見せ方.current = 計の見せ方;
    const 名 = 見せ方の名[Number(計の見せ方) || 0];
    知らせる(`計を「${名}」で表示します`);
  }, [計の見せ方]);
  React.useEffect(() => {
    // 同期の失敗はいつも知らせる。切り替えで消せるようにしていたころは、
    // 切っていることを忘れたまま何日も同期できていない状態になり得た。
    // しかも切り替えは保存されておらず、開き直すと勝手に戻っていた
    if (syncStatus === '同期エラー') 知らせを置く('同期エラー: クラウドとの同期に失敗しました');
  }, [syncStatus]);
  React.useEffect(() => {
    // 片付けた端末の時計の時刻なので、前後では比べない（src/storeLive.js の リセットを受ける）
    if (lastResetHandled > 0 && 扱ったリセット.current !== lastResetHandled) {
      const 自分のリセット = lastResetHandled === useScoreStore.getState().lastPushedTimestamp;
      扱ったリセット.current = lastResetHandled;
      if (!自分のリセット) {
        知らせる('リセットしました。');
        ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
      }
    }
  }, [lastResetHandled]);
  // 誰かがライブ中に取り消し／やり直しをしたら短く知らせる。
  // 盤面が突然戻るので、理由が分かったほうが親切（リセットと同じ考え方）
  React.useEffect(() => {
    if (共有履歴の知らせ > 0 && 共有履歴を出した.current < 共有履歴の知らせ) {
      共有履歴を出した.current = 共有履歴の知らせ;
      知らせる(`${共有履歴の種類 || '取り消し'}されました。`);
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
    }
  }, [共有履歴の知らせ, 共有履歴の種類]);
  // 長押しでますを開けたら短く知らせる。
  // 灰色が戻るだけでは、押さえが届いたのか分かりにくい
  React.useEffect(() => {
    if (鍵を開けた時刻 > 0 && 鍵の知らせを出した.current < 鍵を開けた時刻) {
      鍵の知らせを出した.current = 鍵を開けた時刻;
      知らせる('このマスのロックを解除しました');
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success);
    }
  }, [鍵を開けた時刻]);
  // 閉じたますを押されたら、開け方を知らせる。
  // 黙って何も起きないと、壊れたと思って何度も押すことになる
  React.useEffect(() => {
    if (閉じたますを押した時刻 > 0 && 閉じた知らせを出した.current < 閉じたますを押した時刻) {
      閉じた知らせを出した.current = 閉じたますを押した時刻;
      知らせる(
        useScoreStore.getState().閉じたのは立の鍵
          ? 'この立ちはロックされています。赤い鍵で解除できます'
          : 'このマスはロックされています。長押しで解除できます'
      );
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
    }
  }, [閉じたますを押した時刻]);
  // 閲覧用でますを押されたら、閲覧用だと知らせる。
  // 黙って何も起きないと、届いていないのか壊れたのか分からない
  React.useEffect(() => {
    if (閲覧でますを押した時刻 > 0 && 閲覧の知らせを出した.current < 閲覧でますを押した時刻) {
      閲覧の知らせを出した.current = 閲覧でますを押した時刻;
      閲覧中に押された();
    }
  }, [閲覧でますを押した時刻]);
  React.useEffect(() => {
    useScoreStore.getState().loadData();
  }, []);
  // アプリを閉じて戻ったとき、続けていたライブへ戻る（ライブが終わっていれば
  // 記録表を片付ける）。開いた直後は合言葉や Realtime Database がまだ用意できて
  // いないことがあるので、少し置いてもう一度だけ試す。画面が前に出たとき・圏外から戻ったときにも見る
  const つながっている = useScoreStore((状態) => 状態.isNetworkOnline);
  React.useEffect(() => {
    let 止めた = false;
    const 試す = () => {
      if (止めた) return;
      const 店 = useScoreStore.getState();
      if (店.isLiveActive || !店.ライブの続き || typeof 店.ライブに戻る !== 'function') return;
      Promise.resolve(店.ライブに戻る()).catch(() => {});
    };
    試す();
    const 後で = setTimeout(試す, 4000);
    const もっと後で = setTimeout(試す, 15000);
    const 見張り = AppState.addEventListener('change', (状態) => {
      if (状態 === 'active') 試す();
    });
    return () => {
      止めた = true;
      clearTimeout(後で);
      clearTimeout(もっと後で);
      if (見張り && 見張り.remove) 見張り.remove();
    };
  }, [つながっている]);
  React.useEffect(() => {
    let 止める;
    if (ライブ名の窓 && ライブの種類 === 'join') {
      useScoreStore.getState().fetchActiveLiveSessions();
      止める = useScoreStore.getState().listenToLiveSessions();
    }
    return () => {
      if (止める) 止める();
    };
  }, [ライブ名の窓, ライブの種類]);
  // 上下の帯を畳んでいるか。記録表を広く使いたいときに畳む。
  // 画面を移る帯（記録/履歴/…）はここでは隠さない（移動できなくなるため）。
  // 案内の最中は畳まない。案内が指す先は全部この帯の中にあり、
  // 畳んだままだと指せないうえ、押す操作そのものができない
  // フックは必ず呼ぶ。&& の右に置くと、畳む・戻すでフックの数が変わり、
  // React が描き直しに失敗して取っ手ごと消える（実際に消えていた）
  const 案内中 = 案内.use案内中();
  const 帯を畳む = 畳む覚え && !案内中;
  const 役で付けられない = useScoreStore((状態) => 役の決まり.役で付けられないか(状態));
  // 進級（学年を上げる）は、メンバーと団体の設定の両方を変える。団体の口座と、両方を持つ役（運営）だけ
  const 進級できる = useScoreStore(
    (状態) => 役の決まり.できるか(状態, 'メンバーを管理する') && 役の決まり.できるか(状態, '団体の設定')
  );
  // 閲覧用のときは何も変えず、そのことだけ短く知らせる。
  // 押しても無反応だと、壊れたのか決まりなのか分からない
  const 閲覧中に押された = () => {
    知らせる(役で付けられない ? 'いまの役では記録を付けられません' : '閲覧用で参加しています');
    ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
  };
  // ライブに入る。ポップアップから呼ぶので、画面の上のほうに置く
  const ライブに入る = async (名, 見るだけ) => {
    ライブ名の窓を出す(false);
    if ((await useScoreStore.getState().ライブに加わる(名, 見るだけ)) === '止めている') {
      知らせる('ライブ記録は、いま止めています');
      return;
    }
    知らせる(見るだけ ? '閲覧用で参加しています...' : '記録用で参加しています...');
    ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success);
  };
  // 閲覧用で入っているあいだは、鍵ボタンなども触れないようにする。
  // 役で記録を付けられない人（見るだけの役。src/yaku.js・2026-11-19）も同じ
  const 見るだけ中 = !!(isLiveActive && ライブは見るだけ) || 役で付けられない;
  const 掲載の札を出す = useScoreStore((状態) => 状態.掲載の札);
  // 「紹介に載せてよいか」をあとで・✕ にした団体には、次にアプリを開いたときにまた聞く（保存は待たない）。
  // 開いてすぐは画面の準備やログインの復元があるので、少し置いてから（出すかは店が決める）
  const 役割 = useScoreStore((状態) => 状態.activeRole);
  const 札を止める = React.useRef(false);
  // 見るだけの人は盤面を戻せない（店が黙って止める）。押せる見た目にしない（2027-01-02）
  const 戻してよい = 戻せる && !見るだけ中;
  const 進めてよい = 進める && !見るだけ中;
  札を止める.current = 案内中 || 見るだけ中;
  React.useEffect(() => {
    if (役割 !== 'group') return undefined;
    const 時計 = setTimeout(() => {
      useScoreStore
        .getState()
        .掲載の札を開いた時に確かめる({ 止める: 札を止める.current })
        .catch(() => {});
    }, 3000);
    return () => clearTimeout(時計);
  }, [役割, activeGroupId]);
  // 年度の始まりの進級（src/PromotionModal.js）。団体ログインで、案内・閲覧・ライブ・紹介の札と重ならないときに窓を出す。
  // 「あとで」で閉じたら、進級するまで上に帯を出し続ける
  const 進級待ち = useScoreStore((状態) => 状態.進級待ちの年);
  const 進級の窓を閉じた = useScoreStore((状態) => 状態.進級の窓を閉じた);
  // 学年のある人が 1 人もいない団体（全員がその他）では、上げる人がいないので窓も帯も出さない
  const 団体の種類 = useScoreStore((状態) => 状態.groupType);
  // 区分（写真の読み取りの人の選択を、学年の無い団体では区分ごとの組にする）
  const 区分たち = useScoreStore((状態) => 状態.divisions);
  // 写真の読み取りの人の選択に、卒業生も出す
  const 卒業生たち = useScoreStore((状態) => 状態.alumni);
  const 進級する人がいる = React.useMemo(() => 学年の組(members).length > 0, [members, 団体の種類]);
  const 進級の窓を出す =
    進級できる &&
    !!進級待ち &&
    進級する人がいる &&
    !進級の窓を閉じた &&
    !案内中 &&
    !見るだけ中 &&
    !isLiveActive &&
    !掲載の札を出す;
  // 人の窓で触っている列（並びの中の位置も）。窓の中のいくつもの所で使う
  const 並んだ列 = (Array.isArray(archers) ? archers : []).filter((射手) => !!射手);
  const 選んだ列の順 = 並んだ列.findIndex((射手) => 射手.id === 選んだ射手ID);
  const 選んだ列 = 選んだ列の順 >= 0 ? 並んだ列[選んだ列の順] : null;
  // 窓（人・途中交代・矢所）を開いているあいだに、ライブのほかの端末がその列を消したら、閉じて知らせる。
  // 前は窓だけが残り、名前を選んでも的を押しても何も起きなかった（12/31）
  const 触っている列が消えた =
    ((人の窓 || 交代の窓) && !!選んだ射手ID && !選んだ列) ||
    (!!activeArrowLocationEdit && !並んだ列.some((射手) => 射手.id === activeArrowLocationEdit.archerId));
  React.useEffect(() => {
    if (!触っている列が消えた) return;
    人の窓を出す(false);
    交代の窓を出す(false);
    useScoreStore.getState().setActiveArrowLocationEdit(null);
    知らせる('この列は削除されました');
  }, [触っている列が消えた]);
  const 人を選ぶ = (射手ID, _, 順) => {
    // 閲覧用のときは人の選択も開かない。開いても名前も交代も削除も
    // 止めてあるので、開くだけ無駄に迷わせる
    if (見るだけ中) {
      閲覧中に押された();
      return;
    }
    // 共有リンクで来た人は団体の名簿を持っていない。開いても空の一覧が
    // 出るだけなので、開かずに理由を伝える
    if (来客) {
      知らせる('共有リンクでは名前を選べません');
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
      return;
    }
    ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
    if (archers.find((射手) => 射手.id === 射手ID)) {
      選んだ射手IDを置く(射手ID);
      選んだ射手の順を置く(順);
      人の窓を出す(true);
    }
  };
  // ── 立ち順を指で動かす（長押しで掴んで、滑らせて、離す）───────────
  //
  // 表は横に流れるので、掴む前は今までどおりスクロールできるようにする。
  // 掴んでいる間だけスクロールを止め、そのあいだの横の動きを並べ替えに使う。
  // 掴まないまま指を滑らせると、表が動くのか列が動くのか分からなくなる。
  const [掴んだ列, set掴んだ列] = React.useState(null);
  const [落とす先, set落とす先] = React.useState(null);
  // 指の横の位置（名前の行の中での座標）。運ぶ札をここに置く
  const [指の横, set指の横] = React.useState(null);
  const [射数の窓, 射数の窓を出す] = React.useState(false);
  // 拡大率の選択が出ているか（Excel の倍率と同じ考え方）
  const [拡大選択中, 拡大を選ぶ] = React.useState(false);
  // 拡大率の下限・上限。バーも一覧もこの幅で動かす
  const 拡大の下 = 0.25;
  const 拡大の上 = 2;
  const 射数の窓を閉じる = () => 射数の窓を出す(false);
  const 射数を変える = (本数) => {
    if (
      本数 < shotsPerRound &&
      archers.some(
        (射手) => 射手 && Array.isArray(射手.marks) && 射手.marks.slice(本数).some((印) => 印 !== '')
      )
    ) {
      減らす先の射数を置く(本数);
      射数を減らす確認を出す(true);
    } else {
      setShotsPerRound(本数);
      ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
    }
  };
  const 入力した射数で決める = () => {
    const 本数 = parseInt(射数の下書き, 10);
    if (!isNaN(本数) && 本数 >= 1 && 本数 <= 500) {
      射数の入力窓を出す(false);
      射数を変える(本数);
    } else {
      知らせる('1〜500までの数字を入力してください');
    }
  };
  const ライブを始める窓へ = (種類) => {
    ライブの選び窓を出す(false);
    ライブの種類を置く(種類);
    ライブ名の下書きを置く('');
    setTimeout(() => {
      ライブ名の窓を出す(true);
    }, 100);
  };
  // ── 帯を畳む取っ手を、指で左上・右上へ動かす仕掛け ───────────────
  //
  // AI チャットの丸いボタンと同じ考え方。取っ手を横へ引いて離すと、近いほうの
  // 上の角に吸い付く。下の角には行かせない（記録表の下は操作の帯で、そこに
  // 重なると邪魔になる）。押すだけなら、これまでどおり畳む・開く。
  //
  // 動かす最中は Animated で横にずらし、離したら側を決めて店に残す。
  // 側が変わったときは、置き場（left か right か）が変わるぶんを差し引いて
  // 見た目の位置を保ってから 0 へ戻す（いきなり反対側へ飛ばない）
  const 取っ手のずれ = React.useRef(new Animated.Value(0)).current;
  const 取っ手の区画の幅 = React.useRef(0);
  const 取っ手は左のref = React.useRef(!!帯の取っ手は左);
  const 取っ手を引いた = React.useRef(false);
  const 取っ手の手 = React.useRef(null);
  取っ手は左のref.current = !!帯の取っ手は左;
  if (!取っ手の手.current)
    取っ手の手.current = PanResponder.create({
      // 触れた時点で先取りして責任を持つ。動き始めてから取りにいく作りだと、
      // Web では指（マウス）が取っ手の外へ出た後の move は取っ手の枝に届かず、
      // 速く引くと一度も掴めない（react-native-web は責任者と的の共通の親までしか聞かない）。
      // 押すだけなら、中の Pressable の onPress が click で受ける（責任とは別の道）
      onStartShouldSetPanResponderCapture: () => true,
      onStartShouldSetPanResponder: () => true,
      // Web では引いている最中に字の選択が始まると、選択の合図で責任を取り上げられて
      // 取っ手が止まる（react-native-web の responder は selectionchange で終わらせる）。
      // 取り上げは断り、始まってしまった選択はその場で解く
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, 動き) => {
        if (!取っ手を引いた.current) {
          if (!(Math.abs(動き.dx) > 6 && Math.abs(動き.dx) > Math.abs(動き.dy))) return;
          取っ手を引いた.current = true;
        }
        取っ手のずれ.setValue(動き.dx);
        if (IS_WEB && typeof window !== 'undefined' && window.getSelection) {
          try {
            const 選択 = window.getSelection();
            if (選択 && !選択.isCollapsed) 選択.removeAllRanges();
          } catch {
            /* 解けなくても引く動きは続く */
          }
        }
      },
      onPanResponderRelease: (_e, 動き) => {
        // 引いていなければ押しただけ。畳む・開くは Pressable の onPress（click）に任せる
        if (!取っ手を引いた.current) return;
        const 幅 = 取っ手の区画の幅.current || 0;
        const 左だった = 取っ手は左のref.current;
        // 取っ手の左端の座標（8 は余白、36 は取っ手の幅）
        const 元の左端 = 左だった ? 8 : Math.max(8, 幅 - 8 - 36);
        const いまの中心 = 元の左端 + 18 + 動き.dx;
        const 左へ = 幅 > 0 ? いまの中心 < 幅 / 2 : 左だった;
        if (左へ !== 左だった) {
          const 新しい左端 = 左へ ? 8 : Math.max(8, 幅 - 8 - 36);
          取っ手のずれ.setValue(元の左端 + 動き.dx - 新しい左端);
          if (set帯の取っ手は左) set帯の取っ手は左(左へ);
          ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
        }
        Animated.spring(取っ手のずれ, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start();
        // 引き終わりの直後に来る click で畳まないよう、印は一拍おいて下ろす
        setTimeout(() => {
          取っ手を引いた.current = false;
        }, 0);
      },
      onPanResponderTerminate: () => {
        Animated.spring(取っ手のずれ, { toValue: 0, useNativeDriver: false }).start();
        setTimeout(() => {
          取っ手を引いた.current = false;
        }, 0);
      },
    });
  // ── 立ち順を指で動かす仕掛け ────────────────────────────────
  //
  // 名前の欄を長押しすると、その列を掴む。掴んでいる間だけ表のスクロールを
  // 止め、指の下にある列を「落とす先」として光らせる。指を離した所へ入れる。
  // 動かすのは離したとき1回だけなので、取り消し1回で元に戻る。
  //
  // PanResponder は作り直さない（作り直すと掴んでいる最中に取り落とす）。
  // そのぶん中で使う値が古くなるので、毎回の描画で「手」を入れ替える。
  const 名の欄のnode = React.useRef({});
  const 掴んだ列のref = React.useRef(null);
  const 落とす先のref = React.useRef(null);
  const 動かし始めた = React.useRef(false);
  const 測る手 = React.useRef(null);
  const 離す手 = React.useRef(null);
  const 並べ替えの手 = React.useRef(null);
  const 名の行のnode = React.useRef(null);
  // いま画面に描く並び。掴んでいる間は「離したらこうなる」並びを先に見せる。
  // 指の下の列と入れ替えて描くので、出来上がりを見てから離せる。
  // 掴んだ列は抜けた跡として薄く残し、指には別の札（下の 運ぶ札）が付いてくる
  const 見えている並び = (() => {
    const 一覧 = (Array.isArray(archers) ? archers : []).filter((射手) => !!射手);
    if (!掴んだ列 || 落とす先 === null) return 一覧;
    const いま = 一覧.findIndex((列) => 列.id === 掴んだ列);
    if (いま < 0 || いま === 落とす先) return 一覧;
    const 写し = [...一覧];
    写し.splice(落とす先, 0, 写し.splice(いま, 1)[0]);
    return 写し;
  })();
  // 列ごとの見立て（チームの色・鍵が効くか・射位・計の数）。列に一覧をまるごと渡すと
  // ○× を 1 つ入れるたびに全部の列が描き直るので、数字と文字に直して渡す（retsuNoMitate）
  const 列の見立て = React.useMemo(
    () => 列の見立てを作る(見えている並び, shotsPerRound, members),
    [見えている並び, shotsPerRound, members]
  );
  // 指のいる場所（ページの座標）から、その下にある列の番号を出す。
  // 縦に並べているときは横の位置で、横に並べているときは縦の位置で決める
  //（縦の表は列が横に並び、横の表は上から下へ積まれるため）。
  // 端からはみ出したときは、いちばん近い端の列にする。
  // 測るのは「いま描いている並び」。掴んだ列は指の下にあるので、
  // そのまま同じ番号が返り、行ったり来たりしない
  測る手.current = (指の位置) => {
    const 一覧 = 見えている並び;
    const 箱 = [];
    for (let 番 = 0; 番 < 一覧.length; 番++) {
      const node = 名の欄のnode.current[一覧[番].id];
      if (!node || typeof node.getBoundingClientRect !== 'function') continue;
      const 枠 = node.getBoundingClientRect();
      const ずれ = typeof window === 'undefined' ? 0 : (横に並べる ? window.scrollY : window.scrollX) || 0;
      箱.push({
        i: 番,
        頭: (横に並べる ? 枠.top : 枠.left) + ずれ,
        尻: (横に並べる ? 枠.bottom : 枠.right) + ずれ,
      });
    }
    if (!箱.length) return null;
    for (const 枠 of 箱) if (指の位置 >= 枠.頭 && 指の位置 <= 枠.尻) return 枠.i;
    const 手前 = 箱.reduce((甲, 乙) => (甲.頭 < 乙.頭 ? 甲 : 乙));
    const 奥 = 箱.reduce((甲, 乙) => (甲.尻 > 乙.尻 ? 甲 : 乙));
    if (指の位置 < 手前.頭) return 手前.i;
    if (指の位置 > 奥.尻) return 奥.i;
    return null;
  };
  // 指の動きを直に受ける（横に並べたとき用）。
  // 掴んでいないときは何もしないので、ふつうの押す・流すの邪魔をしない
  const 指が動いた = (合図) => {
    if (!掴んだ列のref.current) return;
    const 出来事 = 合図 && 合図.nativeEvent ? 合図.nativeEvent : 合図;
    if (!出来事) return;
    const 触れた指 =
      (出来事.touches && 出来事.touches[0]) || (出来事.changedTouches && 出来事.changedTouches[0]) || null;
    const 縦位置 = 出来事.pageY != null ? 出来事.pageY : 触れた指 ? 触れた指.pageY : null;
    if (縦位置 == null) return;
    動かし始めた.current = true;
    const 行 = 名の行のnode.current;
    if (行 && typeof 行.getBoundingClientRect === 'function') {
      const 枠 = 行.getBoundingClientRect();
      const ずれ = typeof window !== 'undefined' && window.scrollY ? window.scrollY : 0;
      set指の横(縦位置 - (枠.top + ずれ));
    }
    const 番 = 測る手.current ? 測る手.current(縦位置) : null;
    if (番 !== null && 番 !== 落とす先のref.current) {
      落とす先のref.current = 番;
      set落とす先(番);
    }
  };
  const 指を離した = () => {
    if (!掴んだ列のref.current) return;
    if (離す手.current) 離す手.current();
  };
  // 掴む／掴みを解く。縦でも横でも同じものを使う
  const 掴む = (id) => {
    if (見るだけ中) {
      閲覧中に押された();
      return;
    }
    掴んだ列のref.current = id;
    落とす先のref.current = null;
    動かし始めた.current = false;
    set掴んだ列(id);
    set落とす先(null);
    知らせる('動かす先へ指をすべらせて、離してください');
    ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
  };
  // 掴んだだけで動かさずに離したときは、掴みを解く。
  // 動かし始めていれば PanResponder が受け持つので触らない
  const 掴みを見直す = () => {
    setTimeout(() => {
      if (!動かし始めた.current && 掴んだ列のref.current) 掴むのをやめる();
    }, 60);
  };
  const 掴むのをやめる = () => {
    掴んだ列のref.current = null;
    落とす先のref.current = null;
    動かし始めた.current = false;
    set掴んだ列(null);
    set落とす先(null);
    set指の横(null);
  };
  離す手.current = () => {
    const id = 掴んだ列のref.current;
    const 先 = 落とす先のref.current;
    掴むのをやめる();
    if (!id || 先 === null) return;
    // 画面にはもう「離したらこうなる」並びが出ている。その並びのとおりに
    // 決めるだけなので、指していた番号をそのまま渡す
    const 元の一覧 = (Array.isArray(archers) ? archers : []).filter((射手) => !!射手);
    const いま = 元の一覧.findIndex((列) => 列.id === id);
    if (いま < 0 || いま === 先) return;
    列を並べ替える(id, 先);
    知らせる('立ち順を変えました');
    ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
  };
  // 表の外で指を離しても、掴みを解く。
  //
  // 横に並べたときは、指の動きを名前の行が直に受けている。行の外まで
  // 動かして離すと、その行の「離した」が来ないまま掴んだ状態が残り、
  // 押していない指に札が付いてくる（2026-09-09 に踏んだ）。
  // 窓ごと受け止めれば、どこで離しても必ず終わる。
  React.useEffect(() => {
    if (!掴んだ列 || !IS_WEB || typeof window === 'undefined') return;
    const 終わる = () => 離す手.current && 離す手.current();
    window.addEventListener('mouseup', 終わる);
    window.addEventListener('touchend', 終わる);
    window.addEventListener('touchcancel', 終わる);
    return () => {
      window.removeEventListener('mouseup', 終わる);
      window.removeEventListener('touchend', 終わる);
      window.removeEventListener('touchcancel', 終わる);
    };
  }, [掴んだ列]);
  // 並べ替えの手は作り直さないので、縦横は毎回の描画で入れ替える箱から読む（作った時の値のままだと、
  // 縦横を切り替えたあと指の縦横を取り違える）
  const 横に並べるのref = React.useRef(横に並べる);
  横に並べるのref.current = 横に並べる;
  if (!並べ替えの手.current)
    並べ替えの手.current = PanResponder.create({
      // 掴んでいないときは何も奪わない。ふつうのスクロールと押すが効く
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: () => !!掴んだ列のref.current,
      // 掴んでいる間は、子（ますや名前のボタン）や外の流れより先に受け取る。
      // 先取りしないと、横に並べたときに指の動きが流れ側へ持っていかれて、
      // 掴めているのに動かせない（実際そうなった）
      onStartShouldSetPanResponderCapture: () => !!掴んだ列のref.current,
      onMoveShouldSetPanResponderCapture: () => !!掴んだ列のref.current,
      onPanResponderGrant: () => {
        動かし始めた.current = true;
      },
      onPanResponderMove: (_e, 動き) => {
        // 札を指に付いてこさせる。名前の並びの端からの座標に直して置く
        const 横 = 横に並べるのref.current;
        const 行 = 名の行のnode.current;
        if (行 && typeof 行.getBoundingClientRect === 'function') {
          const 枠 = 行.getBoundingClientRect();
          const ずれ = typeof window === 'undefined' ? 0 : (横 ? window.scrollY : window.scrollX) || 0;
          set指の横((横 ? 動き.moveY : 動き.moveX) - ((横 ? 枠.top : 枠.left) + ずれ));
        }
        const 番 = 測る手.current ? 測る手.current(横 ? 動き.moveY : 動き.moveX) : null;
        if (番 !== null && 番 !== 落とす先のref.current) {
          落とす先のref.current = 番;
          set落とす先(番);
        }
      },
      onPanResponderRelease: () => 離す手.current && 離す手.current(),
      onPanResponderTerminate: () => 掴むのをやめる(),
    });
  // ── 横に並べた記録表 ──
  // 縦の表は「射数が縦、名前は下、右から左」。横はそれを90度まわして
  // 「名前が左、射数が右へ、上から下へ」にする。○×のますも、鍵も、
  // 途中交代も同じ部品をそのまま使う（並べ方だけを変える）。
  // 左の名前だけは動かさず、○×の側だけ横に流す
  const 名前の幅 = 100 * 倍率;
  const 行の高さ = (射手) =>
    (射手 && 射手.isSeparator ? UIConfig.separatorWidth : UIConfig.cellHeight) * 倍率;
  // 案内が指す先。まだ名前の入っていない人を選ぶ（縦の足元・横の名前の欄で同じものを使う）
  const 案内が指す順 = () => {
    const 一覧 = (Array.isArray(archers) ? archers : []).filter((射手) => !!射手);
    const 指す = 一覧.findIndex((射手) => 射手 && !射手.name && !射手.isSeparator && !射手.isTotalCalculator);
    return 指す < 0 ? 0 : 指す;
  };
  const 横の名前セル = (射手, 順) => (
    <View
      key={typeof 射手.id === 'string' ? `名-${射手.id}` : `名-${順}`}
      ref={(node) => {
        // 指の下にどの列が居るかを測るために、節を覚えておく。
        // 縦と同じ入れ物を使う（並べ方が変わっても測り方は同じ）
        if (node) 名の欄のnode.current[射手.id] = node;
        else delete 名の欄のnode.current[射手.id];
        if (順 === 案内が指す順()) 案内.setTutorialTargetNode('記録.射手選択', node);
      }}
      testID={
        '名の欄-' + (射手.isSeparator ? '区切り' : 射手.isTotalCalculator ? '合計' : '射手') + '-' + 射手.id
      }
      style={{
        width: 名前の幅,
        height: 行の高さ(射手),
        backgroundColor: 射手.isTotalCalculator ? 'rgba(0,122,255,0.05)' : 基本色.地,
        borderBottomWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 1,
        borderBottomColor: 基本色.黒,
        borderTopWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 0,
        borderTopColor: 基本色.黒,
        borderRightWidth: 1.5,
        borderRightColor: 基本色.黒,
        // 余白も表示の大きさに合わせる（25% で中身が隣の行へはみ出した）
        paddingHorizontal: 4 * 倍率,
        justifyContent: 'center',
        alignItems: 'center',
        // チームの色。縦では名前の上に細い帯で出しているので、横では
        // 名前の左に出す（並べ方を変えても、どのチームかは分かるように）
        ...(列の見立て[順].チームの色
          ? { borderLeftWidth: 3 * 倍率, borderLeftColor: 列の見立て[順].チームの色 }
          : null),
        // 掴んでいる列は、抜けた跡として薄く残す（縦と同じ）
        ...(掴んだ列 === 射手.id ? { opacity: 0.35, backgroundColor: 'rgba(0,122,255,0.10)' } : null),
      }}
    >
      {射手.isSeparator ? (
        <TouchableOpacity
          style={{ alignItems: 'center', width: '100%', height: '100%', justifyContent: 'center' }}
          // 縦の表と同じにする。押すと窓が開き、そこでチーム名を付けたり
          // 消したりできる。横だけ「押す＝そのまま消す」のままだと、
          // 向きを変えただけで振る舞いが変わって驚く
          aria-label={名の欄の読み(射手, 列の見立て[順].射位の番, 列の見立て[順].人数)}
          onPress={() => 人を選ぶ(射手.id, 射手.name, 順)}
          onLongPress={() => 掴む(射手.id)}
          onPressOut={() => 掴みを見直す()}
          delayLongPress={400}
          disabled={見るだけ中}
        >
          {組.区切りのチーム名(射手) ? (
            <Text
              style={{
                fontSize: 11 * 倍率,
                fontWeight: '700',
                textAlign: 'center',
                color: 組.チームの色(組.区切りのチーム名(射手)) || 基本色.灰,
              }}
              numberOfLines={2}
            >
              {組.区切りのチーム名(射手)}
            </Text>
          ) : (
            <Icons.Ionicons name="ellipsis-horizontal" size={20 * 倍率} color={基本色.灰} />
          )}
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={{ alignItems: 'center', width: '100%', height: '100%', justifyContent: 'center' }}
          aria-label={名の欄の読み(射手, 列の見立て[順].射位の番, 列の見立て[順].人数)}
          onPress={() => 人を選ぶ(射手.id, 射手.name, 順)}
          onLongPress={() => 掴む(射手.id)}
          onPressOut={() => 掴みを見直す()}
          delayLongPress={400}
        >
          <Text
            style={[styles.footerName, { color: 射手.name ? 基本色.黒 : 基本色.灰, fontSize: 13 * 倍率 }]}
            numberOfLines={1}
          >
            {/* 手前の計もまとめる合計は「総計」。ふつうの「計」と */
            /* 見分けが付かないと、どこまでの合計か分からない */}
            {射手.isTotalCalculator
              ? 射手.またぐ合計
                ? '総計'
                : '合計'
              : 射手.name
                ? formatMemberName(射手.name, members)
                : '選択'}
          </Text>
          {射手.isGuest || (!射手.isTotalCalculator && 射手.name !== '') ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 * 倍率, marginTop: 1 * 倍率 }}>
              {射手.isGuest ? (
                <Text style={[styles.guestLabel, { fontSize: 9 * 倍率 }]}>(ゲスト)</Text>
              ) : null}
              {!射手.isTotalCalculator && 射手.name !== '' ? (
                <View
                  style={{
                    paddingHorizontal: 4 * 倍率,
                    paddingVertical: 1 * 倍率,
                    borderRadius: 10 * 倍率,
                    backgroundColor:
                      射手.isGuest ||
                      !射手.gender ||
                      射手.gender === '未設定' ||
                      !['男子', '女子'].includes(射手.gender)
                        ? 基本色.灰
                        : 射手.gender === '男子'
                          ? 基本色.青
                          : 基本色.桃,
                  }}
                >
                  <Icons.Ionicons name="person" size={9 * 倍率} color={基本色.白} />
                </View>
              ) : null}
            </View>
          ) : null}
        </TouchableOpacity>
      )}
    </View>
  );
  const 横の表 = () => {
    // 掴んでいる間は「離したらこうなる」並びを先に描く（縦と同じ）
    const 一覧 = 見えている並び;
    return (
      <ScrollView
        ref={横並びの縦}
        showsVerticalScrollIndicator={false}
        bounces={false}
        // 掴んでいる間は流さない。流すと、表が動くのか列が動くのか
        // 分からなくなる
        scrollEnabled={!掴んだ列}
        style={{ flexGrow: 0 }}
      >
        <View style={{ flexDirection: 'row', minWidth: '100%' }}>
          <View
            style={{ backgroundColor: 基本色.地, zIndex: 10 }}
            // 掴んでいる間だけ、縦の動きを並べ替えに使う。
            //
            // 横では PanResponder が指の動きを受け取れなかった（掴めるのに
            // 動かせない）。縦のときは横の動きなので取り合いにならないが、
            // 横のときは縦の動きで、外側の流れと競合するらしい。
            // ここは指の動きを直に見る（矢所の窓と同じやり方）
            onTouchMove={(出来事) => 指が動いた(出来事)}
            onTouchEnd={() => 指を離した()}
            onTouchCancel={() => 掴むのをやめる()}
            onMouseMove={(出来事) => 指が動いた(出来事)}
            onMouseUp={() => 指を離した()}
            ref={(node) => {
              名の行のnode.current = node;
            }}
          >
            {/* 運ぶ札。縦と同じものを、上下の座標に置き換えて出す */}
            {運ぶ札()}
            <View
              style={{
                width: 名前の幅,
                height: UIConfig.cellHeight * 倍率,
                justifyContent: 'center',
                alignItems: 'center',
                backgroundColor: 基本色.地,
                borderTopWidth: 1.5,
                borderTopColor: 基本色.黒,
                // 見出しと本体の区切り。射数の見出しの線（3px）と太さをそろえる
                borderBottomWidth: 3,
                borderBottomColor: 基本色.黒,
                borderRightWidth: 1.5,
                borderRightColor: 基本色.黒,
              }}
            >
              <Text style={{ fontSize: 13 * 倍率, fontWeight: 'bold', color: 基本色.文字_二 }}>名</Text>
            </View>
            {一覧.map((射手, 順) => 横の名前セル(射手, 順))}
          </View>
          <ScrollView
            ref={横並びの横の手}
            horizontal
            showsHorizontalScrollIndicator
            style={{ flexGrow: 0, flexShrink: 1 }}
          >
            <View style={{ flexDirection: 'column' }}>
              <LabelColumn shots={shotsPerRound} 横並び 内訳の枠={列の見立て[0]?.内訳の枠} />
              {一覧.map((射手, 順) => (
                <ArcherColumnView
                  key={typeof 射手.id === 'string' ? 射手.id : `行-${順}`}
                  archer={射手}
                  shots={shotsPerRound}
                  {...列の見立て[順]}
                  横並び
                  isReadOnly={見るだけ中}
                />
              ))}
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    );
  };
  /**
   * 運ぶ札。掴んだ列の名前が指に付いてくる。
   *
   * 表そのものは「離したらこうなる」並びで描いてあるので、
   * 札＝いま持っているもの、表＝置いたあとの姿、になる。
   * 縦は列が横に並ぶので左の座標に、横は上下に積むので上の座標に置く。
   * 中身は同じなので、2か所に書き写さずここ1つにする。
   */
  const 運ぶ札 = () => {
    if (!掴んだ列 || 指の横 === null) return null;
    const 持ち物 = 見えている並び.find((列) => 列 && 列.id === 掴んだ列);
    if (!持ち物) return null;
    const 名 = 持ち物.isTotalCalculator
      ? 持ち物.またぐ合計
        ? '総計'
        : '合計'
      : 持ち物.isSeparator
        ? 組.区切りのチーム名(持ち物) || '間隔'
        : 持ち物.name
          ? formatMemberName(持ち物.name, members)
          : '選択';
    const 太さ = (持ち物.isSeparator ? UIConfig.separatorWidth : UIConfig.cellWidth) * 倍率;
    // 縦は「幅＝列の太さ／高さ＝名前の欄の高さ」、横はその逆
    const 置き方 = 横に並べる
      ? { left: 0, top: 指の横 - 太さ / 2, width: 名前の幅, height: 太さ }
      : { left: 指の横 - 太さ / 2, top: -6 * 倍率, width: 太さ, height: UIConfig.footerHeight * 倍率 };
    return (
      <View
        key={'運ぶ札'}
        pointerEvents="none"
        testID="運ぶ札"
        style={{
          position: 'absolute',
          ...置き方,
          backgroundColor: 基本色.白,
          borderWidth: 2,
          borderColor: 基本色.青,
          borderRadius: 6,
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 50,
          // 影は直に書く。縮めた名前のころ、この画面では shadowStyle の読み込み名が
          // 別の変数に隠れていて、呼ぶと落ちた（いまは読み込んでいない）
          shadowColor: 基本色.黒,
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.25,
          shadowRadius: 6,
          elevation: 8,
        }}
      >
        <Text
          style={{ fontSize: 13 * 倍率, fontWeight: '700', color: 基本色.青, textAlign: 'center' }}
          numberOfLines={2}
        >
          {名}
        </Text>
      </View>
    );
  };
  return (
    <View style={styles.safeArea}>
      {/* 入り直しが要るときは、そちらを先に出す。同期エラーの帯だけでは */
      /* 何をすればよいか分からず、記録が届かないまま使い続けることになる */}
      {再ログインの案内 || (オフライン保存の警告 && !警告を閉じた) ? (
        <TouchableOpacity
          style={{ backgroundColor: 基本色.赤_濃い, paddingVertical: 8, paddingHorizontal: 12 }}
          onPress={() =>
            // 入り直しの帯は、押すとログインし直しの窓を出す（ログアウトさせない。src/ReloginModal.js）
            再ログインの案内 ? useScoreStore.setState({ 入り直しが要る: true }) : 警告を閉じる(true)
          }
          testID={再ログインの案内 ? '入り直しの帯' : undefined}
        >
          <Text style={{ color: 基本色.白, fontSize: 12, lineHeight: 17, textAlign: 'center' }}>
            {再ログインの案内 ? 再ログインの案内 : `${オフライン保存の警告}（押すと閉じる）`}
          </Text>
        </TouchableOpacity>
      ) : null}
      <進級待ちの帯 見える={進級できる && !!進級待ち && 進級する人がいる && !進級の窓を出す && !見るだけ中} />
      {/* 履歴の記録を直しているあいだの帯。ここから保存して履歴へ戻るか、やめて戻る。 */
      /* 「終了・保存」とライブはこの間は出さない（記録が二重になる・ライブに結びつく） */}
      {履歴の編集
        ? (() => {
            const 記録 = 記録たち.find((記録1件) => 記録1件 && 記録1件.id === 履歴の編集.id);
            const 題 = 記録
              ? (記録.title && String(記録.title).trim()) || new Date(記録.date).toLocaleDateString('ja-JP')
              : '';
            const 戻る = 履歴の編集をやめて戻る;
            return (
              <View
                style={[
                  styles.liveStatusHeader,
                  {
                    backgroundColor: 基本色.橙_文字,
                    height: 'auto',
                    paddingVertical: 5,
                    paddingHorizontal: 10,
                    marginHorizontal: 8,
                    borderRadius: 8,
                  },
                ]}
                testID="履歴の編集の帯"
              >
                <Icons.Ionicons name="create-outline" size={13} color={基本色.白} />
                <Text style={[styles.liveStatusText, { flex: 1 }]} numberOfLines={1}>
                  履歴の記録を編集しています{題 ? '：' + 題 : ''}
                </Text>
                <TouchableOpacity
                  onPress={() => 戻る(true)}
                  style={{
                    backgroundColor: 基本色.白,
                    borderRadius: 6,
                    paddingHorizontal: 10,
                    minHeight: 32,
                    justifyContent: 'center',
                  }}
                  accessibilityRole="button"
                >
                  <Text style={{ color: 基本色.橙_文字, fontSize: 12, fontWeight: 'bold' }}>
                    保存して戻る
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    窓.出す('変更を破棄しますか', '変えたところは履歴に残りません。', [
                      { text: '続ける', style: 'cancel' },
                      { text: '変更を破棄', style: 'destructive', onPress: () => 戻る(false) },
                    ])
                  }
                  style={{
                    borderColor: 基本色.白,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingHorizontal: 10,
                    minHeight: 32,
                    justifyContent: 'center',
                  }}
                  accessibilityRole="button"
                >
                  <Text style={{ color: 基本色.白, fontSize: 12, fontWeight: 'bold' }}>キャンセル</Text>
                </TouchableOpacity>
              </View>
            );
          })()
        : null}
      {isLiveActive && liveSessionName ? (
        // 主催者は帯を押すと、リンクで配る窓が開く。
        // ライブ中しか出ない帯なので、ここに置くのがいちばん近い
        <ライブの帯
          style={[styles.liveStatusHeader, styles.liveActiveHeader, { marginHorizontal: 8, borderRadius: 8 }]}
          onPress={isHost ? () => 共有の窓を出す(true) : undefined}
        >
          <Icons.Ionicons name="radio-outline" size={12} color={基本色.白} />
          <Text style={styles.liveStatusText} numberOfLines={1}>
            ライブ中{ライブは見るだけ ? '（閲覧用）' : ''}
            {': '}
            {liveSessionName}
          </Text>
          {isHost ? <Icons.Ionicons name="share-outline" size={12} color={基本色.白} /> : null}
          {接続の文言 ? (
            <View style={styles.liveCount}>
              <Icons.Ionicons name="ellipse" size={7} color={基本色.緑} />
              <Text style={styles.liveCountText}>{接続の文言}</Text>
            </View>
          ) : null}
          {/* 期限が近いときだけ出る（期限の帯） */}
          <期限の帯 ライブの期限={ライブの期限} />
        </ライブの帯>
      ) : null}
      {帯を畳む ? null : (
        <View style={[styles.navBar, { zIndex: 1e4 }]}>
          <View style={styles.navLeft}>
            <Pressable
              ref={案内のリセット}
              onPress={() => {
                if (見るだけ中) {
                  閲覧中に押された();
                  return;
                }
                リセットの窓を出す(true);
              }}
              hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
              // 絵だけのボタンは読み上げに何も伝わらない。端末は accessibilityLabel、
              // web の TouchableOpacity は aria-label を見るので、両方渡す
              accessible
              accessibilityRole="button"
              accessibilityLabel="リセット"
              aria-label="リセット"
              accessibilityHint="記録表を空にします"
              style={({ hovered }) => [
                styles.resetBtnの押す範囲,
                見るだけ中 && { opacity: 0.4 },
                hovered && IS_WEB && { opacity: 0.8 },
              ]}
            >
              <View style={styles.resetBtn}>
                <Text style={styles.resetBtnText}>リセット</Text>
              </View>
            </Pressable>
            <View style={styles.syncContainer}>
              {isNetworkOnline && syncStatus !== '同期エラー' ? (
                syncStatus === '同期中' || 送れていない ? (
                  <Icons.Ionicons name="cloud-upload-outline" size={14} color={基本色.青} />
                ) : syncStatus === '同期済み' ? (
                  <Icons.Ionicons name="cloud-done-outline" size={14} color={基本色.緑} />
                ) : (
                  <Icons.Ionicons name="cloud-outline" size={14} color={基本色.灰} />
                )
              ) : (
                <Icons.Ionicons name="cloud-offline-outline" size={14} color={基本色.赤} />
              )}
            </View>
            {/* 団体IDはここに出さない。細い画面でヘッダーが2段になり、 */
            /* 記録表の見える範囲を削っていた。記録中に見るものでもないので */
            /* 設定タブへ譲る（設定の先頭に出ている） */}
          </View>
          <View style={styles.navRight}>
            {/* ライブ中だけ出す「配る」。帯を押しても開くが、 */
            /* 押せると分かる形が無いと見つけられない。 */
            /* 帯は主催者しか押せないのに、こちらは部員にも出す。食い違いに */
            /* 見えるが、2026-08-31 に承知のうえでこうすると決めた。 */
            /* 先に押した部員が合言葉と期限を決め、期限はあとからは主催者でも */
            /* 延ばせない。それでも部員なら誰が配ってもよい、という判断。 */
            /* 直すときは帯（onPress: isHost ? … ）と揃えること。 */}
            {isLiveActive && !来客 ? (
              <TouchableOpacity
                style={styles.共有の押す範囲}
                // 絵だけのボタンは読み上げに何も伝わらない。端末は accessibilityLabel、
                // web の TouchableOpacity は aria-label を見るので、両方渡す
                accessible
                accessibilityRole="button"
                accessibilityLabel="ライブをリンクで共有"
                aria-label="ライブをリンクで共有"
                onPress={() => 共有の窓を出す(true)}
              >
                <View style={styles.shareBtn}>
                  <Icons.Ionicons name="share-outline" size={16} color={基本色.青} />
                  <Text style={styles.shareBtnText}>共有</Text>
                </View>
              </TouchableOpacity>
            ) : null}
            {/* 履歴の記録を直しているあいだはライブに入らない（盤面がライブと結びつく） */}
            {履歴の編集 ? null : (
              <TouchableOpacity
                onPress={() => {
                  // 共有リンクで来た人は、抜けたら見るものが無い。
                  // ライブから出るだけだと空の記録表に取り残されるので、
                  // 入口の画面まで戻す
                  if (isLiveActive) {
                    if (来客) {
                      useScoreStore.getState().共有の来客をやめる();
                    } else {
                      useScoreStore.getState().stopLiveSync();
                    }
                    ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
                  } else {
                    if (require('./otameshi').お試しでは断る()) return;
                    ライブの選び窓を出す(true);
                  }
                }}
                style={styles.縦に広げる}
              >
                {/* 案内の光の穴は、前と同じく見た目の大きさに合わせる（押せる範囲の外側には付けない） */}
                <View ref={案内のライブボタン} style={[styles.liveBtn, isLiveActive && styles.liveBtnActive]}>
                  <Icons.Ionicons
                    name="radio-outline"
                    size={16}
                    color={isLiveActive ? 基本色.白 : 基本色.青}
                  />
                  <Text style={[styles.liveBtnText, isLiveActive && styles.liveBtnTextActive]}>
                    {isLiveActive ? (isHost ? '停止' : '退出') : 'ライブ'}
                  </Text>
                </View>
              </TouchableOpacity>
            )}
            {/* 立ちの増減。1立ち＝4射なので、4射ずつ動かす。 */
            /* 真ん中の「8射」を押せば、これまでどおり一覧から選べる */}
            <View
              ref={案内の射数}
              // 閲覧用のときは射数だけ薄くする。表示（大きさ）は触れてよい
              style={[styles.zoomContainer, 見るだけ中 && { opacity: 0.4 }]}
            >
              <TouchableOpacity
                onPress={() => {
                  if (見るだけ中) {
                    閲覧中に押された();
                    return;
                  }
                  射数を変える(Math.max(4, shotsPerRound - 4));
                }}
                disabled={shotsPerRound <= 4}
                accessible
                accessibilityRole="button"
                accessibilityLabel="射数を4本減らす"
                aria-label="射数を4本減らす"
                style={[styles.zoomBtn, styles.zoomBtn減]}
              >
                <Icons.Ionicons
                  name="remove-circle-outline"
                  size={22}
                  color={shotsPerRound <= 4 ? 基本色.灰_薄い : 基本色.青}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => (見るだけ中 ? 閲覧中に押された() : 射数の窓を出す(true))}
                style={styles.shotsToggle}
              >
                <Text style={styles.shotsText}>{shotsPerRound}射</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  // 手入力と同じ上限(500)で止める。ここだけ上限が無いと、
                  // 押し続けてアプリが認めていない射数まで行けてしまう
                  if (見るだけ中) {
                    閲覧中に押された();
                    return;
                  }
                  射数を変える(Math.min(500, shotsPerRound + 4));
                }}
                disabled={shotsPerRound >= 500}
                accessible
                accessibilityRole="button"
                accessibilityLabel="射数を4本増やす"
                aria-label="射数を4本増やす"
                style={[styles.zoomBtn, styles.zoomBtn増]}
              >
                <Icons.Ionicons
                  name="add-circle-outline"
                  size={22}
                  color={shotsPerRound >= 500 ? 基本色.灰_薄い : 基本色.青}
                />
              </TouchableOpacity>
            </View>
            {/* ％だけでは何の割合か分からないので、見出しを上に置く。 */
            /* ここは「表示」と短くする。細い画面ではヘッダーが2段になり、 */
            /* 記録表の見える範囲を削っていた。押した先のダイアログには */
            /* 場所があるので、そちらは「表示の大きさ」のままにしてある */}
            <TouchableOpacity ref={案内の拡大} onPress={() => 拡大を選ぶ(true)} style={styles.zoomToggle}>
              <Text style={styles.zoomLabel}>表示</Text>
              <View style={styles.zoomValue}>
                <Text style={styles.zoomText}>{Math.round(倍率 * 100)}%</Text>
                <Icons.Ionicons name="chevron-down" size={10} color={基本色.青} />
              </View>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {/* 拡大率の選択。射数の選択と同じ形にしてある */}
      <拡大率の窓
        setViewScale={setViewScale}
        倍率={倍率}
        拡大選択中={拡大選択中}
        拡大を選ぶ={拡大を選ぶ}
        拡大の下={拡大の下}
        拡大の上={拡大の上}
        横に並べる={横に並べる}
        並べ方を変える={(次) => {
          if (次 !== 横に並べる) {
            if (set横に並べる) set横に並べる(次);
            知らせる(次 ? '横に並べました' : '縦に並べました');
            ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
          }
          拡大を選ぶ(false);
        }}
      />
      <射数の一覧の窓
        shotsPerRound={shotsPerRound}
        射数の入力窓を出す={射数の入力窓を出す}
        射数の下書きを置く={射数の下書きを置く}
        射数の窓={射数の窓}
        射数の窓を閉じる={射数の窓を閉じる}
        射数を変える={射数を変える}
      />
      <LiveShareModal visible={共有の窓} onClose={() => 共有の窓を出す(false)} />
      <ライブを始めるか入るかの窓
        ライブの選び窓={ライブの選び窓}
        ライブの選び窓を出す={ライブの選び窓を出す}
        ライブを始める窓へ={ライブを始める窓へ}
        付けられる={!役で付けられない}
      />
      <ライブ名を決める窓
        archers={archers}
        ライブの種類={ライブの種類}
        ライブ名の下書き={ライブ名の下書き}
        ライブ名の下書きを置く={ライブ名の下書きを置く}
        ライブ名の窓={ライブ名の窓}
        ライブ名の窓を出す={ライブ名の窓を出す}
        参加のしかたを聞くを置く={参加のしかたを聞くを置く}
        確認を置く={確認を置く}
        知らせる={知らせる}
      />
      <View
        style={[styles.gridArea, { justifyContent: 'center', alignItems: 'center' }]}
        onLayout={(出来事) => {
          取っ手の区画の幅.current = 出来事.nativeEvent.layout.width;
          // 初めて開いたときだけ、10 射が縦に収まる大きさにする（src/hajimeNoHyouji.js。横に並べた表では決めない）
          const 店 = useScoreStore.getState();
          if (!店.表示の大きさを決めた && !横に並べる) {
            const 倍 = require('./hajimeNoHyouji').初めの表示の大きさ(出来事.nativeEvent.layout.height);
            if (倍) {
              店.setViewScale(倍);
              案内.控えの表示の大きさを置き換える(倍);
            }
          }
        }}
      >
        {/* 帯を畳む取っ手。記録表の区画の中に置くので、上の帯があっても */
        /* 無くても重ならない。横へ引くと左上・右上へ動かせる（上の仕掛け） */}
        <Animated.View
          {...取っ手の手.current.panHandlers}
          testID="帯の取っ手の置き場"
          style={[
            styles.帯の取っ手の置き場,
            帯の取っ手は左 ? { left: 8 } : { right: 8 },
            { transform: [{ translateX: 取っ手のずれ }] },
          ]}
        >
          <Pressable
            onPress={() => {
              if (取っ手を引いた.current) return;
              if (set帯を畳む) set帯を畳む(!畳む覚え);
              ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
            }}
            testID="帯の開け閉め"
            accessible
            accessibilityRole="button"
            accessibilityLabel={畳む覚え ? '操作バーを開く' : '操作バーを閉じる'}
            accessibilityHint="横へ引くと左上・右上へ動かせます"
            aria-label={畳む覚え ? '操作バーを開く' : '操作バーを閉じる'}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={({ hovered }) => [styles.帯の取っ手, hovered && IS_WEB && { opacity: 0.85 }]}
          >
            <Icons.Ionicons name={帯を畳む ? 'chevron-down' : 'chevron-up'} size={18} color={基本色.灰} />
          </Pressable>
        </Animated.View>
        <View ref={案内の記録表} style={{ maxHeight: '100%', flexDirection: 'column', maxWidth: '100%' }}>
          {横に並べる ? (
            横の表()
          ) : (
            <>
              <ScrollView
                ref={縦の流し}
                showsVerticalScrollIndicator={false}
                bounces={false}
                style={{ flexGrow: 0 }}
              >
                <View style={{ flexDirection: 'row-reverse', minWidth: '100%' }}>
                  <View style={{ backgroundColor: 基本色.地, zIndex: 10 }}>
                    <LabelColumn shots={shotsPerRound} 内訳の枠={列の見立て[0]?.内訳の枠} />
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator
                    style={{ flexGrow: 0, flexShrink: 1 }}
                    ref={上の横の手}
                    onScroll={(出来事) => {
                      const 横の位置 = 出来事.nativeEvent.contentOffset.x;
                      下の横流し.current?.scrollTo({ x: 横の位置, animated: false });
                    }}
                    scrollEventThrottle={16}
                  >
                    <View style={[styles.gridRow, { flexDirection: 'row-reverse' }]}>
                      {見えている並び.map((射手, 順) => (
                        <ArcherColumnView
                          key={typeof 射手.id === 'string' ? 射手.id : `archer-${順}`}
                          archer={射手}
                          shots={shotsPerRound}
                          // ドラッグ中は「入れた結果」の並び（見えている並び）で
                          // 数えた見立てを渡す。計もチームもその並びで数え直るので、離す前に出来上がりが見える
                          {...列の見立て[順]}
                          isReadOnly={見るだけ中}
                        />
                      ))}
                    </View>
                  </ScrollView>
                </View>
              </ScrollView>
              <View
                style={{
                  height: UIConfig.footerHeight * 倍率,
                  flexDirection: 'row-reverse',
                  borderTopWidth: 1.5,
                  borderTopColor: 基本色.黒,
                }}
              >
                <View
                  style={{
                    width: UIConfig.headerWidth * 倍率,
                    justifyContent: 'center',
                    alignItems: 'center',
                    backgroundColor: 基本色.地,
                    borderLeftWidth: 1.5,
                    borderLeftColor: 基本色.黒,
                    borderRightWidth: 1.5,
                    borderRightColor: 基本色.黒,
                  }}
                >
                  <Text style={{ fontSize: 13 * 倍率, fontWeight: 'bold', color: 基本色.文字_二 }}>名</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  // 掴んでいる間は流さない。流すと、表が動くのか列が動くのか
                  // 分からなくなる
                  scrollEnabled={!掴んだ列}
                  style={{ flexGrow: 0, flexShrink: 1 }}
                  ref={下の横の手}
                  onScroll={(出来事) => {
                    const 横の位置 = 出来事.nativeEvent.contentOffset.x;
                    上の横流し.current?.scrollTo({ x: 横の位置, animated: false });
                  }}
                  scrollEventThrottle={16}
                >
                  <View
                    style={[styles.gridRow, { flexDirection: 'row-reverse' }]}
                    {...(並べ替えの手.current ? 並べ替えの手.current.panHandlers : {})}
                    ref={(node) => {
                      名の行のnode.current = node;
                    }}
                  >
                    {運ぶ札()}
                    {見えている並び.map((射手, 順) => {
                      return (
                        <View
                          key={typeof 射手.id === 'string' ? `footer-${射手.id}` : `footer-${順}`}
                          // 使い方の案内が指す先。まだ名前の入っていない列を選ぶ（案内が指す順）。
                          // 名前入りの列を指すと、押しても名前の数が増えず先へ進めない。
                          // 繰り返しの中なのでフックは使えない
                          ref={(node) => {
                            // 指の下にどの列が居るかを測るために、節を覚えておく
                            if (node) 名の欄のnode.current[射手.id] = node;
                            else delete 名の欄のnode.current[射手.id];
                            if (順 === 案内が指す順()) 案内.setTutorialTargetNode('記録.射手選択', node);
                          }}
                          style={{
                            width: (射手.isSeparator ? UIConfig.separatorWidth : UIConfig.cellWidth) * 倍率,
                            height: UIConfig.footerHeight * 倍率,
                            backgroundColor: 射手.isTotalCalculator ? 'rgba(0,122,255,0.05)' : 基本色.地,
                            borderRightWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 1,
                            borderRightColor: 基本色.黒,
                            borderLeftWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 0,
                            borderLeftColor: 基本色.黒,
                            // 余白も表示の大きさに合わせる。4px のままだと 25% でマスの幅（約 7px）を超え、名前の行が上の列とずれた
                            padding: 4 * 倍率,
                            justifyContent: 'center',
                            alignItems: 'center',
                            // 掴んでいる列は、抜けた跡として薄く残す。
                            // どこへ入るかは並びそのもので見せるので、
                            // 落とす先を別に光らせる必要はない
                            ...(掴んだ列 === 射手.id
                              ? { opacity: 0.35, backgroundColor: 'rgba(0,122,255,0.10)' }
                              : null),
                          }}
                        >
                          {射手.isSeparator ? (
                            <TouchableOpacity
                              style={{
                                alignItems: 'center',
                                width: '100%',
                                height: '100%',
                                justifyContent: 'center',
                              }}
                              // 位置ではなく列のIDで名づける。並べ替えても
                              // 同じ列を追える（ます-<射手ID>-<射番> と同じ流儀）
                              testID={'名の欄-区切り-' + 射手.id}
                              // 押すと窓が開く。以前は押す＝そのまま消すで、
                              // チーム名は長押しでしか入れられなかった。
                              // 消す道は窓の中の「削除」に移してある
                              aria-label={名の欄の読み(射手, 列の見立て[順].射位の番, 列の見立て[順].人数)}
                              onPress={() => 人を選ぶ(射手.id, 射手.name, 順)}
                              // 長押しは「掴む」。チーム名は窓から入れる
                              //（長押ししか道が無くて気づけなかった）
                              onLongPress={() => 掴む(射手.id)}
                              onPressOut={() => 掴みを見直す()}
                              delayLongPress={400}
                              disabled={見るだけ中}
                            >
                              {/* 名前が付いていれば名前を、なければ「⋯」。 */
                              /* ×印だったころは押す＝消すに見えて、名前を */
                              /* 入れられることに気づけなかった */}
                              {組.区切りのチーム名(射手) ? (
                                <Text
                                  style={{
                                    fontSize: 組.区切りの名の字(倍率, UIConfig).fontSize,
                                    lineHeight: 組.区切りの名の字(倍率, UIConfig).lineHeight,
                                    fontWeight: '700',
                                    textAlign: 'center',
                                    color: 組.チームの色(組.区切りのチーム名(射手)) || 基本色.灰,
                                  }}
                                  // 欄の高さに入るだけ行を使う。3 行では
                                  // 「〇〇大学工科」が「〇〇大.」に切れて分からなかった
                                  numberOfLines={組.区切りの名の字(倍率, UIConfig).numberOfLines}
                                >
                                  {組.区切りのチーム名(射手)}
                                </Text>
                              ) : (
                                <Icons.Ionicons
                                  name="ellipsis-horizontal"
                                  size={24 * 倍率}
                                  color={基本色.灰}
                                />
                              )}
                            </TouchableOpacity>
                          ) : (
                            <TouchableOpacity
                              style={[
                                {
                                  alignItems: 'center',
                                  width: '100%',
                                  height: '100%',
                                  justifyContent: 'center',
                                },
                                // チームの色を、名前の欄の上に細い帯で出す。
                                // 字を染めると読みにくいので帯にする
                                列の見立て[順].チームの色
                                  ? { borderTopWidth: 3 * 倍率, borderTopColor: 列の見立て[順].チームの色 }
                                  : null,
                              ]}
                              // 押すと窓が開く。合計の列なら、そこで
                              // 数える範囲を変えたり消したりできる。
                              // ここで範囲の切り替えだけを行うと、
                              // 窓が開かなくなって消せなくなる（実際そうなった）
                              testID={'名の欄-' + (射手.isTotalCalculator ? '合計' : '射手') + '-' + 射手.id}
                              aria-label={名の欄の読み(射手, 列の見立て[順].射位の番, 列の見立て[順].人数)}
                              onPress={() => 人を選ぶ(射手.id, 射手.name, 順)}
                              onLongPress={() => 掴む(射手.id)}
                              onPressOut={() => 掴みを見直す()}
                              delayLongPress={400}
                            >
                              <Text
                                style={[
                                  styles.footerName,
                                  { color: 射手.name ? 基本色.黒 : 基本色.灰, fontSize: 14 * 倍率 },
                                ]}
                                numberOfLines={2}
                              >
                                {/* 手前の計もまとめる合計は「総計」。 */
                                /* どちらを見ているか、見出しで分かるようにする */}
                                {射手.isTotalCalculator
                                  ? 射手.またぐ合計
                                    ? '総計'
                                    : '合計'
                                  : 射手.name
                                    ? formatMemberName(射手.name, members)
                                    : '選択'}
                              </Text>
                              {!!射手.isGuest && (
                                <Text style={[styles.guestLabel, { fontSize: 9 * 倍率 }]}>(ゲスト)</Text>
                              )}
                              {!射手.isTotalCalculator && 射手.name !== '' ? (
                                <View
                                  style={{
                                    marginTop: 2 * 倍率,
                                    paddingHorizontal: 4 * 倍率,
                                    paddingVertical: 2 * 倍率,
                                    borderRadius: 10 * 倍率,
                                    backgroundColor:
                                      射手.isGuest ||
                                      !射手.gender ||
                                      射手.gender === '未設定' ||
                                      !['男子', '女子'].includes(射手.gender)
                                        ? 基本色.灰
                                        : 射手.gender === '男子'
                                          ? 基本色.青
                                          : 基本色.桃,
                                  }}
                                >
                                  <Icons.Ionicons name="person" size={10 * 倍率} color={基本色.白} />
                                </View>
                              ) : null}
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            </>
          )}
        </View>
        {archers.length === 0 && (
          <View style={styles.emptyOverlay}>
            {部員がまだ && !isLiveActive ? (
              // 低い画面では入りきらない。流せる箱にして、上も下も届くようにする
              <ScrollView
                style={{ width: '100%' }}
                contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
              >
                <はじめの名簿
                  一人ずつ={() => {
                    useScoreStore.setState({ 一人ずつ登録を開く: true });
                    航路.navigate('メンバー');
                  }}
                />
              </ScrollView>
            ) : (
              <>
                <Text style={styles.emptyTitle}>記録を始めましょう</Text>
                <Text style={styles.emptyHint}>下の「人」ボタンで射手を追加</Text>
              </>
            )}
          </View>
        )}
      </View>
      {帯を畳む ? null : (
        <View style={styles.toolbar}>
          <View ref={案内の取り消し} style={styles.historyBtns}>
            <Pressable
              style={({ hovered }) => [
                styles.historyBtn,
                { opacity: 戻してよい ? 1 : 0.3 },
                hovered && 戻してよい && IS_WEB && { backgroundColor: 基本色.地 },
              ]}
              onPress={() => {
                // ライブ中は共有の知らせ（「取り消しされました。」）が
                // 押した本人にも出る。ここでも出すと二つ重なる
                if (戻してよい) {
                  undo();
                  if (!ライブの知らせに任せる) {
                    知らせる('元に戻しました');
                  }
                  ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                }
              }}
              disabled={!戻してよい}
              // 自動での確かめ用。絵だけのボタンは外から指せない
              testID="取り消し"
              accessible
              accessibilityRole="button"
              accessibilityLabel="取り消し"
              aria-label="取り消し"
            >
              <Icons.Ionicons name="arrow-undo" size={24} color={基本色.灰} />
            </Pressable>
            <Pressable
              style={({ hovered }) => [
                styles.historyBtn,
                { opacity: 進めてよい ? 1 : 0.3 },
                hovered && 進めてよい && IS_WEB && { backgroundColor: 基本色.地 },
              ]}
              onPress={() => {
                if (進めてよい) {
                  redo();
                  if (!ライブの知らせに任せる) {
                    知らせる('やり直しました');
                  }
                  ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                }
              }}
              disabled={!進めてよい}
              testID="やり直し"
              accessible
              accessibilityRole="button"
              accessibilityLabel="やり直し"
              aria-label="やり直し"
            >
              <Icons.Ionicons name="arrow-redo" size={24} color={基本色.灰} />
            </Pressable>
          </View>
          <View style={[styles.addBtns, 細い && styles.addBtns細い, 見るだけ中 && { opacity: 0.4 }]}>
            <Pressable
              ref={案内の人ボタン}
              style={({ hovered }) => [
                styles.addBtn,
                { backgroundColor: 'rgba(0,122,255,0.1)' },
                hovered && IS_WEB && { backgroundColor: 'rgba(0,122,255,0.2)' },
              ]}
              // 絵だけのボタンは読み上げに何も伝わらない。端末は accessibilityLabel、
              // web の TouchableOpacity は aria-label を見るので、両方渡す
              accessible
              accessibilityRole="button"
              accessibilityLabel="人（射手を追加）"
              aria-label="人（射手を追加）"
              accessibilityHint="記録表にひとり足します"
              onPress={() => {
                if (見るだけ中) {
                  閲覧中に押された();
                  return;
                }
                ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
                addArcher();
              }}
            >
              <Icons.Ionicons name="person-add" size={24} color={基本色.青} />
              <Text style={[styles.addLabel, { color: 基本色.青 }]}>人</Text>
            </Pressable>
            <Pressable
              ref={案内の間隔}
              style={({ hovered }) => [
                styles.addBtn,
                { backgroundColor: 'rgba(255,149,0,0.1)' },
                hovered && IS_WEB && { backgroundColor: 'rgba(255,149,0,0.2)' },
              ]}
              onPress={() => {
                if (見るだけ中) {
                  閲覧中に押された();
                  return;
                }
                ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                addSeparator();
              }}
            >
              <Icons.Ionicons name="pause" size={24} color={基本色.橙} />
              <Text style={[styles.addLabel, { color: 基本色.橙_文字 }]}>間隔</Text>
            </Pressable>
            <Pressable
              ref={案内の計}
              style={({ hovered }) => [
                styles.addBtn,
                { backgroundColor: 'rgba(52,199,89,0.1)' },
                hovered && IS_WEB && { backgroundColor: 'rgba(52,199,89,0.2)' },
              ]}
              onPress={() => {
                if (見るだけ中) {
                  閲覧中に押された();
                  return;
                }
                ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                addTotalCalculator();
              }}
              // 入れたあと、その列を押すと「この立ちだけ」と
              // 「手前の計もまとめた総計」を切り替えられる
              accessibilityHint="合計の列を足します。追加したあと列を押すと、数える範囲を変えられます"
            >
              <Text style={{ fontSize: 22, fontWeight: 'bold', color: 基本色.緑 }}>Σ</Text>
              <Text style={[styles.addLabel, { color: 基本色.緑_濃い }]}>計</Text>
            </Pressable>
            <Pressable
              ref={案内の画像}
              style={({ hovered }) => [
                styles.addBtn,
                { backgroundColor: 'rgba(142,142,147,0.1)' },
                hovered && IS_WEB && { backgroundColor: 'rgba(142,142,147,0.2)' },
              ]}
              onPress={() => {
                if (見るだけ中) {
                  閲覧中に押された();
                  return;
                }
                // 写真の読み取り（AI）は、団体か個人でログインした人だけ（中継が通すのは確認済みの持ち主と
                // 所属の証のある部員だけ。2026-11-03 本人）。共有リンクで来た人には理由を言う
                if (来客) {
                  知らせる('写真の読み取りは、団体または個人でログインした人だけが使えます');
                  ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
                  return;
                }
                ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium);
                // 閉じたあとに届いた読み取りがあれば、窓が続きから見せる（帯は消す）
                読み取りの帯を置く(null);
                setShowOCRModal(true);
              }}
            >
              <Icons.Ionicons name="camera" size={24} color={基本色.灰} />
              <Text style={[styles.addLabel, { color: 基本色.灰 }]}>画像</Text>
            </Pressable>
          </View>
          <Pressable
            ref={案内の保存ボタン}
            style={({ hovered }) => [
              styles.saveBtn,
              細い && styles.saveBtn細い,
              履歴の編集 && { backgroundColor: 基本色.橙_文字 },
              (見るだけ中 || よその団体) && { opacity: 0.4 },
              hovered && IS_WEB && { opacity: 0.9, transform: [{ scale: 1.02 }] },
            ]}
            // 絵だけのボタンは読み上げに何も伝わらない。端末は accessibilityLabel、
            // web の TouchableOpacity は aria-label を見るので、両方渡す
            accessible
            accessibilityRole="button"
            accessibilityLabel={履歴の編集 ? '履歴に保存して戻る' : '終了・保存'}
            aria-label={履歴の編集 ? '履歴に保存して戻る' : '終了・保存'}
            accessibilityHint={
              履歴の編集 ? '編集した内容を履歴の記録に書き戻します' : 'いまの記録表を履歴に残します'
            }
            onPress={() => {
              // 履歴の記録を直しているあいだは、新しい記録にせず元の記録へ書き戻す
              if (履歴の編集) {
                if (履歴の編集を終える(true) === false) return;
                知らせる('履歴の記録に保存しました');
                航路.navigate('履歴');
                return;
              }
              if (見るだけ中) {
                閲覧中に押された();
                return;
              }
              // よその団体のライブは、自分の記録として残さない。
              // 押しても無反応だと壊れたのか決まりなのか分からないので、理由を言う
              if (よその団体) {
                知らせる('共有されたライブは、主催者の側で保存されます');
                ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning);
                return;
              }
              if (archers.length === 0) {
                // 何も出ないと、押しても反応しないように見える
                知らせる('まだ射手がいません。「人」で追加してください');
                return;
              }
              // 設定で出欠確認を切っていれば、窓を飛ばして保存へ進む。
              // 出欠は空のまま保存する。記録に出ている人は出欠画面で
              // そのまま出席として数えられる（遅刻・早退の区別は付かない）
              if (保存時に出欠を確認する) setShowAttendance(true);
              else {
                setTempAttendance(null);
                保存の窓を出す(true);
              }
            }}
          >
            {/* 細い画面では 2 段にして、左の 4 つに幅を渡す（「・」は行の終わりに残るので隠す。読み上げの名前はそのまま） */}
            {細い ? (
              <Text
                style={[styles.saveBtnText, { width: 履歴の編集 ? 50 : 30, fontSize: 履歴の編集 ? 12 : 14 }]}
              >
                {履歴の編集 ? (
                  '保存して戻る'
                ) : (
                  <>
                    終了<Text style={{ display: 'none' }}>・</Text>保存
                  </>
                )}
              </Text>
            ) : (
              <Text style={styles.saveBtnText}>{履歴の編集 ? '保存して戻る' : '終了・保存'}</Text>
            )}
          </Pressable>
        </View>
      )}
      <ArcherActionModal
        交代を消せる
        visible={人の窓}
        archerId={選んだ射手ID || ''}
        archerOrigIdx={選んだ射手の順}
        isSeparator={!!(選んだ列 && 選んだ列.isSeparator)}
        isTotalCalculator={!!(選んだ列 && 選んだ列.isTotalCalculator)}
        // 合計の列が、いま手前の計もまとめて数えているか。窓の中で切り替える
        またぐ合計={!!(選んだ列 && 選んだ列.またぐ合計)}
        on合計の範囲={() => {
          if (見るだけ中) {
            閲覧中に押された();
            return;
          }
          合計の範囲を切り替える(選んだ射手ID);
          知らせる(
            選んだ列?.またぐ合計 ? 'この立ちだけの合計にしました' : '手前の計もまとめた総計にしました'
          );
          人の窓を出す(false);
        }}
        // 区切りにチーム名を付ける道。窓からも入れるようにした
        いまのチーム名={組.区切りのチーム名(選んだ列 || {}) || ''}
        onチーム名={() => {
          if (見るだけ中) {
            閲覧中に押された();
            return;
          }
          setチーム名の下書き((選んだ列 && 選んだ列.teamName) || '');
          setチーム名を付ける区切り(選んだ射手ID);
          人の窓を出す(false);
        }}
        // 立ち順の入れ替え。store には並びの向き（前・後）で渡す。
        // 字をどう出すかは並べ方しだいなので、それは窓へ伝える
        //（縦は右／左、横は上／下）。端の列では、その向きを出さない
        横に並べている={!!横に並べる}
        手前へ動かせる={選んだ列の順 > 0}
        奥へ動かせる={選んだ列の順 >= 0 && 選んだ列の順 < 並んだ列.length - 1}
        on動かす={(向き) => {
          if (見るだけ中) {
            閲覧中に押された();
            return;
          }
          列を動かす(選んだ射手ID, 向き);
          知らせる(
            向き === '前'
              ? 横に並べる
                ? '上へ動かしました'
                : '右へ動かしました'
              : 横に並べる
                ? '下へ動かしました'
                : '左へ動かしました'
          );
        }}
        onClose={() => 人の窓を出す(false)}
        onSubstitution={() => 交代の窓を出す(true)}
      />
      <AttendanceCheckModal
        visible={showAttendance}
        onClose={() => setShowAttendance(false)}
        onConfirm={(attendance) => {
          setTempAttendance(attendance);
          setShowAttendance(false);
          // web では、出欠の窓が閉じきってから保存の窓を出す。RN-web の窓は閉じる動きの終わりに、
          // 開く前の焦点（「終了・保存」）を戻す。先に保存の窓を出すと、打ち始めた欄から焦点が外れた
          if (!IS_WEB) {
            保存の窓を出す(true);
            return;
          }
          保存の窓の予約.current = setTimeout(() => {
            // 閉じきった知らせ（onDismiss）が来ないときの控え
            保存の窓の予約.current = null;
            保存の窓を出す(true);
          }, 1000);
        }}
        onDismiss={() => {
          if (!保存の窓の予約.current) return;
          clearTimeout(保存の窓の予約.current);
          保存の窓の予約.current = null;
          保存の窓を出す(true);
        }}
        members={members}
        activeArchers={archers}
      />
      <SaveSessionModal
        visible={保存の窓}
        onClose={() => 保存の窓を出す(false)}
        onSave={(題, 覚え書き, 統計に入れる, タグの文) => {
          保存の窓を出す(false);
          ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success);
          const タグ = タグの文
            .split(/[,\u3001\s]+/)
            .map((タグ1つ) => (タグ1つ.startsWith('#') ? タグ1つ : `#${タグ1つ}`))
            .map((タグ1つ) => タグ1つ.trim())
            .filter((タグ1つ) => タグ1つ !== '#');
          自分で保存した.current = true;
          const 保存 = saveSession(題, 覚え書き, 統計に入れる, タグ, tempAttendance);
          useScoreStore.getState().setCurrentSessionTags([]);
          知らせる('保存しました');
          // 使い慣れた団体には、保存の知らせが消えてから「紹介に載せてよいか」の札を出す（出すかは店が決める）
          Promise.resolve(保存)
            .then(() => useScoreStore.getState().掲載の札を出すか確かめる({ 止める: 案内中 || 見るだけ中 }))
            .then((出す) => 出す && setTimeout(() => useScoreStore.getState().掲載の札を開く(), 1600))
            .catch(() => {});
        }}
      />
      <ManualSubstitutionModal
        visible={交代の窓}
        archerId={選んだ射手ID}
        onClose={() => 交代の窓を出す(false)}
      />
      <リセットの確認の窓
        resetCurrentSession={resetCurrentSession}
        リセットの窓={リセットの窓}
        リセットの窓を出す={リセットの窓を出す}
        知らせる={知らせる}
      />
      <射数を減らす確認の窓
        setShotsPerRound={setShotsPerRound}
        射数を減らす確認={射数を減らす確認}
        射数を減らす確認を出す={射数を減らす確認を出す}
        減らす先の射数={減らす先の射数}
      />
      <射数の自由入力の窓
        射数の入力窓={射数の入力窓}
        射数の入力窓を出す={射数の入力窓を出す}
        射数の下書き={射数の下書き}
        射数の下書きを置く={射数の下書きを置く}
        入力した射数で決める={入力した射数で決める}
      />
      <参加のしかたの窓
        参加のしかたを聞く={参加のしかたを聞く}
        参加のしかたを聞くを置く={参加のしかたを聞くを置く}
        ライブに入る={ライブに入る}
        付けられる={!役で付けられない}
      />
      <アプリ内の確認の窓 確認={確認} 確認を置く={確認を置く} />
      {/* 入れ物はいつも置く（字と一緒に作ると、読み上げが読まない） */}
      <View
        role="status"
        aria-live="polite"
        pointerEvents={知らせ ? undefined : 'none'}
        style={知らせ ? styles.feedbackOverlay : null}
      >
        {知らせ ? <Text style={styles.feedbackText}>{知らせ}</Text> : null}
      </View>
      <掲載の札
        見える={!!掲載の札を出す && !案内中}
        閉じる={() => useScoreStore.getState().掲載の札を閉じる()}
        知らせる={知らせる}
      />
      <進級の窓 見える={進級の窓を出す} 知らせる={知らせる} />
      <OCRRecordModal
        visible={showOCRModal}
        onClose={() => setShowOCRModal(false)}
        on裏で届いた={読み取りの帯を置く}
        裏の読みを捨てる合図={読み取りを捨てる合図}
        members={members}
        alumni={卒業生たち || []}
        区分たち={区分たち || []}
        shotsPerRound={shotsPerRound}
        // いまの記録表で埋まっている射数（いちばん後ろの○×の位置）。
        // 窓の側で、写真で読めた射数と比べて多いほうに射数を合わせる
        記入済みの射数={Math.max(
          0,
          ...(Array.isArray(archers) ? archers : []).map((射手) => {
            if (!射手 || 射手.isSeparator || !Array.isArray(射手.marks)) return 0;
            let 後ろ = 0;
            射手.marks.forEach((印, 番) => {
              if (印) 後ろ = 番 + 1;
            });
            return 後ろ;
          })
        )}
        onApply={(newArchers, 読み取りの種類, 入れ方, 射数) => {
          // 画像は setState で直に盤面を差し替えるため、ストアの止めが効かない。
          // 閲覧用のときはここで返す
          if (見るだけ中) {
            閲覧中に押された();
            return;
          }
          // 射数を写真と記録表の多いほうに合わせる（設定より多ければ広げ、少なければ縮める。
          // 埋まった○×は縮めても消えない）。先に合わせないと、いまの並びと読み取った
          // 並びで○×の長さが食い違う
          if (Number.isInteger(射数) && 射数 >= 1 && 射数 !== shotsPerRound) setShotsPerRound(射数);
          // 後ろに足すときは、いまの並びの後ろへ繋ぐ。立ち順の読み取りは、いまの並びが区切りで終わっていなければ区切りを
          // 1 つ入れてから足す（前の立と、読んだ最初の立がつながらない。読んだ立は窓の側で立ごとに後ろへ区切りを置く。
          // 2026-11-20 本人「②と③を入れる」。前は入れず、11/9 は 3 回読んだ 33 人が 1 つの立のようにつながり、手で区切っていた）。
          // 紙の記録（○×）は前のとおり繋ぐ（区切るかどうかは、写真の中に板が2つ在るときだけ窓の側で決める）。
          // いまの並びは、射数を合わせたあとのものを店から取り直す（画面の archers は合わせる前の写し）
          const いまの並び = Array.isArray(useScoreStore.getState().archers)
            ? useScoreStore.getState().archers
            : [];
          const 最後 = いまの並び[いまの並び.length - 1];
          const 間の区切り =
            読み取りの種類 === 'tachi' && いまの並び.length > 0 && !(最後 && 最後.isSeparator)
              ? [区切りを作る()]
              : [];
          const 入れる並び =
            入れ方 === '後ろに足す' ? [...いまの並び, ...間の区切り, ...newArchers] : newArchers;
          // 読み取った○×は「いま入れたもの」として扱う。
          // 印を付けないと初めから閉じてしまい、直すのが全部長押しになる。
          // 盤面より先に印を付ける。逆にすると印の無い盤面が一度描かれ、
          // 読み取った○×が一瞬すべて灰色に光ってから戻る
          useScoreStore.getState().入れた印をまとめて付ける(newArchers);
          // 店の applyOCRResult を通す。取り消しの履歴に積み、ライブ中は盤面を送る
          //（setState で直に差し替えると、ほかの端末に届かず、次の 1 射で読み取った分が消えた）
          useScoreStore.getState().applyOCRResult(入れる並び);
          // 紙の記録は氏名と○×を、立ち順表は並びだけを読む。
          // どちらも同じ処理を通るので、文言は種類で分ける
          知らせる(
            読み取りの種類 === 'record' ? '画像から記録を読み取りました' : '画像から立ち順を登録しました'
          );
          ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success);
        }}
      />
      <ArrowLocationPopover
        visible={!!activeArrowLocationEdit}
        onClose={() => setActiveArrowLocationEdit(null)}
        archerId={activeArrowLocationEdit?.archerId}
        shotIndex={activeArrowLocationEdit?.shotIndex}
        currentMark={activeArrowLocationEdit?.currentMark}
        arrowLocations={activeArrowLocationEdit?.arrowLocations}
      />
      {/* 区切りにチーム名を付ける窓。リーグで大学名を出すため。 */
      /* 区切りより左（並びでは後ろ）がそのチームになるので、 */
      /* 1回入れれば複数人に付く */}
      <チーム名の窓
        区切りにチーム名を付ける={区切りにチーム名を付ける}
        チーム名を付ける区切り={チーム名を付ける区切り}
        setチーム名を付ける区切り={setチーム名を付ける区切り}
        チーム名の下書き={チーム名の下書き}
        setチーム名の下書き={setチーム名の下書き}
      />
    </View>
  );
};
Object.defineProperty(exports, '__esModule', { value: true });
exports.RecordScreen = RecordScreen;
