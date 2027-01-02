'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const {
  Alert,
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
} = require('./rn');
const { use並べる窓 } = require('./yokonaga');

const 学 = require('./gakunen');
const { 検索に当たる } = require('./kensaku');

const { use入れ替える組 } = require('./useIrekae');
const { useストアの一部 } = require('./storeSlice');
const Icons = require('./ionicons-only');
const { IS_IOS } = require('./IS_WEB');
const { 立の数, 立の頭の射, 学年でまとめる } = require('./syncRules');
/**
 * 途中交代の窓。何立目（何射目）から、誰（メンバーかゲスト）に代わるかを選ぶ。
 * 本数・交代を書く … 履歴の詳細から開くときに渡す。渡さなければ記録画面の盤面に書く
 */
const ManualSubstitutionModal = ({ visible, archerId, onClose, 本数, 交代を書く }) => {
  const 低い = use並べる窓().高さ < 540;
  const {
    members,
    alumni,
    shotsPerRound: 盤面の射数,
    setSubstitution,
  } = useストアの一部(['members', 'alumni', 'shotsPerRound', 'setSubstitution']);
  // 交代相手は記録表の人の選択とそろえる：現役と卒業生（名簿の卒業生と、卒業生の名簿の人）。退部した人は出さない
  const 選べる人 = React.useMemo(
    () => [...(members || []), ...(alumni || [])].filter((人) => 人 && 人.id && !学.退部した人か(人)),
    [members, alumni]
  );
  const shotsPerRound = 本数 || 盤面の射数;
  const [番号の入力, 番号の入力を置く] = React.useState('');
  // 交代は立の切れ目ですることが多い。射目でも入れられるよう、単位を選べる
  const [単位, 単位を置く] = React.useState('立目');
  // 閉じた学年を覚える（開いた学年ではなく）。初めは全部開く。
  // 開く側を決め打ちすると、進級で出る5年生のように想定外の学年が
  // 閉じたまま出て、中の人に辿り着けなくなる
  const [閉じた学年, 学年を開け閉め] = use入れ替える組();
  const [検索の文, 検索の文を置く] = React.useState('');
  const [客名の入力, 客名の入力を置く] = React.useState('');
  const 候補 = (
    検索の文.trim() === '' ? [...選べる人] : 選べる人.filter((部員) => 検索に当たる(部員.name, 検索の文))
  ).sort(学.名簿の順に比べる);
  const 立か = 単位 === '立目';
  const 上限 = 立か ? 立の数(shotsPerRound) : shotsPerRound;
  // 名前で絞り込んでいるあいだは開いておく。閉じたままだと
  // 探した人が隠れたままで「居ない」と見えてしまう
  const 開いているか = (学年) => 検索の文.trim() !== '' || !閉じた学年.has(String(学年));
  // 交代相手を学年でまとめる。人の選択と同じで、0年（学年なし）は
  // 「その他/ゲスト」として最後に置く
  const 学年ごと = 学年でまとめる(候補);
  // 選べる番号。1立目、2立目…（射目のときは 1射目、2射目…）
  const 番号たち = Array.from({ length: 上限 }, (_, 番) => 番 + 1);
  const 選んだ = parseInt(番号の入力, 10);
  // 選んだ番号が何射目にあたるか（0 から）。立なら、その立の1本目。選んでいなければ null
  const 射番 =
    isNaN(選んだ) || 選んだ < 1 || 選んだ > 上限
      ? null
      : 立か
        ? 立の頭の射(選んだ, shotsPerRound)
        : 選んだ - 1;
  const 交代を入れる = (名前, 部員ID) => {
    // 前は何も起きなかった。低い画面では、選ぶ所が上に流れて見えない（2027-01-02）
    if (射番 === null) {
      Alert.alert('交代するところが未選択です', '先に、上で交代するところを選んでください');
      return;
    }
    if (射番 !== null && archerId) {
      (交代を書く || setSubstitution)(archerId, 射番, 名前, 部員ID);
      片付けて閉じる();
    }
  };
  // 次に開いたときに前の入力が残らないよう、空にしてから閉じる
  const 片付けて閉じる = () => {
    番号の入力を置く('');
    検索の文を置く('');
    客名の入力を置く('');
    単位を置く('立目');
    onClose();
  };
  return visible ? (
    // 戻る（と web の Esc）で閉じたときも空にする（前は前の立目と検索が残った。A42）
    <Modal
      aria-label="途中交代の設定"
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={片付けて閉じる}
    >
      <KeyboardAvoidingView behavior={IS_IOS ? 'padding' : undefined} style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={片付けて閉じる} />
        <View style={[styles.container, 低い && styles.低い窓]}>
          <View style={styles.header}>
            <TouchableOpacity onPress={片付けて閉じる} style={styles.headerBtn}>
              <Text style={styles.headerBtnTxt}>閉じる</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>途中交代の設定</Text>
            <View style={styles.headerBtn} />
          </View>
          {/* 中身は窓ごと縦に流す。中に別々の流せる箱を置くと、細い画面で */
          /* 下の相手の一覧が0pxまで潰れ、部員が1人も見えなくなる */}
          <ScrollView
            key={低い ? '低い' : '高い'}
            style={styles.content}
            contentContainerStyle={styles.中身}
            // 上の「交代するタイミング」は貼り付けたまま、下だけ流す。
            // 細い画面で相手の一覧が潰れるのを避けつつ、選んだ立目を見ながら探せる
            // 低い画面（横向き）では、貼り付けた所だけで場所が無くなり、相手を 1 人も選べなかった。貼り付けずに全部流す（12/29）
            stickyHeaderIndices={低い ? undefined : [0]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.貼り付け}>
              <Text style={styles.sectionTitle}>交代するタイミング</Text>
              <View style={styles.単位の列}>
                {['立目', '射目'].map((名) => (
                  <TouchableOpacity
                    aria-pressed={名 === 単位}
                    key={名}
                    style={[styles.単位ボタン, 名 === 単位 && styles.単位ボタン選択中]}
                    onPress={() => {
                      単位を置く(名);
                      番号の入力を置く('');
                    }}
                  >
                    <Text style={[styles.単位の字, 名 === 単位 && styles.単位の字選択中]}>{名}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {/* 番号は打ち込まずに選ぶ。記録表で人を選ぶのと同じ並びにしてある */}
              <View style={styles.番号の一覧}>
                {番号たち.map((番号) => (
                  <TouchableOpacity
                    aria-pressed={番号 === 選んだ}
                    key={String(番号)}
                    style={[styles.番号の行, 番号 === 選んだ && styles.番号の行選択中]}
                    onPress={() => 番号の入力を置く(String(番号))}
                  >
                    <Text
                      style={[styles.番号の字, 番号 === 選んだ && styles.番号の字選択中]}
                    >{`${番号}${単位}`}</Text>
                    {番号 === 選んだ ? <Icons.Ionicons name="checkmark" size={20} color={色.青} /> : null}
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.案内}>
                {射番 === null
                  ? '上から交代するところを選んでください'
                  : 立か
                    ? `${選んだ}立目（${射番 + 1}射目）から交代します`
                    : `${射番 + 1}射目から交代します`}
              </Text>
            </View>
            <Text style={styles.sectionTitle}>交代相手（メンバーまたはゲスト）</Text>
            <TextInput
              aria-label="メンバーを名前で検索"
              style={styles.searchBar}
              placeholder="名前で検索..."
              value={検索の文}
              onChangeText={検索の文を置く}
            />
            <View style={styles.guestRow}>
              <Icons.Ionicons name="person-add" size={20} color={色.青} />
              <TextInput
                aria-label="ゲスト名"
                style={styles.guestInput}
                placeholder="ゲスト名を入力"
                value={客名の入力}
                onChangeText={客名の入力を置く}
              />
              <TouchableOpacity
                style={[
                  styles.confirmBtn,
                  (!客名の入力.trim() || 射番 === null) && styles.confirmBtnDisabled,
                ]}
                onPress={() => 交代を入れる(客名の入力.trim())}
                disabled={!客名の入力.trim() || 射番 === null}
              >
                <Text style={styles.confirmTxt}>確定</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.list}>
              {学年ごと.map((組) => (
                <View key={String(組.学年)}>
                  <TouchableOpacity
                    style={styles.学年の見出し}
                    onPress={() => 学年を開け閉め(String(組.学年))}
                  >
                    <Text style={styles.学年の字}>{`${組.題} (${組.人たち.length}人)`}</Text>
                    <Icons.Ionicons
                      name={開いているか(組.学年) ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={色.灰}
                    />
                  </TouchableOpacity>
                  {(開いているか(組.学年) ? 組.人たち : []).map((部員, 順) => {
                    if (typeof 部員?.name !== 'string' || !部員.name) return null;
                    return (
                      <TouchableOpacity
                        key={typeof 部員.id === 'string' ? 部員.id : `subst-${組.学年}-${順}-${部員.name}`}
                        style={styles.memberItem}
                        onPress={() => 交代を入れる(部員.name, 部員.id)}
                      >
                        <Text style={styles.memberName}>{部員.name}</Text>
                        {/* 性別は団体の呼び方で（男子・女子／男性・女性） */}
                        <Text style={styles.memberSub}>{学.性別の名前(部員.gender)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  ) : null;
};
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  container: {
    backgroundColor: 色.地,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    height: '80%',
    paddingBottom: 30,
  },
  低い窓: { height: '94%', paddingBottom: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: 色.白,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  headerTitle: { fontSize: 17, fontWeight: 'bold' },
  headerBtn: { width: 60 },
  headerBtnTxt: { fontSize: 17, color: 色.青 },
  content: { flex: 1 },
  中身: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  // 貼り付ける側。流れる中身が下からのぞかないよう背景を敷く
  貼り付け: { backgroundColor: 色.地, paddingBottom: 4 },
  sectionTitle: {
    fontSize: 13,
    color: 色.灰,
    marginBottom: 8,
    marginLeft: 4,
  },
  単位の列: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  // 番号の一覧。人を選ぶ一覧（list / memberItem）と同じ見た目にそろえる。
  // 上に貼り付けるので、大きくなりすぎないよう高さを縛り、中は自分で流す
  //（射目にすると 8〜20 行に伸び、相手の一覧が画面の外へ押し出されていた）
  番号の一覧: {
    backgroundColor: 色.白,
    borderRadius: 10,
    marginBottom: 6,
    maxHeight: 148,
    overflow: 'scroll',
  },
  番号の行: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  番号の行選択中: { backgroundColor: 'rgba(0,122,255,0.08)' },
  番号の字: { fontSize: 16, color: 色.黒 },
  番号の字選択中: { color: 色.青, fontWeight: 'bold' },
  // 学年の見出し。人の選択（termHeader / termTitle）と同じ見た目
  学年の見出し: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 色.白,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.罫_薄い,
  },
  学年の字: { fontSize: 15, color: 色.墨_33, fontWeight: '600' },
  単位ボタン: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 色.白,
    borderWidth: 1.5,
    borderColor: 色.灰_明るい,
    alignItems: 'center',
  },
  単位ボタン選択中: { backgroundColor: 色.青, borderColor: 色.青 },
  単位の字: { fontSize: 16, fontWeight: 'bold', color: 色.青 },
  単位の字選択中: { color: 色.白 },
  案内: { fontSize: 13, color: 色.灰, marginLeft: 4, marginBottom: 24 },
  searchBar: {
    backgroundColor: 色.白,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    fontSize: 16,
    marginBottom: 12,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.白,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 16,
    gap: 8,
  },
  guestInput: { flex: 1, fontSize: 16, color: 色.黒, height: 40 },
  confirmBtn: {
    backgroundColor: 色.青,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  confirmBtnDisabled: { backgroundColor: 色.青_淡い },
  confirmTxt: { color: 色.白, fontWeight: 'bold', fontSize: 15 },
  list: { backgroundColor: 色.白, borderRadius: 10, marginBottom: 20, overflow: 'hidden' },
  memberItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
  },
  memberName: { fontSize: 16, color: 色.黒 },
  memberSub: { fontSize: 12, color: 色.灰 },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.ManualSubstitutionModal = ManualSubstitutionModal;
