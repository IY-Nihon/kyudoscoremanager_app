'use strict';

const { 色 } = require('./iro.js');
/**
 * ログインし直しの窓。ログアウトさせずに、その場で入り直す。
 *
 * ■ なぜ要るか
 * 2026-10-17、端末のログインが外れたとき、帯は「設定からログアウトして、もう一度ログイン」と
 * 案内していた。ログアウトは手元の記録を捨てるので、送れていない記録（部内戦 27 人分）が消えた。
 * 入り直すだけなら、手元の記録には触らずに済む。
 *
 * 出すとき（店の 入り直しが要る が立つ）
 *   ・開いたとき、団体で入っているのに Firebase のログインが無い（App.js）
 *   ・雲に permission-denied で断られた（storeSync・AttendanceScreen）
 * 「あとで」を押すと、この起動のあいだは自動では出さない。記録の画面の赤い帯を押すとまた出る。
 *
 * 入れるのは今の団体だけ（団体 ID は変えられない）。別の団体の ID で入ると記録が混ざるので断る。
 * 入れたら setAuth で入り直し（同じ団体なので手元は消えない）、すぐ送る。
 */

const React = require('react');
const { Modal, Pressable, ScrollView, Text, View, StyleSheet, useWindowDimensions } = require('./rn');
const { 伏せ字の欄 } = require('./FuseJiNoRan');
const { useScoreStore } = require('./useScoreStore');
const {
  団体で入る,
  同じ部員で入り直す,
  部員のログインの版,
  止められている文,
  決め直しを送る,
} = require('./groupLogin');
const { 入り直しの窓を数える } = require('./backToClose');
const { 画面に出せる文 } = require('./ayamariNoBun');
const { 読み上げの知らせ } = require('./YomiageBuhin');

const 道具を取る = () => require('./db').雲の道具();

// 団体ID・個人ID は全角と見えない空白を直して大文字に（ログイン画面と同じ。src/totonoeru.js）
const { IDを整える: 整える } = require('./totonoeru');

/** 入れなかった訳（src/LoginScreen.js の 誤りの文 と同じ言い方） */
const 訳 = (誤り, ほかの訳 = '入れませんでした。時間を置いて、もう一度お試しください') => {
  const 符号 = String((誤り && 誤り.code) || '');
  if (/wrong-password|invalid-credential|invalid-login/.test(符号)) return 'パスワードが正しくありません';
  if (/too-many-requests/.test(符号)) return '試した回数が上限に達しました。しばらくたってからお試しください';
  if (/network/.test(符号)) return '通信できませんでした。電波の良い場所でお試しください';
  if (/user-disabled/.test(符号)) return 止められている文;
  return 画面に出せる文(誤り, ほかの訳);
};

const 入り直しの窓 = () => {
  const 要る = useScoreStore((状態) => 状態.入り直しが要る);
  const 団体の鍵 = useScoreStore((状態) => 状態.activeGroupId);
  const 見える団体ID = useScoreStore((状態) => 状態.publicGroupId || 状態.activeGroupId);
  const 役割 = useScoreStore((状態) => 状態.activeRole);
  const 未送信 = useScoreStore((状態) =>
    ['sessions', 'members', 'alumni', 'trash'].reduce(
      (和, 種) => 和 + (状態[種] || []).filter((一つ) => 一つ && 一つ.syncStatus === '未同期').length,
      0
    )
  );
  const [入力, 入力を置く] = React.useState('');
  const [作業中, 作業中を置く] = React.useState(false);
  const [難点, 難点を置く] = React.useState(null);
  // 「パスワードを忘れた」（団体だけ。2027-01-01 本人）。前は、忘れるとこの窓からは入り直せず、ログアウトして
  // ログイン画面から送るしかなかった（ログアウトすると、送れていない記録が消えることがある）
  const [送っている, 送っているを置く] = React.useState(false);
  const [送った知らせ, 送った知らせを置く] = React.useState(null);
  const 走っている = React.useRef(false);
  // 横向きのスマホなど高さが低い画面では、余白を詰めて 1 画面に収める
  const 低い = useWindowDimensions().height < 480;
  const 部員 = 役割 === 'member';
  // 12/3 を過ぎて、4 桁の個人ID で入っていた部員（決まりが 4 桁の証を止めたので入り直しの窓が出る）。
  // 「有効期限が切れました」ではなく、新しい ID が要ることを出す（ログインに使った ID は自分の所属の証から読む）
  const 自分の個人ID = useScoreStore((状態) => 状態.自分の個人ID);
  React.useEffect(() => {
    if (要る && 部員 && !自分の個人ID) useScoreStore.getState().自分の個人IDを読む();
  }, [要る, 部員, 自分の個人ID]);
  const 個 = require('./kojinId');
  // 4 桁は 12/3 で終わった（4 桁で入っていた部員は、新しい 6 字の ID で入り直す）
  const 四桁が終わった = 部員 && 個.古い形.test(String(自分の個人ID || ''));
  // 開いているあいだ「入り直しの窓」として数える（この窓だけなら自動で新しい版にしてよい。src/updateNotice.js）
  入り直しの窓を数える(!!要る && !!団体の鍵);
  if (!要る || !団体の鍵) return null;
  // この端末の App Check の印が取れていない（強制していると、ログインし直しても断られ続ける。H3）
  const 印が取れていない = (() => {
    try {
      return require('./setupAppCheck').印が取れていないか();
    } catch {
      return false;
    }
  })();

  const あとで = () => {
    難点を置く(null);
    送った知らせを置く(null);
    // 帯を出しておく（押すとこの窓に戻る）。開いたときにログインが無かった場合は、まだ帯が立っていない
    useScoreStore.setState({
      入り直しが要る: false,
      入り直しをあとに: true,
      再ログインの案内: require('./storeShared').入り直しの案内,
    });
  };

  const 忘れた = async () => {
    if (走っている.current) return;
    走っている.current = true;
    送っているを置く(true);
    難点を置く(null);
    try {
      const 文 = await 決め直しを送る(道具を取る(), 見える団体ID);
      送った知らせを置く(`${文}新しいパスワードを決めたら、ここに入力してください。`);
    } catch (誤り) {
      難点を置く(訳(誤り, 'メールを送れませんでした。時間を置いて、もう一度お試しください'));
    } finally {
      走っている.current = false;
      送っているを置く(false);
    }
  };

  const 入り直す = async () => {
    if (走っている.current) return;
    if (!入力.trim()) {
      難点を置く(部員 ? '個人IDを入力してください' : 'パスワードを入力してください');
      return;
    }
    走っている.current = true;
    作業中を置く(true);
    難点を置く(null);
    try {
      const 道具 = 道具を取る();
      const 店 = useScoreStore.getState();
      if (部員) {
        // 整えてから 6 字で見る。4 桁（12/3 から使えない）は 部員として入る が分かる言葉で断る
        const { memberId, 名前 } = await 同じ部員で入り直す(道具, 団体の鍵, 整える(入力), 店.myMemberId);
        店.setAuth(団体の鍵, 'member', memberId, null, 見える団体ID, null, 名前);
        店.setMemberAuthVersion(部員のログインの版);
      } else {
        const { id, メール } = await 団体で入る(道具, 整える(見える団体ID), 入力);
        if (整える(id) !== 整える(団体の鍵)) {
          // 入れたが別の団体だった（起こらないはずだが、混ざると戻せない）
          await 道具.FirebaseAuth.signOut(道具.auth).catch(() => {});
          throw new Error('この端末で使っている団体とは別の団体です');
        }
        店.setAuth(id, 'group', null, メール, 見える団体ID);
      }
      useScoreStore.setState({ 入り直しが要る: false, 入り直しをあとに: false, 再ログインの案内: null });
      入力を置く('');
      送った知らせを置く(null);
      // 送れていない記録をすぐ送る（見張りの付け直しは setAuth がしている）
      useScoreStore
        .getState()
        .syncSessions()
        .catch(() => {});
    } catch (誤り) {
      難点を置く(訳(誤り));
    } finally {
      走っている.current = false;
      作業中を置く(false);
    }
  };

  return (
    <Modal
      aria-label="ログインし直してください"
      visible
      transparent
      animationType="fade"
      onRequestClose={あとで}
    >
      <View style={styles.外}>
        {/* 横向きのスマホや、キーボードが出て高さが足りないときは流せるように（窓が画面からはみ出さない） */}
        <ScrollView
          style={styles.流し}
          contentContainerStyle={[styles.流しの中, 低い && styles.流しの中_低い]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.箱, 低い && styles.箱_低い]} testID="入り直しの窓">
            {/* 見出しはいつも同じ（2026-11-07 本人）。印を 1 回取り損ねただけで「確かめに失敗」と出すと、ふつうに
                ログインが切れた人まで迷わせた。印が取れていないときは、下に「読み込み直す」を添える
                （11/13 から強制しているので、印が無いままだと入り直しても断られる） */}
            <Text style={[styles.見出し, 低い && { marginBottom: 4 }]}>ログインし直してください</Text>
            <Text style={[styles.説明, 低い && { marginBottom: 4 }]}>
              {四桁が終わった
                ? '4桁の個人IDは使えなくなりました。団体の担当者から新しい個人ID（大文字と数字の6字）を受け取って入力してください。この端末の記録はそのまま残っています。'
                : 'ログインの有効期限が切れました。この端末の記録はそのまま残っています。'}
              {未送信 > 0 ? `ログインし直すと、送れていない${未送信}件も送られます。` : ''}
            </Text>
            <Text style={styles.ラベル}>団体ID</Text>
            <View style={styles.固定の欄}>
              <Text style={styles.固定の字}>{見える団体ID}</Text>
            </View>
            <Text style={styles.ラベル}>{部員 ? '個人ID' : 'パスワード'}</Text>
            <伏せ字の欄
              testID="入り直しの入力"
              accessibilityLabel={部員 ? '個人ID' : 'パスワード'}
              style={styles.欄}
              value={入力}
              onChangeText={(値) => {
                入力を置く(値);
                if (難点) {
                  難点を置く(null);
                }
              }}
              隠す={!部員}
              // ログインの画面と同じ（保存したパスワード・個人ID を候補に出す）
              autoComplete="current-password"
              autoCapitalize={部員 ? 'characters' : 'none'}
              autoCorrect={false}
              placeholder={部員 ? '例: K7MP3X' : ''}
              onSubmitEditing={入り直す}
            />
            {難点 ? <Text style={styles.難点}>{難点}</Text> : null}
            <読み上げの知らせ 字={送った知らせ || ''} />
            {送った知らせ ? (
              <View style={styles.添え書き}>
                <Text style={styles.添え書きの字}>{送った知らせ}</Text>
              </View>
            ) : 部員 ? null : (
              <Pressable
                accessibilityRole="button"
                disabled={作業中 || 送っている}
                onPress={忘れた}
                style={styles.忘れた}
              >
                <Text style={styles.忘れたの字}>{送っている ? '送っています…' : 'パスワードを忘れた'}</Text>
              </Pressable>
            )}
            <Pressable
              style={[styles.ボタン, 低い && styles.ボタン_低い, 作業中 && styles.作業中]}
              disabled={作業中}
              onPress={入り直す}
            >
              <Text style={styles.ボタンの字}>{作業中 ? 'ログインしています…' : 'ログインし直す'}</Text>
            </Pressable>
            {/* 印が取れていないときだけ添える（App Check を強制すると、印が無いと入り直しても断られる。H3）。
                「ログインし直す」の下に置く。上に置くと窓を開いたときの焦点がこのボタンに当たり、Enter で読み込み直した */}
            {印が取れていない ? (
              <View
                style={[styles.添え書き, 低い && { marginTop: 8, paddingVertical: 6 }]}
                testID="読み込み直しの添え書き"
              >
                <Text style={styles.添え書きの字}>
                  入り直しても直らないときは、ブラウザを新しくして読み込み直してください。
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={styles.添え書きのボタン}
                  onPress={() => {
                    try {
                      window.location.reload();
                    } catch {
                      /* 読み込み直せない端末では、閉じて開き直してもらう */
                    }
                  }}
                >
                  <Text style={styles.添え書きのボタンの字}>読み込み直す</Text>
                </Pressable>
              </View>
            ) : null}
            <Pressable style={[styles.あとで, 低い && { paddingVertical: 8, marginTop: 2 }]} onPress={あとで}>
              <Text style={styles.あとでの字}>あとで（記録は続けられます）</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  外: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  流し: { flex: 1, width: '100%' },
  流しの中: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  流しの中_低い: { padding: 8 },
  箱: { width: '100%', maxWidth: 420, backgroundColor: 色.白, borderRadius: 14, padding: 18 },
  箱_低い: { paddingVertical: 10 },
  ボタン_低い: { paddingVertical: 9, marginTop: 8 },
  見出し: { fontSize: 18, fontWeight: 'bold', color: 色.文字, marginBottom: 10, textAlign: 'center' },
  説明: { fontSize: 14, color: 色.文字_二, lineHeight: 20, marginBottom: 12 },
  添え書き: {
    backgroundColor: 色.地,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 14,
  },
  添え書きの字: { fontSize: 13, color: 色.文字_二, lineHeight: 19 },
  忘れた: { alignSelf: 'flex-end', paddingVertical: 10, paddingHorizontal: 4 },
  忘れたの字: { fontSize: 14, fontWeight: 'bold', color: 色.青 },
  添え書きのボタン: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 色.青,
  },
  添え書きのボタンの字: { fontSize: 13, color: 色.青, fontWeight: 'bold' },
  ラベル: { fontSize: 13, color: 色.文字_二, marginBottom: 4, marginTop: 6 },
  固定の欄: { backgroundColor: 色.地, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12 },
  固定の字: { fontSize: 15, color: 色.文字_二 },
  欄: {
    borderWidth: 1,
    borderColor: 色.地_濃い,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontSize: 15,
    color: 色.文字,
  },
  難点: { fontSize: 13, color: 色.赤, marginTop: 8 },
  ボタン: {
    backgroundColor: 色.青,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  作業中: { backgroundColor: 色.灰 },
  ボタンの字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  あとで: { paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  あとでの字: { color: 色.文字_二, fontSize: 14 },
});

module.exports = { 入り直しの窓 };
