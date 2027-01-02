import iroの組 from './iro.js';
const { 色 } = iroの組;
/**
 * 矢所を的の上に点で見せる部品（見るだけ。置くのは ArrowLocationPopover）。
 * 矢所は的の中心を 0・半径を 1 とした座標。いまの的の種類のものだけを出す
 */

import { View, Text, StyleSheet } from './rn';

import { useストアの一部 } from './storeSlice';

/** 的の種類と、その名前 */
export const 的の種類たち = [
  ['kasumi36', '霞的(尺二寸)'],
  ['hoshi36', '星的(尺二寸)'],
  ['hoshi24', '星的(八寸)'],
];

/** ほかの種類の的で付けた矢所の本数。[名前, 本数] の並び（無い種類は出さない） */
export const ほかの的の本数 = (矢所たち, いまの的) =>
  的の種類たち
    .filter(([種類]) => 種類 !== いまの的)
    .map(([種類, 名]) => [
      名,
      (矢所たち || []).filter(
        (矢) => 矢 && Number.isFinite(矢.x) && Number.isFinite(矢.y) && (矢.targetType || 'kasumi36') === 種類
      ).length,
    ])
    .filter(([, 本数]) => 本数 > 0);

/** 欄の外に置かれた矢（2026-12-31 より前）も、端に寄せて見えるようにする。点の半分の大きさだけ内側に収める */
export const 見える所 = (位置, 大きさ, 点の半分) => Math.max(点の半分, Math.min(大きさ - 点の半分, 位置));

export const ArrowLocationView = ({ arrowLocations = [], size = 200, targetType, hideNumbers = false }) => {
  const { arrowTargetType: storeTargetType } = useストアの一部(['arrowTargetType']);
  const arrowTargetType = targetType || storeTargetType;

  const radius = size / 2;
  const isHoshi24 = arrowTargetType === 'hoshi24';
  const targetVisualSize = isHoshi24 ? size * 0.5 : size * 0.75;
  const targetVisualRadius = targetVisualSize / 2;

  // 保存された正規化座標（的の半径に対する比率）からピクセル座標を復元する基準半径
  const targetRadius = isHoshi24 ? radius * 0.5 : radius * 0.75;

  // 的のビジュアル描画
  const renderTarget = () => {
    if (arrowTargetType === 'kasumi36') {
      return (
        <View
          style={[
            styles.targetBase,
            {
              width: targetVisualSize,
              height: targetVisualSize,
              borderRadius: targetVisualRadius,
              backgroundColor: 色.的の黒,
            },
          ]}
        >
          {/* 外の黒の内側に、白と黒を交互に重ねる（直径は 5/6・4/6…1/6） */}
          {[5, 4, 3, 2, 1].map((六分の) => (
            <View
              key={六分の}
              style={[
                styles.targetLayer,
                {
                  width: (targetVisualSize * 六分の) / 6,
                  height: (targetVisualSize * 六分の) / 6,
                  borderRadius: (targetVisualRadius * 六分の) / 6,
                  backgroundColor: 六分の % 2 === 1 ? 色.的の白 : 色.的の黒,
                },
              ]}
            />
          ))}
        </View>
      );
    } else {
      // 星的（尺二寸・八寸。大きさは上の targetVisualSize で変わる）。中の黒丸は的の 1/4
      const starSize = targetVisualSize * 0.25;
      return (
        <View
          style={[
            styles.targetBase,
            styles.hoshiBase,
            { width: targetVisualSize, height: targetVisualSize, borderRadius: targetVisualRadius },
          ]}
        >
          <View
            style={[
              styles.targetLayer,
              { width: starSize, height: starSize, borderRadius: starSize / 2, backgroundColor: 色.的の黒 },
            ]}
          />
        </View>
      );
    }
  };

  // 的の種類が一致する矢所のみをフィルタリング
  // loc.targetType がない古いデータはデフォルトの 'kasumi36' とみなす
  const filteredLocations = arrowLocations.map((loc) => {
    // 座標が数でない矢所（壊れた控え・古い版の形）は描かない（「矢所がある」とも数えない）
    if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y)) return null;
    const locTargetType = loc.targetType || 'kasumi36';
    if (locTargetType !== arrowTargetType) return null;
    return loc;
  });

  // 矢所があるか確認（フィルタリング後のデータで判定）
  const hasLocations = filteredLocations.some((loc) => loc !== null && loc !== undefined);
  if (!hasLocations) {
    // ほかの的で付けた分があるのに「記録なし」とだけ言うと、消えたように見える（2027-01-02 本人）
    const ほか = ほかの的の本数(arrowLocations, arrowTargetType);
    return (
      <View style={[styles.container, { width: size, height: size }]}>
        {renderTarget()}
        <View style={styles.noDataOverlay}>
          <Text style={styles.noDataText}>
            {ほか.length
              ? (size < 160 // 比べる小さい図には、名前まで入らない
                  ? ['ほかの的に', `${ほか.reduce((和, [, 本数]) => 和 + 本数, 0)} 本`]
                  : ['この的の記録はありません', ...ほか.map(([名, 本数]) => `${名}に ${本数} 本`)]
                ).join('\n')
              : '矢所記録なし'}
          </Text>
        </View>
      </View>
    );
  }

  // 矢所マークのプロット
  const useDot = hideNumbers || filteredLocations.filter(Boolean).length > 12;
  const markerSize = useDot ? 8 : 18;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {renderTarget()}

      {/* 矢所マークのプロット */}
      {filteredLocations.map((loc, idx) => {
        if (!loc) return null;

        // 正規化座標からピクセル位置に変換 (的のスケールに正確に合わせる)
        const posX = 見える所(radius + loc.x * targetRadius, size, markerSize / 2);
        const posY = 見える所(radius + loc.y * targetRadius, size, markerSize / 2);

        const isHit = loc.mark === '○';
        const shotIndex = loc.shotIndex !== undefined ? loc.shotIndex : idx;

        if (useDot) {
          // 小さな点（12 本を超えるとき）。番号は出さない
          return (
            <View
              key={`view-marker-${idx}`}
              style={{
                position: 'absolute',
                left: posX - markerSize / 2,
                top: posY - markerSize / 2,
                width: markerSize,
                height: markerSize,
                borderRadius: markerSize / 2,
                backgroundColor: isHit ? 色.緑 : 色.赤,
                borderColor: 色.白,
                borderWidth: 0.8,
                zIndex: 10,
              }}
            />
          );
        } else {
          // 番号つきの丸（12 本まで）。的中は緑、外れは赤
          return (
            <View
              key={`view-marker-${idx}`}
              style={[
                styles.marker,
                {
                  left: posX - markerSize / 2,
                  top: posY - markerSize / 2,
                  width: markerSize,
                  height: markerSize,
                  borderRadius: markerSize / 2,
                  backgroundColor: isHit ? 色.緑 : 色.赤,
                  borderColor: 色.白,
                  borderWidth: 1,
                },
              ]}
            >
              {/* 射の番号はふつうの数字（丸数字は 20 射までしか無く、21 射目から形が変わっていた） */}
              <Text style={styles.markerText}>{shotIndex + 1}</Text>
            </View>
          );
        }
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 色.地_濃い, // 外れ(×)のグレー領域を視覚化
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 色.区切り,
    overflow: 'hidden',
  },
  targetBase: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 色.区切り,
    backgroundColor: 色.白,
  },
  targetLayer: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.05)',
  },
  hoshiBase: {
    backgroundColor: 色.的の白,
    borderWidth: 1,
    borderColor: 色.的の黒,
  },
  marker: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: 色.黒,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.5,
    elevation: 2,
    zIndex: 10,
  },
  markerText: {
    color: 色.白,
    fontSize: 9,
    fontWeight: 'bold',
  },
  noDataOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  noDataText: {
    fontSize: 12,
    color: 色.灰,
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: 18,
  },
});
