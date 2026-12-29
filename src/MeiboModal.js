'use strict';

/**
 * 名簿を貼り付けて、メンバーをまとめて登録する窓（2026-12-29 本人。3 枚の案を見て「うん」）。
 *
 *   ① 名簿を貼るか、Excel・CSV を選ぶ（端末の中で文字にして、貼る欄に入れる。何が送られるかがそのまま見える）
 *   ② 「読み取る」で AI に読ませる（電話・住所・メールの列は外してから送る。src/meiboMoji.js）
 *   ③ 確かめる：名前・学年・性別を直し、いらない人を外して「〇人を登録する」。押すまで登録しない
 *
 * 学年が分からない人は、選ぶまで登録できない（1 年とみなさない）。性別は未設定のままでよい（12/29 本人）。
 * 読ませた名簿は、改善のための保存には残さない（プライバシーポリシーの保存する情報に名簿が無い）。
 * どのタブからも開けるよう MainNavigator に 1 つ置き、店の 名簿の窓 で開く。
 */
const React = require('react');
const {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} = require('./rn');
const Icons = require('./ionicons-only');
const { 色 } = require('./iro.js');
const { useScoreStore } = require('./useScoreStore');
const 学 = require('./gakunen');
const { use団体の決まり } = require('./useGakunen');
const 字に = require('./meiboMoji');
const 読 = require('./meiboYomitori');
const 待ち = require('./ocrMatsu');

const 性別たち = ['男子', '女子', '未設定'];
const 貼る見本 = '1年\n山田 太郎 男\n佐藤 花子 女\n2年\n鈴木 一郎 男';

/** 読めなかったときの文 */
function 誤りの文(誤り, 待った長さ) {
  const 字 = String((誤り && 誤り.message) || 誤り || '');
  if (/429|503|401|ログインしていない|network|fetch|Load failed/i.test(字))
    return 待ち.読み取りの誤りの文(字, 待った長さ);
  return '名簿を読み取れませんでした。もう一度お試しください。';
}

/** 選ぶ札の並び（学年・性別） */
const 選びの段 = ({ 値たち, 今, 名前にする, 選ぶ }) => (
  <View style={styles.選びの段}>
    {値たち.map((値) => (
      <Pressable
        key={String(値)}
        accessibilityRole="radio"
        aria-checked={値 === 今}
        onPress={() => 選ぶ(値)}
        style={[styles.選び, 値 === 今 && { backgroundColor: 色.青 }]}
      >
        <Text style={[styles.選びの字, 値 === 今 && { color: 色.白, fontWeight: 'bold' }]}>
          {名前にする(値)}
        </Text>
      </Pressable>
    ))}
  </View>
);

/** 確かめる画面の 1 人 */
const 一人の行 = React.memo(function 一人の行({ 行, 決まり, 開いた, 開く, 直す }) {
  const 学年の名 = 行.学年 === null ? '学年を選ぶ' : 学.学年の値の名前(行.学年, 決まり);
  const 札 = (種, 字, 足りない) => (
    <Pressable
      accessibilityRole="button"
      aria-label={`${行.名前}の${種}を選ぶ（今は${字}）`}
      onPress={() => 開く(行.鍵, 種)}
      style={[
        styles.札,
        開いた === 種 && { borderColor: 色.青 },
        足りない && { borderColor: 色.橙, backgroundColor: 色.橙の地 },
      ]}
    >
      <Text style={[styles.札の字, 足りない && { color: 色.橙_文字 }]}>{字} ▾</Text>
    </Pressable>
  );
  return (
    <View style={styles.行の枠} testID="名簿の行">
      <View style={[styles.行, 行.外す && { opacity: 0.55 }]}>
        <View style={styles.名前と札}>
          <View style={styles.名前の所}>
            {開いた === '名前' ? (
              <TextInput
                aria-label="名前"
                autoFocus
                value={行.名前}
                onChangeText={(字) => 直す(行.鍵, { 名前: 字 })}
                onBlur={() => 開く(行.鍵, null)}
                onSubmitEditing={() => 開く(行.鍵, null)}
                style={styles.名前の欄}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                aria-label={`${行.名前}の名前を直す`}
                disabled={行.外す}
                onPress={() => 開く(行.鍵, '名前')}
              >
                <Text style={[styles.名前, 行.外す && { textDecorationLine: 'line-through' }]}>
                  {行.名前 || '名前を入れてください'}
                </Text>
              </Pressable>
            )}
            {行.注意 ? <Text style={styles.注意}>{行.注意}</Text> : null}
          </View>
          {行.外す ? null : (
            <View style={styles.札たち}>
              {決まり.学年なし ? null : 札('学年', 学年の名, 行.学年 === null)}
              {札('性別', 学.性別の名前(行.性別, 決まり), false)}
            </View>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          aria-label={行.外す ? `${行.名前}を戻す` : `${行.名前}を外す`}
          onPress={() => {
            開く(行.鍵, null);
            直す(行.鍵, { 外す: !行.外す });
          }}
          style={styles.外す所}
        >
          {行.外す ? (
            <Text style={{ fontSize: 14, color: 色.青 }}>戻す</Text>
          ) : (
            <Icons.Ionicons name="close" size={20} color={色.灰} />
          )}
        </Pressable>
      </View>
      {開いた === '学年' ? (
        <選びの段
          値たち={[...決まり.在籍の学年, 決まり.その他の学年]}
          今={行.学年}
          名前にする={(値) => 学.学年の値の名前(値, 決まり)}
          選ぶ={(値) => {
            直す(行.鍵, { 学年: 値 });
            開く(行.鍵, null);
          }}
        />
      ) : 開いた === '性別' ? (
        <選びの段
          値たち={性別たち}
          今={行.性別}
          名前にする={(値) => 学.性別の名前(値, 決まり)}
          選ぶ={(値) => {
            直す(行.鍵, { 性別: 値 });
            開く(行.鍵, null);
          }}
        />
      ) : null}
    </View>
  );
});

const MeiboModal = () => {
  const 出す = useScoreStore((状態) => 状態.名簿の窓);
  const 決まり = use団体の決まり();
  const [字, 字を置く] = React.useState('');
  const [誤り, 誤りを置く] = React.useState('');
  const [読み始め, 読み始めを置く] = React.useState(0);
  const [秒, 秒を置く] = React.useState(0);
  const [結果, 結果を置く] = React.useState(null); // { 行たち, 知らせ, 数（読み取ったときに入れる人） }
  const [開いた, 開いたを置く] = React.useState(null); // { 鍵, 種 }
  // この回の番号。やめたら進め、前の回の答えは捨てる
  const 回 = React.useRef(0);
  const 止め = React.useRef(null);
  // 登録を続けて 2 回押しても 1 回だけ
  const 登録した = React.useRef(false);

  React.useEffect(() => {
    if (!読み始め) return undefined;
    const 時計 = setInterval(() => 秒を置く(Math.floor((Date.now() - 読み始め) / 1000)), 1000);
    return () => clearInterval(時計);
  }, [読み始め]);
  // 読んでいる間と確かめている間は、新しい版への自動の読み込み直しを待たせる（src/UpdateBar.js）
  const 途中か = !!読み始め || !!結果;
  React.useEffect(() => {
    待ち.預けた読み取りを置く(途中か, '名簿');
    return () => 待ち.預けた読み取りを置く(false, '名簿');
  }, [途中か]);

  // 開いたままログアウトになっても、次に入ったとき（別の団体かもしれない）に窓が出ないように
  React.useEffect(() => () => useScoreStore.setState({ 名簿の窓: false }), []);

  const 読むのをやめる = () => {
    回.current += 1;
    if (止め.current) 止め.current.abort();
    止め.current = null;
    読み始めを置く(0);
    秒を置く(0);
  };
  const 片付けて閉じる = () => {
    読むのをやめる();
    字を置く('');
    誤りを置く('');
    結果を置く(null);
    開いたを置く(null);
    useScoreStore.setState({ 名簿の窓: false });
  };
  const 閉じる = () => {
    if (!結果) return 片付けて閉じる();
    Alert.alert('確認', 'まだ登録していません。読み取った名簿を捨てて閉じますか？', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '閉じる', style: 'destructive', onPress: 片付けて閉じる },
    ]);
  };

  const ファイルを選ぶ = async () => {
    誤りを置く('');
    try {
      // 種類（MIME）で絞ると、端末によって Excel や CSV が灰色で選べないことがあるので、拡張子でも頼む
      const 選んだ = await require('expo-document-picker').getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'text/csv',
          'text/plain',
          '.xlsx',
          '.csv',
          '.txt',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      const 一つ = !選んだ.canceled && 選んだ.assets && 選んだ.assets[0];
      if (!一つ) return;
      const 元 = 一つ.file || (await fetch(一つ.uri).then((返り) => 返り.blob()));
      const 中身 = new Uint8Array(await new Response(元).arrayBuffer());
      字を置く(字に.ファイルを字にする(一つ.name || '', 中身));
    } catch (e) {
      const 文 = String((e && e.message) || '');
      // 自分で書いた文（。で終わる日本語）だけそのまま出す
      誤りを置く(
        /。$/.test(文) ? 文 : 'ファイルを開けませんでした。名簿の部分をコピーして貼り付けてください。'
      );
    }
  };

  const 読み取る = async () => {
    if (読み始め) return;
    if (require('./otameshi').お試しでは断る()) return;
    const 長すぎる = '名簿が長すぎます。名前・学年・性別のところだけを貼り付けてください。';
    // 外す前にも長さを見る（とても長い字は、外すだけで時間がかかる）
    if (字.length > 読.字数の上限 * 5) return 誤りを置く(長すぎる);
    const 送る字 = 字に.送る字にする(字);
    if (!送る字) return 誤りを置く('名簿を貼り付けるか、ファイルを選んでください。');
    if (送る字.length > 読.字数の上限) return 誤りを置く(長すぎる);
    if (!useScoreStore.getState().isNetworkOnline)
      return 誤りを置く('通信できません。電波の良い場所で、もう一度お試しください。');
    誤りを置く('');
    const この回 = (回.current += 1);
    const 始め = Date.now();
    止め.current = typeof AbortController !== 'undefined' ? new AbortController() : null;
    読み始めを置く(始め);
    秒を置く(0);
    登録した.current = false;
    try {
      const 返り = await require('./geminiChukei').中継へfetch(
        '/v1beta/models/gemini-3.6-flash:generateContent',
        {
          method: 'POST',
          ...(止め.current ? { signal: 止め.current.signal } : {}),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(読.送る体(送る字)),
        }
      );
      if (この回 !== 回.current) return;
      if (!返り.ok) throw new Error(String(返り.status));
      const 答え = 読.答えを取り出す(await 返り.json());
      if (この回 !== 回.current) return;
      if (!答え) throw new Error('答えの形が違う');
      const 出た = 読.答えを確かめる(答え, 送る字, {
        名簿: useScoreStore.getState().members,
        決まり,
      });
      if (!出た.行たち.length) {
        誤りを置く('名前を見つけられませんでした。メンバーの名前が入った名簿か、確かめてください。');
        return;
      }
      結果を置く({ ...出た, 数: 出た.行たち.filter((行) => !行.外す).length });
    } catch (e) {
      if (この回 !== 回.current) return;
      try {
        // 名簿の中身は残さない（誤りの字だけ）
        require('./errorReporter').行動を残す(
          '名簿の読み取りの失敗',
          String((e && e.message) || e).slice(0, 100)
        );
      } catch {
        /* 残せなくてもよい */
      }
      誤りを置く(誤りの文(e, Date.now() - 始め));
    } finally {
      if (この回 === 回.current) {
        読み始めを置く(0);
        秒を置く(0);
        止め.current = null;
      }
    }
  };

  const 直す = React.useCallback(
    (鍵, 変更) =>
      結果を置く((前) =>
        前 ? { ...前, 行たち: 前.行たち.map((行) => (行.鍵 === 鍵 ? { ...行, ...変更 } : 行)) } : 前
      ),
    []
  );
  const 開く = React.useCallback(
    (鍵, 種) =>
      開いたを置く((前) =>
        !種 ? (前 && 前.鍵 === 鍵 ? null : 前) : 前 && 前.鍵 === 鍵 && 前.種 === 種 ? null : { 鍵, 種 }
      ),
    []
  );

  const 入れる人 = 結果 ? 結果.行たち.filter((行) => !行.外す) : [];
  const 学年の無い人 = 入れる人.filter((行) => 行.学年 === null);
  const 登録する = () => {
    if (登録した.current) return;
    if (入れる人.some((行) => !読.名前を整える(行.名前))) return 誤りを置く('名前が空の人がいます。');
    if (学年の無い人.length) return 誤りを置く(`学年を選んでいない人が${学年の無い人.length}人います。`);
    if (入れる人.length > 読.人数の上限)
      return 誤りを置く(`一度に登録できるのは${読.人数の上限}人までです。`);
    登録した.current = true;
    const 数 = useScoreStore
      .getState()
      .メンバーをまとめて足す(
        入れる人.map((行) => ({ 名前: 読.名前を整える(行.名前), 性別: 行.性別, 学年: 行.学年 }))
      );
    if (!数) {
      登録した.current = false;
      return;
    }
    片付けて閉じる();
    Alert.alert('', `${数}人を登録しました`);
  };

  if (!出す) return null;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={閉じる}>
      <View style={styles.幕}>
        <View style={styles.窓} testID="名簿の窓">
          <View style={styles.頭}>
            <Text style={styles.題}>{結果 ? '確かめて登録する' : '名簿を貼り付ける'}</Text>
            <Pressable accessibilityRole="button" aria-label="閉じる" onPress={閉じる} style={styles.閉じる}>
              <Icons.Ionicons name="close" size={24} color={色.灰} />
            </Pressable>
          </View>
          {読み始め ? (
            <View style={styles.読み中} testID="名簿の読み取り中">
              <Text style={styles.読み中の題}>名簿を読み取っています</Text>
              <ActivityIndicator size="large" color={色.青} />
              <Text style={styles.添え}>{秒} 秒</Text>
              <Text style={[styles.添え, { textAlign: 'center' }]}>
                {秒 >= 待ち.説明を出す秒
                  ? '混んでいる日は 1〜3 分かかります。\nこの画面のままお待ちください。'
                  : ' \n '}
              </Text>
              <Pressable accessibilityRole="button" onPress={読むのをやめる} style={styles.小さいボタン}>
                <Text style={{ fontSize: 15, color: 色.青 }}>キャンセル</Text>
              </Pressable>
            </View>
          ) : 結果 ? (
            <>
              <ScrollView style={styles.流す} keyboardShouldPersistTaps="handled">
                <View style={styles.中}>
                  <Text style={styles.人数} accessibilityLiveRegion="polite">
                    {結果.数}人を読み取りました
                  </Text>
                  <Text style={styles.添え}>
                    学年と性別が合っているか、元の名簿と見比べてください。違う所は、押して直せます。退部した人など、いらない人は×で外せます。
                  </Text>
                  {結果.知らせ.map((文, 番) => (
                    <View key={番} style={styles.知らせ}>
                      <Text style={styles.知らせの字}>{文}</Text>
                    </View>
                  ))}
                  {学年の無い人.length ? (
                    <View style={styles.まとめて} testID="学年をまとめて選ぶ">
                      <Text style={styles.まとめての字}>
                        学年が分からない{学年の無い人.length}人の学年を、まとめて選ぶ
                      </Text>
                      <選びの段
                        値たち={[...決まり.在籍の学年, 決まり.その他の学年]}
                        今={undefined}
                        名前にする={(値) => 学.学年の値の名前(値, 決まり)}
                        選ぶ={(値) => {
                          誤りを置く('');
                          結果を置く((前) => ({
                            ...前,
                            行たち: 前.行たち.map((行) =>
                              !行.外す && 行.学年 === null ? { ...行, 学年: 値 } : 行
                            ),
                          }));
                        }}
                      />
                    </View>
                  ) : null}
                </View>
                {結果.行たち.map((行) => (
                  <一人の行
                    key={行.鍵}
                    行={行}
                    決まり={決まり}
                    開いた={開いた && 開いた.鍵 === 行.鍵 ? 開いた.種 : null}
                    開く={開く}
                    直す={直す}
                  />
                ))}
              </ScrollView>
              <View style={styles.下}>
                {誤り ? (
                  <Text style={styles.誤り} accessibilityLiveRegion="polite" testID="名簿の誤り">
                    {誤り}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  testID="名簿を登録する"
                  disabled={!入れる人.length}
                  onPress={登録する}
                  style={[styles.主, !入れる人.length && { backgroundColor: 色.灰_薄い }]}
                >
                  <Text style={styles.主の字}>
                    {入れる人.length ? `${入れる人.length}人を登録する` : '登録する人がいません'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    結果を置く(null);
                    誤りを置く('');
                    開いたを置く(null);
                  }}
                  style={styles.小さいボタン}
                >
                  <Text style={{ fontSize: 14, color: 色.青 }}>名簿を貼り直す</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <ScrollView style={styles.流す} keyboardShouldPersistTaps="handled">
              <View style={[styles.中, { paddingBottom: 20 }]}>
                <Text style={styles.説明}>
                  名簿をそのまま貼り付けてください。名前・学年・性別を、AIが読み取ります。
                </Text>
                <TextInput
                  aria-label="名簿"
                  testID="名簿の欄"
                  value={字}
                  onChangeText={(新しい) => {
                    字を置く(新しい);
                    if (誤り) 誤りを置く('');
                  }}
                  multiline
                  placeholder={貼る見本}
                  placeholderTextColor={色.灰_薄い}
                  style={styles.欄}
                />
                <Pressable
                  accessibilityRole="button"
                  testID="名簿のファイルを選ぶ"
                  onPress={ファイルを選ぶ}
                  style={styles.ファイル}
                >
                  <Icons.Ionicons name="document-outline" size={18} color={色.青} />
                  <Text style={{ fontSize: 15, color: 色.青 }}>Excelのファイルを選ぶ</Text>
                </Pressable>
                <Text style={styles.添え}>
                  電話番号やメールアドレスは、AIに送る前に自動で外しますが、残ることがあります。住所や生年月日などは、消してから貼り付けてください。
                </Text>
                {誤り ? (
                  <Text style={styles.誤り} accessibilityLiveRegion="polite" testID="名簿の誤り">
                    {誤り}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  testID="名簿を読み取る"
                  onPress={読み取る}
                  style={styles.主}
                >
                  <Text style={styles.主の字}>読み取る</Text>
                </Pressable>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  幕: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  窓: {
    backgroundColor: 色.白,
    width: '94%',
    maxWidth: 520,
    maxHeight: '92%',
    borderRadius: 20,
    overflow: 'hidden',
  },
  頭: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 色.区切り,
    backgroundColor: 色.地_F9F9F9,
  },
  題: { fontSize: 17, fontWeight: '600', color: 色.黒 },
  閉じる: {
    position: 'absolute',
    right: 4,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  流す: { flexGrow: 0, flexShrink: 1 },
  中: { padding: 16, gap: 12 },
  説明: { fontSize: 14, lineHeight: 21, color: 色.文字_二 },
  欄: {
    minHeight: 200,
    maxHeight: 320,
    borderWidth: 1,
    borderColor: 色.区切り,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'top',
  },
  ファイル: {
    minHeight: 46,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: 色.地,
  },
  添え: { fontSize: 13, lineHeight: 19, color: 色.灰 },
  誤り: { fontSize: 14, lineHeight: 20, color: 色.赤 },
  主: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: 色.青,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  主の字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  読み中: { padding: 32, gap: 14, alignItems: 'center' },
  読み中の題: { fontSize: 17, fontWeight: 'bold', color: 色.文字 },
  小さいボタン: { minHeight: 44, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  人数: { fontSize: 17, fontWeight: 'bold', color: 色.文字 },
  知らせ: { backgroundColor: 色.橙の地, borderRadius: 10, padding: 10 },
  知らせの字: { fontSize: 13, lineHeight: 19, color: 色.橙_文字 },
  まとめて: { backgroundColor: 色.地, borderRadius: 12, paddingTop: 12 },
  まとめての字: { fontSize: 14, color: 色.文字, paddingHorizontal: 12, paddingBottom: 8 },
  行の枠: { borderTopWidth: 1, borderTopColor: 色.区切り_薄い },
  行: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 54, gap: 6 },
  // 狭い画面では、名前を細く折らずに、学年と性別を下の段へ送る
  名前と札: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
  },
  名前の所: { flexGrow: 1, flexShrink: 1, flexBasis: 100, minWidth: 0 },
  札たち: { flexDirection: 'row', gap: 6, paddingVertical: 4 },
  名前: { fontSize: 16, fontWeight: '600', color: 色.文字, paddingVertical: 6 },
  名前の欄: {
    fontSize: 16,
    borderWidth: 1,
    borderColor: 色.青,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    width: '100%',
  },
  注意: { fontSize: 12, color: 色.橙_文字, marginBottom: 6 },
  札: {
    borderWidth: 1,
    borderColor: 色.区切り,
    borderRadius: 9,
    paddingHorizontal: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  札の字: { fontSize: 14, color: 色.青 },
  外す所: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  選びの段: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  選び: {
    borderRadius: 9,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
    backgroundColor: 色.地_濃い,
  },
  選びの字: { fontSize: 14, color: 色.文字 },
  下: {
    borderTopWidth: 1,
    borderTopColor: 色.区切り_薄い,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    alignItems: 'center',
    gap: 8,
  },
});

module.exports = { MeiboModal };
