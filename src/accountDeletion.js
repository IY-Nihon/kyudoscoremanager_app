/**
 * 団体アカウントを消す。
 *
 * ■ 何をするか
 *   1. 団体に属するものを、ぜんぶ deleted_accounts/{団体ID} の下へ写す
 *      （記録・部員・卒業生・ゴミ箱・設定・公式練習日・逆引き表・団体の文書・
 *        アカウントの文書・同意の記録）。運営者だけが読める場所
 *   2. 元の場所から消す（groups/{団体ID} の下 → groups の文書 → private → group_accounts）
 *   3. ログインの口座（Firebase Auth）を消す
 *
 * ■ なぜ写してから消すか
 *   規約第18条は「削除した団体データは復旧できない」と書いているが、押し間違いや
 *   なりすましの申出に備えて、30日だけ運営者の手元に残す（プライバシーポリシー
 *   第18条第3項）。30日を過ぎたものは、毎晩のバックアップの仕事（バックアップの倉庫の scripts/prune-expired.mjs）が
 *   消す（2026-12-04 から。手で消す道具 scripts/prune-deleted-accounts.mjs も残してある）。
 *
 * ■ 順番の理由
 *   決まり（firestore.rules）は、団体の持ち主かどうかを group_accounts の email で
 *   確かめる。group_accounts を先に消すと、そのあとの書き込みが全部断られる。
 *   だから group_accounts はいちばん最後。写しは最初に全部書く（途中で止まっても、
 *   もう一度やり直せば同じところに上書きされるだけ）。
 *
 * ■ 消さないもの
 *   ・部員の所属クレーム（member_claims）… 本人しか消せない。部員が居なくなれば
 *     決まりの側で効かなくなる（SEC-7）
 *   ・ライブの枝（RTDB）… 団体IDではなく合言葉の枝で、期限が来れば消える。
 *     ライブ中は消させない（呼ぶ側で止める）
 *
 * Firestore の関数（a）と Auth の関数（o）は呼ぶ側から渡す。検査では偽物が入る。
 */
'use strict';

const 保管日数 = 30;
const 写す下位 = [
  'sessions',
  'members',
  'alumni',
  'trash',
  'config',
  'officialPracticeDays',
  'member_lookup',
];
/** 1回の一括送信に載せる数。Firestore の上限は500 */
const 一括の上限 = 400;

/**
 * @param {object} 道具 { db, a: firebase/firestore, auth, o: firebase/auth }
 * @param {{団体ID:string, email:string, 合言葉:string, 進み?:(文:string)=>void, 本人確認のあと?:()=>void}} 注文
 *   本人確認のあと … 合言葉が通った直後に呼ぶ（呼ぶ側が雲の見張りを止める。合言葉の打ち間違いでは止めない）
 * @returns {Promise<{件数:object}>}
 */
async function 団体を消す(道具, 注文) {
  const { db, a: Firestore, auth, o: FirebaseAuth } = 道具;
  const { 団体ID, email, 合言葉 } = 注文;
  const 進み = 注文.進み || (() => {});
  if (!団体ID) throw new Error('団体IDがありません');
  if (!email) throw new Error('メールアドレスがありません');

  // 本人確認。消す直前にもう一度合言葉で入り直す（Auth の口座を消すには
  // 直近のログインが要る。管理者モードの認証から時間が経っていても通るように）
  進み('本人確認');
  await FirebaseAuth.signInWithEmailAndPassword(auth, email, 合言葉);
  if (typeof 注文.本人確認のあと === 'function') 注文.本人確認のあと();

  // ── 1. 写す ──
  進み('写しを作成');
  const 元 = `groups/${団体ID}`;
  const 先 = `deleted_accounts/${団体ID}`;
  const 件数 = {};
  let 一括 = Firestore.writeBatch(db);
  let 載せた = 0;
  const 送る = async () => {
    if (!載せた) return;
    await 一括.commit();
    一括 = Firestore.writeBatch(db);
    載せた = 0;
  };
  const 載せる = async (作用) => {
    作用(一括);
    載せた++;
    if (載せた >= 一括の上限) await 送る();
  };
  const 下位の中身 = {};
  // 写して消す一覧は雲に聞く（getDocsFromServer）。getDocs は雲に届かないと端末の控えから答え、控えに無い文書
  //（逆引き表・練習日・設定など）を写さず消さずに残した（12/13 の点検）。届かなければ、何も写さず消さずに断る（unavailable）
  // 読むのは同時に（1 つずつ待つと、電波の細い所で 10 往復ぶん待たせた。2027-01-02）。1 つでも読めなければ先へ進まない
  const [束たち, 団体の文書, 口座の文書, 内緒] = await Promise.all([
    Promise.all(写す下位.map((名) => Firestore.getDocsFromServer(Firestore.collection(db, `${元}/${名}`)))),
    Firestore.getDocFromServer(Firestore.doc(db, 'groups', 団体ID)),
    Firestore.getDocFromServer(Firestore.doc(db, 'group_accounts', 団体ID)),
    Firestore.getDocsFromServer(Firestore.collection(db, `group_accounts/${団体ID}/private`)),
  ]);
  写す下位.forEach((名, 番) => {
    const 一覧 = [];
    束たち[番].forEach((文書) => 一覧.push({ id: 文書.id, 値: 文書.data() }));
    下位の中身[名] = 一覧;
    件数[名] = 一覧.length;
  });
  const 内緒の一覧 = [];
  内緒.forEach((文書) => 内緒の一覧.push({ id: 文書.id, 値: 文書.data() }));
  const 群 = 団体の文書.exists() ? 団体の文書.data() : null;
  // 親の文書を先に書いてから、下位を写す。決まりは親が無いと下位を書かせない（途中で止まっても、親の無い写しを残さない）
  const 控え = {
    id: 団体ID,
    email,
    // 雲の時刻で書く（決まりもそれだけ通す）。毎晩のバックアップの仕事（バックアップの倉庫の scripts/prune-expired.mjs）が、
    // この 保管日数 後を過ぎたら消す。期限は書かない（端末の時計がずれていると、削除そのものが断られた。12/4 の点検）
    deletedAt: Firestore.serverTimestamp(),
    account: 口座の文書.exists() ? 口座の文書.data() : null,
  };
  const 内緒の写し = Object.fromEntries(内緒の一覧.map(({ id, 値 }) => [id, 値]));
  const 控えの場所 = Firestore.doc(db, 'deleted_accounts', 団体ID);
  await 載せる((束ね) =>
    群
      ? 束ね.set(控えの場所, {
          ...控え,
          団体名: 群.name || 群.groupName || null,
          group: 群,
          private: 内緒の写し,
          件数,
        })
      : // 団体の文書がもう無い：前の回が、団体の文書を消したあとで切れた。前の控えの団体名・同意・件数を空で上書きしない（12/31）
        束ね.set(
          控えの場所,
          { ...控え, ...(内緒の一覧.length ? { private: 内緒の写し } : {}) },
          { merge: true }
        )
  );
  await 送る();
  for (const 名 of 写す下位) {
    for (const { id, 値 } of 下位の中身[名]) {
      await 載せる((束ね) => 束ね.set(Firestore.doc(db, `${先}/${名}`, id), 値));
    }
  }
  await 送る();

  // ── 2. 消す ──
  進み('元の場所から削除');
  for (const 名 of 写す下位) {
    for (const { id } of 下位の中身[名]) {
      await 載せる((束ね) => 束ね.delete(Firestore.doc(db, `${元}/${名}`, id)));
    }
  }
  if (団体の文書.exists()) await 載せる((束ね) => 束ね.delete(Firestore.doc(db, 'groups', 団体ID)));
  for (const { id } of 内緒の一覧) {
    await 載せる((束ね) => 束ね.delete(Firestore.doc(db, `group_accounts/${団体ID}/private`, id)));
  }
  await 送る();
  // 決まりの都合で最後（上の説明）。これを消すと団体IDでログインできなくなる
  if (口座の文書.exists()) await Firestore.deleteDoc(Firestore.doc(db, 'group_accounts', 団体ID));

  // ── 3. 口座を消す ──
  進み('ログイン口座を削除');
  if (auth && auth.currentUser && typeof FirebaseAuth.deleteUser === 'function') {
    await FirebaseAuth.deleteUser(auth.currentUser);
  }
  return { 件数 };
}

module.exports = { 団体を消す, 保管日数, 写す下位 };
