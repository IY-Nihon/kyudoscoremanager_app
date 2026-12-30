'use strict';

import iroの組 from './iro.js';
const { 色 } = iroの組;
/**
 * 運営者からの知らせを、画面の上に出す帯。中身と終わりは src/shirase.js。ここは出し方と、✕ を押したときだけ。
 *   ・全部の団体へ（2026-12-23）… 障害の日に、アプリを配り直さずに知らせるため。中継から読む。ログインの前にも出す
 *     （ログインできない日にこそ要る）
 *   ・1 つの団体だけへ（2026-12-25 本人）… 団体の文書から読む（店の 団体のお知らせ）
 *
 * 画面の流れの中に置くのは src/UpdateBar.js と同じ。出ると下が押し下がるので、指が 5 秒止まってから出す
 * （src/shirase.js の 次の帯）。両方あれば、上下に 2 本出る。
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
  団体だけの帯,
  次の帯,
} from './shirase';
import { useScoreStore } from './useScoreStore';
import { use案内中 } from './TutorialGuide';

const 閉じた鍵 = 'shiraseTojita';
/** 覚えておく、閉じた帯の数。1 台で団体を行き来しても、前に閉じた文がまた出ないように */
const 覚える数 = 20;
const 触れる合図 = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];

/** ✕ で閉じた帯の id（新しい順）と、足す手。null … まだ読んでいない（読むまでは出さない。閉じた帯が一瞬出る） */
function use閉じた帯() {
  const [閉じた, 閉じたを置く] = useState(null);
  useEffect(() => {
    AsyncStorage.getItem(閉じた鍵)
      .then((字) => [].concat(JSON.parse(字) || []))
      .catch(() => [])
      .then(閉じたを置く);
  }, []);
  const 閉じる = (id) => {
    const 新しい = [id, ...閉じた].slice(0, 覚える数);
    閉じたを置く(新しい);
    AsyncStorage.setItem(閉じた鍵, JSON.stringify(新しい)).catch(() => {});
  };
  return [閉じた, 閉じる];
}

/** 画面に触れていない時間（ミリ秒）を返す手 */
function use触れていない時間() {
  const 触れた時刻 = useRef(0);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const 触れた = () => {
      触れた時刻.current = Date.now();
    };
    for (const 合図 of 触れる合図) window.addEventListener(合図, 触れた, { capture: true, passive: true });
    return () => {
      for (const 合図 of 触れる合図) window.removeEventListener(合図, 触れた, { capture: true });
    };
  }, []);
  return () => Date.now() - 触れた時刻.current;
}

/**
 * 帯 1 本の出入り。いま画面に出す帯を返す（無ければ null）
 * @param {{ 元: any, 引く: () => any, だれ?: string, 閉じた: string[]|null, 触れていない時間: () => number }} 物
 *   元 … 帯の元になる印。替わったら見直す。引く … そこから、いま出してよい帯を引く。
 *   だれ … 替わったら、出ている帯をすぐ消す（前の団体への文を、次に入る人に見せない）。描くときに見分ける。
 *     描いたあとに消すと、iPhone ではログインの画面に一瞬残った（2026-12-28）
 */
function use帯({ 元, 引く, だれ, 閉じた, 触れていない時間 }) {
  const 案内中 = use案内中();
  const [出した, 出したを置く] = useState({ だれ, 帯: null });
  const 出ている = 出した.だれ === だれ ? 出した.帯 : null;

  // 帯があるあいだだけ、1 秒ごとに見直す（終わりを過ぎたか・指が止まったか）
  const 見直すか = 閉じた !== null && !!(元 || 出ている);
  useEffect(() => {
    if (!見直すか) return undefined;
    const 見直す = () =>
      出したを置く((前) => {
        const 前の帯 = 前.だれ === だれ ? 前.帯 : null;
        const 帯 = 次の帯({
          出ている: 前の帯,
          今の帯: 引く(),
          閉じた,
          案内中,
          触れていない時間: 触れていない時間(),
        });
        return 前.だれ === だれ && 帯 === 前.帯 ? 前 : { だれ, 帯 };
      });
    見直す();
    const 時計 = setInterval(見直す, 1000);
    return () => clearInterval(時計);
  }, [見直すか, 元, だれ, 閉じた, 案内中]);
  return 出ている;
}

export function お知らせの帯() {
  const 印 = use印();
  const 団体のお知らせ = useScoreStore((状態) => 状態.団体のお知らせ);
  const 団体 = useScoreStore((状態) => 状態.activeGroupId);
  const 役 = useScoreStore((状態) => 状態.activeRole);
  // iPhone のホーム画面から開くと、画面が時計の下まで広がっている
  const 余白 = useSafeAreaInsets();
  const [閉じた, 閉じる] = use閉じた帯();
  const 触れていない時間 = use触れていない時間();
  useEffect(() => 見張りを始める(), []);

  const 全部へ = use帯({ 元: 印 && 印.帯, 引く: 今の帯, 閉じた, 触れていない時間 });
  const 団体へ = use帯({
    元: 団体のお知らせ,
    引く: () => 団体だけの帯(団体のお知らせ, 役),
    だれ: `${団体}/${役}`,
    閉じた,
    触れていない時間,
  });

  return [全部へ, 団体へ].filter(Boolean).map((帯, 何本目) => {
    const 困りごと = 帯.種 === '困りごと';
    return (
      <View
        key={帯.id}
        style={[S.帯, 困りごと && S.帯_困りごと, 何本目 === 0 ? { paddingTop: 8 + 余白.top } : S.帯_二本目]}
        accessibilityRole="alert"
        testID={帯.だれから ? '団体だけの帯' : 'お知らせの帯'}
      >
        <View style={S.文}>
          {帯.だれから ? <Text style={S.だれから}>{帯.だれから}</Text> : null}
          <Text style={[S.字, 困りごと && S.字_困りごと]}>{帯.文}</Text>
        </View>
        <Text
          style={[S.閉じる, 困りごと && S.字_困りごと]}
          onPress={() => 閉じる(帯.id)}
          accessibilityRole="button"
          accessibilityLabel="お知らせを閉じる"
          aria-label="お知らせを閉じる"
        >
          ✕
        </Text>
      </View>
    );
  });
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
  // 青い帯が 2 本続くと、1 つの文に見える
  帯_二本目: { paddingTop: 8, marginTop: 1 },
  文: { flex: 1 },
  だれから: { color: 色.白, fontSize: 12, fontWeight: '700', lineHeight: 18 },
  字: { color: 色.白, fontSize: 13, lineHeight: 19 },
  字_困りごと: { color: 色.墨_1F },
  閉じる: { color: 色.白, fontSize: 16, paddingHorizontal: 12, paddingVertical: 6 },
  札: { backgroundColor: 色.黄の地, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  札の字: { color: 色.文字, fontSize: 13, lineHeight: 19 },
  札のまで: { whiteSpace: 'nowrap' },
});
