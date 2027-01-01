'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { TouchableOpacity, Text, View, Modal, ScrollView, StyleSheet, useWindowDimensions } = require('./rn');

const { useストアの一部 } = require('./storeSlice');

// 出欠の自動判定。交代で入った人も数えるため、決まりは切り出してある
const { 最終確認の初めの印 } = require('./attendanceRules');
const 学 = require('./gakunen');
const { use団体の決まり } = require('./useGakunen');
/** 出席・遅刻・早退・欠席のボタン。画面の部品の中で定義すると、押すたびに全員の分が作り直され、キーボードの位置が外れた（12/31） */
const StatusButton = ({ status, current, label, color, onPress }) => {
  const isActive = current === status;
  return (
    <TouchableOpacity
      aria-pressed={isActive}
      onPress={() => onPress(status)}
      style={[styles.statusBtn, isActive && { backgroundColor: color, borderColor: color }]}
    >
      <Text style={[styles.statusBtnText, isActive && { color: 色.白 }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const AttendanceCheckModal = ({ visible, onClose, onConfirm, onDismiss }) => {
  // 低い画面（横向き）では、題と縦に並ぶ 2 つのボタンで場所が無くなり、参加者が 1 人も見えなかった。
  // 余白を詰めて、ボタンを横に並べる（12/29）
  const { width: 画面の幅, height: 画面の高さ } = useWindowDimensions();
  const 低い = 画面の高さ < 480;
  // 幅 320 ほどの端末では、ボタンと並べると名前が 3 行に折れた。名前の下の段に移す（2027-01-02 本人）
  const 狭い = 画面の幅 < 360;
  const {
    members,
    archers,
    divisions: 区分たち,
    useTerm: 期を使う,
  } = useストアの一部(['members', 'archers', 'divisions', 'useTerm']);
  const 決まり = use団体の決まり();
  const [attendance, setAttendance] = React.useState({});
  // 開いたときの印。どちらの段に並べるかはこれで決める。いまの印で決めると、「欠席」を押したとたんに行が下の段へ移り、
  // 続けて別の人を押し間違えた（2027-01-02 本人。案の絵を見て決めた）
  const [初めの印, 初めの印を置く] = React.useState({});
  // 組み直すのは開いたときだけ。前は名簿や盤面が動くたび（ライブで相手が ○× を入れるたび）に組み直し、
  // 窓で直した出欠の印が戻った（A36）。開いたときの名簿と盤面は、ここで読む
  const いまの名簿と盤面 = React.useRef({ members, archers });
  いまの名簿と盤面.current = { members, archers };
  React.useEffect(() => {
    if (visible) {
      const { members, archers } = いまの名簿と盤面.current;
      const 印 = 最終確認の初めの印(members, archers);
      初めの印を置く(印);
      setAttendance(印);
    }
  }, [visible]);
  const updateStatus = (memberId, status) => {
    setAttendance((prev) => {
      const next = { ...prev };
      next[memberId] = status;
      return next;
    });
  };
  const sortMembers = (甲, 乙) => {
    // 1. 学年順 (1→4年、その他、卒業生は末尾)
    const 学年の差 = 学.学年の順(甲) - 学.学年の順(乙);
    if (学年の差) return 学年の差;
    // 2. 男女順 (男子→女子→未設定)
    const genderOrder = (性別) => {
      const 整えた = (性別 || '').trim();
      if (整えた === '男子') return 0;
      if (整えた === '女子') return 1;
      return 2;
    };
    const genderDiff = genderOrder(甲.gender) - genderOrder(乙.gender);
    if (genderDiff !== 0) return genderDiff;
    // 3. あいうえお順
    return (甲.name || '').localeCompare(乙.name || '', 'ja');
  };
  // 並べるのは印のある人（現役と、立っていた人）だけ
  const attendingMembers = members
    .filter((部員) => 初めの印[部員.id] && 初めの印[部員.id] !== 'absent')
    .sort(sortMembers);
  const absentMembers = members.filter((部員) => 初めの印[部員.id] === 'absent').sort(sortMembers);
  // 見出しの人数は、いま押してある印で数える（行は動かさない。2027-01-02 本人）
  const 並べた人 = [...attendingMembers, ...absentMembers];
  const 来る人数 = 並べた人.filter((部員) => attendance[部員.id] && attendance[部員.id] !== 'absent').length;
  const renderMemberItem = (部員) => (
    <View key={部員.id} style={[styles.memberRow, 狭い && styles.狭い行]}>
      <View style={[styles.memberNameContainer, 狭い && styles.狭い名前]}>
        <View style={styles.nameRow}>
          <Text
            aria-hidden
            style={[
              styles.genderDot,
              { color: 部員.gender === '男子' ? 色.青 : 部員.gender === '女子' ? 色.桃 : 色.灰 },
            ]}
          >
            ●
          </Text>
          <Text style={styles.memberName}>{部員.name}</Text>
        </View>
        {/* 出欠・メンバーの一覧と同じ行。前は、期を使わない団体にも期を、学年の無い会にも「男子」を出していた（12/31） */}
        <Text style={styles.memberSub}>{学.人の説明(部員, 決まり, { 期を使う, 区分たち })}</Text>
      </View>
      <View style={[styles.statusGroup, 狭い && styles.狭いボタンの段]}>
        <StatusButton
          onPress={(印) => updateStatus(部員.id, 印)}
          status="present"
          current={attendance[部員.id]}
          label="出席"
          color={色.緑}
        />
        <StatusButton
          onPress={(印) => updateStatus(部員.id, 印)}
          status="late"
          current={attendance[部員.id]}
          label="遅刻"
          color={色.橙}
        />
        <StatusButton
          onPress={(印) => updateStatus(部員.id, 印)}
          status="early"
          current={attendance[部員.id]}
          label="早退"
          color={色.藍}
        />
        <StatusButton
          onPress={(印) => updateStatus(部員.id, 印)}
          status="absent"
          current={attendance[部員.id]}
          label="欠席"
          color={色.灰}
        />
      </View>
    </View>
  );
  return (
    <Modal
      aria-label="出欠の最終確認"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View style={[styles.overlay, 低い && { padding: 8 }]}>
        <View style={[styles.container, 低い && styles.低い窓]}>
          <View style={[styles.header, 低い && { marginBottom: 4 }]}>
            <Text style={styles.headerTitle}>出欠の最終確認</Text>
            <Text style={styles.subTitle}>遅刻・早退などの詳細がありませんか？</Text>
          </View>
          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
            <Text style={styles.sectionTitle}>{`参加者 ${来る人数}人`}</Text>
            {attendingMembers.length > 0 ? (
              attendingMembers.map(renderMemberItem)
            ) : (
              <Text style={styles.emptyText}>記録に参加者がありません</Text>
            )}
            {absentMembers.length ? (
              <>
                <View style={styles.separator} />
                <Text style={styles.sectionTitle}>{`その他のメンバー ${並べた人.length - 来る人数}人`}</Text>
                {absentMembers.map(renderMemberItem)}
              </>
            ) : null}
          </ScrollView>
          <View style={[styles.footer, 低い && styles.低い下]}>
            <TouchableOpacity
              style={[styles.confirmBtn, 低い && { flex: 1 }]}
              onPress={() => onConfirm(attendance)}
            >
              <Text style={styles.confirmBtnText}>出欠を確定して次へ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.cancelBtn, 低い && { flex: 1 }]} onPress={onClose}>
              <Text style={styles.cancelBtnText}>キャンセル</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    width: '100%',
    maxWidth: 600,
    maxHeight: '90%',
    backgroundColor: 色.白,
    borderRadius: 20,
    padding: 20,
  },
  header: { marginBottom: 15, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: 色.黒 },
  subTitle: { fontSize: 13, color: 色.灰, marginTop: 4, textAlign: 'center' },
  scroll: { flex: 1 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: 色.灰,
    marginBottom: 8,
    marginTop: 10,
    textTransform: 'uppercase',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.地_濃い,
  },
  memberNameContainer: { flex: 1, marginRight: 10 },
  狭い行: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  狭い名前: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginRight: 0 },
  狭いボタンの段: { justifyContent: 'flex-end' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  genderDot: { fontSize: 10 },
  memberName: { fontSize: 16, color: 色.黒, fontWeight: 'bold' },
  memberSub: { fontSize: 11, color: 色.灰 },
  statusGroup: { flexDirection: 'row', gap: 4 },
  statusBtn: {
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 色.地_濃い,
    minWidth: 42,
    alignItems: 'center',
  },
  statusBtnText: { fontSize: 11, color: 色.墨_66, fontWeight: 'bold' },
  emptyText: { textAlign: 'center', color: 色.灰_濃い, paddingVertical: 20, fontSize: 14 },
  separator: { height: 1, backgroundColor: 色.地_濃い, marginVertical: 15 },
  footer: { marginTop: 20, gap: 10 },
  低い窓: { maxHeight: '100%', padding: 12 },
  低い下: { marginTop: 8, flexDirection: 'row-reverse' },
  confirmBtn: { backgroundColor: 色.青, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  confirmBtnText: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center' },
  cancelBtnText: { color: 色.青, fontSize: 16, fontWeight: '600' },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.AttendanceCheckModal = AttendanceCheckModal;
