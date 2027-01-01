'use strict';

/**
 * お試しモードの画面の部品（12/6 深夜 本人が案で決めた形。scratchpad の otameshi/an-narabi.png）。
 *   お試しの入口 … ログイン画面のカードの下。金の縁取り「登録せずに試す」と小さな説明。押すと「どんな部で試しますか」
 *   お試しの帯   … お試しの間、いちばん上に出し続ける淡い橙の帯「お試し中｜部の名前｜お試しを終える」
 * 切り替えそのものは src/otameshi.js。
 */

const React = require('react');
const { View, Text, Pressable, Modal, StyleSheet } = require('./rn');
const { 流せる窓 } = require('./NagaseruMado');
const { 色 } = require('./iro.js');
const { 押しやすく } = require('./oshiyasuku');
const お試し = require('./otameshi');

const 部の説明 = Object.freeze({
  高校: '1〜3年・男女',
  大学: '1〜4年・男女',
  一般: '社会人・道場（学年なし）',
});

/** ログイン画面の入口と、部を選ぶ窓 */
/**
 * ホームページの「登録せずに試す」（アプリの住所に ?otameshi）から来たか。来たら部を選ぶ窓を開いて出す（12/7 本人）。
 * 印は住所から消す（読み込み直しや戻るで、また開かないように）
 */
function 住所でお試しを頼まれたか() {
  if (typeof window === 'undefined' || !window.location || typeof URLSearchParams === 'undefined')
    return false;
  const 印 = new URLSearchParams(window.location.search).has('otameshi');
  if (印 && window.history && typeof window.history.replaceState === 'function') {
    const 住所 = new URL(window.location.href);
    住所.searchParams.delete('otameshi');
    window.history.replaceState(window.history.state, '', 住所.pathname + 住所.search + 住所.hash);
  }
  return 印;
}
/** 読み込んだときに 1 回だけ読む（ログイン中に来ても印を住所に残さない。そのあとログアウトしたときに窓が開かないよう、
 *  使ったら下ろす。useState の初めの値の中で住所を書き換えると、開発の StrictMode で 2 回目が false になる。12/7 の点検） */
let 住所の頼み = 住所でお試しを頼まれたか();

function お試しの入口() {
  const [開いている, 開くを置く] = React.useState(() => 住所の頼み);
  React.useEffect(() => {
    住所の頼み = false;
  }, []);
  const [選んだ, 選ぶ] = React.useState('大学');
  return (
    <View style={styles.入口}>
      <Pressable
        testID="お試しの入口"
        accessibilityRole="button"
        onPress={() => 開くを置く(true)}
        style={({ hovered }) => [styles.入口のボタン, hovered && styles.入口のボタン_かざす]}
      >
        <Text style={styles.入口の字}>登録せずに試す</Text>
      </Pressable>
      <Text style={styles.入口の説明}>{'架空の部で、\n記録・分析・出欠などの機能を触れます'}</Text>
      <Modal
        aria-label="どんな部で試しますか"
        visible={開いている}
        transparent
        animationType="slide"
        onRequestClose={() => 開くを置く(false)}
      >
        <View style={styles.幕}>
          <流せる窓 style={styles.選ぶ窓} testID="お試しの部を選ぶ">
            <View style={styles.窓の頭}>
              <Text style={styles.窓の見出し}>どんな部で試しますか</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="閉じる"
                onPress={() => 開くを置く(false)}
                style={押しやすく}
              >
                <Text style={styles.閉じる}>×</Text>
              </Pressable>
            </View>
            <Text style={styles.窓の文}>架空の部員 40 人と、1 年分の記録が入っています。</Text>
            {お試し.部の種類たち.map((種類) => {
              const 選ばれた = 選んだ === 種類;
              return (
                <Pressable
                  key={種類}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: 選ばれた }}
                  onPress={() => 選ぶ(種類)}
                  style={[styles.札, 選ばれた && styles.札_選んだ]}
                >
                  <View style={[styles.丸, 選ばれた && styles.丸_選んだ]}>
                    {選ばれた ? <View style={styles.丸の中} /> : null}
                  </View>
                  <View>
                    <Text style={styles.札の名前}>{種類}</Text>
                    <Text style={styles.札の説明}>{部の説明[種類]}</Text>
                  </View>
                </Pressable>
              );
            })}
            <Text style={styles.注意}>
              {
                '・アカウントは要りません。記録・出欠・分析・設定をすべて触れます\n・この端末の中だけで動き、お試しを終えると消えます\n・AI と写真の読み取りは、見本の答えを返します'
              }
            </Text>
            <Pressable
              testID="お試しを始める"
              accessibilityRole="button"
              onPress={() => お試し.お試しを始める(選んだ)}
              style={styles.始める}
            >
              <Text style={styles.始めるの字}>お試しを始める</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
    </View>
  );
}

/** 「お試しを終えますか？」の確かめ（帯の「お試しを終える」と、設定の「ログアウト」） */
function お試しを終えるか聞く() {
  require('./AppDialog').出す(
    'お試しを終えますか？',
    'お試しで入力・編集した内容は消えます。ログイン画面に戻ります。',
    [
      { text: '続ける', style: 'cancel' },
      { text: '終える', onPress: () => お試し.お試しを終える() },
    ]
  );
}

/** お試しの間、いちばん上に出す帯 */
function お試しの帯({ 部の名前 }) {
  if (!お試し.お試し中()) return null;
  return (
    <View style={styles.帯} testID="お試しの帯">
      <View style={styles.帯の左}>
        <Text style={styles.帯の印}>お試し中</Text>
        <Text style={styles.帯の名前} numberOfLines={1}>
          {部の名前 || ''}
        </Text>
      </View>
      <Pressable
        testID="お試しを終える"
        accessibilityRole="button"
        onPress={お試しを終えるか聞く}
        style={styles.終える}
      >
        <Text style={styles.終えるの字}>お試しを終える</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  入口: { marginTop: 4, marginBottom: 22, marginHorizontal: 24, alignItems: 'center' },
  入口のボタン: {
    alignSelf: 'stretch',
    borderWidth: 1.5,
    borderColor: 色.金,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  入口のボタン_かざす: { backgroundColor: 'rgba(184,150,90,0.12)' },
  入口の字: { color: 色.金_明るい, fontSize: 17, fontWeight: 'bold' },
  入口の説明: { color: '#A09880', fontSize: 12.5, marginTop: 8, textAlign: 'center' },
  幕: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  選ぶ窓: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 26,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  窓の頭: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  窓の見出し: { fontSize: 19, fontWeight: 'bold', color: '#111111' },
  閉じる: { fontSize: 24, color: '#999999', paddingHorizontal: 4 },
  窓の文: { fontSize: 13.5, color: '#555555', lineHeight: 21, marginBottom: 14 },
  札: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  札_選んだ: { borderWidth: 2, borderColor: 色.青, backgroundColor: '#EEF5FF' },
  丸: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#BBBBBB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  丸_選んだ: { borderColor: 色.青 },
  丸の中: { width: 10, height: 10, borderRadius: 5, backgroundColor: 色.青 },
  札の名前: { fontSize: 16, fontWeight: 'bold', color: '#111111' },
  札の説明: { fontSize: 13, color: '#666666', marginTop: 2 },
  注意: {
    fontSize: 12.5,
    color: '#666666',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 16,
    marginHorizontal: 2,
  },
  始める: { backgroundColor: 色.青, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  始めるの字: { color: '#FFFFFF', fontSize: 17, fontWeight: 'bold' },
  帯: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 14,
    paddingRight: 10,
    backgroundColor: 色.橙の地,
    borderBottomWidth: 1,
    borderBottomColor: '#F0D49A',
  },
  帯の左: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  帯の印: {
    backgroundColor: 色.橙_文字,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  帯の名前: { fontSize: 13.5, color: '#6B4708', fontWeight: '600', flexShrink: 1 },
  終える: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9A94F',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  終えるの字: { color: '#8A5A06', fontSize: 13, fontWeight: 'bold' },
});

module.exports = { お試しの入口, お試しの帯, お試しを終えるか聞く };
