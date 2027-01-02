'use strict';

const { 色 } = require('./iro.js');
const { 画面に出せる文 } = require('./ayamariNoBun');
const React = require('react');
const {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Alert,
  Pressable,
  View,
  Text,
  StyleSheet,
  TextInput,
  Image,
  Modal,
} = require('./rn');
const { 誤りの結び付け } = require('./yomiage');
const { 伏せ字の欄 } = require('./FuseJiNoRan');
const { 流せる窓 } = require('./NagaseruMado');
const 登 = require('./touroku');
const { 使い捨てか確かめる, 使い捨ての断り } = require('./suteMail');

const { useストアの一部 } = require('./storeSlice');
const { 戻るで閉じる } = require('./backToClose');
const 学 = require('./gakunen');
const { 団体の種類を選ぶ } = require('./GroupTypePicker');
const { IS_IOS, IS_WEB, SAFE_TOP_PADDING } = require('./IS_WEB');
const { auth, db } = require('./db');
const {
  団体で入る,
  メールで団体に入る,
  切り替え途中の団体を引く: 途中の団体を引く,
  決め直しを送る,
  入れない訳,
  切り替えを頼む,
  部員として入る,
  部員のログインの版,
  止められている文,
} = require('./groupLogin');
const { 何度か送る } = require('./memberInvite');
const FirebaseAuth = require('./kumo').FirebaseAuth;
const { お試しの入口 } = require('./OtameshiGamen');
// 運営者が新しい団体の登録を止めているときの札と案内（2026-12-24）
const 運営の印 = require('./shirase');
const { 止めの札 } = require('./ShiraseObi');
const Firestore = require('./kumo').Firestore;
const Icons = require('./ionicons-only');
const { GoogleLogo } = require('./GoogleLogo');
const { getShadowStyle } = require('./shadowStyle');
// 規約・プライバシーポリシーの住所と開き方。使っているのに読み込んでおらず、
// リンクを押すと 法 is not defined になっていた
const 法 = require('./legalDocs');
// App Check（reCAPTCHA）を使っているか。使っているときは、右下の reCAPTCHA の札を隠す代わりに
// 下の断りを出す（Google の決まり。src/setupAppCheck.js）
const { AppCheckを使うか } = require('./setupAppCheck');
const KyudoBackgroundAnimation = require('./KyudoBackgroundAnimation').default;
const { IDを整える, メールを整える, メールか } = require('./totonoeru');
// 入れてもらったIDを整える。LINE やメモ帳から貼ると空白（見えないものも）が、予測変換では全角の
// 数字が混じることがある。そのまま照合すると「合っているのに入れない」になり、
// 見た目では気づけない。使うたびに整えるのではなく、ここを通す。
// パスワードには使わないこと（空白も文字のうち）。整え方は src/totonoeru.js
const 整えたID = IDを整える;
/**
 * 同じメールの団体を引く（1 つのメールで団体は 1 つ）。入った直後に呼ぶので、断られても少し待って聞き直す
 * （src/memberInvite.js の 何度か送る の 入った直後。同じブラウザのほかの窓が、まだ前の証で問い合わせを流すため）。
 * 雲に聞く（getDocsFromServer）。getDocs は雲に届かないと断らずに端末の控えから空を返し、団体が無いものとして
 * 進んでいた（12/13 の点検。Firestore 13.2 で通信を切ると、getDocs は空・fromCache、getDocsFromServer は unavailable）
 */
const 同じメールの団体を引く = (宛先) =>
  何度か送る(
    () =>
      Firestore.getDocsFromServer(
        Firestore.query(Firestore.collection(db, 'group_accounts'), Firestore.where('email', '==', 宛先))
      ),
    { 回数: 6, 間: 2000, 入った直後: true }
  );
// 登録メールアドレスの切り替えを頼んだまま、まだ仕上がっていない団体（src/groupLogin.js）
const 切り替え途中の団体を引く = (番号) => 途中の団体を引く({ Firestore, db }, 番号);
/**
 * 団体ログインと「パスワードを忘れた」の欄。団体IDでも登録メールアドレスでもよい（2026-12-28 本人「うん」）。
 * 前は「団体ID」で数字のキーボードだったので、メールでも入れることが分からず、スマホでは打てなかった
 */
const 団体IDかメールの欄 = {
  名: '団体IDまたは登録メールアドレス',
  placeholder: '123456 / a@mail.com',
  autoComplete: 'username',
  keyboardType: 'email-address',
  autoCapitalize: 'none',
  autoCorrect: false,
};
const 団体IDかメールが空の文 = '団体IDかメールアドレスを入力してください';
// もう団体があるときの知らせ（メールのリンク・Google のどちらで作ろうとしたときも同じ文）
const もう団体がある文 = (宛先, 団体ID) =>
  `このメールアドレス（${宛先}）の団体はもうあります${団体ID ? `（団体ID ${団体ID}）` : ''}。団体IDとパスワードでログインしてください。パスワードを忘れたときは、ログインの画面の「パスワードを忘れた」から決め直せます。`;
// 団体名（groups/{団体}.groupName）を読む。知らせの文に添えるだけなので、読めない・遅いときは空にする（待たせない）
const 団体名を読む = async (団体) => {
  try {
    const 帳面 = await Promise.race([
      Firestore.getDoc(Firestore.doc(db, 'groups', 団体)),
      new Promise((_, 遅い) => setTimeout(() => 遅い(new Error('時間切れ')), 4000)),
    ]);
    return (帳面.exists() && (帳面.data() || {}).groupName) || '';
  } catch {
    return '';
  }
};
// 入力の誤りを、押す前に知らせるための判定。
// 空のうちは何も言わない。打ち始める前から赤字を出しても急かすだけで、
// 直しようがない。中身が入っていて、かつ形が違うときだけ言う。
// 全角の＠や見えない空白は送る前に直すので、直したあとの形で見る
const メールの形が変か = (値) => {
  const 文 = メールを整える(値);
  return 文.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(文);
};
// Firebase の決まりで6文字未満は必ず弾かれる。押してから知るのは遅い
const パスワードが短いか = (値) => {
  const 文 = String(値 || '');
  return 文.length > 0 && 文.length < 6;
};
const 誤りの文 = (誤り) => {
  const 符号 = 誤り.code || '';
  if (
    符号 === 'auth/wrong-password' ||
    符号 === 'auth/invalid-credential' ||
    符号 === 'auth/invalid-login-credentials'
  ) {
    return '団体IDまたはパスワードが正しくありません';
  }
  if (符号 === 'auth/too-many-requests') {
    return 'ログイン試行回数が上限に達しました。しばらくたってから再試行してください';
  }
  if (符号 === 'auth/quota-exceeded') {
    return 'ログインが混み合っています。しばらくたってから再試行してください';
  }
  if (符号 === 'auth/email-already-in-use') {
    return 'このメールアドレスはすでに登録されています';
  }
  if (符号 === 'auth/weak-password') {
    return 'パスワードは6文字以上で設定してください';
  }
  if (
    符号 === 'auth/invalid-email' ||
    符号 === 'auth/invalid-new-email' ||
    符号 === 'auth/missing-new-email'
  ) {
    return 'メールアドレスの形式が正しくありません';
  }
  if (符号 === 'auth/requires-recent-login') {
    return 'セキュリティのため、一度ログアウトして再ログイン後に変更してください';
  }
  if (符号 === 'auth/network-request-failed') {
    return '通信エラーが発生しました。接続を確認して再試行してください';
  }
  if (符号 === 'auth/user-token-expired') {
    return 'ログインが切れました。もう一度、はじめからお試しください';
  }
  if (符号 === 'auth/user-not-found') {
    return '入力内容を確認してください';
  }
  if (符号 === 'auth/user-disabled') {
    return 止められている文;
  }
  // Google の窓（A28）。LINE などのアプリの中のブラウザは、ログインの窓を開けない・控えを持てないことがある
  if (
    符号 === 'auth/popup-blocked' ||
    符号 === 'auth/operation-not-supported-in-this-environment' ||
    符号 === 'auth/web-storage-unsupported' ||
    符号 === 'auth/internal-error'
  ) {
    return 'Google のログインの画面を開けませんでした。LINE などのアプリの中のブラウザでは使えないことがあります。Safari・Chrome で開いてお試しください';
  }
  if (符号 === 'auth/unauthorized-domain') {
    return 'この頁からは Google で登録できません。https://kyudoscoremanager.web.app から開いてお試しください';
  }
  if (符号 === 'auth/account-exists-with-different-credential') {
    return 'このメールアドレスは、別の方法ですでに登録されています。団体IDとパスワードでお入りください';
  }
  const 予期しない文 = `予期しないエラーが発生しました。時間を置いて再試行してください${符号 ? `（${符号}）` : ''}`;
  const 出す文 = 画面に出せる文(誤り, 予期しない文);
  // 入れない・登録できない人は、運営に知らせる道もない。訳の分からない誤りだけ便りにする（打ち間違い・電波は上で分かれる）。
  // ログイン前は送れないので端末に貯まり、入れたときに届く（2027-01-02）
  if (出す文 === 予期しない文) require('./storeShared').不具合を控える('ログイン・登録', 誤り);
  return 出す文;
};
/**
 * 見出しの付いた入力欄の段。読み上げの名前（aria-label）は、渡さなければ見出しと同じ。
 * 絵 … 左に出す絵の名前（Ionicons）。見せる・見せるを置く を渡すとパスワードの欄にして、見せる／隠すボタンを付ける。
 * 注意 … 欄の下に出す注意（無ければ null）。ほかは TextInput にそのまま渡す
 * 誤り … 押したときに見つけた入力漏れ（赤い枠と欄の下の字。注意より先に出す）。字を入れ始めたら 誤りを消す で消す
 *（2026-11-26 U5 本人「見本のとおり」。前は「エラー」の帯で、どの欄か分からないまま数秒で消えた）
 */
function 入力の段({ 名, 絵, 見せる, 見せるを置く, 注意, 誤り, 誤りを消す, onChangeText, style, ...入力 }) {
  const 合言葉 = typeof 見せるを置く === 'function';
  const 誤りの印 = React.useId();
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{名}</Text>
      <View style={[styles.inputWrapper, 誤り ? styles.入力の誤りの枠 : null]}>
        {絵 ? <Icons.Ionicons name={絵} size={20} color={色.灰} style={styles.inputIcon} /> : null}
        <TextInput
          aria-label={名}
          {...誤りの結び付け(誤りの印, 誤り)}
          style={[styles.input, style]}
          placeholderTextColor={色.灰}
          {...(合言葉 ? { secureTextEntry: !見せる } : null)}
          {...入力}
          onChangeText={(字) => {
            if (誤り && 誤りを消す) 誤りを消す();
            if (onChangeText) onChangeText(字);
          }}
        />
        {合言葉 ? (
          <Pressable
            onPress={() => 見せるを置く(!見せる)}
            accessibilityRole="button"
            accessibilityLabel={見せる ? '入力した字を隠す' : '入力した字を表示'}
            aria-label={見せる ? '入力した字を隠す' : '入力した字を表示'}
            // 押せる範囲は 44px 四方（前は 28px）。欄の中の並びは前と同じ 28px のまま
            style={{ padding: 12, margin: -8 }}
          >
            <Icons.Ionicons name={見せる ? 'eye-off' : 'eye'} size={20} color={色.灰} />
          </Pressable>
        ) : null}
      </View>
      {誤り ? (
        <Text nativeID={誤りの印} style={styles.入力の注意} testID={`入力の誤り-${名}`} accessibilityLiveRegion="polite">
          {誤り}
        </Text>
      ) : 注意 ? (
        <Text style={styles.入力の注意}>{注意}</Text>
      ) : null}
    </View>
  );
}

/** 送るボタンの形（処理中は薄く、パソコンで上に乗せると少し薄く） */
const 送るボタンの形 = (処理中) => (状態) => [
  styles.submitBtn,
  処理中 && styles.disabledBtn,
  状態.hovered && !処理中 && IS_WEB && { opacity: 0.8 },
];

/** 窓を閉じる「キャンセル」の字（パソコンで上に乗せると下線） */
function キャンセルの字({ 押す }) {
  return (
    <Pressable onPress={押す}>
      {(状態) => (
        <Text style={[styles.cancelLink, 状態.hovered && IS_WEB && { textDecorationLine: 'underline' }]}>
          キャンセル
        </Text>
      )}
    </Pressable>
  );
}

const LoginScreen = () => {
  const { setAuth, setMemberAuthVersion } = useストアの一部(['setAuth', 'setMemberAuthVersion']);
  const [画面の種類, 画面の種類を置く] = React.useState('login_group');
  const [処理中, 処理中を置く] = React.useState(false);
  // 続けて押されても 1 回だけ（処理中 はボタンに効くまで 1 回描き直しが要るので、その間の 2 回目を止める。
  // 招待の窓・入り直しの窓と同じ）。Google の窓は押したその場で開く（待たずに中身を呼ぶ）
  const 走っている = React.useRef(false);
  const 一度だけ =
    (仕事) =>
    async (...引数) => {
      if (走っている.current) return;
      走っている.current = true;
      try {
        return await 仕事(...引数);
      } finally {
        走っている.current = false;
      }
    };
  const [団体IDの入力, 団体IDの入力を置く] = React.useState('');
  const [個人IDの入力, 個人IDの入力を置く] = React.useState('');
  const [メールの入力, メールの入力を置く] = React.useState('');
  const [合言葉の入力, 合言葉の入力を置く] = React.useState('');
  const [団体名の入力, 団体名の入力を置く] = React.useState('');
  // 団体の種類（src/gakunen.js の 種類たち）。あとで設定から変えられる
  const [種類の入力, 種類の入力を置く] = React.useState(学.既定の種類);
  const [忘れた窓, 忘れた窓を置く] = React.useState('none');
  // 入力漏れは欄の下に出す（入力の段 の 誤り。2026-11-26 U5）。窓や画面を替えたら消す
  const [欄の誤り, 欄の誤りを置く] = React.useState({});
  React.useEffect(() => {
    欄の誤りを置く({});
    // 個人ログインと「メールアドレスを忘れた」の欄は団体IDだけ。団体ログインで打ったメールアドレスは持ち込まない
    if (画面の種類 === 'login_member' || 忘れた窓 === 'email')
      団体IDの入力を置く((前) => (メールか(前) ? '' : 前));
  }, [画面の種類, 忘れた窓]);
  const 誤りを消す = (鍵) => () =>
    欄の誤りを置く((前) => {
      if (!前[鍵]) return 前;
      const 次 = { ...前 };
      delete 次[鍵];
      return 次;
    });
  /** [鍵, 値, 空のときの字] の並びから空の欄を欄の下に出す。どれか空なら true（押した処理を止める） */
  const 空の欄を知らせる = (欄たち) => {
    const 誤り = {};
    for (const [鍵, 値, 字] of 欄たち) if (!値) 誤り[鍵] = 字;
    欄の誤りを置く(誤り);
    return Object.keys(誤り).length > 0;
  };
  const [新しいメールの入力, 新しいメールの入力を置く] = React.useState('');
  const [合言葉を見せる, 合言葉を見せるを置く] = React.useState(false);
  // 規約とプライバシーポリシーへの同意。登録の前に取る。
  // 規約 第10条2項で、団体は部員本人から同意を得る責任を負うと定めている。
  // その責任をここで伝えないと、知らないまま部員を登録できてしまう
  const [規約に同意, 規約に同意を置く] = React.useState(false);
  const [部員の同意を取る, 部員の同意を取るを置く] = React.useState(false);
  // Google で選んだアカウントのメール。あるあいだは、メール欄の無い専用の入力画面にする
  const [Googleのメール, Googleのメールを置く] = React.useState(null);
  // Google で選んだメールの団体がもうあるのに、口座にパスワードの入り方が無いとき（A27）。{ id, 公開の団体ID, メール }
  const [パスワードを決め直す, パスワードを決め直すを置く] = React.useState(null);
  const [決め直すパスワード, 決め直すパスワードを置く] = React.useState('');
  const [決め直しの難点, 決め直しの難点を置く] = React.useState('');
  // メールのリンクで作る（src/touroku.js。2026-12-10）。送った宛先（「メールを送りました」の窓）と、
  // リンクを押して開いた登録（{ 団体名, 種類, メール, 住所 }。「パスワードを決める」の窓）
  const [リンクを送った宛先, リンクを送った宛先を置く] = React.useState(null);
  const [登録のリンク, 登録のリンクを置く] = React.useState(null);
  const [リンクの知らせ, リンクの知らせを置く] = React.useState('');
  const [リンクが切れた, リンクが切れたを置く] = React.useState(false);
  const [新しいパスワード, 新しいパスワードを置く] = React.useState('');
  // 送り直せるまでの秒。1 秒ごとに数え直す（送った時刻は端末の控え。開き直しても 60 秒は待つ）
  const [今, 今を置く] = React.useState(Date.now());
  const 送った時刻 = () => {
    try {
      return Number(window.localStorage.getItem(登.送った時刻の鍵)) || 0;
    } catch {
      return 0;
    }
  };
  const 送り直しまで = 登.送り直しまで(今, 送った時刻());
  React.useEffect(() => {
    if (!リンクを送った宛先 && !リンクが切れた) return undefined;
    const 時計 = setInterval(() => 今を置く(Date.now()), 1000);
    return () => clearInterval(時計);
  }, [リンクを送った宛先, リンクが切れた]);
  // リンクを押して開いたとき。運んできた団体名・種類を入れ、住所から印を外す（再読み込みで使い直さない）
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.location) return;
    const 住所 = String(window.location.href || '');
    const 読んだ = 登.リンクを読む(住所);
    if (!読んだ || !読んだ.リンクのログインか) return;
    // お試しモードの偽の Firebase には無い（src/otameshiNoKumo.js）
    if (typeof FirebaseAuth.isSignInWithEmailLink !== 'function' || !FirebaseAuth.isSignInWithEmailLink(auth, 住所)) return;
    try {
      window.history.replaceState(window.history.state, '', 登.印を外した住所(住所));
    } catch {
      /* 消せなくても先へ進む */
    }
    if (読んだ.団体名) 団体名の入力を置く(読んだ.団体名);
    if (読んだ.種類) 種類の入力を置く(読んだ.種類);
    画面の種類を置く('register');
    登録のリンクを置く(Object.assign({}, 読んだ, { 住所 }));
  }, []);
  // 同じブラウザの別のタブでリンクを開いて団体ができたら、元のタブ（「メールを送りました」）も進める
  React.useEffect(() => {
    if (!リンクを送った宛先 || typeof window === 'undefined') return undefined;
    const 見る = (出来事) => {
      if (出来事 && 出来事.key && 出来事.key !== 登.結果の鍵) return;
      let 結果;
      try {
        結果 = JSON.parse(window.localStorage.getItem(登.結果の鍵) || 'null');
      } catch {
        return;
      }
      if (!結果 || 結果.メール !== リンクを送った宛先 || !結果.団体ID) return;
      リンクを送った宛先を置く(null);
      Alert.alert('団体ができました', `別の画面で団体を作りました。団体ID ${結果.団体ID} と、決めたパスワードでログインしてください。`);
      団体IDの入力を置く(結果.団体ID);
      画面の種類を置く('login_group');
    };
    window.addEventListener('storage', 見る);
    return () => window.removeEventListener('storage', 見る);
  }, [リンクを送った宛先]);
  /**
   * 運営者が新しい団体の登録を止めていれば、わけを知らせて true。メールを送る・リンクを使う・パスワードを決める前に見る。
   * 決まり（firestore.rules）も作るのを断るので、前の版のアプリからも作れない
   */
  const 登録を断る = async (知らせる = (文) => Alert.alert('登録できません', 文)) => {
    const 文 = await 運営の印.止めを確かめる('登録');
    if (文) 知らせる(文);
    return !!文;
  };
  /**
   * 認証が済んだあと、団体の帳面を作る。
   *
   * メールとパスワードで作る道と、Google で作る道の両方から呼ぶ。
   * 団体IDの採番・公開の帳面・同意の記録・案内の出し方を1か所にまとめ、
   * 片方だけ直して食い違うことがないようにする。
   */
  // いま作ろうとして新しくできた認証の口座の番号。やめた・作れなかったときに消してよいのは、この口座だけ。
  // 前からある口座は、ほかの団体の口座や、登録しかけの人の口座かもしれないので消さずに出るだけにする（2026-12-25）
  const 新しくできた口座 = React.useRef(null);
  const 新しい口座か = () =>
    !!(auth && auth.currentUser) && 新しくできた口座.current === auth.currentUser.uid;
  const 新しくできたか控える = (結果) => {
    const 添え = FirebaseAuth.getAdditionalUserInfo(結果);
    if (添え && 添え.isNewUser) 新しくできた口座.current = 結果.user.uid;
  };
  const 団体を作る = async (メール, 試した回 = 0) => {
    const 団体ID = Math.floor(1e5 + 9e5 * Math.random()).toString();
    const 帳面 = Firestore.doc(db, 'group_accounts', 団体ID);
    // 同じ番号が当たったら振り直す
    if ((await Firestore.getDoc(帳面)).exists()) return 団体を作る(メール, 試した回);
    // 帳面のメールは、決まり（callerEmail）が比べる認証のメールと同じ字にする。
    // 認証はメールを小文字で持つので、打った字のまま書くと大文字が混じったときに断られる
    const 帳面のメール = (auth && auth.currentUser && auth.currentUser.email) || メールを整える(メール);
    // 公開の帳面には、ログインに要る2つと確認済みの印だけ置く（作れるのは確認が済んだ人だけ）。
    // 消した団体の控え（30 日）や中身が残る番号は、決まりが断る（firestore.rules の create）。
    // 帳面からは見えないので、断られたら番号を振り直して 3 回まで試す。
    // ここではまだ何も作っていないので、書けなくても口座は残す（リンクは 1 回しか使えない。もう一度押せば続きから作れる）
    try {
      await Firestore.setDoc(帳面, { id: 団体ID, email: 帳面のメール, verified: true });
    } catch (断られた) {
      if (!String((断られた && 断られた.code) || '').includes('permission-denied')) throw 断られた;
      if (試した回 < 2) return 団体を作る(メール, 試した回 + 1);
      // どの番号でも断られるのは、運営者が登録を止めたばかりのとき（端末の印は 10 分まで古い）。読み直すと、札にわけが出る
      //（止めてから中継に伝わるまでの 1 分は、まだ分からない）
      await 運営の印.読む();
      throw new Error('いまは団体を作れませんでした。少し待ってから、もう一度お試しください。', {
        cause: 断られた,
      });
    }
    try {
      // 同意の記録は private（誰でも読める場所に置かない）
      await Firestore.setDoc(
        Firestore.doc(db, 'group_accounts', 団体ID, 'private', 'consent'),
        // 日時は Date で置く（管理画面で日時として読める）
        Object.assign({ name: 団体名の入力, createdAt: new Date() }, require('./legalDocs').同意の記録())
      );
    } catch (書けなかった) {
      // 作りかけを残さない。口座を消すのは、いま新しくできたものだけ
      await 登.作りかけを片付ける({
        帳面を消す: () => Firestore.deleteDoc(帳面),
        口座を消す: async () => {
          if (新しい口座か()) await FirebaseAuth.deleteUser(auth.currentUser);
        },
      });
      throw 書けなかった;
    }
    // 団体名は groups/{id} にも置く。アプリ（設定の団体名・部員の画面）はここからしか読まない。
    // private にだけ書いていたころは、名前を付け直すまで持ち主にも部員にも「未設定」と出ていた。
    // 書けなくても団体は使えるので止めない（設定から付け直せる）
    await Firestore.setDoc(
      Firestore.doc(db, 'groups', 団体ID),
      { groupName: 団体名の入力 },
      { merge: true }
    ).catch((誤り) => console.warn('[Login] 団体名を置けませんでした', 誤り));
    // 学年まわりの設定。新しい団体は、期を使わず、年度の始まり（既定は 4 月）の 1 日に進級の窓を出す
    //（学年の無い団体は出さない）。
    // 古い版のアプリの自動進級は切っておく（src/gakunen.js の 設定を書き足すか）。
    // 書けなくても団体は使える（大学として動き、設定から変えられる）
    await Firestore.setDoc(
      Firestore.doc(db, 'groups', 団体ID, 'config', 'app_settings'),
      {
        groupType: 種類の入力,
        promotionCheck: !学.決まりを作る(種類の入力).学年なし,
        useTerm: false,
        autoPromotionEnabled: false,
      },
      { merge: true }
    ).catch((誤り) => console.warn('[Login] 団体の種類を置けませんでした', 誤り));
    require('./kaisu').届いたと伝える('団体の登録');
    Alert.alert(
      '【重要】登録完了と運用ガイド',
      `団体アカウントを作成しました。\n\n■ 登録情報\n団体ID: ${団体ID}\n\n【運用ガイド - スクリーンショット推奨】\n・「団体ID」はメンバーがログインする際、必要です。メンバー全員に共有してください。\n・「パスワード」は管理者のみが知るものとして保存してください。\n・登録メールアドレスは、ログイン画面の「メールアドレスを忘れた」から変えられます。新しいアドレスに届く確認のメールのリンクを開くと切り替わります。\n\n※ この運用ガイドの内容は忘れないよう必ず保存をお願いします。`
    );
    団体IDの入力を置く(団体ID);
    画面の種類を置く('login_group');
    return 団体ID;
  };
  /**
   * Google で団体アカウントを作る。
   *
   * 作るときだけ Google を使う。作ったあとは今までどおり、団体IDと
   * パスワードで団体ログインする（部員は団体IDと個人IDで入る）。
   * Google は個人に紐づくので、共有の入口にすると誰の端末でも入れなくなる。
   *
   * パスワードは画面で入れてもらう。Google だけで作ると、団体ログインの
   * パスワードが存在しなくなってしまうため。
   */
  // 先に Google のアカウントを選んでもらい、そのあと専用の入力画面（メール欄なし）で団体名と
  // パスワードを入れてもらう。前は入力の前に押すと注意だけが出て、入力が要ることが伝わらなかった
  const Googleを選ぶ = 一度だけ(async () => {
    処理中を置く(true);
    try {
      const 結果 = await FirebaseAuth.signInWithPopup(auth, new FirebaseAuth.GoogleAuthProvider());
      新しくできたか控える(結果);
      const メール = 結果?.user?.email;
      if (!メール) throw new Error('Google からメールアドレスを受け取れませんでした');
      if (await 使い捨てか確かめる({ Firestore, db }, メール)) {
        await FirebaseAuth.signOut(auth).catch(() => {});
        Alert.alert('登録失敗', 使い捨ての断り);
        return;
      }
      // 同じメールでもう団体を持っていないか。持っていれば作らずに知らせる（1 つのメールで団体は 1 つ）。
      // 団体を作った口座には必ずパスワードがある（メールで作る・Google で作るときも持たせる）。
      // 決まり（firestore.rules の group_accounts の list）は、自分のメールで絞った問い合わせだけ通す。
      // 入った直後はほかの窓の古い証で断られることがあるので、少し待って聞き直す（何度か送る の 入った直後）
      const パスワードがある = (結果.user.providerData || []).some((p) => p && p.providerId === 'password');
      const 既に = await 同じメールの団体を引く(メール).catch(() => null);
      // 前からある口座なら、アドレスを切り替えたばかりの団体の口座でないかも見る
      const 途中 =
        既に && 既に.empty && !新しい口座か()
          ? await 切り替え途中の団体を引く(結果.user.uid).catch(() => null)
          : undefined;
      // 確かめられなかったら作らない（メールのリンクで作るのと同じ。11/2 本人「Google で作るときも止める」）。Google は
      // 同じメールの口座に入る（A27）ので、無いものとして進むと、もう団体があるアドレスのパスワードを黙って変え、同じメールの
      // 団体をもう 1 つ作り、窓の「やめる」ではその口座ごと消しうった（12/13 の点検。前は断られたら見ずに進んでいた）。消さずに出る
      if (!既に || 途中 === null) {
        await FirebaseAuth.signOut(auth).catch(() => {});
        Alert.alert(
          '登録失敗',
          '団体がもうあるかを確かめられませんでした。電波の良い場所で、もう一度お試しください。'
        );
        return;
      }
      if (途中 && !途中.empty) {
        // 団体IDとパスワードで入ると、帳面のアドレスも新しいほうに直る（src/groupLogin.js の 団体として入る）
        const 番号 = 途中.docs[0].id;
        await FirebaseAuth.signOut(auth).catch(() => {});
        団体IDの入力を置く(番号);
        画面の種類を置く('login_group');
        Alert.alert('もう団体があります', もう団体がある文(メール, 番号));
        return;
      }
      if (!既に.empty) {
        // このメールの団体がもうある：Google で確かめた本人（帳面のメール）なので、そのまま団体に入れる（A27）。
        // 前は「ログインからお入りください」で止まり、確認の済んでいない口座では Firebase がパスワードの入り方を外していて、
        // 団体ID とパスワードでも入れなくなっていた。パスワードの入り方が無ければ、その場で決めてもらう
        const 帳面 = 既に.docs[0];
        const 中身 = (帳面 && 帳面.data()) || {};
        const 入る = { id: 中身.id || 帳面.id, 公開の団体ID: 帳面.id, メール: 中身.email || メール };
        if (パスワードがある) {
          setAuth(入る.id, 'group', null, 入る.メール, 入る.公開の団体ID);
          // 作らずに入ったことを知らせる（12/13 本人「出す」。src/touroku.js の Googleでもう団体がある文）。入るのは待たせず、
          // 団体名は入ったあとに読めたら添える（窓は画面の根に 1 つあるので、入ったあとの画面に出る）
          const 団体名 = await 団体名を読む(入る.id);
          Alert.alert('もう団体があります', 登.Googleでもう団体がある文({ 団体ID: 入る.公開の団体ID, 団体名 }));
          return;
        }
        パスワードを決め直すを置く(入る);
        return;
      }
      // 口座は消さずに出る。登録メールアドレスを切り替えたばかりの団体の持ち主も、ここへ来うる
      //（帳面のアドレスは次のログインまで前のままなので、上で見つからない）
      if (await 登録を断る()) {
        await FirebaseAuth.signOut(auth).catch(() => {});
        return;
      }
      Googleのメールを置く(メール);
    } catch (誤り) {
      // 利用者が窓を閉じただけのときは、失敗として騒がない
      const 符号 = 誤り && 誤り.code ? String(誤り.code) : '';
      if (符号.includes('popup-closed') || 符号.includes('cancelled')) return;
      Alert.alert('登録失敗', 誤りの文(誤り));
    } finally {
      処理中を置く(false);
    }
  });
  // Google を選んだあとにやめたら、いま新しくできた認証の利用者は残さない。前からある口座は消さずに出る
  const Googleをやめる = async () => {
    try {
      if (新しい口座か()) await FirebaseAuth.deleteUser(auth.currentUser);
      else await FirebaseAuth.signOut(auth);
    } catch {
      await FirebaseAuth.signOut(auth).catch(() => {});
    }
    Googleのメールを置く(null);
  };
  const 登録をやめる = () => {
    if (Googleのメール) Googleをやめる();
    画面の種類を置く('login_group');
  };
  // 端末の戻るは、「忘れた」・登録の画面からログインの欄へ戻す。前はそのままアプリの外へ出た（2027-01-02）。送っている途中は動かさない
  戻るで閉じる(画面の種類 === 'register', () => !処理中 && 登録をやめる(), true);
  戻るで閉じる(忘れた窓 !== 'none', () => !処理中 && 忘れた窓を置く('none'), true);
  const Googleで作る = 一度だけ(async () => {
    if (
      空の欄を知らせる([
        ['団体名', 団体名の入力, '団体名を入力してください'],
        [
          'パスワード',
          合言葉の入力,
          'パスワードを入力してください。団体ログインに使うので、Google で作る場合も必要です',
        ],
      ])
    )
      return;
    // 6 文字未満は Firebase が必ず断る。押したところで止める（欄の下にも注意が出ている）
    if (パスワードが短いか(合言葉の入力)) {
      欄の誤りを置く({ パスワード: 'パスワードは6文字以上にしてください' });
      return;
    }
    if (!規約に同意 || !部員の同意を取る) {
      Alert.alert(
        '確認',
        '利用規約とプライバシーポリシーの同意、および部員本人の同意についての確認にチェックを入れてください。'
      );
      return;
    }
    if (!auth || !auth.currentUser || auth.currentUser.email !== Googleのメール) {
      Alert.alert(
        'もう一度お選びください',
        'Google のアカウントの選択が切れました。もう一度お選びください。'
      );
      Googleのメールを置く(null);
      return;
    }
    処理中を置く(true);
    try {
      if (await 登録を断る()) return;
      // Google で入った人にも、団体ログインのパスワードを持たせる。持てないまま団体を作ると、
      // 団体IDとパスワードでは誰も入れない団体ができる。作らずにこの画面に残す
      try {
        await FirebaseAuth.updatePassword(auth.currentUser, 合言葉の入力);
      } catch (誤り) {
        const 符号 = String((誤り && 誤り.code) || '');
        // Google を選んでから時間が経つと（5 分ほど）、Firebase がパスワードを決めさせない。前は「別のパスワードを
        // 入れて」と出て、何度入れても通らなかった（A26）。Google を選び直してもらう
        if (符号 === 'auth/requires-recent-login') {
          Alert.alert(
            'もう一度お選びください',
            'Google を選んでから時間が経ちました。もう一度「Google で作る」から Google のアカウントを選んでください。'
          );
          Googleのメールを置く(null);
          return;
        }
        Alert.alert(
          '登録失敗',
          符号 === 'auth/network-request-failed'
            ? '電波の良い場所でもう一度『作成』を押してください。'
            : 符号 === 'auth/weak-password'
              ? 'パスワードは6文字以上で設定してください'
              : 'パスワードを登録できませんでした。別のパスワードを入力して、もう一度『作成』を押してください。'
        );
        return;
      }
      await 団体を作る(Googleのメール);
      Googleのメールを置く(null);
    } catch (誤り) {
      Alert.alert('登録失敗', 誤りの文(誤り));
    } finally {
      処理中を置く(false);
    }
  });
  /** 登録のリンクを送る（宛先と、運ぶ団体名・種類）。送った時刻を控える */
  const リンクを送る = async (宛先, 団体名, 種類) => {
    const 元 = typeof window !== 'undefined' && window.location ? window.location.origin : '';
    const { 登録のメールを送る } = require('./tourokuMail');
    await 登録のメールを送る({ メール: 宛先, 団体名, 種類 }, () =>
      FirebaseAuth.sendSignInLinkToEmail(auth, 宛先, 登.リンクの設定(元, { 団体名, 種類, メール: 宛先 }))
    );
    try {
      window.localStorage.setItem(登.送った時刻の鍵, String(Date.now()));
    } catch {
      /* 控えられなくても送れている */
    }
    今を置く(Date.now());
  };
  /**
   * 登録のメールを送れなかった。案内を出し、使う人の側で直せないことは運営者へ知らせる。
   * 1 日に送れる数を使い切った日は「Google で作る」を勧めるので、窓から送り直したときも、そのボタンのある登録の画面へ戻して出す
   */
  const メールを送れなかった = async (誤り, { 窓の中 } = {}) => {
    const 理由 = 登.リンクの誤りの文(誤り);
    const 文 = 登.送れなかった文(誤り);
    if (窓の中 && !理由.使い切り) リンクの知らせを置く(文);
    else {
      リンクを送った宛先を置く(null);
      登録のリンクを置く(null);
      リンクが切れたを置く(false);
      Alert.alert('登録失敗', 文);
    }
    if (理由.知らせる) await 登.登録の不具合を知らせる({ FirebaseAuth, auth }, 誤り);
  };
  // メールで作る：パスワードは入れず、リンクを送るだけ。口座ができるのはリンクの先で「団体を作る」を押したとき
  const メールで作る = 一度だけ(async () => {
    if (
      !空の欄を知らせる([
        ['団体名', 団体名の入力, '団体名を入力してください'],
        ['メールアドレス', メールの入力, 'メールアドレスを入力してください'],
      ])
    ) {
      if (!規約に同意 || !部員の同意を取る) {
        Alert.alert(
          '確認',
          '利用規約とプライバシーポリシーの同意、および部員本人の同意についての確認にチェックを入れてください。'
        );
        return;
      }
      処理中を置く(true);
      try {
        if (await 登録を断る()) return;
        const 宛先 = メールを整える(メールの入力);
        // 使い捨てのアドレスでは作れない（決まりも止める。雲の一覧も見る）
        if (await 使い捨てか確かめる({ Firestore, db }, 宛先)) {
          Alert.alert('登録失敗', 使い捨ての断り);
          return;
        }
        await リンクを送る(宛先, 団体名の入力, 種類の入力);
        リンクの知らせを置く('');
        リンクを送った宛先を置く(宛先);
      } catch (誤り) {
        await メールを送れなかった(誤り);
      } finally {
        処理中を置く(false);
      }
    }
  });
  /** 送れたら true */
  const リンクを送り直す = 一度だけ(async (宛先, 団体名, 種類) => {
    if (登.送り直しまで(Date.now(), 送った時刻()) > 0) return false;
    処理中を置く(true);
    try {
      if (await 登録を断る(リンクの知らせを置く)) return false;
      await リンクを送る(宛先, 団体名, 種類);
      リンクの知らせを置く('送り直しました。新しいメールのリンクを押してください。');
      return true;
    } catch (誤り) {
      await メールを送れなかった(誤り, { 窓の中: true });
      return false;
    } finally {
      処理中を置く(false);
    }
  });
  // リンクの先で「団体を作る」。リンクで入る → パスワードを決める → 団体を作る
  const リンクで作る = 一度だけ(async () => {
    const 登録 = 登録のリンク;
    if (!登録) return;
    if (パスワードが短いか(新しいパスワード) || !新しいパスワード) {
      リンクの知らせを置く('パスワードは6文字以上にしてください');
      return;
    }
    処理中を置く(true);
    リンクの知らせを置く('');
    try {
      // リンクは 1 回しか使えないので、使う前に。わけは窓の札に出ている
      if (await 登録を断る(() => リンクの知らせを置く('いまは作れません。再開したあとに、もう一度お試しください。'))) return;
      // 前に押して、リンクで入ったところで止まった（下の問い合わせが通らなかった）なら、入り直さない（リンクは 1 回しか使えない）
      const もう入っている =
        auth.currentUser && String(auth.currentUser.email || '').toLowerCase() === String(登録.メール || '').toLowerCase();
      try {
        if (!もう入っている)
          新しくできたか控える(await FirebaseAuth.signInWithEmailLink(auth, 登録.メール, 登録.住所));
      } catch (入れない) {
        const 理由 = 登.リンクの誤りの文(入れない);
        リンクの知らせを置く(理由.文);
        if (理由.期限切れ) リンクが切れたを置く(true);
        return;
      }
      // 1 つのメールで団体は 1 つ。もう団体があれば作らず、パスワードも変えない（黙って変えると、
      // 部の人が知らないうちに団体のパスワードが替わる）。団体IDを知らせ、入口へ
      const 宛先 = (auth.currentUser && auth.currentUser.email) || 登録.メール;
      // リンクで入った直後は、同じブラウザで開いている元の窓の古い証で断られることがある。少し待って聞き直す
      const 既に = await 同じメールの団体を引く(宛先).catch(() => null);
      // 前からある口座なら、アドレスを切り替えたばかりの団体の口座でないかも見る（Google で作るのと同じ）
      const 途中 =
        既に && 既に.empty && !新しい口座か()
          ? await 切り替え途中の団体を引く(auth.currentUser.uid).catch(() => null)
          : undefined;
      // 確かめられなかったら作らない（無いものとして進むと、もう団体があるアドレスのパスワードを黙って変えてしまう）。
      // リンクで入ったままにしておき、もう一度押せば続きから確かめる
      if (!既に || 途中 === null) {
        リンクの知らせを置く('団体がもうあるかを確かめられませんでした。電波の良い場所で、もう一度「団体を作る」を押してください。');
        return;
      }
      const ある団体 = 既に.docs[0] || (途中 && 途中.docs[0]);
      if (ある団体) {
        const 既にのID = ある団体.id;
        await FirebaseAuth.signOut(auth).catch(() => {});
        登録のリンクを置く(null);
        新しいパスワードを置く('');
        Alert.alert('もう団体があります', もう団体がある文(宛先, 既にのID));
        if (既にのID) 団体IDの入力を置く(既にのID);
        画面の種類を置く('login_group');
        return;
      }
      await FirebaseAuth.updatePassword(auth.currentUser, 新しいパスワード);
      const 団体ID = await 団体を作る(宛先);
      // 作ったあとの入口は、前と同じく団体IDとパスワードが入った状態にする
      合言葉の入力を置く(新しいパスワード);
      登録のリンクを置く(null);
      新しいパスワードを置く('');
      try {
        window.localStorage.setItem(登.結果の鍵, JSON.stringify({ メール: 宛先, 団体ID, 時刻: Date.now() }));
      } catch {
        /* 元のタブが進まないだけ */
      }
    } catch (誤り) {
      if (String((誤り && 誤り.code) || '') === 'auth/user-token-expired') {
        リンクの知らせを置く(登.リンクの誤りの文(誤り).文);
        リンクが切れたを置く(true);
      } else リンクの知らせを置く(誤りの文(誤り));
    } finally {
      処理中を置く(false);
    }
  });
  return (
    <View style={styles.container} role="main">
      <KyudoBackgroundAnimation />
      {/* メールのリンクを送った。届いたリンクを押すと続きが開く（同じブラウザなら、この画面も自動で進む） */}
      <Modal aria-label="メールを送りました"
        visible={!!リンクを送った宛先 && !登録のリンク}
        transparent
        animationType="fade"
        onRequestClose={() => リンクを送った宛先を置く(null)}
      >
        <View style={styles.確認の外}>
          <流せる窓 style={styles.確認の箱} testID="登録のリンクを送った窓">
            <Text style={styles.確認の見出し}>メールを送りました</Text>
            <Text style={styles.確認の文}>
              {`${リンクを送った宛先 || ''} に届いたメールのリンクを押すと、続きの画面が開きます。`}
            </Text>
            <Text style={styles.確認の注}>届かないときは、迷惑メールのフォルダーも見てください。</Text>
            <Text style={styles.確認の注}>
              メールのアプリや別のブラウザで団体を作ったときは、そこに出た団体IDと、決めたパスワードでログインしてください。
            </Text>
            {リンクの知らせ ? <Text style={styles.確認の知らせ}>{リンクの知らせ}</Text> : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => リンクを送り直す(リンクを送った宛先, 団体名の入力, 種類の入力)}
              disabled={処理中 || 送り直しまで > 0}
            >
              <Text style={styles.確認の副}>
                {処理中 ? '送っています…' : 送り直しまで > 0 ? `メールを送り直す（あと ${送り直しまで} 秒）` : 'メールを送り直す'}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => リンクを送った宛先を置く(null)}>
              <Text style={styles.確認の副}>メールアドレスを直す</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                リンクを送った宛先を置く(null);
                画面の種類を置く('login_group');
              }}
            >
              <Text style={styles.確認の副}>団体IDでログインする</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      {/* リンクを押して開いた。パスワードを決めて団体を作る（団体名・種類はリンクが運んできた） */}
      <Modal aria-label={リンクが切れた ? 'このリンクは使えません' : 'パスワードを決める'} visible={!!登録のリンク} transparent animationType="fade" onRequestClose={() => !処理中 && 登録のリンクを置く(null)}>
        <View style={styles.確認の外}>
          <流せる窓 style={styles.確認の箱} testID="パスワードを決めて作る窓">
            <Text style={styles.確認の見出し}>{リンクが切れた ? 'このリンクは使えません' : 'パスワードを決める'}</Text>
            {リンクが切れた ? null : (
              <>
                <Text style={styles.確認の文}>
                  {`${(登録のリンク && 登録のリンク.メール) || ''} の団体「${団体名の入力}」を作ります。次から、団体ID（または登録メールアドレス）とこのパスワードでログインします。`}
                </Text>
                <止めの札 何="登録" style={{ marginBottom: 12 }} />
                <伏せ字の欄
                  accessibilityLabel="パスワード"
                  style={styles.決め直しの欄}
                  placeholder="6文字以上"
                  value={新しいパスワード}
                  onChangeText={新しいパスワードを置く}
                  autoComplete="new-password"
                />
              </>
            )}
            {リンクの知らせ ? <Text style={styles.確認の知らせ}>{リンクの知らせ}</Text> : null}
            {リンクが切れた ? (
              <Pressable
                accessibilityRole="button"
                style={送るボタンの形(処理中 || 送り直しまで > 0)}
                disabled={処理中 || 送り直しまで > 0}
                onPress={async () => {
                  // 送れなかったら窓を替えない（前は、送れていないのに「メールを送りました」に替わっていた）
                  if (!(await リンクを送り直す(登録のリンク.メール, 団体名の入力, 種類の入力))) return;
                  リンクを送った宛先を置く(登録のリンク.メール);
                  リンクが切れたを置く(false);
                  登録のリンクを置く(null);
                }}
              >
                <Text style={styles.submitBtnText}>
                  {処理中 ? '送っています…' : 送り直しまで > 0 ? `あと ${送り直しまで} 秒で送り直せます` : 'メールを送り直す'}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                style={送るボタンの形(処理中)}
                onPress={リンクで作る}
                disabled={処理中}
              >
                {処理中 ? <ActivityIndicator color={色.白} /> : <Text style={styles.submitBtnText}>団体を作る</Text>}
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                登録のリンクを置く(null);
                リンクが切れたを置く(false);
              }}
              disabled={処理中}
            >
              <Text style={styles.確認の副}>キャンセル</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      {/* Google で選んだメールの団体がもうあるが、口座にパスワードが無い（Firebase が外した）。その場で決めて入る（A27） */}
      <Modal aria-label="パスワードを決めてください"
        visible={!!パスワードを決め直す}
        transparent
        animationType="fade"
        onRequestClose={() => {
          // 決めている途中は「キャンセル」と同じく閉じない（戻るで閉じると、裏でログアウトしていた。2027-01-02）
          if (処理中) return;
          パスワードを決め直すを置く(null);
          FirebaseAuth.signOut(auth).catch(() => {});
        }}
      >
        <View style={styles.確認の外}>
          <流せる窓 style={styles.確認の箱} testID="パスワードを決め直す窓">
            <Text style={styles.確認の見出し}>パスワードを決めてください</Text>
            <Text style={styles.確認の文}>
              {`${(パスワードを決め直す && パスワードを決め直す.メール) || ''} の団体（団体ID ${(パスワードを決め直す && パスワードを決め直す.公開の団体ID) || ''}）に入ります。団体ログインに使うパスワードが無くなっていたので、新しく決めてください（団体IDとパスワードで入るときに使います）。`}
            </Text>
            <伏せ字の欄
              accessibilityLabel="新しいパスワード"
              style={styles.決め直しの欄}
              value={決め直すパスワード}
              autoComplete="new-password"
              onChangeText={(字) => {
                決め直すパスワードを置く(字);
                決め直しの難点を置く('');
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="6文字以上"
            />
            {決め直しの難点 ? <Text style={styles.確認の知らせ}>{決め直しの難点}</Text> : null}
            <Pressable
              accessibilityRole="button"
              style={送るボタンの形(処理中)}
              disabled={処理中}
              onPress={一度だけ(async () => {
                if (パスワードが短いか(決め直すパスワード)) {
                  決め直しの難点を置く('パスワードは6文字以上で設定してください');
                  return;
                }
                処理中を置く(true);
                try {
                  await FirebaseAuth.updatePassword(auth.currentUser, 決め直すパスワード);
                  const 入る = パスワードを決め直す;
                  パスワードを決め直すを置く(null);
                  決め直すパスワードを置く('');
                  setAuth(入る.id, 'group', null, 入る.メール, 入る.公開の団体ID);
                } catch (誤り) {
                  if (String((誤り && 誤り.code) || '') === 'auth/requires-recent-login') {
                    パスワードを決め直すを置く(null);
                    await FirebaseAuth.signOut(auth).catch(() => {});
                    Alert.alert(
                      'もう一度お選びください',
                      'Google を選んでから時間が経ちました。もう一度 Google を選んでください。'
                    );
                  } else 決め直しの難点を置く(誤りの文(誤り));
                } finally {
                  処理中を置く(false);
                }
              })}
            >
              {処理中 ? (
                <ActivityIndicator color={色.白} />
              ) : (
                <Text style={styles.submitBtnText}>決めて入る</Text>
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={処理中}
              onPress={() => {
                パスワードを決め直すを置く(null);
                FirebaseAuth.signOut(auth).catch(() => {});
              }}
            >
              <Text style={styles.確認の副}>キャンセル</Text>
            </Pressable>
          </流せる窓>
        </View>
      </Modal>
      <KeyboardAvoidingView behavior={IS_IOS ? 'padding' : 'height'} style={styles.keyboardView}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.logoContainer}>
              <Image
                source={require('../assets/kyudo_icon.png')}
                style={{ width: 80, height: 80, borderRadius: 20 }}
              />
            </View>
            <Text style={styles.title}>弓道部的中ノート</Text>
            <Text style={styles.subtitle}>
              {/* 「メールアドレスを忘れた」で開くのは、登録メールアドレスを変える画面（2026-11-22 本人：ボタンの名前は残し、題で中身を示す） */}
              {忘れた窓 === 'email'
                ? '登録メールアドレスを変える'
                : 忘れた窓 !== 'none'
                  ? 'アカウントの復旧'
                  : 画面の種類 === 'login_group'
                    ? '団体ログイン'
                    : 画面の種類 === 'login_member'
                      ? '個人ログイン'
                      : '団体アカウント作成'}
            </Text>
          </View>
          <View style={styles.card}>
            {画面の種類 !== 'register' && 忘れた窓 === 'none' && (
              <View style={styles.tabContainer}>
                <Pressable aria-pressed={画面の種類 === 'login_group'}
                  style={(state) => [
                    styles.tab,
                    画面の種類 === 'login_group' && styles.activeTab,
                    state.hovered &&
                      IS_WEB &&
                      画面の種類 !== 'login_group' && { backgroundColor: 'rgba(255,255,255,0.1)' },
                  ]}
                  onPress={() => 画面の種類を置く('login_group')}
                >
                  <Text style={[styles.tabText, 画面の種類 === 'login_group' && styles.activeTabText]}>
                    団体
                  </Text>
                </Pressable>
                <Pressable aria-pressed={画面の種類 === 'login_member'}
                  style={(state) => [
                    styles.tab,
                    画面の種類 === 'login_member' && styles.activeTab,
                    state.hovered &&
                      IS_WEB &&
                      画面の種類 !== 'login_member' && { backgroundColor: 'rgba(255,255,255,0.1)' },
                  ]}
                  onPress={() => 画面の種類を置く('login_member')}
                >
                  <Text style={[styles.tabText, 画面の種類 === 'login_member' && styles.activeTabText]}>
                    個人
                  </Text>
                </Pressable>
              </View>
            )}
            <View style={styles.form}>
              {忘れた窓 === 'email' && (
                <>
                  <入力の段
                    名="団体ID"
                    誤り={欄の誤り.団体ID}
                    誤りを消す={誤りを消す('団体ID')}
                    autoComplete="username"
                    placeholder="例: 123456"
                    value={団体IDの入力}
                    onChangeText={団体IDの入力を置く}
                    keyboardType="number-pad"
                  />
                  <入力の段
                    名="現在のパスワード"
                    誤り={欄の誤り.パスワード}
                    誤りを消す={誤りを消す('パスワード')}
                    見せる={合言葉を見せる}
                    見せるを置く={合言葉を見せるを置く}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={合言葉の入力}
                    onChangeText={合言葉の入力を置く}
                  />
                  <入力の段
                    名="新しいメールアドレス"
                    誤り={欄の誤り.新しいメールアドレス}
                    誤りを消す={誤りを消す('新しいメールアドレス')}
                    autoComplete="email"
                    placeholder="new@example.com"
                    value={新しいメールの入力}
                    onChangeText={新しいメールの入力を置く}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <Pressable
                    style={送るボタンの形(処理中)}
                    onPress={一度だけ(async () => {
                      if (
                        !空の欄を知らせる([
                          ['団体ID', 団体IDの入力, '団体IDを入力してください'],
                          ['パスワード', 合言葉の入力, 'パスワードを入力してください'],
                          [
                            '新しいメールアドレス',
                            新しいメールの入力,
                            '新しいメールアドレスを入力してください',
                          ],
                        ])
                      ) {
                        処理中を置く(true);
                        try {
                          // 新しいアドレスへ確認のメールを送る。リンクを開くと切り替わる
                          //（すぐには替えない。src/groupLogin.js の 切り替えを頼む）
                          const { 宛先 } = await 切り替えを頼む(
                            { Firestore, FirebaseAuth, db, auth },
                            整えたID(団体IDの入力),
                            合言葉の入力,
                            新しいメールの入力
                          );
                          Alert.alert(
                            '確認のメールを送りました',
                            `${宛先} に確認のメールを送りました。メールの中のリンクを開くと、登録メールアドレスが切り替わります。\n\n切り替わるまでは、今のメールアドレスのままです。切り替えたあとは、新しいメールアドレスでログインします（団体IDとパスワードは、今までどおり使えます）。\n\nメールが見当たらないときは、迷惑メールのフォルダーもご確認ください。`
                          );
                          忘れた窓を置く('none');
                        } catch (誤り) {
                          Alert.alert('送れませんでした', 誤りの文(誤り));
                        } finally {
                          処理中を置く(false);
                        }
                      }
                    })}
                    disabled={処理中}
                  >
                    <Text style={styles.submitBtnText}>確認のメールを送る</Text>
                  </Pressable>
                  <キャンセルの字 押す={() => 忘れた窓を置く('none')} />
                </>
              )}
              {忘れた窓 === 'password' && (
                <>
                  <入力の段
                    {...団体IDかメールの欄}
                    誤り={欄の誤り.団体ID}
                    誤りを消す={誤りを消す('団体ID')}
                    value={団体IDの入力}
                    onChangeText={団体IDの入力を置く}
                  />
                  <Pressable
                    style={送るボタンの形(処理中)}
                    onPress={一度だけ(async () => {
                      if (!空の欄を知らせる([['団体ID', 団体IDの入力, 団体IDかメールが空の文]])) {
                        処理中を置く(true);
                        try {
                          Alert.alert(
                            '完了',
                            await 決め直しを送る({ Firestore, FirebaseAuth, db, auth }, 団体IDの入力)
                          );
                          忘れた窓を置く('none');
                        } catch (誤り) {
                          Alert.alert('送信失敗', 誤りの文(誤り));
                        } finally {
                          処理中を置く(false);
                        }
                      }
                    })}
                    disabled={処理中}
                  >
                    <Text style={styles.submitBtnText}>パスワード再設定メールを送信</Text>
                  </Pressable>
                  <キャンセルの字 押す={() => 忘れた窓を置く('none')} />
                </>
              )}
              {忘れた窓 === 'none' && (
                <>
                  {画面の種類 === 'login_group' && (
                    <入力の段
                      {...団体IDかメールの欄}
                      絵="business"
                      誤り={欄の誤り.団体ID}
                      誤りを消す={誤りを消す('団体ID')}
                      value={団体IDの入力}
                      onChangeText={団体IDの入力を置く}
                    />
                  )}
                  {画面の種類 === 'login_member' && (
                    <入力の段
                      名="団体ID"
                      絵="business"
                      誤り={欄の誤り.団体ID}
                      誤りを消す={誤りを消す('団体ID')}
                      autoComplete="username"
                      placeholder="例: 123456"
                      value={団体IDの入力}
                      onChangeText={団体IDの入力を置く}
                      keyboardType="number-pad"
                    />
                  )}
                  {画面の種類 === 'login_group' && (
                    <入力の段
                      名="パスワード"
                      絵="lock-closed"
                      誤り={欄の誤り.パスワード}
                      誤りを消す={誤りを消す('パスワード')}
                      見せる={合言葉を見せる}
                      見せるを置く={合言葉を見せるを置く}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={合言葉の入力}
                      onChangeText={合言葉の入力を置く}
                    />
                  )}
                  {画面の種類 === 'login_member' && (
                    <入力の段
                      名="個人ID"
                      絵="person"
                      誤り={欄の誤り.個人ID}
                      誤りを消す={誤りを消す('個人ID')}
                      // 個人ID は大文字と数字の 6 字（src/kojinId.js）。前の 4 桁は 12/3 から入れない
                      placeholder="例: K7MP3X"
                      value={個人IDの入力}
                      // 整えてから 6 字で切る（全角・見えない空白・前後の空白を直す。前は欄の maxLength が先に切り、
                      // 貼った「 K7MP3X」が「K7MP3」になった）。招待の合言葉は別の欄（招待リンク）なので 6 字でよい
                      onChangeText={(字) => 個人IDの入力を置く(IDを整える(字).slice(0, 6))}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      // 打っている途中は打ったままの字を持つ（src/rn.js の TextInput）。見た目だけ大文字にする
                      style={{ textTransform: 'uppercase' }}
                    />
                  )}
                  {画面の種類 === 'register' && (
                    <>
                      <止めの札 何="登録" style={{ marginBottom: 16 }} />
                      <入力の段
                        名="団体名"
                        絵="ribbon"
                        誤り={欄の誤り.団体名}
                        誤りを消す={誤りを消す('団体名')}
                        autoComplete="organization"
                        placeholder="例: ○○弓道部"
                        value={団体名の入力}
                        onChangeText={団体名の入力を置く}
                      />
                      <View style={styles.inputGroup}>
                        <Text style={styles.label}>団体の種類</Text>
                        <団体の種類を選ぶ 選んだ={種類の入力} 選ぶ={種類の入力を置く} 暗い />
                        <Text style={styles.種類の注}>あとで設定から変えられます</Text>
                      </View>
                      {Googleのメール ? (
                        <View style={styles.inputGroup}>
                          <Text style={styles.label}>Google のアカウント</Text>
                          <View style={styles.inputWrapper}>
                            <View style={styles.inputIcon}>
                              <GoogleLogo size={18} />
                            </View>
                            <Text style={styles.input} numberOfLines={1}>
                              {Googleのメール}
                            </Text>
                          </View>
                        </View>
                      ) : (
                        <入力の段
                          名="メールアドレス"
                          絵="mail"
                          誤り={欄の誤り.メールアドレス}
                          誤りを消す={誤りを消す('メールアドレス')}
                          注意={
                            メールの形が変か(メールの入力)
                              ? '@ を含む形で入力してください（例: example@mail.com）'
                              : null
                          }
                          autoComplete="email"
                          placeholder="example@mail.com"
                          value={メールの入力}
                          onChangeText={メールの入力を置く}
                          keyboardType="email-address"
                          autoCapitalize="none"
                        />
                      )}
                      {/* メールで作るときはパスワードをここで入れない（リンクの先で決める。src/touroku.js） */}
                      {Googleのメール ? (
                      <入力の段
                        名="パスワード（団体ログインに使う）"
                        aria-label="パスワード"
                        絵="lock-closed"
                        誤り={欄の誤り.パスワード}
                        誤りを消す={誤りを消す('パスワード')}
                        見せる={合言葉を見せる}
                        見せるを置く={合言葉を見せるを置く}
                        注意={パスワードが短いか(合言葉の入力) ? '6文字以上にしてください' : null}
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={合言葉の入力}
                        onChangeText={合言葉の入力を置く}
                      />
                      ) : null}
                    </>
                  )}
                </>
              )}
              {/* 登録の前に同意を取る。規約 第10条2項は、団体が部員本人から同意を得る責任を負うと定めている。
                ここで伝えないと、その責任を知らないまま部員を登録できてしまう */}
              {画面の種類 === 'register' && (
                <View style={styles.同意の枠}>
                  {/* チェックは印だけに付ける（文の中にリンクがあり、行ごとチェックにすると読み上げでリンクに届かない）。行はどこを押しても付く */}
                  <Pressable role="presentation" tabIndex={-1} style={styles.同意の行} onPress={() => 規約に同意を置く(!規約に同意)}>
                    <Pressable
                      role="checkbox"
                      aria-checked={!!規約に同意}
                      aria-label="利用規約 と プライバシーポリシー に同意します"
                      onPress={() => 規約に同意を置く(!規約に同意)}
                    >
                      <Text style={[styles.同意の印, 規約に同意 && styles.同意の印つき]}>
                        {規約に同意 ? '✓' : ''}
                      </Text>
                    </Pressable>
                    <Text style={styles.同意の字}>
                      <Text style={styles.同意のリンク} onPress={() => 法.開く(法.規約のURL)}>
                        利用規約
                      </Text>
                      {' と '}
                      <Text style={styles.同意のリンク} onPress={() => 法.開く(法.プライバシーのURL)}>
                        プライバシーポリシー
                      </Text>
                      {' に同意します'}
                    </Text>
                  </Pressable>
                  <Pressable
                    role="checkbox"
                    aria-checked={!!部員の同意を取る}
                    style={styles.同意の行}
                    onPress={() => 部員の同意を取るを置く(!部員の同意を取る)}
                  >
                    <Text style={[styles.同意の印, 部員の同意を取る && styles.同意の印つき]}>
                      {部員の同意を取る ? '✓' : ''}
                    </Text>
                    <Text style={styles.同意の字}>
                      部員の氏名を登録する前に、本人（未成年の場合は保護者）から同意を得ます
                    </Text>
                  </Pressable>
                </View>
              )}
              {/* 「パスワードを忘れた」「メールアドレスを忘れた」では出さない（送るボタンと並んで紛らわしかった。2026-12-28 本人「うん」） */}
              {忘れた窓 === 'none' && (
                <Pressable
                  style={送るボタンの形(処理中)}
                  onPress={
                    画面の種類 === 'login_group'
                      ? 一度だけ(async () => {
                          if (
                            !空の欄を知らせる([
                              ['団体ID', 団体IDの入力, 団体IDかメールが空の文],
                              ['パスワード', 合言葉の入力, 'パスワードを入力してください'],
                            ])
                          ) {
                            処理中を置く(true);
                            try {
                              const 道具 = { Firestore, FirebaseAuth, db, auth };
                              if (メールか(団体IDの入力)) {
                                const 入る = await メールで団体に入る(道具, 団体IDの入力, 合言葉の入力);
                                setAuth(入る.id, 'group', null, 入る.メール, 入る.公開の団体ID);
                                return;
                              }
                              // メールアドレスの切り替えが済んでいれば、新しいアドレスで入り直す
                              //（src/groupLogin.js の 団体で入る）
                              const { id, メール } = await 団体で入る(
                                道具,
                                整えたID(団体IDの入力),
                                合言葉の入力
                              );
                              setAuth(id, 'group', null, メール, 整えたID(団体IDの入力));
                            } catch (誤り) {
                              Alert.alert('ログイン失敗', 入れない訳(誤り) || 誤りの文(誤り));
                            } finally {
                              処理中を置く(false);
                            }
                          }
                        })
                      : 画面の種類 === 'login_member'
                        ? 一度だけ(async () => {
                            if (
                              !空の欄を知らせる([
                                ['団体ID', 団体IDの入力, '団体IDを入力してください'],
                                ['個人ID', 個人IDの入力, '個人IDを入力してください'],
                              ])
                            ) {
                              処理中を置く(true);
                              try {
                                const 団体ID = 整えたID(団体IDの入力);
                                const 帳面の場所 = Firestore.doc(db, 'group_accounts', 団体ID);
                                // 雲の返事が戻らない・通信の誤りのときだけ、上限つきで読み直す（招待の窓と同じ）
                                const 帳面 = await 何度か送る(() => Firestore.getDoc(帳面の場所));
                                if (!帳面.exists()) {
                                  throw new Error('団体IDまたは個人IDが正しくありません');
                                }
                                const { id: 団体の鍵 } = 帳面.data();
                                // 匿名で入り、個人IDで逆引きして所属の証を書く（招待リンクと同じ道。
                                // src/groupLogin.js の 部員として入る）
                                const { memberId, 名前 } = await 部員として入る(
                                  { Firestore, FirebaseAuth, db, auth },
                                  団体の鍵 || 団体ID,
                                  整えたID(個人IDの入力)
                                );
                                setAuth(団体の鍵 || 団体ID, 'member', memberId, null, 団体ID, null, 名前);
                                setMemberAuthVersion(部員のログインの版);
                              } catch (誤り) {
                                Alert.alert('ログイン失敗', 誤りの文(誤り));
                              } finally {
                                処理中を置く(false);
                              }
                            }
                          })
                        : Googleのメール
                          ? Googleで作る
                          : メールで作る
                  }
                  disabled={処理中}
                >
                  {処理中 ? (
                    <ActivityIndicator color={色.白} />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {画面の種類 === 'register' ? (Googleのメール ? 'アカウント作成' : '確認のメールを送る') : 'ログイン'}
                    </Text>
                  )}
                </Pressable>
              )}
              {/* Google で作る道。作るときだけ使う。 */
              /* 作ったあとは今までどおり、団体IDとパスワードで全員が入る */}
              {画面の種類 === 'register' && Googleのメール && (
                <Pressable onPress={Googleをやめる} disabled={処理中}>
                  <Text style={styles.cancelLink}>別のアカウント・メールアドレスで作る</Text>
                </Pressable>
              )}
              {画面の種類 === 'register' && !Googleのメール && (
                <View>
                  <View style={styles.区切りの行}>
                    <View style={styles.区切りの線} />
                    <Text style={styles.区切りの字}>または</Text>
                    <View style={styles.区切りの線} />
                  </View>
                  <Pressable
                    style={styles.Googleのボタン}
                    onPress={Googleを選ぶ}
                    disabled={処理中}
                    accessibilityRole="button"
                    accessibilityLabel="Google で作る（団体アカウント）"
                  >
                    <GoogleLogo size={18} />
                    <Text style={styles.Googleの字}>Google で作る</Text>
                  </Pressable>
                  <Text style={styles.Googleの添え}>
                    アカウントを選んだあと、団体名とパスワードを入力します。メールアドレスの入力は要りません。
                  </Text>
                </View>
              )}
              {/* ID は団体の担当者が持っている（2027-01-02 本人） */}
              {画面の種類 === 'login_member' && (
                <Text style={[styles.Googleの添え, { textAlign: 'center', fontSize: 12, marginTop: 14 }]}>
                  {'IDが分からないときは、\n団体の担当者に聞いてください'}
                </Text>
              )}
              {画面の種類 === 'login_group' && (
                <View style={styles.helpLinks}>
                  <Pressable onPress={() => 忘れた窓を置く('email')} style={styles.助けの押す範囲}>
                    {function (state) {
                      return (
                        <Text style={[styles.helpLink, state.hovered && IS_WEB && { color: 色.金_明るい }]}>
                          メールアドレスを忘れた
                        </Text>
                      );
                    }}
                  </Pressable>
                  <Pressable
                    style={styles.助けの押す範囲}
                    onPress={() =>
                      Alert.alert(
                        '通知',
                        // 使い方の一覧（src/usageList.js）と同じ説明に
                        '団体IDが分からなくても、登録メールアドレスとパスワードでログインできます。団体IDは、ログインしたあと、設定のいちばん上の「団体ID / 団体名」で見られます。\n\nそれでも入れないときは、登録メールアドレスを添えて運営者へご連絡ください。お調べしてお伝えします。\n\nkyudoteamscorenote.dev@gmail.com'
                      )
                    }
                  >
                    {function (state) {
                      return (
                        <Text style={[styles.helpLink, state.hovered && IS_WEB && { color: 色.金_明るい }]}>
                          団体IDを忘れた
                        </Text>
                      );
                    }}
                  </Pressable>
                  <Pressable onPress={() => 忘れた窓を置く('password')} style={styles.助けの押す範囲}>
                    {function (state) {
                      return (
                        <Text style={[styles.helpLink, state.hovered && IS_WEB && { color: 色.金_明るい }]}>
                          パスワードを忘れた
                        </Text>
                      );
                    }}
                  </Pressable>
                </View>
              )}
            </View>
          </View>
          {/* お試しモードの入口（登録せずに試す。12/6 深夜 本人。src/OtameshiGamen.js）。作る画面では出さない */}
          {画面の種類 === 'register' ? null : <お試しの入口 />}
          {/* 規約とプライバシーポリシーは、どの入り方でも下に置く。 */
          /* 新規作成のときしか出しておらず、個人で入る部員や、 */
          /* 登録の前に読みたい人には辿り着く道が無かった */}
          <View style={styles.法の帯}>
            <Pressable onPress={() => 法.開く(法.規約のURL)} style={styles.法の押す範囲}>
              <Text style={styles.法のリンク}>利用規約</Text>
            </Pressable>
            <Text style={styles.法の仕切り}>・</Text>
            <Pressable onPress={() => 法.開く(法.プライバシーのURL)} style={styles.法の押す範囲}>
              <Text style={styles.法のリンク}>プライバシーポリシー</Text>
            </Pressable>
          </View>
          {AppCheckを使うか() && (
            <Text style={styles.reCAPTCHAの断り}>
              {'このサイトは reCAPTCHA で保護されており、Google の'}
              <Text style={styles.法のリンク} onPress={() => 法.開く('https://policies.google.com/privacy')}>
                プライバシーポリシー
              </Text>
              {'と'}
              <Text style={styles.法のリンク} onPress={() => 法.開く('https://policies.google.com/terms')}>
                利用規約
              </Text>
              {'が適用されます。'}
            </Text>
          )}
          <View style={styles.footer}>
            {画面の種類 === 'register' ? (
              <Pressable
                style={styles.下のリンクの押す範囲}
                onPress={登録をやめる}
              >
                {function (state) {
                  return (
                    <Text
                      style={[
                        styles.footerLink,
                        state.hovered && IS_WEB && { textDecorationLine: 'underline' },
                      ]}
                    >
                      すでにアカウントをお持ちの方（ログイン）
                    </Text>
                  );
                }}
              </Pressable>
            ) : (
              <Pressable onPress={() => 画面の種類を置く('register')} style={styles.下のリンクの押す範囲}>
                {function (state) {
                  return (
                    <Text
                      style={[
                        styles.footerLink,
                        state.hovered && IS_WEB && { textDecorationLine: 'underline' },
                      ]}
                    >
                      団体アカウントを新規作成する
                    </Text>
                  );
                }}
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 色.夜 },
  // メールの確認の窓も、この画面の配色（夜の地＋金）で描く（テーマ変換の表の色は暗い地に沈む）
  確認の外: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  確認の箱: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: 色.夜,
    borderWidth: 1.5,
    borderColor: 色.金,
    borderRadius: 20,
    padding: 22,
  },
  確認の見出し: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 色.金_明るい,
    marginBottom: 10,
    textAlign: 'center',
  },
  確認の文: { fontSize: 14, color: 色.生成り, lineHeight: 21, marginBottom: 10 },
  確認の知らせ: { fontSize: 13, color: 色.金_明るい, lineHeight: 19, marginBottom: 6 },
  確認の副: { color: 色.金_明るい, fontSize: 15, textAlign: 'center', paddingVertical: 12 },
  確認の注: { fontSize: 12, color: 色.金_灰, lineHeight: 18, textAlign: 'center' },
  keyboardView: { flex: 1 },
  scrollContent: { flexGrow: 1, padding: 24, paddingTop: SAFE_TOP_PADDING || 24, justifyContent: 'center' },
  header: { alignItems: 'center', marginBottom: 32 },
  logoContainer: Object.assign(
    {
      width: 80,
      height: 80,
      backgroundColor: 'rgba(255,255,255,0.05)',
      borderRadius: 20,
      borderWidth: 1.5,
      borderColor: 'rgba(184,150,90,0.3)',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 16,
    },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 10,
      elevation: 5,
    })
  ),
  title: { fontSize: 24, fontWeight: 'bold', color: 色.白, marginBottom: 8 },
  subtitle: { fontSize: 16, color: 色.金 },
  card: Object.assign(
    {
      backgroundColor: 'rgba(255,255,255,0.04)',
      borderWidth: 1.5,
      borderColor: 'rgba(184,150,90,0.2)',
      borderRadius: 24,
      padding: 24,
    },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.3,
      shadowRadius: 20,
      elevation: 10,
    })
  ),
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 24,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  activeTab: Object.assign(
    { backgroundColor: 色.金 },
    getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.2,
      shadowRadius: 2,
      elevation: 2,
    })
  ),
  tabText: { fontSize: 14, color: 'rgba(255,255,255,0.5)', fontWeight: 'bold' },
  activeTabText: { color: 色.夜 },
  form: { gap: 20 },
  inputGroup: { gap: 8 },
  label: { fontSize: 14, color: 色.金_明るい, fontWeight: 'bold', marginLeft: 4 },
  種類の注: { fontSize: 12, color: 'rgba(255,255,255,0.5)', marginLeft: 4 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  inputIcon: { marginRight: 8 },
  // minWidth … 無いと、幅の狭いスマホ（320）で欄が縮まず、パスワードの目の印が枠の外に出る
  input: { flex: 1, minWidth: 0, height: 48, fontSize: 16, color: 色.白 },
  // 確認の箱（夜の地）の中の入力欄。この画面の配色から選ぶ（test/loginTheme.test.js）
  決め直しの欄: {
    height: 48,
    fontSize: 16,
    color: 色.生成り,
    borderWidth: 1,
    borderColor: 色.金_灰,
    borderRadius: 8,
    paddingHorizontal: 12,
    marginVertical: 8,
  },
  submitBtn: {
    backgroundColor: 色.金,
    height: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  disabledBtn: { backgroundColor: 'rgba(184,150,90,0.25)' },
  submitBtnText: { color: 色.夜, fontSize: 17, fontWeight: 'bold' },
  // Google で作る道。作るときだけ使う
  区切りの行: { flexDirection: 'row', alignItems: 'center', marginTop: 18, marginBottom: 12 },
  区切りの線: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.18)' },
  区切りの字: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginHorizontal: 10 },
  Googleのボタン: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 色.白,
    borderRadius: 10,
    paddingVertical: 13,
    gap: 10,
  },
  // 字は濃い墨。本家の青 #4285F4 は白地で比 3.56 しかなく、字には薄い（青は絵 GoogleLogo だけ）。
  // 白いボタンの上の字の濃さは、検査 loginTheme が見ている
  Googleの字: { fontSize: 16, fontWeight: '600', color: 色.墨_1F },
  Googleの添え: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 8, lineHeight: 16 },
  footer: { alignItems: 'center', marginTop: 24 },
  // 字だけのリンクの押す範囲（12/4 QA：高さ 18〜23px しか無かった）。余白を足して同じだけ負の余白で戻す（並びも見た目もそのまま）。
  // 上下は隣のリンクとの間の半分まで（忘れたの 3 つは間 12px、規約の下の断り書きとは 8px）
  下のリンクの押す範囲: {
    paddingVertical: 10,
    marginVertical: -10,
    paddingHorizontal: 12,
    marginHorizontal: -12,
  },
  法の押す範囲: { paddingVertical: 7, marginVertical: -7, paddingHorizontal: 8, marginHorizontal: -8 },
  助けの押す範囲: { paddingVertical: 6, marginVertical: -6, paddingHorizontal: 12, marginHorizontal: -12 },
  法の帯: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 20 },
  // 目立たせないが、探して見つからないほど薄くはしない。
  // 地 #030508 に対して #a09880 は比 6.0 ある
  法のリンク: { color: 色.金_灰, fontSize: 12, textDecorationLine: 'underline' },
  法の仕切り: { color: 色.金_灰, fontSize: 12, marginHorizontal: 8 },
  reCAPTCHAの断り: {
    color: 色.金_灰,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 8,
    marginHorizontal: 16,
  },
  入力の注意: { color: 色.赤_淡い, fontSize: 12, marginTop: 6, marginLeft: 2 },
  入力の誤りの枠: { borderColor: 色.赤_淡い },
  footerLink: { color: 色.金_明るい, fontSize: 15, fontWeight: '600' },
  // 登録時の同意の欄
  同意の枠: { marginTop: 4, marginBottom: 12, gap: 10 },
  同意の行: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  // この画面は独自の暗い配色（#030508 + 金 #E5C184/#B8965A）で、テーマ変換の
  // 対象外という前提で組まれている。変換表に載っている色（#3C3C43 や #007AFF など）
  // を使うと、明るいテーマのときに変換されず、暗い背景に沈んで読めなくなる
  同意の印: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: 色.金_灰,
    textAlign: 'center',
    lineHeight: 20,
    fontSize: 15,
    color: 'transparent',
    overflow: 'hidden',
  },
  同意の印つき: { backgroundColor: 色.金, borderColor: 色.金, color: 色.夜 },
  // 押す前に読んでもらう文なので、補助の #a09880 より明るくする
  同意の字: { flex: 1, fontSize: 13, color: 色.生成り, lineHeight: 20 },
  同意のリンク: { color: 色.金_明るい, textDecorationLine: 'underline' },
  helpLinks: { marginTop: 20, gap: 12, alignItems: 'center' },
  helpLink: { color: 色.金_灰, fontSize: 13, textDecorationLine: 'underline' },
  cancelLink: { color: 色.赤_暗所, fontSize: 14, textAlign: 'center', marginTop: 16 },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.LoginScreen = LoginScreen;
