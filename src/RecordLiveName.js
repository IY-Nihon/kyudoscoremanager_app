'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { View, ScrollView, Text, Modal, TextInput, Alert, TouchableOpacity } = require('./rn');
const { useScoreStore, ライブ名に使えない字 } = require('./useScoreStore');
const { ライブの止めの札 } = require('./RecordLiveJoin');
const 役の決まり = require('./yaku');
const ExpoHaptics = require('expo-haptics');
const Icons = require('./ionicons-only');

/**
 * 記録画面の「ライブの名前」の窓（2026-10-05 に RecordScreen.js から切り出した）。
 * ライブを始めるときは名前を打って決め、入るときは開いているライブの一覧から選ぶ。
 * 開いているライブの一覧（liveSessionsList）はこの窓の中だけで読む。記録画面ぜんぶが一覧の変化で描き直さないように
 */
const ライブ名を決める窓 = ({
  archers,
  ライブの種類,
  ライブ名の下書き,
  ライブ名の下書きを置く,
  ライブ名の窓,
  ライブ名の窓を出す,
  参加のしかたを聞くを置く,
  確認を置く,
  知らせる,
}) => {
  const ライブの一覧 = useScoreStore((状態) => 状態.liveSessionsList);
  // 記録を付けられない役・見るだけで入っている人には、ライブの削除のボタンを出さない（2026-12-03 本人）
  const 消せない = useScoreStore((状態) => 役の決まり.役で付けられないか(状態) || !!状態.写しを見ているか);
  const [ライブ名の注意, ライブ名の注意を置く] = React.useState(null);
  // 続けて押されても 1 回だけ始める（窓が閉じる描き直しの前に 2 回目が届くと、startLiveSync が 2 本重なる）
  const 始めている = React.useRef(false);
  // 始めている途中で窓を閉じたか。閉じたのにライブが始まっていた（2027-01-02）
  const 開いた回 = React.useRef(0);
  // 窓は閉じても残っている。前に出した注意を、開き直したときに見せない（2027-01-02）
  React.useEffect(() => {
    開いた回.current++;
    if (ライブ名の窓) ライブ名の注意を置く(null);
  }, [ライブ名の窓, ライブの種類]);
  const 一覧を更新 = async () => {
    const 読めた = await useScoreStore.getState().fetchActiveLiveSessions();
    知らせる(読めた ? '更新しました' : '一覧を更新できませんでした');
  };
  const 消す = async (名前) => {
    const 結果 = await useScoreStore.getState().deleteLiveSession(名前);
    if (結果 === '消せない')
      return ライブ名の注意を置く('ライブを削除できませんでした。少し待ってからもう一度お試しください。');
    if (結果 === '届いていない')
      ライブ名の注意を置く('電波が届いていないようです。アプリを開いたまま電波が戻ると削除されます。');
    // 消したライブを選んだまま「決定」を押せないように
    ライブ名の下書きを置く((前) => (前 === 名前 ? '' : 前));
  };
  return (
    <Modal aria-label={ライブの種類 === 'host' ? 'ライブを開始' : 'ライブに参加'}
      visible={ライブ名の窓}
      transparent
      animationType="fade"
      onRequestClose={() => ライブ名の窓を出す(false)}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.4)',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: 300,
            backgroundColor: 色.白,
            borderRadius: 12,
            padding: 20,
            alignItems: 'center',
            maxHeight: '94%',
          }}
        >
          <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 12 }}>
            {ライブの種類 === 'host' ? 'ライブを開始' : 'ライブに参加'}
          </Text>
          <ライブの止めの札 style={{ marginBottom: 16 }} />
          {ライブの種類 === 'host' ? (
            <>
              <Text style={{ fontSize: 14, color: 色.墨_66, marginBottom: 16 }}>
                セッション名を入力してください
              </Text>
              <TextInput
                aria-label="セッション名"
                style={{
                  width: '100%',
                  borderWidth: 1,
                  borderColor: 色.罫,
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 16,
                  marginBottom: 20,
                }}
                value={ライブ名の下書き}
                // 名前を直したら注意書きも消す。残すと、直したのに
                // 「使えません」が出たままで、何が悪いのか分からない
                onChangeText={(文) => {
                  ライブ名の下書きを置く(文);
                  ライブ名の注意を置く(null);
                }}
                placeholder="session_name_123"
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
              />
            </>
          ) : (
            // 縮められるように（flexShrink）。無いと、ライブがいくつもある低い画面で「決定」が画面の外に出て押せない（12/29）
            <View style={{ width: '100%', flexShrink: 1, minHeight: 0 }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: 14, color: 色.墨_66 }}>アクティブなセッション一覧</Text>
                <TouchableOpacity aria-label="一覧を更新"
                  onPress={一覧を更新}
                >
                  <Icons.Ionicons name="refresh" size={20} color={色.青} />
                </TouchableOpacity>
              </View>
              <ScrollView style={{ width: '100%', maxHeight: 300, marginBottom: 20, flexShrink: 1 }}>
                {Array.isArray(ライブの一覧) && ライブの一覧.length !== 0 ? (
                  ライブの一覧.map((名前) => (
                    <View
                      key={`live-session-${名前}`}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderBottomWidth: 1,
                        borderBottomColor: 色.罫_薄い,
                        backgroundColor: ライブ名の下書き === 名前 ? 色.青の地_2 : 色.白,
                      }}
                    >
                      <TouchableOpacity
                        style={{ flex: 1, padding: 16 }}
                        // 選び直したら注意書きも消す（入力欄と揃える）
                        onPress={() => {
                          ライブ名の下書きを置く(名前);
                          ライブ名の注意を置く(null);
                        }}
                      >
                        <Text style={{ fontSize: 16, color: 色.墨_33 }}>{名前}</Text>
                      </TouchableOpacity>
                      {消せない ? null : (
                        <TouchableOpacity
                          style={{ padding: 16 }}
                          onPress={() => {
                            Alert.alert('セッション削除', `セッション「${名前}」を完全に削除しますか？`, [
                              { text: 'キャンセル', style: 'cancel' },
                              {
                                text: '削除',
                                style: 'destructive',
                                onPress: () => 消す(名前),
                              },
                            ]);
                          }}
                          // 絵だけのボタン。読み上げにはアイコンの字しか渡らないので名前を付ける
                          accessible
                          accessibilityRole="button"
                          accessibilityLabel="このライブを削除"
                          aria-label="このライブを削除"
                        >
                          <Icons.Ionicons name="trash-outline" size={20} color={色.赤} />
                        </TouchableOpacity>
                      )}
                    </View>
                  ))
                ) : (
                  <Text style={{ textAlign: 'center', color: 色.墨_88, padding: 20 }}>
                    現在アクティブな記録はありません
                  </Text>
                )}
              </ScrollView>
            </View>
          )}
          {/* 注意は始めるときも入るときも出す（前は始めるときだけ描いていて、入るときの
                「見つかりませんでした」が出ず、決定を押しても何も起きないように見えた） */}
          {ライブ名の注意 && (
            <Text
              style={{
                color: 色.赤,
                fontSize: 13,
                textAlign: 'center',
                marginBottom: 12,
                fontWeight: 'bold',
              }}
            >
              {ライブ名の注意}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
            <TouchableOpacity
              style={{
                flex: 1,
                padding: 12,
                borderRadius: 8,
                backgroundColor: 色.地,
                alignItems: 'center',
              }}
              onPress={() => ライブ名の窓を出す(false)}
            >
              <Text style={{ fontSize: 16, color: 色.青, fontWeight: 'bold' }}>キャンセル</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{
                flex: 1,
                padding: 12,
                borderRadius: 8,
                backgroundColor: ライブ名の下書き.trim() ? 色.青 : 色.罫,
                alignItems: 'center',
              }}
              onPress={async () => {
                if (!ライブ名の下書き.trim()) return;
                const 名前 = ライブ名の下書き.trim();
                // Realtime Database の枝の名前に使えない字を弾く。
                // とくに「/」は例外にならず階層の区切りとして通ってしまい、
                // 「5/8」のような日付を入れると 5 の下に 8 が作られる。
                // そうなると参加一覧にも出ず、参加も削除もできないライブが残る
                const 使えない字 = ライブ名に使えない字(名前);
                if (使えない字) {
                  ライブ名の注意を置く(`ライブ名に ${使えない字} は使えません。別の名前を入力してください。`);
                  ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy);
                  return;
                }
                ライブ名の注意を置く(null);
                const この回 = 開いた回.current;
                const やめたか = () => 開いた回.current !== この回;
                // 運営者が止めている。わけは、上の札に出ている
                const 止め = await useScoreStore.getState().ライブの止めを確かめる();
                if (やめたか()) return;
                if (止め) {
                  ライブ名の注意を置く(ライブの種類 === 'host' ? 'いまは始められません。' : 'いまは参加できません。');
                  ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy);
                  return;
                }
                if (ライブの種類 === 'host') {
                  if (始めている.current) return;
                  始めている.current = true;
                  try {
                    知らせる('ライブを開始しています...');
                    const 結果 = await useScoreStore.getState().startLiveSync(名前, null, やめたか);
                    if (結果 === 'やめた' || (やめたか() && 結果 !== '開始した')) return;
                    if (結果 === '開始した') {
                      ライブ名の窓を出す(false);
                      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success);
                      return;
                    }
                    // 「同名あり」と「確かめられなかった」を区別する。
                    // 元はどちらも「既に使用されています」と出していて、
                    // 通信が乱れただけのときに誤った案内になっていた
                    ライブ名の注意を置く(
                      結果 === '同名あり'
                        ? `'${名前}' は既に使用されています。別の名前を入力してください。`
                        : 結果 === '付けられない'
                          ? 'いまの役では記録を付けられないため、ライブを始められません。'
                          : 結果 === '止めている'
                            ? 'いまは始められません。'
                            : '通信が不安定なため開始できませんでした。電波の良い場所でもう一度お試しください。'
                    );
                    ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy);
                    return;
                  } finally {
                    始めている.current = false;
                  }
                }
                if (ライブの種類 === 'join') {
                  if (!useScoreStore.getState().liveSessionsList.includes(名前)) {
                    ライブ名の注意を置く(`'${名前}' というセッションは見つかりませんでした。`);
                    return;
                  }
                  // 参加のしかた（記録する／見るだけ）を画面の中の窓で選ぶ。見るだけなら盤面を書き換えない
                  const 聞く = () => 参加のしかたを聞くを置く(名前);
                  if (archers.length > 0) {
                    確認を置く({
                      文: '手元の記録が消去され、ライブ参加データで上書きされます。よろしいですか？',
                      実行: 聞く,
                    });
                  } else 聞く();
                }
              }}
              disabled={!ライブ名の下書き.trim()}
            >
              <Text style={{ fontSize: 16, color: 色.白, fontWeight: 'bold' }}>決定</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

module.exports = { ライブ名を決める窓 };
