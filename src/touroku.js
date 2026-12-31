/**
 * メールのリンクで団体を登録する（2026-12-10 本人）。
 *
 * 前は、メールアドレスとパスワードで認証の口座を先に作り、確認メールのリンクを押してもらってから団体を作った。
 * 確認を済ませずに去ると、口座だけが残り、違うパスワードではそのアドレスで二度と登録できなかった
 *（「このメールアドレスはすでに登録されています」。本番に 3 つ。12/8）。
 *
 * いまは、最初はメールアドレスだけを入れてリンクを送る（Firebase のメールリンクのログイン）。
 * 口座ができるのは、リンクを押した先で「団体を作る」を押したときだけ。何度送り直しても詰まらない。
 * 作りかけの口座（前の作り方で残ったもの）も、リンクで入ってパスワードを決め直せば使える。
 *
 * 団体名・種類・同意は、リンクの住所に入れて運ぶ。別の端末（メールのアプリの中のブラウザなど）でリンクを開いても、
 * 入れ直さずに済む（12/10 本人「うん」）。リンクは本人のメールにしか届かない。
 *
 * 同じブラウザでリンクを開いたときは、元の画面（「メールを送りました」）も、端末の控え（localStorage）に書いた
 * 結果を見て、団体ができた画面へ自動で進む（storage の出来事）。
 */
'use strict';

/** 元の画面が待つ、作った結果の控えの鍵（localStorage） */
const 結果の鍵 = '__登録の結果';
/** 送った時刻の控えの鍵（送り直しを 60 秒あける。localStorage） */
const 送った時刻の鍵 = '__登録のリンクを送った時刻';
/** 送り直すまで待つ秒（続けて押すと Firebase が断る） */
const 送り直しの秒 = 60;

/**
 * リンクで戻ってくる先と、運ぶもの。
 * @param {string} 元 アプリの origin（例 https://kyudoscoremanager.web.app）
 * @param {{ 団体名: string, 種類: string, メール: string }} 中身
 */
function リンクの設定(元, 中身) {
  const 印 = new URLSearchParams({
    touroku: '1',
    d: String((中身 && 中身.団体名) || ''),
    s: String((中身 && 中身.種類) || ''),
    e: String((中身 && 中身.メール) || ''),
  });
  return { url: `${String(元 || '').replace(/\/+$/, '')}/?${印.toString()}`, handleCodeInApp: true };
}

/**
 * 住所が登録のリンクなら、運んできた中身を返す。違えば null。
 * Firebase の頁から戻るとき、住所の後ろに mode=signIn・oobCode などが足される
 */
function リンクを読む(住所) {
  try {
    const 印 = new URL(String(住所 || '')).searchParams;
    if (印.get('touroku') !== '1') return null;
    return {
      団体名: 印.get('d') || '',
      種類: 印.get('s') || '',
      メール: 印.get('e') || '',
      リンクのログインか: 印.get('mode') === 'signIn' && !!印.get('oobCode'),
    };
  } catch {
    return null;
  }
}

/** 住所から登録の印を外した形（読んだあと住所に残さない。再読み込みで同じリンクを使い直さない） */
function 印を外した住所(住所) {
  try {
    const u = new URL(String(住所 || ''));
    for (const 名 of [
      'touroku',
      'd',
      's',
      'e',
      'mode',
      'oobCode',
      'apiKey',
      'lang',
      'continueUrl',
      'tenantId',
    ])
      u.searchParams.delete(名);
    const 問 = u.searchParams.toString();
    return u.pathname + (問 ? '?' + 問 : '') + u.hash;
  } catch {
    return '/';
  }
}

/** あと何秒で送り直せるか（0 なら今すぐ） */
function 送り直しまで(今, 送った時刻) {
  if (!送った時刻) return 0;
  const 経った = (Number(今) - Number(送った時刻 || 0)) / 1000;
  if (!Number.isFinite(経った) || 経った < 0) return 0;
  return Math.max(0, Math.ceil(送り直しの秒 - 経った));
}

/**
 * リンクのメールを送れなかった・リンクで入れなかった理由を、見せてよい日本語にする。
 * 知らせる：使う人の側では直せないので、運営者へ便りを送る（下の 登録の不具合を知らせる）
 */
function リンクの誤りの文(誤り) {
  // 中継が送らないと決めたもの（src/tourokuMail.js）
  if (誤り && 誤り.見せる文) return { 期限切れ: false, 文: 誤り.見せる文 };
  const 符号 = String((誤り && 誤り.code) || '');
  if (/invalid-action-code|expired-action-code/.test(符号))
    // 送り直すと、Firebase は前のリンクを使えなくする（2026-12-28 に検証環境で確かめた）。古いメールを開いた人が送り直しを繰り返さないように
    return {
      期限切れ: true,
      文: '期限が切れたか、もう使われたリンクです。何度か送ったときは、いちばん新しいメールのリンクだけが使えます。',
    };
  if (符号.includes('network-request-failed'))
    return { 期限切れ: false, 文: '電波の良い場所でもう一度お試しください。' };
  // リンクで入ったあと、パスワードを決めるところで証が切れた（決めた返事だけが届かず、送り直しが断られたときなど）。
  // リンクは使い切っているので、押し直しても通らない。送り直してもらう（2026-12-30。前は英語の誤りが出て止まった）
  if (符号.includes('user-token-expired'))
    return {
      期限切れ: true,
      文: '通信が途中で切れました。もう一度メールを送り、届いたリンクから続けてください。',
    };
  if (符号.includes('invalid-email'))
    return {
      期限切れ: true,
      文: 'メールアドレスがリンクと合いません。もう一度、登録の画面からメールを送ってください。',
    };
  if (符号.includes('too-many-requests'))
    return { 期限切れ: false, 文: '続けて送りすぎました。しばらく待ってから、もう一度お試しください。' };
  // 1 日に送れるメールを使い切った（Firebase の無料のプランは 1 日 5 通）。文は本人が選んだもの（2026-12-23）
  if (符号.includes('quota-exceeded'))
    return {
      期限切れ: false,
      使い切り: true,
      知らせる: true,
      文: '今日はもうメールを送れません。「Google で作る」なら、いますぐ作れます。メールで作るときは、明日もう一度お試しください。',
    };
  return {
    期限切れ: false,
    知らせる: true,
    文: '登録を続けられませんでした。時間を置いてもう一度お試しください。',
  };
}

/**
 * 登録のメールを送れなかったことを、不具合の便りで運営者に知らせる（2026-12-23。1 日 5 通を使い切っても、だれも気づけなかった）。
 *
 * 便りの決まり（firestore.rules の errorReports）は、ログインしていない人を断る。断られた便りは端末に貯まり、入れたときに
 * 出し直すが（App.js）、登録をあきらめた人は二度と入らない。匿名で入って送り、その口座をすぐ消す
 *（片付け方は src/groupLogin.js の 部員として入る と同じ。ほかの人に変わっていたら触らない）。どこで転んでも投げない。
 *
 * @param {{ FirebaseAuth: any, auth: any, 送る?: Function }} 道具 送る は検査用
 */
async function 登録の不具合を知らせる({ FirebaseAuth, auth, 送る }, 誤り) {
  let 匿名の人 = null;
  try {
    if (!auth.currentUser) {
      await FirebaseAuth.signInAnonymously(auth);
      匿名の人 = auth.currentUser;
    }
  } catch {
    /* 入れなくても下で送る（端末に貯まる） */
  }
  try {
    await (送る || require('./errorReporter').不具合を送る)('登録のメール', 誤り);
  } catch {
    /* 知らせられなくても、登録の画面は止めない */
  }
  if (!匿名の人 || auth.currentUser !== 匿名の人) return;
  try {
    await FirebaseAuth.deleteUser(匿名の人);
  } catch {
    await Promise.resolve()
      .then(() => FirebaseAuth.signOut(auth))
      .catch(() => {});
  }
}

/** 登録のメールを送れなかったときの文。Firebase は、点が続くアドレス・@ のすぐ前が点のアドレス（昔の携帯に多い）を受け付けない */
function 送れなかった文(誤り) {
  if (String((誤り && 誤り.code) || '').includes('invalid-email'))
    return 'このメールアドレスには登録のメールを送れません。入れまちがいがないか確かめてください。点が続くアドレスと、@ のすぐ前が点のアドレスは使えないので、別のメールアドレスをお使いください。';
  return リンクの誤りの文(誤り).文;
}

/* ── メールのリンクを押した先（src/MailLinkScreen.js・App.js）── */
const 扱う種類 = ['verifyEmail', 'resetPassword', 'verifyAndChangeEmail', 'recoverEmail', 'signIn'];

/** 住所がメールのリンクなら { 種類, 符号, 戻り先, 印 } を返す。違えば null */
function メールのリンクを読む(住所) {
  try {
    const u = new URL(String(住所 || ''));
    const 種類 = u.searchParams.get('mode');
    const 符号 = u.searchParams.get('oobCode');
    if (!種類 || !符号 || !扱う種類.includes(種類)) return null;
    return { 種類, 符号, 戻り先: u.searchParams.get('continueUrl') || '', 印: u.searchParams };
  } catch {
    return null;
  }
}

/**
 * 団体の登録のリンク（signIn）は、戻り先（同じ住所の ?touroku=1&…）にリンクの印を足して移す。
 * 戻り先が別の住所なら移さない（他所へ飛ばす道にしない）。移す先を返す（移さないなら null）
 */
function 登録の続きの住所(読んだ, 今の元) {
  if (!読んだ || 読んだ.種類 !== 'signIn' || !読んだ.戻り先) return null;
  try {
    const 先 = new URL(読んだ.戻り先);
    if (先.origin !== 今の元) return null;
    for (const 名 of ['mode', 'oobCode', 'apiKey', 'lang']) {
      const 値 = 読んだ.印.get(名);
      if (値) 先.searchParams.set(名, 値);
    }
    return 先.toString();
  } catch {
    return null;
  }
}

/**
 * 「Google で作る」で選んだメールの団体がもうあって、作らずにその団体に入ったときの知らせ（2026-12-13 本人「出す」）。
 * メールのリンクで作る道の「もう団体があります」と同じく、黙って入らない（新しく作ったつもりで、前の団体に記録を付けないように）。
 * 団体名は読めたときだけ添える
 */
function Googleでもう団体がある文({ 団体ID, 団体名 } = {}) {
  const 番号 = 団体ID ? `団体ID ${団体ID}` : '';
  const 名 = 団体名 ? `「${団体名}」` : '';
  const 括弧 = 番号 || 名 ? `（${番号}${名}）` : '';
  return `このメールアドレスの団体${括弧}がもうあるので、新しくは作らずにその団体に入りました。1 つのメールアドレスで作れる団体は 1 つです。`;
}

/**
 * 団体の帳面（group_accounts）を作ったあとの、同意の記録が書けなかったときの片付け。帳面 → 口座の順に消す。
 * 前は口座だけを消していて、帳面が残った。同じメールで作り直すと「もう団体があります」と出るのに、口座が無いので
 * 入れなかった（2027-01-01）。帳面を消せなかったら、口座は残す（団体IDとパスワードで入れるように）
 * @param {{ 帳面を消す: () => Promise<any>, 口座を消す: () => Promise<any> }} 手
 */
async function 作りかけを片付ける({ 帳面を消す, 口座を消す }) {
  try {
    await 帳面を消す();
    await 口座を消す();
  } catch {
    /* 消せなくても、元の失敗をそのまま伝える */
  }
}

module.exports = {
  作りかけを片付ける,
  メールのリンクを読む,
  登録の続きの住所,
  結果の鍵,
  送った時刻の鍵,
  送り直しの秒,
  リンクの設定,
  リンクを読む,
  印を外した住所,
  送り直しまで,
  リンクの誤りの文,
  登録の不具合を知らせる,
  送れなかった文,
  Googleでもう団体がある文,
};
