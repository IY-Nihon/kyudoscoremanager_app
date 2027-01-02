'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView } = require('./rn');
const { getShadowStyle } = require('./shadowStyle');
// date-fns は使う 7 つだけを関数ごとに読む。入口をまるごと読むと 250 ほどの関数を
// まとめて束に入れていた（約 140KB。2026-12-04 本人 ⑧「起動を速くするのは小さくするだけ」）
const DateFns = {
  getDate: require('date-fns/getDate').getDate,
  getDaysInMonth: require('date-fns/getDaysInMonth').getDaysInMonth,
  getMonth: require('date-fns/getMonth').getMonth,
  getYear: require('date-fns/getYear').getYear,
  setDate: require('date-fns/setDate').setDate,
  setMonth: require('date-fns/setMonth').setMonth,
  setYear: require('date-fns/setYear').setYear,
};
const 一段の高さ = 44;
// 選んだ段（真ん中）の上下に空ける段の数。最初と最後の値も真ん中まで回せるように
const 上下の段 = 2;
/**
 * 年と月を替える。日はその月の末日までに収める。date-fns の setYear は収めないので、
 * 2/29 のまま年を替えると 3/1 になっていた（setMonth は収める）
 */
const 年月を替える = (日, 年, 月) => {
  const 一日 = DateFns.setMonth(DateFns.setYear(DateFns.setDate(日, 1), 年), 月);
  return DateFns.setDate(一日, Math.min(DateFns.getDate(日), DateFns.getDaysInMonth(一日)));
};
/**
 * まだ回し終わっていない列の値（無ければ null）も入れた日付。回した直後に「完了」を押すと、見えている値ではなく
 * 前の日付が入っていた（止まってから 0.1 秒待って値を決めるため。2027-01-02）
 */
const 途中も入れる = (日, { 年 = null, 月 = null, 日: 何日 = null } = {}) => {
  const 替えた = 年月を替える(日, 年 ?? DateFns.getYear(日), (月 ?? DateFns.getMonth(日) + 1) - 1);
  return 何日 == null ? 替えた : DateFns.setDate(替えた, Math.min(何日, DateFns.getDaysInMonth(替えた)));
};
/**
 * 回して選ぶ列（年・月・日）。止まった段の値を選ぶ。押しても選べる。
 * 手 … 窓から使う ref。途中の値（回し終わりを待っている値。無ければ null）と、やめる（回した分を捨てる）
 */
const 回す選択 = ({ data, value, onValueChange, label, flex = 1, 手 }) => {
  const 流しのref = React.useRef(null);
  // 回し終わりを待つ時計と、決めたあと落ち着くのを待つ時計。窓を閉じたら止める（閉じた窓の値を書き換えない）
  const 止まりの札 = React.useRef(null);
  const 落ち着く札 = React.useRef(null);
  const 最後の位置 = React.useRef(0);
  // 選んだ値の段まで自分で動かしている間の、行き先。動いている途中の段は、使う人が選んだものではない（「今日に設定」や
  // 段を押したすぐあとに「完了」を押すと、通り過ぎる途中の日付が入ってしまう。2027-01-02）。指・車で触ったら無しにする
  const 行き先 = React.useRef(null);
  const 段へ動かす = (番) => {
    const y = 番 * 一段の高さ;
    // いまの位置は列そのものから読む。動いた知らせ（onScroll）がまだ届いていないと、最後の位置 は古い（2027-01-02）
    const 今の位置 = 流しのref.current?.getScrollableNode?.()?.scrollTop ?? 最後の位置.current;
    行き先.current = Math.abs(今の位置 - y) > 1 ? y : null;
    流しのref.current?.scrollTo({ y, animated: true });
  };
  const 触った = () => {
    行き先.current = null;
  };
  const [指で動かし中, 指で動かし中を置く] = React.useState(false);
  const 時計を止める = () => {
    if (止まりの札.current) clearTimeout(止まりの札.current);
    if (落ち着く札.current) clearTimeout(落ち着く札.current);
    止まりの札.current = null;
    落ち着く札.current = null;
  };
  React.useEffect(() => 時計を止める, []);
  const 選んだ番 = React.useMemo(() => {
    const 番 = data.indexOf(value);
    return 番 !== -1 ? 番 : 0;
  }, [data, value]);
  React.useEffect(() => {
    if (!指で動かし中) {
      段へ動かす(選んだ番);
    }
  }, [選んだ番, 指で動かし中]);
  const 位置の番 = (縦の位置) => Math.max(0, Math.min(Math.round(縦の位置 / 一段の高さ), data.length - 1));
  手.current = {
    途中の値: () =>
      止まりの札.current && 行き先.current === null ? data[位置の番(最後の位置.current)] : null,
    やめる: () => {
      時計を止める();
      指で動かし中を置く(false);
      // 選んである段へ戻し始める。動いた知らせが「今日に設定」のあとに届く端末では、下の効果が働かず、回した値で
      // 選び直していた。今日の段が違えば、効果がそこへ動かし直す（2027-01-02）
      段へ動かす(選んだ番);
    },
  };
  const 止まった所で決める = (縦の位置) => {
    const 番 = 位置の番(縦の位置);
    段へ動かす(番);
    const 値 = data[番];
    if (値 !== value) onValueChange(値);
    if (落ち着く札.current) clearTimeout(落ち着く札.current);
    落ち着く札.current = setTimeout(() => {
      落ち着く札.current = null;
      指で動かし中を置く(false);
    }, 150);
  };
  return (
    <View style={[styles.wheelContainer, { flex }]}>
      {label ? <Text style={styles.wheelLabel}>{label}</Text> : null}
      <View style={styles.wheelClip}>
        <View style={styles.selectionIndicator} pointerEvents="none" />
        <ScrollView
          ref={流しのref}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(出来事) => {
            const 縦の位置 = 出来事.nativeEvent.contentOffset.y;
            最後の位置.current = 縦の位置;
            if (!指で動かし中) 指で動かし中を置く(true);
            if (止まりの札.current) clearTimeout(止まりの札.current);
            止まりの札.current = setTimeout(() => {
              止まりの札.current = null;
              const 先 = 行き先.current;
              行き先.current = null;
              // 自分で動かしている途中で描くのが引っかかっただけなら、選び直さない（上の効果が、選んだ値の段へ動かし直す）
              if (先 !== null && Math.abs(先 - 縦の位置) > 1) 指で動かし中を置く(false);
              else 止まった所で決める(縦の位置);
            }, 100);
          }}
          onTouchStart={触った}
          onWheel={触った}
          onScrollBeginDrag={() => 指で動かし中を置く(true)}
          onMomentumScrollBegin={() => 指で動かし中を置く(true)}
          contentContainerStyle={{ paddingVertical: 一段の高さ * 上下の段 }}
        >
          {data.map((項目, 番) => (
            <TouchableOpacity
              key={`item-${番}-${項目}`}
              style={styles.wheelItem}
              activeOpacity={0.7}
              onPress={() => {
                // 押して選んだら、回していたときの止まりの時計を消す（あとから前の位置の値で選び直さない）
                時計を止める();
                指で動かし中を置く(false);
                onValueChange(項目);
                段へ動かす(番);
              }}
            >
              <Text style={[styles.wheelItemText, 項目 === value ? styles.wheelItemTextSelected : null]}>
                {項目}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    </View>
  );
};
/** 日付を選ぶ窓（下から出る）。年・月・日を回して選び、「完了」で渡す */
const CustomCalendarModal = ({ visible, onClose, selectedDate, onSelectDate, title = '日付を選択' }) => {
  const [選んでいる日, 選んでいる日を置く] = React.useState(new Date(selectedDate));
  React.useEffect(() => {
    if (visible) 選んでいる日を置く(new Date(selectedDate));
  }, [visible, selectedDate]);
  const 手たち = { 年: React.useRef(null), 月: React.useRef(null), 日: React.useRef(null) };
  const 年の一覧 = React.useMemo(() => {
    const 今年 = DateFns.getYear(new Date());
    const 一覧 = [];
    for (let 年 = 今年 - 5; 年 <= 今年 + 5; 年++) 一覧.push(年);
    const 選んだ年 = DateFns.getYear(選んでいる日);
    if (!一覧.includes(選んだ年)) {
      一覧.push(選んだ年);
      一覧.sort((甲, 乙) => 甲 - 乙);
    }
    return 一覧;
  }, [選んでいる日]);
  const 月の一覧 = React.useMemo(() => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], []);
  const 日の一覧 = React.useMemo(() => {
    const 日数 = DateFns.getDaysInMonth(選んでいる日);
    return Array.from({ length: 日数 }, (_, 番) => 番 + 1);
  }, [DateFns.getYear(選んでいる日), DateFns.getMonth(選んでいる日)]);
  return (
    <Modal
      aria-label={title || '日付を選ぶ'}
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.dismissOverlay} activeOpacity={1} onPress={onClose} />
        <View style={styles.container}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
              <Text style={styles.cancelText}>キャンセル</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{title}</Text>
            <TouchableOpacity
              onPress={() => {
                const 途中 = Object.fromEntries(
                  Object.entries(手たち).map(([列, 手]) => [列, 手.current ? 手.current.途中の値() : null])
                );
                onSelectDate(途中も入れる(選んでいる日, 途中));
                onClose();
              }}
              style={styles.headerBtn}
            >
              <Text style={styles.confirmText}>完了</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.pickerArea}>
            <回す選択
              label="年"
              手={手たち.年}
              data={年の一覧}
              value={DateFns.getYear(選んでいる日)}
              onValueChange={(年) => 選んでいる日を置く((前) => 途中も入れる(前, { 年 }))}
              flex={1.5}
            />
            <回す選択
              label="月"
              手={手たち.月}
              data={月の一覧}
              value={DateFns.getMonth(選んでいる日) + 1}
              onValueChange={(月) => 選んでいる日を置く((前) => 途中も入れる(前, { 月 }))}
              flex={1}
            />
            <回す選択
              label="日"
              手={手たち.日}
              data={日の一覧}
              value={DateFns.getDate(選んでいる日)}
              onValueChange={(日) => 選んでいる日を置く((前) => 途中も入れる(前, { 日 }))}
              flex={1}
            />
          </View>
          <TouchableOpacity
            style={styles.todayBtn}
            onPress={() => {
              // 回している途中の列が、あとから今日の日付を書き換えないように
              for (const 手 of Object.values(手たち)) 手.current?.やめる();
              選んでいる日を置く(new Date());
            }}
          >
            <Text style={styles.todayBtnText}>今日に設定</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};
const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  dismissOverlay: Object.assign({}, StyleSheet.absoluteFillObject),
  container: Object.assign(
    {
      backgroundColor: 色.白,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingBottom: 20,
      width: '100%',
    },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: 0.1,
      shadowRadius: 10,
      elevation: 20,
    })
  ),
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 色.地,
  },
  headerBtn: { padding: 4 },
  modalTitle: { fontSize: 17, fontWeight: '600', color: 色.文字 },
  cancelText: { fontSize: 17, color: 色.灰 },
  confirmText: { fontSize: 17, fontWeight: '600', color: 色.青 },
  pickerArea: { flexDirection: 'row', height: 220, paddingHorizontal: 20, backgroundColor: 色.白 },
  wheelContainer: { height: '100%' },
  wheelLabel: {
    textAlign: 'center',
    fontSize: 12,
    color: 色.灰,
    fontWeight: 'bold',
    marginTop: 10,
    marginBottom: -10,
    zIndex: 10,
  },
  wheelClip: { flex: 1, overflow: 'hidden', justifyContent: 'center' },
  selectionIndicator: {
    position: 'absolute',
    left: 4,
    right: 4,
    top: 一段の高さ * 上下の段,
    height: 一段の高さ,
    backgroundColor: 色.地,
    borderRadius: 8,
    zIndex: 0,
  },
  wheelItem: { height: 一段の高さ, justifyContent: 'center', alignItems: 'center' },
  wheelItemText: { fontSize: 20, color: 色.灰 },
  wheelItemTextSelected: { color: 色.黒, fontWeight: '600', fontSize: 22 },
  todayBtn: {
    marginTop: 10,
    marginHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: 色.地,
    borderRadius: 12,
    alignItems: 'center',
  },
  todayBtnText: { fontSize: 16, color: 色.青, fontWeight: '600' },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.CustomCalendarModal = CustomCalendarModal;
exports.途中も入れる = 途中も入れる;
