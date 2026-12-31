'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { 変えた項目だけ, 出欠を重ねる, タグを重ねる } = require('./kawattaKoumoku');
const { HiroiSwitch } = require('./HiroiSwitch');
const { View, Modal, StyleSheet, Text, TouchableOpacity, TextInput, ScrollView, Alert } = require('./rn');
const { IS_IOS } = require('./IS_WEB');
const Icons = require('./ionicons-only');
const ExpoHaptics = require('expo-haptics');
const { CustomCalendarModal } = require('./CustomCalendarModal');

const 学 = require('./gakunen');
const { useストアの一部 } = require('./storeSlice');
const { normalizeTag, タグの見た目 } = require('./syncRules');
const { 半角にする } = require('./totonoeru');
/**
 * 記録に出ている部員の id。部員は memberId で引き、無ければ名前で引く。途中交代で入った人
 * （substitutionIds）も入れる。前は personalId 同士も比べていて、どちらも未設定（undefined）だと
 * 一致し、名簿の先頭の人が誰でも出席になった。射手の id は列の id なので部員とは比べない
 */
function 記録に出た部員のid(session, allMembers) {
  const 出 = new Set();
  const 部員たち = Array.isArray(allMembers) ? allMembers : [];
  ((session && session.archers) || []).forEach((archer) => {
    if (!archer || archer.isSeparator || archer.isTotalCalculator) return;
    const 本人 = archer.memberId
      ? 部員たち.find((member) => member.id === archer.memberId)
      : archer.name
        ? 部員たち.find((member) => member.name === archer.name)
        : null;
    if (本人) 出.add(本人.id);
    Object.values(archer.substitutionIds || {}).forEach((id) => {
      if (部員たち.some((member) => member.id === id)) 出.add(id);
    });
  });
  return [...出];
}

/** 記録のタグを、整えて重なりを除いた一覧で返す */
const 整えたタグたち = (session) =>
  Array.from(new Set(((session && session.tags) || []).map(normalizeTag).filter(Boolean)));

/** 出欠の 4 つの状態の、札の字と色（並びは札の並び） */
const 出欠の見た目 = {
  present: { label: '出席', color: 色.緑 },
  late: { label: '遅刻', color: 色.橙 },
  early: { label: '早退', color: 色.藍 },
  absent: { label: '欠席', color: 色.灰 },
};

/**
 * 履歴の記録詳細の「記録の情報を変える」窓。日付・題・メモ・タグ・射数・統計に含めるか・出欠を直す。
 * ○× や人は記録画面に載せて直す（「記録画面で直す」）
 */
const EditSessionModal = ({ visible, session, onClose, onSave }) => {
  const [題, 題を置く] = React.useState('');
  const [覚え書き, 覚え書きを置く] = React.useState('');
  const [本数, 本数を置く] = React.useState(8);
  const [統計に入れる, 統計に入れるを置く] = React.useState(true);
  const [日付, 日付を置く] = React.useState(new Date());
  const [暦を出す, 暦を出すを置く] = React.useState(false);
  const [タグたち, タグたちを置く] = React.useState([]);
  const [タグの下書き, タグの下書きを置く] = React.useState('');
  const [射数の確認, 射数の確認を出す] = React.useState(false);
  const [attendanceEdit, setAttendanceEdit] = React.useState({});
  const {
    isAdminMode,
    tagTemplates = [],
    members: membersState = [],
    alumni: alumniState = [],
  } = useストアの一部(['isAdminMode', 'tagTemplates', 'members', 'alumni']);
  const allMembers = React.useMemo(() => [...membersState, ...alumniState], [membersState, alumniState]);
  // 出席管理に並べる人：現役と、その記録で引いた人（途中交代も）。卒業生・退部した人を全員並べると、その記録に
  // 関係の無い人の行が続いて探しにくかった。すでに出席・遅刻などが付いている人は、隠すと直せないので並べる
  const 並ぶ人 = React.useMemo(() => {
    const 引いた人 = new Set(記録に出た部員のid(session, allMembers));
    const 出欠 = (session && session.attendance) || {};
    return allMembers
      .filter(
        (人) => 人 && (学.現役か(人) || 引いた人.has(人.id) || (出欠[人.id] && 出欠[人.id] !== 'absent'))
      )
      .sort(学.名簿の順に比べる);
  }, [session, allMembers]);
  // 下書きを作り直すのは、窓を開いたときと、別の記録に替わったときだけ。
  // 同じ記録が雲から届き直すと（同期で記録の一覧が入れ替わると、中身が同じでも別のオブジェクトになる）、
  // 打っている途中の題・タグ・出欠が開いたときの内容に戻っていた（2026-09-26 に e2e で踏んだ）
  const 下書きの記録 = React.useRef(null);
  // 開いたときの値。保存では、これと比べて変えた項目だけを送る（12/12 の見直し）。全部を送ると、窓を開いている間に
  // ほかの端末が直した項目（日付など）を、開いたときの古い値で戻した
  const 開いたときの値 = React.useRef({});
  // 開いたときに見せた出欠（出欠の無い記録は、出た人を出席にして見せる。それだけでは「変えた」に数えない）
  const 見せた出欠 = React.useRef({});
  React.useEffect(() => {
    if (!visible) {
      下書きの記録.current = null;
      return;
    }
    if (session && 下書きの記録.current !== session.id) {
      下書きの記録.current = session.id;
      題を置く(session.title || '');
      覚え書きを置く(session.note || '');
      // 前に開いた記録で打ちかけたタグを、別の記録へ持ち込まない
      タグの下書きを置く('');
      本数を置く(session.shotCount || 8);
      // 古い記録は includeInStats を持たない（未設定＝含める。statsRules の 集計に入れるか と同じ）。
      // そのまま置くと切りに見え、ほかを直して保存しただけで統計から外れた
      統計に入れるを置く(session.includeInStats !== false);
      日付を置く(new Date(session.date));
      タグたちを置く(整えたタグたち(session));
      // 出欠がまだ無い記録は、記録に出ている人を出席にしておく
      const 出欠 = session.attendance ? Object.assign({}, session.attendance) : {};
      if (session.archers && Object.keys(出欠).length === 0) {
        記録に出た部員のid(session, allMembers).forEach((id) => (出欠[id] = 'present'));
      }
      setAttendanceEdit(出欠);
      見せた出欠.current = 出欠;
      開いたときの値.current = {
        title: session.title || '',
        note: session.note || '',
        shotCount: session.shotCount || 8,
        includeInStats: session.includeInStats !== false,
        date: new Date(session.date).getTime(),
        tags: 整えたタグたち(session),
        // 出欠は記録に入っていた値と比べる。まだ無い記録は上で出た人を出席にして見せており、前から保存すると残した
        attendance: session.attendance || {},
      };
    }
  }, [session, visible, allMembers]);
  /** タグを 1 つ足す（整えて、同じものがあれば足さない） */
  const 足したタグたち = (文) => {
    const 整えた = normalizeTag(文);
    return 整えた && !タグたち.map(normalizeTag).includes(整えた) ? [...タグたち, 整えた] : タグたち;
  };
  const タグを足す = (文) => タグたちを置く(足したタグたち(文));
  const 下書きのタグを足す = () => {
    タグを足す(タグの下書き);
    タグの下書きを置く('');
  };
  /** 出欠をまとめて置く。ids の人を 状態 に（ほかの人はそのまま） */
  const まとめて置く = (ids, 状態) =>
    setAttendanceEdit((前) => {
      const 次 = Object.assign({}, 前);
      ids.forEach((id) => (次[id] = 状態));
      return 次;
    });
  /** 窓の今の値 */
  const 今の値 = () => ({
    title: 題,
    note: 覚え書き,
    date: 日付.getTime(),
    includeInStats: 統計に入れる,
    shotCount: 本数,
    // 打ったまま「追加」を押していないタグも入れる（前は黙って消えた。12/31）
    tags: 足したタグたち(タグの下書き),
    ...(isAdminMode ? { attendance: attendanceEdit } : null),
  });
  /** × と戻るで閉じるとき。何か変えていれば、捨ててよいかを聞く（12/31 本人） */
  const 閉じようとしたとき = () => {
    const 前 = Object.assign({}, 開いたときの値.current, { attendance: 見せた出欠.current });
    if (Object.keys(変えた項目だけ(今の値(), 前)).length === 0) {
      onClose();
      return;
    }
    Alert.alert('変えた内容を捨てますか？', '閉じると、変えた内容は保存されません。', [
      { text: '続ける', style: 'cancel' },
      { text: '捨てて閉じる', style: 'destructive', onPress: onClose },
    ]);
  };
  const 保存する = () => {
    /** @type {any} */
    const 変更 = 今の値();
    // 出欠とタグは、自分が変えた分だけを記録の今の値に重ねる（窓を開いている間にほかの端末が付けた分を消さない）
    const 今の出欠 = (session && session.attendance) || {};
    const 今のタグ = 整えたタグたち(session);
    if (変更.attendance) 変更.attendance = 出欠を重ねる(見せた出欠.current, 変更.attendance, 今の出欠);
    変更.tags = タグを重ねる(開いたときの値.current.tags || [], 変更.tags, 今のタグ);
    // 射数を変えたときだけ射手の印を作り直す。開いたときの射数と比べる（射数の入っていない記録は 8 として開くので、記録の
    // 射数と比べると、触っていないのに 8 射に切り詰めて送った）
    if (session && 本数 !== 開いたときの値.current.shotCount) {
      変更.archers = session.archers.map((射手) => {
        if (射手.isSeparator || 射手.isTotalCalculator) return 射手;
        const 印 = [...(射手.marks || [])];
        if (本数 > 印.length) {
          印.push(...Array(本数 - 印.length).fill(''));
        } else {
          印.splice(本数);
        }
        // 減らしたときは、切り捨てた射の途中交代（射番 → 氏名・id）も落とす（記録画面の射数の変更と同じ。A40）。
        // 残すと、無い射の交代が出欠や分析に数えられた
        const 範囲の交代 = (表) => {
          if (!表 || typeof 表 !== 'object') return null;
          const 残す = {};
          let 落とした = false;
          for (const 番 of Object.keys(表)) {
            if (Number(番) < 本数) 残す[番] = 表[番];
            else 落とした = true;
          }
          return 落とした ? 残す : null;
        };
        const 交代 = 範囲の交代(射手.substitutions);
        const 交代のid = 範囲の交代(射手.substitutionIds);
        return Object.assign(
          {},
          射手,
          { marks: 印 },
          // 減らしたときは、切り捨てた射の矢所も落とす（記録画面の射数の変更と同じ）
          Array.isArray(射手.arrowLocations) && 射手.arrowLocations.length > 本数
            ? { arrowLocations: 射手.arrowLocations.slice(0, 本数) }
            : null,
          交代 ? { substitutions: 交代 } : null,
          交代のid ? { substitutionIds: 交代のid } : null
        );
      });
    }
    // 保存を止められたら（オフラインで雲にある記録を直そうとした。12/12）、窓は閉じずに直した中身を残す
    // 変えていない項目は送らない（開いたときの値と同じもの。src/kawattaKoumoku.js）
    const 送る変更 = 変えた項目だけ(
      変更,
      Object.assign({}, 開いたときの値.current, { attendance: 今の出欠, tags: 今のタグ })
    );
    if (Object.keys(送る変更).length === 0) {
      onClose();
      return;
    }
    if (onSave(送る変更) === false) return;
    onClose();
    ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success);
  };
  // 射数を変えると○×が切り捨てられるか。射数の入っていない古い記録は 8 射として開くので、増やしたつもりでも
  // 入っている○×より短いことがある（記録の射数と比べていたので、確かめが出なかった。12/31）
  const 射数で消える = () =>
    本数 !== 開いたときの値.current.shotCount &&
    (本数 < 開いたときの値.current.shotCount ||
      ((session && session.archers) || []).some((射手) =>
        ((射手 && 射手.marks) || []).slice(本数).some(Boolean)
      ));
  /** 出席管理の見出しの横の、まとめて置くボタン */
  const まとめのボタン = (字, 字の色, 地, 押した) => (
    <TouchableOpacity
      style={{
        minHeight: 32,
        justifyContent: 'center',
        paddingHorizontal: 8,
        backgroundColor: 地,
        borderRadius: 8,
      }}
      onPress={押した}
    >
      <Text style={{ color: 字の色, fontSize: 12, fontWeight: 'bold' }}>{字}</Text>
    </TouchableOpacity>
  );
  return (
    <>
      <Modal
        aria-label="記録の情報を変える"
        visible={visible}
        transparent
        animationType="slide"
        onRequestClose={閉じようとしたとき}
      >
        <View style={styles.backdrop}>
          <View style={styles.container}>
            <View style={styles.header}>
              <Text style={styles.headerTitle}>記録の情報を変える</Text>
              <TouchableOpacity // 絵だけのボタン。読み上げと検査のために名を付ける
                accessible
                accessibilityRole="button"
                accessibilityLabel="閉じる"
                aria-label="閉じる"
                onPress={閉じようとしたとき}
              >
                <Icons.Ionicons name="close" size={24} color={色.黒} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }}>
              <View style={styles.body}>
                <Text style={styles.label}>日付</Text>
                <TouchableOpacity style={styles.dateSelector} onPress={() => 暦を出すを置く(true)}>
                  <Text style={styles.dateSelectorText}>
                    {`${日付.getFullYear()}年 ${日付.getMonth() + 1}月 ${日付.getDate()}日`}
                  </Text>
                  <Icons.Ionicons name="calendar-outline" size={20} color={色.青} />
                </TouchableOpacity>
                <Text style={styles.label}>タイトル</Text>
                <TextInput
                  aria-label="大会名・練習名"
                  style={styles.input}
                  value={題}
                  onChangeText={題を置く}
                  placeholder="例: 午前練習"
                />
                <Text style={styles.label}>メモ</Text>
                <TextInput
                  aria-label="練習メモ"
                  style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
                  value={覚え書き}
                  onChangeText={覚え書きを置く}
                  placeholder="練習のメモなど"
                  multiline
                />
                {isAdminMode && (
                  <>
                    <Text style={styles.label}>タグ</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      {タグたち.map((タグ, 番) => (
                        <TouchableOpacity
                          key={タグ}
                          style={styles.selectedTagChip}
                          onPress={() => タグたちを置く(タグたち.filter((_, 位置) => 位置 !== 番))}
                        >
                          <Text style={styles.selectedTagText}>{タグの見た目(タグ)}</Text>
                          <Icons.Ionicons name="close-circle" size={16} color={色.白} />
                        </TouchableOpacity>
                      ))}
                      {タグたち.length === 0 && (
                        <Text style={{ color: 色.灰_濃い, fontSize: 13, marginBottom: 4 }}>設定なし</Text>
                      )}
                    </View>
                    <View style={{ marginBottom: 16 }}>
                      <View style={styles.tagInputContainer}>
                        <TextInput
                          aria-label="タグを追加"
                          style={styles.tagInput}
                          value={タグの下書き}
                          onChangeText={タグの下書きを置く}
                          placeholder="新規追加"
                          onSubmitEditing={下書きのタグを足す}
                        />
                        <TouchableOpacity style={styles.tagAddButton} onPress={下書きのタグを足す}>
                          <Text style={styles.tagAddButtonText}>追加</Text>
                        </TouchableOpacity>
                      </View>
                      {tagTemplates.length > 0 && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          {tagTemplates.map((タグ) => (
                            <TouchableOpacity
                              key={タグ}
                              style={styles.templateTagChip}
                              onPress={() => タグを足す(タグ)}
                            >
                              <Text style={styles.templateTagText}>{タグの見た目(タグ)}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  </>
                )}
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={styles.label}
                    >{`総矢数 (現在: ${(session && session.shotCount) || 8}射)`}</Text>
                    <TextInput
                      aria-label="総矢数"
                      style={styles.input}
                      value={String(本数)}
                      // 全角の数字も読む（予測変換で全角になる）。上限は記録画面の射数と同じ 500。
                      // 打ったときだけ止める（今ある 500 を超える記録は、打ち直さなければそのまま保存する）
                      onChangeText={(文) =>
                        本数を置く(Math.min(500, parseInt(半角にする(文).replace(/\D+/g, ''), 10) || 0))
                      }
                      keyboardType="number-pad"
                    />
                  </View>
                  <View style={{ width: 20 }} />
                  <View style={{ alignItems: 'center' }}>
                    <Text style={styles.label}>統計に含める</Text>
                    <HiroiSwitch
                      aria-label="統計に含める"
                      value={統計に入れる}
                      onValueChange={統計に入れるを置く}
                      trackColor={{ false: 色.スイッチの地, true: 色.緑 }}
                    />
                  </View>
                </View>
                {isAdminMode && 並ぶ人.length > 0 && (
                  <>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 6,
                      }}
                    >
                      <Text style={styles.label}>出席管理</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {まとめのボタン('記録にいる人を出席', 色.青_2196, 色.青の地_5, () =>
                          まとめて置く(記録に出た部員のid(session, allMembers), 'present')
                        )}
                        {/* 全員は、並べている人の全員（卒業生や退部した人まで出席にしない） */}
                        {まとめのボタン('全員出席', 色.緑_濃い, 色.緑の地, () =>
                          まとめて置く(
                            並ぶ人.map((部員) => 部員.id),
                            'present'
                          )
                        )}
                        {まとめのボタン('全員欠席', 色.灰_濃い, 色.地, () =>
                          まとめて置く(
                            並ぶ人.map((部員) => 部員.id),
                            'absent'
                          )
                        )}
                      </View>
                    </View>
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: 色.地_濃い,
                        borderRadius: 10,
                        marginBottom: 16,
                        overflow: 'hidden',
                      }}
                    >
                      {並ぶ人.map((member, idx) => {
                        const いまの状態 = attendanceEdit[member.id] || 'absent';
                        return (
                          <View
                            key={member.id}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              paddingVertical: 10,
                              paddingHorizontal: 12,
                              backgroundColor: idx % 2 === 0 ? 色.地_FAFAFA : 色.白,
                              borderBottomWidth: idx < 並ぶ人.length - 1 ? 1 : 0,
                              borderBottomColor: 色.地_濃い,
                            }}
                          >
                            <Text style={{ fontSize: 14, color: 色.文字, flex: 1 }}>
                              {member.name || member.personalId || member.id}
                              <Text style={{ fontSize: 11, color: 色.灰, marginLeft: 4 }}>
                                ({学.学年の名前(member)})
                              </Text>
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 4 }}>
                              {Object.entries(出欠の見た目).map(([状態, 見た目]) => {
                                const active = いまの状態 === 状態;
                                return (
                                  <TouchableOpacity
                                    key={状態}
                                    aria-pressed={active}
                                    onPress={() =>
                                      setAttendanceEdit((前) => Object.assign({}, 前, { [member.id]: 状態 }))
                                    }
                                    style={{
                                      // 指で押しやすい高さ（前は 25px。12/29 本人「高さ 32px」）
                                      minHeight: 32,
                                      justifyContent: 'center',
                                      paddingHorizontal: 6,
                                      borderRadius: 6,
                                      backgroundColor: active ? 見た目.color : 色.地,
                                      minWidth: 40,
                                      alignItems: 'center',
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 12,
                                        fontWeight: 'bold',
                                        color: active ? 色.白 : 色.灰_濃い,
                                      }}
                                    >
                                      {見た目.label}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </>
                )}
              </View>
            </ScrollView>
            <TouchableOpacity
              // 射数が空や 0 のまま保存すると、全員の○×が消える。1 射以上のときだけ押せる
              style={[styles.saveButton, !(本数 >= 1) && { opacity: 0.4 }]}
              disabled={!(本数 >= 1)}
              onPress={() => {
                if (!(本数 >= 1)) return;
                if (射数で消える()) 射数の確認を出す(true);
                else 保存する();
              }}
            >
              <Text style={styles.saveButtonText}>変更を保存</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <CustomCalendarModal
        visible={暦を出す}
        selectedDate={日付}
        onSelectDate={日付を置く}
        onClose={() => 暦を出すを置く(false)}
      />
      <Modal
        aria-label="射数の変更"
        visible={射数の確認}
        transparent
        animationType="fade"
        onRequestClose={() => 射数の確認を出す(false)}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>射数の変更</Text>
            <Text style={styles.confirmMessage}>
              射数を減らすと、減らした分の○×記録が削除されます。よろしいですか？
            </Text>
            <View style={styles.confirmButtons}>
              <TouchableOpacity
                style={[styles.confirmBtn, { backgroundColor: 色.地 }]}
                onPress={() => 射数の確認を出す(false)}
              >
                <Text style={{ color: 色.青, fontWeight: 'bold' }}>キャンセル</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, { backgroundColor: 色.赤 }]}
                onPress={() => {
                  射数の確認を出す(false);
                  保存する();
                }}
              >
                <Text style={{ color: 色.白, fontWeight: 'bold' }}>変更する</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
};
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  container: {
    backgroundColor: 色.白,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.罫,
    paddingBottom: 10,
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold' },
  body: { marginBottom: 20 },
  label: { fontSize: 14, color: 色.墨_66, marginBottom: 6, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: 色.罫,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
    marginBottom: 16,
    backgroundColor: 色.地_FAFAFA,
  },
  dateSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 色.罫,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    backgroundColor: 色.地_FAFAFA,
  },
  dateSelectorText: { fontSize: 16, color: 色.黒 },
  selectedTagChip: {
    backgroundColor: 色.青,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
    gap: 4,
  },
  selectedTagText: { color: 色.白, fontSize: 13 },
  tagInputContainer: { flexDirection: 'row', gap: 8 },
  tagInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: 色.罫,
    borderRadius: 8,
    padding: 8,
    fontSize: 14,
    backgroundColor: 色.地_FAFAFA,
  },
  tagAddButton: {
    backgroundColor: 色.緑,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  tagAddButtonText: { color: 色.白, fontWeight: 'bold' },
  templateTagChip: {
    backgroundColor: 色.地_濃い,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  templateTagText: { color: 色.文字_二, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 16 },
  saveButton: {
    backgroundColor: 色.青,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: IS_IOS ? 20 : 0,
  },
  saveButtonText: { color: 色.白, fontSize: 18, fontWeight: 'bold' },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBox: { width: '85%', backgroundColor: 色.白, borderRadius: 14, padding: 24, alignItems: 'center' },
  confirmTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  confirmMessage: { fontSize: 14, color: 色.文字_二, textAlign: 'center', marginBottom: 24 },
  confirmButtons: { flexDirection: 'row', width: '100%', gap: 12 },
  confirmBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.EditSessionModal = EditSessionModal;
