/**
 * ストアを手元だけで動かすための土台。
 *
 * useScoreStore.js は Firebase と React Native の部品を読み込むため、
 * そのままでは node で動かない。ここで偽物に差し替えてから読み込む。
 *
 * 偽の Firestore は「何を書こうとしたか」を覚えるだけで、実際の通信はしない。
 * 通信できない状態も作れる（送信の約束が返らないまま止まる＝実物と同じ振る舞い）。
 * これで、これまで検証環境のブラウザで手作業に近い形で確かめていたことを、
 * 通信なしで一瞬で回せるようになる。
 */
'use strict';

// ストアは作業ログを console.log で出す（日本語で始まる行もある）。node:test の子プロセスでは、
// 標準出力の文字が結果の枠と同じ読み取りに入ると、親が読み違えてテストファイルごと落ちる
// （Node v24.15.0 の不具合）。枠以外の出力を標準エラーへ回す（理由は quietStdout.cjs）
require('./quietStdout.cjs');

const path = require('path');
const Module = require('module');

const SRC = path.resolve(__dirname, '../../src');

// 偽の雲（Firestore・Realtime Database・日時型）は、お試しモードでも使うので src/nisenoKumo.js へ移した（12/6）
const { 決着しない, 偽の日時, 偽Firestore, 偽RTDB } = require('../../src/nisenoKumo');

/** require.cache に偽物を差し込む */
function 差し替え(名前, 中身) {
  const 場所 = path.join(SRC, 名前 + '.js');
  const m = new Module(場所, null);
  ((m.filename = 場所), (m.loaded = true), (m.exports = 中身));
  require.cache[場所] = m;
}

/**
 * node_modules の中身を偽物に差し替える。react-native は node では読めない
 * （ESM として解釈されて構文で落ちる）ので、使う分だけ用意する。
 */
function 外部を差し替え(名前, 中身) {
  const 場所 = path.join(path.resolve(__dirname, '../..'), 'node_modules', 名前, '__偽物__.js');
  const m = new Module(場所, null);
  ((m.filename = 場所), (m.loaded = true), (m.exports = 中身));
  require.cache[場所] = m;
  return 場所;
}

/** require の解決を横取りして、指定した名前だけ偽物へ向ける */
const 横取り = new Map();
// _resolveFilename は Node の内側の仕組みで、型の定義には載っていない。
// ここは意図してその仕組みに手を入れている
// @ts-ignore
const 元の解決 = Module._resolveFilename;
// @ts-ignore
Module._resolveFilename = function (要求, ...残り) {
  if (横取り.has(要求)) return 横取り.get(要求);
  return 元の解決.call(this, 要求, ...残り);
};

/**
 * ストアを新しく読み込む。呼ぶたびにまっさらな状態になる。
 */
function ストアを用意する(既存の雲, 既存のライブ) {
  // 同じクラウドを渡すと、2台目の端末として使える（食い違いの検査用）
  const 雲 = 既存の雲 || 偽Firestore();
  const ライブ = 既存のライブ || 偽RTDB();
  // つながっている端末では、サーバーとの時差が取れる。既定はその形にしておく。
  // 「時差が取れない」場面を作りたいときは ライブ.消す(時差の道) で外す
  ライブ.置く('.info/serverTimeOffset', 0);
  // 既定はつながっている状態。ライブの在席（src/livePresence.js）が見る。
  // 「切れている」場面は ライブ.切る() で作る
  ライブ.置く('.info/connected', true);
  const 保存領域 = new Map();
  const 知らせ = []; // 画面に出した文言（saveSession の上書き防止など）

  // IS_WEB が真なので window.alert が呼ばれる。node には無いので用意する
  // 画面のふりをするだけの入れ物。本物の Window ではない
  // @ts-ignore
  if (typeof global.window === 'undefined') global.window = {};
  global.window.alert = (文) => 知らせ.push(String(文));

  // react-native は node では読めないので、使う分だけ用意する
  横取り.set(
    'react-native',
    外部を差し替え('react-native', {
      Platform: { OS: 'web', select: (o) => o.web || o.default },
      Alert: { alert: () => {} },
      Dimensions: { get: () => ({ width: 800, height: 600 }) },
      AppState: { addEventListener: () => ({ remove: () => {} }), currentState: 'active' },
      StyleSheet: { create: (o) => o, flatten: (o) => o },
      NativeModules: {},
    })
  );

  // firebase は本物を読ませない。番号の中継を消したので、名前で横取りする
  横取り.set('firebase/firestore', 外部を差し替え('firebase/firestore', 雲.api));
  横取り.set(
    'firebase/auth',
    外部を差し替え('firebase/auth', {
      getAuth: () => ({ currentUser: { uid: 'test-uid' } }),
      signInWithEmailAndPassword: (auth, email, pw) => {
        if (雲.状態.合言葉 != null && pw !== 雲.状態.合言葉) {
          throw Object.assign(new Error('wrong password'), { code: 'auth/invalid-credential' });
        }
        return { user: {} };
      },
      sendPasswordResetEmail: () => {},
      // 口座を消す。消したことを 状態.消した口座 に残す（アカウントの削除の検査）
      deleteUser: async (user) => {
        雲.状態.消した口座 = user;
      },
    })
  );
  // 端末ごとに口を分ける（自分のまだ届いていない書き込みは自分にだけ見える）
  横取り.set('firebase/database', 外部を差し替え('firebase/database', ライブ.口を作る()));
  差し替え('db', {
    db: { __偽: true },
    auth: { currentUser: { uid: 'test-uid' } },
    // 偽物でも真の値にしておかないと、ライブ記録の処理が入口で全部帰ってしまう
    rtdb: { __偽: true },
    dbReady: Promise.resolve({ __偽: true }),
    persistence: { state: 'ok', code: null },
  });
  // e(require(...)) の相互変換を通すので __esModule を立てる
  横取り.set(
    '@react-native-async-storage/async-storage',
    外部を差し替え('@react-native-async-storage/async-storage', {
      __esModule: true,
      default: {
        getItem: async (k) => (保存領域.has(k) ? 保存領域.get(k) : null),
        setItem: async (k, v) => void 保存領域.set(k, v),
        removeItem: (k) => void 保存領域.delete(k),
      },
    })
  );
  横取り.set(
    '@react-native-community/netinfo',
    外部を差し替え('@react-native-community/netinfo', {
      __esModule: true,
      default: { addEventListener: () => () => {} },
    })
  ); // NetInfo
  差し替え('alertBridge', {
    __esModule: true,
    default: { alert: (見出し, 文) => 知らせ.push(String(文 || 見出し)) },
  }); // Alert

  // ストア本体は毎回読み直す。店は 2026-10-05 に幾つかのファイル（storeShared.js・storeBoard.js など）に
  // 分けたので、それらも読み直す。残すと、前の検査の偽物（雲・ライブ）と書き換える値の入れ物を使い続ける
  const 場所 = path.join(SRC, 'useScoreStore.js');
  delete require.cache[場所];
  // 雲の入口（src/kumo.js）も読み直す。残すと、前の検査の偽の雲を握ったままになる
  delete require.cache[path.join(SRC, 'kumo.js')];
  for (const 名 of require('fs').readdirSync(SRC)) {
    if (/^store.*\.js$/.test(名)) delete require.cache[path.join(SRC, 名)];
  }
  const { useScoreStore, 控えの待ちを変える } = require(場所);
  // 端末への控えは本番では少しまとめて書くが、検査は書いた直後を読むので待たない
  控えの待ちを変える(0);

  return { store: useScoreStore, 雲, ライブ, 保存領域, 知らせ };
}

/** 少し待つ。送信の約束が片付くのを待つために使う */
const 待つ = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/**
 * 検査で使うライブの合言葉。
 *
 * ライブは団体IDではなくこの合言葉の枝に置く（src/liveSecret.js）。
 * database.rules.json が短い枝を拒むので、実物と同じ長さにしておく。
 * 検査でこれを入れ忘れると、送信が入口で全部帰って何も起きない
 */
const 検査の合言葉 = 'test-live-secret-0123456789';

module.exports = { ストアを用意する, 待つ, 決着しない, 検査の合言葉, 偽の日時 };
