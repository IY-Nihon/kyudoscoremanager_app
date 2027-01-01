'use strict';

const 学 = require('./gakunen');
const { use見ている年度, 初めに見る年度 } = require('./kikanNoHashi');
const 検索 = require('./kensaku');

const { 色: 基本色 } = require('./iro.js');
const タグの並べ方 = require('./tagNarabi');
const React = require('react');
const { View, Text, FlatList, TouchableOpacity, TextInput, Modal, ScrollView, Pressable } = require('./rn');
const { IS_WEB } = require('./IS_WEB');
const 案内 = require('./TutorialGuide');
// 「自分が写っているか」の判定。案内の見本を出すかどうかにも同じものを使う
const { 自分の射手か, 自分の記録か } = require('./syncRules');
const { useScoreStore } = require('./useScoreStore');
const 役の決まり = require('./yaku');
const { use引いて更新 } = require('./hikiOroshi');
const { 控えを読む, 控えを書く, 控えの値, use位置の控え } = require('./yominaoshiHikae');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
const { newArcher, newSeparator, newTotalCalculator } = require('./archerFactory');
const { 隣の鍵, 受け持つ人の鍵, 移った人の鍵をそろえる } = require('./tachiNoKagi');
const { ArcherColumnView } = require('./ArcherColumnView');
const { LabelColumn } = require('./LabelColumn');
const 組 = require('./teamGrouping');
const 窓 = require('./AppDialog');
const 航 = require('@react-navigation/native');
const { UIConfig } = require('./uiConfig');
const Icons = require('./ionicons-only');
const ExpoHaptics = require('expo-haptics');
const { EditSessionModal } = require('./EditSessionModal');
// 戻るボタンで記録詳細を閉じる（窓は src/rn.js の Modal が同じことをする）
const { 戻るで閉じる } = require('./backToClose');
const Alert = require('./alertBridge').default;
const { 押しやすく } = require('./oshiyasuku');
const { ArcherActionModal } = require('./ArcherActionModal');
const { ManualSubstitutionModal } = require('./ManualSubstitutionModal');
const { formatMemberName } = require('./formatMemberName');
const { use横流し } = require('./yokoNagashi');
const { 列の見立てを作る } = require('./retsuNoMitate');
const { 名の欄の読み } = require('./a11yLabels');
// 計の列を押して見せ方が変わったら帯で知らせる（記録画面と同じ）
const { 計の見せ方の帯 } = require('./keiNoMisekataObi');
// 見た目の決まりは別のファイル（2026-10-05）
const { styles } = require('./historyStyles');
// ゴミ箱の窓（戻す・まとめて消す・中身を見る）は別のファイル（2026-10-05）
const { ゴミ箱の中身の窓, 知らせる: ゴミ箱の知らせ, ゴミ箱に在る数 } = require('./HistoryTrash');
const { useAIの下の余白 } = require('./aiNoKado');
const { use横長 } = require('./yokonaga');
const 仕切り線 = () => <View style={{ height: 1, backgroundColor: 基本色.地_濃い, marginLeft: 16 }} />;
/** 記録の archers を並びにする（古い記録は配列でなく、番号を鍵にした入れ物のことがある）。空きは落とす */
const 並びにする = (値) =>
  値
    ? Array.isArray(値)
      ? 値.filter(Boolean)
      : typeof 値 === 'object'
        ? Object.values(値).filter(Boolean)
        : []
    : [];
/**
 * 表に渡す射手の形。元の射手が同じなら同じ物を返す（列は渡された物が同じなら描き直さない。毎回作ると、いつも全部描き直す）
 * @type {WeakMap<object, {本数: number, 形: any}>}
 */
const 整えた控え = new WeakMap();
const 整えた射手 = (/** @type {any} */ 射手, /** @type {number} */ 本数) => {
  const 物か = 射手 && typeof 射手 === 'object';
  const 前 = 物か ? 整えた控え.get(射手) : null;
  if (前 && 前.本数 === 本数) return 前.形;
  const 形 = Object.assign({}, 射手, {
    marks: Array.isArray(射手.marks)
      ? 射手.marks
      : 射手.marks
        ? Object.values(射手.marks)
        : Array(本数).fill(''),
    lockedBlocks: 射手.lockedBlocks || {},
    isSeparator: 射手.isSeparator || false,
    isTotalCalculator: 射手.isTotalCalculator || false,
    isGuest: 射手.isGuest || false,
  });
  if (物か) 整えた控え.set(射手, { 本数, 形 });
  return 形;
};
/** 月の札の「すべて」（年度を一続きで見る）のときの 見ている月 の値 */
const 月すべて = 'すべて';

const HistoryScreen = () => {
  // 上から引っ張って更新（src/hikiOroshi.js）。雲から取り直す
  const 引く = use引いて更新(() => useScoreStore.getState().雲から取り直す());
  // いちばん下の人が AI のボタンに隠れないよう、一覧の下を空ける（ボタンが下にあるときだけ）
  const 下の余白 = useAIの下の余白();
  const 横長 = use横長();
  const 位置の控え = use位置の控え('履歴の位置', 引く.ref, undefined, 下の余白);
  const {
    members,
    myMemberId,
    sessions,
    trash,
    isAdminMode,
    setAdminMode,
    historyViewMode,
    setHistoryViewMode,
    selectedHistorySessionId,
    setSelectedHistorySessionId,
    viewScale,
    deleteSession,
    deleteMultipleSessions,
    restoreSession,
    emptyTrash,
    updateSession: 記録をそのまま直す,
    historySelectedTags,
    historyTagLogic = 'AND',
    setHistorySelectedTags,
    toggleHistoryTag,
    setHistoryTagLogic,
    focusedMemberId,
    setFocusedMemberId,
    横に並べる = false,
    set横に並べる,
    履歴の記録を記録画面で開く,
  } = 案内.use見本を重ねる(
    useストアの一部([
      'members',
      'myMemberId',
      'sessions',
      'trash',
      'isAdminMode',
      'setAdminMode',
      'historyViewMode',
      'setHistoryViewMode',
      'selectedHistorySessionId',
      'setSelectedHistorySessionId',
      'viewScale',
      'deleteSession',
      'deleteMultipleSessions',
      'restoreSession',
      'emptyTrash',
      'updateSession',
      'historySelectedTags',
      'historyTagLogic',
      'setHistorySelectedTags',
      'toggleHistoryTag',
      'setHistoryTagLogic',
      'focusedMemberId',
      'setFocusedMemberId',
      '横に並べる',
      'set横に並べる',
      '履歴の記録を記録画面で開く',
    ])
  );
  // （下の 見ている記録 などより前に置く。後ろに置くと、使う前に読んで画面が落ちた）
  // できるかは操作の一覧（src/yaku.js）で決める。団体の口座は前のとおり（直すは管理者モード・消すはいつも）、
  // 個人ログインは役の部品で（2026-11-19）
  const 直せる = useScoreStore((状態) => 役の決まり.できるか(状態, '記録を直す'));
  const 消せる = useScoreStore((状態) => 役の決まり.できるか(状態, '記録を消す'));
  const 自分の分だけ = useScoreStore((状態) => 役の決まり.自分の分だけか(状態));
  // 雲にある記録は、オフラインの間は直さない（12/12 本人「通信中だけ」。あとで送ると、その間にほかの端末が直した
  // 項目とぶつかる）。この画面で記録を書き換える呼び出しはみなここを通す。止めたら下の札で知らせ、false を返す
  const つながっている = useScoreStore((状態) => !!状態.isNetworkOnline);
  const updateSession = (記録ID, 変更, 止めた文 = 'オフラインのため直せません') => {
    const 店 = useScoreStore.getState();
    if (!店.記録を今直せるか(記録ID)) {
      店.オフラインで止めたと知らせる(止めた文);
      return false;
    }
    // 窓を開いているあいだに、ほかの端末が削除した記録（前は保存を押しても何も起きなかった。12/31）
    if (!店.sessions.some((記録) => 記録 && 記録.id === 記録ID)) {
      Alert.alert('保存できません', 'この記録は、編集しているあいだに削除されたため、保存できません');
      return false;
    }
    記録をそのまま直す(記録ID, 変更);
    return true;
  };
  const 航路 = 航.useNavigation();
  // タグと月の並びは横に流す。パソコンの車の動きは横に読み替える
  const タグの横流し = use横流し();
  const 月の横流し = use横流し();
  // 選んでいる月（今の月）が右に隠れるときは、見える所まで送る（12/30 本人「うん」。縦向きも）
  const 月の札 = React.useCallback(
    (札) => {
      if (!札 || typeof requestAnimationFrame !== 'function') return;
      requestAnimationFrame(() => {
        let 列 = 札.parentElement;
        while (列 && 列.scrollWidth <= 列.clientWidth + 1) 列 = 列.parentElement;
        // 縦の一覧まで上がったら（月が全部入っている）何もしない
        if (!列 || !/auto|scroll/.test(getComputedStyle(列).overflowX)) return;
        const 枠 = 列.getBoundingClientRect();
        const 中 = 札.getBoundingClientRect();
        if (中.left < 枠.left || 中.right > 枠.right - 16)
          列.scrollLeft += 中.left + 中.width / 2 - (枠.left + 枠.width / 2);
      });
    },
    [横長]
  );
  const 自分の名前 = useScoreStore((状態) => 状態.myMemberName) || '';
  // 年度の区切りは団体の「年度の始まり」の月で決まる（学.年度 が読む）。変えたら一覧も札も作り直す
  const 年度の始まりの月 = useScoreStore((状態) => 状態.yearStartMonth);
  // 読み込み直したときは、検索の文と見ていた年度・月・位置を戻す（src/yominaoshiHikae.js。2026-11-22 本人）
  const 控え = React.useMemo(() => 控えを読む('履歴') || {}, []);
  const [検索の文, 検索の文を置く] = React.useState(() =>
    控えの値(控え, '検索の文', '', (/** @type {any} */ 値) => typeof 値 === 'string')
  );
  // 選んでいない間は、今年度（記録がまだ無ければ前の年度）の、いちばん新しい月を見る（'' は選んでいない）
  const [選んだ月, 月を選ぶ] = React.useState(() =>
    控えの値(控え, '選んだ月', '', (/** @type {any} */ 値) => typeof 値 === 'string')
  );
  const [年度の窓, 年度の窓を出す] = React.useState(false);
  const [選択中, 選択中を置く] = React.useState(false);
  const [選んだ記録, 選んだ記録を置く] = React.useState(new Set());
  const [ゴミ箱の窓, ゴミ箱の窓を出す] = React.useState(false);
  const [ゴミ箱を編集中, ゴミ箱を編集中を置く] = React.useState(false);
  const [ゴミ箱で選んだ, ゴミ箱で選んだを置く] = React.useState(new Set());
  const [管理者の品書き, 管理者の品書きを出す] = React.useState(false);
  const [記録の情報の窓, 記録の情報の窓を出す] = React.useState(false);
  const [削除の確認, 削除の確認を出す] = React.useState(false);
  const [消す記録ID, 消す記録IDを置く] = React.useState(null);
  const [人の窓, 人の窓を出す] = React.useState(false);
  const [選んだ射手ID, 選んだ射手IDを置く] = React.useState(null);
  const [選んだ射手の順, 選んだ射手の順を置く] = React.useState(0);
  const [交代の窓, 交代の窓を出す] = React.useState(false);
  // ゴミ箱から開いて見ている記録の id。ゴミ箱の中は見るだけ（直す・消す・
  // 前後へ送るは出さない）で、画面にもゴミ箱の中だと分かる帯を出す
  const [ゴミ箱の記録, setゴミ箱の記録] = React.useState(null);
  const 上の横流し = React.useRef(null);
  const 下の横流し = React.useRef(null);
  // パソコンのマウスの車でも表を横へ流す（縦に流せないときだけ。流せるときは横の棒の上で回したときだけ。src/yokoNagashi.js）
  const 縦の流し = React.useRef(null);
  const 上の横の手 = use横流し({ 写す先: 上の横流し, 縦の流し, 棒あり: true });
  const 下の横の手 = use横流し({ 写す先: 下の横流し, 縦の流し });
  const 横並びの縦 = React.useRef(null);
  const 横並びの横の手 = use横流し({ 縦の流し: 横並びの縦, 棒あり: true });
  const 上に合わせる = (出来事) => {
    const 横の位置 = 出来事.nativeEvent.contentOffset.x;
    下の横流し.current?.scrollTo({ x: 横の位置, animated: false });
  };
  const 下に合わせる = (出来事) => {
    const 横の位置 = 出来事.nativeEvent.contentOffset.x;
    上の横流し.current?.scrollTo({ x: 横の位置, animated: false });
  };
  const 見ている記録 = React.useMemo(() => {
    const 部員ID = myMemberId;
    const 名前 = 自分の名前;
    const 記録 =
      sessions.find((記録1件) => 記録1件.id === selectedHistorySessionId) ||
      // ゴミ箱から開いたときだけ、ゴミ箱の中も探す
      (ゴミ箱の記録 && ゴミ箱の記録 === selectedHistorySessionId
        ? trash.find((記録1件) => 記録1件 && 記録1件.id === selectedHistorySessionId)
        : null) ||
      null;
    if (記録 && 自分の分だけ && 部員ID) {
      // 判定は syncRules の 自分の射手か に出した。ここは交代の判定で
      // 射手ではなく記録のほうを見ていて、交代で入った自分を拾えず、
      // すぐ下の mySessions とも食い違っていた
      const 自分か = (射手) => 自分の射手か(射手, 部員ID, 名前);
      const 自分 = 記録.archers.find(自分か);
      return Object.assign({}, 記録, {
        archers: 記録.archers.filter(自分か),
        archerNames: [自分?.name || '自分'].filter(Boolean),
      });
    }
    return 記録;
  }, [sessions, trash, selectedHistorySessionId, ゴミ箱の記録, 自分の分だけ, myMemberId, 自分の名前]);
  // いま見ている記録がゴミ箱の中か。復元されて記録に戻ったら、ふつうの詳細になる
  const ゴミ箱を見ている =
    !!見ている記録 &&
    !!ゴミ箱の記録 &&
    見ている記録.id === ゴミ箱の記録 &&
    !sessions.some((記録1件) => 記録1件 && 記録1件.id === 見ている記録.id) &&
    trash.some((記録1件) => 記録1件 && 記録1件.id === 見ている記録.id);
  // 表の ○× とロックを押して直せるか。ゴミ箱の中の記録は見るだけ（帯にもそう書いてある。2026-12-03 本人）
  const 表を直せる = 直せる && !ゴミ箱を見ている;
  // 記録詳細から一覧へ戻る（画面の「戻る」と同じ）。ゴミ箱から来たなら、ゴミ箱へ戻す
  const 一覧へ戻る = () => {
    setHistoryViewMode('list');
    if (ゴミ箱を見ている) {
      setゴミ箱の記録(null);
      ゴミ箱の窓を出す(true);
    } else if (!見ている記録) setゴミ箱の記録(null);
  };
  // 戻るボタンでも記録詳細を閉じる。閉じないと前のタブへ移り、履歴は詳細のまま残る（src/backToClose.js）
  戻るで閉じる(historyViewMode === 'detail', 一覧へ戻る, true);
  const mySessions = React.useMemo(() => {
    let 一覧 = sessions || [];
    const 部員ID = myMemberId;
    const 名前 = 自分の名前;
    if (自分の分だけ && 部員ID) {
      一覧 = 一覧.filter((記録) => 自分の記録か(記録, 部員ID, 名前));
    }
    return 一覧;
  }, [sessions, 自分の分だけ, myMemberId, 自分の名前]);
  /** 記録のある年度（新しい順）。今年度の記録がまだ無ければ、今年度は入らない */
  const 記録の年度 = React.useMemo(() => {
    const 集めた = new Set();
    mySessions.forEach((記録) => {
      const 日時 = typeof 記録.date === 'number' ? 記録.date : Number(記録.date);
      if (!isNaN(日時)) 集めた.add(学.年度(new Date(日時)));
    });
    return Array.from(集めた).sort((甲, 乙) => 乙 - 甲);
  }, [mySessions, 年度の始まりの月]);
  const {
    年度: 見ている年度,
    置く: 見ている年度を置く,
    控える値: 選んだ年度,
  } = use見ている年度(
    控えの値(
      控え,
      '選んだ年度',
      null,
      (/** @type {any} */ 値) => typeof 値 === 'number' && Number.isFinite(値)
    ),
    記録の年度
  );
  React.useEffect(() => {
    控えを書く('履歴', { 検索の文, 選んだ月, 選んだ年度 });
  }, [検索の文, 選んだ月, 選んだ年度]);
  const 年度の一覧 = 記録の年度.length ? 記録の年度 : [見ている年度];
  const ゴミ箱の選択を切り替える = (id) => {
    const 次 = new Set(ゴミ箱で選んだ);
    if (次.has(id)) 次.delete(id);
    else 次.add(id);
    ゴミ箱で選んだを置く(次);
  };
  const 記録を押した = (記録) => {
    if (選択中) {
      const 次 = new Set(選んだ記録);
      if (次.has(記録.id)) {
        次.delete(記録.id);
      } else {
        次.add(記録.id);
      }
      選んだ記録を置く(次);
      return;
    }
    setSelectedHistorySessionId(記録.id);
    setHistoryViewMode('detail');
    ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
  };
  const タグの一覧 = React.useMemo(() => {
    const 集めた = new Set();
    mySessions.forEach((記録) => {
      if (記録.tags && Array.isArray(記録.tags)) 記録.tags.forEach((タグ) => 集めた.add(タグ));
    });
    return Array.from(集めた);
  }, [mySessions]);
  // どの記録にも無くなったタグは、絞り込みから外す（A38）。前は、選んだタグの付いた記録を全部消す・タグを外すと
  // タグの帯（「すべて解除」のある帯）が出なくなるのに絞り込みは効いたままで、履歴がずっと「記録がありません」になった
  React.useEffect(() => {
    if (!historySelectedTags.length) return;
    const 有るタグ = new Set();
    mySessions.forEach((記録) => {
      if (記録 && Array.isArray(記録.tags)) 記録.tags.forEach((タグ) => 有るタグ.add(タグ));
    });
    const 残す = historySelectedTags.filter((タグ) => 有るタグ.has(タグ));
    if (残す.length !== historySelectedTags.length) useScoreStore.getState().setHistorySelectedTags(残す);
  }, [mySessions, historySelectedTags]);
  const 月の一覧 = React.useMemo(() => {
    const 集めた = new Set();
    mySessions.forEach((記録) => {
      const 日付 = new Date(記録.date);
      const 年 = 日付.getFullYear();
      const 月 = 日付.getMonth() + 1;
      if (学.年度(日付) === 見ている年度) 集めた.add(`${年}/${String(月).padStart(2, '0')}`);
    });
    return Array.from(集めた).sort((甲, 乙) => 甲.localeCompare(乙));
  }, [mySessions, 見ている年度, 年度の始まりの月]);
  /** 「2026年度 (2026/04 - 2027/03)」。4 月始まりと決め打ちにすると、ほかの月の団体で区切りと札がずれる */
  const 年度の札 = (年度) => {
    const { 始め, 終わり } = 学.年度の範囲(年度);
    const 年月 = (日) => `${日.getFullYear()}/${String(日.getMonth() + 1).padStart(2, '0')}`;
    return `${年度}年度 (${年月(始め)} - ${年月(終わり)})`;
  };
  React.useEffect(() => {
    // 選んだ年度の記録が無くなった（消した・年度の始まりを変えた）。初めに見る年度へ戻す
    if (記録の年度.length && !記録の年度.includes(見ている年度))
      見ている年度を置く(初めに見る年度(記録の年度, 学.年度(new Date())));
  }, [記録の年度, 見ている年度]);
  // 選んでいない・選んだ月が無くなったときは、いちばん新しい月。「すべて」の札は月が 2 つ以上のときだけ出すので、
  // 1 つしかない年度ではその月に合わせる（「すべて」のままだと、どの札も選ばれていない見た目になった。11/19 の見直し）
  const いちばん新しい月 = 月の一覧[月の一覧.length - 1] || '';
  const 見ている月 =
    (選んだ月 === 月すべて && 月の一覧.length > 1) || 月の一覧.includes(選んだ月)
      ? 選んだ月
      : いちばん新しい月;
  /** いちばん新しい月を押したら「選んでいない」に戻す（次の月の記録が入ったら、そちらを見せる） */
  const 見ている月を置く = (月) => 月を選ぶ(月 === いちばん新しい月 ? '' : 月);
  React.useEffect(() => {
    if (historyViewMode === 'detail' && 見ている記録 && focusedMemberId) {
      const archersList = 並びにする(見ている記録.archers);
      const cellW = UIConfig.cellWidth * viewScale;
      const archerIndex = archersList.findIndex((archer) => {
        if (!archer) return false;
        if (archer.memberId === focusedMemberId) return true;
        if (archer.substitutionIds && Object.values(archer.substitutionIds).includes(focusedMemberId))
          return true;
        return false;
      });
      if (archerIndex !== -1) {
        const targetX = (archersList.length - 1 - archerIndex) * cellW;
        setTimeout(() => {
          上の横流し.current?.scrollTo({ x: targetX, animated: true });
          下の横流し.current?.scrollTo({ x: targetX, animated: true });
          setFocusedMemberId(null);
        }, 300);
      } else {
        setFocusedMemberId(null);
      }
    }
  }, [historyViewMode, 見ている記録, focusedMemberId]);
  // 年度・月・検索で絞った記録（タグでは絞らない）。タグの札の並べ方（今見ている範囲に有るか）にも使う
  const 範囲の記録 = React.useMemo(() => {
    let 元 = mySessions || [];
    return 元
      .filter((記録) => {
        if (!記録) return false;
        const 日時 = typeof 記録.date === 'number' ? 記録.date : Number(記録.date);
        if (isNaN(日時)) return false;
        const 日付 = new Date(日時);
        const 年 = 日付.getFullYear();
        const 月 = 日付.getMonth() + 1;
        const 年度 = 学.年度(日付);
        const 検索中 = 検索の文.trim().length > 0;
        if (!検索中) {
          if (年度 !== 見ている年度) return false;
          // 「すべて」は年度を一続きで見る（2026-11-13 本人）
          if (見ている月 !== 月すべて && `${年}/${String(月).padStart(2, '0')}` !== 見ている月) return false;
        }
        if (検索中) {
          const 当たる = (中身) => 検索.検索に当たる(中身, 検索の文);
          const 射手たち = 記録.archers || [];
          // 列の名前（区切りのチーム名も）と、途中交代で入った人の名前を見る。交代の人を見ないと、その人の名前で
          // 探しても記録が出なかった
          const 名前に有る = (
            Array.isArray(射手たち) ? 射手たち : typeof 射手たち === 'object' ? Object.values(射手たち) : []
          ).some((射手) => [射手?.name, ...Object.values((射手 && 射手.substitutions) || {})].some(当たる));
          if (!(名前に有る || [記録.title, 記録.note, ...検索.日付の言い方(日時)].some(当たる))) return false;
        }
        return true;
      })
      .sort((甲, 乙) => 乙.date - 甲.date);
  }, [mySessions, 検索の文, 見ている月, 見ている年度]);
  const 絞った記録 = React.useMemo(() => {
    if (historySelectedTags.length === 0) return 範囲の記録;
    return 範囲の記録.filter((記録) => {
      const タグたち = 記録.tags || [];
      return historyTagLogic === 'AND'
        ? historySelectedTags.every((タグ) => タグたち.includes(タグ))
        : historySelectedTags.some((タグ) => タグたち.includes(タグ));
    });
  }, [範囲の記録, historySelectedTags, historyTagLogic]);
  // 今見ている範囲の記録に付いているタグ。無いタグは後ろに灰色で出す（押せる。2026-11-13 本人：月を変えても
  // 選んだタグは外さず、その月に無いだけと分かるように）
  // 並べ方と見た目は分析・書き出しと同じ（src/tagNarabi.js）
  const 範囲のタグ = React.useMemo(() => タグの並べ方.範囲のタグを集める(範囲の記録), [範囲の記録]);
  const 並べたタグ = React.useMemo(
    () => タグの並べ方.タグを並べる(タグの一覧, historySelectedTags, 範囲のタグ),
    [タグの一覧, 範囲のタグ, historySelectedTags]
  );
  // 「すべて」のとき、月の変わり目の記録の上に月の見出しを出す。記録の id → 見出しの字
  const 月の見出し = React.useMemo(() => {
    const 表 = new Map();
    if (見ている月 !== 月すべて || 検索の文.trim()) return 表;
    const 数 = new Map();
    const 鍵 = (記録) => {
      const 日付 = new Date(Number(記録.date));
      return `${日付.getFullYear()}年${日付.getMonth() + 1}月`;
    };
    絞った記録.forEach((記録) => 数.set(鍵(記録), (数.get(鍵(記録)) || 0) + 1));
    let 前 = '';
    絞った記録.forEach((記録) => {
      const 今 = 鍵(記録);
      if (今 !== 前) 表.set(記録.id, `${今}  ${数.get(今)}件`);
      前 = 今;
    });
    return 表;
  }, [絞った記録, 見ている月, 検索の文]);
  // 列（ArcherColumnView）は、渡した物が同じなら描き直さない。押したときの手を描くたびに作り直して渡すと、1 マス直すたびに
  // 表のマスを全部描き直していた。いつも同じ手を渡し、中で今の手を呼ぶ（2027-01-01）
  const 今の手 = React.useRef(/** @type {any} */ (null));
  const 印の手 = React.useCallback((...引) => 今の手.current.印を切り替える(...引), []);
  const 鍵の手 = React.useCallback((...引) => 今の手.current.鍵を切り替える(...引), []);
  const 詳細を描く = () => {
    if (!見ている記録)
      return (
        <View style={styles.center}>
          <Text style={styles.emptyText}>記録が見つかりません</Text>
          <TouchableOpacity
            onPress={() => {
              setHistoryViewMode('list');
              setゴミ箱の記録(null);
            }}
            style={{ marginTop: 20 }}
          >
            <Text style={{ color: 基本色.青 }}>一覧に戻る</Text>
          </TouchableOpacity>
        </View>
      );
    const 日付 = new Date(見ている記録.date);
    const 日付の文 = `${日付.getFullYear()}/${String(日付.getMonth() + 1).padStart(2, '0')}/${String(日付.getDate()).padStart(2, '0')}`;
    const 本数 = 見ている記録.shotCount || 8;
    const 射手たち = 並びにする(見ている記録.archers).map((射手) => 整えた射手(射手, 本数));
    // 列ごとの見立て（チームの色・鍵が効くか・射位・計の数）。列には一覧でなくこれを渡す
    const 見立て = 列の見立てを作る(射手たち, 本数, useScoreStore.getState().members);
    const 前後へ = (向き) => {
      const 位置 = 絞った記録.findIndex((記録1件) => 記録1件.id === 見ている記録.id);
      if (位置 !== -1) {
        // 一覧は新しい順。前（prev）は一つ古い記録
        if (向き === 'prev' && 位置 < 絞った記録.length - 1)
          setSelectedHistorySessionId(絞った記録[位置 + 1].id);
        else if (向き === 'next' && 位置 > 0) setSelectedHistorySessionId(絞った記録[位置 - 1].id);
      }
    };
    // 一覧の端では、その向きのボタンを薄くして押せなくする（前は押しても何も起きなかった）
    const いまの位置 = 絞った記録.findIndex((記録1件) => 記録1件.id === 見ている記録.id);
    const 前が無い = いまの位置 === -1 || いまの位置 >= 絞った記録.length - 1;
    const 次が無い = いまの位置 <= 0;
    const 詳細の道具 = (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* 縦横の切り替え。見るだけの人にも要るので、 */
        /* 消す・直すの権限とは別に、いつでも出す */}
        <Pressable
          accessible
          accessibilityRole="button"
          accessibilityLabel={横に並べる ? '縦へ（縦に並べる）' : '横へ（横に並べる）'}
          aria-label={横に並べる ? '縦へ（縦に並べる）' : '横へ（横に並べる）'}
          onPress={() => set横に並べる && set横に並べる(!横に並べる)}
          style={({ hovered }) => [
            { padding: 4, borderRadius: 20, alignItems: 'center', marginRight: 8 },
            hovered && { backgroundColor: 'rgba(0,122,255,0.05)' },
          ]}
        >
          <Icons.Ionicons
            name={横に並べる ? 'phone-portrait-outline' : 'phone-landscape-outline'}
            size={20}
            color={基本色.灰}
          />
          <Text style={{ fontSize: 9, color: 基本色.灰, marginTop: 1 }}>{横に並べる ? '縦へ' : '横へ'}</Text>
        </Pressable>
        {/* 削除（消す）と記録の道具（直す・管理者モード）は別々に出す。「直す」だけの役にも ≡ を出す（2026-12-03 本人） */}
        {!ゴミ箱を見ている && (
          <>
            {消せる && (
              <Pressable // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
                accessible
                accessibilityRole="button"
                accessibilityLabel="この記録を削除"
                aria-label="この記録を削除"
                onPress={() => {
                  消す記録IDを置く(見ている記録.id);
                  削除の確認を出す(true);
                }}
                style={({ hovered }) => [
                  { padding: 4, borderRadius: 20 },
                  hovered && { backgroundColor: 'rgba(255,59,48,0.05)' },
                ]}
              >
                <Icons.Ionicons name="trash-outline" size={22} color={基本色.赤} />
              </Pressable>
            )}
            {直せる && (
              <Pressable
                onPress={() => 管理者の品書きを出す(true)}
                // 絵だけのボタン。読み上げと検査のために名前を付ける
                accessible
                accessibilityRole="button"
                accessibilityLabel="記録の道具"
                aria-label="記録の道具"
                style={({ hovered }) => [
                  { marginLeft: 消せる ? 16 : 0, padding: 4, borderRadius: 20 },
                  hovered && { backgroundColor: 'rgba(0,122,255,0.05)' },
                ]}
              >
                <Icons.Ionicons name="menu" size={26} color={基本色.青} />
              </Pressable>
            )}
          </>
        )}
      </View>
    );
    return (
      <View style={styles.detailContainer}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingTop: IS_WEB ? 0 : 12,
            paddingBottom: 横長 ? 4 : 12,
            backgroundColor: 基本色.白,
            borderBottomWidth: 1,
            borderBottomColor: 基本色.地,
          }}
        >
          <Pressable // ゴミ箱から来たなら、ゴミ箱へ戻す
            onPress={一覧へ戻る}
            style={({ hovered }) => [
              { flexDirection: 'row', alignItems: 'center', paddingRight: 12, borderRadius: 8, padding: 4 },
              hovered && { backgroundColor: 'rgba(0,122,255,0.05)' },
            ]}
          >
            <Icons.Ionicons name="chevron-back" size={24} color={基本色.青} />
            <Text style={{ fontSize: 17, color: 基本色.青 }}>戻る</Text>
          </Pressable>
          {/* 横向きでは「記録詳細」の代わりに日付と題を出し、下の段を無くす。表が 2 行しか見えなかった（12/30 本人「うん」） */}
          <Text
            testID="記録詳細の題"
            role="heading"
            aria-level={1}
            numberOfLines={横長 ? 2 : undefined}
            style={[
              { fontSize: 17, fontWeight: 'bold', color: 基本色.黒, flex: 1, textAlign: 'center' },
              横長 && { fontSize: 16, textAlign: 'left', marginLeft: 8 },
            ]}
          >
            {横長
              ? [日付の文, 見ている記録.title].filter(Boolean).join('　')
              : ゴミ箱を見ている
                ? 'ゴミ箱の記録'
                : '記録詳細'}
          </Text>
          {横長 && <View style={{ marginHorizontal: 16 }}>{詳細の道具}</View>}
          {/* 前後へ送るのは一覧の並び。ゴミ箱の中では出さない（幅だけ残して題を中央に保つ） */}
          {ゴミ箱を見ている ? (
            <View style={{ width: 横長 ? 0 : 72 }} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pressable
                aria-label="前の記録"
                onPress={() => 前後へ('prev')}
                disabled={前が無い}
                style={({ hovered }) => [
                  { padding: 4, borderRadius: 20 },
                  前が無い && { opacity: 0.3 },
                  hovered && !前が無い && { backgroundColor: 'rgba(0,122,255,0.05)' },
                ]}
              >
                <Icons.Ionicons name="chevron-back" size={24} color={基本色.青} />
              </Pressable>
              <Pressable
                aria-label="次の記録"
                onPress={() => 前後へ('next')}
                disabled={次が無い}
                style={({ hovered }) => [
                  { padding: 4, borderRadius: 20 },
                  次が無い && { opacity: 0.3 },
                  hovered && !次が無い && { backgroundColor: 'rgba(0,122,255,0.05)' },
                ]}
              >
                <Icons.Ionicons name="chevron-forward" size={24} color={基本色.青} />
              </Pressable>
            </View>
          )}
        </View>
        {/* ゴミ箱の中の記録だと分かる帯。見るだけで、直す道具は出さない。 */
        /* 復元と完全な削除はここからもできる（見てから決めるのが自然な流れ） */}
        {ゴミ箱を見ている && (
          <View testID="ゴミ箱の帯" style={styles.trashBanner}>
            <Icons.Ionicons name="trash-outline" size={18} color={基本色.白} />
            <Text style={styles.trashBannerText}>ゴミ箱の中の記録です。見るだけで、編集できません</Text>
            {消せる && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="この記録を復元する"
                aria-label="この記録を復元する"
                onPress={() => {
                  const 戻る数 = ゴミ箱に在る数([見ている記録.id]);
                  restoreSession(見ている記録.id);
                  setゴミ箱の記録(null);
                  ゴミ箱の知らせ(戻る数, '戻しました');
                  ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                }}
                style={({ hovered }) => [styles.trashBannerBtn, hovered && { opacity: 0.85 }]}
              >
                <Text style={styles.trashBannerBtnText}>復元</Text>
              </Pressable>
            )}
            {/* 完全に削除もここから。一覧の「選んで削除」と同じ道（deleteTrashItems）を通し、 */
            /* 消したあとはゴミ箱の一覧へ戻る（使う人の要望 2026-09-17） */}
            {消せる && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="この記録を完全に削除する"
                aria-label="この記録を完全に削除する"
                onPress={() => {
                  if (!見ている記録) return;
                  const id = 見ている記録.id;
                  窓.出す(
                    '完全に削除',
                    'この記録をゴミ箱からも削除します。元に戻せません。よろしいですか？',
                    [
                      { text: 'キャンセル', style: 'cancel' },
                      {
                        text: '削除',
                        style: 'destructive',
                        onPress: () => {
                          const 消える数 = ゴミ箱に在る数([id]);
                          useScoreStore.getState().deleteTrashItems([id]);
                          setゴミ箱の記録(null);
                          setHistoryViewMode('list');
                          ゴミ箱の窓を出す(true);
                          ゴミ箱の知らせ(消える数, '完全に削除しました');
                        },
                      },
                    ]
                  );
                }}
                style={({ hovered }) => [
                  styles.trashBannerBtn,
                  { backgroundColor: 基本色.赤 },
                  hovered && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.trashBannerBtnText, { color: 基本色.白 }]}>完全に削除</Text>
              </Pressable>
            )}
          </View>
        )}
        {(!横長 || !!見ている記録.note) && (
          <View
            style={{
              paddingHorizontal: 16,
              paddingVertical: 横長 ? 4 : 12,
              backgroundColor: 基本色.地_F9F9F9,
            }}
          >
            {!横長 && (
              <>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <Text style={styles.detailDate}>{日付の文}</Text>
                  {詳細の道具}
                </View>
                {!!見ている記録.title && <Text style={styles.detailTitle}>{見ている記録.title}</Text>}
              </>
            )}
            {!!見ている記録.note && (
              <View
                style={{
                  marginTop: 横長 ? 0 : 8,
                  padding: 横長 ? 4 : 8,
                  backgroundColor: 基本色.白,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: 基本色.地_濃い,
                }}
              >
                <Text style={{ fontSize: 13, color: 基本色.文字_二 }}>{見ている記録.note}</Text>
              </View>
            )}
          </View>
        )}
        <View style={[styles.detailTableArea, { justifyContent: 'center', alignItems: 'center' }]}>
          <View style={{ flexDirection: 'column', maxWidth: '100%', maxHeight: '100%' }}>
            {横に並べる ? (
              // ── 横に並べた表 ──
              // 記録画面の横並びと同じ形。名前を左に固定し、○×は右へ伸びる。
              // 部品（LabelColumn / ArcherColumnView）は縦と同じものを、
              // 横並びの印を付けて使う
              <ScrollView
                ref={横並びの縦}
                showsVerticalScrollIndicator={false}
                bounces={false}
                style={{ flexGrow: 0 }}
              >
                <View style={{ flexDirection: 'row', minWidth: '100%' }}>
                  <View style={{ backgroundColor: 基本色.地, zIndex: 10 }}>
                    <View
                      style={{
                        width: 100 * viewScale,
                        height: UIConfig.cellHeight * viewScale,
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: 基本色.地,
                        borderTopWidth: 1.5,
                        borderTopColor: 基本色.黒,
                        borderBottomWidth: 3,
                        borderBottomColor: 基本色.黒,
                        borderRightWidth: 1.5,
                        borderRightColor: 基本色.黒,
                      }}
                    >
                      <Text style={{ fontSize: 13 * viewScale, fontWeight: 'bold', color: 基本色.文字_二 }}>
                        名
                      </Text>
                    </View>
                    {射手たち.map((射手, 順) => (
                      <View
                        key={typeof 射手.id === 'string' ? `名-${射手.id}` : `名-${順}`}
                        style={{
                          width: 100 * viewScale,
                          height:
                            (射手.isSeparator ? UIConfig.separatorWidth : UIConfig.cellHeight) * viewScale,
                          justifyContent: 'center',
                          alignItems: 'center',
                          backgroundColor: 射手.isTotalCalculator ? 'rgba(0,122,255,0.05)' : 基本色.地,
                          borderBottomWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 1,
                          borderBottomColor: 基本色.黒,
                          borderRightWidth: 1.5,
                          borderRightColor: 基本色.黒,
                          // 余白も表示の大きさに合わせる（25% で中身が隣の行へはみ出した）
                          paddingHorizontal: 4 * viewScale,
                          // チームの色。横のときは名前の左に細い帯で出す
                          ...(見立て[順].チームの色
                            ? { borderLeftWidth: 3 * viewScale, borderLeftColor: 見立て[順].チームの色 }
                            : null),
                        }}
                      >
                        {射手.isSeparator ? (
                          組.区切りのチーム名(射手) ? (
                            <Text
                              style={{
                                fontSize: 11 * viewScale,
                                fontWeight: '700',
                                color: 組.チームの色(組.区切りのチーム名(射手)) || 基本色.灰,
                              }}
                              // 横の表の区切りは高さ 35 で 2 行入る。1 行では長い大学名が切れた
                              numberOfLines={2}
                            >
                              {組.区切りのチーム名(射手)}
                            </Text>
                          ) : null
                        ) : (
                          <TouchableOpacity
                            style={{
                              width: '100%',
                              height: '100%',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            aria-label={名の欄の読み(射手, 見立て[順].射位の番, 見立て[順].人数)}
                            onPress={() => 人を選ぶ(射手.id, 順)}
                            disabled={!直せる}
                          >
                            <Text
                              style={{
                                fontSize: 13 * viewScale,
                                color: 射手.name ? 基本色.黒 : 基本色.灰,
                              }}
                              numberOfLines={1}
                            >
                              {射手.isTotalCalculator
                                ? 射手.またぐ合計
                                  ? '総計'
                                  : '合計'
                                : 射手.name
                                  ? formatMemberName(射手.name, members || [])
                                  : '選択'}
                            </Text>
                            {/* ゲストと性別の印。記録画面の横並び・履歴の縦並びと同じ（2027-01-02 本人） */}
                            {射手.isTotalCalculator || !(射手.isGuest || 射手.name) ? null : (
                              <View
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 3 * viewScale,
                                  marginTop: 1 * viewScale,
                                }}
                              >
                                {射手.isGuest ? (
                                  <Text style={{ fontSize: 9 * viewScale, color: 基本色.文字_二 }}>
                                    (ゲスト)
                                  </Text>
                                ) : null}
                                {射手.name ? (
                                  <View
                                    style={{
                                      paddingHorizontal: 4 * viewScale,
                                      paddingVertical: 1 * viewScale,
                                      borderRadius: 10 * viewScale,
                                      backgroundColor:
                                        射手.isGuest || !['男子', '女子'].includes(射手.gender)
                                          ? 基本色.灰
                                          : 射手.gender === '男子'
                                            ? 基本色.青
                                            : 基本色.桃,
                                    }}
                                  >
                                    <Icons.Ionicons name="person" size={9 * viewScale} color={基本色.白} />
                                  </View>
                                ) : null}
                              </View>
                            )}
                          </TouchableOpacity>
                        )}
                      </View>
                    ))}
                  </View>
                  <ScrollView
                    ref={横並びの横の手}
                    horizontal
                    showsHorizontalScrollIndicator
                    style={{ flexGrow: 0, flexShrink: 1 }}
                  >
                    <View style={{ flexDirection: 'column' }}>
                      <LabelColumn shots={本数} 横並び 内訳の枠={見立て[0]?.内訳の枠} />
                      {射手たち.map((射手, 順) => (
                        <ArcherColumnView
                          key={typeof 射手.id === 'string' ? `行-${射手.id}` : `行-${順}`}
                          archer={射手}
                          shots={本数}
                          {...見立て[順]}
                          横並び
                          isReadOnly={!表を直せる}
                          isAdminMode={表を直せる}
                          onToggleMark={印の手}
                          onToggleLock={鍵の手}
                        />
                      ))}
                    </View>
                  </ScrollView>
                </View>
              </ScrollView>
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
                      <LabelColumn shots={本数} 内訳の枠={見立て[0]?.内訳の枠} />
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator
                      style={{ flexGrow: 0, flexShrink: 1 }}
                      ref={上の横の手}
                      onScroll={上に合わせる}
                      scrollEventThrottle={16}
                    >
                      <View style={{ flexDirection: 'row-reverse' }}>
                        {射手たち.map((射手, 順) => (
                          <ArcherColumnView
                            key={typeof 射手.id === 'string' ? 射手.id : `archer-${順}`}
                            archer={射手}
                            shots={本数}
                            {...見立て[順]}
                            isReadOnly={!表を直せる}
                            isAdminMode={表を直せる}
                            onToggleMark={印の手}
                            onToggleLock={鍵の手}
                          />
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                </ScrollView>
                <View
                  style={{
                    height: UIConfig.footerHeight * viewScale,
                    flexDirection: 'row-reverse',
                    borderTopWidth: 1.5,
                    borderTopColor: 基本色.黒,
                  }}
                >
                  <View
                    style={{
                      width: UIConfig.headerWidth * viewScale,
                      justifyContent: 'center',
                      alignItems: 'center',
                      backgroundColor: 基本色.地,
                      borderLeftWidth: 1.5,
                      borderLeftColor: 基本色.黒,
                      borderRightWidth: 1.5,
                      borderRightColor: 基本色.黒,
                    }}
                  >
                    <Text style={{ fontSize: 13 * viewScale, fontWeight: 'bold', color: 基本色.文字_二 }}>
                      名
                    </Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ flexGrow: 0, flexShrink: 1 }}
                    ref={下の横の手}
                    onScroll={下に合わせる}
                    scrollEventThrottle={16}
                  >
                    <View style={{ flexDirection: 'row-reverse' }}>
                      {射手たち.map((射手, 順) => {
                        return (
                          <View
                            key={typeof 射手.id === 'string' ? `footer-${射手.id}` : `footer-${順}`}
                            style={{
                              width:
                                (射手.isSeparator ? UIConfig.separatorWidth : UIConfig.cellWidth) * viewScale,
                              height: UIConfig.footerHeight * viewScale,
                              backgroundColor: 射手.isTotalCalculator ? 'rgba(0,122,255,0.05)' : 基本色.地,
                              borderRightWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 1,
                              borderRightColor: 基本色.黒,
                              borderLeftWidth: 射手.isSeparator || 射手.isTotalCalculator ? 1.5 : 0,
                              borderLeftColor: 基本色.黒,
                              // 余白も表示の大きさに合わせる。4px のままだと 25% でマスの幅（約 7px）を超え、名前の行が上の列とずれた
                              padding: 4 * viewScale,
                              justifyContent: 'center',
                              alignItems: 'center',
                              // チームの色。記録中と同じ見え方にする
                              ...(見立て[順].チームの色
                                ? { borderTopWidth: 3 * viewScale, borderTopColor: 見立て[順].チームの色 }
                                : null),
                            }}
                          >
                            {射手.isSeparator ? (
                              // 区切りに付けたチーム名。保存はされているのに
                              // 履歴では出していなかった
                              組.区切りのチーム名(射手) ? (
                                <Text
                                  style={{
                                    fontSize: 組.区切りの名の字(viewScale, UIConfig).fontSize,
                                    lineHeight: 組.区切りの名の字(viewScale, UIConfig).lineHeight,
                                    fontWeight: '700',
                                    textAlign: 'center',
                                    color: 組.チームの色(組.区切りのチーム名(射手)) || 基本色.灰,
                                  }}
                                  // 記録中と同じく、欄の高さに入るだけ行を使う
                                  numberOfLines={組.区切りの名の字(viewScale, UIConfig).numberOfLines}
                                >
                                  {組.区切りのチーム名(射手)}
                                </Text>
                              ) : null
                            ) : (
                              <TouchableOpacity
                                style={{
                                  alignItems: 'center',
                                  width: '100%',
                                  height: '100%',
                                  justifyContent: 'center',
                                }}
                                aria-label={名の欄の読み(射手, 見立て[順].射位の番, 見立て[順].人数)}
                                onPress={() => 人を選ぶ(射手.id, 順)}
                                disabled={!直せる}
                              >
                                <Text
                                  style={{
                                    fontSize: 14 * viewScale,
                                    fontWeight: '400',
                                    color: 射手.name ? 基本色.黒 : 基本色.灰,
                                  }}
                                  numberOfLines={2}
                                >
                                  {射手.isTotalCalculator
                                    ? 射手.またぐ合計
                                      ? '総計'
                                      : '合計'
                                    : 射手.name
                                      ? formatMemberName(射手.name, members || [])
                                      : '選択'}
                                </Text>
                                {射手.isGuest ? (
                                  <Text
                                    style={{
                                      fontSize: 9 * viewScale,
                                      color: 基本色.文字_二,
                                      marginTop: 2 * viewScale,
                                    }}
                                  >
                                    (ゲスト)
                                  </Text>
                                ) : null}
                                {射手.isTotalCalculator || 射手.name === '' ? null : (
                                  <View
                                    style={{
                                      marginTop: 2 * viewScale,
                                      paddingHorizontal: 4 * viewScale,
                                      paddingVertical: 2 * viewScale,
                                      borderRadius: 10 * viewScale,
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
                                    <Icons.Ionicons name="person" size={10 * viewScale} color={基本色.白} />
                                  </View>
                                )}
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
        </View>
        <計の見せ方の帯 />
      </View>
    );
  };
  const 記録の行 = ({ item }) => {
    const 日付 = new Date(item.date);
    const 日付の文 = `${日付.getFullYear()}/${String(日付.getMonth() + 1).padStart(2, '0')}/${String(日付.getDate()).padStart(2, '0')}`;
    const 人数 = 並びにする(item.archers).filter(
      (射手) => !射手.isSeparator && !射手.isTotalCalculator
    ).length;
    const 選ばれている = 選んだ記録.has(item.id);
    return (
      <Pressable
        style={({ hovered }) => [
          styles.recordItem,
          選択中 && 選ばれている && { backgroundColor: 'rgba(0,122,255,0.1)' },
          hovered && !選ばれている && { backgroundColor: 'rgba(0,122,255,0.05)' },
          IS_WEB && { cursor: 'pointer' },
        ]}
        aria-pressed={選択中 ? 選ばれている : undefined}
        onPress={() => 記録を押した(item)}
      >
        {選択中 && (
          <View style={{ marginRight: 12 }}>
            <Icons.Ionicons
              name={選ばれている ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={選ばれている ? 基本色.青 : 基本色.灰_薄い}
            />
          </View>
        )}
        <View style={styles.itemLeft}>
          <View style={styles.titleRow}>
            <Text style={styles.itemDateText}>{日付の文}</Text>
            {!!item.title && (
              <Text style={styles.itemTitleText}>
                {' ['}
                {item.title}]
              </Text>
            )}
            <Icons.Ionicons
              name={item.syncStatus === '未同期' ? 'cloud-upload-outline' : 'cloud-done-outline'}
              size={14}
              color={item.syncStatus === '未同期' ? 基本色.橙 : 基本色.青}
              style={{ marginLeft: 6 }}
            />
            {!item.includeInStats && (
              <View
                style={{
                  backgroundColor: 基本色.灰_濃い,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 4,
                  marginLeft: 8,
                }}
              >
                <Text style={{ color: 基本色.白, fontSize: 10, fontWeight: 'bold' }}>統計除外</Text>
              </View>
            )}
          </View>
          <Text style={styles.itemSubText}>
            {'矢数: '}
            {item.shotCount}
            {'本 '}
            {!!item.note && (
              <Text style={{ color: 基本色.橙_文字 }}>
                {' \ud83d\uddd3\ufe0f '}
                {item.note}
              </Text>
            )}
          </Text>
          {item.tags && item.tags.length > 0 && (
            <View style={styles.itemTagsContainer}>
              {item.tags.map((タグ, 番) => (
                <View
                  key={typeof タグ === 'string' ? `tag-${タグ}-${番}` : `tag-obj-${番}`}
                  style={styles.itemTagChip}
                >
                  <Text style={styles.itemTagText}>
                    {typeof タグ === 'string' ? タグ.replace(/^#/, '') : String(タグ)}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
        <View style={styles.itemRight}>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{人数}人</Text>
          </View>
          {!選択中 && <Icons.Ionicons name="chevron-forward" size={18} color={基本色.灰_薄い} />}
        </View>
      </Pressable>
    );
  };
  const ゴミ箱を開く = () => {
    ゴミ箱の窓を出す(true);
  };
  // 編集（選ぶ）を始めるときも終えるときも、選んだものは空にする
  const 選択を切り替える = () => {
    選択中を置く(!選択中);
    選んだ記録を置く(new Set());
  };
  // 選んだあとで月や検索を変えると、選んだ記録が一覧から消えたまま残る。まとめて移すまえに件数で知らせる
  //（選んでいる間にほかの端末が消した記録は数えない）
  const 消せる選択 = (sessions || []).filter((記録) => 記録 && 選んだ記録.has(記録.id));
  const 一覧に無い選択 = 消せる選択.filter((記録) => !絞った記録.includes(記録)).length;
  const 選んだ記録を消す = () => {
    if (消せる選択.length) 削除の確認を出す(true);
  };
  const 印を切り替える = (射手ID, 番) => {
    if (!見ている記録 || !表を直せる) return;
    const 直した = 見ている記録.archers.map((射手) => {
      if (射手.id === 射手ID) {
        const 印 = [...射手.marks];
        const 前の印 = 印[番];
        印[番] = 前の印 === '' ? '○' : 前の印 === '○' ? '\xd7' : '';
        return Object.assign({}, 射手, { marks: 印 });
      }
      return 射手;
    });
    updateSession(見ている記録.id, { archers: 直した });
  };
  const 鍵を切り替える = (射手ID, 塊) => {
    if (!見ている記録 || !表を直せる) return;
    const 元 = 見ている記録.archers || [];
    const 押した列 = 元.findIndex((射手) => 射手.id === 射手ID);
    if (押した列 === -1) return;
    const その射手 = 元[押した列];
    const 掛ける = !その射手.lockedBlocks?.[塊];
    let 塊の頭 = 押した列;
    for (; 塊の頭 > 0 && 元[塊の頭 - 1] && !元[塊の頭 - 1].isSeparator && !元[塊の頭 - 1].isTotalCalculator;)
      塊の頭--;
    const 直した = 元.map((射手, 番) => {
      if (番 >= 塊の頭 && 番 <= 押した列) {
        const 鍵の表 = Object.assign({}, 射手.lockedBlocks || {});
        鍵の表[塊] = 掛ける;
        return Object.assign({}, 射手, { lockedBlocks: 鍵の表 });
      }
      return 射手;
    });
    updateSession(見ている記録.id, { archers: 直した });
  };
  今の手.current = { 印を切り替える, 鍵を切り替える };
  const 部員を当てる = (射手ID, 部員) => {
    if (!見ている記録) return;
    const 直した = 見ている記録.archers.map((射手) =>
      射手.id === 射手ID
        ? Object.assign({}, 射手, {
            name: 部員.name,
            memberId: 部員.id,
            gender: 部員.gender,
            grade: 部員.grade,
            // 弓力も当てた人のものにする（記録画面の selectMemberForArcher と同じ）。
            // 前の人の弓力が残ると、弓力ごとの成績に別の人の弓が混ざる
            bowWeight: 部員.bowWeight || '',
            isGuest: false,
          })
        : 射手
    );
    updateSession(見ている記録.id, { archers: 直した });
  };
  // 途中交代を、いま見ている記録に書く。記録画面の setSubstitution は盤面（記録画面）を
  // 書き換えるので、履歴から使うと見ている記録には残らず、記録画面のほうが変わっていた
  const 交代を書く = (射手ID, 番, 名前, 部員ID) => {
    if (!見ている記録 || !直せる) return;
    const 直した = 見ている記録.archers.map((射手) => {
      if (!射手 || 射手.id !== 射手ID) return 射手;
      const 交代 = Object.assign({}, 射手.substitutions || {});
      const 交代の部員 = Object.assign({}, 射手.substitutionIds || {});
      if (名前 !== '') {
        交代[番] = 名前;
        if (部員ID) 交代の部員[番] = 部員ID;
        else delete 交代の部員[番];
      } else {
        delete 交代[番];
        delete 交代の部員[番];
      }
      return Object.assign({}, 射手, { substitutions: 交代, substitutionIds: 交代の部員 });
    });
    updateSession(見ている記録.id, { archers: 直した });
  };
  const 客の名を付ける = (射手ID, 名前) => {
    if (!見ている記録) return;
    const 直した = 見ている記録.archers.map((射手) =>
      射手.id === 射手ID
        ? Object.assign({}, 射手, {
            name: 名前,
            isGuest: true,
            gender: '未設定',
            grade: 0,
            memberId: undefined,
            bowWeight: '',
          })
        : 射手
    );
    updateSession(見ている記録.id, { archers: 直した });
  };
  const 名前を外す = (射手ID) => {
    if (!見ている記録) return;
    const 直した = 見ている記録.archers.map((射手) =>
      射手.id === 射手ID
        ? Object.assign({}, 射手, {
            name: '',
            memberId: undefined,
            bowWeight: '',
            isGuest: false,
            gender: '未設定',
            grade: 0,
          })
        : 射手
    );
    updateSession(見ている記録.id, { archers: 直した });
  };
  // 保存した記録の射手は、消すと○×ごと無くなり、元に戻せない。確かめてから（12/31 本人）。間隔・計・○×の無い列は、そのまま消す
  const 射手を消す = (射手ID) => {
    if (!見ている記録) return;
    const 記録ID = 見ている記録.id;
    const 消す = () => {
      const 今の = useScoreStore.getState().sessions.find((記録) => 記録 && 記録.id === 記録ID);
      if (!今の) return;
      // 計・間隔を消したら、そこにいた人の鍵を移った先の立にそろえる（記録画面と同じ。src/tachiNoKagi.js）
      const 元 = 並びにする(今の.archers);
      updateSession(記録ID, {
        archers: 移った人の鍵をそろえる(
          元,
          元.filter((射手) => 射手.id !== 射手ID)
        ),
      });
    };
    const 射手 = 並びにする(見ている記録.archers).find((一人) => 一人.id === 射手ID);
    const 引いた =
      !!射手 && !射手.isSeparator && !射手.isTotalCalculator && 並びにする(射手.marks).some(Boolean);
    if (!引いた) return 消す();
    Alert.alert(
      `${String(射手.name || '').trim() || 'この射手'}を削除しますか？`,
      'この記録から、○×ごと消えます。元には戻せません。',
      [
        { text: 'キャンセル', style: 'cancel' },
        { text: '削除する', style: 'destructive', onPress: 消す },
      ]
    );
  };
  const 人を選ぶ = (射手ID, 順) => {
    if (直せる && !ゴミ箱を見ている) {
      const 店 = useScoreStore.getState();
      if (見ている記録 && !店.記録を今直せるか(見ている記録.id)) {
        店.オフラインで止めたと知らせる('オフラインのため直せません');
        return;
      }
      選んだ射手IDを置く(射手ID);
      選んだ射手の順を置く(順);
      人の窓を出す(true);
    }
  };
  const 選んだ列 = 並びにする(見ている記録?.archers).find((射手) => 射手.id === 選んだ射手ID);
  // オフラインで、見ている記録が雲にある（直すと、あとでほかの端末の直しとぶつかる）。≡ の 2 つを薄くして押せなくする
  const オフラインで止める =
    !!見ている記録 && !つながっている && !useScoreStore.getState().記録を今直せるか(見ている記録.id);
  const 検索の欄 = (
    <View style={[styles.searchContainer, 横長 && styles.横の検索]}>
      <View style={styles.searchBar}>
        <Icons.Ionicons name="search" size={18} color={基本色.灰} style={styles.searchIcon} />
        <TextInput
          aria-label="記録を検索"
          style={styles.searchInput}
          placeholder="日付や内容を検索（全期間対象）"
          placeholderTextColor={基本色.灰}
          value={検索の文}
          onChangeText={検索の文を置く}
        />
        {検索の文 !== '' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="検索の文を消す"
            aria-label="検索の文を消す"
            onPress={() => 検索の文を置く('')}
            style={[押しやすく, IS_WEB && { cursor: 'pointer' }]}
          >
            <Icons.Ionicons name="close-circle" size={18} color={基本色.灰} />
          </Pressable>
        )}
      </View>
    </View>
  );
  const 操作たち = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {消せる && (
        <Pressable
          onPress={選択を切り替える}
          style={({ hovered }) => [
            { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8 },
            hovered && { backgroundColor: 'rgba(0,122,255,0.05)' },
          ]}
        >
          <Text style={{ color: 基本色.青, fontSize: 16, fontWeight: '600' }}>
            {選択中 ? '完了' : '編集'}
          </Text>
        </Pressable>
      )}
      {消せる && (
        <Pressable // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
          accessible
          accessibilityRole="button"
          accessibilityLabel="ゴミ箱を開く"
          aria-label="ゴミ箱を開く"
          onPress={ゴミ箱を開く}
          // 押せる範囲は 42×44px（前は 30×32px・12/4 QA）。並びは前のまま（負の余白で戻す）。
          // 乗せたときの丸い地は前と同じ大きさで中に付ける
          style={{ padding: 6, margin: -6 }}
        >
          {({ hovered }) => (
            <View
              style={[
                { padding: 4, borderRadius: 20 },
                hovered && { backgroundColor: 'rgba(255,59,48,0.05)' },
              ]}
            >
              <Icons.Ionicons name="trash-outline" size={22} color={基本色.赤} />
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
  return (
    <View style={styles.safeArea}>
      {historyViewMode === 'detail' ? (
        詳細を描く()
      ) : (
        <View style={{ flex: 1 }}>
          <View style={[styles.listHeaderArea, 横長 && styles.横の頭]}>
            {isAdminMode && (
              <TouchableOpacity onPress={() => setAdminMode(false)} style={styles.adminDeactivate}>
                <Text style={styles.adminDeactivateText}>(管理者モード解除)</Text>
              </TouchableOpacity>
            )}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
              }}
            >
              <View style={横長 ? null : { flex: 1 }}>
                <Text role="heading" aria-level={1} style={[styles.listMainTitle, 横長 && styles.横の題]}>
                  過去の記録表
                </Text>
              </View>
              {横長 && 検索の欄}
              {操作たち}
            </View>
          </View>
          {選択中 && 消せる選択.length > 0 && (
            <TouchableOpacity style={styles.batchDeleteBar} onPress={選んだ記録を消す}>
              <Icons.Ionicons name="trash" size={18} color={基本色.白} />
              <Text style={styles.batchDeleteText}>{消せる選択.length}件を削除</Text>
            </TouchableOpacity>
          )}
          {/* 検索・タグ・年度・月は一覧の頭に入れて、記録と一緒に流す。外に置いていたころは、横向きの */
          /* スマホでこれらが画面の高さを使い切り、一覧の高さが 0 になって記録が出なかった（2026-09-26） */}
          {引く.しるし}
          <FlatList
            ref={引く.ref}
            testID="履歴の一覧"
            {...位置の控え}
            ListHeaderComponent={
              <>
                {!横長 && 検索の欄}
                {/* 絞り込みが残っているあいだは、タグが 1 つも無くても帯を出す（解除できるように。A38） */}
                {(タグの一覧.length > 0 || historySelectedTags.length > 0) && (
                  <View style={[styles.tagFilterContainer, 横長 && styles.横のタグ]}>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginHorizontal: 16,
                        marginBottom: 横長 ? 0 : 8,
                      }}
                    >
                      {!横長 && (
                        <Text style={{ fontSize: 13, fontWeight: 'bold', color: 基本色.灰 }}>
                          タグフィルター
                        </Text>
                      )}
                      <View
                        style={{
                          flexDirection: 'row',
                          backgroundColor: 基本色.地_濃い,
                          borderRadius: 8,
                          padding: 2,
                        }}
                      >
                        {[
                          ['AND', 'すべて含む'],
                          ['OR', 'いずれか含む'],
                        ].map(([決め方, 字]) => (
                          <TouchableOpacity
                            key={決め方}
                            aria-pressed={historyTagLogic === 決め方}
                            onPress={() => setHistoryTagLogic(決め方)}
                            // 押せる高さは 41px（前は 25px・12/4 QA）。見た目の地は中の View に置き、
                            // 押す部品だけ上下に 8px 足して同じだけ負の余白で戻す
                            style={{ paddingVertical: 8, marginVertical: -8 }}
                          >
                            <View
                              style={[
                                { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
                                historyTagLogic === 決め方 && { backgroundColor: 基本色.白 },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 11,
                                  fontWeight: 'bold',
                                  color: historyTagLogic === 決め方 ? 基本色.青 : 基本色.灰,
                                }}
                              >
                                {字}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                    <ScrollView
                      ref={タグの横流し}
                      horizontal
                      style={横長 ? { flex: 1 } : undefined}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
                    >
                      <Pressable
                        aria-pressed={historySelectedTags.length === 0}
                        style={({ hovered }) => [
                          styles.tagChip,
                          historySelectedTags.length === 0 && styles.tagChipActive,
                          { backgroundColor: historySelectedTags.length === 0 ? 基本色.青 : 基本色.地_濃い },
                          hovered &&
                            historySelectedTags.length !== 0 && { backgroundColor: 基本色.灰_明るい },
                        ]}
                        onPress={() => setHistorySelectedTags([])}
                      >
                        <Text
                          style={[
                            styles.tagChipText,
                            historySelectedTags.length === 0 && { color: 基本色.白 },
                          ]}
                        >
                          すべて解除
                        </Text>
                      </Pressable>
                      {並べたタグ.map((タグ, idx) => {
                        const 選ばれている = historySelectedTags.includes(タグ);
                        // 今見ている範囲の記録に無いタグ。灰色の点線で出す（押せる）
                        const ここに無い = !範囲のタグ.has(タグ);
                        const 無い見た目 = タグの並べ方.無いタグの見た目(ここに無い, 選ばれている, 基本色);
                        return (
                          <Pressable
                            aria-pressed={!!選ばれている}
                            key={typeof タグ === 'string' ? タグ : `tag-${idx}`}
                            testID={ここに無い ? 'ここに無いタグ' : 'ここに有るタグ'}
                            style={({ hovered }) => [
                              styles.tagChip,
                              選ばれている && styles.tagChipActive,
                              { backgroundColor: 選ばれている ? 基本色.青 : 基本色.地 },
                              無い見た目.箱,
                              hovered && !選ばれている && { backgroundColor: 基本色.地_濃い },
                            ]}
                            onPress={() => toggleHistoryTag(タグ)}
                          >
                            <Text
                              style={[
                                styles.tagChipText,
                                無い見た目.字,
                                選ばれている && { color: 基本色.白 },
                              ]}
                            >
                              {typeof タグ === 'string' && タグ.startsWith('#')
                                ? タグ.substring(1)
                                : String(タグ)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
                {!検索の文 && (
                  <View style={横長 && styles.横の年月}>
                    <View style={[styles.yearSelectorContainer, 横長 && styles.横の年度]}>
                      <Pressable
                        style={({ hovered }) => [
                          styles.yearButton,
                          横長 && { paddingVertical: 6 },
                          hovered && { backgroundColor: 'rgba(88,86,214,0.05)' },
                        ]}
                        onPress={() => 年度の窓を出す(true)}
                      >
                        <Text style={[styles.yearButtonText, 横長 && { fontSize: 14 }]}>
                          {年度の一覧.length > 0 ? 年度の札(見ている年度) : '記録なし'}
                        </Text>
                        <Icons.Ionicons name="chevron-expand" size={14} color={基本色.藍} />
                      </Pressable>
                    </View>
                    <ScrollView // 月が多いと画面幅を超える。横スクロールにして
                      // 隠れた月へ届かせる（上のタグチップと同じ作り）
                      ref={月の横流し}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={[styles.monthTabsScroll, 横長 && styles.横の月たち]}
                      contentContainerStyle={styles.monthTabsContent}
                    >
                      {月の一覧.length > 1 && (
                        <Pressable
                          aria-pressed={見ている月 === 月すべて}
                          testID="月すべて"
                          style={({ hovered }) => [
                            styles.monthTab,
                            見ている月 === 月すべて && styles.monthTabActive,
                            hovered && 見ている月 !== 月すべて && { backgroundColor: 基本色.地_濃い },
                          ]}
                          onPress={() => 見ている月を置く(月すべて)}
                        >
                          <Text
                            style={[
                              styles.monthTabText,
                              見ている月 === 月すべて && styles.monthTabTextActive,
                            ]}
                          >
                            すべて
                          </Text>
                        </Pressable>
                      )}
                      {月の一覧.map((月) => {
                        const 選ばれている = 見ている月 === 月;
                        return (
                          <Pressable
                            aria-pressed={!!選ばれている}
                            key={月}
                            ref={選ばれている ? 月の札 : undefined}
                            style={({ hovered }) => [
                              styles.monthTab,
                              選ばれている && styles.monthTabActive,
                              hovered && !選ばれている && { backgroundColor: 基本色.地_濃い },
                            ]}
                            onPress={() => 見ている月を置く(月)}
                          >
                            <Text style={[styles.monthTabText, 選ばれている && styles.monthTabTextActive]}>
                              {月.split('/')[1]}月
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
                {!!検索の文 && (
                  <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
                    <Text style={{ fontSize: 13, color: 基本色.灰 }}>
                      「{検索の文}
                      {'」の全期間検索結果: '}
                      {絞った記録.length}件
                    </Text>
                  </View>
                )}
              </>
            }
            data={絞った記録}
            renderItem={(引数) =>
              月の見出し.has(引数.item.id) ? (
                <>
                  <Text
                    testID="月の見出し"
                    style={{
                      fontSize: 13,
                      fontWeight: 'bold',
                      color: 基本色.灰,
                      paddingHorizontal: 16,
                      paddingTop: 14,
                      paddingBottom: 6,
                    }}
                  >
                    {月の見出し.get(引数.item.id)}
                  </Text>
                  {記録の行(引数)}
                </>
              ) : (
                記録の行(引数)
              )
            }
            keyExtractor={(記録, idx) => (typeof 記録.id === 'string' ? 記録.id : `history-item-${idx}`)}
            contentContainerStyle={[styles.listContent, { paddingBottom: 下の余白 }]}
            ItemSeparatorComponent={仕切り線}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                {検索の文.trim() || historySelectedTags.length
                  ? '当てはまる記録がありません'
                  : '記録がありません'}
              </Text>
            }
          />
        </View>
      )}
      <Modal
        aria-label="年度を選択"
        visible={年度の窓}
        transparent
        animationType="fade"
        onRequestClose={() => 年度の窓を出す(false)}
      >
        <View style={styles.modalOverlay}>
          {/* 外側を押すと閉じる面は窓の後ろに分ける。窓を包むと、見出しなど窓の中を押しても閉じた */}
          <TouchableOpacity
            accessible={false}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            activeOpacity={1}
            onPress={() => 年度の窓を出す(false)}
          />
          <View style={styles.yearModal}>
            <Text style={styles.yearModalTitle}>年度を選択</Text>
            {年度の一覧.map((年度) => (
              <TouchableOpacity
                aria-pressed={見ている年度 === 年度}
                key={年度}
                style={[styles.yearOption, 見ている年度 === 年度 && styles.yearOptionSelected]}
                onPress={() => {
                  if (選んだ月 !== 月すべて) 月を選ぶ('');
                  見ている年度を置く(年度);
                  年度の窓を出す(false);
                }}
              >
                <Text style={[styles.yearOptionText, 見ている年度 === 年度 && styles.yearOptionTextSelected]}>
                  {年度の札(年度)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>
      <ゴミ箱の中身の窓
        trash={trash}
        setHistoryViewMode={setHistoryViewMode}
        setSelectedHistorySessionId={setSelectedHistorySessionId}
        restoreSession={restoreSession}
        emptyTrash={emptyTrash}
        ゴミ箱の窓={ゴミ箱の窓}
        ゴミ箱の窓を出す={ゴミ箱の窓を出す}
        ゴミ箱を編集中={ゴミ箱を編集中}
        ゴミ箱を編集中を置く={ゴミ箱を編集中を置く}
        ゴミ箱で選んだ={ゴミ箱で選んだ}
        ゴミ箱で選んだを置く={ゴミ箱で選んだを置く}
        setゴミ箱の記録={setゴミ箱の記録}
        ゴミ箱の選択を切り替える={ゴミ箱の選択を切り替える}
      />
      <Modal
        aria-label="記録を削除"
        visible={削除の確認}
        transparent
        animationType="fade"
        onRequestClose={() => {
          削除の確認を出す(false);
          消す記録IDを置く(null);
        }}
      >
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmModal}>
            <Text style={styles.confirmTitle}>{消す記録ID ? '記録を削除' : '選択した記録を削除'}</Text>
            <Text style={styles.confirmMessage}>
              {消す記録ID
                ? 'この記録をゴミ箱に移動しますか？'
                : `選択した${消せる選択.length}件をゴミ箱に移動しますか？${
                    一覧に無い選択 ? `\n（いまの一覧に出ていない${一覧に無い選択}件を含みます）` : ''
                  }`}
            </Text>
            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: 基本色.地, flex: 1, marginRight: 5 }]}
                onPress={() => {
                  削除の確認を出す(false);
                  消す記録IDを置く(null);
                }}
              >
                <Text style={{ color: 基本色.青, fontWeight: 'bold' }}>キャンセル</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: 基本色.赤, flex: 1, marginLeft: 5 }]}
                onPress={() => {
                  if (消す記録ID) {
                    deleteSession(消す記録ID);
                    消す記録IDを置く(null);
                    setHistoryViewMode('list');
                  } else {
                    deleteMultipleSessions(Array.from(選んだ記録));
                    選んだ記録を置く(new Set());
                    選択中を置く(false);
                  }
                  削除の確認を出す(false);
                }}
              >
                <Text style={{ color: 基本色.白, fontWeight: 'bold' }}>移動する</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        aria-label="記録の編集"
        visible={管理者の品書き}
        transparent
        animationType="fade"
        onRequestClose={() => 管理者の品書きを出す(false)}
      >
        <View style={styles.confirmOverlay}>
          {/* 外側を押すと閉じる面は窓の後ろに分ける。窓を包むと、項目の間など窓の中を押しても閉じた */}
          <TouchableOpacity
            accessible={false}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            activeOpacity={1}
            onPress={() => 管理者の品書きを出す(false)}
          />
          <View style={styles.adminMenuContent}>
            {/* 記録表そのものの直しは、記録画面に載せ替えて行う（人・間隔・計を足す、 */
            /* 並べ替え・矢所・射数・交代・画像からの読み取り）。ここに在った「人追加・ */
            /* 間隔追加・計追加」は記録画面で足せるので外した（使う人の指摘 2026-09-17） */}
            {!ゴミ箱を見ている && (
              <TouchableOpacity
                style={[styles.adminMenuItem, オフラインで止める && { opacity: 0.35 }]}
                disabled={オフラインで止める}
                accessibilityRole="button"
                accessibilityLabel="記録画面で編集"
                aria-label="記録画面で編集"
                onPress={() => {
                  if (!見ている記録) return;
                  管理者の品書きを出す(false);
                  if (
                    typeof 履歴の記録を記録画面で開く !== 'function' ||
                    !履歴の記録を記録画面で開く(見ている記録.id)
                  ) {
                    窓.出す(
                      'いまは編集できません',
                      'ライブ中か、別の記録を編集している途中です。先にそちらを終えてください。'
                    );
                    return;
                  }
                  航路.navigate('記録');
                }}
              >
                <Icons.Ionicons name="open-outline" size={20} color={基本色.橙} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.adminMenuText}>記録画面で編集</Text>
                  <Text style={{ fontSize: 11, color: 基本色.灰, marginLeft: 12 }}>
                    並べ替え・矢所・射数など、記録表の道具をすべて使う
                  </Text>
                </View>
              </TouchableOpacity>
            )}
            {/* 記録の情報（日付・題・メモ・タグ・出欠）の窓。前は「記録を編集」で、 */
            /* 何が直せるのか分からなかった */}
            <TouchableOpacity
              style={[styles.adminMenuItem, オフラインで止める && { opacity: 0.35 }]}
              disabled={オフラインで止める}
              accessibilityRole="button"
              accessibilityLabel="記録の情報を変える"
              aria-label="記録の情報を変える"
              onPress={() => {
                管理者の品書きを出す(false);
                記録の情報の窓を出す(true);
              }}
            >
              <Icons.Ionicons name="create-outline" size={20} color={基本色.藍} />
              <View style={{ flex: 1 }}>
                <Text style={styles.adminMenuText}>記録の情報を変える</Text>
                <Text style={{ fontSize: 11, color: 基本色.灰, marginLeft: 12 }}>
                  日付・題・メモ・タグ・出欠
                </Text>
              </View>
            </TouchableOpacity>
            {オフラインで止める && (
              <Text
                testID="オフラインの間は使えません"
                style={{
                  fontSize: 11,
                  color: 基本色.灰,
                  marginLeft: 12,
                  paddingHorizontal: 16,
                  paddingBottom: 8,
                }}
              >
                オフラインの間は使えません
              </Text>
            )}
          </View>
        </View>
      </Modal>
      <EditSessionModal
        visible={記録の情報の窓}
        session={見ている記録}
        onClose={() => 記録の情報の窓を出す(false)}
        onSave={(変更) => updateSession(見ている記録?.id, 変更, 'オフラインのため保存できません')}
      />
      <ArcherActionModal
        交代を消せる
        交代を書く={交代を書く}
        visible={人の窓}
        archerId={選んだ射手ID || ''}
        archerOrigIdx={選んだ射手の順}
        isSeparator={!!選んだ列?.isSeparator}
        isTotalCalculator={!!選んだ列?.isTotalCalculator}
        onClose={() => 人の窓を出す(false)}
        onSubstitution={() => 交代の窓を出す(true)}
        onSetMember={(部員) => 部員を当てる(選んだ射手ID, 部員)}
        onSetGuestName={(名前) => 客の名を付ける(選んだ射手ID, 名前)}
        onClearName={() => 名前を外す(選んだ射手ID)}
        onDeleteArcher={射手を消す}
        横に並べている={!!横に並べる}
        onAddArcher={(位置) => {
          if (!見ている記録) return;
          const 直した = [...並びにする(見ている記録.archers)];
          const 新しい射手 = {
            ...newArcher(見ている記録.shotCount || 8),
            lockedBlocks: 隣の鍵(直した, 位置),
          };
          直した.splice(位置, 0, 新しい射手);
          updateSession(見ている記録.id, { archers: 直した });
        }}
        onAddSeparator={(位置) => {
          if (!見ている記録) return;
          const 直した = [...並びにする(見ている記録.archers)];
          const 区切り = { ...newSeparator(), lockedBlocks: 受け持つ人の鍵(直した, 位置) };
          直した.splice(位置, 0, 区切り);
          updateSession(見ている記録.id, { archers: 直した });
        }}
        onAddTotal={(位置) => {
          if (!見ている記録) return;
          const 直した = [...並びにする(見ている記録.archers)];
          const 合計の列 = {
            ...newTotalCalculator(見ている記録.shotCount || 8),
            lockedBlocks: 受け持つ人の鍵(直した, 位置),
          };
          直した.splice(位置, 0, 合計の列);
          updateSession(見ている記録.id, { archers: 直した });
        }}
        existingArchers={並びにする(見ている記録?.archers)}
      />
      <ManualSubstitutionModal
        visible={交代の窓}
        archerId={選んだ射手ID}
        onClose={() => 交代の窓を出す(false)}
        本数={(見ている記録 && 見ている記録.shotCount) || 8}
        交代を書く={交代を書く}
      />
    </View>
  );
};
Object.defineProperty(exports, '__esModule', { value: true });
exports.HistoryScreen = HistoryScreen;
