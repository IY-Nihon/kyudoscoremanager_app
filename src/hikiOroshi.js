'use strict';

const { 色 } = require('./iro.js');
/**
 * 上から引っ張って更新（履歴・分析・メンバー・出欠の一覧。2026-10-10）。
 *
 * ■ なぜ自分で見るか
 * react-native-web の RefreshControl は引く手を持たない（中身を描くだけ）。一覧の DOM に指の出来事を付け、
 * いちばん上まで流れているときに下へ引いたら更新する。PanResponder は使わない（中の state が固まる・
 * 字の選択で取り上げられる。memory の rnweb-drag-pan-responder-pitfalls）。値は ref で持つ。
 * 引いている間はブラウザの引き下ろし（ページの再読み込み）を止める（touchmove を preventDefault）。
 *
 * 使い方：
 *   const 引く = use引いて更新(() => useScoreStore.getState().雲から取り直す());
 *   {引く.しるし}
 *   <FlatList ref={引く.ref} ... />   （ScrollView でもよい）
 */

const React = require('react');
const { useRef, useState, useEffect, useCallback } = React;
const { View, Text, ActivityIndicator } = require('./rn');
const { IS_WEB } = require('./IS_WEB');

/** 引いた長さ（指の動きの半分）がこれを越えて離したら更新する */
const 更新の引き = 60;
const 最大の引き = 90;
/** 指がこれだけ動くまでは、縦か横かを決めない（横に流す一覧・札の並びを引くと間違えない） */
const 向きを決める動き = 8;

/** 一覧の部品（FlatList・ScrollView）から、流れる DOM の節を取る */
function 流れる節(部品) {
  if (!部品) return null;
  if (typeof 部品.getScrollableNode === 'function') return 部品.getScrollableNode();
  if (typeof 部品.getNativeScrollRef === 'function') return 部品.getNativeScrollRef();
  return 部品.nodeType === 1 ? 部品 : null;
}

function use引いて更新(更新する) {
  const [引き, set引き] = useState(0);
  const [更新中, set更新中] = useState(false);
  const 場 = useRef({ 始め: null, 始めX: null, 向き: null, 引き: 0, 更新中: false });
  const 更新する_ref = useRef(更新する);
  更新する_ref.current = 更新する;

  const 始める = useCallback(async () => {
    if (場.current.更新中) return;
    場.current.更新中 = true;
    set更新中(true);
    // 検査（e2e/hikiOroshi.spec.mjs）が「更新が始まったか」を数えるための口
    globalThis.__引いて更新した回数 = (globalThis.__引いて更新した回数 || 0) + 1;
    try {
      await 更新する_ref.current();
    } catch (誤り) {
      console.warn('[引いて更新] 失敗:', 誤り);
    } finally {
      場.current.更新中 = false;
      set更新中(false);
      場.current.引き = 0;
      set引き(0);
    }
  }, []);

  /** 一覧の DOM に指の見張りを付ける。返すのは外す手（まだ DOM が無ければ null） */
  const 付ける = useCallback(
    (部品) => {
      const 節 = 流れる節(部品);
      if (!節 || !節.addEventListener) return null;
      const 押した = (e) => {
        if (場.current.更新中 || 節.scrollTop > 0 || !e.touches || e.touches.length !== 1) {
          場.current.始め = null;
          return;
        }
        場.current.始め = e.touches[0].clientY;
        場.current.始めX = e.touches[0].clientX;
        場.current.向き = null;
      };
      const 動いた = (e) => {
        if (場.current.始め == null || !e.touches || !e.touches[0]) return;
        const 差 = e.touches[0].clientY - 場.current.始め;
        const 横差 = Number.isFinite(e.touches[0].clientX) ? e.touches[0].clientX - 場.current.始めX : 0;
        // 引き始める前に、縦か横かを決める。横へ 8px 以上・縦より大きく動いたら横に流す指なので、
        // この指では更新しない（止めないので、横の並びはそのまま流れる）
        if (!場.current.向き) {
          if (Math.max(Math.abs(差), Math.abs(横差)) < 向きを決める動き) {
            // 決まるまでは引かない。下へ向いているときだけページの引き下ろしを止めておく
            if (差 > Math.abs(横差) && e.cancelable) e.preventDefault();
            return;
          }
          場.current.向き = Math.abs(横差) > Math.abs(差) ? '横' : '縦';
        }
        if (場.current.向き === '横') {
          場.current.始め = null;
          return;
        }
        if (差 <= 0 || 節.scrollTop > 0) {
          if (場.current.引き) {
            場.current.引き = 0;
            set引き(0);
          }
          return;
        }
        // 引いている間はページの引き下ろし（再読み込み）とはね返りを止める
        if (e.cancelable) e.preventDefault();
        const 長さ = Math.min(最大の引き, 差 * 0.5);
        場.current.引き = 長さ;
        set引き(長さ);
      };
      const 離した = () => {
        if (場.current.始め == null) return;
        場.current.始め = null;
        if (場.current.引き >= 更新の引き) 始める();
        else {
          場.current.引き = 0;
          set引き(0);
        }
      };
      節.addEventListener('touchstart', 押した, { passive: true });
      節.addEventListener('touchmove', 動いた, { passive: false });
      節.addEventListener('touchend', 離した, { passive: true });
      節.addEventListener('touchcancel', 離した, { passive: true });
      return () => {
        節.removeEventListener('touchstart', 押した);
        節.removeEventListener('touchmove', 動いた);
        節.removeEventListener('touchend', 離した);
        節.removeEventListener('touchcancel', 離した);
      };
    },
    [始める]
  );

  // 一覧の部品が入れ替わるたびに付け直す。初めの一覧にだけ付けていたので、履歴で記録を 1 つ開いて戻る・出欠の
  // 「練習日設定」と切り替えると、作り直された一覧では引いても何も起きなかった（12/31）
  const 見張り = useRef({ 部品: null, 外す: null, 待ち: null });
  const 付け直す = useCallback(
    (部品) => {
      const 今 = 見張り.current;
      if (今.待ち) clearInterval(今.待ち);
      if (今.外す) 今.外す();
      Object.assign(今, { 部品, 外す: null, 待ち: null });
      // 引いている途中で一覧が替わったら、引きかけを残さない
      場.current.始め = null;
      if (!部品 || !IS_WEB) return;
      今.外す = 付ける(部品);
      // DOM がまだ無ければ、入るまで少し待って付ける
      if (!今.外す)
        今.待ち = setInterval(() => {
          今.外す = 付ける(部品);
          if (今.外す) clearInterval(今.待ち);
        }, 300);
    },
    [付ける]
  );
  useEffect(() => () => 付け直す(null), [付け直す]);
  /** 一覧へ渡す ref。React が部品を入れる・外すのを受けて付け直す（ほかの所は、ふつうの ref と同じに .current を読む） */
  const ref = React.useMemo(
    () =>
      Object.defineProperty({}, 'current', {
        enumerable: true,
        get: () => 見張り.current.部品,
        set: 付け直す,
      }),
    [付け直す]
  );

  const 高さ = 更新中 ? 44 : 引き;
  const しるし =
    高さ > 0 ? (
      <View
        testID="引いて更新"
        style={{
          height: 高さ,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          flexDirection: 'row',
          gap: 8,
        }}
      >
        {更新中 ? <ActivityIndicator size="small" color={色.青} /> : null}
        <Text style={{ fontSize: 13, color: 色.灰 }}>
          {更新中 ? '更新中…' : 引き >= 更新の引き ? '離すと更新' : '引いて更新'}
        </Text>
      </View>
    ) : null;

  return { ref, しるし, 更新中, 始める };
}

module.exports = { use引いて更新, 更新の引き };
