'use strict';

/**
 * 完全に消した記録を、ほかの端末に知らせる（2027-01-01 本人「この形で直してよい」）。
 *
 * 差分の同期は「前に見たあとに変わった文書」だけを読むので、記録もゴミ箱も空になったものは出てこない。直近 30 日の記録は
 * 見張りが丸ごと見ていて分かるが、それより前の記録は、閉じていた端末の履歴と分析に、7 日ごとの全件のそろえ直しまで残った。
 * そこで完全に消した端末が、記録の id だけを書いた知らせ（groups/{団体}/changes/kieta-… の at と ids）を残し、ほかの端末は
 * 差分の同期のときに、前に見たあとの知らせだけを読む（知らせが無くても読み取り 1 回）。
 * 知らせだけでは外さない。その id が本当に雲に無いかを聞いてから外す（完全に消したあとに、ほかの端末が戻したものがある）
 */
const {
  Firestore,
  素のFirestore,
  Firebaseの器,
  idで記録を取る,
  雲から読んだか,
  場,
  同期規則,
} = require('./storeShared');
const 役の決まり = require('./yaku');
const 自分の記録 = require('./jibunKiroku');

const 頭の字 = 'kieta-';
/** 1 つの知らせに書く id の数（決まりも同じ数まで） */
const 知らせの上限 = 300;
/** 中継に id で聞ける数（src/jibunKiroku.js の idの数） */
const 中継に聞く数 = 5;
/**
 * 5 分ごとの同期で見るのは、前に見てからこれだけたったときだけ（読み取りを増やさない）。開いているあいだはゴミ箱の見張りで
 * 届くので、要るのは、開いたまま眠っていた端末が起きたとき
 */
const 時計で見る間 = 60 * 60 * 1000;
const 時計で見るか = (団体) => {
  const 前 = 場.消えた知らせを見た;
  return !(前 && 前.団体 === 団体 && Date.now() - 前.時刻 < 時計で見る間);
};

/** 完全に消したことを雲に残す。圏外なら Firestore が溜めて、つながったら送る。書けなくても（決まりが前の版など）前と同じになるだけ */
function 完全に消したと知らせる(団体, ids) {
  const 知らせる = [...new Set((ids || []).filter((id) => typeof id === 'string' && id))];
  for (let 頭 = 0; 頭 < 知らせる.length; 頭 += 知らせの上限) {
    const 番 = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try {
      素のFirestore
        .setDoc(素のFirestore.doc(Firebaseの器.db, `groups/${団体}/changes`, 頭の字 + 番), {
          at: 素のFirestore.serverTimestamp(),
          ids: 知らせる.slice(頭, 頭 + 知らせの上限),
        })
        .catch(() => {});
    } catch {
      /* 知らせは無くてもよい（7 日ごとの全件のそろえ直しで届く） */
    }
  }
}

/**
 * どこまで知らせを見たか（サーバーの時刻・ミリ秒）。まだ決めていない端末（全件をそろえたばかり・前の版の控え）は、記録の
 * 境目から始める。記録の境目は、記録を読んだときに在った文書の時刻なので、それより後に消えたものを見落とさない
 */
const 知らせの境目 = (境目) => Number((境目 && (境目.消えた ?? 境目.記録)) || 0);
const 知らせの境目も = (境目) => ({ ...境目, 消えた: 知らせの境目(境目) });

/** その id のうち、雲に無いもの。端末の控えからの答えで決められないときは null */
async function 雲に無いid(状態, 団体, ids) {
  if (役の決まり.自分の分だけか(状態())) {
    // 記録を直接読めない役は中継に聞く。外す には、雲に無い記録と、その人の写っていない記録が入る（どちらも端末に要らない）
    const 無い = [];
    for (let 頭 = 0; 頭 < ids.length; 頭 += 中継に聞く数)
      無い.push(...(await 自分の記録.idで取る({ 団体, ids: ids.slice(頭, 頭 + 中継に聞く数) })).外す);
    return new Set(無い);
  }
  const 返り = await idで記録を取る(Firestore.collection(Firebaseの器.db, `groups/${団体}/sessions`), ids);
  if (!返り.雲から) return null;
  const 在る = new Set(返り.文書たち.map((文書) => 文書.id));
  return new Set(ids.filter((id) => !在る.has(id)));
}

/**
 * ほかの端末が完全に消した記録を、手元の履歴から外す。差分の同期のあとに呼ぶ（同期の終わりは待たせない）
 * @param {object|null} 始めの境目 この同期を始めたときの 雲の境目
 */
async function 完全に消された記録を外す(書く, 状態, 団体, 始めの境目) {
  // 部員（自分）の中継の答えには「その人の写っていない記録」も入るので、同じ団体で入り方が替わったときも捨てる
  const 入っている人 = () => [状態().activeGroupId, 状態().activeRole, 状態().myMemberId].join('|');
  const 始めた人 = 入っている人();
  const いまも = () => 状態().activeGroupId === 団体 && 入っている人() === 始めた人;
  const 前 = 知らせの境目(始めの境目);
  const 返り = await Firestore.getDocs(
    Firestore.query(
      Firestore.collection(Firebaseの器.db, `groups/${団体}/changes`),
      Firestore.where('at', '>=', Firestore.Timestamp.fromMillis(前 + 1))
    )
  );
  if (!いまも() || !雲から読んだか(返り)) return;
  場.消えた知らせを見た = { 団体, 時刻: Date.now() };
  const 消えた = new Set();
  let 新しい境目 = 前;
  返り.forEach((文書) => {
    if (!文書.id.startsWith(頭の字)) return; // 記録が変わった印（changes/sessions）
    const { at, ids } = 文書.data();
    新しい境目 = Math.max(新しい境目, 同期規則.toMillis(at));
    if (Array.isArray(ids)) ids.forEach((id) => 消えた.add(id));
  });
  // 手元に在って、送るものの無い記録だけ。まだ送れていない直しがあれば、前と同じく送る道に任せる
  const 外せる = (記録) =>
    記録 &&
    消えた.has(記録.id) &&
    記録.syncStatus === '同期済み' &&
    !(状態().直した項目の控え || {})[記録.id] &&
    !状態()._pendingUpdateTimers[記録.id];
  const 直した時 = (記録) => 同期規則.toMillis(記録.lastModified);
  const 聞く = new Map((状態().sessions || []).filter(外せる).map((記録) => [記録.id, 直した時(記録)]));
  if (聞く.size) {
    const 無い = await 雲に無いid(状態, 団体, [...聞く.keys()]);
    if (!いまも() || !無い) return;
    // 聞いているあいだに替わった記録（ほかの端末が戻した・この端末が直した）は、雲の答えが古い。次の同期で聞き直す
    const 替わった = (記録) => 聞く.has(記録.id) && 直した時(記録) !== 聞く.get(記録.id);
    if ((状態().sessions || []).some((記録) => 記録 && 替わった(記録))) return;
    if (無い.size) {
      console.log(`[Store] ほかの端末が完全に消した記録 ${無い.size} 件を手元から外します`);
      書く((今) => ({ sessions: 今.sessions.filter((記録) => !外せる(記録) || !無い.has(記録.id)) }));
    }
  }
  if (新しい境目 > 前)
    書く((今) =>
      今.雲の境目 && 今.雲の境目.団体 === 団体
        ? { 雲の境目: { ...今.雲の境目, 消えた: Math.max(知らせの境目(今.雲の境目), 新しい境目) } }
        : {}
    );
}

module.exports = {
  完全に消したと知らせる,
  完全に消された記録を外す,
  時計で見るか,
  知らせの境目,
  知らせの境目も,
};
