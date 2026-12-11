/**
 * App Check の用意（web）。
 *
 * Firestore・Realtime Database・認証へのアクセスが、このアプリから来たものかを
 * reCAPTCHA（Enterprise の方式。スコアで判定する）で確かめる。プライバシーポリシー第16条第3項が安全管理措置として
 * 挙げている「Firebase App Check による不正なアクセスの防止」の中身
 * （2026-09-24 まではログを出すだけの空の関数で、記載と実態が食い違っていた）。
 *
 * ■ 鍵
 * reCAPTCHA のサイトキーを EXPO_PUBLIC_RECAPTCHA_SITE_KEY（.env）に置く。公開の鍵なので束に入ってよい。
 * 鍵は Google Cloud の本番のプロジェクト（kyudoteamscorenote）に作ってあり、Firebase コンソールの
 * App Check には reCAPTCHA Enterprise として登録した（2026-09-24。reCAPTCHA v3 の方式は
 * コンソールで「非推奨」と出る。Enterprise はシークレットキーが要らない）。月 10,000 件まで料金なし。
 * サイトキーが無い版（検証環境の束など）では何もしない。
 *
 * ■ 手元（localhost・127.0.0.1）
 * reCAPTCHA は登録したドメインでしか通らないので、手元では debug の印を使う。
 * EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN があればそれを、無ければ SDK が作って console に出す
 * （出た印を Firebase コンソールの App Check →「デバッグ トークンを管理」に登録する）。
 *
 * ■ 強制（enforce）
 * 強制はコンソールで入れる。本番の Firestore・Realtime Database と中継は 2026-11-13 から強制している
 *（notes/決めたこと.md の 11/13。その時点で認証はまだ）。強制しているところでは、印が無い・取れないアクセスは
 * 断られる。印が一時的に取れないときの扱いは src/storeShared.js の 入り直しを頼む。
 */
'use strict';

/**
 * 書き出しの時に焼き込まれる値。Expo は process.env.EXPO_PUBLIC_… と**そのまま書いた所だけ**を
 * 値に置き換える（process.env を変数に入れて読むと、web では空になる）
 */
const 焼き込み = () => ({
  EXPO_PUBLIC_RECAPTCHA_SITE_KEY: process.env.EXPO_PUBLIC_RECAPTCHA_SITE_KEY,
  EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN: process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN,
});

/** 手元の開発かテストの端末か（reCAPTCHA が通らない） */
const 手元か = (場所) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(String((場所 && 場所.hostname) || ''));

/**
 * reCAPTCHA の小さな札（右下に出る）を隠す。記録画面の「終了・保存」に重なるため。
 * 隠すときは、Google の決まりにしたがって「reCAPTCHA で守られている」旨を画面に書く
 * （ログイン画面の下。src/LoginScreen.js の reCAPTCHA の断り）
 */
function 札を隠す(文書) {
  if (!文書 || !文書.head || 文書.getElementById('recaptcha-badge-hidden')) return;
  const 型 = 文書.createElement('style');
  型.id = 'recaptcha-badge-hidden';
  型.textContent = '.grecaptcha-badge{visibility:hidden !important;}';
  文書.head.appendChild(型);
}

/**
 * 印が取れなかったら、不具合の便りで 1 起動に 1 回だけ知らせる。
 *
 * 2026-10-23 にコンソールで見ると、Firestore への呼び出しの 5% が「無効な印」だった。
 * 黙って失敗するので、どの端末で何が起きているか分からない。強制する前にそこを知る。
 * 手元（debug の印）は数えない。
 */
/**
 * 印が取れていないか（最後に取りに行って失敗したまま）。App Check を強制すると、印の無い呼び出しは決まりと同じ
 * permission-denied で断られる。そのとき「ログインし直して」と出すと、入り直しても直らない（H3。src/ReloginModal.js）
 */
let 印の失敗の時刻 = 0;
const 印が取れていないか = () => 印の失敗の時刻 > 0;
/** 最後に印の取り直しが失敗した時刻（取れても消さない。0 は失敗したことが無い） */
let 最後に失敗した時刻 = 0;
const 最後に印が取れなかった時刻 = () => 最後に失敗した時刻;
/** 印が戻るのを待っている手（次に取れたら一度ずつ呼ぶ） */
const 戻りを待つ手 = [];
/**
 * 印の取り直しが次に成功したら、一度だけ手を呼ぶ（印が取れていない間に断られた同期を、戻ったら黙って取り直す。
 * src/storeShared.js の 入り直しを頼む。11/20 本人「黙って取り直す」）。待つのをやめる手を返す
 */
function 印が戻ったら(手) {
  戻りを待つ手.push(手);
  return () => {
    const 位置 = 戻りを待つ手.indexOf(手);
    if (位置 >= 0) 戻りを待つ手.splice(位置, 1);
  };
}
/** 印が取れた／取れなかった（onTokenChanged の 2 つの手。検査からも呼ぶ） */
function 印が取れた() {
  印の失敗の時刻 = 0;
  for (const 手 of 戻りを待つ手.splice(0)) {
    try {
      手();
    } catch {
      /* 待っていた手が転んでも、ほかの手は呼ぶ */
    }
  }
}
function 印が取れなかった() {
  印の失敗の時刻 = Date.now();
  最後に失敗した時刻 = 印の失敗の時刻;
}

function 印の失敗を知らせる(AppCheck, 器, 窓, 送る) {
  if (!器 || 手元か(窓 && 窓.location) || typeof AppCheck.onTokenChanged !== 'function') return;
  let 知らせた = false;
  AppCheck.onTokenChanged(
    器,
    () => {
      印が取れた();
    },
    (誤り) => {
      印が取れなかった();
      if (知らせた) return;
      知らせた = true;
      try {
        (送る || require('./errorReporter').不具合を送る)('App Check の印', 誤り);
      } catch {
        /* 知らせられなくてもアプリは止めない */
      }
    }
  );
}

/**
 * @param {object} firebaseApp
 * @param {{環境?: object, 窓?: any, AppCheck?: any}} [差し替え] 検査用
 * @returns {object|null} App Check の器（使わないときは null）
 */
const setupAppCheck = (firebaseApp, 差し替え = {}) => {
  const 環境 = 差し替え.環境 || 焼き込み();
  const 窓 = typeof 差し替え.窓 !== 'undefined' ? 差し替え.窓 : typeof window !== 'undefined' ? window : null;
  try {
    const サイトキー = 環境.EXPO_PUBLIC_RECAPTCHA_SITE_KEY;
    if (!窓 || !サイトキー) {
      console.log('[AppCheck] サイトキーが無いので使いません');
      return null;
    }
    if (手元か(窓.location)) {
      // true を渡すと SDK が印を作って console に出す
      窓.FIREBASE_APPCHECK_DEBUG_TOKEN = 環境.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN || true;
    }
    札を隠す(窓.document);
    const AppCheck = 差し替え.AppCheck || require('firebase/app-check');
    const 器 = AppCheck.initializeAppCheck(firebaseApp, {
      provider: new AppCheck.ReCaptchaEnterpriseProvider(サイトキー),
      // 印は 1 時間ほどで切れる。切れる前に取り直させる
      isTokenAutoRefreshEnabled: true,
    });
    console.log('[AppCheck] reCAPTCHA Enterprise で始めました');
    印の失敗を知らせる(AppCheck, 器, 窓, 差し替え.送る);
    return 器;
  } catch (誤り) {
    // 用意できなくてもアプリは止めない（強制する前は、印が無くても通る）
    console.warn('[AppCheck] 用意できませんでした:', 誤り);
    return null;
  }
};

/** App Check を使っているか（ログイン画面の reCAPTCHA の断りを出すか） */
const AppCheckを使うか = (環境 = 焼き込み()) => !!環境.EXPO_PUBLIC_RECAPTCHA_SITE_KEY;

Object.defineProperty(exports, '__esModule', { value: true });
exports.setupAppCheck = setupAppCheck;
exports.AppCheckを使うか = AppCheckを使うか;
exports.手元か = 手元か;
exports.印が取れていないか = 印が取れていないか;
exports.最後に印が取れなかった時刻 = 最後に印が取れなかった時刻;
exports.印が戻ったら = 印が戻ったら;
exports.印が取れた = 印が取れた;
exports.印が取れなかった = 印が取れなかった;
