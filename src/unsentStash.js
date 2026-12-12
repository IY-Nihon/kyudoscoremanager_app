/**
 * ログアウトしても、送れていない記録を端末に残しておく控え。
 *
 * ■ なぜ要るか
 * 2026-10-17、接続の設定が違う束を配信してしまい、本番の端末のログインが外れた。
 * 「ログアウトしてもう一度ログイン」の案内どおりに抜けたところ、送れていない記録
 * （部内戦 27 人分）が、ログアウトで手元の記録ごと消えた。ログインが外れていると
 * 送ることもできないので、消すしか選べなかった。
 *
 * ログアウトのときは、送れていないもの（syncStatus が 未同期）だけを団体ごとに
 * 取っておき、次に同じ団体で入ったときに手元へ戻して送り直す。別の団体で入ったときは
 * 戻さない（記録が混ざる）。
 *
 * 店（useScoreStore の setAuth）から使う。画面を動かさずに検査するため切り出してある。
 */
'use strict';

const 種類 = ['sessions', 'members', 'alumni', 'trash'];
const 未同期 = '未同期';
// 直した項目の控え（店の鍵）と、その控えが指すもの（種類）。控えた中身と一緒に退避して、戻すときに戻す。
// 無いと、戻した記録・メンバーが「雲にまだ無いもの」に見えて丸ごと上書きで送られ、ログアウトしているあいだに
// ほかの端末が直した項目を古い写しで戻した（12/12 の点検。storeShared の 直した項目を控える）
const 控えの種類 = { 直した項目の控え: 'sessions', 直したメンバーの項目: 'members' };

/** 店の直した項目の控えのうち、一覧にあるものの分だけを抜き出す */
function 控えの分(表, 一覧) {
  const 出 = {};
  const 元 = 表 && typeof 表 === 'object' ? 表 : {};
  for (const 一つ of 一覧 || []) if (一つ && 一つ.id && 元[一つ.id]) 出[一つ.id] = 元[一つ.id];
  return 出;
}

/**
 * 控えの鍵。団体の見える ID（個人ログインでも同じになる）と、入り方（group / member）。
 * 入り方も分けるのは、団体で入って残した記録を個人ログインで送ると決まりに断られ、
 * 断られるたびにログインし直しの窓が出続けるため
 */
function 控えの鍵(公開の団体ID, 団体ID, 役割, 部員ID) {
  const id = String(公開の団体ID || 団体ID || '').toUpperCase();
  if (!id) return null;
  const 入り方 = 役割 || 'group';
  // 個人ログインは本人ごとに分ける（2026-12-04）。同じ端末で別のメンバーが入っても、前の人の記録をその人の名で送らない。
  // 本人の分からない呼び方（前の版の控え）は前の形の鍵のまま
  return 入り方 === 'member' && 部員ID ? `${id}:member:${部員ID}` : `${id}:${入り方}`;
}

/** 送れていないものだけを抜き出す */
function 送れていないもの(状態) {
  const 出 = {};
  for (const 種 of 種類) {
    const 一覧 = Array.isArray(状態 && 状態[種]) ? 状態[種] : [];
    出[種] = 一覧.filter((一つ) => 一つ && 一つ.id && 未同期 === 一つ.syncStatus);
  }
  return 出;
}

/** 控えに何件あるか */
function 件数(箱) {
  return 箱 ? 種類.reduce((和, 種) => 和 + (Array.isArray(箱[種]) ? 箱[種].length : 0), 0) : 0;
}

/** id で重ねる。同じ id は新しいほう（lastModified）を残す */
function 重ねる(前, 後) {
  const 表 = new Map();
  for (const 一つ of [...(前 || []), ...(後 || [])]) {
    if (!一つ || !一つ.id) continue;
    const 既 = 表.get(一つ.id);
    if (!既 || (Number(一つ.lastModified) || 0) >= (Number(既.lastModified) || 0)) 表.set(一つ.id, 一つ);
  }
  return [...表.values()];
}

/**
 * ログアウトの直前に呼ぶ。送れていないものを控えに足した、新しい控えを返す。
 * 送れていないものが無ければ、控えはそのまま。
 */
function 控えに入れる(控え, 鍵, 状態) {
  const 元 = 控え && typeof 控え === 'object' ? 控え : {};
  if (!鍵) return 元;
  const 足す = 送れていないもの(状態);
  if (!件数(足す)) return 元;
  const 前 = 元[鍵] || {};
  const 箱 = { 退避した時刻: Date.now() };
  for (const 種 of 種類) 箱[種] = 重ねる(前[種], 足す[種]);
  for (const [店の鍵, 種] of Object.entries(控えの種類)) {
    const 分 = Object.assign({}, 前[店の鍵] || {}, 控えの分(状態 && 状態[店の鍵], 足す[種]));
    if (Object.keys(分).length) 箱[店の鍵] = 分;
  }
  return Object.assign({}, 元, { [鍵]: 箱 });
}

/**
 * 入った直後に呼ぶ。その団体の控えがあれば手元へ重ね、控えからは外す。
 * 戻したものは 未同期 のまま（次の同期で送られる）。手元に同じ id があれば新しいほうを残す。
 * 選ぶ（(種, 一つ) => boolean）を渡すと、選んだものだけを戻し、ほかは同じ鍵の控えに残す
 * 返り値: { 控え, 手元: { sessions, members, alumni, trash } | null, 戻した数 }
 */
function 控えを戻す(控え, 鍵, 状態, 選ぶ) {
  const 元 = 控え && typeof 控え === 'object' ? 控え : {};
  const 箱 = 鍵 ? 元[鍵] : null;
  if (!箱 || !件数(箱)) return { 控え: 元, 手元: null, 戻した数: 0 };
  const 戻す箱 = {};
  const 残す箱 = { 退避した時刻: 箱.退避した時刻 };
  for (const 種 of 種類) {
    const 一覧 = Array.isArray(箱[種]) ? 箱[種] : [];
    戻す箱[種] = typeof 選ぶ === 'function' ? 一覧.filter((一つ) => 選ぶ(種, 一つ)) : 一覧;
    残す箱[種] = typeof 選ぶ === 'function' ? 一覧.filter((一つ) => !選ぶ(種, 一つ)) : [];
  }
  if (!件数(戻す箱)) return { 控え: 元, 手元: null, 戻した数: 0 };
  const 手元 = {};
  const 勝った = {};
  for (const 種 of 種類) {
    const 戻すもの = 戻す箱[種].map((一つ) => Object.assign({}, 一つ, { syncStatus: 未同期 }));
    手元[種] = 重ねる(Array.isArray(状態 && 状態[種]) ? 状態[種] : [], 戻すもの);
    // 手元のほうが新しくて控えの中身が捨てられたものは、直した項目の控えも戻さない
    const 残った = new Set(手元[種]);
    勝った[種] = 戻すもの.filter((一つ) => 残った.has(一つ));
  }
  // 直した項目の控えも、戻したものの分を手元の控えへ戻す（残すものの分は控えに残す）
  for (const [店の鍵, 種] of Object.entries(控えの種類)) {
    if (!箱[店の鍵]) continue;
    const 戻す分 = 控えの分(箱[店の鍵], 勝った[種]);
    const 残す分 = 控えの分(箱[店の鍵], 残す箱[種]);
    if (Object.keys(戻す分).length)
      手元[店の鍵] = Object.assign({}, (状態 && 状態[店の鍵]) || {}, 戻す分);
    if (Object.keys(残す分).length) 残す箱[店の鍵] = 残す分;
  }
  const 残り = Object.assign({}, 元);
  if (件数(残す箱)) 残り[鍵] = 残す箱;
  else delete 残り[鍵];
  return { 控え: 残り, 手元, 戻した数: 件数(戻す箱) };
}

/**
 * 前の版（12/4 より前）の個人ログインの控え（鍵「団体:member」）は、本人を分けていない。同じ端末で別のメンバーが
 * 残した記録が混ざっていることがある。入った本人には、本人が作った記録（createdBy）と本人の名簿の行だけを戻す
 *（ほかの人の記録を送ると、決まりが断り続けて入り直しの窓が出続ける）。残りは、その人か団体アカウントが入ったときに戻す
 * @param {string} 部員ID 今入っている人
 */
const 前の形の控えから本人の分 = (部員ID) => (種, 一つ) => {
  const 自分 = String(部員ID || '');
  if (!自分 || !一つ) return false;
  if (種 === 'sessions' || 種 === 'trash') return String(一つ.createdBy || '') === 自分;
  if (種 === 'members') return String(一つ.id || '') === 自分;
  return false;
};

module.exports = { 控えの鍵, 控えに入れる, 控えを戻す, 前の形の控えから本人の分, 件数, 送れていないもの };
