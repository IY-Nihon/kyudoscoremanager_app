'use strict';

/**
 * メールのリンクを押した先の頁（2026-12-10 本人「つくって」）。
 *
 * 前は Firebase の頁（英語まじり・「確認を完了」→「続行」の 2 回押し）に飛んでいた。コンソールの
 * 「アクション URL をカスタマイズ」をアプリの住所にすると、どのメールのリンクもここへ来る
 *（?mode=…&oobCode=…&apiKey=…&continueUrl=…&lang=…）。
 *
 *   verifyEmail          … 開いたら確認を済ませる。済んだら「アプリを開く」
 *   resetPassword        … パスワードの欄 1 つ（目のマークで表示）→ 変える
 *   verifyAndChangeEmail … 開いたら登録メールアドレスを切り替える
 *   recoverEmail         … 開いたら前のアドレスに戻す。念のためパスワードの決め直しも送れる
 *   signIn               … 団体の登録のリンク（src/touroku.js）。続きは登録の画面なので、戻り先へそのまま移す
 *
 * リンクは 1 回しか使えない。期限切れ・使用済みは、どこから送り直せるかを出す。
 */

const React = require('react');
const { Pressable, ScrollView, Text, View, StyleSheet, ActivityIndicator } = require('./rn');
const { 色 } = require('./iro.js');
const { 伏せ字の欄 } = require('./FuseJiNoRan');

const { メールのリンクを読む, 登録の続きの住所 } = require('./touroku');

/** 誤りを、見せてよい文にする */
function 誤りの文(誤り, 種類) {
  const 符号 = String((誤り && 誤り.code) || '');
  if (/invalid-action-code|expired-action-code/.test(符号)) {
    const どこから = {
      verifyEmail:
        'もう一度押したリンクなら、確認はもう済んでいます。アプリで「確認した」を押してください。通らないときは「確認メールを送る」から送り直してください。',
      resetPassword: 'ログインの画面の「パスワードを忘れた」から、もう一度送ってください。',
      verifyAndChangeEmail: 'ログインの画面の「メールアドレスを忘れた」から、もう一度送ってください。',
      recoverEmail: 'お困りのときは、運営者（kyudoteamscorenote.dev@gmail.com）へご連絡ください。',
    }[種類];
    return `期限が切れたか、もう使われたリンクです。${どこから || ''}`;
  }
  if (符号.includes('weak-password')) return 'パスワードは6文字以上にしてください。';
  if (符号.includes('network-request-failed')) return '電波の良い場所でもう一度お試しください。';
  if (符号.includes('user-disabled')) return 'このアカウントは止められています。運営にご連絡ください。';
  if (符号.includes('user-not-found')) return 'このアカウントはもうありません。';
  return 'うまくいきませんでした。時間を置いてもう一度お試しください。';
}

/** リンクが使えない（期限切れ・使用済み・口座が無い・止められている）のか。ほか（電波・混み合い）は、同じリンクでやり直せる */
const リンクが使えないか = (誤り) =>
  /invalid-action-code|expired-action-code|user-disabled|user-not-found/.test(
    String((誤り && 誤り.code) || '')
  );

const 見出し = {
  verifyEmail: ['メールアドレスを確認しています', 'メールアドレスを確認しました'],
  resetPassword: ['パスワードを決め直す', 'パスワードを変えました'],
  verifyAndChangeEmail: ['登録メールアドレスを変えています', '登録メールアドレスを変えました'],
  recoverEmail: ['メールアドレスを戻しています', 'メールアドレスを戻しました'],
};

const MailLinkScreen = ({ リンク, 閉じる }) => {
  const { 種類, 符号 } = リンク;
  const { auth, FirebaseAuth } = require('./db').雲の道具();
  const [段, 段を置く] = React.useState('読む'); // 読む → 入力（再設定だけ）→ 済み／だめ／つまずいた（やり直せる）
  const [宛先, 宛先を置く] = React.useState('');
  const [前の宛先, 前の宛先を置く] = React.useState('');
  const [難点, 難点を置く] = React.useState('');
  const [新しい, 新しいを置く] = React.useState('');
  const [作業中, 作業中を置く] = React.useState(false);
  const [知らせ, 知らせを置く] = React.useState('');

  const [回, 回を置く] = React.useState(0);

  React.useEffect(() => {
    let 生きている = true;
    const だめ = (誤り) => {
      if (!生きている) return;
      難点を置く(誤りの文(誤り, 種類));
      段を置く(リンクが使えないか(誤り) ? 'だめ' : 'つまずいた');
    };
    (async () => {
      try {
        if (種類 === 'resetPassword') {
          const メール = await FirebaseAuth.verifyPasswordResetCode(auth, 符号);
          if (!生きている) return;
          宛先を置く(メール);
          段を置く('入力');
          return;
        }
        // 確認・切り替え・戻すは、開いたら済ませる（2 回押させない）。先に中身を読んで、どのアドレスかを出す
        const 中身 = await FirebaseAuth.checkActionCode(auth, 符号);
        const d = (中身 && 中身.data) || {};
        await FirebaseAuth.applyActionCode(auth, 符号);
        if (!生きている) return;
        // verifyAndChangeEmail：email が新しい、previousEmail が前。recoverEmail：email が戻したアドレス
        宛先を置く(d.email || '');
        前の宛先を置く(d.previousEmail || '');
        // ログインしたままの端末なら、確認済みを読み直しておく（確認の画面の「確認した」がすぐ通る）
        if (auth.currentUser) await auth.currentUser.reload().catch(() => {});
        段を置く('済み');
      } catch (誤り) {
        だめ(誤り);
      }
    })();
    return () => {
      生きている = false;
    };
  }, [回]);

  const 変える = async () => {
    if (作業中) return;
    if (String(新しい).length < 6) {
      難点を置く('パスワードは6文字以上にしてください。');
      return;
    }
    作業中を置く(true);
    難点を置く('');
    try {
      await FirebaseAuth.confirmPasswordReset(auth, 符号, 新しい);
      段を置く('済み');
    } catch (誤り) {
      const 文 = 誤りの文(誤り, 種類);
      難点を置く(文);
      if (/invalid-action-code|expired-action-code/.test(String((誤り && 誤り.code) || ''))) 段を置く('だめ');
    } finally {
      作業中を置く(false);
    }
  };

  // 戻したあと、念のためパスワードも決め直す（知らないうちにアドレスを変えられた＝パスワードを知られたかもしれない）
  const 決め直しを送る = async () => {
    if (作業中 || !宛先) return;
    作業中を置く(true);
    try {
      await FirebaseAuth.sendPasswordResetEmail(auth, 宛先);
      知らせを置く(`${宛先} にパスワードの決め直しのメールを送りました。`);
    } catch (誤り) {
      難点を置く(誤りの文(誤り, 種類));
    } finally {
      作業中を置く(false);
    }
  };

  const 題 =
    段 === 'だめ'
      ? 'このリンクは使えません'
      : 段 === 'つまずいた'
        ? '確認できませんでした'
        : (見出し[種類] || ['', ''])[段 === '済み' ? 1 : 0];

  return (
    <ScrollView style={styles.流し} contentContainerStyle={styles.流しの中}>
      <View style={styles.箱} testID="メールのリンクの頁">
        <Text style={styles.名}>弓道部的中ノート</Text>
        <Text style={styles.見出し}>{題}</Text>
        {段 === '読む' ? <ActivityIndicator color={色.青} style={{ marginVertical: 16 }} /> : null}

        {段 === '入力' ? (
          <>
            <Text style={styles.説明}>{`${宛先} の団体の、新しいパスワードを決めてください。`}</Text>
            <伏せ字の欄
              accessibilityLabel="新しいパスワード"
              style={styles.欄}
              placeholder="6文字以上"
              value={新しい}
              onChangeText={(字) => {
                新しいを置く(字);
                if (難点) 難点を置く('');
              }}
              autoComplete="new-password"
              onSubmitEditing={変える}
            />
          </>
        ) : null}

        {段 === '済み' && 種類 === 'verifyEmail' ? (
          <Text style={styles.説明}>
            {宛先 ? `${宛先} の確認が済みました。` : '確認が済みました。'}
            アプリに戻って続けてください。
          </Text>
        ) : null}
        {段 === '済み' && 種類 === 'resetPassword' ? (
          <Text style={styles.説明}>
            団体ID（または登録メールアドレス）と新しいパスワードでログインしてください。
          </Text>
        ) : null}
        {段 === '済み' && 種類 === 'verifyAndChangeEmail' ? (
          <Text style={styles.説明}>
            {`登録メールアドレスを ${宛先 || '新しいアドレス'} に変えました。`}
            {
              '次から、お知らせやパスワードの決め直しのメールはこのアドレスに届きます。メールアドレスでログインするときも、このアドレスです。団体IDとパスワードは変わりません。'
            }
          </Text>
        ) : null}
        {段 === '済み' && 種類 === 'recoverEmail' ? (
          <>
            <Text style={styles.説明}>
              {`登録メールアドレスを ${宛先 || '前のアドレス'} に戻しました。`}
              {
                '自分で変えた覚えがない場合は、パスワードを知られているかもしれません。パスワードも決め直してください。'
              }
            </Text>
          </>
        ) : null}

        {難点 ? <Text style={styles.難点}>{難点}</Text> : null}
        {知らせ ? <Text style={styles.知らせ}>{知らせ}</Text> : null}

        {段 === '入力' ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.ボタン, 作業中 && styles.作業中]}
            onPress={変える}
            disabled={作業中}
          >
            {作業中 ? (
              <ActivityIndicator color={色.白} />
            ) : (
              <Text style={styles.ボタンの字}>パスワードを変える</Text>
            )}
          </Pressable>
        ) : null}
        {段 === '済み' && 種類 === 'recoverEmail' && !知らせ ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.ボタン, 作業中 && styles.作業中]}
            onPress={決め直しを送る}
            disabled={作業中}
          >
            <Text style={styles.ボタンの字}>パスワードの決め直しのメールを送る</Text>
          </Pressable>
        ) : null}
        {/* 電波が切れただけのときに「使えません」と出し、リンクを捨てるボタンしか無かった（2027-01-02） */}
        {段 === 'つまずいた' ? (
          <Pressable
            accessibilityRole="button"
            style={styles.ボタン}
            onPress={() => {
              難点を置く('');
              段を置く('読む');
              回を置く((前) => 前 + 1);
            }}
          >
            <Text style={styles.ボタンの字}>もう一度試す</Text>
          </Pressable>
        ) : null}
        {段 === '済み' || 段 === 'だめ' ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.ボタン, 種類 === 'recoverEmail' && 段 === '済み' && styles.二番目]}
            onPress={閉じる}
          >
            <Text style={[styles.ボタンの字, 種類 === 'recoverEmail' && 段 === '済み' && styles.二番目の字]}>
              アプリを開く
            </Text>
          </Pressable>
        ) : null}
        {前の宛先 && 種類 === 'verifyAndChangeEmail' && 段 === '済み' ? (
          <Text style={styles.注}>{`前のアドレス（${前の宛先}）には、変えたことのお知らせが届きます。`}</Text>
        ) : null}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  流し: { flex: 1, width: '100%', backgroundColor: 色.暗所_地 },
  流しの中: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  箱: { width: '100%', maxWidth: 420, backgroundColor: 色.白, borderRadius: 14, padding: 20 },
  名: { fontSize: 13, color: 色.灰, textAlign: 'center', marginBottom: 6 },
  見出し: { fontSize: 19, fontWeight: 'bold', color: 色.文字, marginBottom: 12, textAlign: 'center' },
  説明: { fontSize: 15, color: 色.文字_二, lineHeight: 22, marginBottom: 12 },
  欄: {
    borderWidth: 1,
    borderColor: 色.灰_薄い,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: 色.文字,
  },
  知らせ: { fontSize: 14, color: 色.青, lineHeight: 20, marginTop: 8 },
  難点: { fontSize: 14, color: 色.赤, lineHeight: 20, marginTop: 8 },
  注: { fontSize: 12, color: 色.灰, lineHeight: 18, marginTop: 12 },
  ボタン: {
    backgroundColor: 色.青,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  二番目: { backgroundColor: 色.白, borderWidth: 1.5, borderColor: 色.青 },
  作業中: { opacity: 0.5 },
  ボタンの字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  二番目の字: { color: 色.青 },
});

module.exports = { MailLinkScreen, メールのリンクを読む, 登録の続きの住所 };
