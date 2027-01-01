'use strict';

/**
 * 記録を、雲の「記録」と「ゴミ箱」のあいだで移す（消す・戻す・その送り直し）。
 *
 * 手元では先に移し、送り待ちの印を付けておく（捨てた記録に pendingDelete、戻した記録に pendingRestore。どちらも未同期）。
 * 雲へは、印のあるものを、送る瞬間の雲の中身のまま移す（取引で読んで書く）。前は手元の写しをそのまま置いていて、
 * 圏外で消したあいだにほかの端末が直した題や ○× が、ゴミ箱から戻しても無かった（2027-01-01 本人「配信の前に直す」）。
 * 圏外なら送れずに印が残り、つながったとき・次に開いたときの同期が同じ道で送る。消すのと直すのが重なったら、消すほうが
 * 勝ち、直した分はゴミ箱の記録に入る（storeShared の 直した項目を送る）
 */
const {
  Firestore,
  素のFirestore,
  Firebaseの器,
  溜まった書き込みを待つ,
  記録が変わった印を書く,
  直した項目の控えを外す,
  直した項目を送る,
  直した項目が届いた,
  直しを重ねた中身,
  順番に送る,
  分けた一括,
  雲へ書く記録,
  記録の日時を数に,
  記録の射手を整える,
} = require('./storeShared');
const { toMillis } = require('./syncRules');
const { 完全に消したと知らせる } = require('./storeKieta');

const 断られたか = (誤り) => String((誤り && 誤り.code) || '').includes('permission-denied');
const 場所 = (団体, 置き場, id) => Firestore.doc(Firebaseの器.db, `groups/${団体}/${置き場}`, id);

/**
 * 消す・戻すを押したときに、雲に在ったと分かっている記録か（印は 雲に在った。端末の中だけ）。送るときに雲のどちらの
 * 置き場にも無ければ、ほかの端末が完全に消している。圏外で付けてまだ送れていない記録と取り違えると、消すつもりの無い記録が
 * 消えるので、分からないときは付けない（戻したばかりの記録は、直した項目の控えがあっても、雲に在ったとは限らない）
 */
const 雲に在ったか = (状態, 記録) =>
  !!記録.雲に在った ||
  記録.syncStatus === '同期済み' ||
  (!記録.pendingDelete && !記録.pendingRestore && !!(状態().直した項目の控え || {})[記録.id]);
/** 捨てた記録の、手元のゴミ箱に置く形。捨てた時刻は、一覧の並びと、ゴミ箱に何日あるかに使う */
const 捨てた形 = (状態) => (記録) => {
  const { pendingRestore: _戻し待ち, 送れない: _送れない, ...残り } = 記録;
  return Object.assign(残り, {
    syncStatus: '未同期',
    pendingDelete: true,
    deletedAt: Date.now(),
    雲に在った: 雲に在ったか(状態, 記録),
  });
};
/** 戻した記録の、手元の履歴に置く形 */
const 戻した形 = (状態) => (記録) => {
  const { pendingDelete: _捨て待ち, deletedAt: _捨てた時刻, ...残り } = 記録;
  return Object.assign(残り, {
    syncStatus: '未同期',
    pendingRestore: true,
    雲に在った: 雲に在ったか(状態, 記録),
  });
};

/** その記録の、まだ雲へ送れていない移し（捨てた・戻した）。無ければ null */
function 移し待ち(状態, 団体, id) {
  if (状態().activeGroupId !== 団体) return null;
  const 探す = (置き場, 印) =>
    (状態()[置き場] || []).find((一つ) => 一つ && 一つ.id === id && 一つ[印] && 一つ.syncStatus === '未同期');
  const 捨てた = 探す('trash', 'pendingDelete');
  if (捨てた) return { 記録: 捨てた, 元: 'sessions', 先: 'trash' };
  const 戻した = 探す('sessions', 'pendingRestore');
  return 戻した ? { 記録: 戻した, 元: 'trash', 先: 'sessions' } : null;
}

/**
 * 移したときに雲の元の置き場に在った文書の、更新日時（「置き場/id」→ ミリ秒）。取引は端末の写しに重ならないので、
 * 移した直後に、移す前の雲を写した便り（見張り・同期の読み）が遅れて届くことがある。それで元の一覧に戻さないために使う
 */
const 移す前の時刻 = new Map();
/** 雲から届いた文書が、この端末が移す前の写しか（ほかの端末がそのあとに書いたものなら、更新日時が進んでいる） */
const 移す前の写しか = (置き場, 文書) => {
  const 時刻 = 移す前の時刻.get(`${置き場}/${文書.id}`);
  return 時刻 !== undefined && toMillis(文書.lastModified) <= 時刻;
};

/** 端末の中だけの印を外した中身 */
const 印を外す = (記録) => {
  const { pendingDelete: _1, pendingRestore: _2, 送れない: _3, 雲に在った: _4, ...残り } = 記録;
  return 残り;
};

/**
 * 移した先に書く形。捨てた日時は、押してすぐ送るならサーバーの時刻、圏外などで遅れて送るなら押したときの時刻
 * @param {number} [捨てた時刻] 手元で捨てた時刻
 */
function 移した先の形(先, 中身, 捨てた時刻) {
  const { deletedAt: _捨てた日時, ...残り } = 印を外す(中身);
  const 今 = Firestore.serverTimestamp();
  return Object.assign(
    残り,
    先 === 'trash'
      ? {
          syncStatus: 'trashed',
          lastModified: 今,
          deletedAt:
            捨てた時刻 && Date.now() - 捨てた時刻 > 60 * 1000
              ? Firestore.Timestamp.fromMillis(捨てた時刻)
              : 今,
        }
      : { syncStatus: '同期済み', lastModified: 今 }
  );
}

/** ids の送り待ちを、1 回の取引で移す。移したもの（雲に置いた中身つき）を返す */
async function まとめて移す(状態, 団体, ids, 直しを重ねるか) {
  let 移した = [];
  await 溜まった書き込みを待つ(Firebaseの器.db);
  await 素のFirestore.runTransaction(Firebaseの器.db, async (取引) => {
    // 待っているあいだに、押し直した・完全に消した分は、いまの手元に合わせる
    const 待ちたち = ids.map((id) => 移し待ち(状態, 団体, id)).filter(Boolean);
    // 読むのは、どれも書く前に
    移した = await Promise.all(
      待ちたち.map(async (待ち) => {
        const { 記録, 元, 先 } = 待ち;
        const 元の = await 取引.get(場所(団体, 元, 記録.id));
        const 先の = 元の.exists() ? null : await 取引.get(場所(団体, 先, 記録.id));
        const もう移った = !!先の && 先の.exists();
        const 雲の = 元の.exists() ? 元の.data() : もう移った ? 先の.data() : null;
        // 消す直前の、まだ送れていない自分の直しも入れる。戻した記録の直しは、移したあとに 直した項目を送る が送る
        const 控え = (先 === 'trash' && (状態().直した項目の控え || {})[記録.id]) || null;
        const 重ねるか = !!雲の && !!控え && 直しを重ねるか;
        const 中身 = 重ねるか
          ? 直しを重ねた中身(記録, 控え, 雲の)
          : 雲の || 印を外す(雲へ書く記録(JSON.parse(JSON.stringify(記録)))); // 雲にまだ無い（圏外で付けて、送る前に消した・戻した）
        const 元の時刻 = 元の.exists() ? toMillis(元の.data().lastModified) : null;
        // 雲に在ったのに、どちらの置き場にも無い。ほかの端末が完全に消したので、ゴミ箱に入れ直さない。戻すほうは、
        // 戻した人の手元の中身で入れ直す（前と同じ）
        const 消えていた = !雲の && 先 === 'trash' && !!記録.雲に在った;
        const 書くか = !消えていた && (!もう移った || 重ねるか);
        return { 記録, 元, 先, 中身, 控え, 元の時刻, 消えていた, 書くか };
      })
    );
    for (const { 記録, 元, 先, 中身, 書くか } of 移した) {
      if (!書くか) continue;
      取引.set(場所(団体, 先, 記録.id), 移した先の形(先, 中身, 記録.deletedAt));
      取引.delete(場所(団体, 元, 記録.id));
    }
  });
  for (const { 記録, 元, 元の時刻 } of 移した)
    if (元の時刻 !== null) 移す前の時刻.set(`${元}/${記録.id}`, 元の時刻);
  return 移した;
}

/** 移し終えたものを、手元でも同期済みにし、雲の中身に合わせる。雲から消えていたものは、手元からも外す */
function 移したものを手元に入れる(書く, 状態, 団体, 移した) {
  if (状態().activeGroupId !== 団体) return;
  const 表 = new Map(移した.map((一件) => [`${一件.先}/${一件.記録.id}`, 一件]));
  書く((前) => {
    const 直す = (先, 印) =>
      (前[先] || []).map((一つ) => {
        const 一件 = 一つ && 表.get(`${先}/${一つ.id}`);
        if (!一件 || !一つ[印] || 一つ.syncStatus !== '未同期') return 一つ;
        // まだ送れていない直しがある。捨てた記録（送っているあいだに、戻して直してまた捨てた）は、もう一度移して重ねる。
        // 戻した記録は、続けて 直した項目を送る が送る
        const 控え = (前.直した項目の控え || {})[一つ.id];
        if (控え && 先 === 'trash' && 控え.回 !== (一件.控え || {}).回) return 一つ;
        if (一件.消えていた) return null;
        const { [印]: _外す, 雲に在った: _在った, ...残り } = 一つ;
        if (控え && 先 === 'sessions') return 残り;
        // 手元の中身で入れ直したときに印まで戻すと、送れたあとも「戻し待ち」のままで、次の直しが同期まで送られない
        const 雲の = 印を外す(記録の日時を数に(一件.中身));
        const { lastModified, deletedAt } = 一つ;
        return Object.assign(残り, 雲の, {
          id: 一つ.id,
          archers: 記録の射手を整える(雲の),
          lastModified,
          deletedAt,
          syncStatus: '同期済み',
        });
      });
    return {
      trash: 直す('trash', 'pendingDelete').filter(Boolean),
      sessions: 直す('sessions', 'pendingRestore'),
    };
  });
  for (const { 記録, 先, 控え } of 移した) {
    if (控え) 直した項目の控えを外す(書く, 状態, 記録.id, 控え.回);
    if (先 !== 'sessions' || !(状態().直した項目の控え || {})[記録.id]) continue;
    直した項目を送る(書く, 状態, 団体, 記録.id)
      .then((送った) => {
        if (送った) 直した項目が届いた(書く, 状態, 'sessions', 記録.id, 送った.控え.回, '直した項目の控え');
      })
      .catch((誤り) =>
        console.warn('[移し] 戻した記録の直しを送れませんでした:', 記録.id, 誤り && 誤り.message)
      );
  }
}

/**
 * 送り待ちの移し（捨てた・戻した）を雲へ送る。同じ記録の送り（直した項目も）とは 1 つずつ順に。
 * 部員の端末は 1 件ずつ送る。決まりが 1 件ごとに移す前の文書を見に行くので、まとめると 1 回に見てよい数（20）を超える
 * @param {string[]} ids 記録の id
 * @returns {Promise<void>} 1 件でも送れなければ投げる（印は残り、次の同期でまた送る）
 */
async function 移しを送る(書く, 状態, 団体, ids) {
  const 部員か = 状態().activeRole === 'member';
  const 一組を送る = (組) => async () => {
    if (!組.some((id) => 移し待ち(状態, 団体, id))) return 0;
    // 「直す」の無い役は、中身を変えて移せない（決まり）。断られたら、雲の中身のまま移す
    const 移した = await まとめて移す(状態, 団体, 組, true).catch((誤り) => {
      if (!部員か || !断られたか(誤り)) throw 誤り;
      return まとめて移す(状態, 団体, 組, false);
    });
    移したものを手元に入れる(書く, 状態, 団体, 移した);
    return 移した.filter((一件) => 一件.書くか).length;
  };
  const 組たち = [];
  const 一組の数 = 部員か ? 1 : 50;
  for (let 頭 = 0; 頭 < ids.length; 頭 += 一組の数) 組たち.push(ids.slice(頭, 頭 + 一組の数));
  const 結果たち = await Promise.allSettled(組たち.map((組) => 順番に送る(組, 一組を送る(組))));
  // 変わった印は組ごとに置かず、全部済んでから 1 回だけ置く（だから、取引は素の Firestore で書く）
  if (結果たち.some((結果) => 結果.status === 'fulfilled' && 結果.value)) 記録が変わった印を書く(団体);
  const 失敗 = 結果たち.find((結果) => 結果.status === 'rejected');
  if (失敗) throw 失敗.reason;
}

/**
 * ゴミ箱の記録を、雲から完全に消す。捨てたことをまだ送れていない記録は、雲では記録の置き場に在るので、そちらも消す。
 * そのときは、いったんゴミ箱へ移してから消す。開いているほかの端末には、消えたことがゴミ箱の便りで届く
 * @param {object[]} ごみ箱 消す前の手元のゴミ箱
 */
function 雲から完全に消す(団体, ids, ごみ箱) {
  const 捨て待ち = (ごみ箱 || []).filter(
    (一つ) => 一つ && 一つ.pendingDelete && 一つ.syncStatus === '未同期' && ids.includes(一つ.id)
  );
  const 移す = 分けた一括(Firebaseの器.db);
  const 消す = 分けた一括(Firebaseの器.db);
  for (const 記録 of 捨て待ち) {
    const 中身 = 雲へ書く記録(JSON.parse(JSON.stringify(記録)));
    移す.set(場所(団体, 'trash', 記録.id), 移した先の形('trash', 中身, 記録.deletedAt));
    移す.delete(場所(団体, 'sessions', 記録.id));
    消す.delete(場所(団体, 'sessions', 記録.id)); // 上が断られても（「直す」の無い役で、手元の写しが古い）、消えるように
  }
  ids.forEach((id) => 消す.delete(場所(団体, 'trash', id)));
  移す.commit().catch(() => {});
  const 消した = 消す.commit();
  完全に消したと知らせる(団体, ids); // 閉じている端末には、これで届く
  return 消した;
}

module.exports = { 移しを送る, 捨てた形, 戻した形, 印を外す, 移す前の写しか, 雲から完全に消す };
