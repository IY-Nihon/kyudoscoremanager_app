'use strict';

const { 色 } = require('./iro.js');
const タグの並べ方 = require('./tagNarabi');
const { use期間の端, use見ている年月, use見ている年度 } = require('./kikanNoHashi');
const { 数字だけ } = require('./totonoeru');
const React = require('react');
const { View, Text, ScrollView, TouchableOpacity, TextInput, useWindowDimensions } = require('./rn');
const { 推移を言葉に, 並びを言葉に } = require('./yomiage');
const { 図の箱 } = require('./YomiageBuhin');
const 案内 = require('./TutorialGuide');
// 「自分が写っているか」の判定。履歴画面・案内の見本と同じものを使う
const { 自分の記録か } = require('./syncRules');
// 「その射は誰のものか」の決まりは1か所に寄せてある（src/statsRules.js）
const 集 = require('./statsRules');
const { useScoreStore } = require('./useScoreStore');
const 役の決まり = require('./yaku');
const 学 = require('./gakunen');
const { 検索に当たる } = require('./kensaku');
const { use団体の決まり } = require('./useGakunen');
const { use引いて更新 } = require('./hikiOroshi');
const { 控えを読む, 控えを書く, 控えの値, use位置の控え } = require('./yominaoshiHikae');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
const Icons = require('./ionicons-only');
const { CustomCalendarModal } = require('./CustomCalendarModal');
const { use横流し } = require('./yokoNagashi');
const Svgの部品 = require('react-native-svg');
const Svg = require('react-native-svg').default ?? require('react-native-svg');
const { ArrowLocationView } = require('./ArrowLocationView');
// 見た目の決まりと、一番外の部品（型の節・弓具の節・比較の色）は別のファイル（2026-10-05）
const { styles } = require('./analysisStyles');
const { 型の節, 弓具の節, 立ちの結果の棒たち, 的の選び } = require('./analysisParts');
// 部員の詳細の窓（成績・推移・比較・矢所・弓具）も別のファイル（2026-10-05）
const { 部員の詳細の窓 } = require('./AnalysisMemberDetail');
const { 部のふりかえりの窓 } = require('./FurikaeriBuModal');
const { ふりかえる年 } = require('./furikaeriBu');
const { useAIの下の余白 } = require('./aiNoKado');
const { use横長 } = require('./yokonaga');

/**
 * 並んだ選択肢の帯（期間の種類・的の種類など）。画面の部品の中で定義すると、描くたびに別の部品になってボタンが作り直され、
 * 押したあとにキーボードと読み上げの位置が外れた（12/31）
 */
const 選択肢の帯 = ({ options, selected, onSelect, label: 見出し = '', isWrap = false }) => (
  <View
    style={[
      styles.segmentWrapper,
      isWrap && { flexDirection: 'column', alignItems: 'stretch', width: '100%' },
    ]}
  >
    {見出し ? <Text style={styles.segmentLabel}>{見出し}</Text> : null}
    <View
      style={[
        styles.segmentContainer,
        isWrap && { width: '100%', flexDirection: 'row', justifyContent: 'space-between' },
      ]}
    >
      {options.map((選択肢) => {
        const 字 = typeof 選択肢 === 'string' ? 選択肢 : 選択肢.label;
        const 値 = typeof 選択肢 === 'string' ? 選択肢 : 選択肢.value;
        const 選ばれている = selected === 値;
        return (
          <TouchableOpacity
            key={値}
            style={[styles.segmentButton, isWrap && styles.期間の帯の押す範囲]}
            aria-pressed={選ばれている}
            onPress={() => onSelect(値)}
          >
            <View style={[styles.segmentButtonFace, 選ばれている && styles.segmentButtonActive]}>
              <Text style={[styles.segmentText, 選ばれている && styles.segmentTextActive]} numberOfLines={1}>
                {字}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);

const AnalysisScreen = ({ navigation }) => {
  // 上から引っ張って更新（src/hikiOroshi.js）。雲から取り直す
  const 引く = use引いて更新(() => useScoreStore.getState().雲から取り直す());
  // いちばん下の人が AI のボタンに隠れないよう、一覧の下を空ける（ボタンが下にあるときだけ）
  const 下の余白 = useAIの下の余白();
  const 位置の控え = use位置の控え('分析の位置', 引く.ref, undefined, 下の余白);
  // 個人ログインで「全員を見る」の無い役（部員（自分）など）は、自分の分だけ（src/yaku.js・2026-11-19）。
  // 全員を見る役は団体と同じ順位・絞り込みを出す
  const 自分の分だけ = useScoreStore((状態) => 役の決まり.自分の分だけか(状態));
  // 部の年のふりかえり（src/FurikaeriBuModal.js）。入口の置き場所は仮（2026-12-17）
  const [ふりかえる, ふりかえるを置く] = React.useState(false);
  const 振返の年 = ふりかえる年(new Date());
  const {
    analysisSelectedTags = [],
    analysisTagLogic = 'AND',
    setAnalysisSelectedTags,
    toggleAnalysisTag,
    setAnalysisTagLogic,
    analysisRankingSettings = {},
    setAnalysisRankingSetting,
    myMemberId,
    sessions = [],
    members = [],
    alumni = [],
    showAlumniInAnalysis,
    setShowAlumniInAnalysis: setAlumni,
    arrowTargetType,
    setSelectedHistorySessionId,
    setHistoryViewMode,
    setFocusedMemberId,
    比較のひな型: ひな型たち = [],
    比較のひな型を足す,
    比較のひな型を消す,
    activeGroupId: いまの団体id,
    divisions: 区分たち = [],
    useTerm: 期を使う,
  } = 案内.use見本を重ねる(
    useストアの一部([
      'analysisSelectedTags',
      'analysisTagLogic',
      'setAnalysisSelectedTags',
      'toggleAnalysisTag',
      'setAnalysisTagLogic',
      'analysisRankingSettings',
      'setAnalysisRankingSetting',
      'myMemberId',
      'sessions',
      'members',
      'alumni',
      'showAlumniInAnalysis',
      'setShowAlumniInAnalysis',
      'arrowTargetType',
      'setSelectedHistorySessionId',
      'setHistoryViewMode',
      'setFocusedMemberId',
      'divisions',
      'useTerm',
      '比較のひな型',
      '比較のひな型を足す',
      '比較のひな型を消す',
      'activeGroupId',
    ])
  );
  const 自分の名前 = useScoreStore((状態) => 状態.myMemberName) || '';
  const [compareMembers, setCompareMembers] = React.useState([]);
  // 320px の端末では、名前と立数の柱を引くと1マスが40pxほどしか残らない。
  // そこに率と（的中/射数）を積むと、字が枠を越えて隣と重なる。
  // 狭いときは率だけにする。射数は右端の柱に出ているので、意味は落ちない
  const 画面の幅 = useWindowDimensions().width;
  const 狭い画面 = 画面の幅 < 360;
  const 横長 = use横長();
  // タグの並びは横に流す。パソコンの車の動きは横に読み替える
  const タグの横流し = use横流し();
  // 分析グラフの点タップ→履歴一覧の該当セッション詳細に飛び、対象者の列までスクロールする
  const goToHistoryRecord = (sessionId, memberId) => {
    if (!sessionId) return;
    setSelectedHistorySessionId(sessionId);
    setHistoryViewMode('detail');
    if (memberId) setFocusedMemberId(memberId);
    if (navigation && typeof navigation.navigate === 'function') {
      navigation.navigate('履歴');
    }
  };
  /**
   * 推移のグラフで押した点（ラベル）の期間に入る記録かどうか。
   *
   * ラベルの形から日／月／年度を見分ける。推移がラベルを作るときと
   * 同じ組み立てにしてあるので、片方だけ変えると噛み合わなくなる。
   */
  const 点の期間の記録か = (記録, ラベル) => {
    if (!ラベル) return true;
    if (!記録) return false;
    const 日付 = new Date(記録.date);
    let 札;
    if (ラベル.endsWith('年度')) {
      札 = `${学.年度(日付)}年度`;
    } else if (ラベル.includes('/') && ラベル.split('/').length === 2) {
      札 = `${日付.getFullYear()}/${日付.getMonth() + 1}`;
    } else {
      札 = `${日付.getFullYear()}/${日付.getMonth() + 1}/${日付.getDate()}`;
    }
    return 札 === ラベル;
  };
  /** 点を押していればその期間だけ、押していなければ全部 */
  const 点の期間で絞る = (記録たち, ラベル) =>
    ラベル ? (記録たち || []).filter((記録1件) => 点の期間の記録か(記録1件, ラベル)) : 記録たち || [];
  // その人の矢所（○×の付いた射だけ）。数えるのは ID だけ（名前で拾うと、1 つの射が 2 人に入る）
  const gatherAllArrowLocations = (memberId, selectedLabel) => {
    const locations = [];
    絞った記録.forEach((session) => {
      if (!session || !session.archers) return;
      if (!点の期間の記録か(session, selectedLabel)) return;
      session.archers.forEach((archer) => {
        const archerLocations = archer.arrowLocations || [];
        archerLocations.forEach((loc, idx) => {
          if (!loc) return;
          if (集.その人の射か(archer, idx, memberId)) {
            const mark = archer.marks ? archer.marks[idx] : undefined;
            // 的中/外れのマークが登録されている射のみを対象とする
            if (mark === '○' || mark === '×') {
              locations.push(Object.assign({}, loc, { mark, shotIndex: idx }));
            }
          }
        });
      });
    });
    return locations;
  };
  // 読み込み直したときは、選んでいた絞り込みと見ていた年月・位置を戻す（src/yominaoshiHikae.js。2026-11-22 本人）
  const 控え = React.useMemo(() => 控えを読む('分析') || {}, []);
  const 字か = (/** @type {any} */ 値) => typeof 値 === 'string';
  const 数か = (/** @type {any} */ 値) => typeof 値 === 'number' && Number.isFinite(値);
  const [期間の種類, 期間の種類を置く] = React.useState(() => 控えの値(控え, '期間の種類', 'すべて', 字か));
  const [性別の絞り, 性別の絞りを置く] = React.useState(() => 控えの値(控え, '性別の絞り', '全員', 字か));
  const [学年の絞り, 学年の絞りを置く] = React.useState(() => 控えの値(控え, '学年の絞り', '全学年', 字か));
  // 区分の絞り（区分の id。'全区分' は絞らない）。消された区分を選んだままなら絞らない
  const [選んだ区分, 区分の絞りを置く] = React.useState(() => 控えの値(控え, '選んだ区分', '全区分', 字か));
  const 区分の絞り = 区分たち.some((区分) => 区分.id === 選んだ区分) ? 選んだ区分 : '全区分';
  const 決まり = use団体の決まり();
  // 選んでいない間は今月・今年度についていく（src/kikanNoHashi.js）
  const {
    年: 見ている年,
    月: 見ている月,
    動かす: 月を動かす,
    控える値: 選んだ年月,
  } = use見ている年月(
    控えの値(控え, '選んだ年月', null, (/** @type {any} */ 値) => !!値 && 数か(値.年) && 数か(値.月))
  );
  const {
    年度: 見ている年度,
    置く: 見ている年度を置く,
    控える値: 選んだ年度,
  } = use見ている年度(控えの値(控え, '選んだ年度', null, 数か));
  const [推移の刻み, 推移の刻みを置く] = React.useState(() => 控えの値(控え, '推移の刻み', 'month', 字か));
  const {
    始め: 期間の始め,
    終わり: 期間の終わり,
    始めを置く: 期間の始めを置く,
    終わりを置く: 期間の終わりを置く,
    控える値: 選んだ期間,
  } = use期間の端({
    始め: 控えの値(控え, '選んだ期間の始め', 0, 数か),
    終わり: 控えの値(控え, '選んだ期間の終わり', 0, 数か),
  });
  const [暦を出す, 暦を出すを置く] = React.useState(false);
  const [暦の対象, 暦の対象を置く] = React.useState('start');
  const [名前の検索, 名前の検索を置く] = React.useState(() => 控えの値(控え, '名前の検索', '', 字か));
  React.useEffect(() => {
    控えを書く('分析', {
      期間の種類,
      性別の絞り,
      学年の絞り,
      選んだ区分,
      選んだ年月,
      選んだ年度,
      推移の刻み,
      選んだ期間の始め: 選んだ期間.始め,
      選んだ期間の終わり: 選んだ期間.終わり,
      名前の検索,
    });
  }, [
    期間の種類,
    性別の絞り,
    学年の絞り,
    選んだ区分,
    選んだ年月,
    選んだ年度,
    推移の刻み,
    選んだ期間.始め,
    選んだ期間.終わり,
    名前の検索,
  ]);
  const [詳細の部員, 詳細の部員を置く] = React.useState(null);
  const [customShotsInput, setCustomShotsInput] = React.useState('');
  // 的の種類切り替え用ステート
  const [myTargetType, setMyTargetType] = React.useState(arrowTargetType || 'kasumi36');
  const [modalTargetType, setModalTargetType] = React.useState(arrowTargetType || 'kasumi36');
  // グラフタップ時の選択ラベルステート
  const [selectedTrendLabel, setSelectedTrendLabel] = React.useState(null);
  const [selectedModalTrendLabel, setSelectedModalTrendLabel] = React.useState(null);
  // 期間・集計単位・射手が変更されたらグラフの選択を解除する
  React.useEffect(() => {
    setSelectedTrendLabel(null);
  }, [期間の種類, 推移の刻み, 性別の絞り, 学年の絞り, 区分の絞り, myMemberId]);
  // モーダル対象が切り替わったら選択を解除する
  React.useEffect(() => {
    setSelectedModalTrendLabel(null);
  }, [詳細の部員]);
  // モーダル表示時に的の選択肢を現在のデフォルトに同期
  React.useEffect(() => {
    if (詳細の部員) {
      setModalTargetType(arrowTargetType || 'kasumi36');
    }
  }, [詳細の部員, arrowTargetType]);
  // カスタム射数入力の同期
  React.useEffect(() => {
    if (analysisRankingSettings[期間の種類]?.type === 'count') {
      setCustomShotsInput(String(analysisRankingSettings[期間の種類]?.value));
    } else {
      setCustomShotsInput('');
    }
  }, [期間の種類, analysisRankingSettings]);
  const 暦を開く = (対象) => {
    暦の対象を置く(対象);
    暦を出すを置く(true);
  };
  React.useEffect(() => {
    if (期間の種類 === '月ごと' || 期間の種類 === '直近30日') {
      推移の刻みを置く('day');
    } else {
      if (期間の種類 === '年度' && 推移の刻み === 'year') {
        推移の刻みを置く('month');
      }
    }
  }, [期間の種類, 推移の刻み]);
  const 年度を動かす = (差) => 見ている年度を置く(見ている年度 + 差);
  // memberロール時は自分が参加しているセッションのタグのみを収集する
  const タグの一覧 = React.useMemo(() => {
    const 集めた = new Set();
    // 判定は syncRules の 自分の記録か に出した。ここは氏名の一致を見て
    // おらず、メンバーを選ばずに氏名だけで入れた記録が落ちていた。
    // 履歴画面の絞り込み（あちらは氏名も見る）とも食い違っていた
    const src =
      自分の分だけ && myMemberId
        ? sessions.filter((記録1件) => 自分の記録か(記録1件, myMemberId, 自分の名前))
        : sessions;
    src.forEach((記録) => {
      if (記録 && 記録.tags) 記録.tags.forEach((タグ) => 集めた.add(タグ));
    });
    return Array.from(集めた).filter(Boolean);
  }, [sessions, 自分の分だけ, myMemberId]);
  // 記録の絞り込み。描画のたびに数え直すと、部員の数だけ記録を舐める順位の計算
  // まで巻き添えで走る。本番でいちばん大きい団体（部員79人・記録108件）で
  // 1周 35ms かかっていた。絞り込みが変わったときだけ作り直す。
  //
  // 直近30日の境目は Date.now() で決まるので、この控えが効いているあいだは
  // 動かない。境目が動くのは日付が変わるときだけで、そのとき画面を開き直せば
  // 数え直される
  // 期間で絞った記録（タグでは絞らない）。タグの札の並べ方（今見ている期間に有るか）にも使う（履歴と同じ。11/28）
  const 期間の記録 = React.useMemo(
    () =>
      sessions.filter((記録) => {
        if (!記録) return false;
        if (!集.集計に入れるか(記録)) return false; // 未設定の古い記録は含める（Excel の書き出しと揃える）
        const 今 = Date.now();
        const 日付 = 記録.date;
        if (期間の種類 === '直近30日') return 今 - 日付 <= 2592e6;
        if (期間の種類 === '月ごと') {
          const 日 = new Date(日付);
          return 日.getFullYear() === 見ている年 && 日.getMonth() + 1 === 見ている月;
        }
        if (期間の種類 === '年度') {
          return 学.年度(new Date(日付)) === 見ている年度;
        }
        if (期間の種類 === '期間指定') {
          const 日 = new Date(日付);
          日.setHours(0, 0, 0, 0);
          const 始め = new Date(期間の始め);
          始め.setHours(0, 0, 0, 0);
          const 終わり = new Date(期間の終わり);
          終わり.setHours(23, 59, 59, 999);
          return 日 >= 始め && 日 <= 終わり;
        }
        return true;
      }),
    [sessions, 期間の種類, 見ている年, 見ている月, 見ている年度, 期間の始め, 期間の終わり]
  );
  const 絞った記録 = React.useMemo(() => {
    if (analysisSelectedTags.length === 0) return 期間の記録;
    return 期間の記録.filter((記録) => {
      const タグたち = 記録.tags || [];
      return analysisTagLogic === 'AND'
        ? analysisSelectedTags.every((タグ) => タグたち.includes(タグ))
        : analysisSelectedTags.some((タグ) => タグたち.includes(タグ));
    });
  }, [期間の記録, analysisSelectedTags, analysisTagLogic]);
  // 今見ている期間の記録（個人ログインなら自分の分がある記録）に付いているタグ。無いタグは後ろに灰色の点線で出す
  const 期間のタグ = React.useMemo(
    () =>
      タグの並べ方.範囲のタグを集める(
        自分の分だけ && myMemberId
          ? 期間の記録.filter((記録1件) => 自分の記録か(記録1件, myMemberId, 自分の名前))
          : 期間の記録
      ),
    [期間の記録, 自分の分だけ, myMemberId, 自分の名前]
  );
  const 並べたタグ = React.useMemo(
    () => タグの並べ方.タグを並べる(タグの一覧, analysisSelectedTags, 期間のタグ),
    [タグの一覧, analysisSelectedTags, 期間のタグ]
  );
  // 順位。人ごとに記録を舐めるので、ここが再計算のいちばん重いところ
  const 順位の元 = React.useMemo(
    () =>
      [
        ...(members || []).filter((部員1人) => showAlumniInAnalysis || 学.現役か(部員1人)),
        ...(((学年の絞り === '卒業生' || showAlumniInAnalysis) && alumni) || []),
      ]
        .filter((部員1人) => !!部員1人)
        .filter((部員1人) => !自分の分だけ || !myMemberId || 部員1人.id === myMemberId)
        .map((部員) => Object.assign({}, 部員, 集.成績を数える(絞った記録, 部員.id)))
        .filter((部員) => {
          if (部員.shots === 0) return false;
          if (!自分の分だけ) {
            if (性別の絞り !== '全員' && 部員.gender !== 性別の絞り) return false;
            if (区分の絞り !== '全区分' && !(部員.divisionIds || []).includes(区分の絞り)) return false;
            if (学年の絞り !== '全学年') {
              if (学年の絞り === '卒業生') {
                if (!学.卒業生か(部員)) return false;
              } else if (学.学年の名前(部員) !== 学年の絞り) return false;
            }
          }
          // 名前の検索はここでは絞らない（順位と射数の下限は検索の前の全員で決める）
          return true;
        })
        .sort((甲, 乙) => (Math.abs(乙.rate - 甲.rate) > 0.01 ? 乙.rate - 甲.rate : 乙.shots - 甲.shots)),
    [
      members,
      alumni,
      showAlumniInAnalysis,
      学年の絞り,
      区分の絞り,
      自分の分だけ,
      myMemberId,
      性別の絞り,
      絞った記録,
    ]
  );
  // 名前の検索は、順位を付けたあとの表示だけを絞る。先に絞ると、検索で残った人だけで
  // 最多の射数と順位を数え直し、射数の足りない人が 1 位に見えた
  const 名前で残す = (部員) => 検索に当たる(部員.name, 名前の検索);
  const rankingConfig = analysisRankingSettings[期間の種類] || { type: 'ratio', value: 0 };
  const 割合 = rankingConfig.type === 'ratio' ? rankingConfig.value : 0;
  const 最多の射数 = Math.max(...順位の元.map((人) => 人.shots), 0);
  const 射数の下限 = rankingConfig.type === 'count' ? rankingConfig.value : Math.floor(最多の射数 * 割合);
  const 順位に入る = 順位の元.filter((人) => 人.shots >= 射数の下限);
  const 順位に入らない = 順位の元.filter((人) => 人.shots < 射数の下限).filter(名前で残す);
  // 自分だけの画面の成績。ランキングの射数の下限では絞らない（12/19：下限を「20 射以上」のように射数で決めた部で、
  // 一射・一手しか引いていない人は下限に届かず、自分の成績の欄がまるごと出なかった）
  const 自分の行 = 自分の分だけ ? 順位の元[0] || null : null;
  const 順位つき = ((一覧) => {
    let 順位 = 1;
    return 一覧.map((部員, 番) => {
      if (番 > 0) {
        const 前の人 = 一覧[番 - 1];
        if (!(Math.abs(部員.rate - 前の人.rate) < 0.01 && 部員.shots === 前の人.shots)) {
          順位 = 番 + 1;
        }
      }
      return Object.assign({}, 部員, { displayRank: 順位 });
    });
  })(順位に入る).filter(名前で残す);
  const 推移を数える = React.useCallback(
    (部員id) => {
      if (!部員id) return [];
      const 期間ごと = {};
      絞った記録.forEach((記録) => {
        const 日付 = new Date(記録.date);
        let 札 = '';
        if (推移の刻み === 'day') {
          札 = `${日付.getFullYear()}/${日付.getMonth() + 1}/${日付.getDate()}`;
        } else if (推移の刻み === 'month') {
          札 = `${日付.getFullYear()}/${日付.getMonth() + 1}`;
        } else {
          札 = `${学.年度(日付)}年度`;
        }
        if (!期間ごと[札]) {
          // 結果分布はここでは数えない。点を押したときは 期間の成績 が
          // 成績を数える で出すので、同じものを2通りに数えると食い違う元になる
          期間ごと[札] = { hits: 0, shots: 0, date: 記録.date, details: [] };
        }
        let sessionHits = 0;
        let sessionShots = 0;
        // 射手の入っていない記録でも落ちないようにする。上の
        // gatherAllArrowLocations は同じ守りをしているのに、ここだけ抜けていた
        (Array.isArray(記録.archers) ? 記録.archers : []).forEach((射手) => {
          if (!射手 || !射手.marks) return;
          let 中り = 0;
          let 射数 = 0;
          射手.marks.forEach((oVal, lVal) => {
            if (oVal !== '○' && oVal !== '\xd7') return;
            // 氏名では拾わない。ID一致「または」氏名一致だったため、
            // 1つの射が2人に数えられることがあった
            if (集.その人の射か(射手, lVal, 部員id)) {
              期間ごと[札].shots++;
              射数++;
              if (oVal === '○') {
                期間ごと[札].hits++;
                中り++;
              }
            }
          });
          sessionHits += 中り;
          sessionShots += 射数;
        });
        if (sessionShots > 0) {
          期間ごと[札].details.push({
            sessionId: 記録.id,
            date: 日付.toLocaleDateString('ja-JP'),
            title: 記録.title || '無題の練習',
            stats: `${sessionHits}/${sessionShots} (${((sessionHits / sessionShots) * 100).toFixed(0)}%)`,
          });
        }
      });
      return Object.entries(期間ごと)
        .map(([札, 中身]) =>
          Object.assign({ label: 札 }, 中身, { rate: 中身.shots > 0 ? (中身.hits / 中身.shots) * 100 : 0 })
        )
        .filter((点) => 点.shots > 0)
        .sort((甲, 乙) => 甲.date - 乙.date);
    },
    [絞った記録, 推移の刻み]
  );
  /**
   * 推移の点を押したときの、その期間の成績。
   *
   * 矢所だけが点に連動していて、立ち順別と結果分布は全期間のままだった。
   * 同じ画面の中で見ている期間が食い違うので、そろえる。
   * 点を押していなければ全期間（＝順位側と同じ数字）になる。
   */
  const 期間の成績 = (部員id, ラベル) =>
    部員id ? 集.成績を数える(点の期間で絞る(絞った記録, ラベル), 部員id) : null;
  // 部員として入っているときの、自分の成績
  const 自分の期間の成績 = React.useMemo(
    () => (自分の分だけ && myMemberId ? 期間の成績(myMemberId, selectedTrendLabel) : null),
    [自分の分だけ, myMemberId, 絞った記録, selectedTrendLabel]
  );
  const 自分の推移 = React.useMemo(
    () => (自分の分だけ && myMemberId ? 推移を数える(myMemberId) : []),
    [自分の分だけ, myMemberId, 推移を数える]
  );
  const 推移の図 = ({ data, selectedLabel, onSelectLabel, onJumpToRecord }) => {
    const 選んだ番 = selectedLabel ? data.findIndex((item) => item.label === selectedLabel) : null;
    const 点を選ぶ = (index) => {
      if (index === null) {
        if (onSelectLabel) onSelectLabel(null);
      } else {
        const item = data[index];
        // 選んである点をもう一度押したら、全部の期間に戻す
        if (onSelectLabel && item) onSelectLabel(item.label === selectedLabel ? null : item.label);
      }
    };
    if (data.length === 0) {
      return (
        <View style={styles.noDataGraph}>
          <Text style={{ color: 色.灰 }}>データが足りません</Text>
        </View>
      );
    }
    const 高さ = 150;
    const 余白 = 20;
    const 描く高さ = 110;
    const 点たち = data.map((項目, 番) => ({
      x: 余白 + (番 / (data.length > 1 ? data.length - 1 : 1)) * 260,
      y: 高さ - (余白 + (項目.rate / 100) * 描く高さ),
    }));
    let 線 = '';
    点たち.forEach((点, 番) => {
      線 += 番 === 0 ? `M ${点.x} ${点.y}` : ` L ${点.x} ${点.y}`;
    });
    return (
      <View style={styles.graphContainer}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 12,
            alignItems: 'center',
          }}
        >
          <Text style={styles.graphTitle}>的中率推移 (%)</Text>
          {!(期間の種類 === '月ごと' || 期間の種類 === '直近30日') && (
            <View style={styles.trendUnitSelector}>
              {['day', 'month', 'year']
                .filter((刻み) => 期間の種類 !== '年度' || 刻み !== 'year')
                .map((刻み) => (
                  <TouchableOpacity
                    key={`unit-${刻み}`}
                    onPress={() => {
                      推移の刻みを置く(刻み);
                      点を選ぶ(null);
                    }}
                    style={styles.縦に広げる}
                  >
                    <View style={[styles.unitBtn, 推移の刻み === 刻み && styles.unitBtnActive]}>
                      <Text style={[styles.unitBtnText, 推移の刻み === 刻み && styles.unitBtnTextActive]}>
                        {刻み === 'day' ? '日' : 刻み === 'month' ? '月' : '年度'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
            </View>
          )}
        </View>
        <図の箱
          印="的中率の推移の図"
          言葉={推移を言葉に('的中率の推移', [{ 点たち: data.map((点) => ({ 名: 点.label, 値: 点.rate })) }])}
          名たち={data.map((点) => 点.label)}
          選んだ名={selectedLabel}
          選んだ字={(名) => 並びを言葉に([{ 名, 値: (data.find((点) => 点.label === 名) || {}).rate }], '%')}
          選ぶ={onSelectLabel}
        >
          <Svg width="100%" height={高さ} viewBox="0 0 300 150">
            {[0, 25, 50, 75, 100].map((目盛) => (
              <React.Fragment key={`grid-${目盛}`}>
                <Svgの部品.Line
                  x1={余白}
                  y1={高さ - (余白 + (目盛 / 100) * 描く高さ)}
                  x2={280}
                  y2={高さ - (余白 + (目盛 / 100) * 描く高さ)}
                  stroke={色.地_濃い}
                  strokeWidth="1"
                />
                <Svgの部品.Text
                  x={15}
                  y={高さ - (余白 + (目盛 / 100) * 描く高さ) + 4}
                  fontSize="8"
                  fill={色.灰}
                  textAnchor="end"
                >
                  {目盛}
                </Svgの部品.Text>
              </React.Fragment>
            ))}
            <Svgの部品.Path
              d={線}
              fill="none"
              stroke={色.青}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {点たち.map((点, 番) => (
              <Svgの部品.Circle
                key={`point-${番}`}
                cx={点.x}
                cy={点.y}
                r={選んだ番 === 番 ? '6' : '4'}
                fill={選んだ番 === 番 ? 色.橙 : 色.青}
                onPress={() => 点を選ぶ(番)}
              />
            ))}
            {/* 押せる所。丸は小さくて指で押しにくいので、隣の点との真ん中までを縦の帯で受ける（2027-01-02） */}
            {点たち.map((点, 番) => {
              const 左 = 番 === 0 ? 0 : (点たち[番 - 1].x + 点.x) / 2;
              const 右 = 番 === 点たち.length - 1 ? 300 : (点.x + 点たち[番 + 1].x) / 2;
              return (
                <Svgの部品.Rect
                  key={`hit-${番}`}
                  testID={`推移の点-${番}`}
                  x={左}
                  y={0}
                  width={右 - 左}
                  height={高さ}
                  fill="transparent"
                  onPress={() => 点を選ぶ(番)}
                />
              );
            })}
          </Svg>
        </図の箱>
        {選んだ番 !== null && data[選んだ番] && (
          <View style={styles.pointDetailCard}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <Text style={styles.detailLabel}>
                {data[選んだ番].label}
                {' の詳細'}
              </Text>
              <TouchableOpacity aria-label="詳細を閉じる" onPress={() => 点を選ぶ(null)}>
                <Icons.Ionicons name="close-circle" size={20} color={色.灰_薄い} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 120 }} showsVerticalScrollIndicator>
              {data[選んだ番].details.map((明細, 番) => (
                <TouchableOpacity
                  key={`detail-${番}-${明細.date}`}
                  onPress={() => {
                    点を選ぶ(null);
                    if (onJumpToRecord) onJumpToRecord(明細.sessionId);
                  }}
                  activeOpacity={0.5}
                  style={[
                    styles.detailRow,
                    番 < data[選んだ番].details.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: 色.地,
                      paddingBottom: 6,
                      marginBottom: 6,
                    },
                  ]}
                >
                  <Text style={styles.detailText}>
                    {明細.date} {明細.title}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={styles.detailStats}>{明細.stats}</Text>
                    <Icons.Ionicons name="chevron-forward" size={14} color={色.灰_薄い} />
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    );
  };
  const 題とふりかえり = (
    <>
      <Text role="heading" aria-level={1} style={[styles.title, 横長 && styles.横の題]}>
        的中分析
      </Text>
      {自分の分だけ || !振返の年 ? null : (
        <TouchableOpacity
          testID="振返を開く"
          accessibilityRole="button"
          onPress={() => ふりかえるを置く(true)}
          style={[styles.ふりかえり, 横長 && styles.横のふりかえり]}
        >
          <Text style={{ color: 色.青, fontSize: 15, fontWeight: 'bold' }}>{振返の年}年のふりかえり</Text>
        </TouchableOpacity>
      )}
    </>
  );
  return (
    <View style={styles.safeArea}>
      {/* 横向きでは、題とふりかえりも一覧と一緒に流す（12/30 本人・案C）。上のタブの帯の場所だけ残す */}
      {横長 ? <View style={styles.横の帯} /> : <View style={styles.header}>{題とふりかえり}</View>}
      {ふりかえる && 振返の年 ? (
        <部のふりかえりの窓 年={振返の年} 閉じる={() => ふりかえるを置く(false)} />
      ) : null}
      {引く.しるし}
      <ScrollView
        ref={引く.ref}
        contentContainerStyle={[styles.content, 横長 && { paddingTop: 0 }, { paddingBottom: 16 + 下の余白 }]}
        {...位置の控え}
      >
        {横長 && <View style={styles.横の題の行}>{題とふりかえり}</View>}
        <View style={styles.filtersCard}>
          {/* 記録にタグが 1 つも付いていなければ、選ぶものが無いので出さない（履歴と同じ。2027-01-02 本人） */}
          {タグの一覧.length > 0 || analysisSelectedTags.length > 0 ? (
            <View style={{ marginBottom: 16 }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <Text style={[styles.segmentLabel, { width: 'auto', marginRight: 0 }]}>タグフィルター</Text>
                <View
                  style={{ flexDirection: 'row', backgroundColor: 色.地_濃い, borderRadius: 8, padding: 2 }}
                >
                  {[
                    ['AND', 'すべて含む'],
                    ['OR', 'いずれか含む'],
                  ].map(([決め方, 字]) => (
                    <TouchableOpacity
                      key={決め方}
                      aria-pressed={analysisTagLogic === 決め方}
                      onPress={() => setAnalysisTagLogic(決め方)}
                      style={styles.縦に広げる}
                    >
                      <View
                        style={[
                          { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
                          analysisTagLogic === 決め方 && { backgroundColor: 色.白 },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: 'bold',
                            color: analysisTagLogic === 決め方 ? 色.青 : 色.灰,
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
                showsHorizontalScrollIndicator={false}
                style={{ flexDirection: 'row', marginBottom: 8 }}
                contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
              >
                <TouchableOpacity
                  aria-pressed={analysisSelectedTags.length === 0}
                  style={styles.タグの押す範囲}
                  onPress={() => setAnalysisSelectedTags([])}
                >
                  <View
                    style={[
                      styles.tagChip,
                      analysisSelectedTags.length === 0 && styles.tagChipActive,
                      { backgroundColor: analysisSelectedTags.length === 0 ? 色.青 : 色.地_濃い },
                    ]}
                  >
                    <Text style={[styles.tagChipText, analysisSelectedTags.length === 0 && { color: 色.白 }]}>
                      すべて解除
                    </Text>
                  </View>
                </TouchableOpacity>
                {並べたタグ.map((タグ) => {
                  const 選択中 = analysisSelectedTags.includes(タグ);
                  const ここに無い = !期間のタグ.has(タグ);
                  const 無い見た目 = タグの並べ方.無いタグの見た目(ここに無い, 選択中, 色);
                  return (
                    <TouchableOpacity
                      key={`tag-${タグ}`}
                      testID={ここに無い ? 'ここに無いタグ' : 'ここに有るタグ'}
                      style={styles.タグの押す範囲}
                      aria-pressed={選択中}
                      onPress={() => toggleAnalysisTag(タグ)}
                    >
                      <View
                        style={[
                          styles.tagChip,
                          選択中 && styles.tagChipActive,
                          { backgroundColor: 選択中 ? 色.青 : 色.地 },
                          無い見た目.箱,
                        ]}
                      >
                        <Text style={[styles.tagChipText, 無い見た目.字, 選択中 && { color: 色.白 }]}>
                          {タグ.replace(/^#/, '')}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
          <View style={{ marginBottom: 12 }}>
            <選択肢の帯
              options={['月ごと', '年度', '期間指定', '直近30日', 'すべて']}
              selected={期間の種類}
              onSelect={期間の種類を置く}
              isWrap
            />
          </View>
          {期間の種類 === '期間指定' && (
            <View style={styles.customRangeContainer}>
              <TouchableOpacity style={styles.dateBtn} onPress={() => 暦を開く('start')}>
                <Text style={styles.dateLabel}>
                  {'開始: '}
                  {期間の始め.toLocaleDateString('ja-JP')}
                </Text>
              </TouchableOpacity>
              <Icons.Ionicons name="arrow-forward" size={16} color={色.灰} />
              <TouchableOpacity style={styles.dateBtn} onPress={() => 暦を開く('end')}>
                <Text style={styles.dateLabel}>
                  {'終了: '}
                  {期間の終わり.toLocaleDateString('ja-JP')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          {期間の種類 === '月ごと' && (
            <View style={styles.monthNav}>
              <TouchableOpacity aria-label="前の月" style={styles.monthNavBtn} onPress={() => 月を動かす(-1)}>
                <Icons.Ionicons name="chevron-back" size={20} color={色.青} />
              </TouchableOpacity>
              <Text style={styles.monthNavText}>
                {`${学.年度(new Date(見ている年, 見ている月 - 1, 1))}年度`} {見ている月}月
              </Text>
              <TouchableOpacity aria-label="次の月" style={styles.monthNavBtn} onPress={() => 月を動かす(1)}>
                <Icons.Ionicons name="chevron-forward" size={20} color={色.青} />
              </TouchableOpacity>
            </View>
          )}
          {期間の種類 === '年度' && (
            <View style={styles.monthNav}>
              <TouchableOpacity
                aria-label="前の年度"
                style={styles.monthNavBtn}
                onPress={() => 年度を動かす(-1)}
              >
                <Icons.Ionicons name="chevron-back" size={20} color={色.青} />
              </TouchableOpacity>
              <Text style={styles.monthNavText}>{見ている年度}年度</Text>
              <TouchableOpacity
                aria-label="次の年度"
                style={styles.monthNavBtn}
                onPress={() => 年度を動かす(1)}
              >
                <Icons.Ionicons name="chevron-forward" size={20} color={色.青} />
              </TouchableOpacity>
            </View>
          )}
          {!自分の分だけ && (
            <View style={styles.rankingSettingsContainer}>
              <Text style={styles.rankingSettingsLabel}>ランキング対象の基準 (最多比)</Text>
              <View style={styles.ratioButtonRow}>
                {[
                  { label: '1/2 (50%)', val: 0.5 },
                  { label: '1/3 (33%)', val: 0.33 },
                  { label: '1/4 (25%)', val: 0.25 },
                ].map((選択肢) => (
                  <TouchableOpacity
                    key={`ratio-${選択肢.val}`}
                    onPress={() => {
                      const 次の値 = Math.abs(割合 - 選択肢.val) < 0.01 ? 0 : 選択肢.val;
                      setAnalysisRankingSetting(期間の種類, { type: 'ratio', value: 次の値 });
                    }}
                    style={styles.比の押す範囲}
                  >
                    <View
                      style={[styles.ratioBtn, Math.abs(割合 - 選択肢.val) < 0.01 && styles.ratioBtnActive]}
                    >
                      <Text
                        style={[
                          styles.ratioBtnText,
                          Math.abs(割合 - 選択肢.val) < 0.01 && styles.ratioBtnTextActive,
                        ]}
                      >
                        {選択肢.label}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.customShotsRow}>
                <TextInput
                  aria-label="ランキング対象の最低射数"
                  style={styles.customShotsInput}
                  value={customShotsInput}
                  onChangeText={(文) => setCustomShotsInput(数字だけ(文))}
                  placeholder="例: 20"
                  keyboardType="numeric"
                />
                <Text style={styles.customShotsUnit}>射以上</Text>
                <TouchableOpacity
                  style={styles.絞り込むの押す範囲}
                  onPress={() => {
                    const 数 = parseInt(customShotsInput, 10);
                    if (!isNaN(数) && 数 > 0) {
                      setAnalysisRankingSetting(期間の種類, { type: 'count', value: 数 });
                    } else {
                      setCustomShotsInput('');
                      setAnalysisRankingSetting(期間の種類, { type: 'ratio', value: 0 });
                    }
                  }}
                >
                  <View
                    style={[
                      styles.customShotsBtn,
                      customShotsInput.trim() !== '' && styles.customShotsBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.customShotsBtnText,
                        customShotsInput.trim() !== '' && styles.customShotsBtnTextActive,
                      ]}
                    >
                      絞り込む
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
              {最多の射数 > 0 && (
                <Text style={styles.ratioHintText}>
                  {射数の下限 > 0
                    ? `現在、${射数の下限}射以上がランキング対象です（最多: ${最多の射数}射）`
                    : '全メンバーがランキング対象です'}
                </Text>
              )}
            </View>
          )}
          {!自分の分だけ && (
            <>
              <View style={styles.filterDivider} />
              <選択肢の帯
                label="性別:"
                // 値は名簿の性別（男子・女子）のまま。学年の無い団体では「男性・女性」と出す
                options={[
                  '全員',
                  { label: 学.性別の名前('男子', 決まり), value: '男子' },
                  { label: 学.性別の名前('女子', 決まり), value: '女子' },
                ]}
                selected={性別の絞り}
                onSelect={性別の絞りを置く}
              />
              {決まり.学年なし ? null : (
                <>
                  <View style={styles.filterDivider} />
                  <選択肢の帯
                    label="学年:"
                    options={['全学年', ...学.学年の名前たち(決まり)]}
                    selected={学年の絞り}
                    onSelect={学年の絞りを置く}
                  />
                </>
              )}
              {区分たち.length ? (
                <>
                  <View style={styles.filterDivider} />
                  <選択肢の帯
                    label="区分:"
                    options={['全区分', ...区分たち.map((区分) => ({ label: 区分.name, value: 区分.id }))]}
                    selected={区分の絞り}
                    onSelect={区分の絞りを置く}
                  />
                </>
              ) : null}
              <View style={styles.filterDivider} />
              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>
                  {決まり.学年なし ? `${決まり.呼び方.退部}した人を表示` : '卒業生を表示'}
                </Text>
                <TouchableOpacity
                  aria-label={`${決まり.学年なし ? `${決まり.呼び方.退部}した人を表示` : '卒業生を表示'} ${showAlumniInAnalysis ? 'ON' : 'OFF'}`}
                  aria-pressed={!!showAlumniInAnalysis}
                  style={styles.縦に広げる}
                  onPress={() => setAlumni(!showAlumniInAnalysis)}
                >
                  <View style={[styles.miniBtn, showAlumniInAnalysis && styles.miniBtnActive]}>
                    <Text style={[styles.miniBtnText, showAlumniInAnalysis && styles.miniBtnTextActive]}>
                      {showAlumniInAnalysis ? 'ON' : 'OFF'}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
        {自分の分だけ && 自分の行 && (
          <View style={styles.memberDashboard}>
            <View testID="自分の上の数字">
              <View style={styles.dashboardHeader}>
                <Text style={styles.dashboardTitle}>マイ・パフォーマンス統計</Text>
                {/* 図の点を押しているあいだは、上の数字もその期間にそろえる（2027-01-02 本人） */}
                <Text style={styles.dashboardPeriod}>{selectedTrendLabel || 期間の種類}</Text>
              </View>
              <View style={styles.mainStatsRow}>
                <View style={styles.mainStatItem}>
                  <Text style={styles.mainStatLabel}>的中率</Text>
                  <Text style={styles.mainStatValue}>
                    {(自分の期間の成績 || 自分の行).rate.toFixed(1)}
                    <Text style={{ fontSize: 16 }}>%</Text>
                  </Text>
                </View>
                <View style={styles.mainStatItem}>
                  <Text style={styles.mainStatLabel}>的中/射数</Text>
                  <Text style={styles.mainStatValue}>
                    {(自分の期間の成績 || 自分の行).hits}
                    <Text style={{ fontSize: 16, color: 色.灰 }}>
                      {' / '}
                      {(自分の期間の成績 || 自分の行).shots}
                    </Text>
                  </Text>
                </View>
              </View>
            </View>
            {推移の図({
              data: 自分の推移,
              selectedLabel: selectedTrendLabel,
              onSelectLabel: setSelectedTrendLabel,
              onJumpToRecord: (sessionId) => goToHistoryRecord(sessionId, myMemberId),
            })}
            <View style={{ marginTop: 20, alignItems: 'center' }}>
              <Text style={[styles.sectionSubTitle, { alignSelf: 'flex-start' }]}>
                {selectedTrendLabel ? `矢所の傾向 (${selectedTrendLabel})` : '矢所の傾向 (集計)'}
              </Text>
              <View style={{ width: '100%', marginBottom: 12 }}>
                <選択肢の帯 options={的の選び} selected={myTargetType} onSelect={setMyTargetType} isWrap />
              </View>
              <ArrowLocationView
                arrowLocations={gatherAllArrowLocations(myMemberId, selectedTrendLabel)}
                size={200}
                targetType={myTargetType}
                hideNumbers
              />
            </View>
            <View style={{ marginTop: 20 }}>
              <Text style={styles.sectionSubTitle}>
                {selectedTrendLabel
                  ? `立ち順別の的中率 (${selectedTrendLabel})`
                  : '立ち順別の的中率 (1-4射目)'}
              </Text>
              <View style={styles.statsGrid}>
                {Array.from({ length: 4 }).map((_, 番) => {
                  // 点を押したらその期間で数え直す。矢所だけが連動して
                  // ここが全期間のままだと、同じ画面で見ている期間が食い違う
                  const 元 = 自分の期間の成績 || 自分の行;
                  const そのマス = 元.perShotStats[番] || { shots: 0, hits: 0 };
                  const 率 = そのマス.shots > 0 ? (そのマス.hits / そのマス.shots) * 100 : 0;
                  return (
                    <View key={`per-shot-${番}`} style={styles.statBox}>
                      <Text style={styles.statBoxTitle}>{番 + 1}射目</Text>
                      <Text style={styles.statBoxRateDash}>
                        {率.toFixed(0)}
                        <Text style={{ fontSize: 10 }}>%</Text>
                      </Text>
                      <Text style={styles.statBoxCounts}>
                        {そのマス.hits}/{そのマス.shots}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
            <View style={{ marginTop: 24 }}>
              <Text style={styles.sectionSubTitle}>
                {selectedTrendLabel ? `立ちの結果分布 (${selectedTrendLabel})` : '立ちの結果分布 (4射単位)'}
              </Text>
              <View style={styles.patternsCardDash}>
                <立ちの結果の棒たち patterns={(自分の期間の成績 || 自分の行).patterns} />
              </View>
              {/* 4射そろわない末尾は分布に入れられない。 */
              /* 断らないと「的中率と数が合わない」と見える */}
              {(() => {
                const 端 = (自分の期間の成績 || 自分の行 || {}).端数の射 || 0;
                return 端 > 0 ? (
                  <Text
                    style={{ fontSize: 11, color: 色.灰, marginTop: 8, lineHeight: 16 }}
                  >{`※ 4射に満たない ${端} 射は皆中・残念などに分けられないため、この分布に入れていません（的中率には入っています）。`}</Text>
                ) : null;
              })()}
            </View>
            {/* 的中の型。個人の詳細と同じものを、自分の画面にも出す。 */
            /* 片方だけに出すと「部長の画面にはあるのに自分には無い」になる */}
            {型の節(自分の期間の成績 || 自分の行, selectedTrendLabel)}
            {/* 弓具を変えた前後。個人の詳細と同じものを、自分の画面にも出す（2027-01-02 本人） */}
            <View style={{ marginTop: 24 }} testID="自分の弓具の前後">
              {弓具の節(自分の行, 絞った記録)}
            </View>
          </View>
        )}
        {自分の分だけ && !自分の行 && (
          <Text style={styles.noDataText}>この条件に合う記録がまだありません</Text>
        )}
        {!自分の分だけ && (
          <View style={styles.searchBarContainer}>
            <View style={styles.searchBar}>
              <Icons.Ionicons name="search" size={18} color={色.青} style={styles.searchIcon} />
              <TextInput
                aria-label="メンバー名で検索"
                style={styles.searchInput}
                placeholder="メンバー名を検索..."
                placeholderTextColor={色.灰}
                value={名前の検索}
                onChangeText={名前の検索を置く}
              />
              {!!名前の検索 && (
                <TouchableOpacity
                  aria-label="検索の字を消す"
                  onPress={() => 名前の検索を置く('')}
                  style={{ padding: 10, margin: -6 }}
                >
                  <Icons.Ionicons name="close-circle" size={18} color={色.灰_薄い} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
        {!自分の分だけ && (
          <View style={[styles.listContainer, 横長 && styles.横の順位]}>
            {順位つき.map((部員) => (
              <TouchableOpacity
                key={typeof 部員.id === 'string' ? 部員.id : `member-${部員.name}`}
                style={[styles.rowCard, 横長 && styles.横の人]}
                onPress={() => 詳細の部員を置く(部員)}
              >
                <View style={styles.rowLeft}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>{部員.displayRank}</Text>
                  </View>
                  <View style={styles.nameContainer}>
                    <Text
                      style={[styles.memberName, { color: 色.黒 }]}
                      // 長い名前は2行まで。それ以上は…で切る。
                      // 切らないと右の的中率へ食い込む
                      numberOfLines={2}
                      ellipsizeMode="tail"
                    >
                      {部員.name}
                    </Text>
                    <Text style={styles.memberSub} numberOfLines={1}>
                      {!自分の分だけ && 学.人の説明(部員, 決まり, { 期を使う, 区分たち })}
                    </Text>
                  </View>
                </View>
                <View style={styles.rowRight}>
                  <Text style={[styles.rateText, { color: 部員.rate >= 50 ? 色.赤_D32F : 色.黒 }]}>
                    {部員.rate.toFixed(1)}%
                  </Text>
                  <Text style={styles.shotScoreText}>
                    {部員.hits}/{部員.shots}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
            {順位に入らない.length > 0 && (
              <View style={[{ marginTop: 24 }, 横長 && styles.横の選外]}>
                <View
                  style={{
                    padding: 10,
                    backgroundColor: 色.地,
                    borderRadius: 8,
                    marginBottom: 8,
                    width: '100%',
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <Icons.Ionicons
                    name="information-circle-outline"
                    size={14}
                    color={色.灰}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={{ fontSize: 11, color: 色.灰, fontWeight: 'bold' }}>
                    ランキング選外 ({射数の下限}射未満)
                  </Text>
                </View>
                {順位に入らない.map((部員) => (
                  <TouchableOpacity
                    key={typeof 部員.id === 'string' ? 部員.id : `low-member-${部員.name}`}
                    style={[styles.rowCard, { opacity: 0.6 }, 横長 && styles.横の人]}
                    onPress={() => 詳細の部員を置く(部員)}
                  >
                    <View style={styles.rowLeft}>
                      <View style={styles.nameContainer}>
                        <Text style={[styles.memberName, { color: 色.黒 }]}>{部員.name}</Text>
                        <Text style={styles.memberSub}>
                          {!自分の分だけ && 学.人の説明(部員, 決まり, { 期を使う, 区分たち })}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.rowRight}>
                      <Text style={styles.rateText}>{部員.rate.toFixed(1)}%</Text>
                      <Text style={styles.shotScoreText}>
                        {部員.hits}/{部員.shots}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {順位つき.length === 0 && 順位に入らない.length === 0 && (
              <Text style={[styles.noDataText, 横長 && { width: '100%' }]}>
                条件に一致するメンバーがいません
              </Text>
            )}
          </View>
        )}
      </ScrollView>
      <CustomCalendarModal
        visible={暦を出す}
        onClose={() => 暦を出すを置く(false)}
        selectedDate={暦の対象 === 'start' ? 期間の始め : 期間の終わり}
        onSelectDate={(日付) => {
          // 始めと終わりが逆になったら、もう一方もその日にそろえる（何も出なくなっていた。2027-01-02）
          if (暦の対象 === 'start') {
            期間の始めを置く(日付);
            if (日付 > 期間の終わり) 期間の終わりを置く(日付);
          } else {
            期間の終わりを置く(日付);
            if (日付 < 期間の始め) 期間の始めを置く(日付);
          }
          暦を出すを置く(false);
        }}
        title={暦の対象 === 'start' ? '開始日を選択' : '終了日を選択'}
      />
      <部員の詳細の窓
        比較のひな型を足す={比較のひな型を足す}
        比較のひな型を消す={比較のひな型を消す}
        いまの団体id={いまの団体id}
        members={members}
        alumni={alumni}
        ひな型たち={ひな型たち}
        compareMembers={compareMembers}
        setCompareMembers={setCompareMembers}
        狭い画面={狭い画面}
        goToHistoryRecord={goToHistoryRecord}
        gatherAllArrowLocations={gatherAllArrowLocations}
        期間の種類={期間の種類}
        詳細の部員={詳細の部員}
        詳細の部員を置く={詳細の部員を置く}
        modalTargetType={modalTargetType}
        setModalTargetType={setModalTargetType}
        selectedModalTrendLabel={selectedModalTrendLabel}
        setSelectedModalTrendLabel={setSelectedModalTrendLabel}
        絞った記録={絞った記録}
        推移を数える={推移を数える}
        推移の図={推移の図}
        選択肢の帯={選択肢の帯}
        期間の成績={期間の成績}
        点の期間で絞る={点の期間で絞る}
      />
    </View>
  );
};
Object.defineProperty(exports, '__esModule', { value: true });
exports.AnalysisScreen = AnalysisScreen;
