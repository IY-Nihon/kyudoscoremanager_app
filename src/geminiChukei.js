/**
 * Gemini の中継への出入口。
 *
 * ■ なぜ
 *   Gemini の鍵をアプリに持たせると、配った束から鍵が抜ける（Expo は
 *   EXPO_PUBLIC_ の値を束に焼き込む）。鍵は中継（Cloudflare Workers、
 *   別フォルダー kyudo-chukei）の secret にだけ置き、アプリは Firebase の
 *   ログインの証（ID トークン）を付けて中継を呼ぶ。中継が証を確かめてから
 *   鍵を付けて Gemini へ流す。
 *
 * ■ 使い方
 *   ・SDK（@google/generative-ai）… getGenerativeModel(params, await SDKの設定())
 *     baseUrl を中継に向け、Authorization を足す。鍵の引数は飾り（中継が付け替える）
 *   ・fetch で直接 … 中継へfetch('/v1beta/models/gemini-3.6-flash:generateContent', { … })
 *
 * ■ 添えるもの（2026-11-04）
 *   ・X-Kyudo-Group … 入っている団体。中継はその人の証で groups/{団体} を 1 回読むだけで、通してよいかを決める
 *     （前は米国の Firestore を 2 回続けて読んでいた）
 *   ・X-Firebase-AppCheck … App Check の印。中継が数える（強制は中継の APPCHECK_MODE）。取れなければ付けない
 *
 * ■ 証
 *   団体は email/password、部員は匿名の sign-in で、どちらも currentUser を持つ。
 *   ID トークンは1時間で切れるが getIdToken() が要るときだけ取り直す（毎回呼んで
 *   よい。手元に生きた証があればそれを返す）。それでも中継が 401（証が正しくない・切れている）を
 *   返したら、中継へfetch は証を取り直して 1 回だけ送り直す（端末の時計のずれ・切れる間際に取った証）。
 *   ほかの断り（502・通信の誤りなど）は送り直さない。中継が模型を替えながら待つので、重ねると枠を使い切る
 */
'use strict';

const 中継のURL = String(process.env.EXPO_PUBLIC_GEMINI_CHUKEI_URL || '')
  .trim()
  .replace(/\/+$/, '');

/** 中継の宛先が設定されているか（無ければ AI 機能は使えない） */
// お試しの間は中継を使わない（本番と枠を共有している。src/otameshi.js）
const 中継がある = () => !!中継のURL && !require('./otameshi').お試し中();

/** いまログインしている人の証。ログインしていなければ null。取り直す … 手元の証を使わず取り直す */
async function ログインの証(取り直す = false) {
  let auth;
  try {
    auth = require('./db').auth;
  } catch {
    return null;
  }
  // 開いてすぐは、ログインの復元（端末の控えから読む）が終わっておらず currentUser が空のことがある。
  // そのまま断ると、ログインしているのに「ログインし直して」と出る（E2E で開いてすぐ送ると、ときどき落ちていた。
  // 2026-10-05）。復元が終わるのを待ってから（長くても 5 秒）、もう一度見る
  if (auth && !auth.currentUser && typeof auth.authStateReady === 'function') {
    try {
      await Promise.race([auth.authStateReady(), new Promise((r) => setTimeout(r, 5000))]);
    } catch {
      // 待てなければ、そのまま見る
    }
  }
  const 人 = auth && auth.currentUser;
  if (!人 || typeof 人.getIdToken !== 'function') return null;
  try {
    return await 人.getIdToken(取り直す);
  } catch (誤り) {
    // 電波が無いと、切れた証を取り直せない（auth/network-request-failed）。ログインしていないのではないので、通信の誤りの
    // まま投げる（受ける側はみな network の字で「電波の良い場所で」と出す）。前は null を返し、AI チャットが電波の無い所で
    // 「ログインし直してから」と出していた（本番の不具合の便りで 4 通。11/12〜17 のどれも電波が無かった）
    if (/network-request-failed/.test(String((誤り && (誤り.code || 誤り.message)) || ''))) throw 誤り;
    return null;
  }
}

/** 入っている団体（groups の鍵）。中継が通してよいかを 1 回で決めるのに使う */
function 入っている団体() {
  try {
    const 団体 = require('./useScoreStore').useScoreStore.getState().activeGroupId;
    return typeof 団体 === 'string' && /^[0-9A-Za-z_-]{1,64}$/.test(団体) ? 団体 : '';
  } catch {
    return '';
  }
}

/**
 * App Check の印。取れなければ空（中継は数えるだけ。強制していれば中継が断る）。
 * 印は SDK が控えていて、切れる前に取り直している（待つのは ふつう 3 秒まで）
 */
async function AppCheckの印(待つ長さ = 3000) {
  try {
    const 器 = require('./db').appCheck;
    if (!器) return '';
    const { getToken } = require('firebase/app-check');
    const 返り = await Promise.race([
      getToken(器, false),
      new Promise((解く) => setTimeout(() => 解く(null), 待つ長さ)),
    ]);
    return (返り && 返り.token) || '';
  } catch {
    return '';
  }
}

/** 中継へ添える見出し（証のほか）。印の待ち … App Check の印を待つ長さ（ミリ秒） */
async function 添える見出し(印の待ち) {
  const 団体 = 入っている団体();
  const 印 = await AppCheckの印(印の待ち);
  return { ...(団体 ? { 'X-Kyudo-Group': 団体 } : {}), ...(印 ? { 'X-Firebase-AppCheck': 印 } : {}) };
}

/** 印で送り直すときに待つ長さ。開いてすぐは reCAPTCHA を読み込んで印を取るまで、電波が弱いと 3 秒を超える */
const 印を待つ長さ = 15000;

/** 中継が App Check の印で断ったか（401 と 印: 'appcheck'。体は写しで読む） */
async function 印で断られたか(返り) {
  if (!返り || 返り.status !== 401 || typeof 返り.clone !== 'function') return false;
  try {
    const 中身 = await 返り.clone().json();
    return !!中身 && 中身.印 === 'appcheck';
  } catch {
    return false;
  }
}

/** SDK の誤りが、中継に証・App Check の印で断られたもの（401）か */
const 証で断られたか = (誤り) =>
  !!誤り && (誤り.status === 401 || /\b401\b/.test(String(誤り.message || '')));

/**
 * SDK の getGenerativeModel / sendMessage に渡す requestOptions。
 * 取り直す … 401 で断られたあと。証を作り直し、App Check の印も長めに待つ（中継へfetch の送り直しと同じ。SDK の道には
 * 送り直しが無く、電波の弱い所で開いてすぐ使うと、そのまま失敗していた。2027-01-02）
 */
async function SDKの設定(取り直す = false) {
  if (!中継がある())
    throw new Error(
      'AI機能の設定が見つかりません。運営者（kyudoteamscorenote.dev@gmail.com）にお知らせください。'
    );
  const [証, 見出し] = await Promise.all(
    取り直す ? [ログインの証(true), 添える見出し(印を待つ長さ)] : [ログインの証(), 添える見出し()]
  );
  if (!証) throw new Error('ログインしていないため、AI機能を使えません。');
  return { baseUrl: 中継のURL, customHeaders: { Authorization: 'Bearer ' + 証, ...見出し } };
}

/**
 * 中継へ fetch する。道は Gemini の REST と同じ（/v1beta/models/… ）。
 * 中継が受けるのは一覧と generateContent（と流し読み）だけ
 */
async function 中継へfetch(道, init) {
  // AI でない呼び出し（ログイン・合言葉・期限の延長・改善の控えなど）は、答えが来ないまま待ち続けないよう区切る。
  // 呼ぶ側が signal を渡したときと、AI（/v1beta。長く待つことがある）には付けない（12/31）
  if (
    !道.startsWith('/v1beta') &&
    !(init && init.signal) &&
    typeof AbortSignal !== 'undefined' &&
    AbortSignal.timeout
  )
    init = { ...(init || {}), signal: AbortSignal.timeout(道.startsWith('/hozon') ? 120000 : 30000) };
  if (!中継がある())
    throw new Error(
      'AI機能の設定が見つかりません。運営者（kyudoteamscorenote.dev@gmail.com）にお知らせください。'
    );
  const [証, 見出し] = await Promise.all([ログインの証(), 添える見出し()]);
  if (!証) throw new Error('ログインしていないため、AI機能を使えません。');
  const 送る = (今の証, 今の見出し = 見出し) => {
    const 頭 = new Headers((init && init.headers) || {});
    for (const [鍵, 値] of Object.entries(今の見出し)) if (!頭.has(鍵)) 頭.set(鍵, 値);
    頭.set('Authorization', 'Bearer ' + 今の証);
    return fetch(中継のURL + (道.startsWith('/') ? 道 : '/' + 道), { ...(init || {}), headers: 頭 });
  };
  const 返り = await 送る(証);
  // App Check の印が間に合わなかった（3 秒で取れずに付けなかった・付けた印が切れていた）。中継は強いているので断る。
  // 印を長めに待ち、前と違う印が取れたら 1 回だけ送り直す（11/20 の見直し：部員（自分）の端末は開いてすぐ /jibun を呼ぶ）
  if (await 印で断られたか(返り)) {
    const 新しい見出し = await 添える見出し(印を待つ長さ);
    const 新しい印 = 新しい見出し['X-Firebase-AppCheck'];
    if (新しい印 && 新しい印 !== 見出し['X-Firebase-AppCheck']) return 送る(証, 新しい見出し);
    return 返り;
  }
  // 証が切れていた。取り直して 1 回だけ送り直す（同じ証しか取れなければ、送り直しても同じなので返す）
  if (返り && 返り.status === 401) {
    const 新しい証 = await ログインの証(true);
    if (新しい証 && 新しい証 !== 証) return 送る(新しい証);
  }
  return 返り;
}

/** これより長くかかった呼び出しは、中継がもう待ちきったものとして送り直さない（ミリ秒） */
const 待ちきった長さ = 60 * 1000;

/**
 * 中継がもう待ちきった誤りか（送り直さない）。中継は模型を替え・混んだら 2・4・8 秒待ち、最後の模型の 1 回の呼び出しが
 * 95 秒たっても答えの頭が来なければ「締め切り」の文の 503 を返す（kyudo-chukei の 締め切りの返事・一回の上限）。そのあと
 * アプリが 3 秒・10 秒と待って送り直すと、Gemini が答えない日は何分も待たせる（11/20 本人「1 回ごとに 95 秒」）。
 * 締め切りの文が無くても、1 回に 60 秒以上かかったなら中継が待ちきっている
 * @param {any} 誤り
 * @param {number} [始めた] 呼び出しを始めた時刻（ミリ秒）
 * @param {number} [今]
 */
function 待ちきったか(誤り, 始めた, 今 = Date.now()) {
  if (/締め切り/.test(String((誤り && 誤り.message) || 誤り || ''))) return true;
  return Number.isFinite(始めた) && 今 - 始めた >= 待ちきった長さ;
}

module.exports = {
  中継のURL,
  中継がある,
  入っている団体,
  ログインの証,
  SDKの設定,
  証で断られたか,
  中継へfetch,
  添える見出し,
  待ちきったか,
};
