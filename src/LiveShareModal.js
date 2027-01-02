'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const {
  ActivityIndicator,
  Alert,
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  Pressable,
  ScrollView,
} = require('./rn');
const { 伏せ字の欄 } = require('./FuseJiNoRan');
const { useScoreStore } = require('./useScoreStore');
const 共 = require('./liveShare');
const 写 = require('./clipboard_bridge');
const { 配り元 } = require('./IS_WEB');
const 延 = require('./liveEnchou');
const { 期限を延ばす欄 } = require('./LiveExtend');
// 運営者がライブ記録を止めているときの札と案内
const { 止めの札 } = require('./ShiraseObi');
const 運営の印 = require('./shirase');
const 止めの難点 = 'いまは参加できません。';
/**
 * ライブをリンクで配る窓（主催者が開く）。合言葉と有効期限を選び、編集用と閲覧用の 2 本のリンクを作る。
 * リンクで来た人を迎えるのは下の 来客の窓
 */
/** もう共有しているかを調べるのを待つ長さ（ミリ秒） */
const 調べる長さ = 4000;
/** 店の ライブを共有する の返りを、窓に出す形にする */
const 配るもの = (荷) => ({
  編集: 共.リンクを作る(配り元(), 荷.編集の荷),
  閲覧: 共.リンクを作る(配り元(), 荷.閲覧の荷),
  合言葉が要るか: 荷.合言葉が要るか,
  期限: 荷.期限 || null,
  すでに配られていた: !!荷.すでに配られていた,
});
const LiveShareModal = ({ visible, onClose }) => {
  const [合言葉, 合言葉を置く] = React.useState('');
  const [合言葉を使うか, 使うかを置く] = React.useState(true);
  const [作業中, 作業中を置く] = React.useState(false);
  // 続けて押されても 1 回だけ配る（作業中 はボタンに効くまで 1 回描き直しが要る）
  const 走っている = React.useRef(false);
  const [出来上がり, 出来上がりを置く] = React.useState(null);
  const [知らせ, 知らせを置く] = React.useState(null);
  const [難点, 難点を置く] = React.useState(null);
  // どれだけ持たせるか。既定は24時間（src/liveShare.js の 期限の選択肢）
  const [持ち, 持ちを置く] = React.useState(共.期限の既定);
  // 配ったあとに期限を延ばせる人か（団体アカウントと個人ログイン。B3 2026-11-26。src/liveEnchou.js）
  const 延ばせる = useScoreStore((状態) => 延.延ばせる人か(状態));
  // 窓を開け直したら最初から。前のライブのリンクが残っていると配り間違える
  // もう共有しているライブなら、合言葉と期限の欄（入れても使われない）を出さず、同じリンクを出す（2027-01-02 本人）
  const [調べ中, 調べ中を置く] = React.useState(true);
  React.useEffect(() => {
    if (!visible) return undefined;
    let 閉じた = false;
    const 終える = (荷) => {
      if (閉じた) return;
      閉じた = true;
      clearTimeout(時計);
      if (荷) 出来上がりを置く(配るもの(荷));
      調べ中を置く(false);
    };
    // 電波が弱くて返らないときは、前と同じく作る欄を出す（押せば、そのときに確かめる）
    const 時計 = setTimeout(() => 終える(null), 調べる長さ);
    useScoreStore
      .getState()
      .ライブを共有する('', undefined, { 在るものだけ: true })
      .then(終える, () => 終える(null));
    return () => {
      閉じた = true;
      clearTimeout(時計);
      調べ中を置く(true);
    };
  }, [visible]);
  React.useEffect(() => {
    if (visible) {
      出来上がりを置く(null);
      知らせを置く(null);
      難点を置く(null);
      合言葉を置く('');
      使うかを置く(true);
      持ちを置く(共.期限の既定);
    }
  }, [visible]);
  const 作る = async () => {
    if (走っている.current) return;
    const 鍵 = 合言葉を使うか ? 合言葉 : '';
    if (合言葉を使うか) {
      const だめ = 共.合言葉の難点(鍵);
      if (だめ) {
        難点を置く(だめ);
        return;
      }
    }
    難点を置く(null);
    走っている.current = true;
    作業中を置く(true);
    try {
      const 荷 = await useScoreStore.getState().ライブを共有する(鍵, 持ち);
      if (!荷) {
        難点を置く('共有できませんでした。通信を確認してもう一度お試しください。');
        return;
      }
      出来上がりを置く(配るもの(荷));
    } finally {
      走っている.current = false;
      作業中を置く(false);
    }
  };
  const 写して知らせる = async (文字列, 何を) => {
    const 出来た = await 写.写す(文字列);
    知らせを置く(
      出来た ? `${何を}のリンクをコピーしました` : 'コピーできませんでした。長押しで選んでください'
    );
  };
  return (
    <Modal
      aria-label="ライブをリンクで共有"
      visible={!!visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.外}>
        <View style={styles.箱}>
          <Text style={styles.見出し}>ライブをリンクで共有</Text>
          <ScrollView style={{ maxHeight: 420, flexShrink: 1 }}>
            {出来上がり
              ? 出来たところ(出来上がり, 写して知らせる, 延ばせる, (新しい期限) =>
                  出来上がりを置く((前) => (前 ? { ...前, 期限: 新しい期限 } : 前))
                )
              : 調べ中
                ? 調べているところ()
                : 作るところ()}
          </ScrollView>
          {知らせ ? <Text style={styles.知らせ}>{知らせ}</Text> : null}
          <TouchableOpacity style={styles.閉じる} onPress={onClose}>
            <Text style={styles.閉じるの字}>{出来上がり ? '閉じる' : 'キャンセル'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
  function 調べているところ() {
    return (
      <View role="status" style={{ paddingVertical: 24, alignItems: 'center' }}>
        <ActivityIndicator color={色.青} />
      </View>
    );
  }
  function 作るところ() {
    return (
      <View>
        <Text style={styles.説明}>
          このライブだけを共有します。団体の他のライブには入れません。共有したあとも、部員はこれまでどおり参加一覧から入れます。
        </Text>
        <Pressable
          style={styles.選び}
          onPress={() => 使うかを置く(!合言葉を使うか)}
          // ✓ は絵で描いてあるので、そのままでは入か切かが読み上げられない。
          // web には aria- を明示する（TouchableOpacity は渡さない）
          accessibilityRole="checkbox"
          accessibilityState={{ checked: 合言葉を使うか }}
          aria-checked={合言葉を使うか}
          accessibilityLabel="合言葉を付ける"
          aria-label="合言葉を付ける"
        >
          <View style={[styles.印, 合言葉を使うか && styles.印が入り]}>
            {合言葉を使うか ? <Text style={styles.印の字}>✓</Text> : null}
          </View>
          <Text style={styles.選びの字}>合言葉を付ける</Text>
        </Pressable>
        {合言葉を使うか ? (
          <View>
            <TextInput
              aria-label="合言葉"
              style={styles.入力}
              value={合言葉}
              onChangeText={(文) => {
                合言葉を置く(文);
                難点を置く(null);
              }}
              placeholder={`${共.合言葉の最短}文字以上`}
              placeholderTextColor={色.灰}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.注意}>
              合言葉はリンクに入りません。忘れると誰も入れなくなります。短い合言葉は当てられることがあるので、長めにしてください。
            </Text>
          </View>
        ) : (
          <Text style={styles.注意}>
            リンクを知っている人は誰でも入れます。外へ出さないリンクにしてください。
          </Text>
        )}
        <Text style={styles.小見出し}>リンクの有効期限</Text>
        <View style={styles.期限の列}>
          {共.期限の選択肢.map((選) => (
            <TouchableOpacity
              key={String(選.値)}
              style={[styles.期限の札, 持ち === 選.値 && styles.期限の札が入り]}
              onPress={() => 持ちを置く(選.値)}
              accessibilityRole="button"
              // accessibilityState も web の DOM には届かない
              // （accessibilityLabel と同じで、TouchableOpacity は渡さない）。
              // 付けないと、読み上げが「どれを選んでいるか」を言えない
              accessibilityState={{ selected: 持ち === 選.値 }}
              aria-selected={持ち === 選.値}
              accessibilityLabel={`有効期限 ${選.名}`}
              aria-label={`有効期限 ${選.名}`}
            >
              <Text style={[styles.期限の札の字, 持ち === 選.値 && styles.期限の札の字が入り]}>{選.名}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.注意}>
          {持ち > 0
            ? '期限が過ぎると、このライブは共有した方も含めて全員がつながらなくなります（お手元の記録は残ります）。期限は、あとから延ばせます（リンクは変わりません）。'
            : '期限を付けないリンクは、ずっと開いたままです。共有する相手が決まっているときだけにしてください。'}
        </Text>
        {難点 ? <Text style={styles.難点}>{難点}</Text> : null}
        <TouchableOpacity
          style={[styles.作るボタン, 作業中 && styles.作業中]}
          disabled={作業中}
          onPress={作る}
        >
          <Text style={styles.作るボタンの字}>{作業中 ? '作っています…' : 'リンクを作る'}</Text>
        </TouchableOpacity>
      </View>
    );
  }
};
function 出来たところ(出来上がり, 写して知らせる, 延ばせる, 延ばした) {
  const 一本 = (題, 説明, URL, 何を) => (
    <View style={styles.一本}>
      <Text style={styles.一本の題}>{題}</Text>
      <Text style={styles.一本の説明}>{説明}</Text>
      <Text style={styles.URL} selectable>
        {URL}
      </Text>
      <TouchableOpacity style={styles.写すボタン} onPress={() => 写して知らせる(URL, 何を)}>
        <Text style={styles.写すボタンの字}>コピー</Text>
      </TouchableOpacity>
    </View>
  );
  return (
    <View>
      {一本('編集用', '記録できます。○×を入力すると全員に届きます。', 出来上がり.編集, '編集用')}
      {一本('閲覧用', '見るだけです。この人が何をしても、記録には届きません。', 出来上がり.閲覧, '閲覧用')}
      <Text style={styles.注意}>
        {出来上がり.合言葉が要るか
          ? '合言葉はリンクに入っていません。別に伝えてください。'
          : '合言葉はありません。リンクを知っている人は誰でも入れます。'}
      </Text>
      <Text style={styles.注意}>
        {出来上がり.期限
          ? `有効期限：${期限の日時(出来上がり.期限)}（${共.期限の文言(出来上がり.期限) || ''}）`
          : '有効期限はありません。このリンクはずっと開いたままです。'}
      </Text>
      {/* 二度目に配ったときは、選んだ期限ではなく最初のものが使われる。 */
      /* 黙っていると「7日にしたのに1日で切れた」と見える */}
      {出来上がり.すでに配られていた ? (
        <Text style={styles.注意}>
          {延ばせる && 出来上がり.期限
            ? 'このライブはすでに共有されています。同じリンクをお渡しします。期限は下で延ばせます。'
            : 'このライブはすでに共有されています。同じリンクをお渡しします。期限は最初に共有したときのままです。'}
        </Text>
      ) : null}
      {/* リンクは変えずに期限だけ延ばす（B3 2026-11-26 本人「見本のとおり」。src/LiveExtend.js） */}
      {延ばせる && 出来上がり.期限 ? (
        <View style={styles.延ばす枠}>
          <Text style={styles.延ばす題}>期限を延ばす</Text>
          <期限を延ばす欄 延ばした={延ばした} />
        </View>
      ) : null}
    </View>
  );
}
/** 期限を日時の字にする。端末の言葉づかいに任せる */
function 期限の日時(期限) {
  try {
    return new Date(期限).toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(期限).toISOString();
  }
}
const styles = StyleSheet.create({
  延ばす枠: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: 色.地_濃い },
  延ばす題: { fontSize: 15, fontWeight: 'bold', color: 色.文字, marginBottom: 6 },
  外: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  // 画面より高くならないようにする。入りきらない分は、中の流す所だけが縮む（題と「閉じる」はいつも見える。12/29）
  箱: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    backgroundColor: 色.白,
    borderRadius: 14,
    padding: 18,
  },
  見出し: { fontSize: 18, fontWeight: 'bold', color: 色.文字, marginBottom: 10 },
  説明: { fontSize: 13, color: 色.文字_二, lineHeight: 19, marginBottom: 14 },
  小見出し: { fontSize: 13, fontWeight: 'bold', color: 色.文字, marginTop: 14, marginBottom: 6 },
  期限の列: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  期限の札: {
    borderWidth: 1,
    borderColor: 色.区切り,
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  // 選ばれていることを、色だけでなく枠の太さでも示す。
  // 色の見え方は人によって違う（src/theme.js と同じ考え方）
  期限の札が入り: { backgroundColor: 色.青_暗所, borderColor: 色.青_暗所, borderWidth: 2 },
  期限の札の字: { fontSize: 13, color: 色.文字_二 },
  期限の札の字が入り: { color: 色.白, fontWeight: 'bold' },
  選び: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  印: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 色.区切り,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  印が入り: { backgroundColor: 色.青, borderColor: 色.青 },
  印の字: { color: 色.白, fontSize: 14, fontWeight: 'bold' },
  選びの字: { fontSize: 15, color: 色.文字 },
  入力: {
    borderWidth: 1,
    borderColor: 色.区切り,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: 色.文字,
    marginTop: 6,
  },
  注意: { fontSize: 12, color: 色.文字_二, lineHeight: 18, marginTop: 8 },
  難点: { fontSize: 13, color: 色.赤, marginTop: 8 },
  作るボタン: {
    backgroundColor: 色.青,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  作業中: { backgroundColor: 色.灰 },
  作るボタンの字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  一本: { borderWidth: 1, borderColor: 色.区切り, borderRadius: 10, padding: 12, marginBottom: 12 },
  一本の題: { fontSize: 15, fontWeight: 'bold', color: 色.文字 },
  一本の説明: { fontSize: 12, color: 色.文字_二, marginTop: 2, marginBottom: 8, lineHeight: 18 },
  URL: { fontSize: 11, color: 色.青, marginBottom: 10 },
  写すボタン: { backgroundColor: 色.地, borderRadius: 8, paddingVertical: 9, alignItems: 'center' },
  写すボタンの字: { color: 色.青, fontSize: 14, fontWeight: 'bold' },
  知らせ: { fontSize: 13, color: 色.緑_濃い, marginTop: 10, textAlign: 'center' },
  閉じる: { paddingVertical: 13, alignItems: 'center', marginTop: 8 },
  閉じるの字: { color: 色.青, fontSize: 16, fontWeight: 'bold' },
});
/**
 * 共有リンクで来た人を迎える窓。
 *
 * リンクを開いただけの人は、団体にも入っていないし Firebase にも繋がっていない。
 * RTDB の決まりは「ログインしている誰か」を求めるので、ここで匿名のまま
 * 繋いでから入る。団体のデータには一切触れない。
 *
 * 合言葉が要るリンクなら、先に聞く。照らし合わせているのではなく、
 * 合言葉から枝の名前を作るので、違っていれば「見つからない」になる。
 */
const 来客の窓 = ({ 荷, onClose }) => {
  const [合言葉, 合言葉を置く] = React.useState('');
  const [作業中, 作業中を置く] = React.useState(false);
  // 続けて押されても 1 回だけ入る（作業中 はボタンに効くまで 1 回描き直しが要る）
  const 走っている = React.useRef(false);
  const [難点, 難点を置く] = React.useState(null);
  // 入っている途中で閉じたか。閉じたあとにライブへ入り、手元の書きかけが上書きされていた（2027-01-02）
  const やめた = React.useRef(false);
  React.useEffect(() => {
    やめた.current = false;
    return () => {
      やめた.current = true;
    };
  }, []);
  const 中身 = 荷 ? 共.共有の荷を解く(荷) : null;
  // いま団体に入っていて、手元に書きかけの記録があるか。
  // 参加すると盤面はライブのもので上書きされる。ふつうの参加には確認が
  // あるのに、リンクから入る道にだけ無いと、黙って消えることになる
  const 団体 = useScoreStore((状態) => 状態.activeGroupId);
  const 手元の射手 = useScoreStore((状態) => 状態.archers);
  const 消えるもの =
    !!団体 &&
    (手元の射手 || []).some(
      (射手) => 射手 && !射手.isSeparator && !射手.isTotalCalculator && (射手.marks || []).some(Boolean)
    );
  // 途中で切れた・字が化けたリンク。黙って閉じず、知らせてリンクの控えも消す（2027-01-02）
  const 読めない = !!荷 && !中身;
  React.useEffect(() => {
    if (!読めない) return;
    Alert.alert(
      '共有リンクを読めませんでした',
      'リンクが途中で切れているようです。共有した人に、もう一度リンクを送ってもらってください。'
    );
    onClose();
  }, [読めない]);
  if (!中身) return null;
  const 入る = async () => {
    if (走っている.current) return;
    if (中身.鍵が要るか && !合言葉.trim()) return 難点を置く('合言葉を入力してください。');
    走っている.current = true;
    難点を置く(null);
    作業中を置く(true);
    try {
      // 止めているなら、匿名の口座も作らない。わけは、上の札に出ている
      if (await 運営の印.止めを確かめる('ライブ')) {
        難点を置く(止めの難点);
        return;
      }
      // RTDB は「ログインしている誰か」を求める。団体には入らない
      try {
        const 認 = require('./db');
        const 匿 = require('./kumo').FirebaseAuth;
        // この端末のログインが戻るのを待ってから見る。通信が遅いと、戻る前に押せる。待たずに匿名で入ると、団体の口座と
        // 入れ替わり、「メールアドレスの確認」の画面に閉じ込めていた（2026-12-28）
        if (認.auth && 認.auth.authStateReady) await 認.auth.authStateReady();
        if (やめた.current) return;
        if (認.auth && !認.auth.currentUser) await 匿.signInAnonymously(認.auth);
      } catch {
        難点を置く('接続できませんでした。電波の良い場所でもう一度お試しください。');
        return;
      }
      const 結果 = await useScoreStore.getState().共有リンクで入る(荷, 合言葉, () => やめた.current);
      if (結果 === 'やめた') return;
      if (結果 === '入った') {
        // 入ったことを伝える（入らずに閉じたときだけ、呼んだ側がリンクの控えを消す）
        onClose({ 入った: true });
        return;
      }
      難点を置く(
        結果 === '期限切れ'
          ? 'このリンクは有効期限が切れています。続けるときは、共有した人に新しいリンクをもらってください。'
          : 結果 === '見つからない'
            ? 中身.鍵が要るか
              ? '合言葉が違うか、このライブは終わっています。'
              : 'このライブは終わっているようです。'
            : 結果 === '止めている'
              ? 止めの難点
              : // 途中で切れたリンクは開いたときに断っている。ここに来るのは電波や向こうの都合
                '確認できませんでした。電波の良い場所でもう一度お試しください。'
      );
    } finally {
      走っている.current = false;
      作業中を置く(false);
    }
  };
  return (
    <Modal aria-label="ライブに参加します" visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.外}>
        <View style={styles.箱}>
          <Text style={styles.見出し}>ライブに参加します</Text>
          <Text
            style={styles.説明}
          >{`「${中身.名前}」に${中身.役 === 共.閲覧 ? '見るだけで' : '記録する側で'}入ります。`}</Text>
          <止めの札 何="ライブ" style={{ marginBottom: 12 }} />
          {中身.鍵が要るか ? (
            <伏せ字の欄
              aria-label="合言葉"
              style={styles.入力}
              value={合言葉}
              onChangeText={(文) => {
                合言葉を置く(文);
                難点を置く(null);
              }}
              placeholder="合言葉"
              placeholderTextColor={色.灰}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={入る}
            />
          ) : null}
          {消えるもの ? (
            <Text style={styles.難点}>
              手元に書きかけの記録があります。参加すると、ライブの内容で上書きされます。
            </Text>
          ) : null}
          {難点 ? <Text style={styles.難点}>{難点}</Text> : null}
          <TouchableOpacity
            style={[styles.作るボタン, 作業中 && styles.作業中]}
            disabled={作業中}
            onPress={入る}
          >
            <Text style={styles.作るボタンの字}>
              {作業中 ? '入っています…' : 消えるもの ? '手元の記録を捨てて参加する' : '参加する'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.閉じる} onPress={onClose}>
            <Text style={styles.閉じるの字}>キャンセル</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};
Object.defineProperty(exports, '__esModule', { value: true });
exports.LiveShareModal = LiveShareModal;
exports.来客の窓 = 来客の窓;
