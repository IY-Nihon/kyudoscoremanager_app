'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Dimensions,
  Pressable,
} = require('./rn');
const Icons = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');

const { use入れ替える組 } = require('./useIrekae');
const 学 = require('./gakunen');
const { 検索に当たる } = require('./kensaku');
const { use団体の決まり } = require('./useGakunen');
const { useストアの一部 } = require('./storeSlice');
const { getShadowStyle } = require('./shadowStyle');
const { 押しやすく } = require('./oshiyasuku');
/** Pressable の style。上に乗せると地が 乗せた地 の色になり（無ければ変えない）、押している間は薄くなる */
const 押せる形 =
  (形, 乗せた地) =>
  ({ pressed, hovered }) => [
    形,
    hovered && 乗せた地 && { backgroundColor: 乗せた地 },
    pressed && { opacity: 0.7 },
  ];
/**
 * 記録表の列を押したときの窓。射手なら名前（メンバー・卒業生・ゲスト）と途中交代、
 * 区切りならチーム名、計なら数える範囲。どの列でも、並びの入れ替え・左に足す・削除ができる。
 * 記録画面は店の手をそのまま使い、履歴の詳細は on〜 を渡して見ている記録を書き換える
 */
const ArcherActionModal = ({
  visible,
  archerId,
  archerOrigIdx: 列の順,
  isSeparator: 区切りか,
  isTotalCalculator,
  // 合計の列が、いま手前の計もまとめて数えているか／切り替える手立て
  またぐ合計,
  on合計の範囲,
  // 区切りにチーム名を付ける。長押しでしか入れられず気づけなかったので、
  // 窓からも入れるようにした
  onチーム名,
  いまのチーム名 = '',
  // 立ち順の入れ替え。store へは並びの向き（'前' / '後'）で渡す。
  // 字と矢印は並べ方しだい（縦なら右／左、横なら上／下）なので、
  // どちらに並べているかを受け取って出し分ける
  on動かす,
  横に並べている = false,
  手前へ動かせる = false,
  奥へ動かせる = false,
  onClose,
  onSubstitution,
  onSetMember,
  onSetGuestName,
  onClearName,
  onDeleteArcher,
  onAddArcher,
  onAddSeparator,
  onAddTotal,
  existingArchers,
  // 途中交代を取り消す道を出すか
  交代を消せる = false,
  // 交代を書く先。履歴は見ている記録に書く（渡さなければ記録中の盤面。2027-01-02 本人）
  交代を書く: 渡された書き方,
}) => {
  const {
    members,
    alumni: alumniState,
    archers,
    setArcherMember,
    setSubstitution: 盤面に交代を書く,
    addArcher,
    addSeparator,
    addTotalCalculator,
    deleteArcher,
    divisions: 区分たち = [],
    useTerm: 期を使う,
  } = useストアの一部([
    'members',
    'alumni',
    'archers',
    'setArcherMember',
    'setSubstitution',
    'addArcher',
    'addSeparator',
    'addTotalCalculator',
    'deleteArcher',
    'divisions',
    'useTerm',
  ]);
  const 決まり = use団体の決まり();
  const [検索の文, 検索の文を置く] = React.useState('');
  const [客名の入力中, 客名の入力中を置く] = React.useState(false);
  const [客名の下書き, 客名の下書きを置く] = React.useState('');
  // 開くたびに、探す字と書きかけを空にする。窓は閉じても残るので、前は 1 人めを探して選ぶと、次の列でも
  // その字で絞られたままだった（途中交代の窓と同じにした。12/31）。男女の絞りは続けて使うので残す
  React.useEffect(() => {
    if (!visible) return;
    検索の文を置く('');
    客名の入力中を置く(false);
    客名の下書きを置く('');
  }, [visible]);
  // 開いた期（卒業生）と、閉じた組（学年・区分の鍵）。初めは期は閉じ、組はどれも開いている（高専・6 年制の 5・6 年や区分の組も）
  const [expandedTerms, toggleTerm] = use入れ替える組();
  const [閉じた組, toggleActiveGrade] = use入れ替える組();
  // 「計」と「間隔」の列は射手ではないので、名前・交代・人を選ぶところは出さない
  const 射手の列 = !区切りか && !isTotalCalculator;
  // いまこの射手に入っている途中交代。1つでもあれば取り消す道を出す。
  // これまで解除する口がどこにも無く、履歴にも積んでいないので取り消しでも
  // 戻らなかった（間違えるとリセットするしかなかった）
  const いまの交代 = React.useMemo(() => {
    const 射手 = (existingArchers || archers || []).find((一人) => 一人 && 一人.id === archerId);
    const 表 = (射手 && 射手.substitutions) || {};
    return Object.keys(表)
      .map(Number)
      .filter((数) => !isNaN(数))
      .sort((甲, 乙) => 甲 - 乙)
      .map((位置) => ({ 位置, 名: 表[位置] }));
  }, [existingArchers, archers, archerId]);
  const 交代を書く = 渡された書き方 || 盤面に交代を書く;
  const 今の射手たち = existingArchers || archers;
  const 選んである = (部員) => 今の射手たち.some((一人) => 一人.memberId === 部員.id);
  // 男女の絞り込み。'全員' | '男子' | '女子'
  const [男女の絞り, set男女の絞り] = React.useState('全員');
  const 現役の候補 = React.useMemo(() => {
    return (
      members
        .filter((部員) => 学.現役か(部員))
        .filter((部員) => 検索に当たる(部員.name, 検索の文))
        // 男女で絞る。男女別の立ちを組むとき、毎回名前を探さずに済む
        .filter((部員) => 男女の絞り === '全員' || (部員.gender || '') === 男女の絞り)
        // 選んである人は後ろへ。残りは名簿の並び（「その他」（学年0）は後ろへ）
        .sort((甲, 乙) => {
          const 甲は入っている = 今の射手たち.some((一人) => 一人.memberId === 甲.id);
          if (甲は入っている !== 今の射手たち.some((一人) => 一人.memberId === 乙.id))
            return 甲は入っている ? 1 : -1;
          return 学.名簿の順に比べる(甲, 乙);
        })
    );
  }, [members, 検索の文, 今の射手たち, 男女の絞り]);
  // 学年ごと（学年の無い団体は区分ごと）の組
  const activeGroups = React.useMemo(
    () =>
      学.選ぶ組(現役の候補, 決まり, 区分たち).map((組) => ({
        grade: 組.鍵,
        title: 組.題,
        members: 組.人たち,
      })),
    [現役の候補, 決まり, 区分たち]
  );
  // 卒業生は期ごと（新しい期が上・期の無い人は「不明」で最後）
  const alumniByTerm = React.useMemo(() => {
    const 候補 = members
      .filter((部員) => 学.卒業生か(部員))
      .concat(alumniState || [])
      .filter((部員) => 検索に当たる(部員.name, 検索の文));
    const 期ごと = {};
    候補.forEach((部員) => {
      const 期 = 部員.termKi || 999;
      (期ごと[期] = 期ごと[期] || []).push(部員);
    });
    // 新しい期が上。期の無い人（999）は「不明」で最後（数のまま並べると 999 がいちばん上に来ていた）
    const 並びの期 = (期) => (Number(期) === 999 ? -Infinity : Number(期));
    return Object.keys(期ごと)
      .sort((甲, 乙) => 並びの期(乙) - 並びの期(甲))
      .map((期) => ({
        term: 期,
        members: 期ごと[期].sort((甲, 乙) => (甲.name || '').localeCompare(乙.name || '', 'ja')),
      }));
  }, [members, alumniState, 検索の文]);
  // 足すと、縦の表では左に、横の表では下に入る（上の「下へ動かす」「左へ動かす」と同じ向き）
  const 足す側 = 横に並べている ? '下' : '左';
  // 足す場所は、押したときの並びで決める。開いているあいだにライブのほかの端末が列を足す・消すと、開いたときの番号
  //（列の順）は 1 つずれた所を指す（12/31）
  const 足す位置 = () => {
    const 今 = 今の射手たち.findIndex((一人) => 一人 && 一人.id === archerId);
    return (今 < 0 ? 列の順 : 今) + 1;
  };
  const 部員を当てる = (部員) => {
    if (onSetMember) onSetMember(部員);
    else setArcherMember(archerId, 部員);
    onClose();
  };
  const 客名で決める = () => {
    const 名前 = 客名の下書き.trim();
    if (名前) {
      if (onSetGuestName) {
        onSetGuestName(名前);
      } else {
        useScoreStore.getState().setArcherGuestName(archerId, 名前);
      }
    }
    客名の入力中を置く(false);
    客名の下書きを置く('');
    onClose();
  };
  /** 人を選ぶ一覧の 1 行（メンバーも卒業生も同じ形）。選んである人は薄く「選択済」 */
  const 人の行 = (部員, 添え書き) => {
    const 選んだ = 選んである(部員);
    return (
      <Pressable
        aria-pressed={!!選んだ}
        style={押せる形(
          [styles.menuItem, { paddingLeft: 32 }, 選んだ && { backgroundColor: 色.地_F0F0F5, opacity: 0.8 }],
          !選んだ && 色.地
        )}
        onPress={() => 部員を当てる(部員)}
      >
        <Text
          style={[
            styles.menuText,
            部員.gender === '男子' && { color: 色.青 },
            部員.gender === '女子' && { color: 色.桃 },
            選んだ && { opacity: 0.5 },
          ]}
        >
          {部員.name} <Text style={{ fontSize: 11, color: 色.灰 }}>{添え書き}</Text>
        </Text>
        {選んだ && (
          <View style={styles.selectedBadge}>
            <Text style={styles.selectedBadgeText}>選択済</Text>
          </View>
        )}
      </Pressable>
    );
  };
  /** 窓の下の、列を足す・消す行 */
  const 下の行 = (字, 絵, 押した, 字の色 = 色.黒, 絵の色 = 色.灰, 乗せた地 = 色.地) => (
    <Pressable
      style={押せる形(styles.menuItem, 乗せた地)}
      onPress={() => {
        押した();
        onClose();
      }}
    >
      <Text style={[styles.menuText, 字の色 !== 色.黒 && { color: 字の色, fontWeight: 'bold' }]}>{字}</Text>
      <Icons.Ionicons name={絵} size={20} color={絵の色} />
    </Pressable>
  );
  const 画面の高さ = Dimensions.get('window').height;
  return (
    <Modal
      aria-label="射手の操作"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.fullScreen}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={[styles.menuContainer, { maxHeight: 0.7 * 画面の高さ }]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {射手の列 && (
              <View style={styles.section}>
                <View style={styles.actionRow}>
                  <Pressable
                    style={押せる形(styles.actionBtn, 色.地_濃い)}
                    onPress={() => {
                      if (onClearName) onClearName();
                      else useScoreStore.getState().setArcherMember(archerId, null);
                      onClose();
                    }}
                  >
                    <Icons.Ionicons name="close-circle-outline" size={18} color={色.赤} />
                    <Text style={[styles.actionBtnText, { color: 色.赤 }]}>名前クリア</Text>
                  </Pressable>
                  <Pressable
                    style={押せる形(styles.actionBtn, 色.地_濃い)}
                    onPress={() => {
                      onClose();
                      onSubstitution();
                    }}
                  >
                    <Icons.Ionicons name="repeat" size={18} color={色.青} />
                    <Text style={[styles.actionBtnText, { color: 色.青 }]}>途中交代</Text>
                  </Pressable>
                  {/* 入っている交代を 1 つずつ取り消せるようにする（まとめて消すと、2 か所以上あるときに */
                  /* 1 つだけ戻せない）。誰といつ代わっているかも一緒に見せる（間違いに気づけるように） */}
                  {交代を消せる &&
                    いまの交代.map((交代) => (
                      <Pressable
                        key={`交代取消-${交代.位置}`}
                        style={押せる形(
                          // 文が長いので1行いっぱいを使う。space-around の
                          // 折り返しに任せると右へ寄って見える
                          [styles.actionBtn, { flexBasis: '100%', justifyContent: 'center' }],
                          色.赤の地
                        )}
                        onPress={() => {
                          交代を書く(archerId, 交代.位置, '', null);
                          onClose();
                        }}
                      >
                        <Icons.Ionicons name="close-circle" size={18} color={色.赤} />
                        <Text style={[styles.actionBtnText, { color: 色.赤 }]}>
                          {`${交代.位置 + 1}射目〜 ${交代.名} の交代を取り消す`}
                        </Text>
                      </Pressable>
                    ))}
                  {客名の入力中 ? (
                    <View style={styles.guestInputRow}>
                      <TextInput
                        aria-label="ゲスト名"
                        style={styles.guestInput}
                        placeholder="ゲスト名"
                        value={客名の下書き}
                        onChangeText={客名の下書きを置く}
                        autoFocus
                        onSubmitEditing={客名で決める}
                      />
                      <TouchableOpacity onPress={客名で決める}>
                        <Text style={styles.guestConfirmText}>決定</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        aria-label="ゲストの入力をやめる"
                        onPress={() => {
                          客名の入力中を置く(false);
                          客名の下書きを置く('');
                        }}
                      >
                        <Icons.Ionicons name="close" size={20} color={色.灰} />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Pressable
                      style={押せる形(styles.actionBtn, 色.地_濃い)}
                      onPress={() => 客名の入力中を置く(true)}
                    >
                      <Icons.Ionicons name="person-outline" size={18} color={色.藍} />
                      <Text style={[styles.actionBtnText, { color: 色.藍 }]}>ゲスト登録</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}
            {/* 区切りのときだけ出す。チーム名を入れる道は長押ししか無く、 */
            /* 気づけなかった（押す＝消す だったので、なおさら触れない） */}
            {区切りか && onチーム名 && (
              <Pressable style={押せる形(styles.menuItem, 色.青の地_3)} onPress={onチーム名}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.menuText, { color: 色.青, fontWeight: 'bold' }]}>
                    {いまのチーム名 ? 'チーム名を変える' : 'チーム名を付ける'}
                  </Text>
                  <Text style={{ fontSize: 11, color: 色.灰, marginTop: 2 }}>
                    {いまのチーム名
                      ? `いまは「${いまのチーム名}」`
                      : '大学名などを入力すると、この区切りより左に色が付きます'}
                  </Text>
                </View>
                <Icons.Ionicons name="pricetag-outline" size={20} color={色.青} />
              </Pressable>
            )}
            {/* 立ち順の入れ替え。矢印のとおりに、画面で1つ動く。 */
            /* 縦の表は右から左へ並ぶので、右が大前寄り・左が落寄り（横の表は上が大前寄り）。 */
            /* ○×も矢所も列に付いているので、列ごと動けば付いていく。 */
            /* 端の列では、その向きを出さない（押せるのに動かないのを避ける）。 */
            /* 脇の窓は狭いので、2つ並べずに他の項目と同じ全幅の行にする（並べると字が折り返した） */}
            {on動かす && 手前へ動かせる && (
              <Pressable
                style={押せる形(styles.menuItem, 色.青の地_3)}
                onPress={() => on動かす('前')}
                accessibilityLabel={(横に並べている ? '上へ動かす' : '右へ動かす') + '（立ち順で1つ前へ）'}
              >
                <Text style={[styles.menuText, { color: 色.青 }]}>
                  {横に並べている ? '上へ動かす' : '右へ動かす'}
                </Text>
                <Icons.Ionicons
                  name={横に並べている ? 'arrow-up' : 'arrow-forward'}
                  size={20}
                  color={色.青}
                />
              </Pressable>
            )}
            {on動かす && 奥へ動かせる && (
              <Pressable
                style={押せる形(styles.menuItem, 色.青の地_3)}
                onPress={() => on動かす('後')}
                accessibilityLabel={(横に並べている ? '下へ動かす' : '左へ動かす') + '（立ち順で1つ後ろへ）'}
              >
                <Text style={[styles.menuText, { color: 色.青 }]}>
                  {横に並べている ? '下へ動かす' : '左へ動かす'}
                </Text>
                <Icons.Ionicons name={横に並べている ? 'arrow-down' : 'arrow-back'} size={20} color={色.青} />
              </Pressable>
            )}
            <View style={styles.dividerFull} />
            {射手の列 && (
              <>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeaderText}>メンバーを選択</Text>
                </View>
                <View style={styles.searchRow}>
                  <Icons.Ionicons name="search" size={18} color={色.灰} style={{ marginRight: 8 }} />
                  <TextInput
                    aria-label="メンバーを検索"
                    style={styles.searchInput}
                    placeholder="メンバーを検索"
                    value={検索の文}
                    onChangeText={検索の文を置く}
                    placeholderTextColor={色.灰}
                  />
                  {検索の文 !== '' && (
                    <TouchableOpacity
                      aria-label="検索の字を消す"
                      onPress={() => 検索の文を置く('')}
                      style={押しやすく}
                    >
                      <Icons.Ionicons name="close-circle" size={18} color={色.区切り} />
                    </TouchableOpacity>
                  )}
                </View>
                {/* 男女で絞る。男女別の立ちを組むとき、毎回名前を探さずに済む */}
                <View style={styles.男女の絞りの列}>
                  {['全員', '男子', '女子'].map((名) => (
                    <TouchableOpacity
                      key={`絞り-${名}`}
                      style={[
                        styles.男女の絞りのボタン,
                        男女の絞り === 名 && styles.男女の絞りのボタン選択中,
                      ]}
                      onPress={() => set男女の絞り(名)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: 男女の絞り === 名 }}
                      aria-pressed={男女の絞り === 名}
                    >
                      <Text style={[styles.男女の絞りの字, 男女の絞り === 名 && styles.男女の絞りの字選択中]}>
                        {名 === '全員' ? 名 : 学.性別の名前(名, 決まり)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.section}>
                  {activeGroups.map((group) => {
                    const gStr = group.grade.toString();
                    // 名前で探している間は、閉じた組も開いて見せる（閉じたままだと、探した人が隠れて「居ない」と見える）
                    const isOpen = 検索の文 !== '' || !閉じた組.has(gStr);
                    return (
                      <React.Fragment key={`group-${group.grade}`}>
                        <TouchableOpacity style={styles.termHeader} onPress={() => toggleActiveGrade(gStr)}>
                          <Text style={styles.termTitle}>
                            {group.title}
                            {' ('}
                            {group.members.length}人)
                          </Text>
                          <Icons.Ionicons
                            name={isOpen ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={色.灰}
                          />
                        </TouchableOpacity>
                        {isOpen &&
                          group.members.map((部員, idx) => (
                            <React.Fragment key={部員.id}>
                              {idx > 0 && <View style={[styles.divider, { marginLeft: 32 }]} />}
                              {人の行(部員, 学.期の添え書き(部員, 決まり, 期を使う))}
                            </React.Fragment>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </View>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeaderText}>卒業生を選択</Text>
                </View>
                <View style={styles.section}>
                  {alumniByTerm.map((期の組) => (
                    <React.Fragment key={期の組.term}>
                      <TouchableOpacity style={styles.termHeader} onPress={() => toggleTerm(期の組.term)}>
                        <Text style={styles.termTitle}>
                          {Number(期の組.term) === 999 ? '期不明' : `${期の組.term}期`}
                        </Text>
                        <Icons.Ionicons
                          name={
                            検索の文 !== '' || expandedTerms.has(期の組.term) ? 'chevron-up' : 'chevron-down'
                          }
                          size={16}
                          color={色.灰}
                        />
                      </TouchableOpacity>
                      {(検索の文 !== '' || expandedTerms.has(期の組.term)) &&
                        期の組.members.map((部員) => (
                          <React.Fragment key={部員.id}>
                            <View style={[styles.divider, { marginLeft: 32 }]} />
                            {人の行(部員, '(卒業生)')}
                          </React.Fragment>
                        ))}
                    </React.Fragment>
                  ))}
                </View>
              </>
            )}
            <View style={styles.dividerFull} />
            <View style={styles.section}>
              {下の行(`${足す側}に射手を追加`, 'person-add-outline', () =>
                onAddArcher ? onAddArcher(足す位置()) : addArcher(足す位置())
              )}
              <View style={styles.divider} />
              {下の行(`${足す側}に間隔を追加`, 'reorder-four-outline', () =>
                onAddSeparator ? onAddSeparator(足す位置()) : addSeparator(足す位置())
              )}
              <View style={styles.divider} />
              {下の行(`${足す側}に計を追加`, 'calculator-outline', () =>
                onAddTotal ? onAddTotal(足す位置()) : addTotalCalculator(足す位置())
              )}
              <View style={styles.divider} />
              {/* 合計の列だけに出す。数える範囲を切り替える。 */
              /* 「計」は区切りで止まる（1立ぶん）、「総計」は端まで数える */}
              {isTotalCalculator && on合計の範囲 && (
                <Pressable style={押せる形(styles.menuItem, 色.青の地_3)} onPress={on合計の範囲}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.menuText, { color: 色.青, fontWeight: 'bold' }]}>
                      {またぐ合計 ? 'この立ちだけの合計にする' : '手前の計もまとめた総計にする'}
                    </Text>
                    <Text style={{ fontSize: 11, color: 色.灰, marginTop: 2 }}>
                      {またぐ合計
                        ? 'いまは手前の計もまとめて数えています（間隔で止まります）'
                        : 'いまはこの立ちだけを数えています'}
                    </Text>
                  </View>
                  <Icons.Ionicons name="swap-horizontal" size={20} color={色.青} />
                </Pressable>
              )}
              {下の行(
                '削除',
                'trash-outline',
                () => (onDeleteArcher ? onDeleteArcher(archerId) : deleteArcher(archerId)),
                色.赤,
                色.赤,
                色.赤の地_2
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
exports.ArcherActionModal = ArcherActionModal;
const styles = StyleSheet.create({
  fullScreen: { flex: 1 },
  backdrop: Object.assign({}, StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.15)' }),
  menuContainer: Object.assign(
    { position: 'absolute', top: 60, right: 20, width: 280, backgroundColor: 色.白, borderRadius: 14 },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.15,
      shadowRadius: 20,
      elevation: 10,
    }),
    { overflow: 'hidden' }
  ),
  section: { backgroundColor: 色.白, paddingVertical: 4 },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 色.地,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 色.区切り,
  },
  sectionHeaderText: { fontSize: 13, color: 色.灰, fontWeight: '600' },
  termHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 色.白,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.罫_薄い,
  },
  termTitle: { fontSize: 15, color: 色.墨_33, fontWeight: '600' },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 48,
  },
  menuText: { fontSize: 17, color: 色.黒, flex: 1 },
  dividerFull: { height: 8, backgroundColor: 色.地 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 色.区切り, marginHorizontal: 16 },
  actionRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'space-around',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.地,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 4,
  },
  actionBtnText: { fontSize: 13, fontWeight: '600' },
  guestInputRow: {
    flex: 1,
    minWidth: 160,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.地,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    gap: 10,
    marginVertical: 2,
  },
  guestInput: { flex: 1, fontSize: 15, color: 色.黒, paddingVertical: 4 },
  guestConfirmText: { color: 色.青, fontWeight: 'bold', fontSize: 15, paddingHorizontal: 4 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 色.白,
  },
  searchInput: { flex: 1, fontSize: 16, color: 色.黒 },
  // 男女の絞り込み。検索欄のすぐ下に、3つ並べる
  男女の絞りの列: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 8,
    backgroundColor: 色.白,
  },
  男女の絞りのボタン: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 色.地,
    alignItems: 'center',
  },
  男女の絞りのボタン選択中: { backgroundColor: 色.青 },
  男女の絞りの字: { fontSize: 14, color: 色.文字_三, fontWeight: '600' },
  男女の絞りの字選択中: { color: 色.白 },
  selectedBadge: {
    backgroundColor: 色.地_E0E0E0,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 8,
  },
  selectedBadgeText: { fontSize: 10, color: 色.墨_66, fontWeight: 'bold' },
});
