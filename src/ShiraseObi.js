'use strict';

import iroの組 from './iro.js';
const { 色 } = iroの組;
/**
 * 運営からの急ぎの知らせを、画面の上に出す帯（2026-12-23）。障害の日に、アプリを配り直さずに知らせるため。
 * 中身と終わりは src/shirase.js（中継から読む）。ここは出し方と、✕ を押したときだけ。
 *
 * ログインの前にも出す（ログインできない日にこそ要る）。画面の流れの中に置くのは src/UpdateBar.js と同じ。
 * 出ると下が押し下がるので、指が 5 秒止まってから出す（src/shirase.js の 次の帯）。
 */
import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, StyleSheet } from './rn';
import {
  見張りを始める,
  古ければ読む,
  use印,
  use止めの案内,
  ライブの止めの案内,
  今の帯,
  次の帯,
} from './shirase';
import { use案内中 } from './TutorialGuide';

const 閉じた鍵 = 'shiraseTojita';
const 触れる合図 = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];

export function お知らせの帯() {
  const 印 = use印();
  const 案内中 = use案内中();
  // iPhone のホーム画面から開くと、画面が時計の下まで広がっている
  const 余白 = useSafeAreaInsets();
  const 触れた時刻 = useRef(0);
  // 前に ✕ で閉じた帯の id。null … まだ読んでいない（読むまでは出さない。閉じた帯が一瞬出る）
  const [閉じたid, 閉じたidを置く] = useState(null);
  const [出ている, 出ているを置く] = useState(null);

  useEffect(() => 見張りを始める(), []);
  useEffect(() => {
    AsyncStorage.getItem(閉じた鍵)
      .catch(() => null)
      .then((id) => 閉じたidを置く(id || ''));
    if (typeof window === 'undefined') return undefined;
    const 触れた = () => {
      触れた時刻.current = Date.now();
    };
    for (const 合図 of 触れる合図) window.addEventListener(合図, 触れた, { capture: true, passive: true });
    return () => {
      for (const 合図 of 触れる合図) window.removeEventListener(合図, 触れた, { capture: true });
    };
  }, []);

  // 帯があるあいだだけ、1 秒ごとに見直す（終わりを過ぎたか・指が止まったか）
  const 見直すか = 閉じたid !== null && !!((印 && 印.帯) || 出ている);
  useEffect(() => {
    if (!見直すか) return undefined;
    const 見直す = () =>
      出ているを置く((前) =>
        次の帯({
          出ている: 前,
          今の帯: 今の帯(),
          閉じたid,
          案内中,
          触れていない時間: Date.now() - 触れた時刻.current,
        })
      );
    見直す();
    const 時計 = setInterval(見直す, 1000);
    return () => clearInterval(時計);
  }, [見直すか, 印, 閉じたid, 案内中]);

  if (!出ている) return null;
  const 困りごと = 出ている.種 === '困りごと';
  const 閉じる = () => {
    閉じたidを置く(出ている.id);
    AsyncStorage.setItem(閉じた鍵, 出ている.id).catch(() => {});
  };
  return (
    <View
      style={[S.帯, 困りごと && S.帯_困りごと, { paddingTop: 8 + 余白.top }]}
      accessibilityRole="alert"
      testID="お知らせの帯"
    >
      <Text style={[S.字, 困りごと && S.字_困りごと]}>{出ている.文}</Text>
      <Text
        style={[S.閉じる, 困りごと && S.字_困りごと]}
        onPress={閉じる}
        accessibilityRole="button"
        accessibilityLabel="お知らせを閉じる"
        aria-label="お知らせを閉じる"
      >
        ✕
      </Text>
    </View>
  );
}

/**
 * 入口（AI のチャット・写真・予定表、ライブ記録、団体の登録）に出す「いま止めています」。押す前に分かるように、
 * 入口のそばに置く。止めていなければ何も出さない
 * @param {{ 何: import('./shirase').止めの名, 団体だけ?: boolean, style?: any }} 物
 *   団体だけ … この団体のライブ記録だけが止められているか（店の 団体のライブ停止）
 */
export function 止めの札({ 何, 団体だけ = false, style }) {
  // AI は中継が、登録は決まりが断る。ライブだけは、ここで分からないと始められてしまう
  useEffect(() => {
    if (何 === 'ライブ') 古ければ読む();
  }, [何]);
  const 全部の = use止めの案内(何);
  const 案内 = 団体だけ ? ライブの止めの案内(true) : 全部の;
  if (!案内) return null;
  // 幅が足りないときは、（今日18:00ごろまで）の前で折り返す。中で切れると読みにくい
  const [文, まで, あと] = 案内.split(/(（[^）]*）。)/);
  return (
    <View style={[S.札, style]} accessibilityRole="alert" testID="止めの札">
      <Text style={S.札の字}>
        {文}
        {まで ? <Text style={S.札のまで}>{まで}</Text> : null}
        {あと}
      </Text>
    </View>
  );
}

const S = StyleSheet.create({
  帯: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.青_暗所,
    paddingBottom: 8,
    paddingLeft: 12,
    paddingRight: 4,
  },
  // 黄の地に黒い字。黒は、暗い画面で白に替わらない色（src/theme.js の対応表に無い 墨_1F）
  帯_困りごと: { backgroundColor: 色.黄 },
  字: { flex: 1, color: 色.白, fontSize: 13, lineHeight: 19 },
  字_困りごと: { color: 色.墨_1F },
  閉じる: { color: 色.白, fontSize: 16, paddingHorizontal: 12, paddingVertical: 6 },
  札: { backgroundColor: 色.黄の地, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  札の字: { color: 色.文字, fontSize: 13, lineHeight: 19 },
  札のまで: { whiteSpace: 'nowrap' },
});
