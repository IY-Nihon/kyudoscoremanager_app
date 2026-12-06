'use strict';

/**
 * お試しモードの雲（端末の中だけで動く偽物）。雲の入口（src/kumo.js）が、お試し中だけこれを返す。
 * 偽の Firestore（src/nisenoKumo.js）に架空の部（src/otameshiNoBu.js）を入れておき、ログインしたのと同じ道で
 * 名簿・記録・練習日を読ませる。認証はいつも「確認済みの団体の口座」で入っている形にし、雲が要る手
 * （パスワードの変更・メール・匿名のログイン・Google など）は「お試しでは使えません」で断る。
 * 本物の Firebase は読み込まないので、雲への通信は起きない。
 */

const { 偽Firestore, 偽RTDB, 偽の日時 } = require('./nisenoKumo');
const { 架空の部を作る } = require('./otameshiNoBu');

/** お試しの団体の登録メールアドレス（どこにも送らない。.invalid は届かない名前） */
const お試しのメール = 'otameshi@example.invalid';
const { 使えない文 } = require('./otameshi');

const 使えない = () => Promise.reject(Object.assign(new Error(使えない文), { code: 'otameshi/unavailable' }));

/**
 * 決まった手のほかは「使えない」を返す入れ物。名前で引かれた手が無いときに undefined で落ちず、断りの誤りで返す。
 * then・default・__esModule は持たせない（約束や ES の読み込みと取り違えられる）
 */
function 断る入れ物(手) {
  return new Proxy(手, {
    get(元, 名) {
      if (名 in 元) return 元[名];
      if (typeof 名 !== 'string' || 名 === 'then' || 名 === 'default' || 名 === '__esModule')
        return undefined;
      return function () {
        return 使えない();
      };
    },
  });
}

function お試しの雲を作る(種類) {
  const 部 = 架空の部を作る(種類);
  const 雲 = 偽Firestore();
  const ライブ = 偽RTDB();
  const 日時 = (ミリ秒) => new 偽の日時(ミリ秒);
  const 今 = Date.now();

  // ログインの帳面と同意（src/legalDocs.js の 同意の記録 と同じ形。版が今のものなら同意の窓は出ない）
  雲.置く('group_accounts', 部.公開ID, { id: 部.鍵, email: お試しのメール, verified: true });
  雲.置く(
    `group_accounts/${部.公開ID}/private`,
    'consent',
    Object.assign({ name: 部.名前, createdAt: 日時(今) }, require('./legalDocs').同意の記録())
  );
  雲.置く('groups', 部.鍵, { groupName: 部.名前 });
  雲.置く(`groups/${部.鍵}/config`, 'app_settings', 部.設定);
  for (const 人 of 部.部員)
    雲.置く(`groups/${部.鍵}/members`, 人.id, { ...人, lastModified: 日時(人.lastModified) });
  for (const 記録 of 部.記録)
    雲.置く(`groups/${部.鍵}/sessions`, 記録.id, {
      ...記録,
      date: 日時(記録.date),
      lastModified: 日時(記録.lastModified),
    });
  for (const 日 of 部.練習日)
    雲.置く(`groups/${部.鍵}/officialPracticeDays`, 日, { date: 日, created: 日時(今) });

  const 器 = { name: '[DEFAULT]', options: {}, お試し: true };
  const FirebaseApp = { initializeApp: () => 器, getApps: () => [器], getApp: () => 器 };

  const db = { __お試し: true };
  const 素の手 = 雲.api;
  const Firestore = Object.assign({}, 素の手, {
    initializeFirestore: () => db,
    getFirestore: () => db,
    persistentLocalCache: () => ({}),
    persistentMultipleTabManager: () => ({}),
    connectFirestoreEmulator: () => {},
    // 偽物の getDoc はその場で答えを返す。本物と同じく約束で返す（then でつなぐ所がある）
    getDoc: (参照) => Promise.resolve(素の手.getDoc(参照)),
    getDocFromServer: (参照) => Promise.resolve(素の手.getDoc(参照)),
    getDocFromCache: (参照) => Promise.resolve(素の手.getDoc(参照)),
    getDocsFromServer: (対象) => 素の手.getDocs(対象),
    enableNetwork: () => Promise.resolve(),
    disableNetwork: () => Promise.resolve(),
    waitForPendingWrites: () => Promise.resolve(),
  });

  const 使う人 = {
    uid: 'otameshi-user',
    email: お試しのメール,
    emailVerified: true,
    isAnonymous: false,
    providerData: [{ providerId: 'password', email: お試しのメール }],
    reload: () => Promise.resolve(),
    getIdToken: () => Promise.resolve('otameshi'),
    getIdTokenResult: () => Promise.resolve({ token: 'otameshi', claims: {} }),
  };
  const auth = { currentUser: 使う人, languageCode: 'ja', お試し: true };
  const 知らせる = (受け取る) => {
    const 時計 = setTimeout(() => 受け取る(使う人), 0);
    return () => clearTimeout(時計);
  };
  const FirebaseAuth = 断る入れ物({
    getAuth: () => auth,
    onAuthStateChanged: (_, 受け取る) => 知らせる(受け取る),
    onIdTokenChanged: (_, 受け取る) => 知らせる(受け取る),
    signOut: () => Promise.resolve(),
    reload: () => Promise.resolve(),
    connectAuthEmulator: () => {},
  });

  const RTDB = ライブ.口を作る();

  return { FirebaseApp, Firestore, FirebaseAuth, RTDB, 部, 雲, 使えない文 };
}

module.exports = { お試しの雲を作る, お試しのメール, 使えない文 };
