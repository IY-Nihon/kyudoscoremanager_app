'use strict';

/**
 * 年のふりかえりの窓（2026-12-17 本人「一旦アプリで作って、後で見た目や中身を確認したい」）。
 * 1 人の一年を、1 枚ずつめくって見る：表紙 → クイズ → 距離 → 忘れられない一日 → 得意な矢 → まとめの 1 枚（保存できる）。
 * 数え方は src/furikaeriKazu.js、まとめの絵は src/furikaeriE.js。出すものが無いカードは飛ばす。
 * いまの入口は分析のメンバーの詳しい窓だけ（開いたとき自動で出すのは、見た目を確かめてもらってから）。
 */
const React = require('react');
const { View, Text, StyleSheet, Modal, Pressable, Image, ScrollView } = require('./rn');
const { 色 } = require('./iro.js');
const Icons = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');
const { formatMemberName } = require('./formatMemberName');
const { 年を数える, クイズを作る } = require('./furikaeriKazu');
const { まとめの絵 } = require('./furikaeriE');

/** 絵を端末に保存する。スマホの web は共有の画面（写真に保存・SNS へ）を出し、使えなければダウンロードする */
async function 絵を保存する(絵, 名) {
  const 荷 = await (await fetch(絵)).blob();
  const 指で使う = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (指で使う && typeof File !== 'undefined' && navigator.canShare) {
    const 物 = new File([荷], 名, { type: 'image/png' });
    if (navigator.canShare({ files: [物] })) {
      try {
        await navigator.share({ files: [物] });
      } catch (誤り) {
        // 共有の画面を閉じただけなら、何もしない
        if (!誤り || 誤り.name !== 'AbortError') throw 誤り;
      }
      return;
    }
  }
  const 住所 = URL.createObjectURL(荷);
  const 札 = document.createElement('a');
  札.href = 住所;
  札.download = 名;
  document.body.appendChild(札);
  札.click();
  札.remove();
  setTimeout(() => URL.revokeObjectURL(住所), 10_000);
}

const 題字 = ({ children }) => <Text style={styles.題字}>{children}</Text>;
const 小字 = ({ children, style = null }) => <Text style={[styles.小字, style]}>{children}</Text>;

const 的 = () => (
  <View style={styles.的} pointerEvents="none">
    {[300, 208, 112].map((径) => (
      <View key={径} style={[styles.的の輪, { width: 径, height: 径, borderRadius: 径 / 2 }]} />
    ))}
  </View>
);

const クイズ = ({ 数, 問い }) => {
  const [選んだ, 選ぶ] = React.useState(null);
  return (
    <View style={styles.中}>
      <小字>クイズ</小字>
      <題字>一番中ったのは何月？</題字>
      <View style={styles.選択肢}>
        {問い.選択肢.map((月) => {
          const 正 = 選んだ !== null && 月 === 問い.答え;
          return (
            <Pressable
              key={月}
              testID={`振返-答え-${月}`}
              accessibilityRole="button"
              disabled={選んだ !== null}
              onPress={() => 選ぶ(月)}
              style={[styles.答え, 正 && styles.答え_正, 選んだ === 月 && !正 && styles.答え_違う]}
            >
              <Text style={[styles.答えの字, 正 && { color: 色.振返_紺 }]}>{月}月</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ minHeight: 60 }} accessibilityLiveRegion="polite">
        {選んだ !== null ? (
          <Text style={styles.本文}>
            {選んだ === 問い.答え ? '正解。' : 'おしい。'}
            {`${問い.答え}月は ${数.一番の月.射}射で ${数.一番の月.的中}中。的中率 ${数.一番の月.率.toFixed(1)}%`}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

const 距離 = ({ 数 }) => {
  const { km, 駅, 次の駅, 次まで } = 数.距離;
  return (
    <View style={styles.中}>
      <小字>矢が飛んだ距離</小字>
      <Text style={styles.大きな数}>
        {km < 10 ? km.toFixed(1) : Math.round(km)}
        <Text style={styles.単位}> km</Text>
      </Text>
      <View style={styles.道}>
        <View style={styles.道の点} />
        <View style={styles.道の線} />
        <View style={styles.道の的} />
      </View>
      <題字>{駅 ? `東京から${駅}まで届く` : '東京から品川の手前まで'}</題字>
      <小字>
        {`28m × ${数.射.toLocaleString('ja-JP')}射（線路の長さで比べた）`}
        {次の駅 ? `。${次の駅}まであと ${次まで.toFixed(1)}km` : ''}
      </小字>
    </View>
  );
};

const 一日 = ({ 数 }) => {
  const 日 = 数.一番の日;
  return (
    <View style={styles.中}>
      <小字>忘れられない一日</小字>
      <題字>{`${日.月}月${日.日}日${日.題 ? `　${日.題}` : ''}`}</題字>
      <Text style={styles.連中の丸} accessibilityLabel={`${日.連中}連中`}>
        {'○'.repeat(Math.min(日.連中, 60))}
      </Text>
      <Text style={styles.本文}>{`この日だけで ${日.連中} 連中。今年の一日で一番長い`}</Text>
      <小字>{`${日.射}射 ${日.的中}中`}</小字>
    </View>
  );
};

const 矢 = ({ 数 }) => {
  const 一番 = Math.max(...数.矢.map((一つ) => 一つ.率), 1);
  return (
    <View style={styles.中}>
      <小字>1 立の中では</小字>
      <題字>{`${数.得意な矢 + 1}本目が一番中る`}</題字>
      <View style={styles.柱たち}>
        {数.矢.map((一つ, 番) => (
          <View key={番} style={styles.柱の列}>
            <Text style={[styles.本文, 番 === 数.得意な矢 && { color: 色.振返_金 }]}>{Math.round(一つ.率)}%</Text>
            <View
              style={{
                width: '70%',
                height: 150 * (一つ.率 / 一番),
                backgroundColor: 番 === 数.得意な矢 ? 色.振返_金 : 色.振返_線,
              }}
            />
            <小字>{番 + 1}本目</小字>
          </View>
        ))}
      </View>
    </View>
  );
};

/** 一番の矢と二番目の差（ポイント）。ほとんど同じなら「得意」と言わない */
const 矢の差 = (数) => {
  const 順 = 数.矢.map((一つ) => 一つ.率).sort((甲, 乙) => 乙 - 甲);
  return 順[0] - 順[1];
};

const まとめ = ({ 数, 名前, 仲間の名前 }) => {
  const [形, 形を置く] = React.useState(/** @type {'縦長'|'正方形'} */ ('縦長'));
  const [保存の誤り, 誤りを置く] = React.useState(false);
  const 絵 = React.useMemo(() => まとめの絵({ 数, 名前, 仲間の名前, 形 }), [数, 名前, 仲間の名前, 形]);
  return (
    <View style={styles.まとめ}>
      {絵 ? (
        <Image
          source={{ uri: 絵 }}
          style={styles.まとめの絵}
          resizeMode="contain"
          testID="振返-まとめの絵"
          accessibilityLabel={`${数.年}年のまとめ。${名前}さんは「${数.題.題}」。${数.射}射 ${数.的中}中、的中率 ${数.率.toFixed(1)}%、皆中 ${数.皆中}回`}
        />
      ) : null}
      <View style={styles.保存の行}>
        {/** @type {const} */ (['縦長', '正方形']).map((名) => (
          <Pressable
            key={名}
            accessibilityRole="button"
            accessibilityState={{ selected: 形 === 名 }}
            onPress={() => 形を置く(名)}
            style={[styles.形, 形 === 名 && styles.形_選んだ]}
          >
            <Text style={styles.形の字}>{名}</Text>
          </Pressable>
        ))}
        <Pressable
          testID="振返-保存"
          accessibilityRole="button"
          onPress={() => {
            誤りを置く(false);
            絵を保存する(絵, `furikaeri-${数.年}.png`).catch(() => 誤りを置く(true));
          }}
          style={styles.保存}
        >
          <Text style={styles.保存の字}>画像を保存</Text>
        </Pressable>
      </View>
      {保存の誤り ? <小字>保存できませんでした。もう一度押してください</小字> : null}
    </View>
  );
};

const ふりかえりの窓 = ({ 部員, 年, 閉じる }) => {
  const sessions = useScoreStore((店) => 店.sessions);
  const members = useScoreStore((店) => 店.members);
  const alumni = useScoreStore((店) => 店.alumni);
  const [枚目, 枚目を置く] = React.useState(0);
  const 数 = React.useMemo(() => 年を数える(sessions, 部員.id, 年), [sessions, 部員.id, 年]);
  const 全員 = React.useMemo(() => [...(members || []), ...(alumni || [])], [members, alumni]);
  const 名前 = formatMemberName(部員.name, 全員);
  const 仲間 = 数 && 数.仲間 ? 全員.find((人) => String(人.id) === 数.仲間.id) : null;
  const 仲間の名前 = 仲間 ? formatMemberName(仲間.name, 全員) : undefined;
  const 問い = React.useMemo(() => クイズを作る(数), [数]);

  const カードたち = !数
    ? []
    : [
        <View key="表紙" style={styles.表紙}>
          <的 />
          <Text style={styles.大きな数}>{年}</Text>
          <Text style={styles.表紙の字}>{`${名前}さんの\n一年のふりかえり`}</Text>
          <小字>{`${数.日数}日、${数.射.toLocaleString('ja-JP')}射。どんな一年だった？`}</小字>
        </View>,
        問い && <クイズ key="クイズ" 数={数} 問い={問い} />,
        <距離 key="距離" 数={数} />,
        数.一番の日 && 数.一番の日.連中 >= 3 && <一日 key="一日" 数={数} />,
        数.得意な矢 !== null && 矢の差(数) >= 2 && <矢 key="矢" 数={数} />,
        <まとめ key="まとめ" 数={数} 名前={名前} 仲間の名前={仲間の名前} />,
      ].filter(Boolean);
  const 今 = Math.min(枚目, Math.max(カードたち.length - 1, 0));
  const 最後 = 今 >= カードたち.length - 1;

  return (
    <Modal visible animationType="fade" onRequestClose={閉じる}>
      <View style={styles.地} testID="振返の窓">
        <View style={styles.箱}>
          <View style={styles.頭}>
            <View style={styles.進み}>
              {カードたち.map((_, 番) => (
                <View key={番} style={[styles.進みの線, 番 <= 今 && { backgroundColor: 色.振返_金 }]} />
              ))}
            </View>
            <Pressable testID="振返-閉じる" accessibilityRole="button" accessibilityLabel="閉じる" onPress={閉じる} style={styles.閉じる}>
              <Icons.Ionicons name="close" size={24} color={色.振返_字} />
            </Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} key={今}>
            {数 ? (
              カードたち[今]
            ) : (
              <View style={styles.中}>
                <題字>{`${年}年の記録がまだありません`}</題字>
              </View>
            )}
          </ScrollView>
          {数 ? (
            <View style={styles.足}>
              <Pressable
                accessibilityRole="button"
                onPress={() => 枚目を置く(Math.max(0, 今 - 1))}
                style={[styles.送る, 今 === 0 && { opacity: 0 }]}
                disabled={今 === 0}
              >
                <Text style={styles.送るの字}>戻る</Text>
              </Pressable>
              <Pressable
                testID="振返-次へ"
                accessibilityRole="button"
                onPress={() => (最後 ? 閉じる() : 枚目を置く(今 + 1))}
                style={[styles.送る, !最後 && styles.送る_次]}
              >
                <Text style={[styles.送るの字, !最後 && { color: 色.振返_紺 }]}>{最後 ? '終わる' : 今 === 0 ? 'めくる' : '次へ'}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  地: { flex: 1, backgroundColor: 色.振返_紺, alignItems: 'center' },
  箱: { flex: 1, width: '100%', maxWidth: 480, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  頭: { flexDirection: 'row', alignItems: 'center' },
  進み: { flex: 1, flexDirection: 'row', gap: 4 },
  進みの線: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 色.振返_外れ },
  閉じる: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  中: { flex: 1, justifyContent: 'center', gap: 16, paddingVertical: 16 },
  表紙: { flex: 1, justifyContent: 'flex-end', gap: 8, paddingBottom: 32, minHeight: 400, overflow: 'hidden' },
  的: { position: 'absolute', top: 20, right: -90, width: 300, height: 300, alignItems: 'center', justifyContent: 'center' },
  的の輪: { position: 'absolute', borderWidth: 16, borderColor: 色.振返_字 },
  表紙の字: { color: 色.振返_字, fontSize: 28, lineHeight: 40, fontWeight: 'bold' },
  題字: { color: 色.振返_字, fontSize: 24, lineHeight: 34, fontWeight: 'bold' },
  小字: { color: 色.振返_薄い, fontSize: 14, lineHeight: 22 },
  本文: { color: 色.振返_字, fontSize: 16, lineHeight: 26 },
  大きな数: { color: 色.振返_字, fontSize: 72, lineHeight: 84, fontWeight: 'bold' },
  単位: { color: 色.振返_字, fontSize: 24 },
  選択肢: { flexDirection: 'row', gap: 10 },
  答え: { flex: 1, minHeight: 64, borderRadius: 10, borderWidth: 1, borderColor: 色.振返_線, alignItems: 'center', justifyContent: 'center' },
  答え_正: { backgroundColor: 色.振返_金, borderColor: 色.振返_金 },
  答え_違う: { backgroundColor: 色.振返_外れ },
  答えの字: { color: 色.振返_字, fontSize: 20, fontWeight: 'bold' },
  道: { flexDirection: 'row', alignItems: 'center' },
  道の点: { width: 10, height: 10, borderRadius: 5, backgroundColor: 色.振返_字 },
  道の線: { flex: 1, height: 3, backgroundColor: 色.振返_金 },
  道の的: { width: 26, height: 26, borderRadius: 13, borderWidth: 5, borderColor: 色.振返_字 },
  連中の丸: { color: 色.振返_金, fontSize: 30, lineHeight: 40, letterSpacing: 2 },
  柱たち: { flexDirection: 'row', alignItems: 'flex-end', height: 220 },
  柱の列: { flex: 1, alignItems: 'center', gap: 4 },
  まとめ: { flex: 1, gap: 12, paddingTop: 4 },
  まとめの絵: { flex: 1, width: '100%', minHeight: 380 },
  保存の行: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  形: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center' },
  形_選んだ: { backgroundColor: 色.振返_外れ },
  形の字: { color: 色.振返_字, fontSize: 14 },
  保存: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 色.振返_金 },
  保存の字: { color: 色.振返_紺, fontSize: 16, fontWeight: 'bold' },
  足: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 },
  送る: { minWidth: 110, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  送る_次: { backgroundColor: 色.振返_字 },
  送るの字: { color: 色.振返_字, fontSize: 16, fontWeight: 'bold' },
});

module.exports = { ふりかえりの窓 };
