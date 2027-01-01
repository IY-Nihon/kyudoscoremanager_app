'use strict';

/**
 * 役から「消す」が外れて送れなくなった、消す・戻す・完全に消すを取りやめる（2027-01-01 本人「直して」）。
 *
 * 圏外で消した・戻したあと、送る前に役が替わると、決まりに断られて雲には届かない。前は端末にだけ印が残り、消した
 * 記録はその端末だけ見えず、戻した記録はその端末だけ見えるままだった（役を戻してもらうまで）。
 * いまは、雲に在る所（履歴・ゴミ箱）に、雲の中身で戻す。
 */
const {
  Firestore,
  Firebaseの器,
  順番に送る,
  直した項目の控えを外す,
  直した項目を送る,
  直した項目が届いた,
} = require('./storeShared');
const { 印を外す } = require('./storeUtsushi');
const 役の決まり = require('./yaku');
const 自分の記録 = require('./jibunKiroku');

const 未同期か = (記録, 印) => !!記録 && !!記録[印] && 記録.syncStatus === '未同期';
/** 送り待ちの移し（捨てた・戻した）の記録。無ければ undefined */
const 移し待ちの記録 = (中身, id) =>
  (中身.trash || []).find((一つ) => 一つ && 一つ.id === id && 未同期か(一つ, 'pendingDelete')) ||
  (中身.sessions || []).find((一つ) => 一つ && 一つ.id === id && 未同期か(一つ, 'pendingRestore'));
const 取りやめるもの = (中身) => [
  ...new Set([
    ...(中身.trash || []).filter((一つ) => 未同期か(一つ, 'pendingDelete')).map((一つ) => 一つ.id),
    ...(中身.sessions || []).filter((一つ) => 未同期か(一つ, 'pendingRestore')).map((一つ) => 一つ.id),
    ...Object.keys(中身.permanentlyDeleted || {}),
  ]),
];

/** その記録がいま雲のどちらに在るか。{ 置き場, 文書 } か、どちらにも無ければ null */
async function 雲で探す(団体, id) {
  const 場所 = (置き場) => Firestore.doc(Firebaseの器.db, `groups/${団体}/${置き場}`, id);
  // 2 つを読むあいだに移されると、どちらにも無いように見える。取引で読めば、同じ時点の答えになる
  return Firestore.runTransaction(Firebaseの器.db, async (取引) => {
    for (const 置き場 of ['sessions', 'trash']) {
      const 文書 = await 取引.get(場所(置き場));
      if (文書.exists()) return { 置き場, 文書 };
    }
    return null;
  });
}

/** 部員（自分）は記録を直接読めないので、中継から自分の行だけ受け取る。ゴミ箱は見ない役なので、履歴の分だけ */
async function 中継で探す(団体, id) {
  const { 記録たち } = await 自分の記録.idで取る({ 団体, ids: [id] });
  const 記録 = 記録たち.find((一つ) => 一つ.id === id);
  if (!記録) return null;
  return { 置き場: 'sessions', 文書: { id, data: () => 記録, metadata: {} } };
}

/**
 * @param {(変更: any) => void} 書く
 * @param {() => any} 状態
 * @param {(文書: any) => any} 手元の形に 雲の文書を手元の記録の形にする（storeSync）
 * @returns {Promise<number>} 取りやめた件数
 */
async function 送れない移しを取りやめる(書く, 状態, 手元の形に) {
  const 団体 = 状態().activeGroupId;
  const 人 = 状態().myMemberId;
  const 同じ人か = () =>
    状態().activeGroupId === 団体 && 状態().activeRole === 'member' && 状態().myMemberId === 人;
  const 消せるか = (中身) => 役の決まり.できるか(中身, '記録を消す');
  if (!団体 || !同じ人か() || 消せるか(状態()) || !取りやめるもの(状態()).length) return 0;
  // 端末の役の情報は古いことがある（役の便りが来る前・開いた直後）。雲の役で確かめてから取りやめる
  const 帳面 = await Firestore.getDocFromServer(
    Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'roles')
  );
  if (!同じ人か()) return 0;
  const 雲の役で = Object.assign({}, 状態(), { 役の設定: 帳面.exists() ? 帳面.data() : null });
  if (消せるか(雲の役で)) return 0;
  const 自分の分だけ = 役の決まり.自分の分だけか(雲の役で);
  const 探す = 自分の分だけ ? 中継で探す : 雲で探す;
  // 自分の行しか見ない役は、手元の写しを残さない（前の役で見ていた、ほかの人の行が入っている）
  const 持つか = (操作) => 役の決まり.部品で持つか(役の決まり.自分の部品(雲の役で), 操作);
  // 自分で作った記録は、「付ける」だけの役でも直せる（firestore.rules の sessions と同じ）
  const まだ直せるか = (記録) =>
    !自分の分だけ &&
    (持つか('記録を直す') || (持つか('記録を付ける') && String(記録.createdBy || '') === String(人)));

  const 一つ取りやめる = (id) => async () => {
    if (!移し待ちの記録(状態(), id) && !(状態().permanentlyDeleted || {})[id]) return 0;
    const 在る所 = await 探す(団体, id);
    if (!同じ人か()) return 0;
    const 前の手元 = 移し待ちの記録(状態(), id);
    if (!前の手元 && !(状態().permanentlyDeleted || {})[id]) return 0;
    const 控え = (状態().直した項目の控え || {})[id];
    // 消す直前の、まだ送れていない直しは、まだ直せる役なら残して送る
    const 直しを残す =
      !!控え && !!前の手元 && !!在る所 && 在る所.置き場 === 'sessions' && まだ直せるか(前の手元);
    const 印の無い手元 = () => {
      const { deletedAt: _捨てた日時, ...残り } = 印を外す(前の手元);
      return Object.assign(残り, { syncStatus: '未同期' });
    };
    書く((前) => {
      const 除く = (一覧) => (一覧 || []).filter((一つ) => !一つ || 一つ.id !== id);
      const 一覧 = { sessions: 除く(前.sessions), trash: 除く(前.trash) };
      if (直しを残す) 一覧.sessions.push(印の無い手元());
      else if (在る所) 一覧[在る所.置き場].push(手元の形に(在る所.文書));
      // まだ雲に送れていない記録（圏外で付けて、送る前に消した・戻した）。履歴に戻し、ふつうの送り残しとして送る
      else if (前の手元 && !前の手元.雲に在った) 一覧.sessions.push(印の無い手元());
      // ほかは、ほかの端末が完全に消した（部員（自分）なら、自分の写っていない・ゴミ箱の記録も）。手元にも置かない
      一覧.sessions.sort((甲, 乙) => ((乙 && 乙.date) || 0) - ((甲 && 甲.date) || 0));
      const 外す = (表) => Object.fromEntries(Object.entries(表 || {}).filter(([鍵]) => 鍵 !== id));
      return Object.assign(一覧, {
        permanentlyDeleted: 外す(前.permanentlyDeleted),
        完全に消した物を捨てた時刻: 外す(前.完全に消した物を捨てた時刻),
      });
    });
    if (直しを残す)
      直した項目を送る(書く, 状態, 団体, id)
        .then((送った) => {
          if (送った) 直した項目が届いた(書く, 状態, 'sessions', id, 送った.控え.回, '直した項目の控え');
        })
        .catch((誤り) =>
          console.warn('[移し] 取りやめた記録の直しを送れませんでした:', id, 誤り && 誤り.message)
        );
    else if (控え) 直した項目の控えを外す(書く, 状態, id, 控え.回);
    return 1;
  };
  const 結果たち = await Promise.allSettled(
    取りやめるもの(状態()).map((id) => 順番に送る([id], 一つ取りやめる(id)))
  );
  const 件数 = 結果たち.reduce((和, 一つ) => 和 + (一つ.status === 'fulfilled' ? 一つ.value : 0), 0);
  if (件数) console.log(`[移し] 役に「消す」が無くなったので、送れない消す・戻すを ${件数} 件取りやめました`);
  const 失敗 = 結果たち.find((一つ) => 一つ.status === 'rejected');
  if (失敗) throw 失敗.reason;
  return 件数;
}

module.exports = { 送れない移しを取りやめる };
