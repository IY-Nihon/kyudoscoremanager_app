'use strict';

const { 色 } = require('./iro.js');
const { 画面に出せる文 } = require('./ayamariNoBun');
const React = require('react');
// 招待リンクの欄（メンバーの編集。src/InviteModal.js）
const { 招待リンクの欄 } = require('./InviteModal');
const {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  SafeAreaView,
  ScrollView,
  Modal,
  Alert,
  Pressable,
} = require('./rn');
const { 誤りの結び付け } = require('./yomiage');
const { IS_WEB, SAFE_TOP_PADDING, WEB_TOP_PADDING } = require('./IS_WEB');
const { useScoreStore } = require('./useScoreStore');
const 役の決まり = require('./yaku');
const { 役を選ぶ欄 } = require('./YakuModal');
const 学 = require('./gakunen');
const { 数字だけ, 弓力を整える } = require('./totonoeru');
const { 検索に当たる } = require('./kensaku');
const { use団体の決まり } = require('./useGakunen');
const 区 = require('./kubun');
const { メンバーの変えた項目 } = require('./kawattaKoumoku');
const { use引いて更新 } = require('./hikiOroshi');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
const 案内 = require('./TutorialGuide');
const { 押しやすく } = require('./oshiyasuku');
const Icons = require('./ionicons-only');
const { getShadowStyle } = require('./shadowStyle');
const { CustomCalendarModal } = require('./CustomCalendarModal');
const { はじめの名簿, use部員がまだ } = require('./MeiboHajime');
// 端末の日付で「YYYY-MM-DD」。toISOString は世界標準時なので、日本では朝 9 時より前だと前の日になる
const { 日付の文字 } = require('./attendanceRules');
const { useAIの下の余白 } = require('./aiNoKado');
const { use横長 } = require('./yokonaga');
/**
 * メンバーの編集の本文の入れ物。窓のときだけ流す。
 *
 * 窓は流す仕組みを持っておらず、招待リンクの欄（2026-09-24）が加わって画面より長く
 * なると、下の「保存する」「メンバーを削除」に届かなかった（2026-09-26 に使う人から
 * 「メンバーの詳細のスクロールができない」）。画面として出すとき（個人ログインの
 * 「自分の情報」）は外側の ScrollView が流すので、入れ子にしない（指の動きを取り合う）。
 * 画面の部品の中で作ると描くたびに別物になり、名前の欄の字の入力が途切れるので、ここに置く
 */
function 本文の入れ物({ 流す, children }) {
  if (!流す) return <View style={{ padding: 20 }}>{children}</View>;
  return (
    <ScrollView
      style={{ flexGrow: 0, flexShrink: 1 }}
      contentContainerStyle={{ padding: 20 }}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}
/** その人の直しと、記録に写す名前が雲に届くまで待つ（届けば true、15 秒で届かなければ false） */
const 名簿の直しが届くまで待つ = (部員ID) =>
  new Promise((解く) => {
    const 届いたか = () => {
      const { members, 名前の送り残し, activeGroupId } = useScoreStore.getState();
      const 人 = (members || []).find((一人) => 一人 && 一人.id === 部員ID);
      return (
        !!人 &&
        人.syncStatus !== '未同期' &&
        !(名前の送り残し || []).some((先) => 先 && 先.団体 === activeGroupId && 先.部員ID === 部員ID)
      );
    };
    if (届いたか()) return 解く(true);
    let 止める = () => {};
    const 終える = (答え) => {
      clearTimeout(時計);
      止める();
      解く(答え);
    };
    const 時計 = setTimeout(() => 終える(false), 15_000);
    止める = useScoreStore.subscribe(() => 届いたか() && 終える(true));
  });

const MemberScreen = () => {
  // 上から引っ張って更新（src/hikiOroshi.js）。雲から取り直す
  const 引く = use引いて更新(() => useScoreStore.getState().雲から取り直す());
  // いちばん下の人が AI のボタンに隠れないよう、一覧の下を空ける（ボタンが下にあるときだけ）
  const 下の余白 = useAIの下の余白();
  const 横長 = use横長();
  const {
    members = [],
    addMember,
    updateMember,
    deleteMember,
    activeGroupId,
    publicGroupId,
    activeRole,
    myMemberId,
    個人IDの表 = {},
    自分の個人ID,
  } = useストアの一部([
    '個人IDの表',
    '自分の個人ID',
    'members',
    'addMember',
    'updateMember',
    'deleteMember',
    'activeGroupId',
    'publicGroupId',
    'activeRole',
    'myMemberId',
  ]);
  // メンバーを管理できるか（団体の口座と、役に「メンバー」のある個人ログイン。src/yaku.js・2026-11-19）。
  // 管理できない個人ログインは、前のとおり自分の情報と弓具だけ
  const 管理できる = useScoreStore((状態) => 役の決まり.できるか(状態, 'メンバーを管理する'));
  const 個人IDを見られる = useScoreStore((状態) => 役の決まり.できるか(状態, '個人IDを見る'));
  const 招待を作れる = useScoreStore((状態) => 役の決まり.できるか(状態, '招待リンクを作る'));
  const 役を決められる = useScoreStore((状態) => 役の決まり.できるか(状態, '役を決める'));
  const 部員がまだ = use部員がまだ();
  // 使い方の案内が指す先
  const 案内の部員追加 = 案内.useTutorialTarget('メンバー.追加');
  const [検索の文, 検索の文を置く] = React.useState('');
  const [編集の窓, 編集の窓を出す] = React.useState(false);
  // 名前が空のまま保存を押したら、欄の下に出す（2026-11-26 U5。前は「お知らせ」の帯）。窓を開き直したら消す
  const [名前の誤り, 名前の誤りを置く] = React.useState(null);
  React.useEffect(() => {
    if (編集の窓) 名前の誤りを置く(null);
  }, [編集の窓]);
  const [編集中の部員, 編集中の部員を置く] = React.useState(null);
  const [名前の下書き, 名前の下書きを置く] = React.useState('');
  const [性別の下書き, 性別の下書きを置く] = React.useState('未設定');
  const [学年の下書き, 学年の下書きを置く] = React.useState('1');
  const [期の下書き, 期の下書きを置く] = React.useState('');
  // 在籍・卒業・退部（src/gakunen.js の 在籍）
  const [在籍の下書き, 在籍の下書きを置く] = React.useState('在籍');
  const 今の一年生の期 = useScoreStore((状態) => 状態.currentFreshmanTerm);
  // 団体の種類で、選べる学年・呼び方が変わる。学年の無い団体（社会人の会・道場）は学年と期の代わりに入会した年
  const 決まり = use団体の決まり();
  const 呼 = 決まり.呼び方;
  // 期を使わない団体・学年の無い団体では、期をどこにも出さない
  const 期を使う = useScoreStore((状態) => 状態.useTerm) && !決まり.学年なし;
  // 区分（設定で作る。src/kubun.js）。付けた区分と入会した年の下書き
  const 区分たち = useScoreStore((状態) => 状態.divisions) || [];
  const [区分の下書き, 区分の下書きを置く] = React.useState([]);
  const [入会年の下書き, 入会年の下書きを置く] = React.useState('');
  // 役の下書き（'' は触っていない）。「保存する」で、ほかの欄と一緒に保存する
  const [役の下書き, 役の下書きを置く] = React.useState('');
  const 開いたときの下書き = React.useRef('');
  // 一覧のまとめ方（学校の部で区分があるとき切り替える。学年の無い団体は区分ごと）
  const [まとめ方, まとめ方を置く] = React.useState('学年');
  // 団体ログインの一覧だけで使う（個人ログインは自分の画面を出す）
  const 区分で並べる = 区分たち.length > 0 && (決まり.学年なし || まとめ方 === '区分');
  // 学年の札（在籍の学年とその他）。5 つまでは 1 段、それより多い（高専・6 年制）と 2 段に均等に割る
  const 学年の札 = [...決まり.在籍の学年.map(String), '0'];
  const 札の列の数 = 学年の札.length <= 5 ? 学年の札.length : Math.ceil(学年の札.length / 2);
  const [弓具の窓, 弓具の窓を出す] = React.useState(false);
  // 弓具を変えた日。端末の日付で出す（世界標準時だと、朝 9 時より前は前の日になる）
  // 選んでいなければ今日。前は画面を初めて出した日のままで、アプリを開いたまま日をまたぐと昔の日付が付いた（12/31）
  const [選んだ弓具の日付, 弓具の日付を置く] = React.useState('');
  const 弓具の日付 = 選んだ弓具の日付 || 日付の文字(new Date());
  const [弓具の覚え書き, 弓具の覚え書きを置く] = React.useState('');
  const [弓力の下書き, 弓力の下書きを置く] = React.useState('');
  const { addEquipment, deleteEquipment } = useストアの一部(['addEquipment', 'deleteEquipment']);
  const [isAlumniExpanded, setIsAlumniExpanded] = React.useState(false);
  // 検索で卒業・退部した人だけが当たったら、欄を開いて見せる（閉じたままだと、居ないように見えた。2027-01-01 本人）。
  // 閉じたときは、その検索の文のあいだだけ閉じておく
  const [閉じた検索, 閉じた検索を置く] = React.useState('');
  const [calVis, setCalVis] = React.useState(false);
  // 個人ログインでは自分だけを出す。他人は開けない作りなので、並べても
  // 押せない行が続くだけだった。人数の多い団体ほど自分を探しにくい。
  // 弓具を登録しに来る人にとって、この画面に用があるのは自分の行だけ
  const 見せる名簿 = React.useMemo(
    () =>
      !管理できる ? (members || []).filter((部員1人) => 部員1人 && 部員1人.id === myMemberId) : members || [],
    [管理できる, members, myMemberId]
  );
  // 並べ替えは名簿か決まりが変わったときだけ。検索や窓の欄に 1 字打つたびに全員を並べ直していた（2027-01-02 本人「直して」）
  const 並べた名簿 = React.useMemo(() => {
    const 居る = 見せる名簿.filter((部員) => 部員 && 部員.name);
    return {
      現役: 居る.filter((部員) => 学.現役か(部員)).sort(学.名簿の順に比べる),
      卒業: 居る
        .filter((部員) => 学.卒業生か(部員))
        .sort((甲, 乙) => (乙.termKi || 0) - (甲.termKi || 0) || 学.性別と名前で比べる(甲, 乙)),
      退部: 居る
        .filter((部員) => 学.退部した人か(部員))
        .sort((甲, 乙) => (甲.name || '').localeCompare(乙.name || '', 'ja')),
    };
  }, [見せる名簿, 決まり]);
  const 当たる人 = (人たち) => 人たち.filter((部員) => 検索に当たる(部員.name, 検索の文));
  const activeMembers = 当たる人(並べた名簿.現役);
  const 卒業だけ当たる = !!検索の文.trim() && activeMembers.length === 0;
  const 卒業を開く = 卒業だけ当たる ? 閉じた検索 !== 検索の文 : isAlumniExpanded;
  const graduateMembers = 当たる人(並べた名簿.卒業);
  // 卒業生は期ごと（期を使わない団体は卒業した年度ごと）にまとめる
  const 卒業の組の名 = (部員) =>
    期を使う && 部員.termKi ? `${部員.termKi}期` : 部員.leftYear ? `${部員.leftYear}年度` : '不明';
  const graduateGroups = graduateMembers.reduce((groups, member) => {
    const 名 = 卒業の組の名(member);
    if (!groups[名]) groups[名] = [];
    groups[名].push(member);
    return groups;
  }, {});
  const 退部した人たち = 当たる人(並べた名簿.退部);
  const 編集を開く口 = React.useRef(null);
  const 札を押した = React.useCallback((部員) => 編集を開く口.current(部員), []);
  const renderMemberCard = (部員, _番, _全部, 形) => (
    <部員の札
      key={typeof 部員.id === 'string' ? 部員.id : `member-${部員.name}`}
      部員={部員}
      説明={学.人の説明(部員, 決まり, { 期を使う, 区分たち })}
      形={形}
      // 個人ログインの一覧は自分だけ（見せる名簿）なので、誰の行でも開いてよい
      押した={札を押した}
    />
  );
  // 個人ログインでは、自分の編集をはじめから開いておく。
  // 一覧に自分1人しか出ないので、そこを押させる一手間に意味がない。
  // 名簿は雲から遅れて届くので、届いたところで一度だけ開く
  const 自分を開いた = React.useRef(false);
  React.useEffect(() => {
    if (管理できる || 自分を開いた.current) return;
    const 自分 = (members || []).find((部員1人) => 部員1人 && 部員1人.id === myMemberId);
    if (!自分) return;
    自分を開いた.current = true;
    編集を開く(自分);
  }, [管理できる, members, myMemberId]);
  /** 下書きを比べる形にする（区分は付けた順によらない） */
  const 比べる下書き = (欄) => JSON.stringify({ ...欄, 区分: [...欄.区分].sort() });
  const 編集を開く = (部員) => {
    // 弓具の書きかけは、別の人に持ち越さない（前は残り、気づかずに押すと別の人の弓具になった。12/31）
    if (!編集中の部員 || 編集中の部員.id !== 部員.id) {
      弓具の日付を置く('');
      弓具の覚え書きを置く('');
      弓力の下書きを置く('');
    }
    編集中の部員を置く(部員);
    const 欄 = {
      名前: 部員.name,
      性別: 部員.gender,
      学年: String(学.学年の値(部員, 決まり)),
      在籍: 学.在籍の状態(部員, 決まり),
      区分: 区.付けられる区分(部員.divisionIds, 区分たち),
      入会年: 部員.joinedYear ? String(部員.joinedYear) : '',
      期: 部員.termKi?.toString() || '',
    };
    if (!部員.termKi && 期を使う && 今の一年生の期) {
      const 学年 = 学.学年の値(部員, 決まり);
      欄.期 = 学.期を付ける学年か(学年, 決まり) ? String(学.学年の期(今の一年生の期, 学年)) : '';
    }
    名前の下書きを置く(欄.名前);
    性別の下書きを置く(欄.性別);
    学年の下書きを置く(欄.学年);
    在籍の下書きを置く(欄.在籍);
    区分の下書きを置く(欄.区分);
    入会年の下書きを置く(欄.入会年);
    期の下書きを置く(欄.期);
    役の下書きを置く('');
    開いたときの下書き.current = 比べる下書き(欄);
    編集の窓を出す(true);
  };
  const 替える役 = () =>
    編集中の部員 &&
    役を決められる &&
    役の下書き &&
    役の下書き !== 役の決まり.役を引く(useScoreStore.getState().役の設定, 編集中の部員.id)
      ? 役の下書き
      : '';
  /** × と戻るで閉じるとき。直した分があるときだけ聞く（2027-01-02 本人。記録の情報を変える窓と同じ） */
  const 編集を閉じようとしたとき = () => {
    const 今 = 比べる下書き({
      名前: 名前の下書き,
      性別: 性別の下書き,
      学年: 学年の下書き,
      在籍: 在籍の下書き,
      区分: 区分の下書き,
      入会年: 入会年の下書き,
      期: 期の下書き,
    });
    if (!編集中の部員 || (今 === 開いたときの下書き.current && !替える役())) {
      編集の窓を出す(false);
      return;
    }
    Alert.alert('変えた内容を捨てますか？', '閉じると、変えた内容は保存されません。', [
      { text: '続ける', style: 'cancel' },
      { text: '捨てて閉じる', style: 'destructive', onPress: () => 編集の窓を出す(false) },
    ]);
  };
  編集を開く口.current = 編集を開く;
  /** 新しい人を 1 人足す窓を開く */
  const 新規登録を開く = () => {
    編集中の部員を置く(null);
    名前の下書きを置く('');
    性別の下書きを置く('未設定');
    学年の下書きを置く('1');
    在籍の下書きを置く('在籍');
    区分の下書きを置く([]);
    入会年の下書きを置く('');
    // 学年の無い団体は学年を持たない（その他）
    if (決まり.学年なし) 学年の下書きを置く('0');
    期の下書きを置く(期を使う && 今の一年生の期 ? String(今の一年生の期) : '');
    編集の窓を出す(true);
  };
  // 記録画面の「1人ずつ登録」から来た（src/MeiboHajime.js）
  const 一人ずつ登録を開く = useScoreStore((状態) => 状態.一人ずつ登録を開く);
  React.useEffect(() => {
    if (!一人ずつ登録を開く || !管理できる) return;
    useScoreStore.setState({ 一人ずつ登録を開く: false });
    新規登録を開く();
  }, [一人ずつ登録を開く, 管理できる]);
  // 運営の役の人を削除・卒業・退部にできるのは、団体アカウントと運営の役の人だけ（2026-12-03 本人。決まりも同じ）
  const 運営の人を外せない = (部員ID) => {
    if (役の決まり.名簿から外せるか(useScoreStore.getState(), 部員ID)) return false;
    Alert.alert(
      'できません',
      '運営の役の人を削除・卒業・退部にできるのは、団体アカウントと運営の役の人だけです。'
    );
    return true;
  };
  // 個人ID を 1 人だけ新しくする（2026-12-06 本人。文も本人が決めた）。前の ID で入っている端末は追い出す
  const [個人IDを替えている, 個人IDを替えているを置く] = React.useState(false);
  const 個人IDを新しくするか = (部員) => {
    if (!部員 || 個人IDを替えている) return;
    if (require('./otameshi').お試しでは断る()) return;
    Alert.alert(
      '確認',
      `${部員.name || ''}さんの個人IDを新しくしますか？前のIDではログインできなくなり、いま前のIDで入っている端末もログインし直しになります。`,
      [
        { text: 'キャンセル', style: 'cancel' },
        {
          text: '新しくする',
          onPress: async () => {
            個人IDを替えているを置く(true);
            try {
              const { 追い出した } = await useScoreStore.getState().一人の個人IDを新しくする(部員.id);
              Alert.alert(
                '',
                追い出した
                  ? '新しい個人IDにしました。本人に伝えてください。'
                  : '新しい個人IDにしました。本人に伝えてください。ただ、前のIDで入っている端末を止められませんでした。電波の良い場所で、もう一度「新しくする」を押してください。'
              );
            } catch (誤り) {
              Alert.alert(
                'できませんでした',
                画面に出せる文(誤り, '個人IDを新しくできませんでした。もう一度お試しください')
              );
            } finally {
              個人IDを替えているを置く(false);
            }
          },
        },
      ]
    );
  };
  const 削除を確かめる = (部員ID, 名前) => {
    if (運営の人を外せない(部員ID)) return;
    // 卒業・退部の人まで消さないように（消すと名簿から居なくなる。2027-01-02 本人）
    const 文 = `${名前} さんを削除しますか？\n\n${決まり.学年なし ? 呼.退部 : '卒業・退部'}した人は、削除せずに、編集の「在籍」で変えられます。`;
    const 消す = () => {
      deleteMember(部員ID);
      編集の窓を出す(false);
    };
    // ブラウザの確認窓は使わない。受け口（alertBridge）がアプリの中の窓へ流す
    Alert.alert('確認', 文, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除', style: 'destructive', onPress: 消す },
    ]);
  };
  /**
   * 弓具変更履歴の中身。窓の中にも、個人ログインの編集画面の中にも同じものを出す。
   *
   * 個人ログインでは一覧も窓も挟まず、自分の編集と履歴をそのまま出す（本人しか
   * 触れないので、隠す意味がない）。同じ見た目を2か所に書き写すと必ずずれるので、
   * ここ1つにして呼び分ける。
   *
   * @param {string} 部員id  誰の履歴か
   * @param {boolean} 閉じるを出す 窓として出すときだけ true（見出しと×を付ける）
   */
  const 弓具履歴の中身 = (部員id, 閉じるを出す) => {
    const 部員 = members.find((部員1人) => 部員1人.id === 部員id);
    return 部員 ? (
      <>
        {/* 見出しと×は、窓として出すときだけ。編集画面の中に並べるときは、 */
        /* すぐ上に「弓具管理」の見出しが在るので二重になる */}
        {閉じるを出す ? (
          <View style={styles.eqModalHeader}>
            <Text style={styles.modalTitle}>弓具変更履歴 ({部員.name})</Text>
            <TouchableOpacity
              aria-label="閉じる"
              onPress={() => {
                弓具の窓を出す(false);
                setCalVis(false);
              }}
            >
              <Icons.Ionicons name="close" size={24} color={色.灰} />
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={styles.eqForm}>
          <View style={styles.eqInputRow}>
            <TouchableOpacity
              style={[styles.eqInput, { flex: 1, minWidth: 0, justifyContent: 'center' }]}
              onPress={() => setCalVis(true)}
            >
              <Text style={{ fontSize: 15, color: 色.黒 }}>{弓具の日付}</Text>
            </TouchableOpacity>
            <View style={[styles.eqWeightInputWrapper, { flex: 1, minWidth: 0 }]}>
              <TextInput
                aria-label="弓力"
                style={styles.eqInputInside}
                placeholder="弓力"
                value={弓力の下書き}
                onChangeText={(文) => 弓力の下書きを置く(弓力を整える(文))}
                keyboardType="decimal-pad"
              />
              <Text style={styles.kgUnit}>kg</Text>
            </View>
          </View>
          <TextInput
            aria-label="弓具の記録の内容"
            style={[styles.eqInput, { height: 60 }]}
            placeholder="内容 (弦交換、弓の変更など)"
            value={弓具の覚え書き}
            onChangeText={弓具の覚え書きを置く}
            multiline
          />
          <TouchableOpacity
            style={styles.eqAddBtn}
            onPress={() => {
              const 弓力 = 弓力の下書き.replace(/\.$/, '');
              if (弓具の覚え書き.trim() || 弓力) {
                addEquipment(部員.id, {
                  date: new Date(弓具の日付 + 'T12:00:00').getTime() || Date.now(),
                  note: 弓具の覚え書き,
                  weight: 弓力,
                });
                弓具の覚え書きを置く('');
                弓力の下書きを置く('');
              } else Alert.alert('まだ足せません', '弓力か内容を入力してください');
            }}
          >
            <Text style={styles.eqAddBtnText}>履歴を追加</Text>
          </TouchableOpacity>
        </View>
        <FlatList // 画面として出すときは、外側の ScrollView が流す。
          // ここでも流すと入れ子になって、指の動きを取り合う
          scrollEnabled={!!閉じるを出す}
          data={[...(部員.equipments || [])].sort((甲, 乙) => 乙.date - 甲.date)}
          keyExtractor={(記録, index) => (typeof 記録.id === 'string' ? 記録.id : `eq-${index}-${記録.date}`)}
          contentContainerStyle={{ padding: 15 }}
          renderItem={({ item }) => (
            <View style={styles.eqItem}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <View style={styles.eqItemHeader}>
                  <Text style={styles.eqItemDate}>{new Date(item.date).toLocaleDateString('ja-JP')}</Text>
                  {item.weight && (
                    <View style={styles.eqWeightBadge}>
                      <Text style={styles.eqWeightText}>
                        {item.weight}
                        {' kg'}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={styles.eqItemNote}>{item.note}</Text>
              </View>
              <TouchableOpacity // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
                accessible
                accessibilityRole="button"
                accessibilityLabel="この弓具の記録を削除"
                aria-label="この弓具の記録を削除"
                // 消すと戻せないので、確かめてから（12/31 本人）
                onPress={() =>
                  Alert.alert(
                    'この弓具の記録を削除しますか？',
                    `${new Date(item.date).toLocaleDateString('ja-JP')}の記録が消えます。元には戻せません。`,
                    [
                      { text: 'キャンセル', style: 'cancel' },
                      {
                        text: '削除する',
                        style: 'destructive',
                        onPress: () => deleteEquipment(部員.id, item.id),
                      },
                    ]
                  )
                }
                style={{ padding: 4 }}
              >
                <Icons.Ionicons name="trash-outline" size={20} color={色.赤} />
              </TouchableOpacity>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.emptyText}>履歴がありません</Text>}
        />
      </>
    ) : null;
  };
  /**
   * メンバー編集の中身。団体ログインでは窓の中、個人ログインでは画面そのものに出す。
   *
   * 個人ログインでは一覧に自分しか出ないので、押して窓を開かせる一手間に意味がない。
   * 同じ見た目を2か所に書き写すと必ずずれるので、ここ1つにして呼び分ける。
   */
  // 見るだけの欄は、開いたときに写した値ではなく名簿から直に読む。
  // 写した値のままだと、団体側で名前や学年を直しても
  // 読み込み直すまで古いまま出る
  const いまの自分 = !管理できる
    ? (members || []).find((部員1人) => 部員1人 && 部員1人.id === myMemberId)
    : null;
  // 個人ID は逆引き表から読む（名簿の文書には置かない。src/storeMembers.js）。持ち主の端末は 個人IDの表、
  // 部員の端末は自分の所属の証から読んだ 自分の個人ID（ほかの人の ID は届かない）
  const 個人IDを引く = (部員1人) =>
    !部員1人
      ? ''
      : activeRole === 'member' && 部員1人.id === myMemberId
        ? 自分の個人ID || ''
        : 管理できる
          ? 個人IDの表[部員1人.id] || 部員1人.personalId || ''
          : '';
  React.useEffect(() => {
    if (activeRole === 'member' && !自分の個人ID) useScoreStore.getState().自分の個人IDを読む();
  }, [activeRole, 自分の個人ID]);
  // 運営の役の個人ログインが管理者モードのとき、ほかの人の個人IDを読む（読み直しても書かない。src/storeMembers.js）
  React.useEffect(() => {
    if (activeRole === 'member' && 個人IDを見られる) useScoreStore.getState().個人IDの表を読む();
  }, [activeRole, 個人IDを見られる]);
  const 編集の中身 = (窓として出す) => (
    <View // 窓のときは窓の見た目、画面のときは画面いっぱいに広げる。
      // 窓の枠のまま画面に置くと、右半分が空いたままになる
      style={窓として出す ? styles.modalContent : { flex: 1, width: '100%', backgroundColor: 色.白 }}
    >
      {/* 見出しと×は窓のときだけ。画面のときは上に「自分の情報」が在る */}
      {窓として出す ? (
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{編集中の部員 ? 'メンバー編集' : '新規登録'}</Text>
          <TouchableOpacity
            onPress={編集を閉じようとしたとき}
            style={[styles.closeBtn, 押しやすく]}
            accessibilityRole="button"
            aria-label="閉じる"
          >
            <Icons.Ionicons name="close" size={24} color={色.灰} />
          </TouchableOpacity>
        </View>
      ) : null}
      <本文の入れ物 流す={窓として出す}>
        {/* 個人ログインでは名前も変えられない。名簿は団体で管理する */
        /* ものなので、本人が動かすと記録の名寄せまでずれる */}
        {窓として出す ? (
          <>
            {/* 新しく足すときだけ。何人もいるなら、名簿の貼り付けへ（2026-12-29 本人。前は「AIアシスタントに送ると、 */
            /* まとめて登録できます」の文だけだった。11/8 本人） */}
            {!編集中の部員 && 管理できる ? (
              <Pressable
                accessibilityRole="button"
                testID="名簿を貼り付けてまとめて登録"
                onPress={() => {
                  編集の窓を出す(false);
                  useScoreStore.setState({ 名簿の窓: true });
                }}
                style={({ hovered }) => [styles.まとめて登録, hovered && { backgroundColor: 色.地_濃い }]}
              >
                <Icons.Ionicons name="people-outline" size={18} color={色.青} />
                <Text style={styles.まとめて登録の字}>名簿からまとめて登録</Text>
              </Pressable>
            ) : null}
            <Text style={styles.label}>名前</Text>
            <TextInput
              aria-label="名前"
              aria-required
              {...誤りの結び付け('ayamari-namae', 名前の誤り)}
              style={[styles.input, 名前の誤り ? styles.名前の誤りの枠 : null]}
              value={名前の下書き}
              onChangeText={(字) => {
                名前の下書きを置く(字);
                if (名前の誤り) 名前の誤りを置く(null);
              }}
              placeholder="例: 山田 太郎"
            />
            {名前の誤り ? (
              <Text
                style={styles.名前の誤り}
                nativeID="ayamari-namae"
                testID="入力の誤り-名前"
                accessibilityLiveRegion="polite"
              >
                {名前の誤り}
              </Text>
            ) : null}
            <Text style={styles.inputHelperText}>姓名の間にスペースを入力してください</Text>
            {編集中の部員 && 個人IDを引く(編集中の部員) ? (
              <>
                <Text style={styles.label}>個人ID (自動採番)</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[styles.input, { flex: 1, justifyContent: 'center', opacity: 0.6 }]}>
                    <Text style={{ fontSize: 16 }} testID="編集中の個人ID">
                      {個人IDを見られる || 編集中の部員.id === myMemberId
                        ? 個人IDを引く(編集中の部員)
                        : '******** (管理者のみ表示)'}
                    </Text>
                  </View>
                  {/* 1 人ずつ新しくする（2026-12-06 本人）。ID を見られる人（管理者モード）だけ。個人ログインの本人の編集には出さない */}
                  {個人IDを見られる && !(activeRole === 'member' && 編集中の部員.id === myMemberId) ? (
                    <Pressable
                      testID="個人IDを新しくする"
                      accessibilityRole="button"
                      disabled={個人IDを替えている}
                      onPress={() => 個人IDを新しくするか(編集中の部員)}
                      style={({ hovered }) => [
                        {
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          borderRadius: 8,
                          backgroundColor: 色.地_濃い,
                          opacity: 個人IDを替えている ? 0.5 : 1,
                        },
                        hovered && { opacity: 0.8 },
                        IS_WEB && { cursor: 'pointer' },
                      ]}
                    >
                      <Text style={{ fontSize: 14, color: 色.青, fontWeight: 'bold' }}>
                        {個人IDを替えている ? '新しくしています…' : '新しくする'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            ) : null}
            {/* 招待リンク（団体の持ち主が管理者モードのときだけ）。合言葉は逆引き表に置き、 */
            /* メンバーには一覧させない（src/memberInvite.js） */}
            {編集中の部員 && 招待を作れる && <招待リンクの欄 団体={activeGroupId} 部員={編集中の部員} />}
            {/* 役（2026-11-19）。「保存する」で保存する（src/YakuModal.js） */}
            {編集中の部員 && 役を決められる && (
              <役を選ぶ欄 部員id={編集中の部員.id} 下書き={役の下書き} 下書きを置く={役の下書きを置く} />
            )}
          </>
        ) : null}
        {/* 性別・学年・期は団体で管理する項目。個人ログインでは */
        /* 見るだけにする。本人が動かすと名簿と食い違い、進級や */
        /* 卒業の扱いまでずれる */}
        {窓として出す ? (
          <>
            <Text style={styles.label}>性別</Text>
            <View style={styles.genderRow}>
              {['男子', '女子', '未設定'].map((性別) => (
                <Pressable
                  aria-pressed={性別の下書き === 性別}
                  key={性別}
                  style={({ hovered }) => [
                    styles.genderBtn,
                    性別の下書き === 性別 && styles.genderBtnActive,
                    hovered && 性別の下書き !== 性別 && { backgroundColor: 色.地_濃い },
                  ]}
                  onPress={() => 性別の下書きを置く(性別)}
                >
                  <Text style={[styles.genderBtnText, 性別の下書き === 性別 && styles.genderBtnTextActive]}>
                    {学.性別の名前(性別, 決まり)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {決まり.学年なし ? (
              <>
                <Text style={styles.label}>入会した年</Text>
                <TextInput
                  aria-label="入会した年"
                  style={styles.input}
                  value={入会年の下書き}
                  onChangeText={(文) => 入会年の下書きを置く(数字だけ(文, 4))}
                  placeholder={`例: ${new Date().getFullYear()}`}
                  keyboardType="number-pad"
                />
              </>
            ) : (
              <>
                <Text style={styles.label}>学年</Text>
                <View style={styles.札の列} accessibilityRole="radiogroup" aria-label="学年">
                  {学年の札.map((値) => {
                    const 選んだ = 学年の下書き === 値;
                    return (
                      <View key={値} style={[styles.札の枠, { width: `${100 / 札の列の数}%` }]}>
                        <Pressable
                          accessibilityRole="radio"
                          aria-checked={選んだ}
                          style={({ hovered }) => [
                            styles.札,
                            選んだ && styles.genderBtnActive,
                            hovered && !選んだ && { backgroundColor: 色.地_濃い },
                          ]}
                          onPress={() => {
                            学年の下書きを置く(値);
                            // 期を使う団体では、学年に合わせて期も入れ直す（その他は空）
                            if (期を使う && 今の一年生の期)
                              期の下書きを置く(
                                学.期を付ける学年か(値, 決まり) ? String(学.学年の期(今の一年生の期, 値)) : ''
                              );
                          }}
                        >
                          <Text style={[styles.genderBtnText, 選んだ && styles.genderBtnTextActive]}>
                            {学.学年だけの名前(値, 決まり)}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </>
            )}
            {/* 区分（いくつでも）。区分は設定で作る */}
            {区分たち.length ? (
              <>
                <Text style={styles.label}>区分（いくつでも）</Text>
                <View style={[styles.札の列, { marginHorizontal: 0, gap: 8 }]} aria-label="区分">
                  {区分たち.map((区分) => {
                    const 付けた = 区分の下書き.includes(区分.id);
                    return (
                      <Pressable
                        key={区分.id}
                        accessibilityRole="checkbox"
                        aria-checked={付けた}
                        aria-label={区分.name}
                        style={({ hovered }) => [
                          styles.札,
                          { paddingHorizontal: 14 },
                          付けた && styles.genderBtnActive,
                          hovered && !付けた && { backgroundColor: 色.地_濃い },
                        ]}
                        onPress={() =>
                          区分の下書きを置く(
                            付けた ? 区分の下書き.filter((id) => id !== 区分.id) : [...区分の下書き, 区分.id]
                          )
                        }
                      >
                        <Text style={[styles.genderBtnText, 付けた && styles.genderBtnTextActive]}>
                          {付けた ? `✓ ${区分.name}` : 区分.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            {/* 在籍は、いる人を直すときだけ（足すときは在籍） */}
            {編集中の部員 ? (
              <>
                <Text style={styles.label}>在籍</Text>
                <View style={styles.genderRow} accessibilityRole="radiogroup" aria-label="在籍">
                  {学.在籍の選び(決まり).map((状態) => {
                    const 選んだ = 在籍の下書き === 状態;
                    return (
                      <Pressable
                        key={状態}
                        accessibilityRole="radio"
                        aria-checked={選んだ}
                        style={({ hovered }) => [
                          styles.genderBtn,
                          選んだ && styles.genderBtnActive,
                          hovered && !選んだ && { backgroundColor: 色.地_濃い },
                        ]}
                        onPress={() => 在籍の下書きを置く(状態)}
                      >
                        <Text style={[styles.genderBtnText, 選んだ && styles.genderBtnTextActive]}>
                          {学.在籍の名前(状態, 決まり)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.inputHelperText}>
                  {/* 卒業・退部にした人はログインできない（2026-11-26 本人「この文でよい」） */}
                  {決まり.学年なし
                    ? `${呼.退部}した人は名簿の下にまとめます。記録は残りますが、その人はログインできなくなります`
                    : '卒業・退部の人は名簿の下にまとめます。記録は残りますが、その人はログインできなくなります'}
                </Text>
              </>
            ) : null}
            {期を使う ? (
              <>
                <Text style={styles.label}>期</Text>
                <TextInput
                  aria-label="期"
                  style={styles.input}
                  value={期の下書き}
                  onChangeText={(文) => 期の下書きを置く(数字だけ(文, 4))}
                  placeholder="例: 70"
                  keyboardType="number-pad"
                />
              </>
            ) : null}
          </>
        ) : (
          <View style={styles.きまり}>
            <View style={styles.きまりの行}>
              <Text style={styles.きまりの名}>名前</Text>
              <Text style={styles.きまりの値}>{(いまの自分 || {}).name || 名前の下書き || '未設定'}</Text>
            </View>
            {編集中の部員 && 個人IDを引く(編集中の部員) ? (
              <View style={styles.きまりの行}>
                {/* 部員の端末が知っているのは、ログインに使った ID（団体が配り直したら、新しい ID に替わっている） */}
                <Text style={styles.きまりの名}>あなたの個人ID</Text>
                <Text style={styles.きまりの値}>{個人IDを引く(編集中の部員)}</Text>
              </View>
            ) : null}
            <View style={styles.きまりの行}>
              <Text style={styles.きまりの名}>性別</Text>
              <Text style={styles.きまりの値}>
                {学.性別の名前((いまの自分 || {}).gender || 性別の下書き, 決まり)}
              </Text>
            </View>
            {区.人の区分の名前(いまの自分, 区分たち) ? (
              <View style={styles.きまりの行}>
                <Text style={styles.きまりの名}>区分</Text>
                <Text style={styles.きまりの値}>{区.人の区分の名前(いまの自分, 区分たち)}</Text>
              </View>
            ) : null}
            {決まり.学年なし ? (
              <View style={[styles.きまりの行, { borderBottomWidth: 0 }]}>
                <Text style={styles.きまりの名}>入会した年</Text>
                <Text style={styles.きまりの値}>
                  {(いまの自分 || {}).joinedYear ? `${いまの自分.joinedYear}年` : '未設定'}
                </Text>
              </View>
            ) : (
              <View style={[styles.きまりの行, !期を使う && { borderBottomWidth: 0 }]}>
                <Text style={styles.きまりの名}>学年</Text>
                <Text style={styles.きまりの値}>
                  {いまの自分 && いまの自分.grade != null
                    ? 学.学年の名前(いまの自分, 決まり)
                    : 学.学年の値の名前(学年の下書き ?? '', 決まり)}
                </Text>
              </View>
            )}
            {期を使う ? (
              <View style={[styles.きまりの行, { borderBottomWidth: 0 }]}>
                <Text style={styles.きまりの名}>期</Text>
                <Text style={styles.きまりの値}>
                  {(() => {
                    const 期 = (いまの自分 && いまの自分.termKi) || 期の下書き;
                    return 期 ? `${期}期` : '未設定';
                  })()}
                </Text>
              </View>
            ) : null}
            <Text style={styles.きまりの但し書き}>
              {決まり.学年なし
                ? '名前・性別・区分・入会した年は団体の担当者が編集します'
                : 期を使う
                  ? '名前・性別・学年・期は団体の担当者が編集します'
                  : '名前・性別・学年は団体の担当者が編集します'}
            </Text>
          </View>
        )}
        {/* 弓具は、団体アカウントか本人だけ。個人ログインで他人の */
        /* 画面を開く道は塞いであるが、ここでも確かめる */}
        {編集中の部員 && (管理できる || 編集中の部員.id === myMemberId) && (
          <>
            <Text style={styles.label}>弓具管理</Text>
            {/* 個人ログインでは、窓を挟まずにそのまま履歴を出す。 */
            /* 自分のぶんしか触れないので、隠す意味がない */}
            {!管理できる ? (
              弓具履歴の中身(編集中の部員?.id, false)
            ) : (
              <Pressable
                style={({ hovered }) => [styles.eqHistoryBtn, hovered && { backgroundColor: 色.地_濃い }]}
                onPress={() => 弓具の窓を出す(true)}
              >
                <Icons.Ionicons name="construct-outline" size={20} color={色.青} />
                <Text style={styles.eqHistoryBtnText}>弓具変更履歴を表示・編集</Text>
              </Pressable>
            )}
          </>
        )}
        {窓として出す ? (
          <View style={styles.modalFooter}>
            {編集中の部員 && 管理できる ? (
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => 削除を確かめる(編集中の部員.id, 編集中の部員.name)}
              >
                <Icons.Ionicons name="trash-outline" size={18} color={色.赤} style={{ marginRight: 4 }} />
                <Text style={styles.deleteBtnText}>メンバーを削除</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={() => {
                if (!名前の下書き.trim()) {
                  名前の誤りを置く('名前を入力してください');
                  return;
                }
                const 学年 = parseInt(学年の下書き) || 0;
                // 期を使わない団体では期を送らない（店が学年に合わせて空にする）
                const 期 = !期を使う || 期の下書き === '' ? undefined : parseInt(期の下書き) || undefined;
                const 区分 = 区.付けられる区分(区分の下書き, 区分たち);
                const 入会年 = parseInt(入会年の下書き, 10);
                const 入会した年 = 入会年 >= 1900 && 入会年 <= 2100 ? 入会年 : null;
                const 在籍を変える = 編集中の部員 && 在籍の下書き !== 学.在籍の状態(編集中の部員, 決まり);
                if (在籍を変える && 在籍の下書き !== 学.在籍.在籍 && 運営の人を外せない(編集中の部員.id))
                  return;
                if (編集中の部員) {
                  const 役 = 替える役();
                  // 自分の役を下げると、そのあとは名簿を直せない。名前などが雲に届いてから下げる（2027-01-02）
                  const 自分の役か = !!役 && 編集中の部員.id === myMemberId;
                  const 答え = 役 && !自分の役か ? useScoreStore.getState().役を割り当てる(編集中の部員.id, 役) : {};
                  if (答え.誤り) {
                    Alert.alert('役を保存できませんでした', 答え.誤り);
                    return;
                  }
                  const 変更 = メンバーの変えた項目(
                    Object.assign(
                      { name: 名前の下書き, gender: 性別の下書き, grade: 学年, termKi: 期 },
                      { divisionIds: 区分 },
                      決まり.学年なし ? { joinedYear: 入会した年 } : {}
                    ),
                    編集中の部員,
                    期を使う
                  );
                  // 在籍は変えたときだけ送る（送ると卒業・退部した年度を今年度で書き直すため）
                  if (在籍を変える) 変更.enrollment = 在籍の下書き;
                  if (Object.keys(変更).length) updateMember(編集中の部員.id, 変更);
                  if (自分の役か)
                    名簿の直しが届くまで待つ(編集中の部員.id).then((届いた) => {
                      const 替えた = 届いた
                        ? useScoreStore.getState().役を割り当てる(編集中の部員.id, 役)
                        : { 誤り: 'ほかの変更をまだ送れていません。電波の良い場所で、もう一度お試しください。' };
                      if (替えた.誤り) Alert.alert('役を保存できませんでした', 替えた.誤り);
                    });
                } else {
                  const 登録する = () => {
                    addMember(名前の下書き, 性別の下書き, 学年, 期, {
                      divisionIds: 区分,
                      joinedYear: 決まり.学年なし ? 入会した年 : null,
                    });
                    編集の窓を出す(false);
                  };
                  // 二重の登録は、記録が 2 人に分かれて気づきにくい。同じ名前の人がいるときだけ確かめる（12/31）
                  const 比べる名 = (名) => String(名 || '').replace(/\s+/g, '');
                  if (members.some((部員) => 比べる名(部員.name) === 比べる名(名前の下書き)))
                    Alert.alert(
                      '同じ名前のメンバーがいます',
                      `${名前の下書き.trim()}さんを、もう1人登録しますか？`,
                      [
                        { text: 'キャンセル', style: 'cancel' },
                        { text: '登録する', onPress: 登録する },
                      ]
                    );
                  else 登録する();
                  return;
                }
                編集の窓を出す(false);
              }}
            >
              <Text style={styles.saveBtnText}>保存する</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </本文の入れ物>
    </View>
  );
  // ── 個人ログインの画面 ──────────────────────────────
  //
  // 出るのは自分1人だけなので、一覧から選ばせる作りをそのまま使うと、
  // 「1行だけの一覧を押して窓を開く」という空回りになる。ここは自分の
  // 情報と弓具だけを、そのまま並べた画面にする。
  // 中身（編集の欄・弓具の履歴）は団体ログインと同じものを呼んでいるので、
  // 直すところは1か所で済む。
  if (!管理できる) {
    const 自分 = (members || []).find((部員1人) => 部員1人 && 部員1人.id === myMemberId);
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View>
            <Text role="heading" aria-level={1} style={styles.title}>
              自分の情報
            </Text>
            {(publicGroupId || activeGroupId) && (
              <View style={styles.headerGroupIdBadge}>
                <Text style={styles.headerGroupIdText}>
                  {'団体ID: '}
                  {publicGroupId || activeGroupId}
                </Text>
              </View>
            )}
          </View>
        </View>
        {自分 ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: 32 }}>
            {編集の中身(false)}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Text style={styles.emptyText}>自分の情報を読み込んでいます</Text>
          </View>
        )}
        <CustomCalendarModal
          visible={calVis}
          onClose={() => setCalVis(false)}
          selectedDate={new Date(弓具の日付 + 'T12:00:00')}
          onSelectDate={(date) => 弓具の日付を置く(日付の文字(date))}
        />
      </SafeAreaView>
    );
  }
  const 並べる物 = 区分で並べる
    ? 区
        .区分でまとめる(activeMembers, 区分たち)
        .flatMap((組) => [
          { 見出し: `${組.題}（${組.人たち.length}人）`, 鍵: `組-${組.id || 'なし'}` },
          ...組.人たち.map((部員) => ({ 部員, 鍵: `${組.id || 'なし'}-${部員.id}` })),
        ])
    : activeMembers.map((部員, 番) => ({
        部員,
        鍵: typeof 部員.id === 'string' ? 部員.id : `member-${番}-${部員.name}`,
      }));
  const 検索の欄 = (
    <View style={[styles.searchBar, 横長 && styles.横の検索]}>
      <Icons.Ionicons name="search" size={18} color={色.灰} />
      <TextInput
        aria-label="メンバーを検索"
        style={styles.searchInput}
        placeholder="メンバーを検索..."
        value={検索の文}
        onChangeText={検索の文を置く}
      />
      {検索の文 !== '' && (
        <TouchableOpacity // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
          accessible
          accessibilityRole="button"
          accessibilityLabel="絞り込みを解除"
          aria-label="絞り込みを解除"
          onPress={() => 検索の文を置く('')}
          style={押しやすく}
        >
          <Icons.Ionicons name="close-circle" size={18} color={色.灰} />
        </TouchableOpacity>
      )}
    </View>
  );
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={[styles.header, 横長 && styles.横の頭]}>
        <View>
          <Text role="heading" aria-level={1} style={[styles.title, 横長 && { fontSize: 18 }]}>
            メンバー管理
          </Text>
          {(publicGroupId || activeGroupId) && (
            <View style={styles.headerGroupIdBadge}>
              <Text style={styles.headerGroupIdText}>
                {'団体ID: '}
                {publicGroupId || activeGroupId}
              </Text>
            </View>
          )}
        </View>
        {横長 && 検索の欄}
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Pressable
            // 押せる範囲は 44px 四方。前は絵の大きさ（24×26px）だけだった（12/4 QA）。
            // 案内の光の穴と、乗せたときの薄い地は前と同じ大きさのまま中の絵に付ける
            style={styles.addBtn}
            // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
            accessible
            accessibilityRole="button"
            accessibilityLabel="メンバーを追加"
            aria-label="メンバーを追加"
            onPress={新規登録を開く}
          >
            {({ hovered }) => (
              <View
                ref={案内の部員追加}
                style={[
                  styles.追加の絵,
                  hovered && {
                    backgroundColor: 'rgba(0,122,255,0.05)',
                    borderRadius: 8,
                    padding: 4,
                    margin: -4,
                  },
                ]}
              >
                <Icons.Ionicons name="person-add" size={24} color={色.青} />
              </View>
            )}
          </Pressable>
        </View>
      </View>
      {!横長 && 検索の欄}
      {区分たち.length > 0 && !決まり.学年なし ? (
        <View style={styles.まとめ方の列} accessibilityRole="tablist" aria-label="一覧のまとめ方">
          {['学年', '区分'].map((方) => (
            <Pressable
              key={方}
              accessibilityRole="tab"
              aria-selected={まとめ方 === 方}
              onPress={() => まとめ方を置く(方)}
              style={({ hovered }) => [
                styles.まとめ方,
                まとめ方 === 方 && styles.genderBtnActive,
                hovered && まとめ方 !== 方 && { backgroundColor: 色.地_濃い },
              ]}
            >
              <Text style={[styles.genderBtnText, まとめ方 === 方 && styles.genderBtnTextActive]}>
                {`${方}ごと`}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {引く.しるし}
      <FlatList
        ref={引く.ref}
        testID="メンバーの一覧"
        data={横長 ? 二人ずつ(並べる物) : 並べる物}
        keyExtractor={(項目) => 項目.鍵}
        contentContainerStyle={[styles.listContent, { paddingBottom: 12 + 下の余白 }]}
        ListEmptyComponent={
          activeMembers.length === 0 && graduateMembers.length === 0 && 退部した人たち.length === 0 ? (
            部員がまだ ? (
              <はじめの名簿 一人ずつ={新規登録を開く} />
            ) : (
              <View style={styles.empty}>
                <Text style={styles.emptyText}>メンバーがいません</Text>
              </View>
            )
          ) : null
        }
        renderItem={({ item: 項目 }) =>
          項目.見出し ? (
            <Text style={[styles.alumniGroupTitle, { marginTop: 4 }]}>{項目.見出し}</Text>
          ) : 項目.二人 ? (
            <View style={styles.横の行}>
              {項目.二人.map((一人) => renderMemberCard(一人.部員, 0, null, styles.横の人))}
            </View>
          ) : (
            renderMemberCard(項目.部員)
          )
        }
        ListFooterComponent={
          graduateMembers.length > 0 || 退部した人たち.length > 0 ? (
            <View style={{ marginTop: 10 }}>
              <Pressable
                style={styles.alumniHeader}
                accessibilityRole="button"
                aria-expanded={卒業を開く}
                onPress={() =>
                  卒業だけ当たる
                    ? 閉じた検索を置く(卒業を開く ? 検索の文 : '')
                    : setIsAlumniExpanded(!isAlumniExpanded)
                }
              >
                <Text style={styles.alumniHeaderText}>
                  {!退部した人たち.length
                    ? `卒業生を表示 (${graduateMembers.length}名)`
                    : `${graduateMembers.length ? '卒業・' : ''}${呼.退部}した人を表示 (${graduateMembers.length + 退部した人たち.length}名)`}
                </Text>
                <Icons.Ionicons name={卒業を開く ? 'chevron-up' : 'chevron-down'} size={20} color={色.灰} />
              </Pressable>
              {卒業を開く &&
                Object.keys(graduateGroups)
                  // 新しい期・年度から。分からない人はいちばん後ろ
                  .sort((甲, 乙) =>
                    甲 === '不明'
                      ? 1
                      : 乙 === '不明'
                        ? -1
                        : 乙.localeCompare(甲, undefined, { numeric: true })
                  )
                  .map((名) => (
                    <View key={`group-${名}`} style={{ marginTop: 10 }}>
                      <Text style={styles.alumniGroupTitle}>
                        {名 === '不明' ? '卒業（期・年度不明）' : 名.endsWith('年度') ? `${名}卒業` : 名}
                      </Text>
                      {graduateGroups[名].map(renderMemberCard)}
                    </View>
                  ))}
              {卒業を開く && 退部した人たち.length > 0 && (
                <View style={{ marginTop: 10 }}>
                  <Text style={styles.alumniGroupTitle}>{呼.退部}</Text>
                  {退部した人たち.map(renderMemberCard)}
                </View>
              )}
            </View>
          ) : null
        }
      />
      <Modal
        aria-label="メンバーの編集"
        visible={編集の窓}
        animationType="slide"
        transparent
        onRequestClose={編集を閉じようとしたとき}
      >
        <View style={styles.modalOverlay}>{編集の中身(true)}</View>
      </Modal>
      <Modal
        aria-label="弓具"
        visible={弓具の窓}
        animationType="slide"
        transparent
        onRequestClose={() => 弓具の窓を出す(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { height: '80%', padding: 0 }]}>
            {弓具履歴の中身(編集中の部員?.id, true)}
          </View>
        </View>
      </Modal>
      <CustomCalendarModal
        visible={calVis}
        onClose={() => setCalVis(false)}
        selectedDate={new Date(弓具の日付 + 'T12:00:00')}
        onSelectDate={(date) => 弓具の日付を置く(日付の文字(date))}
      />
    </SafeAreaView>
  );
};
/**
 * 一覧の 1 人ぶん。中身が変わった人だけ描き直す（memo）。前は検索や編集の窓に 1 字打つたびに、開いている卒業生の欄まで
 * 全員を描き直し、卒業生 400 人で固まった（2027-01-02）
 */
const 部員の札 = React.memo(({ 部員, 説明, 形, 押した }) => {
  const 最新の弓具 =
    部員.equipments && 部員.equipments.length > 0
      ? [...部員.equipments].sort((甲, 乙) => 乙.date - 甲.date)[0]
      : null;
  return (
    <Pressable
      style={({ hovered }) => [
        styles.memberCard,
        形,
        hovered && { backgroundColor: 'rgba(0,122,255,0.05)' },
        IS_WEB && { cursor: 'pointer' },
      ]}
      onPress={() => 押した(部員)}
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
          <Text style={styles.memberName} numberOfLines={1}>
            {部員.name}
          </Text>
        </View>
        <Text style={styles.memberSub}>{説明}</Text>
      </View>
      <View style={styles.memberEqInfo}>
        {最新の弓具?.weight ? (
          <View style={styles.listWeightBadge}>
            <Text style={styles.listWeightText}>
              {最新の弓具.weight}
              <Text style={{ fontSize: 10 }}>kg</Text>
            </Text>
          </View>
        ) : (
          <Text style={styles.noEqText}>弓具未登録</Text>
        )}
        <Icons.Ionicons name="chevron-forward" size={16} color={色.灰_薄い} />
      </View>
    </Pressable>
  );
});
/** 横向きの一覧を 2 列にする。見出し（区分ごと）は 1 段まるごと使い、その下からまた 2 人ずつ */
function 二人ずつ(一覧) {
  const 段たち = [];
  for (const 項目 of 一覧) {
    const 前 = 段たち[段たち.length - 1];
    if (項目.見出し) 段たち.push(項目);
    else if (前 && 前.二人 && 前.二人.length < 2) 前.二人.push(項目);
    else 段たち.push({ 二人: [項目], 鍵: `段-${項目.鍵}` });
  }
  return 段たち;
}
const styles = StyleSheet.create({
  // ここから 5 つは横向きのスマホ（src/yokonaga.js）
  横の頭: { minHeight: 0, paddingVertical: 4, paddingHorizontal: 16 },
  横の検索: { flex: 1, margin: 0, marginHorizontal: 16, height: 38 },
  横の行: { flexDirection: 'row', justifyContent: 'space-between' },
  横の人: { width: '49.4%', paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 },
  safeArea: { flex: 1, backgroundColor: 色.地, paddingTop: IS_WEB ? WEB_TOP_PADDING : SAFE_TOP_PADDING },
  header: {
    minHeight: IS_WEB ? 60 : 70,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    backgroundColor: 色.白,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  title: { fontSize: 24, fontWeight: 'bold', color: 色.墨_1A },
  // 並びは絵の大きさのまま、押せる範囲だけ 10px ずつ広げる（RN-web は hitSlop が効かない）
  addBtn: { padding: 10, margin: -10 },
  追加の絵: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.白,
    margin: 12,
    paddingHorizontal: 10,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 色.地_濃い,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 16 },
  listContent: { padding: 12 },
  memberCard: Object.assign(
    {
      backgroundColor: 色.白,
      padding: 16,
      borderRadius: 12,
      marginBottom: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOpacity: 0.05,
      shadowOffset: { width: 0, height: 2 },
      shadowRadius: 4,
      elevation: 2,
    })
  ),
  memberInfoMain: { flex: 1, marginRight: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  genderDot: { fontSize: 12 },
  memberName: { fontSize: 17, fontWeight: 'bold', color: 色.文字 },
  memberSub: { fontSize: 12, color: 色.灰 },
  headerGroupIdBadge: {
    backgroundColor: 色.地,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 2,
    alignSelf: 'flex-start',
  },
  headerGroupIdText: { fontSize: 10, color: 色.灰, fontWeight: 'bold' },
  memberEqInfo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listWeightBadge: {
    backgroundColor: 色.青の地,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 色.青,
    minWidth: 45,
    alignItems: 'center',
  },
  listWeightText: { fontSize: 13, color: 色.青, fontWeight: 'bold' },
  noEqText: { fontSize: 11, color: 色.灰_濃い },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: 色.灰 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: 色.白,
    width: '90%',
    maxWidth: 400,
    // 画面より長くならないようにする。中身は 本文の入れ物 が流す
    maxHeight: '90%',
    borderRadius: 20,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
    backgroundColor: 色.地_F9F9F9,
  },
  modalTitle: { fontSize: 17, fontWeight: '600', color: 色.黒 },
  closeBtn: { position: 'absolute', right: 16 },
  // 個人ログインで「見るだけ」の項目を並べる一枚。
  // 入力欄と見た目を分けて、触れないことがひと目で分かるようにする
  きまり: {
    backgroundColor: 色.地_F7F7FA,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 色.地_濃い,
    paddingHorizontal: 12,
    paddingVertical: 2,
    marginTop: 4,
  },
  きまりの行: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 色.地_濃い,
  },
  きまりの名: { fontSize: 14, color: 色.灰 },
  きまりの値: { fontSize: 15, color: 色.黒, fontWeight: '600' },
  きまりの但し書き: { fontSize: 11, color: 色.灰, paddingVertical: 8 },
  label: {
    fontSize: 13,
    color: 色.灰,
    marginBottom: 8,
    marginTop: 12,
    fontWeight: '500',
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: 色.地,
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    color: 色.黒,
  },
  inputHelperText: { fontSize: 11, color: 色.灰, marginTop: 4, marginLeft: 4 },
  名前の誤り: { fontSize: 13, color: 色.赤, lineHeight: 19, marginTop: 4, marginLeft: 4 },
  名前の誤りの枠: { borderColor: 色.赤 },
  まとめて登録: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: 色.地,
  },
  まとめて登録の字: { fontSize: 15, color: 色.青, fontWeight: '600' },
  genderRow: { flexDirection: 'row', gap: 10 },
  // 一覧のまとめ方（学年ごと｜区分ごと）
  まとめ方の列: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 4, marginBottom: 4 },
  まとめ方: {
    flex: 1,
    height: 34,
    backgroundColor: 色.白,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // 学年の札。6 年制とその他で 7 つ並ぶので折り返す
  // 札の枠を列の数で均等に割り、枠の内側の余白で札の間をあける（段がそろう）
  札の列: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  札の枠: { padding: 4 },
  札: {
    height: 40,
    backgroundColor: 色.地,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  genderBtn: {
    flex: 1,
    height: 40,
    backgroundColor: 色.地,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  genderBtnActive: { backgroundColor: 色.青 },
  genderBtnText: { color: 色.黒, fontWeight: '500' },
  genderBtnTextActive: { color: 色.白 },
  saveBtnText: { color: 色.白, fontWeight: 'bold', fontSize: 16 },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 32,
    marginBottom: 8,
  },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  deleteBtnText: { color: 色.赤, fontSize: 15, fontWeight: '500' },
  saveBtn: {
    paddingHorizontal: 24,
    height: 44,
    backgroundColor: 色.青,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 120,
  },
  eqHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 色.地,
    padding: 12,
    borderRadius: 10,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 色.地_濃い,
  },
  eqHistoryBtnText: { fontSize: 16, color: 色.青, fontWeight: '500' },
  eqModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  eqForm: {
    padding: 15,
    backgroundColor: 色.地_F9F9F9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  eqInputRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  eqInput: {
    backgroundColor: 色.白,
    borderWidth: 1,
    borderColor: 色.地_濃い,
    borderRadius: 8,
    padding: 8,
    fontSize: 15,
    height: 40,
  },
  eqAddBtn: { backgroundColor: 色.緑, padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 10 },
  eqAddBtnText: { color: 色.白, fontWeight: 'bold', fontSize: 15 },
  eqItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  eqItemHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  eqItemDate: { fontSize: 14, color: 色.灰, fontWeight: '600' },
  eqItemNote: { fontSize: 16, color: 色.黒 },
  eqWeightBadge: { backgroundColor: 色.地_濃い, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  eqWeightText: { fontSize: 12, color: 色.黒, fontWeight: '700' },
  eqWeightInputWrapper: {
    backgroundColor: 色.白,
    borderWidth: 1,
    borderColor: 色.地_濃い,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    height: 40,
  },
  eqInputInside: { flex: 1, minWidth: 0, height: 40, fontSize: 15 },
  kgUnit: { marginLeft: 4, color: 色.灰, fontSize: 14, fontWeight: 'bold' },
  alumniHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 色.白,
    borderRadius: 12,
    marginTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: 色.地,
  },
  alumniHeaderText: { fontSize: 15, fontWeight: 'bold', color: 色.灰 },
  alumniGroupTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: 色.灰,
    marginLeft: 4,
    marginBottom: 8,
    marginTop: 12,
  },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.MemberScreen = MemberScreen;
