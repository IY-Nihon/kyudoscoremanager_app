'use strict';

const { 色: 基本色 } = require('./iro.js');
const { 流せる窓 } = require('./NagaseruMado');
const themeMod = require('./theme');
const React = require('react');
const { HiroiSwitch } = require('./HiroiSwitch');
const { KanriAikotobaModal } = require('./KanriAikotobaModal');
const { YakuModal } = require('./YakuModal');
const {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  Pressable,
} = require('./rn');
const { IS_WEB } = require('./IS_WEB');
const { useScoreStore } = require('./useScoreStore');
const 役の決まり = require('./yaku');
// 見た目の決まりは、切り出した窓と分け合うので別のファイル（2026-10-05）
const { styles } = require('./settingsStyles');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
const 規則 = require('./syncRules');
const 学 = require('./gakunen');
const { 数字だけ } = require('./totonoeru');
const { 団体の種類を選ぶ } = require('./GroupTypePicker');
const { 区分の設定, 学年の並びの設定 } = require('./DivisionSettings');
const 案内 = require('./TutorialGuide');
const { 戻るで閉じる } = require('./backToClose');
const { 使い方の選び窓 } = require('./UsageChooser');
const Icons = require('./ionicons-only');
const ReactNativeSafeAreaContext = require('react-native-safe-area-context');
// 書き出しの窓（期間・形・絞り込み・CSV と Excel）は別のファイル（2026-10-05）
const { データの書き出し窓 } = require('./SettingsExport');
// お問い合わせの窓も別のファイル（2026-10-05）
const { 問い合わせの窓 } = require('./SettingsInquiry');
// 紹介への掲載（札で一度聞いた団体にだけ出す。2026-10-09）
const { 掲載の設定 } = require('./ListingConsentCard');
const { auth, db } = require('./db');
const FirebaseAuth = require('./kumo').FirebaseAuth;
const Firestore = require('./kumo').Firestore;
const { 団体から出る } = require('./groupLogin');
const { 団体のパスワードを変える窓 } = require('./GroupPasswordModal');
// ログアウトの確認の文言は src/logoutPrompt.js にある（画面を動かさずに
// 出し分けを検査できるようにするため）
const {
  logoutMessage: ログアウトの文言,
  保存していない記録があるか,
  logoutButtonLabel: ログアウトのボタン名,
  logoutButtonsDisabled: ログアウトのボタンを止める,
  shouldTrySendFirst: 先に送信すべきか,
} = require('./logoutPrompt');

/** 中の画面の題（一覧から押して入る。2026-12-06 本人：よく触るスイッチは一覧、一度決めれば終わりのものは中へ） */
const 中の画面の題 = {
  団体の設定: '団体の設定',
  タグ: 'タグ',
  ヘルプ: '使い方・ヘルプ',
  アカウント: 'アカウント',
};
const 外観の名たち = { light: 'ライト', dark: 'ダーク', system: '端末に合わせる' };

const SettingsScreen = ({ navigation } = {}) => {
  const { mode: themeMode, setThemeMode: setThemeModeFn } = themeMod.useThemeMode();
  const {
    currentFreshmanTerm = 1,
    updateCurrentFreshmanTerm,
    syncStatus = 'IDLE',
    lastSyncTime,
    isNetworkOnline = true,
    activeGroupId,
    activeGroupName,
    updateGroupName,
    activeRole,
    myMemberId,
    myMemberName,
    members = [],
    setAuth,
    isAdminMode,
    自動ロックする,
    set自動ロックする,
    保存時に出欠を確認する = true,
    set保存時に出欠を確認する,
    setAdminMode,
    verifyGroupPassword,
    deleteGroupAccount: 団体を消す,
    tagTemplates = [],
    いつも付けるタグ = [],
    いつも付けるタグを入れ替える,
    addTagTemplate,
    removeTagTemplate,
    groupType,
    setGroupType,
    promotionCheck = true,
    setPromotionCheck,
    useTerm = false,
    setUseTerm,
    customGraduate = true,
    setCustomGraduate,
    customWording = 'school',
    setCustomWording,
    customGrades = [],
    yearStartMonth = 4,
    setYearStartMonth,
    enableArrowLocation,
    arrowTargetType,
    setEnableArrowLocation,
    setArrowTargetType,
  } = useストアの一部([
    'currentFreshmanTerm',
    'updateCurrentFreshmanTerm',
    'syncStatus',
    'lastSyncTime',
    'isNetworkOnline',
    'activeGroupId',
    'activeGroupName',
    'updateGroupName',
    'activeRole',
    'myMemberId',
    'myMemberName',
    'members',
    'setAuth',
    'isAdminMode',
    '自動ロックする',
    'set自動ロックする',
    '保存時に出欠を確認する',
    'set保存時に出欠を確認する',
    'setAdminMode',
    'verifyGroupPassword',
    'deleteGroupAccount',
    'tagTemplates',
    'いつも付けるタグ',
    'いつも付けるタグを入れ替える',
    'addTagTemplate',
    'removeTagTemplate',
    'groupType',
    'setGroupType',
    'promotionCheck',
    'setPromotionCheck',
    'useTerm',
    'setUseTerm',
    'customGraduate',
    'setCustomGraduate',
    'customWording',
    'setCustomWording',
    'customGrades',
    'yearStartMonth',
    'setYearStartMonth',
    'enableArrowLocation',
    'arrowTargetType',
    'setEnableArrowLocation',
    'setArrowTargetType',
  ]);
  // できるかは操作の一覧（src/yaku.js・2026-11-19）。団体の口座は前のまま
  const 設定できる = useScoreStore((状態) => 役の決まり.できるか(状態, '団体の設定'));
  // 履歴・分析に自分の記録だけが出る役（部員（全員）・運営には出さない囲みに使う）
  const 自分の分だけ = useScoreStore((状態) => 役の決まり.自分の分だけか(状態));
  // いつも付けるタグ（保存のしかた）は、記録を付けられる人みんな（11/19 本人：個人ログインの部員の端末にも出す）
  const 付けられる = useScoreStore((状態) => 役の決まり.できるか(状態, '記録を付ける'));
  const 管理者モードに入れる = useScoreStore((状態) => 役の決まり.管理者モードに入れるか(状態));
  // 保存した記録を直せる役（合言葉の要る操作なので、今入っているかでなく役で見る）。記録を直すときも自動ロックと矢所を使う
  const 直せる = useScoreStore(
    (状態) =>
      状態.activeRole === 'group' ||
      役の決まり.役で持つか(役の決まり.自分の役id(状態), 役の決まり.自分の部品(状態), '記録を直す')
  );
  // 管理者モードの 1 行の説明。部員は持っている操作だけを書く（12/6 本人）
  const 管理者モードの説明 = useScoreStore((状態) => {
    if (状態.activeRole === 'group') return '記録の編集や個人IDの確認に使います';
    const 持つ = (名) => 役の決まり.役で持つか(役の決まり.自分の役id(状態), 役の決まり.自分の部品(状態), 名);
    const 使い道 = [持つ('記録を直す') && '記録の編集', 持つ('個人IDを見る') && '個人IDの確認'].filter(
      Boolean
    );
    return 使い道.length ? 使い道.join('や') + 'に使います' : '部員の役を決めるときに使います';
  });
  // 自動ロック・矢所は記録を付けられる人か直せる人、出欠の確認は付けられる人（見るだけには出さない。12/6 本人）
  const 道具を使える = 付けられる || 直せる;
  const タグの中がある = 設定できる || (付けられる && tagTemplates.length > 0);
  const タグの説明 = 設定できる ? '定型文・いつも付けるタグ' : 'いつも付けるタグ';
  const 記録の節を出す = 道具を使える || 付けられる || タグの中がある;
  const 合言葉を変えられる = useScoreStore((状態) => 役の決まり.できるか(状態, '管理者の合言葉を変える'));
  const 役を決められる = useScoreStore((状態) => 役の決まり.できるか(状態, '役を決める'));
  const 自分の役の名 = useScoreStore(
    (状態) => 役の決まり.役の中身(状態.役の設定, 役の決まり.役を引く(状態.役の設定, 状態.myMemberId)).名
  );
  // 記録を付けられない役（見るだけなど）に替わった端末に残った、まだ送れていない記録の数。決まりに断られるので
  // 送らずに残し、役を戻してもらうと次の同期で送られる（storeSync の syncSessions。11/19 本人「知らせる」）
  const 送れない記録の数 = useScoreStore((状態) =>
    役の決まり.役で付けられないか(状態)
      ? (状態.sessions || []).filter((記録) => 記録 && 記録.syncStatus === '未同期').length
      : 0
  );
  // 決まりに断られて送れない記録（作った人の印の無い前の記録への送り直しなど。4 段目・11/20 本人）
  const 断られた記録の数 = useScoreStore((状態) =>
    状態.activeRole === 'member' && !役の決まり.役で付けられないか(状態)
      ? (状態.sessions || []).filter((記録) => 記録 && 記録.syncStatus === '未同期' && 記録.送れない).length
      : 0
  );
  const [役の窓, 役の窓を出す] = React.useState(false);
  const [書き出しの窓, 書き出しの窓を出す] = React.useState(false);
  const [ガイドの窓, ガイドの窓を出す] = React.useState(false);
  const [使い方の窓, 使い方の窓を出す] = React.useState(false);
  const [ログアウトの窓, ログアウトの窓を出す] = React.useState(false);
  const [パスワードの窓, パスワードの窓を出す] = React.useState(false);
  // 部員の端末の、ログインに使った個人ID（自分の所属の証から読む。名簿の文書には個人ID を置かない）
  const 自分の個人ID = useScoreStore((状態) => 状態.自分の個人ID);
  React.useEffect(() => {
    if (activeRole === 'member' && !自分の個人ID) useScoreStore.getState().自分の個人IDを読む();
  }, [activeRole, 自分の個人ID]);
  // ログアウトの確認の段階。'確認' → '送信中' → '送信済み' / '失敗'
  const [ログアウトの段階, ログアウトの段階を設定] = React.useState('確認');
  const [残った未送信, 残った未送信を設定] = React.useState(0);
  const [ログアウトで消える盤面, ログアウトで消える盤面を設定] = React.useState(false);
  // 続けて押されても 1 回だけ（段階・確かめ中の状態はボタンに効くまで 1 回描き直しが要るので、その間の 2 回目を止める）。
  // 管理者の認証・団体の削除・ログアウトに使う
  const 走っている = React.useRef(new Set());
  const 一度だけ = (名, 仕事) => async () => {
    if (走っている.current.has(名)) return;
    走っている.current.add(名);
    try {
      await 仕事();
    } finally {
      走っている.current.delete(名);
    }
  };
  const [タグの下書き, タグの下書きを置く] = React.useState('');
  /** 下書きのタグを候補に足す（# が無ければ付ける） */
  const 下書きのタグを足す = () => {
    const 字 = タグの下書き.trim();
    if (!字) return;
    addTagTemplate(字.startsWith('#') ? 字 : `#${字}`);
    タグの下書きを置く('');
  };
  // 管理者の合言葉の窓。false（閉じる）・'入る'（管理者モードを入れる）・'変える'（合言葉を変える）
  const [管理者の合言葉の窓, 管理者の合言葉の窓を出す] = React.useState(false);
  const [showPw, setShowPw] = React.useState(false);
  // アカウントの削除。窓の開閉・入れたパスワード・消している最中の段階
  const [削除の窓, 削除の窓を開く] = React.useState(false);
  const [削除の合言葉, 削除の合言葉を設定] = React.useState('');
  const [削除の段階, 削除の段階を設定] = React.useState('');
  const [削除の失敗, 削除の失敗を設定] = React.useState('');
  // 削除の窓を閉じたら、入れたパスワードを捨て、伏せ字に戻す（どの閉じ方でも）。
  // 残すと、次に開いたとき前のパスワードが入ったまま（見える形のこともあった）。
  // 管理者の合言葉の窓は、窓の中で閉じたときに捨てる（src/KanriAikotobaModal.js）
  React.useEffect(() => {
    if (!削除の窓) 削除の合言葉を設定('');
  }, [削除の窓]);
  React.useEffect(() => {
    if (!削除の窓) setShowPw(false);
  }, [削除の窓]);
  const [inquiryVisible, setInquiryVisible] = React.useState(false);
  // 中の画面（null＝一覧）。戻るボタンで一覧へ。ほかのタブへ移ったとき・設定のタブをもう一度押したとき・
  // 使い方の案内が始まったときも一覧へ（案内は一覧の行を指す。中の画面のままだと目印が見つからず止まる）
  const [中の画面, 中の画面を置く] = React.useState(null);
  戻るで閉じる(中の画面 !== null, () => 中の画面を置く(null), true);
  const 案内中 = 案内.use案内中();
  React.useEffect(() => {
    if (案内中) 中の画面を置く(null);
  }, [案内中]);
  React.useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') return undefined;
    const 外す = [
      navigation.addListener('blur', () => 中の画面を置く(null)),
      navigation.addListener('tabPress', () => {
        if (navigation.isFocused()) 中の画面を置く(null);
      }),
    ];
    return () => 外す.forEach((一つ) => 一つ && 一つ());
  }, [navigation]);
  const 流す = React.useRef(null);
  React.useEffect(() => {
    if (流す.current && typeof 流す.current.scrollTo === 'function')
      流す.current.scrollTo({ y: 0, animated: false });
  }, [中の画面]);
  const [外観の窓, 外観の窓を出す] = React.useState(false);
  const 外観の名 = 外観の名たち[themeMode] || 外観の名たち.light;
  const [種類の窓, 種類の窓を出す] = React.useState(false);
  // 学年の無い団体（社会人の会・道場）には、進級の確認・期を使う・現在の期を出さない
  const 今の決まり = 学.決まりを作る(groupType);
  const 学年なし = 今の決まり.学年なし;
  const 団体の設定の説明 = 学年なし
    ? '団体名・種類・年度・区分など'
    : '団体名・種類・進級・期・年度・区分など';
  const [月の窓, 月の窓を出す] = React.useState(false);
  // 種類を選んだとき。新しい種類に無い学年の人がいれば、「その他」になることを確かめてから変える
  const 種類を選んだ = (種類) => {
    if (種類 === (groupType || 学.既定の種類)) {
      種類の窓を出す(false);
      return;
    }
    // 「自分で決める」は、まだ学年を並べていなければ今の種類の学年・卒業・呼び方を写して始める（見た目が変わらない）
    if (種類 === 'custom' && !学.自分の学年たち(customGrades).length) {
      useScoreStore.getState().学年の設定を書く({
        customGrades: 今の決まり.在籍の学年.map((値) => ({ value: 値, name: 今の決まり.学年の表.get(値) })),
        customGraduate: 学年なし || 今の決まり.卒業する学年.length > 0,
        customWording: 今の決まり.呼び方.部員 === '会員' ? 'club' : 'school',
      });
      setGroupType(種類);
      種類の窓を出す(false);
      return;
    }
    const 決まり = 学.決まりを作る(種類);
    const はみ出す人 = 学.学年がはみ出す人(members, 決まり);
    const 変える = () => {
      setGroupType(種類);
      種類の窓を出す(false);
    };
    // 学年の無い団体へ変えるときは学年を書き換えない（出さないだけ）。そのことを確かめてから変える
    if (決まり.学年なし) {
      Alert.alert(
        '団体の種類を変える',
        '学年と期を出さなくなり、代わりに入会した年を出します。呼び方は「会員」「男性・女性」「退会」になります。今の学年は消えないので、学校に戻すとまた出ます。',
        [
          { text: 'キャンセル', style: 'cancel' },
          { text: '変える', onPress: 変える },
        ]
      );
      return;
    }
    if (!はみ出す人.length) {
      変える();
      return;
    }
    const 学年たち = Array.from(new Set(はみ出す人.map((部員) => 学.学年の値(部員, 決まり))))
      .sort((甲, 乙) => 甲 - 乙)
      .map((学年) => 学.学年だけの名前(学年, 今の決まり))
      .join('・');
    Alert.alert(
      '団体の種類を変える',
      学.種類の説明(種類) +
        'には ' +
        学年たち +
        ' がありません。' +
        はみ出す人.length +
        '人の学年が「その他」になります。',
      [
        { text: 'キャンセル', style: 'cancel' },
        { text: '変える', onPress: 変える },
      ]
    );
  };
  const 節 = (題, 中身) => (
    <View style={styles.section}>
      {題 ? <Text style={styles.sectionTitle}>{題}</Text> : null}
      <View style={styles.sectionContainer}>{中身}</View>
    </View>
  );
  const 行 = (絵, 題, 押したとき, 色 = 基本色.青, 右の中身, 赤字 = false) => (
    <Pressable // 使い方の案内が指す先。行の名前をそのまま目印にする
      ref={(node) => 案内.setTutorialTargetNode(`設定.${題}`, node)}
      style={({ hovered }) => [
        styles.item,
        hovered && styles.hovered,
        IS_WEB && !!押したとき && { cursor: 'pointer' },
      ]}
      onPress={押したとき}
      disabled={!押したとき}
    >
      <View style={styles.itemLeft}>
        <Icons.Ionicons name={絵} size={22} color={色} style={styles.itemIcon} />
        <Text style={[styles.itemText, 赤字 && { color: 基本色.赤 }]}>{題}</Text>
      </View>
      <View style={styles.itemRight}>
        {右の中身 || <Icons.Ionicons name="chevron-forward" size={18} color={基本色.区切り} />}
      </View>
    </Pressable>
  );
  const 中への行 = (絵, 題, 説明, 名, 色 = 基本色.青) => (
    <Pressable // 使い方の案内が指す先。行の名前をそのまま目印にする
      ref={(node) => 案内.setTutorialTargetNode(`設定.${題}`, node)}
      testID={'設定の中へ-' + 名}
      accessibilityRole="button"
      style={({ hovered }) => [styles.item, hovered && styles.hovered, IS_WEB && { cursor: 'pointer' }]}
      onPress={() => 中の画面を置く(名)}
    >
      <View style={[styles.itemLeft, { flex: 1 }]}>
        <Icons.Ionicons name={絵} size={22} color={色} style={styles.itemIcon} />
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.itemText}>{題}</Text>
          {説明 ? <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>{説明}</Text> : null}
        </View>
      </View>
      <Icons.Ionicons name="chevron-forward" size={18} color={基本色.区切り} />
    </Pressable>
  );
  return (
    <ReactNativeSafeAreaContext.SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <ScrollView style={styles.container} ref={流す}>
        {中の画面 === null ? (
          <>
            <Text role="heading" aria-level={1} style={styles.headerTitle}>
              設定
            </Text>
            {/* いちばん上の札：団体ID / 団体名・ログインの種類・役（名前は今のまま。ログイン画面と使い方の一覧が引いている） */}
            {節(
              null,
              <>
                <View style={[styles.item, styles.itemStack]}>
                  <View style={styles.itemLeft}>
                    <Icons.Ionicons
                      name="business-outline"
                      size={22}
                      color={基本色.青}
                      style={styles.itemIcon}
                    />
                    <Text style={styles.itemText}>団体ID / 団体名</Text>
                  </View>
                  <Text style={[styles.timestamp, styles.timestampStack]}>
                    {activeGroupId || '---'}
                    {' / '}
                    {activeGroupName || '未設定'}
                  </Text>
                </View>
                <View style={styles.item}>
                  <View style={styles.itemLeft}>
                    <Icons.Ionicons
                      name="person-outline"
                      size={22}
                      color={基本色.藍}
                      style={styles.itemIcon}
                    />
                    <Text style={styles.itemText}>ログイン種別</Text>
                  </View>
                  <Text style={styles.timestamp}>
                    {activeRole === 'group'
                      ? '団体アカウント'
                      : `メンバー (${(() => {
                          const 自分 = members.find((部員) => 部員.id === myMemberId);
                          return 自分の個人ID
                            ? `ID: ${自分の個人ID} / ${(自分 && 自分.name) || myMemberName || ''}`
                            : myMemberName || myMemberId || '---';
                        })()})`}
                  </Text>
                </View>
                {/* 個人ログインの人の役（2026-11-19。決めるのは団体の管理者。src/yaku.js） */}
                {activeRole === 'member' ? (
                  <View style={styles.item} testID="自分の役">
                    <View style={styles.itemLeft}>
                      <Icons.Ionicons
                        name="ribbon-outline"
                        size={22}
                        color={基本色.藍}
                        style={styles.itemIcon}
                      />
                      <Text style={styles.itemText}>役</Text>
                    </View>
                    <Text style={[styles.timestamp, { flexShrink: 1, textAlign: 'right', marginLeft: 12 }]}>
                      {自分の役の名}
                    </Text>
                  </View>
                ) : null}
                {断られた記録の数 > 0 ? (
                  <View style={styles.item} testID="断られた記録">
                    <View style={[styles.itemLeft, { flex: 1 }]}>
                      <Icons.Ionicons
                        name="cloud-offline-outline"
                        size={22}
                        color={基本色.赤}
                        style={styles.itemIcon}
                      />
                      <Text style={{ flex: 1, fontSize: 13, color: 基本色.赤, lineHeight: 19 }}>
                        {`送れない記録が ${断られた記録の数} 件あります（団体にすでにある記録への送り直しが断られました）。団体の担当者に伝えてください。`}
                      </Text>
                    </View>
                  </View>
                ) : null}
                {送れない記録の数 > 0 ? (
                  <View style={styles.item} testID="送れない記録">
                    <View style={[styles.itemLeft, { flex: 1 }]}>
                      <Icons.Ionicons
                        name="cloud-offline-outline"
                        size={22}
                        color={基本色.赤}
                        style={styles.itemIcon}
                      />
                      <Text style={{ flex: 1, fontSize: 13, color: 基本色.赤, lineHeight: 19 }}>
                        {`いまの役では送れない記録が ${送れない記録の数} 件あります。団体の管理者に役を戻してもらうと送られます。`}
                      </Text>
                    </View>
                  </View>
                ) : null}
                {/* 履歴と分析に自分の記録だけが出る役（前の「表示される記録について」。続きは使い方の一覧へ写した） */}
                {自分の分だけ ? (
                  <View style={styles.item} testID="自分の分だけ">
                    <View style={[styles.itemLeft, { flex: 1 }]}>
                      <Icons.Ionicons
                        name="information-circle-outline"
                        size={22}
                        color={基本色.橙}
                        style={styles.itemIcon}
                      />
                      <Text style={{ flex: 1, fontSize: 13, color: 基本色.墨_66 }}>
                        履歴と分析には、自分の記録だけが出ます
                      </Text>
                    </View>
                  </View>
                ) : null}
              </>
            )}
            {/* 記録のしかた：試合や練習の前後に触るスイッチ。使えない役（見るだけなど）には出さない（12/6 本人） */}
            {記録の節を出す &&
              節(
                '記録のしかた',
                <>
                  {道具を使える && (
                    <View
                      ref={(node) => 案内.setTutorialTargetNode('設定.自動ロック', node)}
                      style={styles.item}
                    >
                      <View style={[styles.itemLeft, { flex: 1 }]}>
                        <Icons.Ionicons
                          name="lock-closed-outline"
                          size={22}
                          color={基本色.緑}
                          style={styles.itemIcon}
                        />
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.itemText}>入力したマスを自動でロック</Text>
                          <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                            入力して3秒でロック。長押しで解除します
                          </Text>
                        </View>
                      </View>
                      <HiroiSwitch
                        aria-label="入力したマスを自動でロック"
                        value={自動ロックする}
                        onValueChange={set自動ロックする}
                        trackColor={{ false: 基本色.灰_明るい, true: 基本色.緑 }}
                      />
                    </View>
                  )}
                  {付けられる && (
                    <View style={styles.item}>
                      <View style={[styles.itemLeft, { flex: 1 }]}>
                        <Icons.Ionicons
                          name="checkbox-outline"
                          size={22}
                          color={基本色.緑}
                          style={styles.itemIcon}
                        />
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.itemText}>保存のときに出欠を確認する</Text>
                          <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                            「終了・保存」のときに出欠を確かめます
                          </Text>
                        </View>
                      </View>
                      <HiroiSwitch
                        aria-label="保存のときに出欠を確認する"
                        value={保存時に出欠を確認する}
                        onValueChange={set保存時に出欠を確認する}
                        trackColor={{ false: 基本色.灰_明るい, true: 基本色.緑 }}
                      />
                    </View>
                  )}
                  {道具を使える && (
                    <>
                      <View // 使い方の案内が指す先。この行は 行() を通らない作りなので、
                        // ここで直接登録する
                        ref={(node) => 案内.setTutorialTargetNode('設定.矢所も記録する', node)}
                        style={styles.item}
                      >
                        <View style={[styles.itemLeft, { flex: 1 }]}>
                          <Icons.Ionicons
                            name="location-outline"
                            size={22}
                            color={基本色.緑}
                            style={styles.itemIcon}
                          />
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.itemText}>矢所も記録する</Text>
                            <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                              ○×のあとに、当たった場所も残せます
                            </Text>
                          </View>
                        </View>
                        <HiroiSwitch
                          aria-label="矢所も記録する"
                          value={enableArrowLocation}
                          onValueChange={setEnableArrowLocation}
                          trackColor={{ false: 基本色.灰_明るい, true: 基本色.緑 }}
                        />
                      </View>
                      {enableArrowLocation && (
                        <View style={[styles.item, { flexDirection: 'column', alignItems: 'stretch' }]}>
                          <View style={[styles.itemLeft, { marginBottom: 8 }]}>
                            <Icons.Ionicons
                              name="disc-outline"
                              size={22}
                              color={基本色.緑}
                              style={styles.itemIcon}
                            />
                            <Text style={styles.itemText}>使用する的の種類</Text>
                          </View>
                          <View style={styles.flexRow}>
                            <TouchableOpacity
                              aria-pressed={arrowTargetType === 'kasumi36'}
                              onPress={() => setArrowTargetType('kasumi36')}
                              style={[
                                styles.radioBtn,
                                arrowTargetType === 'kasumi36' && styles.radioBtnActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.radioBtnText,
                                  arrowTargetType === 'kasumi36' && styles.radioBtnTextActive,
                                ]}
                              >
                                霞的
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              aria-pressed={arrowTargetType === 'hoshi36'}
                              onPress={() => setArrowTargetType('hoshi36')}
                              style={[
                                styles.radioBtn,
                                arrowTargetType === 'hoshi36' && styles.radioBtnActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.radioBtnText,
                                  arrowTargetType === 'hoshi36' && styles.radioBtnTextActive,
                                ]}
                              >
                                星的
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              aria-pressed={arrowTargetType === 'hoshi24'}
                              onPress={() => setArrowTargetType('hoshi24')}
                              style={[
                                styles.radioBtn,
                                arrowTargetType === 'hoshi24' && styles.radioBtnActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.radioBtnText,
                                  arrowTargetType === 'hoshi24' && styles.radioBtnTextActive,
                                ]}
                              >
                                星的(八寸)
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </>
                  )}
                  {タグの中がある && 中への行('pricetags-outline', 'タグ', タグの説明, 'タグ', 基本色.橙)}
                </>
              )}
            {(設定できる || 管理者モードに入れる) &&
              節(
                '団体',
                <>
                  {設定できる && 中への行('business-outline', '団体の設定', 団体の設定の説明, '団体の設定')}
                  {管理者モードに入れる && (
                    <>
                      <View
                        style={styles.item}
                        // 使い方の案内から指せるように登録する
                        ref={(node) => 案内.setTutorialTargetNode('設定.管理者モード', node)}
                      >
                        <View style={[styles.itemLeft, { flex: 1 }]}>
                          <Icons.Ionicons
                            name="shield-checkmark-outline"
                            size={22}
                            color={基本色.赤}
                            style={styles.itemIcon}
                          />
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.itemText}>管理者モード</Text>
                            <Text
                              style={{ fontSize: 11, color: 基本色.灰, marginTop: 2, flexShrink: 1 }}
                              numberOfLines={0}
                            >
                              {管理者モードの説明}
                            </Text>
                          </View>
                        </View>
                        <HiroiSwitch
                          aria-label="管理者モード"
                          value={isAdminMode}
                          onValueChange={(入れる) => {
                            if (入れる) {
                              // お試しには合言葉もパスワードも無い。押せばそのまま入る（架空の部なので守る物が無い）
                              if (require('./otameshi').お試し中()) return setAdminMode(true);
                              管理者の合言葉の窓を出す('入る');
                            } else {
                              setAdminMode(false);
                              // 中継の「管理者」の印も消す（届かなくても 12 時間で切れる）
                              require('./kanriAikotoba')
                                .管理者から出る(activeGroupId)
                                .catch(() => {});
                            }
                          }}
                          trackColor={{ false: 基本色.灰_明るい, true: 基本色.赤 }}
                        />
                      </View>
                      {合言葉を変えられる && (
                        <TouchableOpacity
                          style={styles.item}
                          accessibilityRole="button"
                          testID="管理者の合言葉を変える"
                          onPress={() =>
                            !require('./otameshi').お試しでは断る() && 管理者の合言葉の窓を出す('変える')
                          }
                        >
                          <View style={[styles.itemLeft, { flex: 1 }]}>
                            <Icons.Ionicons
                              name="key-outline"
                              size={22}
                              color={基本色.赤}
                              style={styles.itemIcon}
                            />
                            <Text style={styles.itemText}>管理者の合言葉を変える</Text>
                          </View>
                          <Icons.Ionicons name="chevron-forward" size={18} color={基本色.灰} />
                        </TouchableOpacity>
                      )}
                      {/* 部員の役（2026-11-19）。決めるのは団体の口座か運営の役の人で、管理者モードのときだけ（11/25 本人。src/YakuModal.js） */}
                      {役を決められる && (
                        <TouchableOpacity
                          style={styles.item}
                          accessibilityRole="button"
                          testID="部員の役を開く"
                          onPress={() => 役の窓を出す(true)}
                        >
                          <View style={[styles.itemLeft, { flex: 1 }]}>
                            <Icons.Ionicons
                              name="people-outline"
                              size={22}
                              color={基本色.赤}
                              style={styles.itemIcon}
                            />
                            <Text style={styles.itemText}>部員の役</Text>
                          </View>
                          <Icons.Ionicons name="chevron-forward" size={18} color={基本色.灰} />
                        </TouchableOpacity>
                      )}
                    </>
                  )}
                </>
              )}
            {節(
              'そのほか',
              <>
                {/* 外観は 1 行。押すと 3 つから選ぶ（12/6 本人） */}
                <Pressable
                  testID="外観"
                  accessibilityRole="button"
                  aria-label={'外観 ' + 外観の名}
                  style={({ hovered }) => [
                    styles.item,
                    hovered && styles.hovered,
                    IS_WEB && { cursor: 'pointer' },
                  ]}
                  onPress={() => 外観の窓を出す(true)}
                >
                  <View style={styles.itemLeft}>
                    <Icons.Ionicons
                      name="contrast-outline"
                      size={22}
                      color={基本色.藍}
                      style={styles.itemIcon}
                    />
                    <Text style={styles.itemText}>外観</Text>
                  </View>
                  <View style={styles.itemRight}>
                    <Text style={{ fontSize: 15, color: 基本色.灰, marginRight: 4 }}>{外観の名}</Text>
                    <Icons.Ionicons name="chevron-forward" size={18} color={基本色.区切り} />
                  </View>
                </Pressable>
                {行(
                  'share-outline',
                  'データをExcel形式で書き出し',
                  () => {
                    書き出しの窓を出す(true);
                  },
                  基本色.緑
                )}
                {中への行(
                  'help-circle-outline',
                  '使い方・ヘルプ',
                  '使い方・運用ガイド・お問い合わせ',
                  'ヘルプ',
                  基本色.橙
                )}
                {activeRole === 'group' &&
                  中への行(
                    'person-circle-outline',
                    'アカウント',
                    '団体のパスワード・アカウントの削除',
                    'アカウント'
                  )}
                {行(
                  'log-out-outline',
                  'ログアウト',
                  () => {
                    // お試しのログアウトは「お試しを終える」と同じ（帯のボタンと同じ確かめを出す）
                    if (require('./otameshi').お試し中())
                      return require('./OtameshiGamen').お試しを終えるか聞く();
                    // ログアウトは手元の記録を全部捨てるので、送れていないものが
                    // 何件あるかを先に数えて確認に出す。送信するかどうかは
                    // 利用者が押してから
                    残った未送信を設定(useScoreStore.getState().countUnsynced());
                    ログアウトで消える盤面を設定(保存していない記録があるか(useScoreStore.getState()));
                    ログアウトの段階を設定('確認');
                    ログアウトの窓を出す(true);
                  },
                  基本色.赤,
                  null,
                  true
                )}
              </>
            )}
            <View style={styles.footer}>
              <Text style={[styles.statusText, !isNetworkOnline && { color: 基本色.灰 }]}>
                {'● '}
                {isNetworkOnline ? '接続済み' : '未接続'}
                {' | '}
                {lastSyncTime
                  ? `最終同期: ${new Date(lastSyncTime).toLocaleString('ja-JP')}`
                  : syncStatus === 'IDLE'
                    ? '未同期'
                    : syncStatus}
              </Text>
              {/* 多くのアプリと同じく、バージョン表記の足元に小さく置く。 */
              /* 一覧の行にすると設定画面が煩雑になるが、無くすと */
              /* 「読める場所」が登録画面の一度きりになってしまう */}
              <Pressable
                onPress={() => {
                  const 法 = require('./legalDocs');
                  require('./AppDialog').出す('法的情報', '', [
                    { text: '利用規約', onPress: () => 法.開く(法.規約のURL) },
                    { text: 'プライバシーポリシー', onPress: () => 法.開く(法.プライバシーのURL) },
                    { text: '閉じる', style: 'cancel' },
                  ]);
                }}
              >
                <Text style={styles.legalText}>利用規約・プライバシーポリシー</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            {/* 中の画面の頭。戻るボタン（ブラウザ・Android）でも一覧へ戻る */}
            <Pressable
              testID="設定へ戻る"
              accessibilityRole="button"
              aria-label="設定へ戻る"
              onPress={() => 中の画面を置く(null)}
              style={({ hovered }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  alignSelf: 'flex-start',
                  paddingHorizontal: 10,
                  paddingTop: 14,
                  paddingBottom: 4,
                },
                hovered && { opacity: 0.7 },
                IS_WEB && { cursor: 'pointer' },
              ]}
            >
              <Icons.Ionicons name="chevron-back" size={22} color={基本色.青} />
              <Text style={{ fontSize: 17, color: 基本色.青 }}>設定</Text>
            </Pressable>
            <Text role="heading" aria-level={1} style={[styles.headerTitle, { marginTop: 4 }]}>
              {中の画面の題[中の画面]}
            </Text>
            {中の画面 === '団体の設定' && (
              <>
                {節(
                  null,
                  <>
                    <View style={[styles.item, { flexDirection: 'column', alignItems: 'stretch' }]}>
                      <View style={[styles.itemLeft, { marginBottom: 8 }]}>
                        <Icons.Ionicons
                          name="pencil-outline"
                          size={22}
                          color={基本色.青}
                          style={styles.itemIcon}
                        />
                        <Text style={styles.itemText}>団体名</Text>
                      </View>
                      <TextInput
                        aria-label="団体名"
                        style={styles.filterInput}
                        placeholder="団体名を入力"
                        value={activeGroupName || ''}
                        onChangeText={updateGroupName}
                      />
                    </View>
                    <Pressable
                      style={({ hovered }) => [
                        styles.item,
                        hovered && { backgroundColor: 基本色.地_F7F7FA },
                        IS_WEB && { cursor: 'pointer' },
                      ]}
                      accessibilityRole="button"
                      aria-label={'団体の種類 ' + 学.種類の説明(groupType || 学.既定の種類)}
                      onPress={() => 種類の窓を出す(true)}
                    >
                      {/* 値（「社会人の会・道場（学年なし）」）が長いので、名前は縮めず、値の側を縮めて折り返す */}
                      <View style={[styles.itemLeft, { flexShrink: 0, marginRight: 12 }]}>
                        <Icons.Ionicons
                          name="school-outline"
                          size={22}
                          color={基本色.紫}
                          style={styles.itemIcon}
                        />
                        <Text style={styles.itemText}>団体の種類</Text>
                      </View>
                      <View style={{ flex: 1, alignItems: 'flex-end', marginRight: 4 }}>
                        <Text style={{ fontSize: 14, color: 基本色.灰, textAlign: 'right' }}>
                          {学.決まりを作る(groupType).種類の名前}
                        </Text>
                        <Text style={{ fontSize: 11, color: 基本色.灰, textAlign: 'right' }}>
                          {学.学年の幅の名前(groupType || 学.既定の種類)}
                        </Text>
                      </View>
                      <Icons.Ionicons name="chevron-forward" size={18} color={基本色.灰_薄い} />
                    </Pressable>
                    {!学年なし && (
                      <View style={styles.item}>
                        <View style={[styles.itemLeft, { flex: 1 }]}>
                          <Icons.Ionicons
                            name="sparkles-outline"
                            size={22}
                            color={基本色.藍}
                            style={styles.itemIcon}
                          />
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.itemText}>{`${yearStartMonth}月1日の進級の確認`}</Text>
                            <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                              {`${yearStartMonth}月1日に進級の画面を出します`}
                            </Text>
                          </View>
                        </View>
                        <HiroiSwitch
                          aria-label={`${yearStartMonth}月1日の進級の確認`}
                          value={promotionCheck}
                          onValueChange={setPromotionCheck}
                          trackColor={{ false: 基本色.灰_明るい, true: 基本色.緑 }}
                        />
                      </View>
                    )}
                    {!学年なし && (
                      <View style={styles.item}>
                        <View style={[styles.itemLeft, { flex: 1 }]}>
                          <Icons.Ionicons
                            name="ribbon-outline"
                            size={22}
                            color={基本色.紫}
                            style={styles.itemIcon}
                          />
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.itemText}>期を使う</Text>
                            <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                              切ると、期をどこにも出しません
                            </Text>
                          </View>
                        </View>
                        <HiroiSwitch
                          aria-label="期を使う"
                          value={useTerm}
                          onValueChange={setUseTerm}
                          trackColor={{ false: 基本色.灰_明るい, true: 基本色.緑 }}
                        />
                      </View>
                    )}
                    {!学年なし && useTerm && (
                      <View style={styles.item}>
                        <View style={[styles.itemLeft, { flex: 1 }]}>
                          <View style={[styles.itemIcon, { width: 22 }]} />
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.itemText}>現在の期 (新入生)</Text>
                            <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                              新入生（1年生）が何期生か
                            </Text>
                          </View>
                        </View>
                        <View style={styles.stepperContainer}>
                          <TextInput
                            aria-label="新入生の期"
                            style={[styles.stepperValue, { width: 40, textAlign: 'center', padding: 0 }]}
                            value={String(currentFreshmanTerm)}
                            onChangeText={(文) => {
                              const 数 = parseInt(数字だけ(文));
                              if (isNaN(数)) {
                                if (文 === '') {
                                  updateCurrentFreshmanTerm(0);
                                }
                              } else {
                                updateCurrentFreshmanTerm(数);
                              }
                            }}
                            keyboardType="number-pad"
                          />
                          <Text style={{ fontSize: 14, color: 基本色.灰, marginRight: 8 }}>期</Text>
                          <View style={styles.stepperControls}>
                            <Pressable
                              style={({ hovered }) => [
                                styles.stepperBtn,
                                hovered && { backgroundColor: 基本色.灰_明るい },
                              ]}
                              // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
                              accessible
                              accessibilityRole="button"
                              accessibilityLabel="減らす"
                              aria-label="減らす"
                              onPress={() => updateCurrentFreshmanTerm(Math.max(1, currentFreshmanTerm - 1))}
                            >
                              <Icons.Ionicons name="remove" size={20} color={基本色.青} />
                            </Pressable>
                            <View style={styles.stepperDivider} />
                            <Pressable
                              style={({ hovered }) => [
                                styles.stepperBtn,
                                hovered && { backgroundColor: 基本色.灰_明るい },
                              ]}
                              // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
                              accessible
                              accessibilityRole="button"
                              accessibilityLabel="増やす"
                              aria-label="増やす"
                              onPress={() => updateCurrentFreshmanTerm(currentFreshmanTerm + 1)}
                            >
                              <Icons.Ionicons name="add" size={20} color={基本色.青} />
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    )}
                    {今の決まり.自分で決める ? (
                      <>
                        <学年の並びの設定 />
                        <View style={styles.item}>
                          <View style={[styles.itemLeft, { flex: 1 }]}>
                            <Icons.Ionicons
                              name="school-outline"
                              size={22}
                              color={基本色.紫}
                              style={styles.itemIcon}
                            />
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <Text style={styles.itemText}>最後の学年の次は卒業</Text>
                              <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                                切ると、最後の学年の人はそのまま残ります
                              </Text>
                            </View>
                          </View>
                          <HiroiSwitch
                            aria-label="最後の学年の次は卒業"
                            value={customGraduate}
                            onValueChange={setCustomGraduate}
                            trackColor={{ false: 基本色.灰_明るい, true: 基本色.緑 }}
                          />
                        </View>
                        <View style={[styles.item, { flexDirection: 'column', alignItems: 'stretch' }]}>
                          <View style={[styles.itemLeft, { marginBottom: 8 }]}>
                            <Icons.Ionicons
                              name="people-outline"
                              size={22}
                              color={基本色.青}
                              style={styles.itemIcon}
                            />
                            <Text style={styles.itemText}>呼び方</Text>
                          </View>
                          <View
                            style={{ flexDirection: 'row', gap: 8 }}
                            accessibilityRole="radiogroup"
                            aria-label="呼び方"
                          >
                            {[
                              { 値: 'school', 名: '部員・男子／女子・退部' },
                              { 値: 'club', 名: '会員・男性／女性・退会' },
                            ].map(({ 値, 名 }) => (
                              <Pressable
                                key={値}
                                accessibilityRole="radio"
                                aria-checked={customWording === 値}
                                onPress={() => setCustomWording(値)}
                                style={({ hovered }) => [
                                  {
                                    flex: 1,
                                    paddingVertical: 10,
                                    paddingHorizontal: 6,
                                    borderRadius: 8,
                                    alignItems: 'center',
                                    backgroundColor: customWording === 値 ? 基本色.青 : 基本色.地,
                                  },
                                  hovered && customWording !== 値 && { backgroundColor: 基本色.地_濃い },
                                  IS_WEB && { cursor: 'pointer' },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 12,
                                    color: customWording === 値 ? 基本色.白 : 基本色.文字,
                                  }}
                                >
                                  {名}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      </>
                    ) : null}
                    <Pressable
                      style={({ hovered }) => [
                        styles.item,
                        hovered && { backgroundColor: 基本色.地_F7F7FA },
                        IS_WEB && { cursor: 'pointer' },
                      ]}
                      accessibilityRole="button"
                      aria-label={`年度の始まり ${yearStartMonth}月`}
                      onPress={() => 月の窓を出す(true)}
                    >
                      <View style={[styles.itemLeft, { flex: 1 }]}>
                        <Icons.Ionicons
                          name="calendar-outline"
                          size={22}
                          color={基本色.青}
                          style={styles.itemIcon}
                        />
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.itemText}>年度の始まり</Text>
                          <Text style={{ fontSize: 11, color: 基本色.灰, marginTop: 2 }}>
                            進級の画面を出す月・「年度」の区切り
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={{ fontSize: 15, color: 基本色.灰, marginRight: 4 }}
                      >{`${yearStartMonth}月`}</Text>
                      <Icons.Ionicons name="chevron-forward" size={18} color={基本色.灰_薄い} />
                    </Pressable>
                    <区分の設定 />
                  </>
                )}
                <掲載の設定 />
              </>
            )}
            {中の画面 === 'タグ' &&
              節(
                null,
                <>
                  {設定できる && (
                    <View style={[styles.item, { flexDirection: 'column', alignItems: 'stretch' }]}>
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 12,
                        }}
                      >
                        <View style={styles.itemLeft}>
                          <Icons.Ionicons
                            name="pricetags-outline"
                            size={22}
                            color={基本色.橙}
                            style={styles.itemIcon}
                          />
                          <Text style={styles.itemText}>タグの定型文</Text>
                        </View>
                      </View>
                      {/* 足す・消すだけ。いつも付けるタグは「保存のしかた」で選ぶ（11/19 本人。部員の端末でも選べるように） */}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                        {tagTemplates.map((タグ) => (
                          <View
                            key={`template-${タグ}`}
                            style={{
                              backgroundColor: 基本色.地_濃い,
                              borderRadius: 16,
                              paddingLeft: 12,
                              paddingRight: 6,
                              paddingVertical: 4,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Text style={{ fontSize: 13, color: 基本色.黒 }}>
                              {/* しまう形は「#合宿」だが、画面では # を付けない */}
                              {規則.タグの見た目(タグ)}
                            </Text>
                            <Pressable // 絵だけのボタン。どのタグを消すのかまで読ませる
                              accessible
                              accessibilityRole="button"
                              accessibilityLabel={規則.タグの見た目(タグ) + ' を削除'}
                              aria-label={規則.タグの見た目(タグ) + ' を削除'}
                              onPress={() => removeTagTemplate(タグ)}
                              style={({ hovered }) => [
                                // 押せる範囲を 18×20 から 36×36 へ（12/4 QA）。並びと見た目はそのまま（負の余白で戻す）。
                                // 上下と右は、隣のタグとの間（8px）の半分までにとどめる。越えると、上の段のタグの × を押したつもりで
                                // 下の段のタグを消す
                                {
                                  paddingVertical: 8,
                                  marginVertical: -8,
                                  paddingLeft: 8,
                                  marginLeft: -8,
                                  paddingRight: 10,
                                  marginRight: -10,
                                },
                                hovered && { opacity: 0.7 },
                                IS_WEB && { cursor: 'pointer' },
                              ]}
                            >
                              <Icons.Ionicons name="close-circle" size={18} color={基本色.灰} />
                            </Pressable>
                          </View>
                        ))}
                      </View>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput
                          aria-label="新しいタグ"
                          style={[styles.filterInput, { flex: 1, paddingVertical: 8 }]}
                          placeholder="新しいタグを追加"
                          value={タグの下書き}
                          onChangeText={タグの下書きを置く}
                          onSubmitEditing={下書きのタグを足す}
                        />
                        <Pressable
                          style={({ hovered }) => [
                            {
                              backgroundColor: 基本色.青,
                              borderRadius: 8,
                              paddingHorizontal: 16,
                              justifyContent: 'center',
                            },
                            hovered && { backgroundColor: 基本色.青_濃い },
                            IS_WEB && { cursor: 'pointer' },
                          ]}
                          onPress={下書きのタグを足す}
                        >
                          <Text style={{ color: 基本色.白, fontWeight: 'bold' }}>追加</Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                  {/* いつも付けるタグ（端末ごと。11/13 本人）。タグの定型文から選ぶ。前は基本設定のタグの定型文を押して選んだ */}
                  {付けられる && tagTemplates.length > 0 && (
                    <View style={[styles.item, { flexDirection: 'column', alignItems: 'stretch' }]}>
                      <View style={[styles.itemLeft, { marginBottom: 2 }]}>
                        <Icons.Ionicons
                          name="pricetags-outline"
                          size={22}
                          color={基本色.緑}
                          style={styles.itemIcon}
                        />
                        <Text style={styles.itemText}>いつも付けるタグ</Text>
                      </View>
                      <Text style={{ fontSize: 11, color: 基本色.灰, marginBottom: 8, marginLeft: 36 }}>
                        保存のとき最初から入ります（この端末だけ）
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginLeft: 36 }}>
                        {tagTemplates.map((タグ) => {
                          // 定型文は # 付きでしまう。前の形（# 無し）が残っていても選べるように、そろえてから比べる
                          const 選んだ = いつも付けるタグ.includes(規則.normalizeTag(タグ));
                          return (
                            <Pressable
                              key={`itsumo-${タグ}`}
                              accessibilityRole="button"
                              aria-label={
                                規則.タグの見た目(タグ) +
                                (選んだ ? ' をいつも付けるタグから外す' : ' をいつも付けるタグにする')
                              }
                              aria-pressed={選んだ}
                              onPress={() => いつも付けるタグを入れ替える(タグ)}
                              style={({ hovered }) => [
                                {
                                  backgroundColor: 選んだ ? 基本色.青 : 基本色.地_濃い,
                                  borderRadius: 16,
                                  paddingHorizontal: 12,
                                  paddingVertical: 6,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 3,
                                },
                                hovered && { opacity: 0.85 },
                                IS_WEB && { cursor: 'pointer' },
                              ]}
                            >
                              {選んだ && <Icons.Ionicons name="pin" size={13} color={基本色.白} />}
                              <Text style={{ fontSize: 13, color: 選んだ ? 基本色.白 : 基本色.黒 }}>
                                {規則.タグの見た目(タグ)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}
                </>
              )}
            {中の画面 === 'ヘルプ' &&
              節(
                null,
                <>
                  {/* 最初から全部か、知りたいところだけかを選ぶ窓を開く（src/UsageChooser.js）。ライブ中は案内を始めない */}
                  {行('school-outline', '使い方を見る', () => 使い方の窓を出す(true))}
                  {行('help-circle-outline', '運用ガイド', () => ガイドの窓を出す(true))}
                  {行(
                    'mail-outline',
                    'お問い合わせ',
                    () => !require('./otameshi').お試しでは断る() && setInquiryVisible(true),
                    基本色.橙
                  )}
                </>
              )}
            {中の画面 === 'アカウント' &&
              節(
                null,
                <>
                  {/* 団体のパスワードを変える（2026-11-26 U1 本人「管理者モードでなくても出す」。今のパスワードで確かめる。
                src/GroupPasswordModal.js） */}
                  {activeRole === 'group' &&
                    行(
                      'lock-closed-outline',
                      '団体のパスワードを変える',
                      () => !require('./otameshi').お試しでは断る() && パスワードの窓を出す(true)
                    )}
                  {activeRole === 'group' ? (
                    <団体のパスワードを変える窓
                      見える={パスワードの窓}
                      閉じる={() => パスワードの窓を出す(false)}
                    />
                  ) : null}
                  {/* 団体アカウントにいつも出す。管理者モードでないときは案内だけ、入っていれば警告の窓へ（12/6 本人） */}
                  {activeRole === 'group' &&
                    行(
                      'trash-outline',
                      'アカウントを削除する',
                      () => {
                        if (require('./otameshi').お試しでは断る()) return;
                        if (!isAdminMode) {
                          Alert.alert(
                            'アカウントを削除する',
                            'アカウントを削除するには、先に「管理者モード」をオンにしてください。'
                          );
                          return;
                        }
                        削除の合言葉を設定('');
                        削除の失敗を設定('');
                        削除の段階を設定('');
                        削除の窓を開く(true);
                      },
                      基本色.赤,
                      null,
                      true
                    )}
                </>
              )}
            {/* 下の余白。右下の AI の丸いボタンに、いちばん下の行（区分の「足す」など）が隠れないよう、上へ流せるようにする */}
            <View style={{ height: 120 }} />
          </>
        )}
      </ScrollView>
      <データの書き出し窓 見える={書き出しの窓} 閉じる={() => 書き出しの窓を出す(false)} />
      <Modal
        aria-label="アカウントを削除する"
        visible={削除の窓}
        transparent
        animationType="fade"
        onRequestClose={() => !削除の段階 && 削除の窓を開く(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => !削除の段階 && 削除の窓を開く(false)}
          />
          {/* 説明が長いので流せるようにする。横向きのスマホでは「キャンセル」に届かなかった（2026-09-26） */}
          <View style={[styles.modalContent, { maxHeight: '90%', padding: 0 }]}>
            <ScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ padding: 20, alignItems: 'center' }}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={[styles.modalTitle, { color: 基本色.赤 }]}>アカウントを削除する</Text>
              <Text style={[styles.modalMessage, { textAlign: 'left' }]}>
                {`団体「${activeGroupName || activeGroupId || ''}」のアカウントを削除します。\n\n` +
                  '・記録・部員・卒業生・ゴミ箱・設定がすべて消え、団体IDでログインできなくなります。\n' +
                  '・部員も、この団体には入れなくなります。\n' +
                  '・削除後30日間は復旧のために運営者が保管し、その後に消去します。この画面から戻すことはできません。\n' +
                  '・必要な記録は、先に「データをExcel形式で書き出し」で書き出してください。\n\n' +
                  '続けるには団体パスワードを入力してください。'}
              </Text>
              <View
                style={[
                  styles.filterInput,
                  {
                    width: '100%',
                    marginBottom: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                  },
                ]}
              >
                <TextInput
                  aria-label="団体パスワード"
                  autoComplete="current-password"
                  style={{ flex: 1, height: 48, fontSize: 16 }}
                  placeholder="団体パスワード"
                  secureTextEntry={!showPw}
                  value={削除の合言葉}
                  onChangeText={削除の合言葉を設定}
                  editable={!削除の段階}
                />
                <Pressable
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="パスワードの表示を切り替える"
                  aria-label="パスワードの表示を切り替える"
                  onPress={() => setShowPw(!showPw)}
                  style={{ padding: 4 }}
                >
                  <Icons.Ionicons name={showPw ? 'eye-off' : 'eye'} size={20} color={基本色.灰} />
                </Pressable>
              </View>
              {!!削除の失敗 && (
                <Text style={{ color: 基本色.赤, fontSize: 13, marginBottom: 10 }}>{削除の失敗}</Text>
              )}
              {!!削除の段階 && (
                <Text style={{ color: 基本色.灰, fontSize: 13, marginBottom: 10 }}>{`${削除の段階}…`}</Text>
              )}
              <View style={styles.modalButtonsRow}>
                <Pressable
                  style={({ hovered }) => [
                    styles.modalBtn,
                    { backgroundColor: 基本色.地, flex: 1, marginRight: 5 },
                    hovered && { backgroundColor: 基本色.地_濃い },
                    IS_WEB && { cursor: 'pointer' },
                  ]}
                  onPress={() => 削除の窓を開く(false)}
                  disabled={!!削除の段階}
                >
                  <Text style={[styles.modalBtnText, { color: 基本色.青 }]}>キャンセル</Text>
                </Pressable>
                <Pressable
                  style={({ hovered }) => [
                    styles.modalBtn,
                    { backgroundColor: 基本色.赤, flex: 1, marginLeft: 5 },
                    hovered && { backgroundColor: 基本色.赤_D700 },
                    (!!削除の段階 || !削除の合言葉) && { opacity: 0.5 },
                    IS_WEB && { cursor: 'pointer' },
                  ]}
                  onPress={一度だけ('削除', async () => {
                    if (!削除の合言葉 || 削除の段階) return;
                    削除の失敗を設定('');
                    削除の段階を設定('本人確認');
                    const 結果 = await 団体を消す(削除の合言葉, (文) => 削除の段階を設定(文));
                    if (!結果.ok) {
                      削除の段階を設定('');
                      削除の失敗を設定(結果.訳 || '削除に失敗しました');
                      return;
                    }
                    削除の窓を開く(false);
                    削除の段階を設定('');
                    const 団体の控えの鍵 = require('./unsentStash').控えの鍵(
                      useScoreStore.getState().publicGroupId,
                      useScoreStore.getState().activeGroupId,
                      useScoreStore.getState().activeRole
                    );
                    try {
                      await FirebaseAuth.signOut(auth);
                    } catch {
                      // 口座はもう無いので、ここで失敗しても構わない
                    }
                    setAuth(null, null, null, null);
                    // 消した団体の送れていない記録は、もう送り先が無いので控えに残さない
                    useScoreStore.getState().未送信の控えを捨てる(団体の控えの鍵);
                    Alert.alert(
                      '削除しました',
                      '団体アカウントを削除しました。ご利用ありがとうございました。'
                    );
                  })}
                  disabled={!!削除の段階 || !削除の合言葉}
                >
                  <Text style={[styles.modalBtnText, { color: 基本色.白 }]}>
                    {削除の段階 ? '削除中…' : '削除する'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <YakuModal 見える={役の窓 && 役を決められる} 閉じる={() => 役の窓を出す(false)} />
      {/* 管理者の合言葉（2026-11-14。中継で照合し、合えば決まりの「管理者」の印。src/KanriAikotobaModal.js） */}
      <KanriAikotobaModal
        見える={管理者の合言葉の窓 !== false}
        何={管理者の合言葉の窓 === '変える' ? '変える' : '入る'}
        団体={activeGroupId}
        閉じる={() => 管理者の合言葉の窓を出す(false)}
        ログインのパスワードを確かめる={verifyGroupPassword}
        // 運営の役の個人ログイン（2026-11-19）。合言葉で入るだけ（作る・忘れたときは団体のアカウント）
        個人={activeRole === 'member'}
        入れた={(期限) => {
          setAdminMode(true, 期限);
          管理者の合言葉の窓を出す(false);
        }}
      />
      <Modal
        aria-label="ログアウト"
        visible={ログアウトの窓}
        transparent
        animationType="fade"
        onRequestClose={() => ログアウトの窓を出す(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => ログアウトの窓を出す(false)}
          />
          <流せる窓 style={styles.modalContent}>
            <Text style={styles.modalTitle}>ログアウト</Text>
            <Text style={styles.modalMessage}>
              {ログアウトの文言(ログアウトの段階, 残った未送信, ログアウトで消える盤面)}
            </Text>
            <View style={styles.modalButtonsRow}>
              <Pressable
                style={({ hovered }) => [
                  styles.modalBtn,
                  { backgroundColor: 基本色.地, flex: 1, marginRight: 5 },
                  hovered && { backgroundColor: 基本色.地_濃い },
                  IS_WEB && { cursor: 'pointer' },
                  ログアウトのボタンを止める(ログアウトの段階) && { opacity: 0.4 },
                ]}
                disabled={ログアウトのボタンを止める(ログアウトの段階)}
                onPress={() => ログアウトの窓を出す(false)}
              >
                <Text style={[styles.modalBtnText, { color: 基本色.青 }]}>キャンセル</Text>
              </Pressable>
              <Pressable
                style={({ hovered }) => [
                  styles.modalBtn,
                  { backgroundColor: 基本色.赤, flex: 1, marginLeft: 5 },
                  hovered && { backgroundColor: 基本色.赤_D630 },
                  IS_WEB && { cursor: 'pointer' },
                  ログアウトのボタンを止める(ログアウトの段階) && { opacity: 0.4 },
                ]}
                disabled={ログアウトのボタンを止める(ログアウトの段階)}
                onPress={一度だけ('ログアウト', async () => {
                  // 未送信があるうちは、まず送信を試す。送れなかったぶんは捨てずに端末へ残す
                  //（setAuth(null) が団体ごとの控えへ移す。src/unsentStash.js）
                  if (先に送信すべきか(ログアウトの段階, 残った未送信)) {
                    ログアウトの段階を設定('送信中');
                    let 残り = 残った未送信;
                    try {
                      残り = await useScoreStore.getState().flushUnsyncedForLogout();
                    } catch {
                      残り = useScoreStore.getState().countUnsynced();
                    }
                    残った未送信を設定(残り);
                    ログアウトの段階を設定(残り > 0 ? '失敗' : '送信済み');
                    await new Promise((解く) => setTimeout(解く, 残り > 0 ? 2500 : 900));
                  }
                  ログアウトの窓を出す(false);
                  try {
                    // 部員は証と匿名の口座も消す（scripts/prune-anonymous-users.mjs）。電波が無くても
                    // 待ちきらずに出る（前は証の削除が返らず、押しても何も起きなかった。src/groupLogin.js）
                    // 先に見張りを止める（証を消したあとに断られて「ログインし直してください」が一瞬出ていた）
                    useScoreStore.getState().出る支度をする(true);
                    // 管理者モードのまま出るときは、中継の「管理者」の印も消す（印は口座ごとなので、残すと同じ団体の
                    // アカウントで入っているほかの端末にも 12 時間効いたままになる。11/19 の見直し）。届かなくても待ちきらない
                    if (isAdminMode)
                      await Promise.race([
                        require('./kanriAikotoba')
                          .管理者から出る(activeGroupId)
                          .catch(() => {}),
                        new Promise((解く) => setTimeout(解く, 3000)),
                      ]);
                    await 団体から出る({ Firestore, FirebaseAuth, db, auth }, activeRole);
                  } catch (誤り) {
                    console.error('Logout error:', 誤り);
                  }
                  setAuth(null, null, null, null);
                })}
              >
                <Text style={[styles.modalBtnText, { color: 基本色.白 }]}>
                  {ログアウトのボタン名(ログアウトの段階)}
                </Text>
              </Pressable>
            </View>
          </流せる窓>
        </View>
      </Modal>
      <使い方の選び窓 見える={使い方の窓} 閉じる={() => 使い方の窓を出す(false)} />
      <Modal
        aria-label="外観"
        visible={外観の窓}
        transparent
        animationType="fade"
        onRequestClose={() => 外観の窓を出す(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => 外観の窓を出す(false)}
          />
          <流せる窓 style={styles.modalContent} testID="外観の窓">
            <Text style={styles.modalTitle}>外観</Text>
            <View
              style={{ alignSelf: 'stretch', marginBottom: 12 }}
              accessibilityRole="radiogroup"
              aria-label="外観"
            >
              {['light', 'dark', 'system'].map((値) => (
                <Pressable
                  key={値}
                  accessibilityRole="radio"
                  aria-checked={themeMode === 値}
                  onPress={() => {
                    setThemeModeFn(値);
                    外観の窓を出す(false);
                  }}
                  style={({ hovered }) => [
                    {
                      height: 44,
                      borderRadius: 8,
                      marginBottom: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: themeMode === 値 ? 基本色.青 : 基本色.地,
                    },
                    hovered && themeMode !== 値 && { backgroundColor: 基本色.地_濃い },
                    IS_WEB && { cursor: 'pointer' },
                  ]}
                >
                  <Text style={{ fontSize: 15, color: themeMode === 値 ? 基本色.白 : 基本色.文字 }}>
                    {外観の名たち[値]}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={({ hovered }) => [
                styles.modalBtn,
                { backgroundColor: 基本色.地, width: '100%' },
                hovered && { backgroundColor: 基本色.地_濃い },
                IS_WEB && { cursor: 'pointer' },
              ]}
              onPress={() => 外観の窓を出す(false)}
            >
              <Text style={[styles.modalBtnText, { color: 基本色.青 }]}>閉じる</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      <Modal
        aria-label="運用ガイド"
        visible={ガイドの窓}
        transparent
        animationType="fade"
        onRequestClose={() => ガイドの窓を出す(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => ガイドの窓を出す(false)}
          />
          <流せる窓 style={styles.modalContent}>
            <Text style={styles.modalTitle}>運用ガイド</Text>
            <View
              style={{
                width: '100%',
                marginBottom: 20,
                backgroundColor: 基本色.黄の地_3,
                padding: 16,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: 基本色.黄_明るい,
                marginTop: 8,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                <Icons.Ionicons name="alert-circle" size={18} color={基本色.橙} />
                <Text style={{ fontSize: 14, fontWeight: 'bold', color: 基本色.橙_文字, marginLeft: 6 }}>
                  セキュリティとログイン
                </Text>
              </View>
              <Text style={{ fontSize: 13, color: 基本色.墨_66, lineHeight: 20 }}>
                ・「団体ID」はメンバーログインに必要です。メンバー全員に共有してください。{'\n'}
                ・「パスワード」は管理者のみが知るものとして厳重に保管してください。{'\n'}
                ・登録メールアドレスは、ログイン画面の「メールアドレスを忘れた」から変えられます。新しいアドレスに届く確認のメールのリンクを開くと切り替わります。
              </Text>
            </View>
            <Pressable
              style={({ hovered }) => [
                styles.modalBtn,
                { backgroundColor: 基本色.地, width: '100%' },
                hovered && { backgroundColor: 基本色.地_濃い },
                IS_WEB && { cursor: 'pointer' },
              ]}
              onPress={() => ガイドの窓を出す(false)}
            >
              <Text style={[styles.modalBtnText, { color: 基本色.青 }]}>閉じる</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      <Modal
        aria-label="団体の種類"
        visible={種類の窓}
        transparent
        animationType="fade"
        onRequestClose={() => 種類の窓を出す(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => 種類の窓を出す(false)}
          />
          <流せる窓 style={styles.modalContent} testID="種類の窓">
            <Text style={styles.modalTitle}>団体の種類</Text>
            <Text style={{ fontSize: 13, color: 基本色.灰, marginBottom: 12, alignSelf: 'stretch' }}>
              選べる学年と、卒業する学年が変わります
            </Text>
            <View style={{ alignSelf: 'stretch', marginBottom: 16 }}>
              <団体の種類を選ぶ 選んだ={groupType} 選ぶ={種類を選んだ} />
            </View>
            <Pressable
              style={({ hovered }) => [
                styles.modalBtn,
                { backgroundColor: 基本色.地, width: '100%' },
                hovered && { backgroundColor: 基本色.地_濃い },
                IS_WEB && { cursor: 'pointer' },
              ]}
              onPress={() => 種類の窓を出す(false)}
            >
              <Text style={[styles.modalBtnText, { color: 基本色.青 }]}>閉じる</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      <Modal
        aria-label="年度の始まり"
        visible={月の窓}
        transparent
        animationType="fade"
        onRequestClose={() => 月の窓を出す(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => 月の窓を出す(false)}
          />
          <流せる窓 style={styles.modalContent} testID="月の窓">
            <Text style={styles.modalTitle}>年度の始まり</Text>
            <Text style={{ fontSize: 13, color: 基本色.灰, marginBottom: 12, alignSelf: 'stretch' }}>
              選んだ月の 1 日に進級の画面が出て、そこから 1
              年を「年度」として数えます。過去の記録は消えず、区切り方だけが変わります
            </Text>
            <View
              style={{ flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'stretch', marginBottom: 16 }}
              accessibilityRole="radiogroup"
              aria-label="年度の始まりの月"
            >
              {Array.from({ length: 12 }, (_, 番) => 番 + 1).map((月) => (
                <View key={月} style={{ width: '25%', padding: 4 }}>
                  <Pressable
                    accessibilityRole="radio"
                    aria-checked={yearStartMonth === 月}
                    onPress={() => {
                      setYearStartMonth(月);
                      月の窓を出す(false);
                    }}
                    style={({ hovered }) => [
                      {
                        height: 40,
                        borderRadius: 8,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: yearStartMonth === 月 ? 基本色.青 : 基本色.地,
                      },
                      hovered && yearStartMonth !== 月 && { backgroundColor: 基本色.地_濃い },
                      IS_WEB && { cursor: 'pointer' },
                    ]}
                  >
                    <Text
                      style={{ fontSize: 15, color: yearStartMonth === 月 ? 基本色.白 : 基本色.文字 }}
                    >{`${月}月`}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <Pressable
              style={({ hovered }) => [
                styles.modalBtn,
                { backgroundColor: 基本色.地, width: '100%' },
                hovered && { backgroundColor: 基本色.地_濃い },
                IS_WEB && { cursor: 'pointer' },
              ]}
              onPress={() => 月の窓を出す(false)}
            >
              <Text style={[styles.modalBtnText, { color: 基本色.青 }]}>閉じる</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      <問い合わせの窓 見える={inquiryVisible} 閉じる={() => setInquiryVisible(false)} />
    </ReactNativeSafeAreaContext.SafeAreaView>
  );
};
Object.defineProperty(exports, '__esModule', { value: true });
exports.SettingsScreen = SettingsScreen;
