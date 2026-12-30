'use strict';

const { 色 } = require('./iro.js');
const { View, StyleSheet, Text, Modal, Pressable, TouchableOpacity } = require('./rn');
const { IS_WEB } = require('./IS_WEB');
const { 流せる窓 } = require('./NagaseruMado');
const { useScoreStore } = require('./useScoreStore');
const { 止めの札 } = require('./ShiraseObi');

/**
 * 記録画面のライブの入り口の窓（2026-10-05 に RecordScreen.js から切り出した。動きは変えていない）。
 * ・ライブを始めるか、入るかを選ぶ ・入るときに、記録する側か見るだけかを選ぶ
 * 状態と処理は記録画面が持ち、ここは描くだけ
 */
/** 運営者がライブ記録を止めているときの札（全部の団体でも、この団体だけでも）。始める・入る窓に出す */
const ライブの止めの札 = ({ style }) => {
  const 団体だけ = useScoreStore((状態) => 状態.団体のライブ停止);
  return <止めの札 何="ライブ" 団体だけ={団体だけ} style={style} />;
};

/** ライブを始めるか、入るかを選ぶ */
// 付けられる … 役で記録を付けられない人（見るだけの役。src/yaku.js・2026-11-19）には、始める・記録用を出さない
const ライブを始めるか入るかの窓 = ({
  ライブの選び窓,
  ライブの選び窓を出す,
  ライブを始める窓へ,
  付けられる = true,
}) => (
  <Modal
    aria-label="ライブ記録"
    visible={ライブの選び窓}
    transparent
    animationType="fade"
    onRequestClose={() => ライブの選び窓を出す(false)}
  >
    <View
      style={{
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.4)',
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 40,
        paddingTop: 12,
      }}
    >
      {/* 外側を押すと閉じる面は窓の後ろに分ける。窓を包むと、ボタンの間など窓の中を押しても閉じた */}
      <Pressable
        accessible={false}
        style={StyleSheet.absoluteFill}
        onPress={() => ライブの選び窓を出す(false)}
      />
      <流せる窓
        testID="ライブの選びの窓"
        style={{
          width: '90%',
          maxWidth: 400,
          backgroundColor: 色.白,
          borderRadius: 14,
          overflow: 'hidden',
        }}
      >
        <ライブの止めの札 style={{ margin: 12 }} />
        {付けられる ? (
          <TouchableOpacity
            style={{
              padding: 18,
              alignItems: 'center',
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: 色.区切り,
            }}
            onPress={() => ライブを始める窓へ('host')}
          >
            <Text style={{ fontSize: 20, color: 色.青 }}>ライブ記録を開始</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={{ padding: 18, alignItems: 'center' }}
          onPress={() => ライブを始める窓へ('join')}
        >
          <Text style={{ fontSize: 20, color: 色.青 }}>ライブ記録に参加</Text>
        </TouchableOpacity>
      </流せる窓>
      <TouchableOpacity
        style={{
          width: '90%',
          maxWidth: 400,
          backgroundColor: 色.白,
          borderRadius: 14,
          marginTop: 8,
          padding: 18,
          alignItems: 'center',
        }}
        onPress={() => ライブの選び窓を出す(false)}
      >
        <Text style={{ fontSize: 20, color: 色.青, fontWeight: 'bold' }}>キャンセル</Text>
      </TouchableOpacity>
    </View>
  </Modal>
);

/** 入るときに、記録する側か見るだけかを選ぶ */
const 参加のしかたの窓 = ({
  参加のしかたを聞く,
  参加のしかたを聞くを置く,
  ライブに入る,
  付けられる = true,
}) => (
  <Modal
    aria-label="参加のしかた"
    visible={参加のしかたを聞く !== null}
    transparent
    animationType="fade"
    onRequestClose={() => 参加のしかたを聞くを置く(null)}
  >
    <View
      style={{
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.4)',
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 40,
        paddingTop: 12,
      }}
    >
      {/* 外側を押すと閉じる面は窓の後ろに分ける。窓を包むと、見出しなど窓の中を押しても閉じた */}
      <Pressable
        accessible={false}
        style={StyleSheet.absoluteFill}
        onPress={() => 参加のしかたを聞くを置く(null)}
      />
      <流せる窓
        testID="参加のしかたの窓"
        style={{
          width: '90%',
          maxWidth: 400,
          backgroundColor: 色.白,
          borderRadius: 14,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            padding: 16,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: 色.区切り,
            alignItems: 'center',
          }}
        >
          <Text style={{ fontSize: 13, color: 色.灰, fontWeight: '600' }}>参加のしかた</Text>
          <Text style={{ fontSize: 15, color: 色.文字_二, marginTop: 4 }}>{参加のしかたを聞く || ''}</Text>
        </View>
        {付けられる ? (
          <Pressable
            style={({ hovered }) => [
              {
                padding: 16,
                alignItems: 'center',
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: 色.区切り,
              },
              hovered && IS_WEB && { backgroundColor: 色.地 },
            ]}
            onPress={() => {
              const 名 = 参加のしかたを聞く;
              参加のしかたを聞くを置く(null);
              if (名) ライブに入る(名, false);
            }}
          >
            <Text style={{ fontSize: 20, color: 色.青, fontWeight: 'bold' }}>記録用</Text>
            <Text style={{ fontSize: 13, color: 色.灰, marginTop: 2 }}>○×を入力できます</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={({ hovered }) => [
            { padding: 16, alignItems: 'center' },
            hovered && IS_WEB && { backgroundColor: 色.地 },
          ]}
          onPress={() => {
            const 名 = 参加のしかたを聞く;
            参加のしかたを聞くを置く(null);
            if (名) ライブに入る(名, true);
          }}
        >
          <Text style={{ fontSize: 20, color: 色.青, fontWeight: 'bold' }}>閲覧用</Text>
          <Text style={{ fontSize: 13, color: 色.灰, marginTop: 2 }}>画面を見るだけ。○×は入力できません</Text>
        </Pressable>
      </流せる窓>
      <Pressable
        style={({ hovered }) => [
          {
            width: '90%',
            maxWidth: 400,
            backgroundColor: 色.白,
            borderRadius: 14,
            marginTop: 8,
            padding: 18,
            alignItems: 'center',
          },
          hovered && IS_WEB && { opacity: 0.8 },
        ]}
        onPress={() => 参加のしかたを聞くを置く(null)}
      >
        <Text style={{ fontSize: 20, color: 色.青, fontWeight: 'bold' }}>キャンセル</Text>
      </Pressable>
    </View>
  </Modal>
);

module.exports = { ライブの止めの札, ライブを始めるか入るかの窓, 参加のしかたの窓 };
