'use strict';

const { 色 } = require('./iro.js');
const { View, Text, StyleSheet } = require('./rn');
const { UIConfig } = require('./uiConfig');
const { useScoreStore } = require('./useScoreStore');
const { 計の枠 } = require('./kotaiNoUchiwake');
/** 記録表の左（横の表は上）の、射番の見出しの列。名前の行の見出しは各画面が描く */
const LabelColumn = ({ shots, 横並び: 横 = false, 内訳の枠 = '' }) => {
  const 交代の見せ方 = useScoreStore((状態) => 状態.交代の見せ方);
  const 見出し = 計の枠(内訳の枠, 交代の見せ方, 横);
  const viewScale = useScoreStore((状態) => 状態.viewScale);
  const 倍率 = typeof viewScale === 'number' && !isNaN(viewScale) && viewScale > 0 ? viewScale : 1;
  const 番号たち = [];
  // 縦の表は下から上へ数える（1射目が下）。横の表は左から右へ数える
  if (横) for (let 番 = 1; 番 <= shots; 番++) 番号たち.push(番);
  else for (let 番 = shots; 番 >= 1; 番--) 番号たち.push(番);
  return (
    <View
      // 番号も「計」「名」も、マスと名前の欄の読みに入っている。目で見るためだけの列
      aria-hidden
      style={[
        styles.column,
        横
          ? {
              width: (UIConfig.cellWidth * shots + 見出し.幅) * 倍率,
              height: UIConfig.cellHeight * 倍率,
              flexDirection: 'row',
              flexShrink: 0,
              borderLeftWidth: 0,
              borderTopWidth: 1.5,
              borderTopColor: 色.黒,
            }
          : { width: UIConfig.headerWidth * 倍率 },
      ]}
    >
      <View style={{ flexDirection: 横 ? 'row-reverse' : 'column' }}>
        <View
          style={[
            styles.header,
            横
              ? {
                  width: 見出し.幅 * 倍率,
                  height: UIConfig.cellHeight * 倍率,
                  borderBottomWidth: 0,
                  borderRightWidth: 0,
                  borderLeftWidth: 1.5,
                  borderLeftColor: 色.黒,
                }
              : { height: 見出し.高さ * 倍率 },
          ]}
        >
          <Text style={[styles.headerText, { fontSize: 13 * 倍率 }]}>計</Text>
        </View>
        <View style={横 ? { flexDirection: 'row' } : undefined}>
          {番号たち.map((番号) => {
            // 立の切れ目。縦では下の線、横では右の線を太くする
            const 縦の切れ目 = (番号 - 1) % 4 === 0 && 番号 !== 1;
            const 切れ目 = 横 ? 番号 % 4 === 0 && 番号 !== 番号たち.length : 縦の切れ目;
            return (
              <View
                key={番号}
                style={[
                  styles.cell,
                  横
                    ? {
                        width: UIConfig.cellWidth * 倍率,
                        height: UIConfig.cellHeight * 倍率,
                        borderRightWidth: 切れ目 ? 2 : 1,
                        borderRightColor: 色.黒,
                      }
                    : {
                        height: UIConfig.cellHeight * 倍率,
                        borderBottomWidth: 縦の切れ目 ? 2 : 1,
                        borderBottomColor: 色.黒,
                      },
                ]}
              >
                <Text style={[styles.numText, { fontSize: 13 * 倍率 }]}>{番号}</Text>
              </View>
            );
          })}
        </View>
      </View>
      {横 ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            // 見出しと本体の区切りなので、ますの線（1px）より太くする
            height: 3,
            backgroundColor: 色.黒,
          }}
        />
      ) : null}
    </View>
  );
};
const styles = StyleSheet.create({
  column: {
    width: UIConfig.headerWidth,
    backgroundColor: 色.地,
    borderLeftWidth: 1.5,
    borderLeftColor: 色.黒,
  },
  header: {
    height: UIConfig.headerHeight,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 1.5,
    borderBottomColor: 色.黒,
    borderRightWidth: 1.5,
    borderRightColor: 色.黒,
  },
  headerText: { color: 色.文字_二, fontSize: 10, fontWeight: 'bold' },
  cell: {
    height: UIConfig.cellHeight,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 色.地,
    borderRightWidth: 1.5,
    borderRightColor: 色.黒,
  },
  numText: { color: 色.文字_二, fontSize: 10 },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.LabelColumn = LabelColumn;
