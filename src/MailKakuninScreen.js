'use strict';

const { 色 } = require('./iro.js');
const { 画面に出せる文 } = require('./ayamariNoBun');
/**
 * 登録メールアドレスの確認が済むまでの画面（2026-11-03 本人：確認が済むまで団体は何もできない）。
 * App.js が、団体で入っているのにメールの確認が済んでいない（持ち主）・団体の確認が済んでいない（部員）
 * ときに、アプリの画面の代わりに出す。止めるのは決まり（firestore.rules）で、ここは理由と確認の仕方を出す。
 *
 *   持ち主：確認メールを送る → メールのリンクを押す →「確認した」で確かめ直して先へ
 *   部員：団体の担当者に確認を頼む。「もう一度確かめる」で見直す
 * どちらもログアウトできる（送れていない記録は setAuth(null) が団体ごとの控えへ移す）。
 */

const React = require('react');
const { Pressable, ScrollView, Text, View, StyleSheet } = require('./rn');
const { useScoreStore } = require('./useScoreStore');
const 確 = require('./mailKakunin');

const 便りに残す = (名, 誤り) =>
  require('./storeShared').不具合を控える(名, String((誤り && (誤り.code || 誤り.message)) || 誤り));
const 道具を取る = () => require('./db').雲の道具();
const 入り直しを下ろす = { 入り直しが要る: false, 入り直しをあとに: false, 再ログインの案内: null };

const MailKakuninScreen = ({ 様子, 閉じる }) => {
  // 閉じる があれば「あとで」で戻れる（前は猶予の帯から窓で開いた。猶予は終わり 12/4 に帯を外した）
  const 持ち主 = 様子 === '持ち主がまだ';
  const [作業中, 作業中を置く] = React.useState(false);
  const [知らせ, 知らせを置く] = React.useState('');
  const [難点, 難点を置く] = React.useState('');
  const 道具 = 道具を取る();
  const メール = (道具.auth && 道具.auth.currentUser && 道具.auth.currentUser.email) || '';

  const する = async (手) => {
    if (作業中) return;
    作業中を置く(true);
    難点を置く('');
    try {
      await 手();
    } catch (誤り) {
      難点を置く(画面に出せる文(誤り, 'うまくいきませんでした。時間を置いて、もう一度お試しください。'));
    } finally {
      作業中を置く(false);
    }
  };

  const 送る = () =>
    する(async () => {
      await 確.確認メールを送る(道具.FirebaseAuth, 道具.auth);
      知らせを置く(
        `${メール} に確認メールを送りました。メールのリンクを押してから、「確認した」を押してください。`
      );
    });

  const 確かめる = () =>
    する(async () => {
      const 状 = useScoreStore.getState();
      if (持ち主) {
        if (!(await 確.確認が済んだか(道具.auth))) {
          知らせを置く('');
          難点を置く('まだ確認が済んでいません。メールのリンクを押してから、もう一度押してください。');
          return;
        }
        // 書けないと部員が入れないままになる。1 回だけやり直し、だめなら次に開いたとき（App.js）にまた書く
        const 書く = () => 確.帳面に確認済みを書く(道具, 状.activeGroupId);
        await 書く().catch(() => 書く().catch((誤り) => 便りに残す('確認済みを書けない', 誤り)));
        // 確認の画面のあいだに決まりに断られて立った「入り直しが要る」も下ろす（ログインは今確かめた）。
        // 残すと、確認を済ませた直後に「ログインの有効期限が切れました」が出た
        useScoreStore.setState({ メールの確認: '済み', ...入り直しを下ろす });
        if (閉じる) 閉じる();
        return;
      }
      const 済み = await 確.団体の確認は済んだか(道具, 状.activeGroupId);
      if (済み === false) {
        難点を置く('まだ確認が済んでいません。');
        return;
      }
      useScoreStore.setState({ メールの確認: '済み', ...入り直しを下ろす });
    });

  // 電波が無くても出られるように、証の削除などは待ちきらない（src/groupLogin.js の 団体から出る）
  const 出る = () =>
    する(async () => {
      const 状 = useScoreStore.getState();
      状.出る支度をする(true);
      await require('./groupLogin').団体から出る(道具, 状.activeRole);
      状.setAuth(null, null, null, null);
    });

  return (
    <ScrollView style={styles.流し} contentContainerStyle={styles.流しの中}>
      <View style={styles.箱} testID="メールの確認の画面">
        <Text style={styles.見出し}>{持ち主 ? 'メールアドレスの確認' : 'まだ使えません'}</Text>
        {持ち主 ? (
          <>
            <Text style={styles.説明}>
              団体のアカウントを使うには、登録メールアドレスの確認が要ります。確認が済むまで、記録やメンバーなどは使えません（部員も入れません）。
            </Text>
            <Text style={styles.宛先}>{メール}</Text>
            <Text style={styles.説明}>
              「確認メールを送る」を押し、届いたメールのリンクを押してから、「確認した」を押してください。
            </Text>
          </>
        ) : (
          <Text style={styles.説明}>{確.団体がまだの文}</Text>
        )}
        {知らせ ? <Text style={styles.知らせ}>{知らせ}</Text> : null}
        {難点 ? <Text style={styles.難点}>{難点}</Text> : null}
        {持ち主 ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.ボタン, 作業中 && styles.作業中]}
            onPress={送る}
            disabled={作業中}
          >
            <Text style={styles.ボタンの字}>確認メールを送る</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          style={[styles.ボタン, 持ち主 && styles.二番目, 作業中 && styles.作業中]}
          onPress={確かめる}
          disabled={作業中}
        >
          <Text style={[styles.ボタンの字, 持ち主 && styles.二番目の字]}>
            {持ち主 ? '確認した' : 'もう一度確認する'}
          </Text>
        </Pressable>
        {持ち主 ? (
          <Text style={styles.注}>
            メールが届かないときは、迷惑メールのフォルダーも見てください。登録メールアドレスを変えるときは、ログアウトして、ログイン画面の「メールアドレスを忘れた」から変えられます。
          </Text>
        ) : null}
        {閉じる ? (
          <Pressable accessibilityRole="button" style={styles.出る} onPress={閉じる} disabled={作業中}>
            <Text style={styles.出るの字}>あとで</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" style={styles.出る} onPress={出る} disabled={作業中}>
            <Text style={styles.出るの字}>ログアウト</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  流し: { flex: 1, width: '100%' },
  流しの中: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  箱: { width: '100%', maxWidth: 420, backgroundColor: 色.白, borderRadius: 14, padding: 18 },
  見出し: { fontSize: 18, fontWeight: 'bold', color: 色.文字, marginBottom: 10, textAlign: 'center' },
  説明: { fontSize: 14, color: 色.文字_二, lineHeight: 20, marginBottom: 12 },
  宛先: { fontSize: 15, color: 色.文字, fontWeight: 'bold', marginBottom: 12, textAlign: 'center' },
  知らせ: { fontSize: 13, color: 色.青, lineHeight: 19, marginBottom: 4 },
  難点: { fontSize: 13, color: 色.赤, lineHeight: 19, marginBottom: 4 },
  注: { fontSize: 12, color: 色.灰, lineHeight: 18, marginTop: 12 },
  ボタン: {
    backgroundColor: 色.青,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  二番目: { backgroundColor: 色.白, borderWidth: 1.5, borderColor: 色.青 },
  作業中: { opacity: 0.5 },
  ボタンの字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  二番目の字: { color: 色.青 },
  出る: { paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  出るの字: { color: 色.文字_二, fontSize: 14 },
});

module.exports = { MailKakuninScreen };
