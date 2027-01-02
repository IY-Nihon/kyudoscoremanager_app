'use strict';

const { 色 } = require('./iro.js');
const { 画面に出せる文 } = require('./ayamariNoBun');
const React = require('react');
const {
  Alert,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Modal,
  StyleSheet,
} = require('./rn');
const Icons = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');
const 学 = require('./gakunen');
const { use見ている年月 } = require('./kikanNoHashi');
const { use団体の決まり } = require('./useGakunen');
const 区 = require('./kubun');
const { use引いて更新 } = require('./hikiOroshi');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
const { IS_WEB } = require('./IS_WEB');
const { getShadowStyle } = require('./shadowStyle');
const { db } = require('./db');
const firestore = require('./kumo').Firestore;
// 出欠の自動判定。交代で入った人も数えるため、決まりは切り出してある
const {
  日付の文字,
  日ごとに分ける,
  その日の出欠,
  その日に引いたか,
  その日の出欠を直す,
  練習日で数える,
  その年度に現役だったか,
  入部の手がかり,
  まだいなかった人たち,
} = require('./attendanceRules');
const { 出欠の見た目 } = require('./shukketsuNoMitame');
const 役の決まり = require('./yaku');
const 予 = require('./yoteihyou');
const 航 = require('@react-navigation/native');
const 待ち = require('./ocrMatsu');
const { useAIの側, useAIの下の余白 } = require('./aiNoKado');
const { use横長 } = require('./yokonaga');
// 運営が写真・予定表の読み取りを止めているときの案内
const 運営の印 = require('./shirase');
const { 止めの札 } = require('./ShiraseObi');
// Web-safe lazy imports to prevent null.default crash on web
var _docPickerModule = null;
var _fsModule = null;
try {
  _docPickerModule = require('expo-document-picker');
} catch {
  /* この部品が無い場（Web）でも、下の代わりの品で動く */
}
try {
  _fsModule = require('expo-file-system');
} catch {
  /* この部品が無い場（Web）でも、下の代わりの品で動く */
}
const docPicker = _docPickerModule || {
  getDocumentAsync: () => Promise.resolve({ canceled: true, assets: [] }),
};
const fs = _fsModule || { readAsStringAsync: () => Promise.resolve(''), EncodingType: { Base64: 'base64' } };
/** 下に開いたボタンが窓の外に隠れるときは、見える所まで送る（開いたときに 1 回だけ呼ばれるよう、部品の外に置く） */
const 見える所へ = (枠) => {
  if (枠 && 枠.scrollIntoView) 枠.scrollIntoView({ block: 'nearest' });
};
const AttendanceScreen = () => {
  // 横向きのスマホ。題と 3 段の切り替えで画面が埋まり、一覧が 1 人も見えなかった（12/29 本人）。
  // 題を出さず切り替えを 1 段にまとめ、一覧は 2 列、暦は低くして横に並べる
  const 横長 = use横長();
  const AIは左 = useAIの側() === 'left';
  const 下の余白 = useAIの下の余白();
  // 上から引っ張って更新（src/hikiOroshi.js）。雲から取り直す
  const 引く = use引いて更新(() => useScoreStore.getState().雲から取り直す());
  const 引く予定 = use引いて更新(() => useScoreStore.getState().雲から取り直す());
  const {
    members,
    sessions,
    activeGroupId,
    divisions: 区分たち = [],
    useTerm: 期を使う,
  } = useストアの一部(['members', 'sessions', 'activeGroupId', 'divisions', 'useTerm']);
  const 決まり = use団体の決まり();
  // 区分の絞り（区分の id。null は全員）。消された区分を選んだままなら絞らない
  const [選んだ区分, 区分の絞りを置く] = React.useState(null);
  const 区分の絞り = 区分たち.some((区分) => 区分.id === 選んだ区分) ? 選んだ区分 : null;
  const [tab, setTab] = React.useState('stats');
  const [rangeType, setRangeType] = React.useState('month');
  // 前に受け取った練習日を端末の控えから先に出す（見張りの最初の返事を待つあいだ、印が空にならない）
  const [practiceDays, setPracticeDays] = React.useState(() => {
    const 控え = useScoreStore.getState().練習日の控え;
    return 控え && 控え.団体 === activeGroupId ? 控え.練習日 : {};
  });
  const [loadingMsg, setLoadingMsg] = React.useState(null);
  const [selectedMember, 選んだ人を置く] = React.useState(null);
  // 人の窓で、出欠を直すボタンを開いている日（2027-01-01 本人「出欠の画面から直す」。押した日だけ開く）。
  // 直せるのは、履歴の「記録の情報を変える」と同じ人
  const [直す日, 直す日を置く] = React.useState(null);
  const 出欠を直せる = useScoreStore((状態) => 役の決まり.できるか(状態, '記録を直す'));
  const setSelectedMember = (部員) => {
    直す日を置く(null);
    選んだ人を置く(部員);
  };
  const [aiPreviewItems, setAiPreviewItems] = React.useState(null);
  // 読み取った日のうち、保存しないと決めた行の番（2027-01-02 本人）
  const [外した番, 外した番を置く] = React.useState([]);
  React.useEffect(() => 外した番を置く([]), [aiPreviewItems]);
  const 残す日 = (aiPreviewItems || []).filter((_, 番) => !外した番.includes(番));
  // 予定表の読み取り（2026-12-05 本人「記録表と全部そろえる」）。前は画面全体の幕で塞ぎ、秒もやめる手も無かった。
  // 画面の中の枠で、待った秒・説明・「キャンセル」を出す。ほかのタブに移っても読み続け（タブは閉じても残る）、
  // 移っている間に終わったら、どの画面にいても下の帯で知らせる（店の 予定表の帯。src/MainNavigator.js が描く）
  const [予定表を読んでいる, 予定表を読んでいるを置く] = React.useState(null); // 始めた時刻（ミリ秒）
  const [予定表の待った秒, 予定表の待った秒を置く] = React.useState(0);
  // 読めなかったときの文。帯は自動で消えるので、枠にも赤い字で残す（12/24 本人「赤い字で残す」。
  // 前はほかのタブにいたときだけで、画面を開いたまま目を離していると失敗に気づけなかった）
  const [予定表の誤り, 予定表の誤りを置く] = React.useState(null);
  // 読み取りの回。キャンセルで進め、前の回の答えは捨てる
  const 予定表の回 = React.useRef(0);
  const 予定表の止め = React.useRef(null);
  const 出欠にいる = 航.useIsFocused();
  const 出欠にいるref = React.useRef(出欠にいる);
  出欠にいるref.current = 出欠にいる;
  const 予定表の帯 = useScoreStore((状態) => 状態.予定表の帯);
  const 予定表を捨てる合図 = useScoreStore((状態) => 状態.予定表を捨てる合図);
  React.useEffect(() => {
    if (!予定表を読んでいる) return undefined;
    const 時計 = setInterval(
      () => 予定表の待った秒を置く(Math.floor((Date.now() - 予定表を読んでいる) / 1000)),
      1000
    );
    return () => clearInterval(時計);
  }, [予定表を読んでいる]);
  // 帯の × か、出しておく長さが過ぎたら、読めた日の一覧を捨てる（記録表の読み取りと同じ 15 分）
  const 捨てた合図 = React.useRef(予定表を捨てる合図);
  React.useEffect(() => {
    if (予定表を捨てる合図 === 捨てた合図.current) return;
    捨てた合図.current = 予定表を捨てる合図;
    setAiPreviewItems(null);
    予定表の誤りを置く(null);
    待ち.預けた読み取りを置く(false, '予定表');
  }, [予定表を捨てる合図]);
  React.useEffect(() => {
    if (!予定表の帯) return undefined;
    const 時計 = setTimeout(
      () =>
        useScoreStore.setState((前) => ({ 予定表の帯: null, 予定表を捨てる合図: 前.予定表を捨てる合図 + 1 })),
      待ち.帯を出しておく長さ
    );
    return () => clearTimeout(時計);
  }, [予定表の帯]);
  // 出欠の画面に戻ったら（帯の［見る］でも、タブを押しても）帯は要らない。一覧は画面に出ている
  React.useEffect(() => {
    if (出欠にいる && 予定表の帯) useScoreStore.setState({ 予定表の帯: null });
    if (出欠にいる && !予定表を読んでいる) 待ち.預けた読み取りを置く(false, '予定表');
  }, [出欠にいる, 予定表の帯, 予定表を読んでいる]);
  const 予定表の読み取りをやめる = () => {
    予定表の回.current += 1;
    if (予定表の止め.current) 予定表の止め.current.abort();
    予定表を読んでいるを置く(null);
    待ち.預けた読み取りを置く(false, '予定表');
  };
  // ログアウトで画面が外れたら、読み取りをやめて帯も消す（次に入った人に出さない。記録表の読み取りと同じ。2026-12-31）
  React.useEffect(
    () => () => {
      予定表の回.current += 1;
      if (予定表の止め.current) 予定表の止め.current.abort();
      待ち.預けた読み取りを置く(false, '予定表');
      if (useScoreStore.getState().予定表の帯) useScoreStore.setState({ 予定表の帯: null });
    },
    []
  );
  // 残した赤い字も、帯と同じ 15 分で消す（出しっぱなしにしない）
  React.useEffect(() => {
    if (!予定表の誤り) return undefined;
    const 時計 = setTimeout(() => 予定表の誤りを置く(null), 待ち.帯を出しておく長さ);
    return () => clearTimeout(時計);
  }, [予定表の誤り]);
  // 「読み取っています」・失敗の文・読めた日の一覧が画面の外なら、見える所まで送る（12/24 本人「自動で動かす」。横向きのスマホでは
  // どれも下に隠れていた）。同じものでは 1 回だけ。全部見えていれば動かさない
  const 予定表の枠 = React.useRef(null);
  const 送った = React.useRef(null);
  const 見せるもの = 予定表を読んでいる || 予定表の誤り || aiPreviewItems;
  React.useEffect(() => {
    if (!IS_WEB || !出欠にいる || tab !== 'days' || !見せるもの || 送った.current === 見せるもの)
      return undefined;
    const 時計 = setTimeout(() => {
      const 巻 = 引く予定.ref.current;
      const 箱 = 巻 && 巻.getScrollableNode ? 巻.getScrollableNode() : 巻;
      const 節 = 予定表の枠.current;
      if (!箱 || !節 || !節.getBoundingClientRect) return;
      送った.current = 見せるもの;
      const 上 = 節.getBoundingClientRect().top - 箱.getBoundingClientRect().top;
      const 動かす = 予.見える所までの量(上, 節.offsetHeight, 箱.clientHeight);
      // scrollTo は部品のもの（DOM の節の scrollTo も react-native-web が差し替えていて、top でなく y で受ける）
      if (動かす) 巻.scrollTo({ y: 箱.scrollTop + 動かす, animated: true });
    }, 100);
    return () => clearTimeout(時計);
  }, [出欠にいる, tab, 見せるもの, 引く予定.ref]);
  // 読み終えたときの知らせ。読めなかったら枠に赤い字を残し、出欠の画面にいれば窓、ほかのタブにいれば帯でも知らせる
  const 予定表の結果を知らせる = (成功, 見出し, 文) => {
    if (!成功) 予定表の誤りを置く(文);
    if (出欠にいるref.current) {
      if (!成功) Alert.alert(見出し, 文);
      待ち.預けた読み取りを置く(false, '予定表');
      return;
    }
    setTab('days');
    useScoreStore.setState({ 予定表の帯: { 成功, モード: '予定表' } });
  };
  // 予定表を読んだログの番号。保存した・やめたのログから指す（src/improvementLog.js）
  const 予定表の記録id = React.useRef(null);
  /** 読み取りのあと（保存した・やめた）を、改善のためのログに残す。待たない */
  const 予定表のあとを残す = (中身) => {
    const 元 = 予定表の記録id.current;
    if (!元) return;
    予定表の記録id.current = null;
    require('./improvementLog').改善のために取っておく('予定表', Object.assign({ 元の読み取り: 元 }, 中身));
  };
  // 動かしていない間は今月についていく（src/kikanNoHashi.js）
  const { 年: selectedYear, 月: selectedMonth, 動かす: changeMonth } = use見ている年月();
  const currentFiscalYear = 学.年度(new Date(selectedYear, selectedMonth - 1, 1));
  // 日付の文字と出欠の決まりは attendanceRules に置く。AI チャットの出欠の集計も同じ決まりで数える
  const getLocalDateString = 日付の文字;
  const changeYear = (offset) => changeMonth(offset * 12);
  React.useEffect(() => {
    if (!activeGroupId) return;
    const 置き場 = firestore.collection(db, `groups/${activeGroupId}/officialPracticeDays`);
    const unsubscribe = firestore.onSnapshot(
      置き場,
      (snap) => {
        const days = {};
        snap.forEach((doc) => {
          days[doc.id] = doc.data();
        });
        setPracticeDays(days);
        // AI チャットの控えにも渡す（聞かれたときに読み直さない）。端末にも覚え、次に開いたときすぐ出す
        const 練 = require('./practiceDays');
        練.練習日を置く(activeGroupId, days);
        useScoreStore.setState({ 練習日の控え: { 団体: activeGroupId, 練習日: 練.覚える形(days) } });
      },
      // 受け口が無いと、出たあとに断られたときの誤りが SDK の console に残るだけになる
      (誤り) => {
        console.warn('[Attendance] 練習日の見張りが止まりました:', 誤り);
        try {
          require('./errorReporter').不具合を送る('練習日の受信', 誤り);
        } catch {
          /* 便りが出せなくても、画面は続ける */
        }
      }
    );
    return () => unsubscribe();
  }, [activeGroupId]);
  const togglePracticeDay = async (dateStr) => {
    if (!activeGroupId) return;
    const isSet = practiceDays[dateStr];
    const docRef = firestore.doc(db, `groups/${activeGroupId}/officialPracticeDays`, dateStr);
    try {
      // created は Date で置く（管理画面で日時として読める。数だと読めない）
      if (isSet) await firestore.deleteDoc(docRef);
      else await firestore.setDoc(docRef, { date: dateStr, created: new Date() });
    } catch (誤り) {
      console.error(誤り);
      // 何も出ないと、押しても反応しないように見える
      保存の誤りを伝える(誤り);
    }
  };
  // 練習日を書けなかったとき（付け外し・予定表の保存で同じ文）。ログインが切れていると保存が断られるので、
  // ログアウトさせずに入り直す窓を出す（src/ReloginModal.js）。ログアウトすると送れていない記録が控えに回る
  const 保存の誤りを伝える = (誤り) => {
    const { 見出し, 文, 権限 } = 予.練習日の保存の誤り(誤り);
    // 断られた。App Check の印が取れていない間なら窓は出さず、印が戻ったら黙って取り直す（storeShared の 入り直しを頼む）
    if (権限) require('./storeShared').入り直しを頼む(useScoreStore.setState, useScoreStore.getState);
    Alert.alert(見出し, 文);
  };
  const todayStr = getLocalDateString(new Date());
  // 記録を日付ごとに分けておく（人の窓は 1 日 1 行ずつ描くので、行のたびに全部の記録を見比べない。12/31）
  const 日ごとの記録 = React.useMemo(() => 日ごとに分ける(sessions), [sessions]);
  const getAttendanceStatus = (dateStr, memberId) => {
    const member = members.find((部員) => String(部員.id) === String(memberId));
    // 欠席かは、出席率と同じく「見ている年度に現役だったか」で見る（A11）
    return その日の出欠(
      日ごとの記録.get(dateStr) || [],
      practiceDays,
      member || { id: memberId, grade: 99 },
      dateStr,
      todayStr,
      (人) => (member ? isActiveInYear(人) : 学.現役か(人 || {}))
    );
  };
  const filteredPracticeDays = Object.keys(practiceDays)
    .filter((dStr) => {
      // 「年-月-日」は端末の暦の日として読む（new Date('2026-11-01') は世界標準時の 0 時になり、日本より西の国では
      // 前の月に数えられた。A42）
      const [年, 月, 日] = String(dStr).split('-').map(Number);
      const 日付 = new Date(年, (月 || 1) - 1, 日 || 1);
      if (tab === 'days' || rangeType === 'month')
        return 日付.getFullYear() === selectedYear && 日付.getMonth() + 1 === selectedMonth;
      if (rangeType === 'year') {
        const 年度 = 学.年度(日付);
        return 年度 === currentFiscalYear;
      }
      return true;
    })
    .sort((甲, 乙) => 乙.localeCompare(甲));
  // その年度に現役だったか（留年等も考慮）。出席率の分母を「期間の練習日数」にするかどうか
  // 卒業・退部した人は、最後に現役だった年度（無ければ期から推し量る）までなら現役扱い。AI の出欠の道具と同じ見方
  // （src/attendanceRules.js の その年度に現役だったか）
  const 新入生の期 = useScoreStore((状態) => 状態.currentFreshmanTerm);
  const isActiveInYear = (部員) => その年度に現役だったか(部員, currentFiscalYear, 新入生の期);
  // 表示している期間の練習日だけで数える（練習日で数える は日付の範囲で絞るので、絞った練習日をそのまま渡す）
  const 日の並び = filteredPracticeDays.join();
  // 区分で絞るのは人だけ（出席率の分母の練習日は同じ）。元の値が変わったときだけ数え直す（予定表を読んでいる間は
  // 1 秒ごとに描き直すので、そのたびに数えない。12/31）
  const 数えた = React.useMemo(
    () =>
      練習日で数える(
        区.区分で絞る(members, 区分の絞り),
        sessions,
        Object.fromEntries((日の並び ? 日の並び.split(',') : []).map((日) => [日, true])),
        {
          今日: todayStr,
          現役か: (部員) => その年度に現役だったか(部員, currentFiscalYear, 新入生の期),
        }
      ),
    [members, sessions, 日の並び, 区分の絞り, todayStr, currentFiscalYear, 新入生の期, 決まり]
  );
  // 前の年度には、まだ入っていなかった人（今の 1 年生など）を出さない（「すべて」では絞らない）
  const 進級した年 = useScoreStore((状態) => 状態.lastPromotionYear);
  const 進級の確認 = useScoreStore((状態) => 状態.promotionCheck);
  const いなかった人 = React.useMemo(
    () =>
      rangeType === 'all'
        ? new Set()
        : まだいなかった人たち(
            members,
            sessions,
            currentFiscalYear,
            入部の手がかり({
              lastPromotionYear: 進級した年,
              promotionCheck: 進級の確認,
              currentFreshmanTerm: 新入生の期,
              useTerm: 期を使う,
            })
          ),
    [
      members,
      sessions,
      rangeType,
      currentFiscalYear,
      進級した年,
      進級の確認,
      新入生の期,
      期を使う,
      決まり,
      todayStr,
    ]
  );
  const 全員の数 = 数えた.map(({ 部員, 出席, 遅刻, 早退, 欠席, 来た回数, 練習日数, 出席率 }) => ({
    ...部員,
    rate: 出席率,
    presentCount: 来た回数,
    // 横の分数の分母。出席率と同じ（今日までの練習日。未来の予定日は入れない）
    practiceDayCount: 練習日数,
    lateCount: 遅刻,
    earlyCount: 早退,
    absentCount: 欠席,
  }));
  // 開いている人の窓の数。出欠を直したら、その場で数え直したものを出す
  const 窓の人 = selectedMember && (全員の数.find((部員) => 部員.id === selectedMember.id) || selectedMember);
  /** 人の窓から、その日の出欠を直す（押したらその場で保存） */
  const 出欠を直す = (日, 新しい) => {
    const 店 = useScoreStore.getState();
    const 直す = その日の出欠を直す(店.sessions, selectedMember.id, 日, 新しい) || [];
    // 雲にある記録は、オフラインの間は直さない（履歴と同じ。12/12 本人）
    if (直す.some((一つ) => !店.記録を今直せるか(一つ.id))) {
      店.オフラインで止めたと知らせる('オフラインのため直せません');
      return;
    }
    for (const { id, attendance } of 直す) 店.updateSession(id, { attendance });
  };
  const stats = 全員の数
    .filter((部員) => {
      // 現役生、またはその期間内に一度でも出席実績がある卒業生を表示
      return (学.現役か(部員) && !いなかった人.has(String(部員.id))) || 部員.presentCount > 0;
    })
    .sort((甲, 乙) => {
      // 出席率順は維持
      if (Math.abs(乙.rate - 甲.rate) > 0.001) return 乙.rate - 甲.rate;
      // 出席率が同じ場合の基本の並び順（メンバー管理画面と一致）
      return 学.名簿の順に比べる(甲, 乙);
    });
  const handlePickPDF = async () => {
    // 運営が止めているあいだは、ファイルも選ばせない（訳は、ボタンの上の 止めの札）
    if (await 運営の印.止めを確かめる('予定表')) return;
    // アプリの改善のため、読ませたファイルと結果を、成功・失敗に関わらず取っておく（src/improvementLog.js）
    let 予定表の記録 = null;
    // この回の番号。キャンセルで進んだら、この回の答えと知らせは捨てる
    let 回 = -1;
    // 読み始めた時刻（長く待ったあとの切れを、電波ではなく AI の遅さとみなす。記録表と同じ 60 秒）
    let 始め = 0;
    try {
      const res = await docPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;
      予定表の回.current += 1;
      回 = 予定表の回.current;
      予定表の止め.current = typeof AbortController !== 'undefined' ? new AbortController() : null;
      予定表の誤りを置く(null);
      予定表の待った秒を置く(0);
      始め = Date.now();
      予定表を読んでいるを置く(始め);
      待ち.預けた読み取りを置く(true, '予定表');
      const asset = res.assets[0];
      const mimeType =
        asset.mimeType || (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      let base64 = '';
      // アプリの改善のために、送ったファイルも取っておく（src/improvementLog.js）
      let 送ったファイル = null;
      if (IS_WEB) {
        const fileData = asset.file || (await fetch(asset.uri).then((返り) => 返り.blob()));
        送ったファイル = fileData;
        base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = reader.result.split(',')[1];
            resolve(result);
          };
          reader.onerror = (err) => {
            reject(err);
          };
          reader.readAsDataURL(fileData);
        });
      } else {
        base64 = await fs.readAsStringAsync(asset.uri, { encoding: fs.EncodingType.Base64 });
      }
      予定表の記録 = {
        中身: { 型: mimeType, 年月: `${selectedYear}-${selectedMonth}`, 結果: '失敗' },
        ファイル: 送ったファイル,
        base64,
        型: mimeType,
      };
      // 鍵はアプリに無い。中継（Cloudflare Workers）へログインの証を付けて呼ぶ（宛先が無い・ログインしていない
      // ときは 中継へfetch が分かる文で投げる）。以前は模型の一覧を引いて 1.5-flash を探していたが、1.5 はもう
      // 一覧に無く、中継は決めた模型しか通さないので、写真の読み取り・チャットと同じ 3.6-flash に固定する
      const 中継 = require('./geminiChukei');
      // お試しモードは写真を読まず、選んだ月の練習の曜日を見本の答えにする（中継へは送らない。src/otameshiYomitori.js）
      const お試し = require('./otameshi');
      if (お試し.お試し中()) require('./AppDialog').出す('', require('./otameshiYomitori').知らせの文);
      const aiResponse = お試し.お試し中()
        ? require('./otameshiYomitori').見本の予定表の返り(selectedYear, selectedMonth, お試し.お試しの種類())
        : await 中継.中継へfetch('/v1beta/models/gemini-3.6-flash:generateContent', {
            method: 'POST',
            ...(予定表の止め.current ? { signal: 予定表の止め.current.signal } : {}),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `添付されたファイルから練習日を抽出し、以下の純粋なJSON形式のみで回答してください。解説は不要です。\n現在は${selectedYear}年${selectedMonth}月付近の予定を解析しています。ファイルに年や月の記載が不十分な場合は、この年月を基準にして補完してください。\n[{"date":"YYYY-MM-DD", "reason":"練習"}]`,
                    },
                    { inline_data: { mime_type: mimeType, data: base64 } },
                  ],
                },
              ],
              generationConfig: { temperature: 0.1 },
            }),
          });
      if (回 !== 予定表の回.current) return;
      if (!aiResponse.ok) {
        const errText = await aiResponse.text();
        // 運営が止めていて中継に断られた。読み損ねでも不具合でもないので、残さず・知らせず、案内だけ出す
        const 止めの案内 = await 運営の印.断りの案内('予定表', errText);
        if (止めの案内) {
          予定表の記録 = null;
          throw new Error(止めの案内);
        }
        // 生の英文は利用者に見せない。原因を追えるよう、便りにだけ残す
        try {
          require('./errorReporter').行動を残す(
            'AI解析の失敗',
            `${aiResponse.status} ${errText.slice(0, 200)}`
          );
        } catch {
          /* 便りに残せなくても、利用者への知らせは下で出す */
        }
        // 知らせは下の catch で 1 回だけ出す（前はここでも出して、2 回続けて窓が開いていた）。
        // 言い方は写真の読み取り（OCRRecordModal）とそろえる
        throw new Error(
          aiResponse.status === 429
            ? 待ち.一日の上限か(errText)
              ? 待ち.一日の上限の文
              : 'AIの利用制限に達しました。しばらく待ってから再度お試しください。'
            : 待ち.端末の確かめで断られたか(errText)
              ? 待ち.端末の確かめの文
              : aiResponse.status === 401
                ? 'ログイン状態を確認できませんでした。ログインし直してから再度お試しください。'
                : aiResponse.status === 503
                  ? 'ただいまAIが混み合っています。しばらく待ってからもう一度お試しください。'
                  : `AIが予定表を読めませんでした（${aiResponse.status}）。しばらく待ってから再度お試しください。`
        );
      }
      const data = await aiResponse.json();
      if (回 !== 予定表の回.current) return;
      // 形が少し違う答え（```json で囲む・{ days: [...] } で包む・日付だけの並び）も読む（src/yoteihyou.js）
      const validatedItems = 予.予定表の答えを読む(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
      if (予定表の記録) {
        予定表の記録.中身.結果 = validatedItems.length > 0 ? '読んだ' : '見つからなかった';
        予定表の記録.中身.読み取り = validatedItems;
      }
      if (validatedItems.length > 0) {
        setAiPreviewItems(validatedItems);
        予定表の結果を知らせる(true);
      } else {
        予定表の結果を知らせる(
          false,
          'お知らせ',
          '予定表から練習日を見つけられませんでした。日付の入った予定表か確認してください。'
        );
      }
    } catch (誤り) {
      const 文 = String((誤り && 誤り.message) || 誤り);
      if (予定表の記録) 予定表の記録.中身.誤り = 文.slice(0, 300);
      // キャンセルした回（止めた通信の誤りも）は知らせない
      if (回 !== -1 && 回 !== 予定表の回.current) return;
      // 通信が切れたときの英文（Failed to fetch など）は、分かる文に替える。長く待ったあとの切れは AI の遅さ（記録表と同じ）
      予定表の結果を知らせる(
        false,
        '予定表を読めませんでした',
        /network|failed to fetch|load failed/i.test(文)
          ? 始め && Date.now() - 始め >= 待ち.遅さとみなす長さ
            ? 'AIの答えが遅く、通信が途中で切れました。混み合っている可能性があります。少し待ってからもう一度お試しください。'
            : '通信エラーが発生しました。電波の良い場所で再度お試しください。'
          : 画面に出せる文(誤り, '少し待ってから、もう一度お試しください。')
      );
    } finally {
      if (回 === 予定表の回.current) 予定表を読んでいるを置く(null);
      // 読めたファイルは、結果に関わらず取っておく。待たない
      if (予定表の記録) {
        const { 中身, ファイル, base64: 元, 型 } = 予定表の記録;
        const 記録 = require('./improvementLog');
        const id = 記録.新しいid();
        予定表の記録id.current = 中身.結果 === '読んだ' ? id : null;
        (async () => {
          // 写真は写真の読み取りと同じく長い辺 1600px に縮めてから送る（スマホの写真は 5MB を超えることがあり、
          // 超えると黙って捨てていた）。PDF は縮められないのでそのまま（5MB まで）
          const 縮めた = /^image\//.test(型) ? await 記録.写真を縮める(元, 型) : null;
          // 種類が空の Blob は、選んだファイルの種類を付け直す（空だと写真の札で送ってしまう）
          const 体 =
            縮めた ||
            (ファイル
              ? ファイル.type
                ? ファイル
                : new Blob([ファイル], { type: 型 })
              : await 記録.base64をBlobに(元, 型));
          記録.改善のために取っておく('予定表', { ...中身, ...(縮めた ? { 縮めた: true } : {}) }, [体], id);
        })().catch(() => {});
      }
    }
  };
  const 外した日の字 = { color: 色.灰, textDecorationLine: 'line-through' };
  const saveAiDates = async () => {
    if (!残す日.length || !activeGroupId) return;
    setLoadingMsg('予定を保存中...');
    try {
      const 保存した日 = 残す日.map((item) => item.date);
      // まとめて書く。1 日ずつ返事を待つと遅く、電波が切れると残りの日を書かないまま幕が閉じなかった（12/31）
      const 書き込み = Promise.all(
        保存した日.map((日) =>
          firestore.setDoc(firestore.doc(db, `groups/${activeGroupId}/officialPracticeDays`, 日), {
            date: 日,
            created: new Date(),
          })
        )
      );
      const 届いた = await require('./denpaMachi').届くまで待つ(
        書き込み,
        !!useScoreStore.getState().isNetworkOnline
      );
      setAiPreviewItems(null);
      // いま見ている月の日が 1 つも無ければ、保存した月へ動かす（動かさないと、保存できたか見えない。2027-01-02）
      const 月の数 = 保存した日
        .map((日) => String(日).split('-').map(Number))
        .map(([年, 月]) => 年 * 12 + 月 - (selectedYear * 12 + selectedMonth))
        .filter(Number.isFinite);
      if (月の数.length && !月の数.includes(0)) changeMonth(Math.min(...月の数));
      if (!届いた)
        Alert.alert(
          'お知らせ',
          '電波が届いていないようです。アプリを開いているときに電波が戻ると、自動で保存されます。'
        );
      予定表のあとを残す({ 段階: '保存', 保存した日 });
    } catch (誤り) {
      console.error(誤り);
      保存の誤りを伝える(誤り);
      予定表のあとを残す({
        段階: '保存',
        結果: '失敗',
        誤り: String((誤り && 誤り.message) || 誤り).slice(0, 300),
      });
    } finally {
      setLoadingMsg(null);
    }
  };
  const 切り替え = (
    <View style={[styles.tabRow, 横長 && styles.横の切り替え]}>
      <TouchableOpacity
        aria-pressed={tab === 'stats'}
        style={[styles.tab, tab === 'stats' && styles.tabActive]}
        onPress={() => setTab('stats')}
      >
        <Text style={[styles.tabText, tab === 'stats' && styles.tabTextActive]}>出席統計</Text>
      </TouchableOpacity>
      <TouchableOpacity
        aria-pressed={tab === 'days'}
        style={[styles.tab, tab === 'days' && styles.tabActive]}
        onPress={() => setTab('days')}
      >
        <Text style={[styles.tabText, tab === 'days' && styles.tabTextActive]}>練習日設定</Text>
      </TouchableOpacity>
    </View>
  );
  const 範囲 = tab === 'stats' && (
    <View style={[styles.rangeSelector, 横長 && styles.横の範囲]}>
      {[
        ['month', '月間'],
        ['year', '年度'],
        ['all', 'すべて'],
      ].map(([種類, 字]) => (
        <TouchableOpacity
          key={種類}
          aria-pressed={rangeType === 種類}
          style={styles.範囲の押す範囲}
          onPress={() => setRangeType(種類)}
        >
          <View
            style={[
              styles.rangeBtn,
              横長 && styles.横の範囲の札,
              rangeType === 種類 && (横長 ? styles.tabActive : styles.rangeBtnActive),
            ]}
          >
            <Text
              style={[
                styles.rangeBtnText,
                rangeType === 種類 && (横長 ? styles.tabTextActive : styles.rangeBtnTextActive),
              ]}
            >
              {字}
            </Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
  // 年度を見ているときは年度を送る。読み上げの名前も合わせる
  const 送る幅 = tab === 'days' || rangeType === 'month' ? '月' : '年度';
  const 月送り = (tab === 'days' || rangeType !== 'all') && (
    <View style={[styles.monthNav, 横長 && styles.横の月]}>
      <TouchableOpacity // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
        accessible
        accessibilityRole="button"
        accessibilityLabel={`前の${送る幅}へ`}
        aria-label={`前の${送る幅}へ`}
        onPress={() => (送る幅 === '月' ? changeMonth(-1) : changeYear(-1))}
        style={styles.月の矢印}
      >
        <Icons.Ionicons name="chevron-back" size={24} color={色.青} />
      </TouchableOpacity>
      <Text style={[styles.monthText, 横長 && styles.横の月の字]}>
        {tab === 'days' || rangeType === 'month'
          ? `${selectedYear}年 ${selectedMonth}月`
          : `${currentFiscalYear}年度`}
      </Text>
      <TouchableOpacity // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
        accessible
        accessibilityRole="button"
        accessibilityLabel={`次の${送る幅}へ`}
        aria-label={`次の${送る幅}へ`}
        onPress={() => (送る幅 === '月' ? changeMonth(1) : changeYear(1))}
        style={styles.月の矢印}
      >
        <Icons.Ionicons name="chevron-forward" size={24} color={色.青} />
      </TouchableOpacity>
    </View>
  );
  const 予定表の読み取り = (
    <>
      <View style={[styles.aiSection, 横長 && styles.横の札]}>
        <View>
          <Text style={styles.aiTitle}>AIで予定表をスキャンして自動入力</Text>
          <Text style={styles.aiDescription}>
            予定表（PDF/画像）をAIが解析し、カレンダーへ自動的に登録します。
          </Text>
        </View>
        <止めの札 何="予定表" style={{ marginTop: 10 }} />
        <TouchableOpacity
          style={[styles.aiActionBtn, 予定表を読んでいる ? { opacity: 0.4 } : null]}
          disabled={!!予定表を読んでいる}
          onPress={() => {
            handlePickPDF();
          }}
        >
          <Text style={styles.aiActionBtnText}>ファイルを選択</Text>
        </TouchableOpacity>
      </View>
      {予定表を読んでいる ? (
        <View
          ref={予定表の枠}
          testID="予定表の読み取り中"
          style={[styles.aiSection, 横長 && styles.横の札, { alignItems: 'center' }]}
        >
          <Text style={[styles.aiTitle, { textAlign: 'center' }]}>予定表を読み取っています</Text>
          <ActivityIndicator size="large" color={色.青} style={{ marginVertical: 10 }} />
          {予定表の待った秒 > 0 ? (
            <Text testID="予定表の待った秒" style={{ fontSize: 13, color: 色.灰 }}>
              {予定表の待った秒} 秒
            </Text>
          ) : null}
          {予定表の待った秒 >= 待ち.説明を出す秒 ? (
            <Text
              testID="予定表の待つ間の説明"
              style={{ fontSize: 12, color: 色.灰, textAlign: 'center', lineHeight: 18, marginTop: 6 }}
            >
              {待ち.待つ間の説明}
            </Text>
          ) : null}
          <TouchableOpacity
            testID="予定表の読み取りをキャンセル"
            accessibilityRole="button"
            aria-label="読み取りをキャンセル"
            onPress={予定表の読み取りをやめる}
            style={[styles.aiActionBtn, { backgroundColor: 色.灰, marginTop: 12, alignSelf: 'center' }]}
          >
            <Text style={styles.aiActionBtnText}>キャンセル</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {予定表の誤り && !予定表を読んでいる ? (
        <View
          ref={予定表の枠}
          testID="予定表の読み取りの誤り"
          style={[
            styles.aiSection,
            横長 && styles.横の札,
            { flexDirection: 'row', alignItems: 'center', gap: 8 },
          ]}
        >
          <Icons.Ionicons name="warning" size={16} color={色.赤} />
          <Text style={{ flex: 1, fontSize: 13, color: 色.赤, lineHeight: 19 }}>{予定表の誤り}</Text>
        </View>
      ) : null}
      {aiPreviewItems && (
        <View
          ref={予定表を読んでいる || 予定表の誤り ? undefined : 予定表の枠}
          style={[
            styles.aiSection,
            横長 && styles.横の札,
            { backgroundColor: 色.藍の地, borderLeftWidth: 4, borderLeftColor: 色.藍 },
          ]}
        >
          <Text style={[styles.aiTitle, { color: 色.藍, marginBottom: 10 }]}>解析結果プレビュー</Text>
          {aiPreviewItems.map((item, idx) => (
            <TouchableOpacity
              key={idx}
              testID={`予定の日-${idx}`}
              role="checkbox"
              aria-checked={!外した番.includes(idx)}
              aria-label={`${予.日付と曜日(item.date, selectedYear)} ${item.reason || '練習日'}`}
              onPress={() =>
                外した番を置く((前) => (前.includes(idx) ? 前.filter((番) => 番 !== idx) : [...前, idx]))
              }
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 8,
                borderBottomWidth: 0.5,
                borderBottomColor: 色.罫,
              }}
            >
              <Icons.Ionicons
                name={外した番.includes(idx) ? 'square-outline' : 'checkbox'}
                size={20}
                color={色.藍}
              />
              <Text style={[{ fontSize: 13, flex: 1 }, 外した番.includes(idx) && 外した日の字]}>
                {予.日付と曜日(item.date, selectedYear)}
              </Text>
              <Text style={[{ fontSize: 13, color: 色.墨_66 }, 外した番.includes(idx) && 外した日の字]}>
                {item.reason || '練習日'}
              </Text>
            </TouchableOpacity>
          ))}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 15 }}>
            <TouchableOpacity
              style={[
                styles.aiActionBtn,
                { flex: 1, backgroundColor: 色.藍 },
                !残す日.length && { opacity: 0.5 },
              ]}
              disabled={!残す日.length}
              onPress={saveAiDates}
            >
              <Text style={styles.aiActionBtnText}>{残す日.length}日を保存する</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.aiActionBtn, { flex: 1, backgroundColor: 色.灰 }]}
              onPress={() => {
                setAiPreviewItems(null);
                予定表のあとを残す({ 段階: 'やめた', 読んだ日の数: aiPreviewItems.length });
              }}
            >
              <Text style={styles.aiActionBtnText}>キャンセル</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </>
  );
  const 暦 = (
    <View style={[styles.calendarContainer, 横長 && styles.横の暦]}>
      <View style={styles.dowRow}>
        {['日', '月', '火', '水', '木', '金', '土'].map((曜日, 番) => (
          <View key={番} style={styles.dowCell}>
            <Text style={styles.dowText}>{曜日}</Text>
          </View>
        ))}
      </View>
      <View style={styles.calendarGrid}>
        {Array.from({ length: new Date(selectedYear, selectedMonth - 1, 1).getDay() })
          .map((_, 番) => <View key={番} style={[styles.calendarCellEmpty, 横長 && styles.横の日]} />)
          .concat(
            Array.from({ length: new Date(selectedYear, selectedMonth, 0).getDate() }).map((_, 番) => {
              const dStr = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(番 + 1).padStart(2, '0')}`;
              const isP = !!practiceDays[dStr];
              return (
                <TouchableOpacity
                  key={dStr}
                  // 練習日かは色だけで見せている。読み上げにも伝える
                  aria-label={`${selectedMonth}月${番 + 1}日`}
                  aria-pressed={isP}
                  style={[styles.calendarCell, 横長 && styles.横の日]}
                  onPress={() => togglePracticeDay(dStr)}
                >
                  <View // 日ごとに角丸の四角いタイル。すきまを空けて並べる
                    style={[
                      styles.calendarTile,
                      isP && styles.calendarTileActive,
                      dStr === todayStr && styles.calendarTileToday,
                    ]}
                  >
                    <Text style={[styles.calendarCellText, isP && styles.calendarCellTextActive]}>
                      {番 + 1}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
      </View>
    </View>
  );
  const 日数 = (
    <View style={[styles.summaryCard, 横長 && styles.横の札, 横長 && styles.横の日数]}>
      <Text style={styles.summaryTitle}>{`${selectedMonth}月の練習日数`}</Text>
      <Text
        style={[styles.summaryValue, 横長 && { fontSize: 16 }]}
      >{`${filteredPracticeDays.length} 日`}</Text>
    </View>
  );
  return (
    <View style={styles.container}>
      {横長 ? (
        <View style={styles.横の帯}>
          {切り替え}
          {/* 無いとき（練習日設定の範囲・「すべて」の月）も場所だけ残し、ほかの切り替えが動かないようにする */}
          {範囲 || <View style={{ flex: 1 }} />}
          {月送り || <View style={styles.横の月} />}
        </View>
      ) : (
        <>
          <View style={styles.header}>
            <Text role="heading" aria-level={1} style={styles.title}>
              出欠管理
            </Text>
            {切り替え}
          </View>
          {範囲}
          {月送り}
        </>
      )}
      {tab === 'stats' ? (
        <View style={{ flex: 1 }}>
          {区分たち.length ? (
            <View style={styles.区分の列} aria-label="区分で絞る">
              {[{ id: null, name: '全員' }, ...区分たち].map((区分) => {
                const 選んだ = 区分の絞り === 区分.id;
                return (
                  <TouchableOpacity
                    key={区分.id || '全員'}
                    accessibilityRole="button"
                    aria-pressed={選んだ}
                    style={styles.区分の札の押す範囲}
                    onPress={() => 区分の絞りを置く(区分.id)}
                  >
                    <View style={[styles.rangeBtn, styles.区分の札, 選んだ && styles.rangeBtnActive]}>
                      <Text
                        style={[styles.rangeBtnText, 選んだ && styles.rangeBtnTextActive]}
                        numberOfLines={1}
                      >
                        {区分.name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
          {引く.しるし}
          <FlatList
            ref={引く.ref}
            // 横向きは 2 列（列の数は途中で変えられないので、key で作り直す）
            key={横長 ? '2列' : '1列'}
            numColumns={横長 ? 2 : 1}
            columnWrapperStyle={横長 ? styles.横の行 : undefined}
            data={stats}
            keyExtractor={(部員, idx) =>
              部員.id && typeof 部員.id === 'string' ? 部員.id : `attendance-member-${idx}`
            }
            contentContainerStyle={
              横長
                ? [styles.横の一覧, AIは左 && styles.横の一覧_左を空ける]
                : [styles.listContent, { paddingBottom: 16 + 下の余白 }]
            }
            renderItem={({ item: 部員 }) => (
              <TouchableOpacity
                style={[styles.memberCard, 横長 && styles.横の人]}
                onPress={() => setSelectedMember(部員)}
              >
                <View style={styles.memberInfoMain}>
                  <View style={styles.nameRow}>
                    <Text
                      aria-hidden
                      style={[
                        styles.genderDot,
                        {
                          color: 部員.gender === '男子' ? 色.青 : 部員.gender === '女子' ? 色.桃 : 色.灰,
                        },
                      ]}
                    >
                      ●
                    </Text>
                    <Text style={styles.memberName}>{部員.name}</Text>
                  </View>
                  <Text style={styles.memberSub}>{学.人の説明(部員, 決まり, { 期を使う, 区分たち })}</Text>
                </View>
                <View style={styles.statInfo}>
                  {部員.practiceDayCount > 0 ? (
                    <>
                      <Text style={styles.rateText}>{部員.rate.toFixed(1)}%</Text>
                      <Text style={styles.countsText}>
                        {部員.presentCount}/{部員.practiceDayCount}
                      </Text>
                    </>
                  ) : (
                    // 数える練習日がまだ無い（月の初めなど）。0.0% と出すと、全員が休んだように見えた（2027-01-02 本人）
                    <Text style={[styles.rateText, styles.率が無い]}>—</Text>
                  )}
                </View>
                <Icons.Ionicons
                  name="chevron-forward"
                  size={16}
                  color={色.灰_薄い}
                  style={{ marginLeft: 8 }}
                />
              </TouchableOpacity>
            )}
          />
        </View>
      ) : (
        <ScrollView ref={引く予定.ref} style={styles.scroll}>
          {引く予定.しるし}
          {横長 ? (
            <View style={styles.横の予定}>
              {暦}
              <View style={styles.横の予定の右}>
                {日数}
                {予定表の読み取り}
              </View>
            </View>
          ) : (
            <>
              {予定表の読み取り}
              {暦}
              {日数}
            </>
          )}
        </ScrollView>
      )}
      {loadingMsg && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={色.青} />
          <Text style={styles.loadingText}>{loadingMsg}</Text>
        </View>
      )}
      {selectedMember && (
        <Modal
          aria-label={selectedMember ? `${selectedMember.name}の出欠` : '出欠'}
          visible
          transparent
          animationType="slide"
          // 見るだけの窓。端末の戻るでも、外を押しても閉じる
          onRequestClose={() => setSelectedMember(null)}
        >
          <View style={styles.modalOverlay}>
            <TouchableOpacity
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
              activeOpacity={1}
              accessibilityLabel="閉じる"
              onPress={() => setSelectedMember(null)}
            />
            <View // 背景の板より上に置く。置かないと、板が中身の押すを横取りする
              style={[styles.modalContent, { height: '85%', zIndex: 1 }]}
            >
              <View style={styles.modalHeader}>
                <View // 名前が長くても閉じるボタンを押し出さない。名前は折り返す
                  style={styles.modalHeaderMain}
                >
                  <Text style={styles.modalTitle}>{窓の人.name}</Text>
                  <Text style={styles.memberSub}>{学.人の説明(窓の人, 決まり, { 期を使う, 区分たち })}</Text>
                </View>
                <TouchableOpacity
                  style={styles.closeBtn}
                  // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="閉じる"
                  aria-label="閉じる"
                  onPress={() => setSelectedMember(null)}
                >
                  <Icons.Ionicons name="close" size={24} color={色.灰} />
                </TouchableOpacity>
              </View>
              <View style={styles.modalStatRow}>
                <View style={styles.modalStatItem}>
                  <Text style={[styles.modalStatVal, 窓の人.practiceDayCount > 0 ? null : styles.率が無い]}>
                    {窓の人.practiceDayCount > 0 ? `${窓の人.rate.toFixed(1)}%` : '—'}
                  </Text>
                  <Text style={styles.modalStatLab}>出席率</Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={[styles.modalStatVal, { color: 色.緑_濃い }]}>{窓の人.presentCount}</Text>
                  {/* 遅刻・早退も入った数。「出席」では、足すと練習日の数を超えて二重に見えた（2027-01-02 本人） */}
                  <Text style={styles.modalStatLab}>来た日</Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={[styles.modalStatVal, { color: 色.橙_文字 }]}>{窓の人.lateCount}</Text>
                  <Text style={styles.modalStatLab}>遅刻</Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={[styles.modalStatVal, { color: 色.橙_文字 }]}>{窓の人.earlyCount}</Text>
                  <Text style={styles.modalStatLab}>早退</Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={[styles.modalStatVal, { color: 色.赤 }]}>{窓の人.absentCount}</Text>
                  <Text style={styles.modalStatLab}>欠席</Text>
                </View>
              </View>
              <FlatList
                data={filteredPracticeDays}
                keyExtractor={(日) => String(日)}
                contentContainerStyle={{ paddingBottom: 30 }}
                renderItem={({ item: 日 }) => {
                  const 出欠 = getAttendanceStatus(日, selectedMember.id);
                  const isFuture = 日 > getLocalDateString(new Date());
                  const その日の記録 = 日ごとの記録.get(日) || [];
                  // 直せるのは記録のある日だけ（出欠は記録に入っている）
                  const 直せる = 出欠を直せる && その日の記録.length > 0;
                  const 開いている = 直せる && 直す日 === 日;
                  const 中身 = (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Icons.Ionicons
                          name={
                            出欠 === 'present'
                              ? 'checkmark-circle'
                              : 出欠 === 'late' || 出欠 === 'early'
                                ? 'time-outline'
                                : 出欠 === 'absent'
                                  ? 'close-circle'
                                  : 'ellipse-outline'
                          }
                          size={20}
                          color={
                            出欠 === 'present'
                              ? 色.緑
                              : 出欠 === 'late' || 出欠 === 'early'
                                ? 色.橙
                                : 出欠 === 'absent'
                                  ? 色.赤
                                  : 色.灰_薄い
                          }
                          style={{ marginRight: 10 }}
                        />
                        <Text style={{ fontSize: 15, color: isFuture ? 色.灰 : 色.黒 }}>{日}</Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: '600',
                          color:
                            出欠 === 'present'
                              ? 色.緑_濃い
                              : 出欠 === 'late'
                                ? 色.橙_文字
                                : 出欠 === 'early'
                                  ? 色.橙_文字
                                  : 出欠 === 'absent'
                                    ? 色.赤
                                    : 色.灰,
                        }}
                      >
                        {出欠 === 'present'
                          ? '出席'
                          : 出欠 === 'late'
                            ? '遅刻'
                            : 出欠 === 'early'
                              ? '早退'
                              : 出欠 === 'absent'
                                ? '欠席'
                                : isFuture
                                  ? '予定'
                                  : '記録なし'}
                        {直せる ? (
                          <Text style={styles.開く印}>
                            {'  '}
                            <Icons.Ionicons
                              name={開いている ? 'chevron-up' : 'chevron-down'}
                              size={14}
                              color={色.灰}
                            />
                          </Text>
                        ) : null}
                      </Text>
                    </>
                  );
                  if (!直せる) return <View style={styles.historyRow}>{中身}</View>;
                  const 引いた = 開いている && その日に引いたか(その日の記録, selectedMember.id, 日);
                  return (
                    <View style={styles.直せる日}>
                      <TouchableOpacity
                        style={styles.直せる日の行}
                        accessibilityRole="button"
                        aria-expanded={開いている}
                        onPress={() => 直す日を置く(開いている ? null : 日)}
                      >
                        {中身}
                      </TouchableOpacity>
                      {開いている && (
                        <View ref={見える所へ}>
                          <View style={styles.出欠の札たち} testID="出欠を直す">
                            {Object.entries(出欠の見た目).map(([状態, 見た目]) => {
                              const 今 = 出欠 === 状態;
                              // 引いた人は欠席にできない（出欠は、引いた記録があれば出席と数える）
                              const 押せない = 状態 === 'absent' && 引いた;
                              return (
                                <TouchableOpacity
                                  key={状態}
                                  accessibilityRole="button"
                                  aria-pressed={今}
                                  disabled={押せない}
                                  onPress={() => 出欠を直す(日, 状態)}
                                  style={[
                                    styles.出欠の札,
                                    今 && { backgroundColor: 見た目.color },
                                    押せない && { opacity: 0.35 },
                                  ]}
                                >
                                  <Text style={[styles.出欠の札の字, 今 && { color: 色.白 }]}>
                                    {見た目.label}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                          {引いた && (
                            <Text style={styles.欠席にできないわけ}>
                              この日は引いた記録があるので、欠席にはできません
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                  );
                }}
              />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 色.地 },
  header: { backgroundColor: 色.白, paddingHorizontal: 20, paddingTop: 60, paddingBottom: 15 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 15 },
  tabRow: { flexDirection: 'row', backgroundColor: 色.地, borderRadius: 8, padding: 2 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  tabActive: { backgroundColor: 色.白 },
  tabText: { fontSize: 13, color: 色.灰 },
  tabTextActive: { color: 色.青, fontWeight: 'bold' },
  // 左右は、上の「出席統計・練習日設定」（header の 20）とそろえる
  rangeSelector: {
    flexDirection: 'row',
    backgroundColor: 色.白,
    paddingVertical: 10,
    paddingHorizontal: 20,
    gap: 10,
  },
  // 小さいボタンの押せる範囲（12/4 QA）。見た目の地は中の View（rangeBtn）に置き、押す部品だけ広げて同じだけ負の余白で戻す
  //（並びも見た目もそのまま。RN-web は hitSlop が効かない）。
  // 月間・年度・すべて：高さ 30 → 42px（帯の余白 10px の中）
  範囲の押す範囲: { flex: 1, paddingVertical: 6, marginVertical: -6 },
  // 区分の札：上下 4px だけ（札どうしの間 8px の半分。越えると隣の段の札と押す範囲が重なる）
  区分の札の押す範囲: { paddingVertical: 4, marginVertical: -4 },
  // 月の ‹ ›：24×26 → 44×42px。下は 6px にとどめる（下に区分の札が並ぶとき、札の押す範囲と重ならない）
  月の矢印: {
    paddingHorizontal: 10,
    marginHorizontal: -10,
    paddingTop: 10,
    marginTop: -10,
    paddingBottom: 6,
    marginBottom: -6,
  },
  rangeBtn: {
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 色.地,
    alignItems: 'center',
  },
  rangeBtnActive: { backgroundColor: 色.青 },
  rangeBtnText: { fontSize: 12, color: 色.灰 },
  rangeBtnTextActive: { color: 色.白 },
  // 区分の絞り（区分が多いと折り返す）
  区分の列: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: 色.白,
    paddingHorizontal: 10,
    paddingBottom: 10,
    gap: 8,
  },
  区分の札: { flex: 0, minWidth: 64, paddingHorizontal: 12 },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 色.白,
    paddingVertical: 10,
  },
  monthText: { fontSize: 17, fontWeight: 'bold', marginHorizontal: 20 },
  listContent: { padding: 16 },
  // ここから横向きのスマホ（横長）。88px は AI のボタンの場所（出席率の数字に重ねない。動かしたら左を空ける）
  横の帯: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 色.白,
    paddingTop: 58,
    paddingBottom: 8,
    paddingHorizontal: 12,
  },
  横の切り替え: { flex: 1.15 },
  横の範囲: {
    flex: 1,
    backgroundColor: 色.地,
    borderRadius: 8,
    paddingVertical: 2,
    paddingHorizontal: 2,
    gap: 0,
  },
  横の範囲の札: { paddingVertical: 8, borderRadius: 6, backgroundColor: 'transparent' },
  横の月: { width: 184, paddingVertical: 0, justifyContent: 'space-between', paddingHorizontal: 10 },
  横の月の字: { fontSize: 15, marginHorizontal: 0 },
  横の一覧: { paddingLeft: 12, paddingRight: 88, paddingTop: 10, paddingBottom: 12 },
  横の一覧_左を空ける: { paddingLeft: 88, paddingRight: 12 },
  横の行: { justifyContent: 'space-between' },
  横の人: { width: '49.2%', paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 },
  横の予定: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 10, paddingLeft: 12 },
  // 下の 80px は AI のボタンの場所。流せば「ファイルを選択」がボタンの上まで来る
  横の予定の右: { width: 200, gap: 10, paddingBottom: 80 },
  横の日数: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  横の暦: { flex: 1, width: 'auto', maxWidth: 'none', alignSelf: 'auto', marginHorizontal: 0, padding: 8 },
  横の日: { aspectRatio: 1.7 },
  横の札: { margin: 0, padding: 12 },
  memberCard: {
    backgroundColor: 色.白,
    borderRadius: 10,
    padding: 15,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  // 名前の右に 8px 空ける（長い名前が出席率の数字にくっつかない。2026-12-03 本人）
  memberInfoMain: { flex: 1, minWidth: 0, marginRight: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  genderDot: { fontSize: 10 },
  // 長い名前は折り返す。縮まない字だと、右の数字と矢印を画面の外へ押し出す
  memberName: { fontSize: 16, fontWeight: 'bold', flexShrink: 1, minWidth: 0 },
  memberSub: { fontSize: 11, color: 色.灰 },
  statInfo: { alignItems: 'flex-end', flexShrink: 0 },
  rateText: { fontSize: 16, fontWeight: 'bold', color: 色.青 },
  率が無い: { color: 色.灰 },
  countsText: { fontSize: 12, color: 色.灰 },
  scroll: { flex: 1 },
  aiSection: { backgroundColor: 色.白, margin: 15, padding: 15, borderRadius: 10 },
  aiTitle: { fontSize: 15, fontWeight: 'bold' },
  aiDescription: { fontSize: 12, color: 色.灰 },
  aiActionBtn: {
    backgroundColor: 色.藍,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  aiActionBtnText: { color: 色.白, fontWeight: 'bold' },
  calendarContainer: {
    backgroundColor: 色.白,
    marginHorizontal: 15,
    borderRadius: 10,
    padding: 10,
    maxWidth: 500,
    alignSelf: 'center',
    width: '92%',
  },
  dowRow: { flexDirection: 'row', marginBottom: 5 },
  dowCell: { flex: 1, alignItems: 'center' },
  dowText: { fontSize: 12, color: 色.灰 },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  // 1 日 = 正方形のタイル（外側のすきま 3px ずつ）。空の日も同じ大きさで場所を取る
  calendarCell: { width: '14.28%', aspectRatio: 1, padding: 3 },
  calendarCellEmpty: { width: '14.28%', aspectRatio: 1 },
  calendarTile: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: 色.地,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  calendarTileActive: { backgroundColor: 色.青の地 },
  calendarTileToday: { borderColor: 色.青 },
  calendarCellText: { fontSize: 14 },
  calendarCellTextActive: { color: 色.青, fontWeight: 'bold' },
  summaryCard: { backgroundColor: 色.白, margin: 15, padding: 15, borderRadius: 10, alignItems: 'center' },
  summaryTitle: { fontSize: 13, color: 色.灰 },
  summaryValue: { fontSize: 20, fontWeight: 'bold' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: Object.assign(
    { backgroundColor: 色.白, width: '95%', padding: 20, borderRadius: 20 },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.3,
      shadowRadius: 10,
      elevation: 10,
    })
  ),
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  modalHeaderMain: { flex: 1, minWidth: 0, marginRight: 12 },
  modalTitle: { fontSize: 22, fontWeight: 'bold', color: 色.文字, flexShrink: 1 },
  modalStatRow: {
    flexDirection: 'row',
    backgroundColor: 色.地,
    borderRadius: 12,
    padding: 15,
    marginBottom: 20,
    justifyContent: 'space-around',
  },
  modalStatItem: { alignItems: 'center' },
  modalStatVal: { fontSize: 18, fontWeight: 'bold', color: 色.青 },
  modalStatLab: { fontSize: 11, color: 色.灰, marginTop: 4 },
  closeBtn: { padding: 4, flexShrink: 0 },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: { marginTop: 10, color: 色.灰 },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 色.地,
  },
  直せる日: { borderBottomWidth: 1, borderBottomColor: 色.地 },
  直せる日の行: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
  開く印: { fontSize: 14 },
  出欠の札たち: { flexDirection: 'row', gap: 8, paddingTop: 2, paddingBottom: 12 },
  出欠の札: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: 色.地,
  },
  出欠の札の字: { fontSize: 15, fontWeight: 'bold', color: 色.灰_濃い },
  欠席にできないわけ: { fontSize: 12, color: 色.灰_濃い, marginTop: -4, paddingBottom: 12 },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.AttendanceScreen = AttendanceScreen;
