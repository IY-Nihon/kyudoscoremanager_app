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
  useWindowDimensions,
} = require('./rn');
const Icons = require('./ionicons-only');
const { 色 } = require('./iro.js');
const { useScoreStore } = require('./useScoreStore');
const 学 = require('./gakunen');
const { use団体の決まり } = require('./useGakunen');
const 字に = require('./meiboMoji');
const 読 = require('./meiboYomitori');
const 待ち = require('./ocrMatsu');
const { 流せる窓 } = require('./NagaseruMado');

const 性別たち = ['男子', '女子', '未設定'];
const 貼る見本 = '例\n1年\n山田 太郎 男\n佐藤 花子 女\n2年\n鈴木 一郎 男';

/** 中継が「止めている」と断ったときの印。混雑（同じ 503）と分ける。しばらく待っても読めないので、待つよう言わない */
const 止めの印 = '止めている';

/** 読めなかったときの文 */
function 誤りの文(誤り, 待った長さ) {
  const 字 = String((誤り && 誤り.message) || 誤り || '');
  if (字 === 止めの印) return '名簿の読み取りは、いま止めています。メンバーは1人ずつ登録できます。';
  if (/429|503|401|ログインしていない|network|fetch|Load failed/i.test(字))
    return 待ち.読み取りの誤りの文(字, 待った長さ);
  return '名簿を読み取れませんでした。もう一度お試しください。';
}

/** 学年・性別を 1 つ選ぶ並び（写真の読み取りの窓の、選ぶ帯と同じ見た目） */
const 選ぶ帯 = ({ 名, 値たち, 今, 名前にする, 選ぶ }) => (
  <View style={styles.帯} accessibilityRole="radiogroup" aria-label={名}>
    {値たち.map((値) => (
      <Pressable
        key={String(値)}
        accessibilityRole="radio"
        aria-checked={値 === 今}
        onPress={() => 選ぶ(値)}
        style={[styles.帯の札, 値 === 今 && styles.帯の今]}
      >
        <Text style={[styles.帯の字, 値 === 今 && styles.帯の今の字]}>{名前にする(値)}</Text>
      </Pressable>
    ))}
  </View>
);

const 点の色 = { 男子: 色.青, 女子: 色.桃 };

/** 確かめる画面の 1 人。ふだんは名前と性別だけ。押すと、名前・学年・性別をその場で直せる */
const 一人の行 = React.memo(function 一人の行({ 行, 決まり, 開いている, 開く, 閉じる, 直す }) {
  const 名 = 読.名前を整える(行.名前);
  // 下のほうの人を開くと、完了 が登録のボタンの裏に隠れる。全部見える所まで流す
  const 直す所 = React.useRef(null);
  React.useEffect(() => {
    const 物 = 直す所.current;
    if (開いている && 物 && 物.scrollIntoView) 物.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [開いている]);
  if (!開いている)
    return (
      <Pressable
        accessibilityRole="button"
        aria-label={`${名 || '名前の無い人'}を直す`}
        testID="名簿の行"
        onPress={() => 開く(行)}
        style={({ hovered, pressed }) => [styles.行, (hovered || pressed) && { backgroundColor: 色.地 }]}
      >
        <View style={[styles.点, { backgroundColor: 点の色[行.性別] || 色.灰_薄い }]} />
        <View style={styles.名前の所}>
          <Text style={[styles.名前, !名 && { color: 色.橙_文字 }]}>{名 || '名前を入れてください'}</Text>
          {行.注意 ? <Text style={styles.注意}>{行.注意}</Text> : null}
        </View>
        <Text style={styles.性別}>{学.性別の名前(行.性別, 決まり)}</Text>
        <Icons.Ionicons name="pencil" size={15} color={色.灰} />
      </Pressable>
    );
  return (
    <View ref={直す所} style={styles.直す所} testID="名簿の行">
      <TextInput
        aria-label="名前"
        value={行.名前}
        placeholder="名前"
        placeholderTextColor={色.灰}
        onChangeText={(字) => 直す(行.鍵, { 名前: 字 })}
        onSubmitEditing={閉じる}
        enterKeyHint="done"
        style={styles.名前の欄}
      />
      {行.注意 ? <Text style={styles.注意}>{行.注意}</Text> : null}
      {決まり.学年なし ? null : (
        <選ぶ帯
          名="学年"
          値たち={[...決まり.在籍の学年, 決まり.その他の学年]}
          今={行.学年}
          名前にする={(値) => 学.学年の値の名前(値, 決まり)}
          選ぶ={(値) => 直す(行.鍵, { 学年: 値 })}
        />
      )}
      <選ぶ帯
        名="性別"
        値たち={性別たち}
        今={行.性別}
        名前にする={(値) => 学.性別の名前(値, 決まり)}
        選ぶ={(値) => 直す(行.鍵, { 性別: 値 })}
      />
      <View style={styles.直す下}>
        <Pressable
          accessibilityRole="button"
          aria-label={`${名 || '名前の無い人'}を登録しない`}
          onPress={() => {
            閉じる();
            直す(行.鍵, { 外す: true });
          }}
          style={styles.字のボタン}
        >
          <Text style={[styles.字のボタンの字, { color: 色.赤 }]}>登録しない</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={閉じる} style={styles.字のボタン}>
          <Text style={styles.字のボタンの字}>完了</Text>
        </Pressable>
      </View>
    </View>
  );
});

/** 組の見出し（1年 …… 2人） */
const 組の見出し = ({ 題, 数, 足りない = false }) => (
  <View style={styles.見出し}>
    <Text style={[styles.見出しの字, 足りない && { color: 色.橙_文字 }]}>{題}</Text>
    <Text style={[styles.見出しの字, 足りない && { color: 色.橙_文字 }]}>{数}人</Text>
  </View>
);

const MeiboModal = () => {
  const 出す = useScoreStore((状態) => 状態.名簿の窓);
  const 決まり = use団体の決まり();
  // 横向きのスマホ。欄を低くして、下のボタンが見えるようにする
  const 低い = useWindowDimensions().height < 480;
  const [字, 字を置く] = React.useState('');
  const [誤り, 誤りを置く] = React.useState('');
  const [読み始め, 読み始めを置く] = React.useState(0);
  const [秒, 秒を置く] = React.useState(0);
  const [結果, 結果を置く] = React.useState(null); // { 行たち, 知らせ, 数（読み取ったときに入れる人） }
  const [開いた, 開いたを置く] = React.useState(null); // 直している人 { 鍵, 組（開いたときの組） }
  // この回の番号。やめたら進め、前の回の答えは捨てる
  const 回 = React.useRef(0);
  const 止め = React.useRef(null);
  const 流し = React.useRef(null);
  // スマホで貼り付けたら、画面のキーボードを閉じる。出たままだと「読み取る」がその下に隠れる
  const 読み取る札 = React.useRef(null);
  const 貼った = React.useCallback((出来事) => {
    const 欄 = 出来事.currentTarget;
    // (pointer: coarse) は、指で触れる Android でも外れることがある（12/29 に Android 14 の Chrome で閉じなかった）
    if (!(window.navigator.maxTouchPoints > 0)) return;
    setTimeout(() => {
      欄.blur();
      const 札 = 読み取る札.current;
      if (札 && 札.scrollIntoView) 札.scrollIntoView({ block: 'nearest' });
    }, 0);
  }, []);
  const 欄を持つ = React.useCallback(
    (欄) => {
      if (欄 && 欄.addEventListener) 欄.addEventListener('paste', 貼った);
    },
    [貼った]
  );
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
      if (!返り.ok) {
        const 断り = await 返り.text().catch(() => '');
        if (/運営の都合で止めています/.test(断り)) throw new Error(止めの印);
        // 訳の分かる断り（1 日の上限・端末の確かめ）は印を添える。番号だけだと「ログインし直して」「しばらく待って」と
        // 違う案内になった（2027-01-02。文は src/ocrMatsu.js の 読み取りの誤りの文）
        const 訳 = (断り.match(/PerDayPerProject|この端末の確かめ/) || [''])[0];
        throw new Error(`${返り.status} ${訳}`.trim());
      }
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

  const 直す = React.useCallback((鍵, 変更) => {
    // 直したら、足りないと知らせた文は消す（まだ足りなければ、登録を押したときにまた出る）
    誤りを置く('');
    結果を置く((前) => {
      if (!前) return 前;
      const 行たち = 前.行たち.map((行) => (行.鍵 === 鍵 ? { ...行, ...変更 } : 行));
      return {
        ...前,
        行たち:
          '名前' in 変更 || '外す' in 変更
            ? 読.注意を見直す(行たち, useScoreStore.getState().members)
            : 行たち,
      };
    });
  }, []);
  const 開く = React.useCallback((行) => 開いたを置く({ 鍵: 行.鍵, 組: 読.組の鍵(行, 決まり) }), [決まり]);
  const 行を閉じる = React.useCallback(() => 開いたを置く(null), []);
  /** 足りない所を文で知らせ、その人たちのいる上まで戻す */
  const 足りないと知らせる = (文) => {
    誤りを置く(文);
    開いたを置く(null);
    if (流し.current) 流し.current.scrollTo({ y: 0, animated: true });
  };
  // 貼る画面へ戻ると、読み取った結果は残らない（読み直しには時間がかかる）ので聞く
  const 貼り直す = () =>
    Alert.alert('読み取った内容を捨てますか？', '名簿を貼る画面に戻ると、直した所は残りません。', [
      { text: '続ける', style: 'cancel' },
      {
        text: '捨てて戻る',
        style: 'destructive',
        onPress: () => {
          結果を置く(null);
          誤りを置く('');
          開いたを置く(null);
        },
      },
    ]);

  const 入れる人 = 結果 ? 結果.行たち.filter((行) => !行.外す) : [];
  const 学年の無い人 = 入れる人.filter((行) => 行.学年 === null);
  const 登録する = () => {
    if (登録した.current) return;
    if (入れる人.some((行) => !読.名前を整える(行.名前))) return 足りないと知らせる('名前が空の人がいます。');
    if (学年の無い人.length)
      return 足りないと知らせる(`学年を選んでいない人が${学年の無い人.length}人います。`);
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
  const 組たち = 結果 ? 読.組に分ける(結果.行たち, 決まり, 開いた) : [];
  const 外した人 = 結果 ? 結果.行たち.filter((行) => 行.外す) : [];
  const 組の題 = { 名前: '名前を入れてください', 学年: '学年を選んでください', 全員: 'メンバー' };
  // 何人もいるときは上に、1 人だけならその人の下に出す。直している途中で場所が変わらないよう、組の人数で決める
  const 学年をまとめて選ぶ = (何人も) => (
    <View style={styles.まとめて} testID="学年をまとめて選ぶ" key="まとめて">
      {何人も ? <Text style={styles.まとめての字}>学年がまだの人をまとめて選ぶ</Text> : null}
      <View style={styles.札たち}>
        {[...決まり.在籍の学年, 決まり.その他の学年].map((値) => (
          <Pressable
            key={値}
            accessibilityRole="radio"
            aria-checked={false}
            onPress={() => {
              誤りを置く('');
              開いたを置く(null);
              結果を置く((前) => ({
                ...前,
                行たち: 前.行たち.map((行) => (!行.外す && 行.学年 === null ? { ...行, 学年: 値 } : 行)),
              }));
            }}
            style={({ pressed }) => [styles.札, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.札の字}>{学.学年の値の名前(値, 決まり)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
  return (
    <Modal
      aria-label="名簿からまとめて登録"
      visible
      animationType="slide"
      transparent
      onRequestClose={閉じる}
    >
      <View style={styles.幕}>
        <View style={[styles.窓, 結果 && { height: '92%' }]} testID="名簿の窓">
          <View style={styles.頭}>
            {結果 ? (
              <Pressable
                accessibilityRole="button"
                aria-label="名簿を貼り直す"
                onPress={貼り直す}
                style={styles.頭のボタン}
              >
                <Icons.Ionicons name="chevron-back" size={24} color={色.青} />
              </Pressable>
            ) : (
              <View style={styles.頭の印}>
                <Icons.Ionicons name="people" size={20} color={色.青} />
              </View>
            )}
            <Text style={styles.題}>{結果 ? '確かめて登録' : '名簿からまとめて登録'}</Text>
            <Pressable
              accessibilityRole="button"
              aria-label="閉じる"
              onPress={閉じる}
              style={styles.頭のボタン}
            >
              <Icons.Ionicons name="close" size={24} color={色.灰} />
            </Pressable>
          </View>
          {読み始め ? (
            // 低い画面（横向き）でも「キャンセル」に届くように、入りきらない分は流す
            <流せる窓 style={styles.読み中} testID="名簿の読み取り中">
              <ActivityIndicator size="large" color={色.青} />
              <Text style={styles.読み中の題} role="status" aria-live="polite">
                名簿を読み取っています
              </Text>
              <Text style={[styles.添え, { textAlign: 'center' }]}>
                {秒 >= 待ち.説明を出す秒
                  ? `${秒} 秒\n混んでいる日は 1〜3 分かかります。\nこの画面のままお待ちください。`
                  : `${秒} 秒\n \n `}
              </Text>
              <Pressable accessibilityRole="button" onPress={読むのをやめる} style={styles.字のボタン}>
                <Text style={styles.字のボタンの字}>キャンセル</Text>
              </Pressable>
            </流せる窓>
          ) : 結果 ? (
            <>
              <ScrollView ref={流し} style={styles.確かめる} keyboardShouldPersistTaps="handled">
                <View style={styles.確かめる中}>
                  <Text style={[styles.添え, { paddingHorizontal: 6 }]}>
                    元の名簿と見比べてください。押すと直せます。
                  </Text>
                  {結果.知らせ.map((文, 番) => (
                    <View key={番} style={styles.知らせ}>
                      <Text style={styles.知らせの字}>{文}</Text>
                    </View>
                  ))}
                  {組たち.map(({ 鍵, 人たち }) => (
                    <View key={鍵} testID={`名簿の組-${鍵}`}>
                      <組の見出し
                        題={組の題[鍵] || 学.学年の値の名前(鍵, 決まり)}
                        数={人たち.length}
                        足りない={鍵 === '名前' || 鍵 === '学年'}
                      />
                      <View style={styles.札の箱}>
                        {鍵 === '学年' && 人たち.length > 1 ? 学年をまとめて選ぶ(true) : null}
                        {人たち.map((行, 番) => (
                          <View
                            key={行.鍵}
                            style={番 || (鍵 === '学年' && 人たち.length > 1) ? styles.区切り : undefined}
                          >
                            <一人の行
                              行={行}
                              決まり={決まり}
                              開いている={!!開いた && 開いた.鍵 === 行.鍵}
                              開く={開く}
                              閉じる={行を閉じる}
                              直す={直す}
                            />
                          </View>
                        ))}
                        {鍵 === '学年' && 人たち.length === 1 ? 学年をまとめて選ぶ(false) : null}
                      </View>
                    </View>
                  ))}
                  {外した人.length ? (
                    <View testID="登録しない人">
                      <組の見出し 題="登録しない" 数={外した人.length} />
                      <View style={styles.札の箱}>
                        {外した人.map((行, 番) => (
                          <View
                            key={行.鍵}
                            testID="名簿の行"
                            style={[styles.行, { paddingRight: 4 }, !!番 && styles.区切り]}
                          >
                            <View style={styles.名前の所}>
                              <Text style={styles.外した名前}>{読.名前を整える(行.名前) || '名前なし'}</Text>
                              {行.注意 ? <Text style={styles.外した訳}>{行.注意}</Text> : null}
                            </View>
                            <Pressable
                              accessibilityRole="button"
                              aria-label={`${行.名前}を登録する`}
                              onPress={() => 直す(行.鍵, { 外す: false })}
                              style={styles.字のボタン}
                            >
                              <Text style={styles.字のボタンの字}>登録する</Text>
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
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
                  style={({ pressed }) => [
                    styles.主,
                    !入れる人.length && { backgroundColor: 色.灰_薄い },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text style={styles.主の字}>
                    {入れる人.length ? `${入れる人.length}人を登録する` : '登録する人がいません'}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : (
            <ScrollView style={styles.流す} keyboardShouldPersistTaps="handled">
              <View style={styles.中}>
                <TextInput
                  ref={欄を持つ}
                  aria-label="名簿"
                  testID="名簿の欄"
                  value={字}
                  onChangeText={(新しい) => {
                    字を置く(新しい);
                    if (誤り) 誤りを置く('');
                  }}
                  multiline
                  placeholder={貼る見本}
                  placeholderTextColor={色.灰}
                  style={[styles.欄, 低い && { minHeight: 96, height: 96 }]}
                />
                <Text style={styles.添え}>名簿の文字を貼り付けてください。書き方は自由です。</Text>
                <Pressable
                  accessibilityRole="button"
                  testID="名簿のファイルを選ぶ"
                  onPress={ファイルを選ぶ}
                  style={({ pressed }) => [styles.ファイル, pressed && { opacity: 0.6 }]}
                >
                  <Icons.Ionicons name="document-outline" size={19} color={色.青} />
                  <Text style={styles.ファイルの字}>Excelのファイルを選ぶ</Text>
                </Pressable>
                {誤り ? (
                  <Text style={styles.誤り} accessibilityLiveRegion="polite" testID="名簿の誤り">
                    {誤り}
                  </Text>
                ) : null}
                <Pressable
                  ref={読み取る札}
                  accessibilityRole="button"
                  testID="名簿を読み取る"
                  disabled={!字.trim()}
                  onPress={読み取る}
                  style={({ pressed }) => [
                    styles.主,
                    !字.trim() && { backgroundColor: 色.灰_薄い },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Icons.Ionicons name="sparkles" size={18} color={色.白} />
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

// ブラウザの黒い枠の代わり。欄の内側に描く（外に描くと、流す所の端で欠ける）
const 焦点の枠 = { outlineColor: 色.青, outlineOffset: -2 };

const styles = StyleSheet.create({
  // 写真の読み取りの窓（src/ocrStyles.js）と同じ形。下から出て、広い画面では幅 600 で真ん中
  幕: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  窓: {
    backgroundColor: 色.白,
    width: '100%',
    maxWidth: 600,
    maxHeight: '92%',
    alignSelf: 'center',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    overflow: 'hidden',
  },
  頭: { flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingHorizontal: 4 },
  頭の印: { width: 24, marginLeft: 14, marginRight: 8 },
  頭のボタン: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  題: { flex: 1, fontSize: 17, fontWeight: 'bold', color: 色.文字 },
  流す: { flexGrow: 0, flexShrink: 1 },
  中: { paddingHorizontal: 18, paddingBottom: 20, gap: 12 },
  欄: {
    minHeight: 196,
    maxHeight: 300,
    backgroundColor: 色.地,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    lineHeight: 26,
    color: 色.文字,
    ...焦点の枠,
    textAlignVertical: 'top',
  },
  添え: { fontSize: 13, lineHeight: 20, color: 色.灰 },
  ファイル: {
    minHeight: 50,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 色.青,
  },
  ファイルの字: { fontSize: 15, fontWeight: 'bold', color: 色.青 },
  誤り: { fontSize: 14, lineHeight: 20, color: 色.赤 },
  主: {
    minHeight: 52,
    flexDirection: 'row',
    gap: 8,
    borderRadius: 14,
    backgroundColor: 色.青,
    alignItems: 'center',
    justifyContent: 'center',
  },
  主の字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  読み中: { paddingHorizontal: 32, paddingTop: 44, paddingBottom: 24, gap: 14, alignItems: 'center' },
  読み中の題: { fontSize: 17, fontWeight: 'bold', color: 色.文字 },
  字のボタン: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  字のボタンの字: { fontSize: 15, fontWeight: '600', color: 色.青 },
  確かめる: { flex: 1, backgroundColor: 色.地 },
  確かめる中: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24 },
  知らせ: { backgroundColor: 色.橙の地, borderRadius: 12, padding: 12, marginTop: 10 },
  知らせの字: { fontSize: 13, lineHeight: 19, color: 色.橙_文字 },
  見出し: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 16,
    paddingBottom: 7,
  },
  見出しの字: { fontSize: 13, fontWeight: '600', color: 色.灰 },
  札の箱: { backgroundColor: 色.白, borderRadius: 14, overflow: 'hidden' },
  区切り: { borderTopWidth: 1, borderTopColor: 色.区切り_薄い },
  行: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 14, gap: 10 },
  点: { width: 8, height: 8, borderRadius: 4 },
  名前の所: { flex: 1, minWidth: 0, paddingVertical: 8 },
  名前: { fontSize: 16, fontWeight: '600', color: 色.文字 },
  注意: { fontSize: 12, lineHeight: 17, color: 色.橙_文字 },
  性別: { fontSize: 14, color: 色.灰 },
  外した名前: { fontSize: 15, color: 色.灰 },
  外した訳: { fontSize: 12, lineHeight: 17, color: 色.灰 },
  直す所: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, gap: 10 },
  名前の欄: {
    minHeight: 46,
    ...焦点の枠,
    fontSize: 16,
    fontWeight: '600',
    color: 色.文字,
    backgroundColor: 色.地,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  // 学年が多い団体（中高一貫・大学院のある大学）は 2 段に折る
  帯: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: 色.地,
    borderRadius: 10,
    padding: 3,
  },
  帯の札: {
    flexGrow: 1,
    flexBasis: 44,
    minHeight: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  帯の今: { backgroundColor: 色.白, boxShadow: '0 1px 3px rgba(0,0,0,0.14)' },
  帯の字: { fontSize: 14, color: 色.文字_二 },
  帯の今の字: { color: 色.青, fontWeight: 'bold' },
  直す下: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -8 },
  まとめて: { paddingHorizontal: 14, paddingTop: 2, paddingBottom: 14 },
  まとめての字: { fontSize: 13, color: 色.文字_二, paddingTop: 12, paddingBottom: 8 },
  札たち: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  札: {
    flexGrow: 1,
    flexBasis: 44,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 色.青の地_2,
  },
  札の字: { fontSize: 14, fontWeight: 'bold', color: 色.青 },
  下: {
    borderTopWidth: 1,
    borderTopColor: 色.区切り_薄い,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
    gap: 8,
  },
});

module.exports = { MeiboModal };
