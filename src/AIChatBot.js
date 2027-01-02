'use strict';

const 役の決まり = require('./yaku');
const { 色 } = require('./iro.js');
Object.defineProperty(exports, '__esModule', { value: true });

const React = require('react');
const { useState, useRef, useEffect } = React;
const {
  Text,
  StyleSheet,
  TextInput,
  View,
  TouchableOpacity,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Dimensions,
  Animated,
  PanResponder,
} = require('./rn');

const { 読み上げの知らせ } = require('./YomiageBuhin');

const { Ionicons } = require('./ionicons-only');
const { AIMascot } = require('./AIMascot');
const 学 = require('./gakunen');
const { ChatMemberCard } = require('./ChatMemberCard');
const 部員の見張り = require('./chatMemberGuard');
const { use団体の決まり } = require('./useGakunen');
const 区 = require('./kubun');
const { IS_WEB } = require('./IS_WEB');

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { useScoreStore } = require('./useScoreStore');
const { useストアの一部 } = require('./storeSlice');
const { useNavigation } = require('@react-navigation/native');
const 案内 = require('./TutorialGuide');
// 鍵はアプリに無い。中継（Cloudflare Workers）へログインの証を付けて呼ぶ
const 中継 = require('./geminiChukei');
const { AIの置き場を知らせる } = require('./aiNoKado');
// 運営が AI を止めているときの案内
const 運営の印 = require('./shirase');
const { 止めの札 } = require('./ShiraseObi');
// お試しモード（読み込んだときに決まり、途中で変わらない。src/otameshi.js）
const お試し中 = require('./otameshi').お試し中();
// 初めの案内で AI に届かなかったとき、送った文から部員を読む控えの道（src/chatMemberParse.js）
const { 入力から部員を読み取る } = require('./chatMemberParse');

/**
 * Gemini の SDK の誤りから、状態番号（400・503 など）を取り出す。無ければ 0。
 * SDK の誤りは status を持つことがあり、無いときは文の「[503 Service Unavailable]」から読む
 */
const 誤りの状態番号 = (誤り) => {
  if (誤り && Number.isInteger(誤り.status)) return 誤り.status;
  const 合う = String((誤り && 誤り.message) || '').match(/\[(\d{3})[ \]]/);
  return 合う ? Number(合う[1]) : 0;
};
/**
 * 流し読みが途中で切れた誤りか。返事の途中で回線が切れる・中継や上流が流れを閉じると、
 * SDK は「Failed to parse stream」を投げる（2026-09-24 に本番の便りで 2 通）。上限（429）・
 * 混雑（503）・証（401）などの誤りはここに入れない（別に扱う）
 */
const 流れが切れたか = (誤り) =>
  /Failed to parse stream|Error reading from the stream|network|Failed to fetch|Load failed|terminated|aborted/i.test(
    String((誤り && 誤り.message) || 誤り || '')
  ) && !/\b(4\d\d|5\d\d)\b/.test(String((誤り && 誤り.message) || ''));
// 成績の集計・並べ替え・絞り込みは、模型ではなくここで済ませる。
// 人数ぶんの表を渡して選ばせると取り違えるため（test/chatStats.test.js）
const {
  全員の成績,
  出欠の集計,
  出欠を月ごとに,
  記録をさがす,
  タグで絞る,
  参加回数を数える,
  射位ごとの成績,
  一人の成績,
  矢所の成績,
  期間にする,
  日付の始まり,
  題で絞る,
  記録の要約,
  記録表の図の元,
  端末の日付,
  二つの期間で比べる,
  比べる期間を決める,
  射の前後で比べる,
  弓具の前後,
  記録の的中,
  人を絞る,
  顔ぶれ,
} = require('./chatStats');
const { 練習日を読む } = require('./practiceDays');
const { 入部の手がかり } = require('./attendanceRules');
// 「何でも聞いてください」だけでは何を聞けるか分からない。
// その団体の中身に合わせた質問例を出す（test/chatSuggestions.test.js）
const { 質問例, 打ちかけの候補, 分類ごと } = require('./chatSuggestions');
// 個人ログイン（部員）は、AI に本人の分だけを渡す（chatScope）。指示文・道具・Q&A も個人用にする（chatPersonal）
const { 自分だけに絞る, 他の人 } = require('./chatScope');
const 個人用 = require('./chatPersonal');
// 部員・記録の無い団体には、数える道具を渡さない（chatGate）
const 門 = require('./chatGate');
const { getShadowStyle } = require('./shadowStyle');

// 指示文と Q&A（systemInstructionBase・qaData・selectQAs）は別のファイル（2026-10-05）
const { systemInstructionBase, selectQAs } = require('./chatKnowledge');
// 見た目の決まりは別のファイル（2026-10-05）
const { styles } = require('./chatStyles');
// 道具（Function Calling）の宣言は別のファイル（2026-10-24）
const { 道具の宣言, 引数をそろえる } = require('./chatTools');
// 答えの下に出す図（2026-10-25）。図の形は chatFigures、描くのは ChatFigure
const 図 = require('./chatFigures');
const { ChatFigure } = require('./ChatFigure');

/**
 * 横へ流せる1行。パソコンでは、上に乗せてホイールを回すと横へ動く。
 *
 * 横に並べた札は、指では流せてもマウスでは動かせない。ホイールは縦にしか
 * 効かないので、乗せている間だけ縦の回転を横へ回す。
 *
 * 流す先が無いとき（札が全部見えているとき）は何もしない。
 * そこで止めてしまうと、画面そのものが縦に動かせなくなる。
 */
function 横に流せる行({ children, style }) {
  const 参照 = React.useRef(null);
  React.useEffect(() => {
    if (!IS_WEB) return;
    const 部品 = 参照.current;
    if (!部品) return;
    const 節 = typeof 部品.getScrollableNode === 'function' ? 部品.getScrollableNode() : 部品;
    if (!節 || typeof 節.addEventListener !== 'function') return;
    const 受け = (出来事) => {
      // 横に回しているときは、そのまま任せる
      if (Math.abs(出来事.deltaY) <= Math.abs(出来事.deltaX)) return;
      // 流す先が無ければ、画面の縦の動きを邪魔しない
      if (節.scrollWidth <= 節.clientWidth) return;
      節.scrollLeft += 出来事.deltaY;
      出来事.preventDefault();
    };
    節.addEventListener('wheel', 受け, { passive: false });
    return () => 節.removeEventListener('wheel', 受け);
  }, []);
  return (
    <ScrollView ref={参照} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={style}>
      {children}
    </ScrollView>
  );
}

const { ポイントの字 } = require('./chatTeams');
const generateMsgId = () => Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
// 会話の控えの鍵は団体ごと（個人は団体＋本人）。src/chatHistory.js
const 会話の控え = require('./chatHistory');
const MAX_SAVED_MESSAGES = 50;
/** チャットで中継に頼む模型。中継は混み具合で別の模型に替えて答えることがある（kyudo-chukei の模型の並び） */
const 頼む模型 = 'gemini-3.6-flash';
const BUTTON_POS_KEY = 'aiButtonPos_v1';

// キャラクターを明るい地（見出し・吹き出し）に置くときの色。体が白だと地に溶けるので青にし、
// 弦は濃い灰色、道着の襟は白にする（浮くボタンの上は、白い体の既定のまま）
const 明るい地のキャラ = {
  体: 色.青,
  弦: 色.灰,
  襟: 色.キャラの白,
  道着: 色.青_明るい,
  袴: 色.キャラの袴,
  ひだ: 色.キャラの袴のひだ,
};

// ドラッグで動かした角を覚えておく。無ければ右下から始める
const loadButtonPos = () => {
  try {
    const saved = typeof localStorage !== 'undefined' && localStorage.getItem(BUTTON_POS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if ((parsed.x === 'left' || parsed.x === 'right') && (parsed.y === 'top' || parsed.y === 'bottom')) {
        return parsed;
      }
    }
  } catch {
    /* 読めなければ、右下から始める */
  }
  return null;
};

const saveButtonPos = (pos) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BUTTON_POS_KEY, JSON.stringify(pos));
    }
  } catch {
    /* 覚えられなくても、この場では動く。次回また右下に戻るだけ */
  }
};

/**
 * AI が道具（データの取得など）を使っている間に、「考え中...」の代わりに出す字（2026-12-03 本人。言葉は画面の決まりどおり）。
 * 一度に複数の道具を呼んだときは 1 つ目で決める
 */
const 道具を使っている間の字 = (呼ばれた) => {
  const 名 = Array.isArray(呼ばれた) && 呼ばれた[0] && 呼ばれた[0].name;
  switch (名) {
    case 'getAllMembersStats':
    case 'getDetailedMemberStats':
    case 'aggregateStats':
    case 'getPositionStats':
    case 'compareMemberStats':
    case 'compareShotRanges':
      return '成績を集計中...';
    case 'getAttendanceStats':
      return '出欠を集計中...';
    case 'getArrowLocationStats':
      return '矢所を集計中...';
    case 'getEquipmentTrend':
      return '弓具の記録を確認中...';
    case 'getSessionsByDate':
    case 'searchSessions':
    case 'countSessionParticipation':
      return '記録を検索中...';
    case 'makeBalancedTeams':
      return 'チーム分けを計算中...';
    case 'listMembers':
      return 'メンバーを確認中...';
    case 'showFigure':
      return '図を作成中...';
    case 'calculate':
      return '計算中...';
    case 'navigateToScreen':
    case 'startTutorial':
      return '画面を準備中...';
    case 'addMember':
    case 'addMembers':
      return '登録の内容を準備中...';
    default:
      return 'データを確認中...';
  }
};

/** 初めの案内（部員登録）で開いたときの挨拶 */
const 部員登録の挨拶 =
  'こんにちは！メンバー登録をお手伝いします。🎯\n例えば「1年の山田 太郎 男子 を追加して」のように入力して送信してみてください。';

/** AI が返す性別（male・female・男子・女子）をアプリの値（男子・女子・未設定）にそろえる */
const 性別にそろえる = (性別) =>
  性別 === 'male' || 性別 === '男子' ? '男子' : 性別 === 'female' || 性別 === '女子' ? '女子' : '未設定';

/**
 * 会話の控えの置き場。団体ごとに分け、個人は団体＋本人ごとに分ける（同じ端末で別の団体・別の人が入っても見えない）。
 * 本人がまだ分からない個人（読み込み中）には、団体の会話を読ませない
 */
const 会話の鍵 = 会話の控え.会話の鍵;

const loadChatHistory = (鍵) => {
  try {
    const saved = typeof localStorage !== 'undefined' && localStorage.getItem(鍵);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((msg) => (msg.id ? msg : { ...msg, id: generateMsgId() }));
      }
    }
  } catch {
    /* 読めなければ、やり取りの控えは無いものとして始める */
  }
  return null;
};

const saveChatHistory = (messages, 鍵) => {
  try {
    if (typeof localStorage !== 'undefined') {
      const toSave = messages
        .slice(-MAX_SAVED_MESSAGES)
        // 図は新しい 10 件ぶんだけ残す（矢所の点が多いと、記録の控えと分け合う端末の場所を食う）
        .map((msg, 番, 全部) => (msg.図たち && 番 < 全部.length - 10 ? { ...msg, 図たち: undefined } : msg));
      localStorage.setItem(鍵, JSON.stringify(toSave));
    }
  } catch {
    /* 控えられなくても、やり取りは続く。端末の空き不足は記録の保存側が知らせる */
  }
};

const AIChatBot = () => {
  const {
    activeRole,
    activeGroupId,
    members: 全部の部員 = [],
    sessions: 全部の記録 = [],
    currentRouteName,
    myMemberId,
    myMemberName,
    historyViewMode,
    selectedHistorySessionId,
  } = useストアの一部([
    'activeRole',
    'activeGroupId',
    'members',
    'sessions',
    'currentRouteName',
    'myMemberId',
    'myMemberName',
    'historyViewMode',
    'selectedHistorySessionId',
  ]);
  // 個人ログインの端末には団体ぜんぶの部員・記録が入っている。AI に渡す前に、本人の分だけに絞る。
  // 以降の members・sessions は、個人なら絞ったあとのもの（道具も質問例も、他の人には届かない）。
  // 絞るのは役に「全員を見る」の無い人（部員（自分）など。src/yaku.js・2026-11-19）。全員を見る役は団体と同じ
  const 個人ログイン = activeRole === 'member';
  const 個人 = useScoreStore((状態) => 役の決まり.自分の分だけか(状態));
  const メンバーを足せる = useScoreStore((状態) => 役の決まり.できるか(状態, 'メンバーを管理する'));
  const 見える = React.useMemo(
    () =>
      個人
        ? 自分だけに絞る({ members: 全部の部員, sessions: 全部の記録, myMemberId, myMemberName })
        : { members: 全部の部員, sessions: 全部の記録 },
    [個人, 全部の部員, 全部の記録, myMemberId, myMemberName]
  );
  const members = 見える.members;
  const sessions = 見える.sessions;
  const 保存の鍵 = 会話の鍵(activeGroupId, 個人ログイン, myMemberId);
  // 団体の入っていない前の会話は、どの団体のものか分からないので消す（一度だけ）
  React.useEffect(() => {
    会話の控え.前の会話を消す();
  }, []);
  const addMember = useScoreStore((state) => state.addMember);
  const navigation = useNavigation();
  const 団体の決まり = use団体の決まり();
  const 学年の札 = [...団体の決まり.在籍の学年.map(String), '0'];
  const チュートリアル部員登録中 = 案内.useチュートリアル部員登録中();
  const 案内のAIボタン = 案内.useTutorialTarget('AI.ボタン');
  const [modalVisible, setModalVisible] = useState(false);
  const [inputText, setInputText] = useState('');
  // お試しで話し始めたあとの質問例を開いているか（閉じているときは「質問例から選ぶ」のボタンだけ）
  const [お試しの例を開く, お試しの例を開くを置く] = useState(false);
  const autoCloseTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (autoCloseTimerRef.current) clearTimeout(autoCloseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    案内.AI開く(modalVisible);
  }, [modalVisible]);

  // 質問例の元（その団体の中身に合わせたもの全部）。画面には分類ごとに全部出し（下の 分類たち）、
  // 打ちかけの続きもここから探す
  const 候補の元 = React.useMemo(() => {
    const もと = 質問例({ 人たち: members, 記録たち: sessions, いま: new Date(), 個人 });
    if (チュートリアル部員登録中) {
      return [{ 分類: '操作', 文: '1年の山田 太郎 男子 を追加して' }, ...もと];
    }
    return もと;
  }, [members, sessions, 個人, チュートリアル部員登録中]);
  // 質問例は分類ごとに束ねて、全部出す。
  //
  // 前は分類ごとに1件ずつ・5件だけ出していた。11件あるうちの5件なので、
  // 「成績のことは1つしか聞けない」ように見えていた。
  // 分類を左に置いて、その行を横へ流せば、縦は5行のままで全部に届く
  const 分類たち = React.useMemo(() => 分類ごと(候補の元), [候補の元]);
  // 打ちかけの続き。入力欄の中に薄く重ねて見せる1件だけ。
  // 「打った文字で始まるもの」に限る。途中に含むだけのものを重ねると、
  // 見えている字と重ならず読めなくなる
  const 続きの候補 = React.useMemo(() => {
    const 打った = inputText;
    if (!打った.trim()) return '';
    const 当たり = 打ちかけの候補(打った, 候補の元, 8).find((候補) => 候補.文.startsWith(打った));
    return 当たり && 当たり.文 !== 打った ? 当たり.文 : '';
  }, [inputText, 候補の元]);
  const defaultMessages = [
    {
      id: 'default-msg',
      role: 'model',
      text: チュートリアル部員登録中
        ? 部員登録の挨拶
        : 個人
          ? 個人用.個人の挨拶
          : 'こんにちは！弓道部的中ノートのAIアシスタントです。選手選びの相談や、的中傾向の分析、アプリの使い方など、何でも聞いてください。',
    },
  ];
  const [messages, setMessages] = useState(() => loadChatHistory(保存の鍵) || defaultMessages);
  // チュートリアルで開いたときは、必ず部員登録の案内を出す
  useEffect(() => {
    if (チュートリアル部員登録中 && modalVisible) {
      const 案内文あり = messages.some((m) => m.text && m.text.includes('メンバー登録をお手伝いします'));
      if (!案内文あり) setMessages([{ id: 'tutorial-welcome-msg', role: 'model', text: 部員登録の挨拶 }]);
    }
  }, [チュートリアル部員登録中, modalVisible]);
  // いま持っている会話（messages）が、どの鍵のものか。入っている人が変わったとき（本人の id が
  // 後から分かった、ログインし直した）は、その人の会話に入れ替える。入れ替わるまでの 1 回は、
  // 前の人の会話を新しい鍵へ書かず、画面にも出さない
  const [会話の持ち主, set会話の持ち主] = useState(保存の鍵);
  const 入れ替え中 = 会話の持ち主 !== 保存の鍵;
  useEffect(() => {
    if (!入れ替え中) return;
    // 前の人の質問の答えを、次の人の会話に足さない
    if (やめる手.current) やめる手.current.abort();
    setMessages(loadChatHistory(保存の鍵) || defaultMessages);
    set会話の持ち主(保存の鍵);
  }, [入れ替え中, 保存の鍵]);
  const [isLoading, setIsLoading] = useState(false);
  /** 答えを待つのをやめる手（AbortController） */
  const やめる手 = useRef(null);
  const 今の鍵 = useRef(保存の鍵);
  今の鍵.current = 保存の鍵;
  // ログアウトで画面が外れたら、待っている答えも止める（次に入った人の画面で、移動や案内が始まらないように。2027-01-02）
  useEffect(
    () => () => {
      今の鍵.current = null;
      if (やめる手.current) やめる手.current.abort();
    },
    []
  );
  const [やめた, やめたを置く] = useState(false);
  // 道具を使っている間の字（空なら「考え中...」）
  const [道具の様子, 道具の様子を置く] = useState('');
  const [retryCountdown, setRetryCountdown] = useState(0);

  // 流し読みのあいだは端末に書かない（1 かけらごとに 50 件の JSON を書いていた。D7）。答え終わったら 1 回書く
  useEffect(() => {
    if (入れ替え中 || isLoading) return;
    saveChatHistory(messages, 保存の鍵);
  }, [messages, 保存の鍵, 入れ替え中, isLoading]);
  const scrollViewRef = useRef(null);
  // 末尾の近くを見ているか。流し読みの間は文字が来るたびに中身の高さが変わるので、
  // そのたびに末尾へ送ると、上へ戻って読み返している人を毎回引き戻してしまう。
  // 末尾の近くにいるときだけ追いかけ、自分で送ったときは末尾へ戻す
  const 末尾の近く = useRef(true);

  const [layoutWidth, setLayoutWidth] = useState(Dimensions.get('window').width);
  const [layoutHeight, setLayoutHeight] = useState(Dimensions.get('window').height);
  // 引く仕掛け（PanResponder）は一度しか作らないので、中から state を読むと
  // 最初の描画の値（窓の幅）で固まる。パソコンで窓が広いとアプリの枠（最大幅）より
  // 窓が広く、左へ引くとその差のぶん枠の外へ飛び出して消えた。枠の実測は ref で渡す
  const layoutRef = useRef({ width: layoutWidth, height: layoutHeight });

  const onLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    layoutRef.current = { width, height };
    setLayoutWidth(width);
    setLayoutHeight(height);
  };

  // --- ドラッグ移動用のステート ＆ 追従ロジック ---
  const pan = useRef(new Animated.ValueXY()).current;
  const currentPos = useRef({ x: 0, y: 0 });
  const [savedButtonPos] = useState(loadButtonPos);
  const snapXRef = useRef(savedButtonPos?.x || 'right');
  const snapYRef = useRef(savedButtonPos?.y || 'bottom');
  const isDragging = useRef(false);
  // 置いてある角と、ボタンが出ているかを、一覧（ボタンの場所を空ける）へ知らせる
  const ボタンを出す = activeRole === 'group' || (個人ログイン && !!myMemberId);
  useEffect(() => {
    AIの置き場を知らせる({ 横: snapXRef.current, 縦: snapYRef.current, 出ている: ボタンを出す });
    return () => AIの置き場を知らせる({ 出ている: false });
  }, [ボタンを出す]);

  // 画面リサイズ時に現在のスナップ状態を維持したまま正しい位置へ追従
  useEffect(() => {
    const initX = layoutWidth - 20 - 60;
    const initY = layoutHeight - 20 - 60;

    const targetX = snapXRef.current === 'left' ? 20 - initX : 0;
    const targetY = snapYRef.current === 'top' ? 60 - initY : 0;

    currentPos.current = { x: targetX, y: targetY };
    pan.setValue({ x: targetX, y: targetY });
  }, [layoutWidth, layoutHeight]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, 動き) => Math.abs(動き.dx) > 2 || Math.abs(動き.dy) > 2,
      // パソコンで引くと、字の上を通ったときに字の選択が始まり、react-native-web の
      // responder が選択の合図（selectionchange）で責任を取り上げてボタンが止まる。
      // 取り上げは断る（記録表の取っ手と同じ。始まった選択は下で解く）
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        isDragging.current = false;
        pan.setOffset({ x: currentPos.current.x, y: currentPos.current.y });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: (_, 動き) => {
        if (Math.abs(動き.dx) > 2 || Math.abs(動き.dy) > 2) {
          isDragging.current = true;
        }
        if (typeof window !== 'undefined' && window.getSelection) {
          try {
            const 選択 = window.getSelection();
            if (選択 && !選択.isCollapsed) 選択.removeAllRanges();
          } catch {
            /* 解けなくても引く動きは続く */
          }
        }

        const initX = layoutRef.current.width - 20 - 60;
        const initY = layoutRef.current.height - 20 - 60;

        const offsetX = currentPos.current.x;
        const offsetY = currentPos.current.y;

        let absX = initX + offsetX + 動き.dx;
        let absY = initY + offsetY + 動き.dy;

        const minAbsX = 20;
        const maxAbsX = layoutRef.current.width - 20 - 60;
        const minAbsY = 60;
        const maxAbsY = layoutRef.current.height - 20 - 60;

        if (absX < minAbsX) absX = minAbsX;
        if (absX > maxAbsX) absX = maxAbsX;
        if (absY < minAbsY) absY = minAbsY;
        if (absY > maxAbsY) absY = maxAbsY;

        const nextX = absX - initX - offsetX;
        const nextY = absY - initY - offsetY;

        pan.setValue({ x: nextX, y: nextY });
        currentPos.current = { x: offsetX + nextX, y: offsetY + nextY };
      },
      onPanResponderRelease: (出来事, 動き) => {
        pan.flattenOffset();
        if (!isDragging.current) {
          // 指で押すと、指を離したあとにブラウザが同じ位置へ「クリック」を送る。開くと同時に丸を消すので（12/3）、
          // そのクリックが丸の下に当たり、履歴の記録の詳細が開いたり、分析の「卒業生を表示」が入ったりした（12/6 本人）。
          // 指を離した既定の動きを止めて、クリックを出させない（マウスのクリックは丸に当たるので何も起きない）
          if (
            出来事 &&
            出来事.nativeEvent &&
            出来事.nativeEvent.type === 'touchend' &&
            typeof 出来事.preventDefault === 'function'
          )
            出来事.preventDefault();
          require('./kaisu').一つ数える('AI');
          setModalVisible(true);
        } else {
          const initX = layoutRef.current.width - 20 - 60;
          const initY = layoutRef.current.height - 20 - 60;

          const isLeft = Math.abs(動き.vx) > 0.2 ? 動き.vx < 0 : 動き.dx < 0;
          const isTop = Math.abs(動き.vy) > 0.2 ? 動き.vy < 0 : 動き.dy < 0;

          snapXRef.current = isLeft ? 'left' : 'right';
          snapYRef.current = isTop ? 'top' : 'bottom';
          saveButtonPos({ x: snapXRef.current, y: snapYRef.current });
          AIの置き場を知らせる({ 横: snapXRef.current, 縦: snapYRef.current });

          const snapTopY = 60;

          const targetX = isLeft ? 20 - initX : 0;
          const targetY = isTop ? snapTopY - initY : 0;

          currentPos.current = { x: targetX, y: targetY };

          Animated.spring(pan, { toValue: { x: targetX, y: targetY }, useNativeDriver: false }).start();
        }
      },
    })
  ).current;

  if (!ボタンを出す || currentRouteName === '記録' || 入れ替え中) {
    return null;
  }

  /** カード1枚ぶんの部員を追加する。追加できたら名前を返す（団体ログインでなければ null） */
  const カードの人を追加する = (card) => {
    const { name, grade, gender } = card.args;
    const finalGender = 性別にそろえる(gender);
    // 部員の追加は、メンバーを管理できる人だけ通る（ストア側で止めている。src/yaku.js）。
    // 確かめずに「追加しました」と出していたため、個人で入っている人には
    // 権限エラーの帯と「追加しました」が同時に出ていた
    if (!メンバーを足せる) return null;
    // 学年 0 はその他（コーチ・ゲスト）。数でなければ 1 年として足す
    const 学年 = Number(grade);
    addMember(name, finalGender, Number.isFinite(学年) && grade !== null && grade !== '' ? 学年 : 1);
    return name;
  };

  /** 初めの案内の部員登録が済んだら、少しして窓を閉じる（案内の次の段へ進む） */
  const 少ししたら閉じる = () => {
    if (autoCloseTimerRef.current) clearTimeout(autoCloseTimerRef.current);
    autoCloseTimerRef.current = setTimeout(() => setModalVisible(false), 1200);
  };

  /**
   * 確かめのカードを押した結果を、改善のためのログに残す（元の質問のログの番号を添える）。
   * 前は「追加する」「キャンセル」を押したかが残らず、AI の読み取った名前・学年・性別が合っていたかを見られなかった
   */
  const カードの答えを残す = (カードたち, 承認した, 追加した, 断られた) => {
    if (!カードたち.length) return;
    const 改善 = require('./improvementLog');
    const 元の記録たち = [...new Set(カードたち.map((一つ) => 一つ.元の記録).filter(Boolean))];
    改善.改善のために取っておく('チャット', {
      段階: 'カードの答え',
      ...(元の記録たち.length
        ? { 元の記録: 元の記録たち.length === 1 ? 元の記録たち[0] : 元の記録たち }
        : {}),
      答え: 承認した ? '追加する' : 'キャンセル',
      まとめて: カードたち.length > 1,
      カード: カードたち.slice(0, 50).map((一つ) => 改善.小さくする(一つ.args, 1000)),
      追加した,
      ...(断られた ? { 断られた: '団体ログインでない' } : {}),
    });
  };

  /** 部員登録のカードで、学年・性別を直す／外す・戻す（src/ChatMemberCard.js） */
  const カードを直す = (id, 変更) => {
    setMessages((前) =>
      前.map((文) => {
        if (文.id !== id || 文.role !== 'actionCard' || 文.status !== 'pending') return 文;
        const { 外す, ...値 } = 変更;
        return {
          ...文,
          ...(typeof 外す === 'boolean' ? { 外す } : {}),
          ...(Object.keys(値).length ? { args: { ...文.args, ...値 } } : {}),
        };
      })
    );
  };

  /** 部員登録のカード 1 枚を決める。足す（カードの id）だけ足し、残りは足さない。足すが空ならやめる */
  const カードの束を決める = (ids, 足すid) => {
    const 登録 = 足すid.length > 0;
    const 束 = messages.filter(
      (文) => ids.includes(文.id) && 文.role === 'actionCard' && 文.status === 'pending'
    );
    if (!束.length) return;
    const 追加した = [];
    let 断られた = false;
    const 足す人 = 束.filter((文) => 足すid.includes(文.id));
    for (const 文 of 足す人) {
      const 名 = カードの人を追加する(文);
      if (名) 追加した.push(名);
      else 断られた = true;
    }
    const 決めた = new Set(足す人.filter((文) => 追加した.includes(文.args.name)).map((文) => 文.id));
    const 次 = messages.map((文) =>
      ids.includes(文.id) && 文.role === 'actionCard' && 文.status === 'pending'
        ? { ...文, status: 決めた.has(文.id) ? 'approved' : 'rejected' }
        : 文
    );
    if (断られた)
      次.push({
        id: generateMsgId(),
        role: 'model',
        text: 'メンバーの追加は、団体のアカウントか、メンバーを管理できる役の人だけができます。追加していません。',
      });
    setMessages(次);
    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
    if (追加した.length && チュートリアル部員登録中) 少ししたら閉じる();
    カードの答えを残す(束, 登録 && 追加した.length > 0, 追加した, 断られた);
  };

  const handleSend = async () => {
    if (!inputText.trim() || isLoading) return;
    setIsLoading(true);
    // 待っているあいだに「やめる」を押されたら止める（2027-01-02 本人）。通信も待ち時間もここで切れる
    const 止める手 = new AbortController();
    やめる手.current = 止める手;
    やめたを置く(false);
    const やめたなら抜ける = () => {
      if (止める手.signal.aborted) throw new Error('使う人がやめた');
    };
    // 運営が止めているあいだは送らず、入力した文も残す（訳は入力欄の上の 止めの札）。
    // 初めの案内の部員登録だけは、断られても送った文から読む道があるので、そのまま進む
    if (!チュートリアル部員登録中 && (await 運営の印.止めを確かめる('チャット'))) {
      setIsLoading(false);
      return;
    }
    const userMsg = inputText.trim();
    // 止めを確かめているあいだに打ち足した文は消さない
    setInputText((いま) => (いま === inputText ? '' : いま));
    // 答えが届かなかったら、打った文を欄に戻す（2027-01-01 本人）。前は欄が空のままで、打ち直しだった。
    // 待つあいだに次の文を打ち始めていたら、そちらを残す
    const 聞いた鍵 = 保存の鍵;
    const 文を欄に戻す = () => {
      if (今の鍵.current === 聞いた鍵) setInputText((いま) => (いま.trim() ? いま : userMsg));
    };

    const 聞いた文 = { id: generateMsgId(), role: 'user', text: userMsg };
    const newMessages = [...messages, 聞いた文];
    setMessages((前) => [...前, 聞いた文]);
    // 答えは、そのときの会話に足す。送ったときの会話（newMessages）に足すと、待つあいだに押した登録のカードが、
    // 押す前に戻った（2027-01-02）。流しながら出していた途中の札は捨てる
    let 途中の札 = null;
    const 送る前からの = (前) => 前.filter((文) => 文.id !== 途中の札);
    const 答えを足す = (中身) =>
      setMessages((前) => [...送る前からの(前), { id: generateMsgId(), role: 'model', ...中身 }]);
    末尾の近く.current = true; // 自分で聞いたのだから、返事は追いかける
    道具の様子を置く('');

    let attempt = 0;
    const MAX_RETRY = 1;
    // アプリの改善のための保存（src/improvementLog.js）。番号を先に決めておき、あとから送るもの
    // （確かめのカードを押した結果）から、この質問のログを指せるようにする
    const 改善 = require('./improvementLog');
    const 記録id = 改善.新しいid();
    // 送った時点で質問だけを先に残す（答えを待つ途中で閉じた人の質問も残す。2026-11-28 本人「質問の本文も先に残す」）。
    // 保存は同じ番号で書き直せないので別の番号にし、答えのあとの記録から 先の記録 で指す。待たない
    const 先の記録id = 改善.新しいid();
    改善.改善のために取っておく(
      'チャット',
      { 段階: '質問を送った', 質問: userMsg, 頼んだ模型: 頼む模型 },
      [],
      先の記録id
    );
    // 使った道具の名前・道具に渡した引数・道具の返事（答えの数字が合っていたかを後から確かめるため。上限つき）
    const 使った道具 = [];
    const 道具の引数 = [];
    const 道具の返事 = [];
    // 図を頼む質問か（グラフ・表・推移・順位など）。そうなら、図にできる道具の返事が来た時点で既定の形の図を出す（D4）
    // 「見せて」「調子」（記録 1 件の表・人ごとの小さな折れ線）も図を添える（2026-12-05 本人が図を 6 つ足した）
    const 図を頼む質問 =
      /グラフ|図|表|チャート|推移|比べ|比較|順位|ランキング|一覧|矢所|分布|折れ線|棒|見せて|調子/.test(
        userMsg
      );
    // 縦軸を 0% から始める頼みか（「0から」「0%から」「ゼロから」）。既定は値のある所に寄せる（2026-11-14 本人）
    const 零からの質問 = /(?:^|[^\d.])0\s*[%％]?\s*から|ゼロから|０\s*[%％]?\s*から/.test(userMsg);
    // 図にできる道具の結果（番号 → 道具の名と結果）と、この答えに出す図（showFigure）
    const 図の元 = new Map();
    let この答えの図 = [];
    let 図の出どころ = [];
    // 混んでいて断られた・流れが切れた・答えが空だったときに送り直した回数
    const 送り直し = { 混雑: 0, 流れが切れた: 0, 空の答え: 0 };
    // かかった時間（ミリ秒）。遅いときに、最初の字が出るまでか・Gemini の何回目かを後から見る
    const 始めた時刻 = Date.now();
    let 最初の字の時刻 = 0;
    const Geminiの時間 = [];
    const 改善のために = (中身) => {
      // 人が替わったあとに送ると、前の人の質問が、次の人の団体の記録に入る
      if (今の鍵.current !== 聞いた鍵) return;
      const 秒 = (ms) => Math.round(ms / 100) / 10;
      改善.改善のために取っておく(
        'チャット',
        Object.assign(
          {
            質問: userMsg,
            先の記録: 先の記録id,
            道具: 使った道具,
            ...(道具の引数.length ? { 道具の引数 } : {}),
            ...(道具の返事.length ? { 道具の返事 } : {}),
            // 中継は混み具合で別の模型に替えて答えることがあるので、答えた模型ではなく頼んだ模型
            頼んだ模型: 頼む模型,
            ...(送り直し.混雑 || 送り直し.流れが切れた || 送り直し.空の答え ? { 送り直し } : {}),
            秒: {
              全部: 秒(Date.now() - 始めた時刻),
              最初の字まで: 最初の字の時刻 ? 秒(最初の字の時刻 - 始めた時刻) : null,
              Gemini: Geminiの時間.map(秒),
            },
          },
          中身
        ),
        [],
        記録id
      );
    };
    // 図の中身（題・形・棒の並び・表の列と行・折れ線の系列と点・矢所の点）。切らずに全部残す
    const 図のログ = () => 改善.図の控え(この答えの図, 図の出どころ);

    // 秒数を画面に数えながら待つ（送り直す前）
    const 数えながら待つ = async (秒) => {
      let 残り = 秒;
      setRetryCountdown(残り);
      const 時計 = setInterval(() => {
        残り--;
        setRetryCountdown((前) => Math.max(0, 前 - 1));
        if (残り <= 0) clearInterval(時計);
      }, 1000);
      await new Promise((解く) => {
        const 待ち = setTimeout(解く, 秒 * 1000);
        止める手.signal.addEventListener('abort', () => {
          clearTimeout(待ち);
          解く(undefined);
        });
      });
      clearInterval(時計);
      setRetryCountdown(0);
    };

    // 401 で断られたら、証と端末の確かめの印を取り直して 1 回だけ送り直す
    let 証の取り直し = false;
    while (attempt <= MAX_RETRY) {
      // 最初からやり直すときは、前の回で作った図を持ち越さない（同じ図が 2 つ並んだ）
      この答えの図 = [];
      図の出どころ = [];
      try {
        // 下の catch の中で待ち直しているあいだに「やめる」を押されたときも、ここで抜ける
        やめたなら抜ける();
        // 部員一覧のみ渡す（トークン節約）。詳細成績はgetDetailedMemberStatsで取得
        // 名前（学年・区分）。学年の無い団体では学年の代わりに「会員」と出る
        const 区分たち = useScoreStore.getState().divisions || [];
        const memberList = members
          .map((member) => {
            const 区分の名前 = 区.人の区分の名前(member, 区分たち);
            return `${member.name}(${学.学年の名前(member)}${区分の名前 ? '・' + 区分の名前 : ''})`;
          })
          .join(', ');
        // 団体の種類・呼び方・区分。大学（4 年）で区分の無い団体（これまでの形）には足さない
        const 団体の案内 = () => {
          const 決 = 学.今の決まりを見る();
          const 区分 = 区.区分たち(区分たち).map((一つ) => 一つ.name);
          if (!決.学年なし && 学.既定の種類 === 決.種類 && !区分.length) return '';
          const 呼 = 決.呼び方;
          return (
            `\n\n[この団体]\n- 種類: ${学.種類の説明(決)}` +
            (決.学年なし
              ? `\n- 学年・期・進級・卒業はありません。メンバーは「${呼.部員}」、性別は「${呼.男子}・${呼.女子}」、抜けた人は「${呼.退部}した人」と呼んでください（道具が返す性別の値は男子・女子のまま）`
              : '') +
            (区分.length ? `\n- 区分: ${区分.join('・')}（団体が作った分け方。一人にいくつでも付く）` : '')
          );
        };

        // 日付の目安（年-月-日。端末の日付で切る）。日の 0 は前の月の末日
        const now = new Date();
        const y = now.getFullYear();
        const m = now.getMonth();
        const todayStr = 端末の日付(now);
        const yesterdayStr = 端末の日付(new Date(y, m, now.getDate() - 1));
        const thisMonthStart = 端末の日付(new Date(y, m, 1));
        const thisMonthEnd = 端末の日付(new Date(y, m + 1, 0));
        const lastMonthStart = 端末の日付(new Date(y, m - 1, 1));
        const lastMonthEnd = 端末の日付(new Date(y, m, 0));
        // 今年度（団体の年度の始まりの月から。既定は 4月1日〜翌3月31日。src/gakunen.js）
        const 年度の範囲 = 学.年度の範囲(学.年度(now));
        const fiscalYearStart = 端末の日付(年度の範囲.始め);
        const fiscalYearEnd = 端末の日付(年度の範囲.終わり);

        // 履歴で開いている記録。「この記録」「この試合」と聞かれたときに、どれを指すか分かるように渡す
        //（AI のボタンは記録の画面では出さないので、開いている記録は履歴の詳細だけ）
        const 開いている記録の案内 = () => {
          if (currentRouteName !== '履歴' || historyViewMode !== 'detail' || !selectedHistorySessionId)
            return '';
          const 記録 = sessions.find((記録1件) => 記録1件 && 記録1件.id === selectedHistorySessionId);
          if (!記録) return '';
          const 日付 = new Date(記録.date || 0);
          return `\n\n[いま開いている記録]\n- 日付: ${日付.getFullYear()}-${日付.getMonth() + 1}-${日付.getDate()} / 題: ${記録.title || '無題'} / id: ${記録.id}\n- 「この記録」「この試合」「今見ている記録」など、どの記録か言わずに聞かれたら、この記録のことです。getSessionsByDate の sessionId にこの id を渡して読んでください。`;
        };
        const relevantQA = selectQAs(userMsg, 個人);
        const qaSection = relevantQA ? `\n\n【アプリ操作・仕様Q&A（関連する項目のみ）】\n${relevantQA}` : '';
        // 基本の指示（systemInstructionBase）に、その日・その団体でしか
        // 決まらないものだけを足す。決まりごとを二重に書くと、食い違ったときに
        // どちらが効いているか分からなくなる
        // 部員・記録が無いときは数える道具を渡さない（下の tools）。そのことを指示文にも一言足す
        const 団体の中身 = { 部員の数: members.length, 記録の数: sessions.length };
        const fullInstruction =
          (個人 ? 個人用.個人用の指示文(systemInstructionBase, members[0]) : systemInstructionBase) +
          qaSection +
          `\n\n[日付の目安 (YYYY-MM-DD)]\n- 今日: ${todayStr} / 昨日: ${yesterdayStr}\n- 今月: ${thisMonthStart} 〜 ${thisMonthEnd}\n- 先月: ${lastMonthStart} 〜 ${lastMonthEnd}\n- 今年度: ${fiscalYearStart} 〜 ${fiscalYearEnd}` +
          開いている記録の案内() +
          団体の案内() +
          門.足りないときの案内(団体の中身, 個人) +
          (個人
            ? `\n[話し相手（本人）: ${memberList}]`
            : `\n[部員一覧（計${members.length}名）]\n${memberList}`);

        // お試しモードは本物の模型にも中継にも送らない。質問例だけ、道具の結果から答えを組む偽の模型（src/otameshiAI.js）
        const お試しの模型 = お試し中 ? require('./otameshiAI').お試しの模型() : null;
        // 鍵の引数は飾り。中継が本物の鍵に付け替える（baseUrl と Authorization は SDKの設定 が足す）
        const genAI = お試しの模型 ? null : new GoogleGenerativeAI('chukei');
        const 中継の設定 = お試しの模型 ? null : await 中継.SDKの設定(証の取り直し);

        /**
         * 順位や全体の数字を出す道具が数える人（分析画面の順位と同じ顔ぶれ。src/chatStats.js の 顔ぶれ）。
         * ふだんは現役だけで、分析画面の「卒業生も表示」が ON なら卒業・退部した人と卒業生も入れる（A10。前は名簿の
         * 全員で、卒業・退部した人も順位に入っていた）。個人ログインは本人だけなので、そのまま
         */
        // 名前を挙げた問いは、全員で並べてからその人の行だけにする（件数で先に切ると、その人が落ちる）
        const 名前がある = (引数) => Array.isArray(引数.memberNames) && 引数.memberNames.length > 0;
        const 名指しにする = (結果, 欄たち, 引数) =>
          require('./chatAggregate').挙げた人だけにする(
            結果,
            欄たち,
            members,
            引数.memberNames,
            useScoreStore.getState().divisions || []
          );
        const 名指しの欄 = (結果) =>
          Object.fromEntries(
            ['名前での絞り込み', '見つからない名前', '決められない名前', '条件に合わず出していない人']
              .filter((欄) => 結果[欄])
              .map((欄) => [欄, 結果[欄]])
          );
        const 数える顔ぶれ = () => {
          if (個人) return members;
          const 店 = useScoreStore.getState();
          return 顔ぶれ(members, { 卒業生たち: 店.alumni, 卒業生も: !!店.showAlumniInAnalysis });
        };

        /**
         * 分析画面のランキングの基準（射数の下限）。設定は期間の種類ごと（'すべて'・'期間指定' など）で、
         * 「最多比」なら期間でいちばん引いた人の射数 × 割合、「N 射以上」なら N。
         * 最多は、順位を付ける人（顔ぶれを性別・学年で絞った人）の中で見る（分析画面と同じ。A10）
         */
        const 分析の順位の基準 = (期間, 期間の種類, 対象の記録, 絞り) => {
          const 設定 = (useScoreStore.getState().analysisRankingSettings || {})[期間の種類] || {
            type: 'ratio',
            value: 0,
          };
          if (設定.type === 'count') return Math.max(1, Number(設定.value) || 0);
          const 下見 = 全員の成績(数える顔ぶれ(), 対象の記録, {
            期間,
            最小射数: 0,
            性別: 絞り && 絞り.性別,
            学年: 絞り && 絞り.学年,
          });
          const 最多 = Math.max(0, ...下見.一覧.map((人) => 人.射数));
          return Math.max(1, Math.floor(最多 * (Number(設定.value) || 0)));
        };

        // タグで絞った成績。tags を渡されたときだけ絞る。当たる記録が無いときは、使えるタグを添えて返す
        // （模型がタグの名前を選び直せるように）。成績の 3 つの道具が共通で使う
        const タグで絞った記録 = (タグたち) => {
          const 絞り = タグで絞る(sessions, タグたち);
          const 表示 = 絞り.絞った
            ? {
                タグ: 絞り.タグ,
                当たった記録の件数: 絞り.当たった件数,
                ...(絞り.当たった件数 === 0
                  ? { 使えるタグ: 絞り.使えるタグ }
                  : { 当たったタグ: 絞り.当たったタグ }),
              }
            : null;
          const 添え書き = 絞り.絞った
            ? 絞り.当たった件数 === 0
              ? 'そのタグが付いた記録はありません。使えるタグの中から選び直すか、その旨を伝えてください。'
              : `タグ「${絞り.タグ.join('」「')}」に当たる記録 ${絞り.当たった件数} 件だけで集計しています（当たったタグ：${絞り.当たったタグ.join('・')}）。「タグで絞った数字」であることと、どのタグで数えたかを答えに添えてください。`
            : '';
          return { 記録たち: 絞り.記録たち, 表示, 添え書き };
        };

        // 道具の宣言（src/chatTools.js）
        const tools = 道具の宣言(学.今の決まりを見る().在籍の学年.length);
        // 個人ログインには、全員の成績・出欠・部員の追加の道具は出さない。本人の分だけの道具にする
        const ある道具 = new Set(tools[0].functionDeclarations.map((一つ) => 一つ.name)); // 絞る前の全部
        if (個人) tools[0].functionDeclarations = 個人用.個人向けの道具(tools[0].functionDeclarations);
        // 部員がいない団体に数える道具を、記録が無い団体に記録・分析の道具を渡さない（2026-11-13。src/chatGate.js）
        tools[0].functionDeclarations = 門.渡す道具(tools[0].functionDeclarations, 団体の中身);

        const model =
          お試しの模型 ||
          genAI.getGenerativeModel(
            {
              // flash-lite は最も軽い層で、道具の使い忘れや数字の取り違えが起きやすい。
              // flash に上げると質問の取り違えが減る。そのぶん無料枠の消費は速く、
              // 上限（429）に当たりやすくなるので、当たったときの待ちの作りはそのまま残す
              // 2026-09-13 に 3.6-flash へ。2.5-flash は新しい鍵では使えず、無料枠も模型ごとなので、
              // 写真の読み取りと同じ模型にそろえる（道具の呼び出しは検証環境で確かめた）
              model: 頼む模型,
              systemInstruction: fullInstruction,
              tools,
            },
            中継の設定
          );

        // 会話の中身（contents）は自分で持ち、SDK の startChat は使わない。
        //   ・履歴は「いま送る発言の手前まで」。newMessages には送る発言も入っているので、
        //     slice(1) だと同じ発言が履歴と送信で二重になり、模型が「はたはまはたはま」と
        //     名前を二重に読んだ（3.6-flash で実際に）。先頭のあいさつも外す
        //   ・SDK 0.24 の startChat は、流し読みのときに模型の返事から thoughtSignature を
        //     落とし（空の text にして「返事が無効」扱い→履歴に積まない）、道具の返事を
        //     role:'function' で送る。3.x の模型はどちらも受けず、道具を使う質問が
        //     「Role 'function' is not supported」「function response turn comes immediately
        //     after a function call turn」の 400 になった（2026-09-14、本番で）
        // 送るのは新しい 20 件まで（前は端末に残した 50 件を毎回。D5）。先頭は使う人の発言から
        const 会話 = newMessages
          .slice(1, -1)
          .slice(-20)
          .map((msg) => ({
            role: msg.role === 'user' ? 'user' : 'model',
            parts: [
              { text: msg.role === 'actionCard' ? `[システムのデータ追加提案: ${msg.status}]` : msg.text },
            ],
          }));
        while (会話.length && 会話[0].role !== 'user') 会話.shift();

        // 流しながら出す。全文ができるまで待たせると、道具を使う質問では
        // 数秒から十数秒、砂時計だけを見せることになる。
        // 道具を呼ぶときは文字が来ないので、その回は何も出ないだけで済む
        // 送り直したときは、前の回の言いかけを消してから
        const 前の札 = 途中の札;
        if (前の札) setMessages((前) => 前.filter((文) => 文.id !== 前の札));
        const この札 = generateMsgId();
        途中の札 = この札;
        let 途中の文 = '';
        // 直前の返事で、模型が呼んできた道具。SDK の response.functionCalls() は使わない。
        // 流れてきた 1 つのかけらに道具の呼び出しが 2 つ以上あると、SDK は最後の 1 つを
        // 人数ぶん返す（集約で部品を使い回す不具合。@google/generative-ai 0.24.1）。
        // 同じ道具を繰り返し動かし、返りの名前も食い違ってしまう。積んだ部品（模型の部品）から取る
        let 呼ばれた道具 = [];
        const 道具の呼び出しを取る = (部品たち) =>
          部品たち.filter((一つ) => 一つ && 一つ.functionCall).map((一つ) => 一つ.functionCall);
        // 直前の返事の文も、同じ理由で積んだ部品から取る。response.text() は、文と署名だけの空の部品など
        // 2 つ以上が 1 つのかけらに来ると、同じ文を重ねたり（答えです答えです）、途中の文を落としたりする
        let 返事の文 = '';
        const 文を取る = (部品たち) =>
          部品たち
            .filter((一つ) => 一つ && typeof 一つ.text === 'string')
            .map((一つ) => 一つ.text)
            .join('');
        // 最後に送った中身。答えの文が空だったとき、同じ内容で 1 回だけ送り直すために取っておく
        let 最後に送った中身 = null;
        const 送る = async (中身) => {
          やめたなら抜ける();
          最後に送った中身 = 中身;
          途中の文 = '';
          呼ばれた道具 = [];
          返事の文 = '';
          会話.push({ role: 'user', parts: 中身 });
          // 模型の返事の部品は、かけらのまま（thoughtSignature ごと）積む。次の送信で
          // そのまま返さないと「Function call is missing a thought_signature」になる
          const 模型の部品 = [];
          let 返り;
          const 送った時刻 = Date.now();
          // 混んでいて断られた（503 など）ときは、この往復だけ少し待って 1 回送り直す（D6。前は 10 秒待って、
          // 道具の往復ごと最初からやり直していた）。中継はもう 2・4・8 秒待って模型を替えているので、待つのは短く
          const 流す = () => model.generateContentStream({ contents: 会話 }, { signal: 止める手.signal });
          const 流しを始める = async () => {
            const 始めた = Date.now();
            try {
              return await 流す();
            } catch (誤り) {
              やめたなら抜ける();
              const 番号 = 誤りの状態番号(誤り);
              const 一時 =
                番号 === 503 ||
                [500, 502, 504].includes(番号) ||
                /\b503\b/.test(String((誤り && 誤り.message) || ''));
              if (!一時) throw 誤り;
              // 中継が締め切りまで待ちきった（または 1 回に 60 秒以上かかった）なら、ここでも外でも送り直さない（11/20 本人）
              if (中継.待ちきったか(誤り, 始めた)) {
                if (誤り && typeof 誤り === 'object') 誤り.待ちきった = true;
                throw 誤り;
              }
              送り直し.混雑++;
              await 数えながら待つ(3);
              やめたなら抜ける();
              return await 流す();
            }
          };
          try {
            返り = await 流しを始める();
            // 流れが途中で切れると、返事全体の約束（response）も失敗する。ここで受け止めないと
            // 誰も待っていない約束の失敗として便りに届く（本番で 2 通）。失敗そのものは
            // 下の for await が投げるので、そちらで扱う
            返り.response.catch(() => {});
            await 流しながら出す(返り, 模型の部品);
          } catch (誤り) {
            // やめたときも「切れた」誤りが来る。送り直さない
            if (止める手.signal.aborted || !流れが切れたか(誤り)) throw 誤り;
            // 流し読みが途中で切れたら、もう 1 回だけ流し読みで送り直す。途中まで出した文は消して出し直す。
            // 前は流さずに（generateContent で）送り直していたが、流さない道は答え全部ができるまで
            // 1 字も届かず、中継も写真用の並び（1 つ 45 秒まで待つ）を通る。2026-10-20・21 に本番で
            // 70〜100 秒無言のまま iPhone の Safari に切られ（Load failed）、3 回とも答えが出なかった
            console.warn(
              '[AIChatBot] 流し読みが切れたので、もう一度流し読みで送り直します',
              誤り && 誤り.message
            );
            模型の部品.length = 0;
            途中の文 = '';
            送り直し.流れが切れた++;
            返り = await 流す();
            返り.response.catch(() => {});
            await 流しながら出す(返り, 模型の部品);
          }
          if (模型の部品.length) 会話.push({ role: 'model', parts: 模型の部品 });
          呼ばれた道具 = 道具の呼び出しを取る(模型の部品);
          返事の文 = 文を取る(模型の部品);
          Geminiの時間.push(Date.now() - 送った時刻);
          return 返り;
        };
        // 流れてきたかけらを積み、文字があれば途中の札に出す
        const 流しながら出す = async (返り, 模型の部品) => {
          for await (const かけら of 返り.stream) {
            やめたなら抜ける();
            const 部品 =
              (かけら.candidates &&
                かけら.candidates[0] &&
                かけら.candidates[0].content &&
                かけら.candidates[0].content.parts) ||
              [];
            for (const 一つ of 部品) 模型の部品.push(一つ);
            let 文 = '';
            try {
              文 = かけら.text() || '';
            } catch {
              // 道具の呼び出しだけのかけらは文字を持たない（text() が投げる）
            }
            if (!文) continue;
            if (!最初の字の時刻) 最初の字の時刻 = Date.now();
            途中の文 += 文;
            const いま = ポイントの字(途中の文);
            setMessages((前) => {
              const 札付き = { id: この札, role: 'model', text: いま };
              return 前.some((文) => 文.id === この札)
                ? 前.map((文) => (文.id === この札 ? 札付き : 文))
                : [...前, 札付き];
            });
          }
        };

        console.log('[AIChatBot] Sending message with Function Calling enabled...');
        let result = await 送る([{ text: userMsg }]);
        let response = await result.response;

        // Function Calling の処理ループ
        let calls = 呼ばれた道具;
        let loopCount = 0;

        while (calls && calls.length > 0 && loopCount < 5) {
          loopCount++;
          道具の様子を置く(道具を使っている間の字(calls));
          const functionResponses = [];
          let hasPendingAction = false;
          const pendingActionCards = [];
          // 画面の移動・案内の開始（窓は 0.5 秒で閉じる）の答え。道具がこれだけなら、模型へ返す往復をしない（D4）
          const 閉じる答え = [];

          const 残りの知らせ = [];
          // 待っているカードを閉じるか（書き方の直し、または同じ人をまた頼んだとき）。別の人の頼みなら前のカードは残す
          let 前のカードを閉じる = false;
          for (const 来た of calls) {
            やめたなら抜ける();
            // 来た のほうは会話の控え（模型へ返す）なので、書き換えない
            const call = { ...来た, args: 引数をそろえる(tools, 来た.name, 来た.args) };
            // 引数の中身には部員の氏名が入る。共用端末で読まれるので、
            // どの引数が来たかだけにする（不具合を追うにはこれで足りる）
            console.log('[AIChatBot] Function Called:', call.name, Object.keys(call.args || {}));
            if (call.name && !使った道具.includes(call.name)) 使った道具.push(call.name);
            // 改善のためのログには引数も残す（期間・名前・絞り込みで、答えが合っていたかを後から確かめる）
            if (道具の引数.length < 12)
              道具の引数.push({ 名: call.name || '', 引数: 改善.小さくする(call.args || {}, 2000) });

            // 個人ログインは、出していない道具を模型が呼んできても動かさない。
            // 「本人の分だけ」を、指示文の断りだけに頼らず、道具の側でも止める
            if (個人 && !個人用.個人が使える道具.includes(call.name)) {
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: {
                    success: false,
                    message: '個人で入っているときは使えない操作です。団体の担当者に頼むよう伝えてください。',
                  },
                },
              });
              continue;
            }

            // 無い名前の道具（模型の打ち間違い）。返事を返さないと、ほかの道具と一緒に呼ばれたときに返事の数が合わず、
            // 質問ごと断られる（2027-01-02）
            if (!ある道具.has(call.name)) {
              console.warn('[AIChatBot] 無い名前の道具が呼ばれました:', String(call.name).slice(0, 60));
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: {
                    success: false,
                    message: 'その名前の道具はありません。渡してある道具の名前で呼び直してください。',
                  },
                },
              });
              continue;
            }

            // 渡していない道具（部員・記録が無い）も、呼ばれても動かさない
            if (!門.渡してよい道具か(call.name, 団体の中身)) {
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: { success: false, message: 門.渡していないときの返事 },
                },
              });
              continue;
            }

            if (
              call.name === 'makeBalancedTeams' &&
              !(call.args.teamSize > 0) &&
              !(call.args.splitInto > 0)
            ) {
              // 1 組の人数も組の数も無い（teamSize は必須でなくなった。組の数で全員を分けるときに聞き返させないため）。
              // 組まずに、どちらかを決めてもらう（そのまま組むと 1 人ずつの組になる）
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: {
                    success: false,
                    message:
                      '組を作るには、1 組の人数（teamSize）か、全員を分ける組の数（splitInto）が要ります。利用者の言葉から分かるほうを渡して呼び直してください。どちらも分からないときだけ、1 組の人数か組の数を利用者に聞いてください。',
                  },
                },
              });
              continue;
            }
            if (call.name === 'makeBalancedTeams') {
              // 組分けは src/chatTeams.js で済ませる（10/17 に AI が自分で組んで、人を外し・数え違え・ばらついた）
              const { 組を作る } = require('./chatTeams');
              // 「男子だけで」は、絞った人だけで組む（前は絞れず、余りの聞き返しになっていた。10/20 の AI のログ）
              const 絞り = { 性別: call.args.gender, 学年: call.args.grade };
              const 並び = (値) => (Array.isArray(値) ? 値 : []);
              // 「山田・佐藤」を 1 組ぶんの名前に分ける
              const 名前の組 = (値) =>
                並び(値).map((文) =>
                  String(文)
                    .split(/[・、,，\s]+/)
                    .filter(Boolean)
                );
              // 名前を挙げた人のほかは現役だけで組む（名簿には卒業・退部した人も残っている。A10）
              const タグ絞り = タグで絞った記録(call.args.tags);
              const 結果 = 組を作る(人を絞る(members, 絞り), タグ絞り.記録たち, {
                現役だけ: true,
                区分たち: useScoreStore.getState().divisions || [],
                期間: 期間にする(call.args.dateFrom, call.args.dateTo),
                一組の人数: call.args.teamSize,
                全員を分ける組の数: call.args.splitInto,
                外す: 並び(call.args.excludeNames),
                余り: call.args.remainder,
                目的: call.args.goal,
                組の数: call.args.teamCount,
                だけ: 並び(call.args.onlyNames),
                必ず入れる: 並び(call.args.mustInclude),
                同じ組: 名前の組(call.args.together),
                別の組: 名前の組(call.args.apart),
                散らす: 並び(call.args.spread),
              });
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: {
                    ...結果,
                    ...(絞り.性別 || 絞り.学年 ? { 絞り込み: 絞り } : {}),
                    // ほかの道具と同じく、どのタグで見込んだかを返す（前は黙っていた）
                    ...(タグ絞り.表示 ? { タグでの絞り込み: タグ絞り.表示 } : {}),
                    message:
                      タグ絞り.添え書き +
                      '組分けは計算済みです。組の順番・顔ぶれ・数字をそのまま伝え、自分で組み替えたり計算し直したりしないでください。' +
                      `組の数は 組の人数の内訳（${結果.組の人数の内訳}）のとおりに伝えてください（「3人ずつ5組」のように内訳と違う言い方をしない）。` +
                      (絞り.性別 || 絞り.学年
                        ? '絞り込み の人だけで組んでいます。そのことを添えてください。'
                        : '') +
                      '「見込みの的中率」は、次に組で立ったときの組の的中率の見込み（一人ひとりの期間の的中率を、射数が少ないほど部全体の的中率に寄せたものの平均）で、組どうしの差が 組の見込みの開き です。各組の見込みの範囲や、いちばん高い組・低い組との差を言うときは、組の見込みの範囲 をそのまま写し、自分で数字を選び出さないでください。' +
                      (結果.見積もった人.length
                        ? '見積もった人 には、期間に記録が無いので期間の外の記録から見込んだことを必ず添えてください。'
                        : '') +
                      (結果.見つからない名前.length
                        ? '見つからない名前 は外せていません。利用者に名前を確かめてください。'
                        : '') +
                      (結果.同じ名前が複数.length
                        ? '同じ名前が複数 の人は外せていません。どの人か利用者に聞いてください。'
                        : '') +
                      (結果.余った人.length
                        ? '余った人 は組に入れていません。そのことを伝えてください。'
                        : '') +
                      (結果.目的 === '強い順'
                        ? '強い順：1 組目がいちばん見込みの高い組です。組の見込みの開きは、そろえていないので気にしなくてよい。'
                        : '') +
                      (結果.選ばなかった人
                        ? '組の数の指定で 選ばなかった人 がいます。そのことと、選び方を伝えてください。'
                        : '') +
                      (結果.守れなかった決まり.length
                        ? `守れなかった決まり（${結果.守れなかった決まり.join('／')}）を必ず伝えてください。`
                        : ''),
                  },
                },
              });
              continue;
            }

            if (call.name === 'getAllMembersStats') {
              const { dateFrom, dateTo, sortBy, limit, minShots, gender, grade } = call.args;

              // 数える・並べる・絞るは、すべてここで済ませる。
              // 人数ぶんの表を渡して模型に選ばせると取り違えるため。
              // 期間の日付は端末の時刻で読む（期間にする。世界標準時で読むと月初の朝練が落ちる）
              const 期間 = 期間にする(dateFrom, dateTo);
              // 最小射数を模型が渡さないときは、分析画面のランキングの基準（設定の「最多比」か「N 射以上」）
              // をそのまま使う。前は 1 射から順位に入れていて、画面のランキングに出ない人が
              // チャットでは首位になった
              const タグ絞り = タグで絞った記録(call.args.tags);
              // 題・覚え書きの言葉でも絞る（「リーグ戦に出た選手」など。タグに無く題にだけある）
              const 題絞り = 題で絞る(タグ絞り.記録たち, call.args.keyword);
              // タグや題で絞ったときは、「最多比」の最多も絞った記録で数える。全部の記録の最多で比べると、
              // 試合だけの順位なのに練習の射数が基準になり、誰も順位に入らなかった
              const 基準 = 分析の順位の基準(
                期間,
                dateFrom || dateTo ? '期間指定' : 'すべて',
                タグ絞り.表示 || 題絞り.絞った ? 題絞り.記録たち : sessions,
                { 性別: gender, 学年: grade }
              );
              const 最小射数 = Number.isFinite(minShots) ? minShots : 基準;
              const 名指し = 名指しにする(
                全員の成績(数える顔ぶれ(), 題絞り.記録たち, {
                  期間,
                  並び: sortBy,
                  件数: 名前がある(call.args) ? undefined : limit,
                  最小射数,
                  性別: gender,
                  学年: grade,
                }),
                ['一覧'],
                call.args
              );
              const 結果 = 名指し.結果;

              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: {
                    並び: 結果.並び,
                    数えた記録の件数: 結果.数えた記録,
                    順位を付けた人数: 結果.人数,
                    射数が足りず外した人数: 結果.射数が足りず外した人数,
                    順位の基準の射数: 最小射数,
                    団体全体: 結果.全体,
                    順位: 結果.一覧,
                    ...名指しの欄(結果),
                    ...(結果.絞り込み ? { 絞り込み: 結果.絞り込み } : {}),
                    ...(結果.並び === '安定'
                      ? { 散らばりを出せず外した人数: 結果.散らばりを出せず外した人数 }
                      : {}),
                    ...(タグ絞り.表示 ? { タグでの絞り込み: タグ絞り.表示 } : {}),
                    ...(題絞り.絞った
                      ? { 題での絞り込み: { 言葉: 題絞り.言葉, 当たった記録の件数: 題絞り.当たった件数 } }
                      : {}),
                    message:
                      名指し.添え書き +
                      タグ絞り.添え書き +
                      (題絞り.絞った
                        ? 題絞り.当たった件数 === 0
                          ? `題や覚え書きに「${題絞り.言葉}」を含む記録はありません。searchSessions で記録の題を確かめるか、その旨を伝えてください。`
                          : `題や覚え書きに「${題絞り.言葉}」を含む記録 ${題絞り.当たった件数} 件だけで集計しています。そのことを答えに添えてください。`
                        : '') +
                      (Number.isFinite(minShots)
                        ? `${最小射数} 射に満たない人は順位から外しました。`
                        : 最小射数 > 1
                          ? `分析画面のランキングと同じ基準で、${最小射数} 射に満たない人は順位から外しました（外した人数は 射数が足りず外した人数）。`
                          : '') +
                      (結果.絞り込み
                        ? '絞り込み の人だけで数えて順位を付けました（団体全体 もその人たちの合計です）。'
                        : '') +
                      (結果.並び === '安定'
                        ? `記録ごとの散らばり は、4 射以上引いた記録ごとの的中率の標準偏差（ポイント）で、小さいほど安定しています。4 射以上の記録が 3 件に満たない人は並べていません（散らばりを出せず外した人数）。`
                        : '') +
                      '順位・並べ替え・絞り込みは集計済みです。返した順番と数字をそのまま使い、' +
                      '自分で並べ替えたり計算したりしないでください。的中率は百分率です。',
                  },
                },
              });
            } else if (call.name === 'getAttendanceStats') {
              const { dateFrom, dateTo, sortBy, limit, gender, grade, byMonth, maxRate, minRate } = call.args;
              // 出欠画面と同じ決まりで数えるため、正規練習日を読む（読めなければ記録の出欠の印で数える）
              let 練習日 = {};
              try {
                練習日 = await 練習日を読む(useScoreStore.getState().activeGroupId);
              } catch (誤り) {
                console.warn('[AIChatBot] 練習日を読めませんでした:', 誤り);
              }
              if (byMonth) {
                // 月ごと（「各月でカウントして」「3分の1以下だった月の数」）。月を回すのも数えるのもここで
                const 名指し = 名指しにする(
                  出欠を月ごとに(members, sessions, {
                    期間: 期間にする(dateFrom, dateTo),
                    練習日,
                    性別: gender,
                    学年: grade,
                    出席率の上限: Number.isFinite(maxRate) ? maxRate : undefined,
                    件数: 名前がある(call.args) ? undefined : limit,
                    区分たち: useScoreStore.getState().divisions || [],
                    今の一年生の期: useScoreStore.getState().currentFreshmanTerm,
                    手がかり: 入部の手がかり(useScoreStore.getState()),
                  }),
                  ['一覧'],
                  call.args
                );
                const 月ごと = 名指し.結果;
                functionResponses.push({
                  functionResponse: {
                    name: call.name,
                    response: Object.assign({}, 月ごと, {
                      message:
                        名指し.添え書き +
                        (月ごと.数え方 === '練習日'
                          ? '月ごとに、その月の正規練習日について数えました（出欠画面と同じ数え方）。'
                          : 月ごと.記録の出欠で数えた月
                            ? `月ごとに、その月の正規練習日について数えました。${月ごと.記録の出欠で数えた月.join('・')} は練習日が登録されていないので、記録に付いた出欠の印で数えました。`
                            : '正規練習日が登録されていないので、月ごとに、記録に付いた出欠の印で数えました。') +
                        (Number.isFinite(maxRate)
                          ? `出席率が ${maxRate}% 以下だった月を人ごとに数え、多い順に並べました（当てはまった月の数）。`
                          : '') +
                        '数字と並びはそのまま使ってください。',
                    }),
                  },
                });
                continue;
              }
              const 名指し = 名指しにする(
                出欠の集計(members, sessions, {
                  期間: 期間にする(dateFrom, dateTo),
                  練習日,
                  並び: sortBy,
                  件数: 名前がある(call.args) ? undefined : limit,
                  性別: gender,
                  学年: grade,
                  出席率の上限: Number.isFinite(maxRate) ? maxRate : undefined,
                  出席率の下限: Number.isFinite(minRate) ? minRate : undefined,
                  今の一年生の期: useScoreStore.getState().currentFreshmanTerm,
                  手がかり: 入部の手がかり(useScoreStore.getState()),
                }),
                ['一覧', '一度も来ていない人', 'まだ入部していなかった人'],
                call.args
              );
              const 結果 = 名指し.結果;
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign({}, 結果, {
                    message:
                      名指し.添え書き +
                      (結果.一度も来ていない人.length
                        ? `期間に一度も来ていない ${結果.一度も来ていない人.length} 人は順位に入れず「一度も来ていない人」に分けました。答えでも順位とは分けて伝えてください。`
                        : '') +
                      ((結果.まだ入部していなかった人 || []).length
                        ? '「まだ入部していなかった人」は、今の学年から見てその年度にはいなかった人です。欠席とは言わず、その人のことを聞かれたときだけ、入部前だったと伝えてください。'
                        : '') +
                      (結果.数え方 === '練習日' && !結果.練習日数
                        ? 'この期間の正規練習日には、まだ数える日がありません（これからの練習日と、記録がまだ保存されていない今日の練習日は数えません）。欠席とは言わず、まだ集計できないと伝えてください。'
                        : 結果.数え方 === '練習日'
                          ? `正規練習日 ${結果.練習日数} 日について、記録に出ていれば「来た」、記録が無ければ「欠席」と数えました（出欠画面と同じ数え方。出席率＝来た回数÷今日までの練習日数。今日の分は、記録が保存されてから数えます）。`
                          : '正規練習日が登録されていないので、記録に付いた出欠の印を数えました。出欠を付けずに保存された記録は数に入れていません。') +
                      '遅刻・早退は「来た」に数えています。順位と数字はそのまま使ってください。',
                  }),
                },
              });
            } else if (call.name === 'searchSessions') {
              const { keyword, dateFrom, dateTo, limit } = call.args;
              const 結果 = 記録をさがす(sessions, {
                言葉: keyword,
                期間: 期間にする(dateFrom, dateTo),
                件数: limit,
              });
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign({}, 結果, {
                    message:
                      '新しい順に返しています。見つかった件数より少なく返している場合は、その旨を伝えてください。',
                  }),
                },
              });
            } else if (call.name === 'countSessionParticipation') {
              const { keyword, dateFrom, dateTo, limit } = call.args;
              const 名指し = 名指しにする(
                参加回数を数える(members, sessions, {
                  言葉: keyword,
                  期間: 期間にする(dateFrom, dateTo),
                  件数: 名前がある(call.args) ? undefined : limit,
                }),
                ['一覧'],
                call.args
              );
              const 結果 = 名指し.結果;
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign({}, 結果, {
                    message:
                      名指し.添え書き +
                      '同じ記録に何度出ても1回と数えています。ゲストと、部員に結び付いていない人は数えていません。順位と回数はそのまま使ってください。',
                  }),
                },
              });
            } else if (call.name === 'getPositionStats') {
              const { dateFrom, dateTo, memberNames, minShots, position, gender, grade } = call.args;
              const タグ絞り = タグで絞った記録(call.args.tags);
              const 人で絞る = !!(gender || (grade != null && grade !== ''));
              const 結果 = 射位ごとの成績(
                // 名前を挙げたときは全員から、挙げないときは分析画面と同じ顔ぶれ
                人を絞る(Array.isArray(memberNames) && memberNames.length ? members : 数える顔ぶれ(), {
                  性別: gender,
                  学年: grade,
                }),
                タグ絞り.記録たち,
                {
                  期間: 期間にする(dateFrom, dateTo),
                  名前たち: memberNames,
                  最小射数: minShots,
                  人で絞る,
                  射位: position,
                  区分たち: useScoreStore.getState().divisions || [],
                }
              );
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign(
                    {},
                    結果,
                    タグ絞り.表示 ? { タグでの絞り込み: タグ絞り.表示 } : {},
                    {
                      message:
                        タグ絞り.添え書き +
                        '射位ごとの的中率です。射数の少ない射位は数字が揺れるので、率だけでなく射数も添えて伝えてください。' +
                        (結果.その射位の順位
                          ? 結果.その射位の順位.length
                            ? `その射位の順位 は「${position}」に向いている順（見込みの的中率の高い順）に並べ済みです。この順番のまま使ってください。`
                            : `「${position}」で引いた記録が（絞り込みの人の中に）ありません。そのことをそのまま伝え、ほかの道具で推し量らないでください。`
                          : '') +
                        (人で絞る
                          ? '性別・学年で絞った部員の射だけを数えています（ゲストは入りません）。'
                          : !個人 && !(Array.isArray(memberNames) && memberNames.length)
                            ? '名簿の部員だけを数えています（相手校・ゲストは入りません）。'
                            : '') +
                        'ある射位に誰が向いているかを比べて並べるときは、的中率ではなく「見込みの的中率」の高い順にしてください（射数の少ない射位の率を、本人の全体の率へ寄せた数字です）。' +
                        '誰をどこに置くかは決めていません。数字を根拠に提案してください。',
                    }
                  ),
                },
              });
            } else if (call.name === 'compareMemberStats') {
              // 2 つの期間の比べ（「最近的中率が落ちている人」）。差と並べ替えは chatStats の 二つの期間で比べる
              const 期間 = 比べる期間を決める(call.args);
              const タグ絞り = タグで絞った記録(call.args.tags);
              const 名指し = 名指しにする(
                二つの期間で比べる(数える顔ぶれ(), タグ絞り.記録たち, {
                  ...期間,
                  並び: call.args.sortBy,
                  最小射数: call.args.minShots,
                  件数: 名前がある(call.args) ? undefined : call.args.limit,
                  性別: call.args.gender,
                  学年: call.args.grade,
                }),
                ['一覧'],
                call.args
              );
              const 結果 = 名指し.結果;
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign(
                    {},
                    結果,
                    タグ絞り.表示 ? { タグでの絞り込み: タグ絞り.表示 } : {},
                    {
                      message:
                        名指し.添え書き +
                        タグ絞り.添え書き +
                        `差は 今の期間 − 前の期間 の的中率（ポイント）です。両方の期間で ${結果.最小射数} 射以上の人だけを比べました（足りない人は 射数が足りず比べなかった人数）。` +
                        'どの 2 つの期間を比べたかを日付で添えてください。差と順番は計算済みなので、そのまま使ってください。',
                    }
                  ),
                },
              });
            } else if (call.name === 'compareShotRanges') {
              // 1 本の列の前の射と後の射の比べ（「最初の 4 射と後半の 4 射」）
              const タグ絞り = タグで絞った記録(call.args.tags);
              const 名指し = 名指しにする(
                射の前後で比べる(数える顔ぶれ(), タグ絞り.記録たち, {
                  期間: 期間にする(call.args.dateFrom, call.args.dateTo),
                  前: { から: call.args.firstFrom, まで: call.args.firstTo },
                  後: { から: call.args.secondFrom, まで: call.args.secondTo },
                  並び: call.args.sortBy,
                  最小射数: call.args.minShots,
                  件数: 名前がある(call.args) ? undefined : call.args.limit,
                  性別: call.args.gender,
                  学年: call.args.grade,
                }),
                ['一覧'],
                call.args
              );
              const 結果 = 名指し.結果;
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign(
                    {},
                    結果,
                    タグ絞り.表示 ? { タグでの絞り込み: タグ絞り.表示 } : {},
                    {
                      message:
                        名指し.添え書き +
                        タグ絞り.添え書き +
                        `各記録の列の ${結果.前の射の範囲} と ${結果.後の射の範囲} を比べました。差は 後 − 前 の的中率（ポイント）で、'差が小さい' の順は前と後がそろっている（安定している）順です。` +
                        `前・後それぞれ ${結果.最小射数} 射以上の人だけを比べました。差と順番はそのまま使ってください。`,
                    }
                  ),
                },
              });
            } else if (call.name === 'aggregateStats') {
              // 万能の集計（src/chatAggregate.js）。絞り込みと切り口を模型が組み、数えて並べるのは端末
              const { 集計する } = require('./chatAggregate');
              const 引数 = call.args;
              const タグ絞り = タグで絞った記録(引数.tags);
              const 題絞り = 題で絞る(タグ絞り.記録たち, 引数.keyword);
              const 結果 = 集計する(
                Array.isArray(引数.memberNames) && 引数.memberNames.length ? members : 数える顔ぶれ(),
                題絞り.記録たち,
                {
                  切り口: 引数.groupBy,
                  期間: 期間にする(引数.dateFrom, 引数.dateTo),
                  性別: 引数.gender,
                  学年: 引数.grade,
                  名前たち: 引数.memberNames,
                  射目: { から: 引数.shotFrom, まで: 引数.shotTo },
                  射位たち: 引数.positions,
                  曜日たち: 引数.weekdays,
                  並び: 引数.sortBy,
                  向き: 引数.order,
                  最小射数: 引数.minShots,
                  件数: 引数.limit,
                  区分たち: useScoreStore.getState().divisions || [],
                }
              );
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign(
                    {},
                    結果,
                    タグ絞り.表示 ? { タグでの絞り込み: タグ絞り.表示 } : {},
                    題絞り.絞った
                      ? { 題での絞り込み: { 言葉: 題絞り.言葉, 当たった記録の件数: 題絞り.当たった件数 } }
                      : {},
                    {
                      message:
                        タグ絞り.添え書き +
                        (題絞り.絞った
                          ? `題や覚え書きに「${題絞り.言葉}」を含む記録だけで数えました。`
                          : '') +
                        '数字と並びは集計済みです。そのまま使い、自分で足したり並べ替えたりしないでください（計算が要るときは calculate）。' +
                        '条件 にある絞り込みと、部員でない人（ゲスト）の射は数えていないことを、必要に応じて答えに添えてください。' +
                        (結果.返していない数
                          ? `まとまりは ${結果.まとまりの数} 件で、${結果.一覧.length} 件だけ返しました。そのことを伝えてください。`
                          : ''),
                    }
                  ),
                },
              });
            } else if (call.name === 'listMembers') {
              const { 名簿を数える } = require('./chatAggregate');
              const 状態 = useScoreStore.getState();
              const 結果 = 名簿を数える(members, {
                性別: call.args.gender,
                学年: call.args.grade,
                区分: call.args.division,
                名前に: call.args.nameIncludes,
                期を出す: !!状態.useTerm,
                区分たち: 状態.divisions || [],
                卒業生: 状態.alumni || [],
                卒業生も: !!call.args.includeAlumni,
              });
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: Object.assign({}, 結果, {
                    message: '人数と内訳は数え済みです。そのまま使ってください。',
                  }),
                },
              });
            } else if (call.name === 'calculate') {
              // 計算（src/chatCalc.js）。eval は使わない
              const { 計算する } = require('./chatCalc');
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: 計算する(call.args.expression, call.args.digits),
                },
              });
            } else if (call.name === 'showFigure') {
              const 番号 = String(call.args.source || '');
              const 元 = 図の元.get(番号);
              const 作った = 元
                ? 図.図を作る(元.名, 元.結果, call.args.kind, call.args.title, {
                    零から: call.args.fromZero === true || 零からの質問,
                  })
                : {
                    error: `図の番号「${call.args.source}」が見つかりません。道具の返事の 図にするとき.source を渡してください`,
                  };
              if (!作った.error) {
                // 同じ元の図をもう出していれば（先に既定の形で出した図）、差し替える（D4）
                const 前 = この答えの図.findIndex((一つ) => 一つ && 一つ.元の番号 === 番号);
                const 置く図 = Object.assign({}, 作った, { 元の番号: 番号 });
                if (前 >= 0) {
                  この答えの図[前] = 置く図;
                  図の出どころ[前] = 元.名;
                } else {
                  この答えの図.push(置く図);
                  図の出どころ.push(元.名);
                }
              }
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: 作った.error
                    ? { success: false, ...作った }
                    : {
                        success: true,
                        出した形: 作った.形,
                        message:
                          '答えの下に図を出しました。図にある顔ぶれや数字の一覧は文に書き直さず、要点（いちばん高い・低い・傾向）を 2〜3 文で書いてください。「下の図をご確認ください」「分析タブで見られます」とは書かなくてよい。',
                      },
                },
              });
            } else if (call.name === 'getEquipmentTrend') {
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: 弓具の前後(members, sessions, String(call.args.memberName || ''), {
                    絞り: call.args.grade,
                    区分たち: useScoreStore.getState().divisions || [],
                  }),
                },
              });
            } else if (call.name === 'getDetailedMemberStats') {
              // 中身は chatStats の 一人の成績（検査できる形にした。射位は区切りと計を除いた並びで見る）
              const タグ絞り = タグで絞った記録(call.args.tags);
              const statsData = 一人の成績(
                members,
                タグ絞り.記録たち,
                String(call.args.memberName || ''),
                期間にする(call.args.dateFrom, call.args.dateTo),
                // 同じ名前の人を聞き返したあとの学年・区分（2026-12-03 本人）
                { 絞り: call.args.grade, 区分たち: useScoreStore.getState().divisions || [] }
              );
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: タグ絞り.表示
                    ? Object.assign({}, statsData, {
                        タグでの絞り込み: タグ絞り.表示,
                        message: タグ絞り.添え書き,
                      })
                    : statsData,
                },
              });
            } else if (call.name === 'getArrowLocationStats') {
              const { memberName, dateFrom, dateTo, targetType, tags, grade } = call.args;
              const タグ絞り = タグで絞った記録(tags);
              const statsData = 矢所の成績(members, タグ絞り.記録たち, String(memberName || ''), {
                dateFrom,
                dateTo,
                targetType,
                tags,
                grade,
                区分たち: useScoreStore.getState().divisions || [],
              });
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: タグ絞り.表示
                    ? Object.assign({}, statsData, {
                        タグでの絞り込み: タグ絞り.表示,
                        message:
                          (statsData.message || '') + (タグ絞り.添え書き ? ' ' + タグ絞り.添え書き : ''),
                      })
                    : statsData,
                },
              });
            } else if (call.name === 'getSessionsByDate') {
              const { date, dateFrom, dateTo, recentCount, keyword, sessionId, sortBy } = call.args;

              // 記録が無い・壊れているものを先に外す。archers が無い記録が1件でも
              // 混ざると、この道具ごと落ちて「エラー」しか返せなくなる
              let filtered = sessions
                .filter((記録) => 記録 && Array.isArray(記録.archers))
                .sort((甲, 乙) => (乙.date || 0) - (甲.date || 0));
              if (sessionId) filtered = filtered.filter((記録) => String(記録.id) === String(sessionId));
              if (keyword) {
                // 題・覚え書き・目印の当たり方は searchSessions と同じにする
                const 当たり = new Set(
                  記録をさがす(filtered, { 言葉: keyword, 件数: filtered.length }).一覧.map((記録) => 記録.id)
                );
                filtered = filtered.filter((記録) => 当たり.has(記録.id));
              }

              if (Number.isFinite(Number(recentCount)) && Number(recentCount) > 0) {
                filtered = filtered.slice(0, Math.floor(Number(recentCount)));
              } else if (date) {
                const target = new Date(日付の始まり(date) || NaN);
                filtered = filtered.filter((記録) => {
                  const 日付 = new Date(記録.date || 0);
                  return (
                    日付.getFullYear() === target.getFullYear() &&
                    日付.getMonth() === target.getMonth() &&
                    日付.getDate() === target.getDate()
                  );
                });
              } else if (dateFrom || dateTo) {
                const { 始め, 終わり } = 期間にする(dateFrom, dateTo);
                filtered = filtered.filter((記録) => (記録.date || 0) >= 始め && (記録.date || 0) <= 終わり);
              }

              // 的中で並べる（「今月いちばん当たった日」）。上限で切る前に並べないと、いちばんの記録が落ちる
              if (sortBy === '的中率' || sortBy === '的中数') {
                const 鍵 = sortBy === '的中率' ? '的中率' : '的中';
                const 数 = new Map(filtered.map((記録) => [記録, 記録の的中(記録)]));
                filtered = filtered
                  .filter((記録) => 数.get(記録).射数 > 0)
                  .sort(
                    (甲, 乙) =>
                      (数.get(乙)[鍵] || 0) - (数.get(甲)[鍵] || 0) || (乙.date || 0) - (甲.date || 0)
                  );
              }

              // 上限を置く。引数なしで呼ばれると全記録を人ごとの内訳付きで返し、
              // 返す量が膨れて遅くなるうえ、模型が読み切れず数字を取り違える
              const 上限 = 30;
              const 当たった件数 = filtered.length;
              filtered = filtered.slice(0, 上限);

              // 個人ログインでは、交代の相手（他の人）の分は空にしてあるので載せず、
              // 他の人の列が空なのでチームごとの的中も載せない
              const sessionData = filtered.map((記録) =>
                記録の要約(記録, { 載せない名前: 個人 ? 他の人 : null, チームも: !個人 })
              );

              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: {
                    count: sessionData.length,
                    並び: sortBy === '的中率' || sortBy === '的中数' ? sortBy + 'の高い順' : '新しい順',
                    当たった件数,
                    返していない件数: Math.max(0, 当たった件数 - sessionData.length),
                    sessions: sessionData,
                    // 記録が 1 件なら、人ごとの ○× を記録表の図にできる（_ で始まるので模型には渡さない。src/chatFigures.js）
                    ...(filtered.length === 1
                      ? { _記録表: 記録表の図の元(filtered[0], { 載せない名前: 個人 ? 他の人 : null }) }
                      : {}),
                    message:
                      sessionData.length === 0
                        ? '該当する記録が見つかりませんでした。'
                        : 当たった件数 > sessionData.length
                          ? `${当たった件数}件のうち、新しい順に${sessionData.length}件だけ返しました。全部を数えたいときは getAllMembersStats を期間付きで使ってください。返していない記録があることを利用者に伝えてください。`
                          : `${sessionData.length}件の記録を取得しました。` +
                            (sessionData.some((記録) => 記録.チームごと)
                              ? 'チームごと はチーム（区切り）ごとに数えた的中数・射数・的中率です。「何中対何中」「どちらが勝ったか」はこの数字で答えてください（的中数の多いほうが上。同数のときや、競射などで決めた勝敗は記録に無いので決めつけない）。'
                              : ''),
                  },
                },
              });
            } else if (call.name === 'navigateToScreen') {
              // 行けない画面を渡されたら success: false で返す。前は何を渡しても success を返していたため、
              // 移動していないのに「移動しました」と答えていた。
              // 個人で開けるのは 記録・履歴・分析・メンバー・設定。出欠だけが団体の画面（MainNavigator と同じ）
              const 団体だけの画面 = ['出欠'];
              const 行ける画面 = 個人
                ? 個人用.個人が行ける画面
                : ['記録', '履歴', '分析', 'メンバー', '出欠', '設定'];
              const target = String(call.args.screenName || '');
              const 行けるか = 行ける画面.includes(target);

              if (行けるか) {
                setTimeout(() => {
                  try {
                    navigation.navigate(target);
                    setModalVisible(false);
                  } catch (誤り) {
                    console.warn('Navigation failed', 誤り);
                  }
                }, 500);
                閉じる答え.push(`${target}画面へ移動します。`);
              }

              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: 行けるか
                    ? { success: true, message: `${target}画面へ移動します。` }
                    : {
                        success: false,
                        行ける画面,
                        message:
                          団体だけの画面.includes(target) && 個人
                            ? `${target}画面は団体ログインのときだけ開けます。移動していません。その旨を伝えてください。`
                            : `${target}という画面はありません。移動していません。行ける画面の中から選び直してください。`,
                      },
                },
              });
            } else if (call.name === 'startTutorial') {
              let 開始結果 = '';
              try {
                開始結果 = 案内.startTutorial();
              } catch (誤り) {
                console.warn('[AIChatBot] startTutorial failed', 誤り);
              }
              const ライブ中 = 開始結果 === 'ライブ中';
              if (!ライブ中) {
                setTimeout(() => {
                  setModalVisible(false);
                }, 500);
                閉じる答え.push('使い方の案内を始めます。画面の案内をご覧ください。');
              }
              functionResponses.push({
                functionResponse: {
                  name: call.name,
                  response: ライブ中
                    ? {
                        success: false,
                        message:
                          'ライブ記録中は、使い方の案内を始められません。ライブを止めてからお試しください。',
                      }
                    : {
                        success: true,
                        message:
                          '使い方の案内（チュートリアル）を開始します。チャットを閉じて画面の案内をご覧ください。',
                      },
                },
              });
            } else if (call.name === 'addMember' || call.name === 'addMembers') {
              // addMembers は人ごとにカードにする（1枚ずつ見て、まとめて承認できる）
              const 人たち =
                call.name === 'addMembers'
                  ? Array.isArray(call.args && call.args.members)
                    ? call.args.members
                    : []
                  : [call.args];
              // 50 人を超える頼み・利用者が書いていない名前は登録しない（src/chatMemberGuard.js）
              const 見た = 部員の見張り.部員の頼みを確かめる(
                人たち,
                [
                  ...newMessages.filter((文) => 文.role === 'user').map((文) => 文.text),
                  // お試しの質問例は名前を書かないので、見本の人をそのまま通す（前は断られ「回答を生成できませんでした」と出た）
                  ...(お試し中 ? 人たち.map((一人) => 一人 && 一人.name) : []),
                ],
                // まだ押していないカードの人だけ（登録が済んだカードは書き方の直しの元にしない）
                newMessages
                  .filter((文) => 文.role === 'actionCard' && 文.status === 'pending')
                  .map((文) => 文.args)
              );
              if (見た.直し) 前のカードを閉じる = true;
              const 断り = 部員の見張り.断りの文(見た);
              const 残り = 部員の見張り.残りの文(見た);
              if (残り) 残りの知らせ.push(残り);
              if (断り) {
                functionResponses.push({ functionResponse: { name: call.name, response: { error: 断り } } });
                continue;
              }
              for (const 人 of 見た.通す) {
                pendingActionCards.push({
                  id: generateMsgId(),
                  role: 'actionCard',
                  actionType: 'addMember',
                  args: 人,
                  status: 'pending',
                  callName: call.name,
                  // カードを押した結果のログから、この質問のログを指す
                  元の記録: 記録id,
                });
                hasPendingAction = true;
              }
            }
          }

          // 複数の addMember カードをまとめて追加
          if (hasPendingAction) {
            // 流しながら出していた途中の札は捨てる。道具を呼ぶ前に少しだけ
            // 文字が来ることがあり、そのままだと言いかけの文が残る
            setMessages((prev) => [
              // 前に出して待っているカードは、出し直したので閉じる（名前の書き方を直す頼みなど）
              ...prev
                .filter((文) => 文.id !== この札)
                .map((文) => {
                  if (文.role !== 'actionCard' || 文.status !== 'pending') return 文;
                  // 同じ人をまた頼まれた（「あと佐藤も」で前の人ごと出し直された）なら、二重に登録しないよう前を閉じる
                  const 同じ人 = pendingActionCards.some(
                    (新) => 部員の見張り.比べる形(新.args.name) === 部員の見張り.比べる形(文.args.name)
                  );
                  return 前のカードを閉じる || 同じ人 ? { ...文, status: 'replaced' } : 文;
                }),
              ...pendingActionCards,
              // 51 人目からは出さず、もう一度頼んでもらう（src/chatMemberGuard.js）
              ...残りの知らせ.map((文) => ({ id: generateMsgId(), role: 'model', text: 文 })),
            ]);
            setIsLoading(false);
            setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
            // ここで抜けるので、答えのあとに送るログまで届かない。カードを出したことをここで残す
            //（前は部員の追加を頼んだ質問が 1 件も残っていなかった）
            改善のために({
              結果: '確かめのカード',
              カード: pendingActionCards.map((一つ) => 改善.小さくする(一つ.args, 1000)),
              ...(この答えの図.length ? { 図: 図のログ() } : {}),
            });
            return;
          }

          やめたなら抜ける();
          // 窓を閉じる道具だけだった：模型の答えは見えないので、返す往復をせずに終える（D4）
          if (閉じる答え.length && 閉じる答え.length === functionResponses.length) {
            const 文 = 閉じる答え.join('\n');
            答えを足す({ text: 文 });
            改善のために({ 答え: 文, 結果: '答えた（窓を閉じた）' });
            setIsLoading(false);
            setRetryCountdown(0);
            return;
          }

          // 図にできる結果には番号（R1 など）と作れる形を添える。模型は showFigure でそれを選ぶ。
          // 結果そのものは端末に控え、図は控えから作る（模型に数字を書き写させない）
          for (const 返し of functionResponses) {
            const 中 = 返し.functionResponse;
            if (!中 || !中.response || typeof 中.response !== 'object') continue;
            const 形 = 図.使える形(中.name, 中.response);
            const 渡す = 図.図の分を外す(中.response);
            // 模型に渡した返事（数字）も残す。1 つ 8,000 字まで
            if (道具の返事.length < 12) 道具の返事.push({ 名: 中.name, 返事: 改善.小さくする(渡す, 8000) });
            if (形.length) {
              const 番号 = `R${図の元.size + 1}`;
              図の元.set(番号, { 名: 中.name, 結果: 中.response });
              // 図を頼む質問（グラフ・表・推移・順位など）なら、既定の形（矢所→折れ線→棒→表の順で使えるもの）の図を
              // ここで作って添える。前は模型が showFigure を呼ぶ往復を待っていた（グラフの質問は 3 往復 → 2 往復。D4）
              let 出した形 = null;
              // 組分けは、頼まれなくても組ごとのカードを添える（顔ぶれを文で並べるより読みやすい。2026-12-05 本人）
              if ((図を頼む質問 || 中.name === 'makeBalancedTeams') && この答えの図.length < 5) {
                const 既定 = 図.既定の形(形);
                const 作った = 既定
                  ? 図.図を作る(中.name, 中.response, 既定, undefined, { 零から: 零からの質問 })
                  : { error: '形が無い' };
                if (!作った.error) {
                  この答えの図.push(Object.assign({}, 作った, { 元の番号: 番号 }));
                  図の出どころ.push(中.name);
                  出した形 = 既定;
                }
              }
              中.response = {
                ...渡す,
                図にするとき: {
                  source: 番号,
                  使える形: 形,
                  ...(出した形
                    ? {
                        出した形,
                        案内: `答えの下に${出した形}の図をもう出しました。ほかの形がよいときだけ showFigure を呼んでください（同じ source なら差し替わります）。図にある顔ぶれや数字の一覧は文に書き直さず、要点（いちばん高い・低い・傾向）を 2〜3 文で書いてください。`,
                      }
                    : {}),
                },
              };
            } else {
              中.response = 渡す;
            }
          }

          if (functionResponses.length > 0) {
            // 関数実行結果をモデルに返す
            result = await 送る(functionResponses);
            response = await result.response;
            calls = 呼ばれた道具;
          } else {
            break;
          }
        }

        // 道具を呼べる回数（5 回）を使い切っても、模型がまだ道具を呼ぼうとして答えの文が無いとき。
        // そのまま抜けると答えが空になり「回答を生成できませんでした」と出ていた（本番の控えで 90 件中 3 件。
        // どれも記録を何度も探す質問で、使う人は「再開して」と打ち直していた。2026-10-16 に控えで確かめた）。
        // 呼ぼうとした道具には「これ以上は呼べない」と返し、ここまでの結果で答えてもらう
        if (calls && calls.length > 0 && !返事の文.trim()) {
          console.warn('[AIChatBot] 道具を呼べる回数を使い切りました。ここまでの結果で答えてもらいます');
          result = await 送る(
            calls.map((call) => ({
              functionResponse: {
                name: call.name,
                response: {
                  success: false,
                  message:
                    '道具を呼べる回数を使い切りました。これ以上は道具を呼ばず、ここまでに受け取った結果だけで答えてください。足りないところは、足りないと正直に伝えてください。',
                },
              },
            }))
          );
          response = await result.response;
        }

        // 答えの文が空で、止められたのでもないとき（空の返事が来ることがある。2026-10-02 に本番で 1 回）は、
        // 同じ内容で 1 回だけ送り直す。使う人に「もう一度お試しください」と押させない。
        // 空の返事は会話に積んでいないので、会話の最後は送ったもの。送り直しがまた道具を呼んだときは動かさない
        const 止められた = (返り) => {
          const 候補 = 返り && 返り.candidates && 返り.candidates[0];
          return !!(
            候補 && /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/i.test(String(候補.finishReason || ''))
          );
        };
        if (
          !返事の文.trim() &&
          !(呼ばれた道具 && 呼ばれた道具.length) &&
          !止められた(response) &&
          最後に送った中身 &&
          会話.length &&
          会話[会話.length - 1].role === 'user'
        ) {
          console.warn('[AIChatBot] 答えの文が空だったので、もう一度送ります');
          const 中身 = 最後に送った中身;
          送り直し.空の答え++;
          会話.pop();
          result = await 送る(中身);
          response = await result.response;
        }

        // 答えの文は、積んだ部品から取る（response.text() は使わない。理由は 返事の文 のところ）
        let responseText = ポイントの字(返事の文);
        if (!responseText) {
          // 止められた（安全の判定など）ときも空になる。理由を追えるよう、終わりの印だけ残す
          const 候補 = response && response.candidates && response.candidates[0];
          console.warn('[AIChatBot] 答えの文が空です。終わりの印:', 候補 && 候補.finishReason);
        }

        if (!responseText || responseText.trim() === '') {
          responseText = '（回答を生成できませんでした。もう一度お試しください）';
        }

        やめたなら抜ける();
        // 途中に出していた札は捨て、確定した1件だけを残す。
        // 残したままだと、同じ答えが2つ並ぶ
        答えを足す({ text: responseText, ...(この答えの図.length ? { 図たち: この答えの図 } : {}) });
        改善のために({
          答え: responseText,
          結果: '答えた',
          // 図は形だけでなく中身も残す（題・棒の並び・表の列と行など。上限つき）
          ...(この答えの図.length ? { 図: 図のログ() } : {}),
        });
        break; // 成功
      } catch (error) {
        // 「やめる」を押した：聞いたことごと取り消し、打った文を欄に戻す。誤りではないので便りは送らない
        if (止める手.signal.aborted) {
          setMessages((前) => 送る前からの(前).filter((文) => 文.id !== 聞いた文.id));
          文を欄に戻す();
          やめたを置く(true);
          改善のために({ 結果: '使う人がやめた' });
          break;
        }
        if (!証の取り直し && 中継.証で断られたか(error)) {
          証の取り直し = true;
          continue;
        }
        // 初めの案内の部員登録で AI に届かなかったときだけ、送った文から読んで確認のカードを出す。
        // AI が文で答えたとき（学年や性別を聞き返したなど）は、その答えを優先する
        if (チュートリアル部員登録中) {
          const 抽出 = 入力から部員を読み取る(userMsg);
          if (抽出) {
            const fallbackCard = {
              id: generateMsgId(),
              role: 'actionCard',
              actionType: 'addMember',
              args: 抽出,
              status: 'pending',
              元の記録: 記録id,
            };
            setMessages((前) => [...送る前からの(前), fallbackCard]);
            setIsLoading(false);
            setRetryCountdown(0);
            改善のために({
              結果: '確かめのカード（送った文から）',
              カード: [改善.小さくする(抽出, 1000)],
              誤り: String((error && error.message) || error).slice(0, 300),
            });
            return;
          }
        }

        // 運営が止めていて中継に断られた。混雑でも不具合でもないので、待ち直さず、便りも送らない
        const 止めの案内 = await 運営の印.断りの案内('チャット', error);
        if (止めの案内) {
          答えを足す({ text: 止めの案内 });
          文を欄に戻す();
          改善のために({ 答え: 止めの案内, 結果: '止めていた' });
          break;
        }

        const is429 = error.message?.includes('429');
        const isPerDay = error.message?.includes('PerDayPerProject');
        const isPerMinute = is429 && !isPerDay;
        // 一時的な誤り（500・502・503・504）。503 は模型が混んでいる、502 は中継から Gemini に
        // つながらなかった、500・504 は上流の一時の不具合
        const 状態番号 = 誤りの状態番号(error);
        const is503 = 状態番号 === 503 || error.message?.includes('503');
        const 一時の誤りか = is503 || [500, 502, 504].includes(状態番号);

        if (一時の誤りか && attempt < MAX_RETRY && !(error && error.待ちきった)) {
          // 混んでいる（503）などの一時の誤り。中継がすでに 503 は 2・4・8 秒待って送り直しているが、
          // 山が長いことがある。利用者に送り直させる前に、もう少し待ってこちらで 1 回だけ送り直す
          await 数えながら待つ(10);
          attempt++;
          送り直し.混雑++;
          continue;
        }

        if (isPerMinute && attempt < MAX_RETRY) {
          // 1 分あたりの上限（429）。上流が言う待ち時間（なければ 35 秒）数えてから、こちらで 1 回だけ送り直す
          const match = error.message.match(/"retryDelay":"(\d+)s"/);
          await 数えながら待つ(match ? parseInt(match[1]) + 2 : 35);
          attempt++;
          送り直し.混雑++;
          continue;
        }

        console.error('AIChatBot Send Error:', error);
        // 画面で受け止めた誤りも、種類だけを便りに送る（質問や答えの中身は送らない。
        // 誤りの文言だけ）。送らないと、使う人に何が多く出ているのか運用側から見えない
        try {
          require('./errorReporter').不具合を送る('AIチャット', error);
        } catch {
          // 便りの仕組みが転んでも、チャットの知らせは出す
        }
        let errorMsg;
        if (error.message?.includes('503')) {
          errorMsg = 'ただいまAIが混み合っています。しばらく待ってからもう一度送信してください。';
        } else if (is429) {
          if (isPerDay) {
            // 上限は Gemini の無料枠で、米国太平洋時間の 0 時（日本の 16 時・冬時間は 17 時）に戻る。前は「明日0時以降」と書いていた（10/26）
            errorMsg = '今日のAIの利用上限に達しました。夕方（日本時間の16〜17時ごろ）に戻ります。';
          } else {
            errorMsg = 'AIの利用制限に達しました。しばらく時間をおいてから再度お試しください。';
          }
        } else if (error.message?.includes('404')) {
          errorMsg =
            'AI につながりませんでした（404）。続くときは、設定タブの「使い方・ヘルプ」→「お問い合わせ」から知らせてください。';
        } else if (error.message?.includes('403')) {
          errorMsg =
            'AI機能を使えませんでした。団体または個人でログインしている人だけが使えます（団体のメールアドレスの確認がまだのときも使えません）。';
        } else if (error.message?.includes('この端末の確かめ')) {
          // 中継が App Check の印で断った（401）。ログインし直しても直らない（12/31）
          errorMsg =
            'この端末を確認できませんでした。少し待ってからもう一度送信してください。続くときは、ページを読み込み直してください。';
        } else if (error.message?.includes('401') || error.message?.includes('ログインしていない')) {
          errorMsg = 'ログイン状態を確認できませんでした。ログインし直してからもう一度送信してください。';
        } else if (流れが切れたか(error)) {
          errorMsg = '通信が途中で切れました。電波の良い場所でもう一度送信してください。';
        } else if (一時の誤りか) {
          errorMsg = 'AI の返事が届きませんでした。少し待ってからもう一度送信してください。';
        } else if (状態番号 === 400) {
          errorMsg =
            '送った内容を AI が受け付けませんでした。もう一度送信してください。続くときは、チャットを閉じて開き直してください。';
        } else {
          // 英語の原文は出さない（読めないうえ、どうすればよいか分からない）。原文は記録と便りに残す
          errorMsg = `AI からの返事を受け取れませんでした${状態番号 ? `（${状態番号}）` : ''}。もう一度送信してください。`;
        }
        答えを足す({ text: errorMsg });
        文を欄に戻す();
        改善のために({
          答え: errorMsg,
          結果: '失敗',
          誤り: String((error && error.message) || error).slice(0, 300),
        });
        break;
      }
    } // end while

    setIsLoading(false);
    道具の様子を置く('');
    setRetryCountdown(0);
    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const modalW = Math.min(0.9 * layoutWidth, 450);
  const modalH = Math.min(0.8 * layoutHeight, 600);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={onLayout}>
      <Animated.View
        ref={案内のAIボタン}
        style={[
          styles.floatingButton,
          getShadowStyle({ shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 }),
          { transform: pan.getTranslateTransform() },
          // チャットを開いている間は消す（パソコン・タブレットではチャットの横に暗く残り、押しても何も起きなかった。
          // 2026-12-03 本人）。外さずに隠すので、置いた角と案内の目印はそのまま。閉じたら元の位置に出る
          modalVisible ? { display: 'none' } : null,
        ]}
        {...panResponder.panHandlers}
        // 指とマウスは上の引く手が受ける。キーボードの Enter・Space では開かなかった（2027-01-01）
        tabIndex={0}
        onKeyDown={(出来事) => {
          if (出来事.key !== 'Enter' && 出来事.key !== ' ') return;
          出来事.preventDefault();
          require('./kaisu').一つ数える('AI');
          setModalVisible(true);
        }}
        testID="AIを開く"
        accessibilityRole="button"
        accessibilityLabel="AIアシスタントを開く"
        aria-label="AIアシスタントを開く"
      >
        {/* 絵（48×42px）は丸いボタン（60px）にいっぱいに近い。袴の裾（左下）が縁に付かないよう、1.5px 右へ寄せる。
            倍率で縮めると、マスの継ぎ目に細い線が出て顔が割れて見えるので、整数のマスのまま置く */}
        <View style={{ marginLeft: 3 }}>
          <AIMascot マス={3} 動く 考え中={isLoading} />
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>AI</Text>
        </View>
      </Animated.View>

      <Modal
        aria-label="AIアシスタント"
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView behavior="height" style={styles.modalOverlay}>
          <View
            style={[
              styles.chatContainer,
              { width: modalW, height: modalH },
              getShadowStyle({ shadowOpacity: 0.1, shadowRadius: 10, elevation: 10 }),
            ]}
          >
            <View style={styles.header}>
              <View style={styles.headerTitleRow}>
                <AIMascot マス={2} {...明るい地のキャラ} 動く />
                <Text style={styles.headerTitle}>AIアシスタント</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  // 答えを待っている間は消せない（消しても答えが後から足されて、消したはずの会話に混ざる。2026-12-03 本人）
                  disabled={isLoading}
                  onPress={() => {
                    if (isLoading) return;
                    const 消す = () => {
                      setMessages(defaultMessages);
                      saveChatHistory(defaultMessages, 保存の鍵);
                    };
                    // まだ何も話していなければ、聞かない
                    if (!messages.some((一つ) => 一つ && 一つ.role === 'user')) return 消す();
                    require('./alertBridge').default.alert(
                      '会話を消去',
                      'AIとの会話を全部消しますか？元に戻せません。',
                      [
                        { text: 'キャンセル', style: 'cancel' },
                        { text: '消去', style: 'destructive', onPress: 消す },
                      ]
                    );
                  }}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="会話履歴を消去"
                  aria-label="会話履歴を消去"
                  accessibilityState={{ disabled: isLoading }}
                  style={{ padding: 4, opacity: isLoading ? 0.35 : 1 }}
                >
                  <Ionicons name="trash-outline" size={20} color={色.灰} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setModalVisible(false)}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="閉じる"
                  aria-label="閉じる"
                  style={styles.closeBtn}
                >
                  <Ionicons name="close" size={24} color={色.灰} />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              ref={scrollViewRef}
              style={styles.messageArea}
              contentContainerStyle={{ padding: 16 }}
              scrollEventThrottle={100}
              onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
                末尾の近く.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 80;
              }}
              onContentSizeChange={() => {
                // まだ何も聞いていないときは送らない。送ると挨拶と質問例の
                // 見出しが上へ流れ、いきなり一覧の途中から始まる。
                // 上へ戻って読み返しているときも送らない。流し読み中は文字が来るたびに
                // ここが呼ばれるので、動きも付けない（付けると動きが積み重なる）
                if (messages.length > 1 && 末尾の近く.current)
                  scrollViewRef.current?.scrollToEnd({ animated: false });
              }}
            >
              {messages.map((msg, idx) =>
                msg.role === 'actionCard' ? (
                  // 同じ頼みから続けて出たカードは 1 枚にまとめる（先頭で出し、続きは出さない）
                  idx > 0 &&
                  messages[idx - 1].role === 'actionCard' &&
                  messages[idx - 1].元の記録 === msg.元の記録 ? null : (
                    (() => {
                      const 束 = [];
                      for (let i = idx; i < messages.length; i++) {
                        const 文 = messages[i];
                        if (文.role !== 'actionCard' || 文.元の記録 !== msg.元の記録) break;
                        束.push(文);
                      }
                      return (
                        <ChatMemberCard
                          key={msg.id || idx}
                          カードたち={束}
                          名簿={members}
                          学年の札={学年の札}
                          性別にそろえる={性別にそろえる}
                          直す={カードを直す}
                          決める={(足す) =>
                            カードの束を決める(
                              束.map((文) => 文.id),
                              足す
                            )
                          }
                          メンバーを見る={() => {
                            setModalVisible(false);
                            navigation.navigate('メンバー');
                          }}
                        />
                      );
                    })()
                  )
                ) : (
                  <React.Fragment key={msg.id || idx}>
                    <View style={msg.role === 'user' ? undefined : styles.答えの行}>
                      {msg.role !== 'user' && (
                        <View style={styles.答えの絵}>
                          <AIMascot マス={2} {...明るい地のキャラ} />
                        </View>
                      )}
                      <View
                        style={[
                          styles.messageBubble,
                          msg.role === 'user'
                            ? styles.userBubble
                            : [styles.modelBubble, styles.答えの吹き出し],
                        ]}
                      >
                        <Text
                          style={[
                            styles.messageText,
                            msg.role === 'user' ? styles.userText : styles.modelText,
                          ]}
                        >
                          {msg.text}
                        </Text>
                      </View>
                    </View>
                    {msg.role !== 'user' &&
                      Array.isArray(msg.図たち) &&
                      msg.図たち.map((一つ, 番) => <ChatFigure key={`${msg.id}-図-${番}`} 図={一つ} />)}
                  </React.Fragment>
                )
              )}
              {/*
                まだ一度も聞いていないときだけ、質問例を出す。
                話し始めたあとも出し続けると、会話の流れを遮る
              */}
              {/* お試しは質問例だけ答えるので、話し始めたあとも選べるようにする（12/6 深夜 本人）。束は画面 1 枚ぶんあり、
                  答えのたびに出すと下まで流れて答えが隠れるので、ボタンを押したときだけ開く */}
              {お試し中 && messages.length > 1 && !isLoading && !お試しの例を開く && (
                <TouchableOpacity
                  style={[styles.例の行, { alignSelf: 'flex-start', marginTop: 14 }]}
                  onPress={() => {
                    お試しの例を開くを置く(true);
                    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
                  }}
                  accessibilityRole="button"
                  testID="お試しの質問例を開く"
                >
                  <Text style={styles.例の字}>質問例から選ぶ</Text>
                </TouchableOpacity>
              )}
              {(messages.length <= 1 || (お試し中 && お試しの例を開く)) && !isLoading && (
                <View style={styles.例の枠}>
                  <Text style={styles.例の前置き}>こんなことが聞けます</Text>
                  {/*
                    分類ごとに1行。その行を横へ流して選ぶ。
                    縦に全部並べると、初めて開いたときに11行が挨拶を押し出す。
                    文は折り返して2行まで出す。1行で切ると、長い例
                    （「2026年8月いちばん練習に来ているのは誰？」）の末尾が
                    見えず、何を聞けるのかが伝わらない
                  */}
                  {分類たち.map((束) => (
                    <View key={束.分類} style={styles.例の段}>
                      <Text style={styles.例の分類}>{束.分類}</Text>
                      <横に流せる行 style={styles.例の並び}>
                        {束.文たち.map((文) => (
                          <TouchableOpacity
                            key={文}
                            style={styles.例の行}
                            onPress={() => {
                              setInputText(文);
                              お試しの例を開くを置く(false);
                            }}
                            disabled={isLoading}
                            accessibilityRole="button"
                            accessibilityLabel={`${束.分類}の質問例：${文}`}
                            aria-label={`${束.分類}の質問例：${文}`}
                          >
                            <Text style={styles.例の字} numberOfLines={1}>
                              {文}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </横に流せる行>
                    </View>
                  ))}
                  <Text style={styles.例の断り}>
                    押すと入力欄に入ります。編集してから送れます。
                    横に流すと続きがあります（パソコンは、上に乗せてホイールを回してください）。
                  </Text>
                </View>
              )}
              <読み上げの知らせ
                字={
                  isLoading ? '考え中' : やめた ? 'やめました' : messages.length > 1 ? '答えが届きました' : ''
                }
              />
              {isLoading && (
                <View
                  style={[
                    styles.messageBubble,
                    styles.modelBubble,
                    { flexDirection: 'row', alignItems: 'center' },
                  ]}
                >
                  <View style={{ marginRight: 10, marginTop: 4 }}>
                    <AIMascot マス={2} {...明るい地のキャラ} 考え中 />
                  </View>
                  <Text style={styles.modelText}>
                    {retryCountdown > 0
                      ? `少し待っています... ${retryCountdown}秒後にもう一度送ります`
                      : 道具の様子 || '考え中...'}
                  </Text>
                </View>
              )}
            </ScrollView>

            {チュートリアル部員登録中 ? null : <止めの札 何="チャット" style={styles.止めの札} />}
            <View style={styles.inputArea}>
              {/*
                打ちかけの続きを、入力欄の中に薄く重ねて見せる。
                一覧を上に出すと会話が押し上げられて落ち着かないので、
                打っている場所にそのまま出す。押すか Tab で取り込める
              */}
              <View style={styles.入力の枠}>
                {続きの候補 ? (
                  <View style={styles.続きの層} pointerEvents="none">
                    <Text style={styles.続きの字} numberOfLines={1}>
                      <Text style={{ color: 'transparent' }}>{inputText}</Text>
                      {続きの候補.slice(inputText.length)}
                    </Text>
                  </View>
                ) : null}
                <TextInput
                  aria-label="AIへの質問"
                  style={styles.input}
                  onKeyPress={(出来事) => {
                    // Tab か → で続きを取り込む（Claude Code と同じ操作）
                    const 鍵 = 出来事.nativeEvent?.key;
                    if (続きの候補 && (鍵 === 'Tab' || 鍵 === 'ArrowRight')) {
                      if (出来事.preventDefault) {
                        出来事.preventDefault();
                      }
                      setInputText(続きの候補);
                    }
                  }}
                  placeholder="メッセージを入力..."
                  value={inputText}
                  onChangeText={setInputText}
                  multiline
                  maxLength={500}
                />
              </View>
              {isLoading ? (
                <TouchableOpacity
                  style={styles.sendBtn}
                  testID="AIをやめる"
                  accessibilityLabel="やめる"
                  onPress={() => やめる手.current?.abort()}
                >
                  <Text style={{ color: 色.白, fontSize: 11, fontWeight: 'bold' }}>やめる</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.sendBtn, !inputText.trim() && { opacity: 0.5 }]}
                  testID="AIに送る"
                  accessibilityLabel="送信"
                  onPress={handleSend}
                  disabled={!inputText.trim()}
                >
                  <Ionicons name="send" size={20} color={色.白} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

exports.AIChatBot = AIChatBot;
