import iroの組 from './iro.js';
const { 色 } = iroの組;
/**
 * 矢所を置く窓。的の上で指（マウス）を動かすと点が付いてきて、離したところに置く。
 * ○ は的の内側、× は外側にだけ置ける。置いても閉じない（置いた場所を見て、ずれていれば置き直せるように）。
 * 閉じるのは「完了」か外を押したとき。矢所はその人の列の arrowLocations に、的の中心を 0・半径を 1 とした座標で入る
 */
import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Pressable,
  ScrollView,
  Alert,
  StyleSheet,
  useWindowDimensions,
} from './rn';
import { Ionicons } from './ionicons-only';
import { 的の読み, 矢所を言葉に } from './yomiage';
import { 読み上げの知らせ } from './YomiageBuhin';
import { 見える所 } from './ArrowLocationView';

import { useストアの一部 } from './storeSlice';

// 的の種類と、選ぶボタンの名前
const 的の種類たち = [
  ['kasumi36', '霞的(尺二寸)'],
  ['hoshi36', '星的(尺二寸)'],
  ['hoshi24', '星的(八寸)'],
];
// 霞的の輪の直径（外の黒の内側に、白と黒を交互に重ねる）
const 霞的の輪 = [200, 160, 120, 80, 40];
/** いまの画面の巻いた量（ページの座標と、窓の中の座標を行き来するのに使う） */
const 巻いた量 = () => ({
  x: window.scrollX ?? window.pageXOffset ?? 0,
  y: window.scrollY ?? window.pageYOffset ?? 0,
});

export const ArrowLocationPopover = ({
  visible,
  onClose,
  archerId,
  shotIndex,
  currentMark, // '○' または '×'
  // 開いたときの矢所の写し。帳簿にその人が見つからないときだけ使う
  arrowLocations = [],
}) => {
  const {
    arrowTargetType,
    setArrowTargetType,
    updateArrowLocation,
    archers: storeArchers,
  } = useストアの一部(['arrowTargetType', 'setArrowTargetType', 'updateArrowLocation', 'archers']);
  const touchAreaRef = useRef(null);
  // 閉じるとき、窓が消えていくあいだに射番が空になって題が「NaN射目」になる。出していた射番を覚えておく
  const 出した射番 = useRef(shotIndex);
  if (Number.isInteger(shotIndex)) 出した射番.current = shotIndex;
  const 題の射番 = 出した射番.current;

  // 該当する射手のマーク情報を取得して、○/×判定に用いる
  const archer = storeArchers.find((a) => a.id === archerId);
  const archerMarks = archer ? archer.marks || [] : [];

  // 矢所は帳簿から直に読む。prop の arrowLocations は窓を開いた時の写しなので、
  // 置いた直後の点が出ない。指を離すと下絵（previewPos）も消えるので、
  // 「押したのに何も残らない」ように見えていた（2026-09-08）
  const 表示する矢所 =
    archer && Array.isArray(archer.arrowLocations) ? archer.arrowLocations : arrowLocations;

  // タップを検知するタッチエリア（親View）は 320x320。狭い画面（340px 以下）では窓からはみ出すので、
  // 窓の余白を詰めてタッチエリアと的を同じ割合で縮める（2026-12-03 本人。広い画面は前のまま）
  // 横向きのスマホ（高さが足りない）では、左に的・右に題とボタンを並べる。前は縦に並べたままで、題・×・「完了」が
  // 画面の外に出て流せなかった（2026-12-31 本人）。高さが 356px に満たなければ、的を高さに合わせて縮める
  const { width: 画面の幅, height: 画面の高さ } = useWindowDimensions();
  const 横並び = 画面の高さ < 560 && 画面の幅 >= 480 && 画面の幅 > 画面の高さ;
  const 狭い = !横並び && 画面の幅 <= 340;
  const 窓の余白 = 横並び ? 12 : 狭い ? 10 : 16;
  const 縦の窓の幅 = Math.min(360, 画面の幅 * 0.88);
  // 縦に並べるときも、背の低い画面（画面を 2 つに分けたとき・ブラウザの帯が出た小さい端末）では、的を高さに合わせて縮める。
  // 260 は、的のほかの所（題・手引き・種類・ボタン・余白）の高さ
  const 倍 = 横並び
    ? Math.min(1, Math.max(160, 画面の高さ - 窓の余白 * 2 - 12) / 320)
    : Math.min(1, (縦の窓の幅 - 窓の余白 * 2) / (狭い ? 320 : 1), Math.max(120, 画面の高さ - 260) / 320);
  const 窓の幅 = 横並び ? Math.min(640, 画面の幅 - 24) : 縦の窓の幅;
  const touchAreaSize = Math.round(320 * 倍);
  const touchAreaRadius = touchAreaSize / 2;

  // 的のサイズ設定
  // 霞的36cm/星的36cmは基準サイズ (240px)、星的24cmは縮小サイズ (160px)。狭い画面では上の倍で縮める
  const isHoshi24 = arrowTargetType === 'hoshi24';
  const targetSize = Math.round((isHoshi24 ? 160 : 240) * 倍);
  const targetRadius = targetSize / 2;
  /** 的の中の丸（輪・星）の直径を、的と同じ割合で縮める */
  const 縮めた = (直径) => Math.round(直径 * 倍);

  // プレビュー中（マウスホバー／指のドラッグ中）の未確定位置
  const [previewPos, setPreviewPos] = useState(null);
  // タッチ操作中はマウスの合成イベント（ゴーストクリック等）を無視するためのフラグ
  const isTouchDraggingRef = useRef(false);
  // 指で触れた時刻。軽く押して離すと、ブラウザがそのあとにマウスの合図（mousemove・mouseup）も送ってくる。受けると
  // 同じ矢所を 2 回置き、取り消しが 2 回要った（2026-12-31）
  const 触れた時刻 = useRef(0);
  const 指のあとの合図か = () => isTouchDraggingRef.current || Date.now() - 触れた時刻.current < 1000;
  // キーボードで置いたときの読み上げ
  const [置いた知らせ, 置いた知らせを置く] = useState('');
  // 開き直したとき・別のますで開いたときは、前の仮の点（指でなぞっていた下絵）を残さない
  useEffect(() => {
    setPreviewPos(null);
    置いた知らせを置く('');
    isTouchDraggingRef.current = false;
  }, [visible, archerId, shotIndex]);

  // イベントから pageX / pageY を取り出す（マウス・タッチ・touchend共通）
  const extractPageCoords = (event) => {
    const ne = event.nativeEvent || event;
    const touch = (ne.touches && ne.touches[0]) || (ne.changedTouches && ne.changedTouches[0]);
    // 指の合図は、触れた点（touches・changedTouches）から読む。WebKit（iPhone）は合図そのものの pageX を 0 にするので、
    // 前はそちらを先に見て「画面の左上」と取り違えた。軽く押したときは、あとから来るマウスの合図で置き直されていたが、
    // なぞって離すと ○ は置けず、× は左上のずれた所に入った（2026-12-31）
    const 点 = touch || ne;
    let { pageX, pageY } = 点;
    if (pageX === undefined || pageY === undefined) {
      const { clientX, clientY } = 点;
      if (clientX !== undefined && clientY !== undefined) {
        const 巻き = 巻いた量();
        pageX = clientX + 巻き.x;
        pageY = clientY + 巻き.y;
      }
    }
    return { pageX, pageY };
  };

  // pageX/pageY を「的の中心を(0,0)、半径を1.0」とした正規化座標に変換する
  const getNormalizedPosition = (pageX, pageY) => {
    const touchAreaNode = touchAreaRef.current;
    if (!touchAreaNode || typeof touchAreaNode.getBoundingClientRect !== 'function') return null;
    if (pageX === undefined || pageY === undefined || isNaN(pageX) || isNaN(pageY)) return null;

    const rect = touchAreaNode.getBoundingClientRect();
    const 巻き = 巻いた量();
    const elemAbsoluteX = rect.left + 巻き.x;
    const elemAbsoluteY = rect.top + 巻き.y;

    const posX = pageX - elemAbsoluteX;
    const posY = pageY - elemAbsoluteY;

    const relativeX = posX - touchAreaRadius;
    const relativeY = posY - touchAreaRadius;

    // 指は欄の外まで滑らせて離せる。外の値のまま置くと、点が欄の外に描かれて見えない（分析の的でも）。端に収める（2026-12-31）
    const 端 = touchAreaRadius / targetRadius;
    const 収める = (数) => Math.max(-端, Math.min(端, 数));
    const normalizedX = 収める(relativeX / targetRadius);
    const normalizedY = 収める(relativeY / targetRadius);

    const distance = Math.sqrt(normalizedX ** 2 + normalizedY ** 2);
    const isInside = distance <= 1.0;

    return { normalizedX, normalizedY, isInside };
  };

  // 実際にその位置で矢所を確定・保存する（バリデーション込み）
  const commitPosition = (normalizedX, normalizedY, isInside) => {
    // バリデーション制限
    if (currentMark === '○' && !isInside) {
      Alert.alert('入力エラー', '的中(○)の場合は、的の内側で離してください。');
      return;
    }
    if (currentMark === '×' && isInside) {
      Alert.alert('入力エラー', '外れ(×)の場合は、的の外側で離してください。');
      return;
    }

    // 的の種類も一緒に残す（あとで的ごとに分けて見られるように）
    updateArrowLocation(archerId, shotIndex, { x: normalizedX, y: normalizedY, targetType: arrowTargetType });
  };

  // --- キーボード操作: 矢印で仮の点を動かし（Shift で細かく）、Enter か Space で置く（2026-12-31） ---
  const handleKeyDown = (event) => {
    const 鍵 = event.key || (event.nativeEvent && event.nativeEvent.key);
    const 向き = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[鍵];
    const 置いてある = 表示する矢所[shotIndex];
    const 今 =
      previewPos ||
      (置いてある && Number.isFinite(置いてある.x) && Number.isFinite(置いてある.y)
        ? { normalizedX: 置いてある.x, normalizedY: 置いてある.y }
        : // ×は的の外から始める
          { normalizedX: 0, normalizedY: currentMark === '×' ? -1.15 : 0 });
    const 端 = touchAreaRadius / targetRadius;
    const 置ける形 = (x, y) => {
      const 収める = (数) => Math.max(-端, Math.min(端, Math.round(数 * 100) / 100));
      const [横, 縦] = [収める(x), 収める(y)];
      return { normalizedX: 横, normalizedY: 縦, isInside: Math.hypot(横, 縦) <= 1 };
    };
    if (向き) {
      event.preventDefault();
      const 幅 = event.shiftKey ? 0.02 : 0.1;
      setPreviewPos({
        ...置ける形(今.normalizedX + 向き[0] * 幅, 今.normalizedY + 向き[1] * 幅),
        鍵で: true,
      });
    } else if (鍵 === 'Enter' || 鍵 === ' ') {
      event.preventDefault();
      if (event.repeat) return; // 押さえたままで、何度も置かない
      const 所 = 置ける形(今.normalizedX, 今.normalizedY);
      commitPosition(所.normalizedX, 所.normalizedY, 所.isInside);
      置いた知らせを置く(
        (currentMark === '○') === 所.isInside
          ? `置きました。${矢所を言葉に({ x: 所.normalizedX, y: 所.normalizedY })}`
          : ''
      );
      setPreviewPos(null);
    }
  };

  // --- マウス操作: 動かすたびに追従プレビュー、マウスを離した位置で確定 ---
  const handleMouseMove = (event) => {
    if (指のあとの合図か()) return; // タッチ操作中とその直後は、マウスの合成イベントを無視
    const { pageX, pageY } = extractPageCoords(event);
    const result = getNormalizedPosition(pageX, pageY);
    if (result) setPreviewPos(result);
  };

  const handleMouseLeave = () => {
    if (指のあとの合図か()) return;
    setPreviewPos(null);
  };

  const handleMouseUp = (event) => {
    if (指のあとの合図か()) return;
    const { pageX, pageY } = extractPageCoords(event);
    const result = getNormalizedPosition(pageX, pageY);
    if (!result) return;
    commitPosition(result.normalizedX, result.normalizedY, result.isInside);
  };

  // --- タッチ操作: ドラッグ中は追従プレビュー（色も一致）、指を離した位置で確定 ---
  const handleTouchStart = (event) => {
    isTouchDraggingRef.current = true;
    const { pageX, pageY } = extractPageCoords(event);
    const result = getNormalizedPosition(pageX, pageY);
    if (result) setPreviewPos(result);
  };

  const handleTouchMove = (event) => {
    const { pageX, pageY } = extractPageCoords(event);
    const result = getNormalizedPosition(pageX, pageY);
    if (result) setPreviewPos(result);
  };

  const handleTouchEnd = (event) => {
    const { pageX, pageY } = extractPageCoords(event);
    const result = getNormalizedPosition(pageX, pageY);
    if (result) {
      commitPosition(result.normalizedX, result.normalizedY, result.isInside);
    }
    setPreviewPos(null);
    isTouchDraggingRef.current = false;
    触れた時刻.current = Date.now();
  };

  // 指を離す前に取り消された（着信・画面の端からのなぞり・通知など）。置かずに仮の点だけ消す。
  // 消さないと仮の点が残り、なぞり中の扱いのまま次の操作の合成イベントを捨ててしまう
  const handleTouchCancel = () => {
    setPreviewPos(null);
    isTouchDraggingRef.current = false;
    触れた時刻.current = Date.now();
  };

  // 的のレンダリング
  const renderTargetVisual = () => {
    if (arrowTargetType === 'kasumi36') {
      // 霞的の描画 (中心から白・黒交互に重ねる)
      return (
        <View
          style={[
            styles.targetBase,
            {
              width: targetSize,
              height: targetSize,
              borderRadius: targetRadius,
              backgroundColor: 色.的の黒,
              pointerEvents: 'none',
            },
          ]}
        >
          {霞的の輪.map((直径, 番) => (
            <View
              key={直径}
              style={[
                styles.targetLayer,
                {
                  width: 縮めた(直径),
                  height: 縮めた(直径),
                  borderRadius: 縮めた(直径) / 2,
                  backgroundColor: 番 % 2 === 0 ? 色.的の白 : 色.的の黒,
                  pointerEvents: 'none',
                },
              ]}
            />
          ))}
        </View>
      );
    } else if (arrowTargetType === 'hoshi36') {
      // 星的36cm (白い円に中心の黒丸)
      return (
        <View
          style={[
            styles.targetBase,
            styles.hoshiBase,
            { width: targetSize, height: targetSize, borderRadius: targetRadius, pointerEvents: 'none' },
          ]}
        >
          <View
            style={[
              styles.targetLayer,
              {
                width: 縮めた(60),
                height: 縮めた(60),
                borderRadius: 縮めた(60) / 2,
                backgroundColor: 色.的の黒,
                pointerEvents: 'none',
              },
            ]}
          />
        </View>
      );
    } else {
      // 星的24cm
      return (
        <View
          style={[
            styles.targetBase,
            styles.hoshiBase,
            { width: targetSize, height: targetSize, borderRadius: targetRadius, pointerEvents: 'none' },
          ]}
        >
          <View
            style={[
              styles.targetLayer,
              {
                width: 縮めた(40),
                height: 縮めた(40),
                borderRadius: 縮めた(40) / 2,
                backgroundColor: 色.的の黒,
                pointerEvents: 'none',
              },
            ]}
          />
        </View>
      );
    }
  };

  // ヘッダー
  const 頭の行 = (
    <View style={[styles.header, 横並び && { marginBottom: 8 }]}>
      <Text style={styles.headerTitle}>矢所の記録 ({`${題の射番 + 1}射目`})</Text>
      <TouchableOpacity onPress={onClose} aria-label="閉じる" style={styles.closeBtn}>
        <Ionicons name="close" size={24} color={色.灰} />
      </TouchableOpacity>
    </View>
  );
  // ガイドメッセージ
  const 手引き = (
    <View style={[styles.guideContainer, 横並び && { marginBottom: 8 }]}>
      <Text style={[styles.guideText, currentMark === '○' ? styles.guideHit : styles.guideMiss]}>
        {currentMark === '○'
          ? '【的中 ○】的の内側を押してください'
          : '【外れ ×】的の外側（グレーの領域）を押してください'}
      </Text>
    </View>
  );
  // 的種類のクイック切り替え
  const 種類の選び = (
    <View style={[styles.targetTypeSelector, 横並び && styles.横の種類]}>
      {的の種類たち.map(([種類, 名]) => (
        <TouchableOpacity
          key={種類}
          aria-pressed={arrowTargetType === 種類}
          onPress={() => setArrowTargetType(種類)}
          style={[
            styles.typeBtn,
            横並び && styles.横の種類のボタン,
            arrowTargetType === 種類 && styles.typeBtnActive,
          ]}
        >
          <Text style={[styles.typeBtnText, arrowTargetType === 種類 && styles.typeBtnTextActive]}>{名}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
  // 的と入力エリア
  const 的の欄 = (
    <View
      style={[
        styles.targetWrapper,
        倍 !== 1 && { width: touchAreaSize, height: touchAreaSize },
        横並び && { marginTop: 0 },
      ]}
    >
      {/* タッチ可能な入力コンテナ (的より広い領域をタップ可能にする) */}
      <View
        ref={touchAreaRef}
        testID="矢所の的"
        tabIndex={0}
        role="application"
        aria-label={的の読み(currentMark, 表示する矢所[shotIndex])}
        onKeyDown={handleKeyDown}
        style={[styles.touchArea, 倍 !== 1 && { width: touchAreaSize, height: touchAreaSize }]}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onMouseUp={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        {/* 的グラフィック */}
        {renderTargetVisual()}

        {/* 登録済みの矢所をプレビュー（現在の的種類と一致するものだけ表示） */}
        {表示する矢所.map((loc, idx) => {
          // 座標が数でない矢所（壊れた控え・古い版の形）は描かない（NaN の位置に点を置こうとして崩れる）
          if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y)) return null;

          // 的の種類が異なる矢所は表示しない
          // loc.targetType がない古いデータはデフォルトの 'kasumi36' とみなす
          const locTargetType = loc.targetType || 'kasumi36';
          if (locTargetType !== arrowTargetType) return null;

          const isHit = archerMarks[idx] === '○';
          const isCurrent = idx === shotIndex;

          // 正規化座標からピクセル座標へ逆変換
          const posX = 見える所(touchAreaRadius + loc.x * targetRadius, touchAreaSize, 12);
          const posY = 見える所(touchAreaRadius + loc.y * targetRadius, touchAreaSize, 12);

          // 的中は緑系、外れは赤・オレンジ系にする
          const markerBgColor = isHit
            ? isCurrent
              ? 色.緑
              : 'rgba(52, 199, 89, 0.75)'
            : isCurrent
              ? 色.赤
              : 'rgba(255, 149, 0, 0.75)';

          return (
            <View
              key={`marker-${idx}`}
              pointerEvents="none"
              style={[
                styles.arrowMarker,
                {
                  left: posX - 12,
                  top: posY - 12,
                  backgroundColor: markerBgColor,
                  borderColor: 色.白,
                  borderWidth: 1.5,
                  zIndex: isCurrent ? 10 : 5,
                  transform: [{ scale: isCurrent ? 1.2 : 1.0 }],
                },
              ]}
            >
              {/* 射の番号はふつうの数字（見せる図と同じ） */}
              <Text style={styles.markerText}>{idx + 1}</Text>
            </View>
          );
        })}

        {/* ドラッグ／ホバー中のプレビュー矢所（未確定・色で的中/外れ判定が分かる） */}
        {previewPos && (
          <View
            pointerEvents="none"
            style={[
              styles.previewMarker,
              {
                left: touchAreaRadius + previewPos.normalizedX * targetRadius - 14,
                top: touchAreaRadius + previewPos.normalizedY * targetRadius - 14,
                backgroundColor: previewPos.isInside ? 'rgba(52, 199, 89, 0.55)' : 'rgba(255, 59, 48, 0.55)',
                borderColor: previewPos.isInside ? 色.緑 : 色.赤,
              },
            ]}
          />
        )}
      </View>
    </View>
  );
  // フッター操作ボタン
  const 足の行 = (
    <View style={[styles.footer, 横並び && { marginTop: 8 }]}>
      <TouchableOpacity
        onPress={() => {
          updateArrowLocation(archerId, shotIndex, null);
          onClose();
        }}
        style={styles.deleteBtn}
      >
        <Text style={styles.deleteBtnText}>記録を削除</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onClose} style={styles.saveBtn}>
        <Text style={styles.saveBtnText}>完了</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal
      aria-label="矢所の記録"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <Pressable style={styles.backdropTouch} onPress={onClose} />
        <読み上げの知らせ
          // マウスや指の下絵は読まない（窓が開いた所に矢印があるだけで、的の案内にかぶさった。2026-12-31）
          字={
            previewPos?.鍵で
              ? 矢所を言葉に({ x: previewPos.normalizedX, y: previewPos.normalizedY })
              : 置いた知らせ
          }
        />

        <View
          style={[
            styles.popoverContainer,
            { width: 窓の幅, padding: 窓の余白 },
            横並び && { maxWidth: 640, flexDirection: 'row' },
          ]}
        >
          {横並び ? (
            <>
              {的の欄}
              <View style={{ flex: 1, minWidth: 0, marginLeft: 16, height: touchAreaSize }}>
                {頭の行}
                {/* とても低い画面では、手引きと的の種類だけが流れる。題と「完了」はいつも見える */}
                <ScrollView style={{ flex: 1 }}>
                  {手引き}
                  {種類の選び}
                </ScrollView>
                {足の行}
              </View>
            </>
          ) : (
            <>
              {頭の行}
              {手引き}
              {種類の選び}
              {的の欄}
              {足の行}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdropTouch: {
    ...StyleSheet.absoluteFillObject,
  },
  popoverContainer: {
    maxWidth: 360,
    backgroundColor: 色.白,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    shadowColor: 色.黒,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.地_濃い,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 色.黒,
  },
  closeBtn: {
    padding: 4,
  },
  guideContainer: {
    width: '100%',
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 色.地,
    alignItems: 'center',
    marginBottom: 16,
  },
  guideText: {
    fontSize: 13,
    fontWeight: 'bold',
  },
  guideHit: {
    color: 色.緑,
  },
  guideMiss: {
    color: 色.赤,
  },
  targetWrapper: {
    width: 320,
    height: 320,
    backgroundColor: 色.地_濃い, // 的外タップ領域を視覚化するための背景
    borderRadius: 16, // 角丸の四角形にしてタップ面積を広げる
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 色.区切り,
    marginTop: 8,
  },
  touchArea: {
    width: 320,
    height: 320,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  targetBase: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetLayer: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  hoshiBase: {
    backgroundColor: 色.的の白,
    borderWidth: 1,
    borderColor: 色.的の黒,
  },
  arrowMarker: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: 色.黒,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 2.5,
    elevation: 4,
  },
  markerText: {
    color: 色.白,
    fontSize: 11,
    fontWeight: 'bold',
  },
  previewMarker: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    zIndex: 20,
    shadowColor: 色.黒,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 6,
  },
  footer: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
    marginTop: 20,
    gap: 12,
  },
  deleteBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: 色.地,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontSize: 15,
    color: 色.赤,
    fontWeight: 'bold',
  },
  saveBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: 色.青,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    color: 色.白,
    fontWeight: 'bold',
  },
  targetTypeSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    gap: 6,
    marginBottom: 8,
  },
  // 横向きのスマホ：的の種類を縦に並べる
  横の種類: { flexDirection: 'column', marginBottom: 0 },
  横の種類のボタン: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  typeBtn: {
    flex: 1,
    paddingVertical: 8,
    backgroundColor: 色.地,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 色.地_濃い,
  },
  typeBtnActive: {
    backgroundColor: 色.青,
    borderColor: 色.青,
  },
  typeBtnText: {
    fontSize: 11,
    color: 色.灰,
    fontWeight: 'bold',
  },
  typeBtnTextActive: {
    color: 色.白,
  },
});
