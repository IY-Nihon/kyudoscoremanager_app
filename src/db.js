'use strict';

const 雲 = require('./kumo');
const app = 雲.FirebaseApp;
const RTDB = 雲.RTDB;
const Firestore = 雲.Firestore;
const FirebaseAuth = 雲.FirebaseAuth;
const { setupAppCheck } = require('./setupAppCheck');
const 設定 = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};
const firebaseApp = app.getApps().length > 0 ? app.getApp() : app.initializeApp(設定);
// App Check の器。中継（Gemini）へ呼ぶときにも印を添える（src/geminiChukei.js。使わない束では null）
// お試しの間は作らない（reCAPTCHA の読み込みで雲へ通信する。src/otameshi.js）
const appCheck = require('./otameshi').お試し中() ? null : setupAppCheck(firebaseApp);
// オフラインの控えは、作るときに渡す。
//
// 以前は getFirestore のあとに enableIndexedDbPersistence を呼んでいた。
// あの作りは1つの窓しか控えを持てず、2つ目に開いた窓は
// 「Failed to obtain exclusive access to the persistence layer」で弾かれて
// 記憶だけの控えに落ちる。落ちるだけならまだしも、本番では
// FIRESTORE INTERNAL ASSERTION FAILED (ID: b815) に化けて、その窓の
// 同期がまるごと死んでいた（2026/9/6、本番の団体A で10回）。
// 新しい作りは窓どうしで控えを分け合うので、2つ開いても両方が控えを持てる。
const firestore = (() => {
  try {
    return Firestore.initializeFirestore(firebaseApp, {
      localCache: Firestore.persistentLocalCache({ tabManager: Firestore.persistentMultipleTabManager() }),
      // 検証環境の束だけ、Firestore の通信を毎回つなぎ直す形（ロングポーリング）に固定する（2026-11-07）。
      // E2E の iPhone（Playwright の WebKit）では、入り直し（管理者モードのパスワードの確かめ）のあとに張り直した
      // 流しっぱなしの道へ返事が届かなくなり、招待リンクの欄などが「確かめています…」で止まった（5 回中 5 回。
      // 固定すると 3 回とも通った）。本物の Safari で起きるかは確かめていないので、本番の束は既定のまま
      ...(process.env.EXPO_PUBLIC_FIRESTORE_LONG_POLLING === '1' && 設定.projectId === 'kyudoscoremanager-stg'
        ? { experimentalForceLongPolling: true }
        : {}),
    });
  } catch (err) {
    // すでに作られている（読み込みが二重になった）ときや、
    // 控えを持てない端末のとき。同期そのものは続ける
    console.warn('[Firestore] 控えつきの初期化に失敗しました:', err);
    return Firestore.getFirestore(firebaseApp);
  }
})();
const auth = FirebaseAuth.getAuth(firebaseApp);
// 認証から届くメール（パスワードの再設定・メールアドレスの確認）を日本語にする。
// 指定しないと、Firebase の既定の雛形（英語）で届く（2026-09-24 に本番の設定で確かめた）
auth.languageCode = 'ja';
const rtdb = (() => {
  try {
    return 設定.databaseURL ? RTDB.getDatabase(firebaseApp) : null;
  } catch (誤り) {
    console.warn('[Firebase] RTDB initialization failed:', 誤り);
    return null;
  }
})();
// 手元のエミュレーター（Firebase Emulator Suite）で E2E を流す束だけ、宛先を手元へ向ける（2026-11-08）。
// 検証環境の 1 日の読みの枠（429）を使わずに何度でも流すため。束を作るときに EXPO_PUBLIC_EMULATOR_HOST を入れたときだけ
//（npm run build:emu ＝ scripts/build-stg.mjs --emu。検証・本番の束には入らない）。宛先の港は firebase.json の emulators と同じ
if (process.env.EXPO_PUBLIC_EMULATOR_HOST) {
  const 宛 = process.env.EXPO_PUBLIC_EMULATOR_HOST;
  try {
    FirebaseAuth.connectAuthEmulator(auth, `http://${宛}:9099`, { disableWarnings: true });
    Firestore.connectFirestoreEmulator(firestore, 宛, 8080);
    if (rtdb) RTDB.connectDatabaseEmulator(rtdb, 宛, 9000);
  } catch (誤り) {
    console.warn('[Firebase] エミュレーターにつなげませんでした:', 誤り);
  }
}
// db/auth/rtdb を先に exports に設定してから、永続化を非同期で行う
exports.db = firestore;
exports.auth = auth;
exports.rtdb = rtdb;
exports.appCheck = appCheck;
/** ログインの手（src/groupLogin.js）に渡す道具。手は道具を受け取るので、検査では偽物を渡せる */
exports.雲の道具 = () => ({ Firestore, FirebaseAuth, db: firestore, auth });
// オフライン保存が効いているか。効いていないと、電波の無い場所で保存した
// 記録は、画面を閉じた時点で送信待ちごと失われる。画面に出すために持つ。
// 'ok' / 'multipleTabs' / 'unsupported' / 'error' のいずれか。
exports.persistence = { state: 'pending', code: null };
// Firestore オフライン永続化の有効化（exports設定後に非同期実行）
// 同期の待ち合わせ。ここは決して止めない。
//
// 控えは Firestore を作るときに渡してあるので、ここで待つことは何も無い。
// いったん IndexedDB を開けるか確かめてから返す作りにしていたが、
// indexedDB.open は端末によって何の知らせも返さないことがあり
//（WebKit で窓を多く開けているときなど）、返らないとこの約束が解けず、
// syncSessions も見張りも await のまま止まる＝同期がまるごと動かない。
// 待ち合わせと、控えを持てるかの見分けは、切り離す。
exports.dbReady = Promise.resolve(firestore);
// 控えを持てるか。持てない端末（プライベート閲覧など）では、電波の無い場所で
// 保存した記録が画面を閉じた時点で消えるので、画面に出して知らせる。
// 新しい作りは、持てないときに黙って記憶だけの控えへ落ちるため、
// IndexedDB そのものを開けるかで見分ける。
//
// ここは同期を待たせない。答えが返らない端末もあるので、時間で見切る。
// 見切ったときは「持てている」に倒す。持てているのに警告を出すほうが害が大きい。
(function 控えを持てるか見る() {
  if (typeof window === 'undefined') {
    exports.persistence = { state: 'ok', code: null };
    return;
  }
  const 決める = (状態) => {
    if (exports.persistence.state === 'pending') exports.persistence = 状態;
  };
  const 見切り = setTimeout(() => 持てているとする(), 3000);
  function 持てているとする() {
    clearTimeout(見切り);
    決める({ state: 'ok', code: null });
  }
  try {
    if (!window.indexedDB) {
      clearTimeout(見切り);
      決める({ state: 'unsupported', code: 'no-indexeddb' });
      return;
    }
    const 名 = 'kyudo-hikae-tameshi';
    const 求め = window.indexedDB.open(名);
    求め.onsuccess = () => {
      try {
        求め.result.close();
        window.indexedDB.deleteDatabase(名);
      } catch {
        /* 片付けられなくても実害は無い */
      }
      持てているとする();
    };
    求め.onerror = () => {
      clearTimeout(見切り);
      console.warn('[Firestore] この端末では控えを持てません:', 求め.error);
      決める({ state: 'unsupported', code: (求め.error && 求め.error.name) || null });
    };
    // 塞がれているのは「他の窓が使っている」という意味で、持てないわけではない
    求め.onblocked = () => 持てているとする();
  } catch (err) {
    clearTimeout(見切り);
    console.warn('[Firestore] 控えの様子を見られません:', err);
    決める({ state: 'ok', code: null });
  }
})();
