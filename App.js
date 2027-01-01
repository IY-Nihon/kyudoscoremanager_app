// お試しモードの切り替え。ほかの部品が端末の控えを読む前に付け替えるので、いちばん上で読む（src/otameshi.js）
import { お試し中 } from './src/otameshi';
import { お試しの部 } from './src/kumo';
import { お試しの帯 } from './src/OtameshiGamen';
import React, { useState, useEffect, useRef } from 'react';
// react-native の部品は src/rn.js から取る（StyleSheet はダークモードの変換を通したもの）
import { View, Platform, AppState, StyleSheet } from './src/rn';
import { useScoreStore } from './src/useScoreStore';
import { MainNavigator } from './src/MainNavigator';
import { LoginScreen } from './src/LoginScreen';
import { MailKakuninScreen } from './src/MailKakuninScreen';
import { MailLinkScreen } from './src/MailLinkScreen';
import { メールのリンクを読む, 登録の続きの住所 } from './src/touroku';
import { ライブの期限の帯 } from './src/LiveExtend';
import { LoadingScreen } from './src/LoadingScreen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ErrorBoundary } from './src/ErrorBoundary';
import { OfflineIndicator } from './src/OfflineIndicator';
import { WhatsNewModal } from './src/WhatsNewModal';
import { アプリの窓, 出す } from './src/AppDialog';
import { getShadowStyle } from './src/shadowStyle';
import { initTheme, useThemeMode } from './src/theme';
import { auth, rtdb } from './src/db';
import { FirebaseAuth, RTDB } from './src/kumo';
import { 色 } from './src/iro';
import { 見張りを始める, 溜まりを流す, 行動を残す } from './src/errorReporter';
import { 来客の窓 } from './src/LiveShareModal';
import { 招待の窓 } from './src/InviteModal';
import { 入り直しの窓 } from './src/ReloginModal';
import { URLから招待を取る, 招待のつもりか } from './src/memberInvite';
import { UpdateBar } from './src/UpdateBar';
import { お知らせの帯 } from './src/ShiraseObi';
import { URLから荷を取る } from './src/liveShare';
import { 見張りを作る } from './src/backgroundSaver';
import { 見張りを始める as 回数の見張りを始める } from './src/kaisu';
import { アイコンの字体を読んでおく } from './src/iconFont';
// 部員の認証方式の版（上げると、古い方式でログイン中の部員は次に開いたときにログアウトされる）
import { 部員のログインの版 } from './src/groupLogin';

const IS_WEB = Platform.OS === 'web';
// 起動したときの住所（router が書き換える前）。団体の登録のリンク（src/touroku.js）で開いたかを見る
const 起動時の住所 = typeof window !== 'undefined' && window.location ? String(window.location.href || '') : '';
// メールのリンクを押して来た（src/MailLinkScreen.js）。団体の登録のリンクは、続きが登録の画面なので戻り先へ移す
let 登録を見る住所 = 起動時の住所;
const 起動時のメールのリンク = (() => {
  const 読んだ = メールのリンクを読む(起動時の住所);
  if (!読んだ) return null;
  const 続き = 登録の続きの住所(読んだ, typeof window !== 'undefined' && window.location ? window.location.origin : '');
  if (続き) {
    try {
      window.history.replaceState(window.history.state, '', 続き);
      登録を見る住所 = 続き;
    } catch {
      /* 移せなくても登録の画面は Firebase の判定で開く */
    }
    return null;
  }
  return 読んだ.種類 === 'signIn' ? null : 読んだ;
})();

// 共有リンクの荷を、タブ限りで控えておく鍵。
// URL から消したあとも、再読み込みで入り直せるようにするために持つ。
// タブを閉じれば消えるので、次に端末を使う人には残らない。
const 共有の荷の鍵 = 'kyudo.共有の荷';
// 招待リンクの控え（タブ限り）。router が URL を /record へ書き換えてハッシュを落とすので、
// 読んだらここへ移す（共有リンクと同じ）
const 招待の鍵 = 'kyudo.招待';

// 保存済みのテーマと OS 配色の追従を、最初の描画前に開始しておく
initTheme();

export default function App() {
  // テーマが変わったらアプリ全体を再描画させる（色の変換は描画時に走る）
  const { theme } = useThemeMode();
  const isHydrated = useScoreStore((e) => e.isHydrated);
  const activeGroupId = useScoreStore((e) => e.activeGroupId);
  const [メールのリンク, メールのリンクを置く] = useState(起動時のメールのリンク);
  const メールのリンクを閉じる = () => {
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      /* 住所が残っても、閉じたあとは読まない */
    }
    メールのリンクを置く(null);
  };
  // お試しの間は、架空の部に団体の口座で入っている形にする（src/otameshi.js・src/otameshiNoKumo.js）
  useEffect(() => {
    if (!isHydrated || !お試し中() || activeGroupId || !お試しの部) return;
    const 部 = お試しの部;
    useScoreStore.getState().setAuth(部.鍵, 'group', null, 'otameshi@example.invalid', 部.公開ID, 部.名前);
  }, [isHydrated, activeGroupId]);
  // 共有リンクだけで来ている人。団体に入っていなくても記録画面を出す
  const 共有の来客 = useScoreStore((e) => e.共有の来客);
  // 登録メールアドレスの確認（src/mailKakunin.js）。済むまでアプリの画面を出さず、雲からも読まない
  const メールの確認 = useScoreStore((e) => e.メールの確認);
  // URL に載っていた共有の荷。窓を出して、合言葉があれば聞く
  const [共有の荷, 共有の荷を置く] = useState(null);
  // 招待リンクで開かれたときの { 団体, 合言葉 }（src/memberInvite.js）
  const [招待, 招待を置く] = useState(null);

  // アイコンの字体は画面より先に読んでおく（web で読めないと Icon ごとに約束が投げっぱなしになる。src/iconFont.js）
  useEffect(() => {
    if (Platform.OS === 'web') アイコンの字体を読んでおく();
  }, []);

  // 裏に回っているあいだは、Realtime Database との線を休ませる。
  //
  // 無料枠の同時接続は100で、数えているのは「接続」であって見張りではない。
  // 見張りを外しても線は残るので、減らすには線そのものを切る（src/backgroundSaver.js）。
  // 切っているあいだの書き込みは Realtime Database が溜めて、つなぎ直したときに送る
  useEffect(() => {
    if (!rtdb) return;
    const 見張り = 見張りを作る({
      切る: () => RTDB.goOffline(rtdb),
      つなぐ: () => RTDB.goOnline(rtdb),
    });
    // web は画面が見えているか、端末はアプリが前面か
    let 外す = () => {};
    if (typeof document !== 'undefined' && document.addEventListener) {
      const 変わった = () =>
        document.visibilityState === 'hidden' ? 見張り.裏に回った() : 見張り.表に戻った();
      document.addEventListener('visibilitychange', 変わった);
      外す = () => document.removeEventListener('visibilitychange', 変わった);
    } else {
      const 手 = AppState.addEventListener('change', (状態) =>
        状態 === 'active' ? 見張り.表に戻った() : 見張り.裏に回った()
      );
      外す = () => 手 && 手.remove && 手.remove();
    }
    return () => {
      外す();
      見張り.片付ける();
    };
  }, []);

  // どの画面が使われているかを、回数だけ数えて送る（src/kaisu.js）
  useEffect(() => 回数の見張りを始める(), []);

  // 招待リンクで開かれたかを、起動のときに一度だけ見る。合言葉は「#」の後ろにあるので、
  // サーバーの記録や Referer には流れない。読んだら URL から消し、タブの控えへ移す
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.location) return;
      const URLの招待 = URLから招待を取る(String(window.location.href || ''));
      if (URLの招待) {
        try {
          window.sessionStorage.setItem(招待の鍵, JSON.stringify(URLの招待));
        } catch {
          // 控えられなくても、この画面のあいだは持っている
        }
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // 消せなくても、読めているので先へ進む
        }
        招待を置く(URLの招待);
        return;
      }
      let 控え = null;
      try {
        控え = JSON.parse(window.sessionStorage.getItem(招待の鍵) || 'null');
      } catch {
        // 読めなければ、招待リンクでは来ていない扱いにする
      }
      if (控え && 控え.団体 && 控え.合言葉) 招待を置く(控え);
      else if (招待のつもりか(String(window.location.href || ''))) {
        // 途中で切れたリンク。黙ってふつうの画面を出していた（2027-01-02）。住所に残すと、読み込み直すたびに出る
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        require('./src/rn').Alert.alert(
          '招待リンクを読めませんでした',
          'リンクが途中で切れているようです。団体の担当者に、もう一度リンクを送ってもらってください。'
        );
      }
    } catch (e) {
      console.warn('[App] 招待リンクを読めませんでした', e);
    }
  }, []);
  const 招待を閉じる = () => {
    try {
      window.sessionStorage.removeItem(招待の鍵);
    } catch {
      // 消せなくても、窓は閉じる
    }
    招待を置く(null);
  };

  // 共有リンクで開かれたかを、起動のときに一度だけ見る。
  //
  // 荷は「#」の後ろにあるので、配り元の記録（サーバーのログや Referer）には
  // 流れない。
  //
  // 読めたらタブ限りの控えへ移す。router は起動のときに URL を /record へ
  // 書き換えてハッシュを落とすので、控えが無いと**再読み込みで来客が
  // 締め出される**（共有で入った状態は端末に残していない）。実際、控えを
  // 止めて焼き直すと e2e の再読み込みの件が落ちる。
  // 控えはタブを閉じれば消えるので、次に端末を使う人には残らない。
  //
  // URL からも消す。router も結果として落とすので見た目は変わらないが、
  // 読んだ直後に自分で消しておけば、router の振る舞いに頼らずに済む。
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.location) return;
      const URLの荷 = URLから荷を取る(String(window.location.href || ''));
      if (URLの荷) {
        try {
          window.sessionStorage.setItem(共有の荷の鍵, URLの荷);
        } catch {
          // 控えられなくても、この画面のあいだは荷を持っている
        }
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
          // 消せなくても、荷は読めているので先へ進む
        }
        共有の荷を置く(URLの荷);
        return;
      }
      // 再読み込み。URL には無いが、タブの控えに残っている
      let 控え = null;
      try {
        控え = window.sessionStorage.getItem(共有の荷の鍵);
      } catch {
        // 読めなければ、共有リンクでは来ていない扱いにする
      }
      if (控え) 共有の荷を置く(控え);
    } catch (e) {
      console.warn('[App] 共有リンクを読めませんでした', e);
    }
  }, []);
  const activeRole = useScoreStore((e) => e.activeRole);
  const memberAuthVersion = useScoreStore((e) => e.memberAuthVersion);
  const setAuth = useScoreStore((e) => e.setAuth);
  const 同意の確認が要る = useScoreStore((e) => e.同意の確認が要る);
  const startPeriodicSync = useScoreStore((e) => e.startPeriodicSync);
  // 起動のときの取り込み。前回から 7 日以内なら差分だけ、それ以外は全件（useScoreStore の 起動時に取り込む）
  const 起動時に取り込む = useScoreStore((e) => e.起動時に取り込む);
  const setupNetworkListener = useScoreStore((e) => e.setupNetworkListener);
  const [hasMounted, setHasMounted] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  // 端末のログインの口座（uid）。入り直して口座が戻った・替わったら、メールの確認を見直す（下の効果）
  const [口座, 口座を置く] = useState(null);

  useEffect(() => {
    setHasMounted(true);
    const cleanup = setupNetworkListener();
    // 画面の外で起きた不具合も拾う。捕まえ損ねると誰にも届かない
    const 見張りをやめる = 見張りを始める();
    行動を残す('アプリを開く');
    // 前回、電波が無くて送れなかったぶんを出し直す
    溜まりを流す();
    return () => {
      cleanup();
      見張りをやめる();
    };
  }, []);

  // ログイン情報は端末に保存されており起動直後に復元されるが、Firebase Auth の
  // セッション復元は非同期で、こちらの方が遅い。待たずにクラウドへ問い合わせると
  // 未認証のまま送られて拒否される。最初の認証状態が確定してから読み書きを始める。
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = FirebaseAuth.onAuthStateChanged(auth, (使う人) => {
      setAuthReady(true);
      口座を置く(使う人 ? 使う人.uid : null);
      // ログインする前に起きた不具合は、決まりの上で送れない（未ログインを弾く）。
      // 入れたところで出し直さないと、ログイン画面での不具合が永久に届かない
      if (使う人) 溜まりを流す();
    });
    return () => unsub();
  }, []);

  // 団体で入っているのに、端末の Firebase のログインが無い（接続の設定が変わった・消えた）。
  // そのままだと雲への読み書きが全部断られ、記録が届かない。開いたらすぐログインし直しの窓を出す。
  // ログアウトはさせない（送れていない記録が消える。2026-10-17 に部内戦 27 人分が消えた）
  useEffect(() => {
    if (!isHydrated || !authReady || !activeGroupId || 共有の来客 || !auth) return;
    if (!auth.currentUser) useScoreStore.setState({ 入り直しが要る: true });
  }, [isHydrated, authReady, activeGroupId, 共有の来客]);
  // 団体の登録のリンクを、別の団体でログインしたままのブラウザで開いた。黙って何も起きないと分からないので知らせる。
  // ログアウトはここではさせない（送れていない記録が消える）。リンクは使っていないので、ログアウトしてから押し直せる。
  // 見るのは開いたとき（端末の控えを読み終えたとき。団体ID はその前に戻っている）の 1 度だけ。前はあとで入ったときにも
  // 見ていて、リンクで開いた画面で団体を作って（または「もう団体があります」から）そのまま入ると、使ったリンクを
  // 「別の団体でログインしたまま開いた」と取り違えて出していた（12/13 に検証環境で手で確かめて見つけた。12/10 から）
  const 登録のリンクを見た = useRef(false);
  useEffect(() => {
    if (!isHydrated || 登録のリンクを見た.current) return;
    登録のリンクを見た.current = true;
    if (!activeGroupId || お試し中()) return;
    const 読んだ = require('./src/touroku').リンクを読む(登録を見る住所);
    if (!読んだ || !読んだ.リンクのログインか) return;
    出す(
      '団体の登録のリンクです',
      'このブラウザは別の団体でログインしています。設定からログアウトしてから、もう一度メールのリンクを押してください。メールのリンクはまだ使えます。'
    );
  }, [isHydrated, activeGroupId]);

  // 入っている団体が消えた（持ち主が削除した・運営が消した。2026-11-03 本人）・運営がログインを止めた（2026-12-24）ら、
  // ログイン画面に戻す。戻さないと、ログインし直しの窓（赤い帯とパスワード）が出続け、入り直す先も無い。
  // 送れていない記録は setAuth(null) が控えへ移し、また入れたときに送る。この端末で削除・ログアウトしているあいだ
  // （出ている途中）は見ない（自分で消した団体を「見つかりません」と言わない）。
  // 見張りそのものが断られていた（App Check の印が無いあいだに開いた）ときのために、雲に断られたら付け直す
  const 雲に断られた = useScoreStore((e) => e.入り直しが要る || e.syncStatus === '同期エラー');
  useEffect(() => {
    if (!isHydrated || !authReady || !activeGroupId || 共有の来客) return undefined;
    let 戻した = false;
    return require('./src/mailKakunin').団体の帳面を見張る(
      require('./src/db').雲の道具(),
      useScoreStore.getState().publicGroupId || activeGroupId,
      async (わけ) => {
        if (戻した || useScoreStore.getState().出ている途中) return;
        戻した = true;
        await FirebaseAuth.signOut(auth).catch(() => {});
        useScoreStore.getState().setAuth(null, null, null, null);
        const [題, 文] =
          わけ === '止めている'
            ? [
                'ログインが止められました',
                `${require('./src/groupLogin').止められている文}。\n送れていない記録があるときは、この端末に残っています。`,
              ]
            : [
                '団体が見つかりません',
                '団体が見つからなかったため、ログイン画面に戻りました。\n新しく使うときは、団体アカウントを作り直してください。',
              ];
        // 少し待ってから出す（先に開いていた入り直しの窓が閉じるとき、戻るの履歴を 1 つ戻す。src/backToClose.js）。
        // 2 行にして、自動で消える帯でなく、押して閉じる窓で出す（src/dialogRules.js の 窓で止めるか）
        setTimeout(() => 出す(題, 文, [{ text: 'OK' }]), 800);
      }
    );
  }, [isHydrated, authReady, activeGroupId, 共有の来客, 雲に断られた]);

  // 登録メールアドレスの確認（2026-11-03 本人：確認が済むまで団体は何もできない）。
  // 持ち主はログインのメールが確認済みか、部員は団体の帳面の verified を見る。止めるのは決まりで、ここは画面を替えるだけ
  // 見直すのは、開いたとき・入り直して口座が戻ったとき（口座）。今ある団体の猶予（11/10 まで）は終わり、日付で見直す道は 12/4 に外した
  useEffect(() => {
    if (!isHydrated || !authReady || !activeGroupId || 共有の来客) return undefined;
    let 外した = false;
    const 置く = (様子, 入れた = false) => {
      if (外した) return;
      const { メールの確認: 前, ほかのタブで出た } = useScoreStore.getState();
      useScoreStore.setState({
        メールの確認: 様子,
        // 確認の画面のあいだに決まりに断られて立った「入り直しが要る」を、確認が済んだら下ろす。
        // 残すと、確認を済ませた直後に「ログインの有効期限が切れました」が出た
        // 聞いているあいだにほかのタブでログアウトして出た窓は、下ろさない（2027-01-01）
        ...(様子 === '済み' &&
        !ほかのタブで出た &&
        (入れた || 前 === '持ち主がまだ' || 前 === '団体がまだ')
          ? { 入り直しが要る: false, 入り直しをあとに: false, 再ログインの案内: null }
          : {}),
      });
    };
    (async () => {
      const 確 = require('./src/mailKakunin');
      const 道具 = require('./src/db').雲の道具();
      if (activeRole === 'group') {
        if (!auth) return;
        // ほかの端末でリンクを押したかもしれないので、確認が済んでいなければ読み直してから見る（電波が無ければ前のまま）
        const 人 = auth.currentUser;
        const { 入った回 } = require('./src/storeShared');
        const 始めた回 = 入った回();
        const { 様子, 確かめた } = await 確.持ち主の確認の様子(auth);
        useScoreStore.getState().遅れて戻った証を外す(人);
        // 聞いているあいだに入り直していたら、前の証の答えで窓を出さない（2027-01-02）
        if (外した || (様子 === '入り直し' && 始めた回 !== 入った回())) return;
        if (様子 === '入り直し') {
          // ログインが外れている（ほかの端末でパスワードを直したなど）。確認の画面ではなく入り直しの窓を出す。
          // 様子は分からないに戻す（確認の画面のままだと入り直しの窓が出ない）。入り直したら口座が戻ってまた見る
          useScoreStore.setState({
            メールの確認: null,
            入り直しが要る: !useScoreStore.getState().入り直しをあとに,
          });
          return;
        }
        // 確認が済むまでは確認の画面だけ
        if (様子 === '済み') 確.帳面に確認済みを書く(道具, activeGroupId).catch(() => {});
        return 置く(様子, 確かめた);
      }
      if (activeRole === 'member') {
        // 読めないとき（null）は止めない（雲の側で決まりが止める）
        const 済み = await 確.団体の確認は済んだか(道具, activeGroupId);
        return 置く(済み === false ? '団体がまだ' : '済み');
      }
      置く('済み');
    })();
    return () => {
      外した = true;
    };
  }, [isHydrated, authReady, activeGroupId, activeRole, 共有の来客, 口座]);

  // 部員の認証方式を変更したため、古い方式でログイン中の端末は一度だけ入り直してもらう。
  // 端末に個人IDを保存していない＝所属を証明できないため、そのままでは全ての
  // 読み書きが拒否される。黙って失敗させず、明示的にログイン画面へ戻す。
  useEffect(() => {
    if (!isHydrated) return;
    if (activeRole === 'member' && memberAuthVersion !== 部員のログインの版) {
      console.log('[App] 部員の認証方式が更新されたため再ログインを求めます');
      setAuth(null, null, null, null);
      const msg = 'セキュリティ強化のため、お手数ですが個人IDで再度ログインしてください。';
      出す('再ログインのお願い', msg);
    }
  }, [isHydrated]);

  // 規約とプライバシーポリシーを改定したときだけ出る。
  // 練習の最中に出ることもあるので、「あとで」を必ず添える。
  // 「あとで」を選んだときは記録を残さないため、次の起動でまた出る
  useEffect(() => {
    if (!同意の確認が要る) return;
    const 法 = require('./src/legalDocs');
    const 窓を出す = () => {
      出す(
        '利用規約とプライバシーポリシーの改定',
        '内容が変わりました。お手数ですが、ご確認のうえ同意をお願いします。',
        [
          // 読みに行くと窓は閉じるので、戻ってこられるようもう一度出す
          {
            text: '利用規約を読む',
            onPress: () => {
              法.開く(法.規約のURL);
              setTimeout(窓を出す, 500);
            },
          },
          {
            text: 'プライバシーポリシーを読む',
            onPress: () => {
              法.開く(法.プライバシーのURL);
              setTimeout(窓を出す, 500);
            },
          },
          { text: '同意する', onPress: () => useScoreStore.getState().同意を記録する() },
          { text: 'あとで', style: 'cancel', onPress: () => useScoreStore.getState().同意をあとにする() },
        ]
      );
    };
    窓を出す();
  }, [同意の確認が要る]);

  useEffect(() => {
    if (isHydrated && activeGroupId && authReady && (メールの確認 === '済み' || 共有の来客)) {
      console.log('[App] Initializing data for group:', activeGroupId);
      // ライブを置く枝の合言葉。団体IDそのままだと総当たりで覗かれるので、
      // 推測できない名前を使う。入った時点で取っておかないと、ライブを
      // 始める瞬間に取りにいくことになり、間に合わないことがある。
      //
      // 下の取り込みとは別に呼ぶ。同じ try に入れると、雲からの取り込みが
      // 遅れたり失敗したりしただけでライブが使えなくなる
      useScoreStore.getState().ライブの合言葉を用意する();
      (async () => {
        try {
          await 起動時に取り込む();
          startPeriodicSync();
          // 同意の記録を確かめる。記録が無ければ静かに補い、
          // 版が古ければ取り直しの窓を出す（下の効果で拾う）
          useScoreStore.getState().同意を確かめる();
        } catch (e) {
          console.error('[App] Initial data fetch error:', e);
        }
      })();
    } else {
      console.log('[App] Waiting for:', { isHydrated, activeGroupId });
    }
  }, [isHydrated, activeGroupId, authReady, メールの確認, 共有の来客]);

  if (!hasMounted || !isHydrated) {
    return <LoadingScreen />;
  }

  const isDarkTheme = theme === 'dark';
  // styles 側の色は StyleSheet（src/rn.js）が変換するため、ここでは上書きしない
  // （上書きするとダーク色がもう一度変換されて元に戻ってしまう）。
  // 下の <style> は生のCSSで props を通らないため、変換対象外＝直接指定でよい。
  const rootBg = isDarkTheme ? 色.暗所_地 : 色.地;
  const scrollTrack = isDarkTheme ? 色.暗所_面 : 色.地;
  const scrollThumb = isDarkTheme ? 色.暗所_つまみ : 色.灰_薄い;

  return (
    <View style={styles.appContainer}>
      {IS_WEB && (
        <style
          dangerouslySetInnerHTML={{
            __html: `
          html, body { background: ${rootBg}; }
          ::-webkit-scrollbar { width: 8px; height: 8px; }
          ::-webkit-scrollbar-track { background: ${scrollTrack}; }
          ::-webkit-scrollbar-thumb { background: ${scrollThumb}; border-radius: 4px; }
          ::-webkit-scrollbar-thumb:hover { background: #8E8E93; }
          * { scrollbar-width: thin; scrollbar-color: ${scrollThumb} ${scrollTrack}; }
        `,
          }}
        />
      )}
      <View style={styles.responsiveWrapper}>
        <SafeAreaProvider style={{ flex: 1, width: '100%', height: '100%' }}>
          <ErrorBoundary>
            <StatusBar style={isDarkTheme ? 'light' : 'dark'} />
            {/* 新しい版が出たことの知らせ。開いたままのタブは、読み込み直す
                まで古い束のまま動く。ライブの置き場所が変わる回では、古い
                ままの端末が別の枝を見て「相手の○×が出ない」形になる。
                ログインの前後どちらでも出す（気づけないのは同じく困る） */}
            <UpdateBar />
            {/* 運営からの急ぎの知らせ（障害など。src/shirase.js）。ログインの前にも出す */}
            <お知らせの帯 />
            {メールのリンク ? (
              <MailLinkScreen リンク={メールのリンク} 閉じる={メールのリンクを閉じる} />
            ) : activeGroupId &&
            !共有の来客 &&
            (メールの確認 === '持ち主がまだ' || メールの確認 === '団体がまだ') ? (
              <MailKakuninScreen 様子={メールの確認} />
            ) : activeGroupId || 共有の来客 ? (
              // 色の変換は「描画時」に行うため、テーマを変えたら配下を再マウントして
              // 全画面を描画し直す。React Navigation の画面はメモ化されており、
              // key を変えないと再描画されず配色が古いままになる。
              // 記録データは zustand ストア側にあるため再マウントしても失われない。
              <React.Fragment key={theme}>
                {/* 画面（と AI のボタン・案内）は下の帯より上に収める。前は AI のボタンがアプリ全体の下に付き、
                    下の帯（メールの確認・4 桁の個人ID）に隠れて押せなかった（2026-11-08） */}
                {/* お試しの間だけ、いちばん上に帯（src/OtameshiGamen.js） */}
                <お試しの帯 部の名前={お試しの部 ? お試しの部.名前 : ''} />
                <View style={styles.画面の場所}>
                  <MainNavigator />
                </View>
                {/* 下の帯：ライブのリンクの期限の帯（残り 30 分。src/LiveExtend.js）。メールの確認の猶予の帯は猶予が終わったので
                    12/4 に、4 桁の個人ID の帯は本番の 4 桁を全部 6 字に替えたので 12/6 に外した */}
                {共有の来客 ? null : <ライブの期限の帯 />}
                <OfflineIndicator />
                <WhatsNewModal />
              </React.Fragment>
            ) : (
              <LoginScreen />
            )}
            {/* ログインが外れたときの、ログインし直しの窓（ログアウトさせない） */}
            {activeGroupId &&
            !共有の来客 &&
            メールの確認 !== '持ち主がまだ' &&
            メールの確認 !== '団体がまだ' ? (
              <入り直しの窓 />
            ) : null}
            {/* 招待リンクで来た人を迎える窓 */}
            {招待 ? <招待の窓 招待={招待} onClose={招待を閉じる} /> : null}
            {/* 共有リンクで来た人を迎える窓。団体に入る前に出す */}
            {共有の荷 && !共有の来客 ? (
              <来客の窓
                荷={共有の荷}
                onClose={(結果) => {
                  共有の荷を置く(null);
                  // 入らずに閉じたら、タブの控えも消す。残すと、読み込み直すたびに同じ窓がまた出た
                  if (!(結果 && 結果.入った)) {
                    try {
                      window.sessionStorage.removeItem(共有の荷の鍵);
                    } catch {
                      // 消せなくても窓は閉じる
                    }
                  }
                }}
              />
            ) : null}
            {/* 確認とお知らせの窓。ログインの前の画面でも使うので、
                入った後・入る前のどちらにも入らない外側に1つだけ置く。
                2つ置くと後に描かれた方が受け口を奪うので、必ず1つ。 */}
            <アプリの窓 />
          </ErrorBoundary>
        </SafeAreaProvider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  画面の場所: { flex: 1 },
  appContainer: {
    flex: 1,
    backgroundColor: 色.地,
    alignItems: 'center',
    justifyContent: 'center',
  },
  responsiveWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: IS_WEB ? 1000 : undefined,
    backgroundColor: 色.白,
    ...getShadowStyle({
      shadowColor: 色.黒,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: IS_WEB ? 0.1 : 0,
      shadowRadius: 12,
      elevation: 5,
    }),
  },
});
