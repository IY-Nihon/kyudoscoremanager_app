/**
 * 不具合の便りを実際に送るところ。決まりは errorReport.js にあり、ここは
 * 「Firestore へ入れる」「端末に貯める」という手立てを差し込むだけにしてある。
 *
 * 送り先は Firestore の errorReports。書き込みだけ許し、読み出しは誰にも
 * 許していない（firestore.rules）。
 *
 * 起動時と、回線がつながり直したときに 溜まりを流す を呼ぶ。電波の切れている
 * 最中にこそ失敗するので、送れなかった便りを捨ててしまうと何も残らない。
 */
'use strict';

const 決まり = require('./errorReport');
const 蔵 = require('@react-native-async-storage/async-storage');
const Firestore = require('./kumo').Firestore;
const 器 = require('./db');

const 貯めの鍵 = 'kyudo-error-queue';
/** 送りきるのを待つ時間。これを過ぎたら貯めに回し、つながったときに出し直す */
const 送るのを待つ時間 = 10000;

/**
 * 便りを置いておく日数。この先の日付を expireAt に入れて送る。
 *
 * Firestore の自動削除（TTL）は「その項目の日時を過ぎたら消す」仕組みで、
 * 「その日時から◯日後に消す」ではない。createdAt に掛けると、送った端から
 * 消えてしまう。消したい時刻そのものを別の項目に入れる。
 *
 * 消すのは、毎晩のバックアップの仕事（バックアップの倉庫の scripts/prune-expired.mjs。2026-12-04 から）。
 * expireAt を過ぎた便りを消す。Firebase の自動削除（TTL）は無料枠では使えない（scripts/set-error-report-ttl.mjs）。
 */
const 便りを置く日数 = 90;

// 端末に貯める。AsyncStorage は非同期なので、読み書きは控えを介して行う。
// 起動時に一度読み、以後はこの控えを正とする（不具合の最中に await を挟むと
// そこでまた落ちることがある）
let 貯めの控え = [];
let 読み込んだ = false;
// 読み終わるまでは端末へ書かない。先に書くと、前回までの控えを起動直後の分だけで上書きする
let 読み終わった = false;

async function 貯めを読み込む() {
  if (読み込んだ) return;
  読み込んだ = true;
  try {
    const 文 = await 蔵.default.getItem(貯めの鍵);
    if (文) {
      const 読んだ = JSON.parse(文);
      // 読み終わる前に貯めた分は後ろに残す（上書きすると、起動直後の不具合と
      // 前回までの控えのどちらかが消える）
      if (Array.isArray(読んだ)) 貯めの控え = [...読んだ, ...貯めの控え];
    }
  } catch {
    // 壊れていたら捨てる。不具合の控えのために起動を止める意味はない
    //（読み終わる前に貯めた分は残す）
  }
  読み終わった = true;
  // 読み終わる前に貯めた分があれば、合わせたものをここで書く
  if (貯めの控え.length) 貯めを書く(貯めの控え);
}

function 貯めを書く(貯め) {
  貯めの控え = 貯め;
  if (!読み終わった) return; // 読み終わったときに合わせて書く
  try {
    // setItem は約束を返す。受け取らずに捨てると、保存領域がいっぱいのときに
    // 「投げっぱなしの約束」になり、それをこちらの見張りが不具合として拾って
    // また貯めに書きにいく。控えの保存が不具合を生む形になるので、必ず受ける
    const 約束 = 蔵.default.setItem(貯めの鍵, JSON.stringify(貯め));
    if (約束 && 約束.catch) 約束.catch(() => {});
  } catch {
    /* 保存できなくても、この起動のあいだは控えに残る */
  }
}

const 係 = 決まり.送り係をつくる({
  送る: async (便) => {
    if (!器.db) throw new Error('Firestore がまだ用意できていない');
    // createdAt は Firestore 側の時刻。端末の時計が狂っていても並べられる。
    // 電波が無いと Firestore は失敗せずに黙って待ち続けるので、時間で見切る。
    // 見切らないと、アプリを閉じた時点で便りごと消える
    // 送った時刻の控え（rate_limits/{本人}）を「今」にするのと一緒に送る。決まりが 1 人 10 秒に 1 件までに絞る
    //（断られたら貯めに残り、あとで出し直す）
    const 人 = 器.auth && 器.auth.currentUser;
    if (!人) throw new Error('ログインしていない');
    const 一括 = Firestore.writeBatch(器.db);
    const 置く所 = Firestore.doc(Firestore.collection(器.db, 'errorReports'));
    一括.set(
      置く所,
      Object.assign(決まり.送る形(便), {
        createdAt: new Date(),
        expireAt: new Date(Date.now() + 便りを置く日数 * 86400000),
      })
    );
    一括.set(
      Firestore.doc(器.db, 'rate_limits', 人.uid),
      // 便りの番号も書く。決まりは、番号の合う 1 件だけを通す（まとめ書きで数の制限を抜けられないように。2027-01-02）
      { reportAt: Firestore.serverTimestamp(), reportId: 置く所.id },
      { merge: true }
    );
    await 決まり.間に合わなければ諦める(一括.commit(), 送るのを待つ時間);
    require('./kaisu').届いたと伝える('不具合の報告');
  },
  読む: () => 貯めの控え,
  書く: 貯めを書く,
});

/** いまの状況を、人を特定しない範囲で集める */
function いまの様子() {
  let 状態 = {};
  try {
    // 循環参照を避けるため、必要になった時点で読む
    const 店 = require('./useScoreStore').useScoreStore.getState();
    状態 = { 団体id: 店.activeGroupId || '', 役割: 店.activeRole || '', 回線: 店.isNetworkOnline !== false };
  } catch {
    /* 起動のごく初期は取れない */
  }
  return Object.assign(版と端末(), 状態);
}

/** 使っている版（お知らせの版）と端末（ブラウザの名乗り）。不具合の便りとお問い合わせに付ける */
function 版と端末() {
  let 端末 = '';
  try {
    端末 =
      typeof navigator !== 'undefined' && navigator.userAgent
        ? navigator.userAgent
        : typeof process !== 'undefined' && process.platform
          ? process.platform
          : '';
  } catch {
    /* 端末が分からなくても送る */
  }
  let 版 = '';
  try {
    版 = require('./WhatsNewModal').NOTICE_VERSION || '';
  } catch {
    /* 版が分からなくても送る */
  }
  return { 版, 端末 };
}

/**
 * 不具合を1つ送る。送れなければ端末に貯めて、つながったときに出し直す。
 * 呼ぶ側は待たなくてよい（待つと、失敗の後始末が遅れる）。
 *
 * @param {string} 出どころ 何をしていて起きたか（例: '記録の同期'）
 * @param {Error|string} 誤り
 */
function 不具合を送る(出どころ, 誤り) {
  try {
    const 便 = 決まり.不具合の便を組む(誤り, Object.assign({ 出どころ }, いまの様子()));
    return 係.出す(便);
  } catch (中の誤り) {
    // 送る仕組みが落ちてアプリを巻き込むのは本末転倒
    console.warn('[errorReporter] 便りを組めませんでした', 中の誤り);
    return Promise.resolve(false);
  }
}

/** 貯まっているぶんを出し直す。起動時と、つながり直したときに呼ぶ */
async function 溜まりを流す() {
  await 貯めを読み込む();
  return 係.溜まりを流す();
}

/** いま貯まっている件数。設定の画面に出す */
function 貯まっている数() {
  return 貯めの控え.length;
}

/**
 * 画面の外で起きた不具合も拾う。
 * 約束の投げっぱなし（unhandledrejection）は、同期の失敗のように
 * catch を書き忘れた場所で出る。ここで拾わないと誰にも届かない。
 */
const Firestoreが止まったか = 決まり.Firestoreが止まったか;
let 止まりを伝えた = false;
function 止まりを伝える(出どころ, 中身) {
  if (止まりを伝えた) return;
  止まりを伝えた = true;
  不具合を送る(出どころ, 中身);
  try {
    const Alert = require('./alertBridge').default;
    Alert.alert(
      'データの読み書きが止まりました',
      '画面を読み込み直してください。記録は端末に残っています。',
      [
        { text: 'あとで', style: 'cancel' },
        {
          text: '読み込み直す',
          onPress: () => {
            try {
              if (typeof globalThis.__弓道の控えを書く === 'function') globalThis.__弓道の控えを書く();
            } catch {
              /* 控えが書けなくても読み込み直す */
            }
            window.location.reload();
          },
        },
      ]
    );
  } catch {
    /* 案内が出せなくても、便りは送ってある */
  }
}

function 見張りを始める() {
  if (typeof window === 'undefined' || !window.addEventListener) return () => {};
  const 誤り = (出来事) => {
    // 別の出どころ（拡張機能など）の script の失敗は、ブラウザが中身を隠して
    // 「Script error.」とだけ告げる。何も分からない便りなので送らない（9 月に 4 通）
    if (出来事 && !出来事.error && 出来事.message === 'Script error.') return;
    const 中身 = (出来事 && 出来事.error) || (出来事 && 出来事.message) || 出来事;
    if (Firestoreが止まったか(中身)) return 止まりを伝える('画面の外', 中身);
    不具合を送る('画面の外', 中身);
  };
  const 投げっぱなし = (出来事) => {
    const 中身 = (出来事 && 出来事.reason) || 出来事;
    if (Firestoreが止まったか(中身)) return 止まりを伝える('約束の投げっぱなし', 中身);
    不具合を送る('約束の投げっぱなし', 中身);
  };
  window.addEventListener('error', 誤り);
  window.addEventListener('unhandledrejection', 投げっぱなし);
  return () => {
    window.removeEventListener('error', 誤り);
    window.removeEventListener('unhandledrejection', 投げっぱなし);
  };
}

module.exports = {
  不具合を送る,
  版と端末,
  溜まりを流す,
  貯まっている数,
  見張りを始める,
  Firestoreが止まったか,
  行動を残す: 決まり.行動を残す,
  行動を捨てる: 決まり.行動を捨てる,
};
