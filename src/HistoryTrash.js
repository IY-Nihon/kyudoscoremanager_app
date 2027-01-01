'use strict';

const { 色 } = require('./iro.js');
const { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, Alert, Pressable } = require('./rn');
const { IS_WEB } = require('./IS_WEB');
const { useScoreStore } = require('./useScoreStore');
const { まだゴミ箱に在る } = require('./syncRules');
const { 押しやすく } = require('./oshiyasuku');
const Icons = require('./ionicons-only');
const ExpoHaptics = require('expo-haptics');

/** 戻した・完全に消したあとの短い知らせ（帯。前は何も出なかった。2027-01-01 本人） */
const 知らせる = (件数, したこと) =>
  Alert.alert(
    '',
    件数 ? `${件数}件の記録を${したこと}` : 'この記録は、ほかの端末で先に戻されたか、削除されています'
  );
/** ids（省くと全部）のうち、いまゴミ箱に在る数。選んでから押すまでのあいだに、ほかの端末が戻す・消すことがある */
const ゴミ箱に在る数 = (ids) => {
  const { trash, sessions } = useScoreStore.getState();
  return まだゴミ箱に在る(trash, sessions, ids).length;
};

/**
 * 履歴画面の「ゴミ箱」の窓（2026-10-05 に HistoryScreen.js から切り出した。動きは変えていない）。
 * 消した記録の一覧。中身を見る・戻す・選んでまとめて消す。窓の開け閉めと選んでいるものは履歴画面が持つ
 * （まとめて戻す・消すは、ここから店の restoreTrashItems・deleteTrashItems を呼ぶ）
 */
const ゴミ箱の中身の窓 = ({
  trash,
  setHistoryViewMode,
  setSelectedHistorySessionId,
  restoreSession,
  emptyTrash,
  ゴミ箱の窓,
  ゴミ箱の窓を出す,
  ゴミ箱を編集中,
  ゴミ箱を編集中を置く,
  ゴミ箱で選んだ,
  ゴミ箱で選んだを置く,
  setゴミ箱の記録,
  ゴミ箱の選択を切り替える,
}) => {
  // 閉じたら、選んでいる最中（編集）と選んだものを戻す。残すと、次に開いたとき前の選びのまま「削除」が押せた
  const 閉じる = () => {
    ゴミ箱の窓を出す(false);
    ゴミ箱を編集中を置く(false);
    ゴミ箱で選んだを置く(new Set());
  };
  return (
    <Modal aria-label="ゴミ箱" visible={ゴミ箱の窓} transparent animationType="slide" onRequestClose={閉じる}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.2)',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: '90%',
            height: '80%',
            backgroundColor: 色.地,
            borderRadius: 12,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingHorizontal: 16,
              paddingTop: 16,
              paddingBottom: 8,
            }}
          >
            <TouchableOpacity
              style={押しやすく}
              onPress={() => {
                ゴミ箱を編集中を置く(!ゴミ箱を編集中);
                ゴミ箱で選んだを置く(new Set());
              }}
            >
              <Text style={{ fontSize: 16, color: 色.青, fontWeight: '500' }}>
                {ゴミ箱を編集中 ? '完了' : '編集'}
              </Text>
            </TouchableOpacity>
            {ゴミ箱を編集中 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                <TouchableOpacity
                  style={押しやすく}
                  onPress={() => {
                    if (ゴミ箱で選んだ.size === 0) return;
                    // まとめて戻す。1件ずつ待つと、通信できないときに
                    // 1件目の送信が終わらず、残りが戻らないまま画面も
                    // 反応しなくなる。
                    const 戻すID = Array.from(ゴミ箱で選んだ);
                    const 戻る数 = ゴミ箱に在る数(戻すID);
                    useScoreStore.getState().restoreTrashItems(戻すID);
                    知らせる(戻る数, '戻しました');
                    ゴミ箱で選んだを置く(new Set());
                    ゴミ箱を編集中を置く(false);
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      color: ゴミ箱で選んだ.size > 0 ? 色.青 : 色.区切り,
                      fontWeight: '500',
                    }}
                  >
                    復元
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.6}
                  style={押しやすく}
                  onPress={() => {
                    if (ゴミ箱で選んだ.size === 0) return;
                    const 消す = () => {
                      const 消すID = Array.from(ゴミ箱で選んだ);
                      const 消える数 = ゴミ箱に在る数(消すID);
                      useScoreStore.getState().deleteTrashItems(消すID);
                      ゴミ箱で選んだを置く(new Set());
                      ゴミ箱を編集中を置く(false);
                      if (trash.length - 消える数 <= 0) ゴミ箱の窓を出す(false);
                      知らせる(消える数, '完全に削除しました');
                    };
                    Alert.alert('完全に削除', '選択したゴミ箱の記録を完全に削除します。よろしいですか？', [
                      { text: 'キャンセル', style: 'cancel' },
                      { text: '削除', style: 'destructive', onPress: 消す },
                    ]);
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      color: ゴミ箱で選んだ.size > 0 ? 色.赤 : 色.区切り,
                      fontWeight: '500',
                    }}
                  >
                    削除
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                <TouchableOpacity
                  style={押しやすく}
                  onPress={() => {
                    if (trash.length !== 0)
                      Alert.alert(
                        'ゴミ箱を空にする',
                        'ゴミ箱内のすべての記録を完全に削除します。よろしいですか？',
                        [
                          { text: 'キャンセル', style: 'cancel' },
                          {
                            text: '空にする',
                            style: 'destructive',
                            onPress: () => {
                              const 消える数 = ゴミ箱に在る数();
                              emptyTrash();
                              ゴミ箱の窓を出す(false);
                              知らせる(消える数, '完全に削除しました');
                            },
                          },
                        ]
                      );
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      color: trash.length > 0 ? 色.赤 : 色.区切り,
                      fontWeight: '500',
                    }}
                  >
                    すべて削除
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity aria-label="閉じる" style={押しやすく} onPress={閉じる}>
                  <Icons.Ionicons name="close" size={24} color={色.黒} />
                </TouchableOpacity>
              </View>
            )}
          </View>
          <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <Text style={{ fontSize: 32, fontWeight: 'bold' }}>ゴミ箱</Text>
          </View>
          <View style={{ paddingHorizontal: 16, flex: 1 }}>
            <View
              style={{
                backgroundColor: 色.白,
                borderRadius: 10,
                overflow: 'hidden',
                paddingHorizontal: 16,
                flex: 1,
              }}
            >
              <FlatList
                data={trash}
                keyExtractor={(記録) => 記録.id}
                ItemSeparatorComponent={() => (
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 色.地_濃い }} />
                )}
                ListEmptyComponent={
                  <Text style={{ textAlign: 'center', color: 色.灰, paddingVertical: 40, fontSize: 16 }}>
                    ゴミ箱は空です
                  </Text>
                }
                renderItem={({ item: 記録 }) => {
                  const 日付 = new Date(記録.date);
                  const 日付の文 = `${日付.getFullYear()}年${日付.getMonth() + 1}月${日付.getDate()}日`;
                  // 押すと中身を見られる（見るだけ）。選んでいる最中は選ぶ・外すに使う
                  return (
                    <Pressable
                      testID={`ゴミ箱の記録-${記録.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={ゴミ箱を編集中 ? `${日付の文} を選ぶ` : `${日付の文} の記録を見る`}
                      aria-label={ゴミ箱を編集中 ? `${日付の文} を選ぶ` : `${日付の文} の記録を見る`}
                      aria-pressed={ゴミ箱を編集中 ? ゴミ箱で選んだ.has(記録.id) : undefined}
                      onPress={() => {
                        if (ゴミ箱を編集中) {
                          ゴミ箱の選択を切り替える(記録.id);
                          return;
                        }
                        setゴミ箱の記録(記録.id);
                        setSelectedHistorySessionId(記録.id);
                        setHistoryViewMode('detail');
                        ゴミ箱の窓を出す(false);
                        ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light);
                      }}
                      style={({ hovered }) => [
                        {
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingVertical: 14,
                        },
                        hovered && { backgroundColor: 'rgba(0,122,255,0.05)' },
                        IS_WEB && { cursor: 'pointer' },
                      ]}
                    >
                      {ゴミ箱を編集中 && (
                        // 印だけ。押すのは行ぜんぶ（行の中に別のボタンを置くと、読み上げで二重になる）
                        <View style={{ marginRight: 12, paddingVertical: 4 }}>
                          <Icons.Ionicons
                            name={ゴミ箱で選んだ.has(記録.id) ? 'checkmark-circle' : 'ellipse-outline'}
                            size={22}
                            color={ゴミ箱で選んだ.has(記録.id) ? 色.青 : 色.灰_薄い}
                          />
                        </View>
                      )}
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={{ fontSize: 16, fontWeight: 'bold', color: 色.黒 }}>
                          {日付の文} {記録.title ? `[${記録.title}]` : ''}
                        </Text>
                        {!!記録.note && (
                          <Text style={{ fontSize: 12, color: 色.黒, marginTop: 4 }} numberOfLines={1}>
                            {記録.note}
                          </Text>
                        )}
                      </View>
                      {!ゴミ箱を編集中 && (
                        <TouchableOpacity
                          style={押しやすく}
                          onPress={() => {
                            restoreSession(記録.id);
                            知らせる(1, '戻しました');
                          }}
                        >
                          <Text style={{ color: 色.青, fontSize: 16, fontWeight: '500' }}>復元</Text>
                        </TouchableOpacity>
                      )}
                      {!ゴミ箱を編集中 && (
                        <Icons.Ionicons
                          name="chevron-forward"
                          size={18}
                          color={色.灰_薄い}
                          style={{ marginLeft: 8 }}
                        />
                      )}
                    </Pressable>
                  );
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

module.exports = { ゴミ箱の中身の窓, 知らせる, ゴミ箱に在る数 };
