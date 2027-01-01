'use strict';

/**
 * 運営からの印：画面の上に出す帯・止めているもの・配信なしのお知らせ（2026-12-23）。
 * 障害の日や混んだ日に、アプリを配り直さずに知らせる・止めるため。中継（kyudo-chukei）の GET /shirase を読む。
 * 帯は src/ShiraseObi.js、お知らせの窓は src/WhatsNewModal.js、止めたときの案内は、それぞれの入口
 * （AI のチャット・写真・予定表、ライブ記録、団体の登録。あとの 2 つは 2026-12-24）が出す。
 *
 * ■ 読めないときは、今までどおり
 *   電波が無い・中継が古い・答えの形が違うときは、前に読めた印のまま。いちども読めていなければ、帯も止めも無い。
 * ■ 終わりは中継の時計で見る
 *   端末の時計が狂っていると、帯が出ない・いつまでも消えない・AI がずっと使えない、になる。答えに付いてくる
 *   中継の時刻とのずれを覚えておく。
 * ■ 1 つの団体だけへのお知らせ（2026-12-25 本人）
 *   団体の文書の notice（運営者だけが書ける）で届く。/shirase はだれでも読めるので、団体の名を載せられない。
 *   店が受けて（団体のお知らせ）、帯がもう 1 本出る。
 * ■ だれが止めるか
 *   AI は中継も断る。ライブ記録と団体の登録は中継を通らないので、ここで見て止める（登録は firestore.rules も断る）。
 *   ライブの止めに 切る が付いていれば、いま続いているライブも終わらせる（2026-12-25。src/storeLive.js）。
 */

const 読む間隔 = 10 * 60 * 1000;
/** 戻ってきたとき・時計が鳴ったときに、前に読めてからこれだけたっていれば読む */
const 読み直す間隔 = 5 * 60 * 1000;
/** ライブのあいだ・ライブの入口を開いたとき */
const ライブ中の間隔 = 3 * 60 * 1000;
const 入口の間隔 = 60 * 1000;
/** 読めなかったときに、初めに空ける間 */
const やり直しの間 = 30 * 1000;
const 待つ長さ = 5000;
/** 帯の出入りは、指がこれだけ止まってから（次の帯） */
const 指が止まる長さ = 5000;
/** 止められるもの（中継の src/unei.mjs の 止めるもの と同じ） */
const 止めるもの = ['チャット', '写真', 'ライブ', '登録'];
/** @typedef {'チャット'|'写真'|'予定表'|'ライブ'|'登録'} 止めの名 */

let 印 = null;
let 読めた時刻 = 0;
const 聞き手 = new Set();

const 終わり = (x) => (x && typeof x === 'object' ? { まで: Number.isFinite(x.まで) ? x.まで : null } : null);
/** 切る … いま続いているライブも終わらせる（中継は、ライブ記録にだけ付ける） */
const 止めの形 = (x) => (x && x.切る === true ? { ...終わり(x), 切る: true } : 終わり(x));

/**
 * 中継の答えを、使える形にする。中継の時刻が無ければ（古い中継・別のものの答え）null。形の違うところは捨てる
 * @returns {{帯: {id: string, 文: string, 種: string, まで: number|null}|null, 止め: Record<string, {まで: number|null, 切る?: true}|null>, お知らせ: {id: string, at: number, 題: string, 点: string[]}[], ずれ: number}|null}
 */
function 印を整える(中身, 端末の今) {
  if (!中身 || !Number.isFinite(中身.今)) return null;
  const { 帯, 止め, お知らせ } = 中身;
  return {
    帯:
      帯 && typeof 帯.id === 'string' && typeof 帯.文 === 'string' && 帯.文
        ? { id: 帯.id, 文: 帯.文, 種: 帯.種 === '困りごと' ? '困りごと' : 'お知らせ', まで: 終わり(帯).まで }
        : null,
    止め: Object.fromEntries(止めるもの.map((何) => [何, 止めの形(止め && 止め[何])])),
    お知らせ: (Array.isArray(お知らせ) ? お知らせ : [])
      .filter(
        (x) =>
          x &&
          typeof x.id === 'string' &&
          Number.isFinite(x.at) &&
          typeof x.題 === 'string' &&
          Array.isArray(x.点)
      )
      .map(({ id, at, 題, 点 }) => ({ id, at, 題, 点: 点.filter((字) => typeof 字 === 'string') })),
    ずれ: 中身.今 - 端末の今,
  };
}

/** 中継の時計での今 */
const 中継の今 = (今) => 今 + (印 ? 印.ずれ : 0);
const まだか = (物, 今) => !!物 && (物.まで === null || 物.まで > 中継の今(今));

/** 出してよい帯。無い・終わっているなら null */
function 今の帯(今 = Date.now()) {
  if (!印 || !まだか(印.帯, 今)) return null;
  const { id, 文, 種 } = 印.帯;
  return { id, 文, 種 };
}

/** 1 つの団体だけへの帯の上に添える。部の役にも「運営」があるので、アプリの名を付ける */
const だれから = '弓道部的中ノートの運営者から、この団体へ';
/**
 * この団体だけへのお知らせの帯。無い・終わっている・形が違うなら null。
 * 宛てが団体の人みんな（to が 'all'）でなければ、団体でログインしている人にだけ出す
 * @param {any} 欄 団体の文書の notice（{ id, text, to, at, until }。until が null なら、運営者が消すまで）
 * @param {string|null} 役 店の activeRole
 */
function 団体だけの帯(欄, 役, 今 = Date.now()) {
  if (!欄 || typeof 欄.id !== 'string' || typeof 欄.text !== 'string' || !欄.text) return null;
  if (欄.to !== 'all' && 役 !== 'group') return null;
  if (!まだか(終わり({ まで: 欄.until }), 今)) return null;
  return { id: 欄.id, 文: 欄.text, 種: 'お知らせ', だれから };
}

/**
 * 止めているか。止めていなければ null。予定表の読み取りは、写真といっしょに止まる（中継では同じ道）
 * @param {止めの名} 何
 */
function 止めているか(何, 今 = Date.now()) {
  const 止め = 印 && 印.止め[何 === '予定表' ? '写真' : 何];
  return まだか(止め, 今) ? 止め : null;
}

/** 全部の団体のライブ記録を止めていて、いま続いているライブも終わらせると決めているか */
const 続くライブも切るか = () => {
  const 止め = 止めているか('ライブ');
  return !!止め && 止め.切る === true;
};

const 何の名 = {
  チャット: 'AIチャット',
  写真: '写真の読み取り',
  予定表: '予定表の読み取り',
  ライブ: 'ライブ記録',
  登録: '新しい団体の登録',
};
/** 止めているあいだも使えるもの。案内の終わりに添える */
const 使えるもの = {
  ライブ: '記録表はふつうに使えます。',
  登録: 'もうある団体には、ふつうにログインできます。',
};

/** 終わりの言い方。今 … 中継の時計での今 */
function いつまで(まで, 今) {
  if (まで === null) return '';
  if (まで - 今 < 60000) return '（まもなく再開します）';
  const 終 = new Date(まで);
  const 何日後の0時 = (後) => {
    const 日 = new Date(今);
    return new Date(日.getFullYear(), 日.getMonth(), 日.getDate() + 後).getTime();
  };
  if (まで === 何日後の0時(1)) return '（今日いっぱい）';
  const 日 =
    まで < 何日後の0時(1)
      ? '今日'
      : まで < 何日後の0時(2)
        ? '明日'
        : `${終.getMonth() + 1}/${終.getDate()}の`;
  return `（${日}${終.getHours()}:${String(終.getMinutes()).padStart(2, '0')}ごろまで）`;
}

/**
 * 止めているときの案内。今 … 中継の時計での今
 * @param {止めの名} 何
 * @param {number|null} まで
 */
const 止めの文 = (何, まで, 今) =>
  `${何の名[何]}は、いま止めています${いつまで(まで, 今)}。${使えるもの[何] || ''}`;

/** 止めていれば案内の文、止めていなければ null */
function 止めの案内(何, 今 = Date.now()) {
  const 止め = 止めているか(何, 今);
  return 止め ? 止めの文(何, 止め.まで, 中継の今(今)) : null;
}

/**
 * ライブ記録の止めの案内。止めていなければ null。
 * 団体だけ … この団体だけ止められているか（店の 団体のライブ停止）
 */
const ライブの止めの案内 = (団体だけ) =>
  団体だけ
    ? `この団体のライブ記録は、いま止められています。${使えるもの.ライブ}心当たりがないときは、設定のお問い合わせからお知らせください。`
    : 止めの案内('ライブ');

/**
 * 続いているライブも終わらせる止めで、抜けたあとの案内（src/storeLive.js）。
 * 残した … この端末に記録表が残っていて、保存できる
 */
const ライブが終わった案内 = (残した) =>
  'ライブ記録が止められたため、このライブは終わりました。' +
  (残した
    ? 'ここまでの記録は、記録していたどの端末にも残っています。保存は1台だけでしてください。2台で保存すると、同じ記録が2つできます。'
    : '');

/** 中継が「止めている」で断った誤りか（kyudo-chukei の src/unei.mjs の 止めの中身） */
const 止めの誤りか = (誤り) => /運営の都合で止めています/.test(String((誤り && 誤り.message) || 誤り || ''));

/** 印を読む。読めたら true。読めなければ今までの印のまま */
async function 読む() {
  const { 中継のURL, 中継がある } = require('./geminiChukei');
  if (!中継がある()) return false;
  const 止 = new AbortController();
  const 時計 = setTimeout(() => 止.abort(), 待つ長さ);
  try {
    const 返り = await fetch(中継のURL + '/shirase', { cache: 'no-store', signal: 止.signal });
    const 新しい = 返り.ok ? 印を整える(await 返り.json(), Date.now()) : null;
    if (!新しい) return false;
    印 = 新しい;
    読めた時刻 = Date.now();
    for (const f of 聞き手) f();
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(時計);
  }
}

/**
 * それぞれの入口が、送る・始める前に見る。止めていれば案内の文、止めていなければ null。
 * 端末の印は 10 分まで古いので、止めているように見えるときだけ読み直す（運営が戻したのに断り続けない）
 */
async function 止めを確かめる(何) {
  if (!止めているか(何)) return null;
  await 読む();
  return 止めの案内(何);
}

/**
 * 中継に「止めている」と断られたときの案内の文。ほかの誤りなら null（いつもの扱いへ）。
 * 端末の印が古かったということなので、読み直して終わりを添える
 */
async function 断りの案内(何, 誤り) {
  if (!止めの誤りか(誤り)) return null;
  await 読む();
  return 止めの案内(何) || 止めの文(何, null, 0);
}

/** 開いたとき・戻ったとき・開いているあいだ 10 分ごとに読む。返す手でやめる */
function 見張りを始める() {
  const 紙 = typeof document === 'undefined' ? null : document;
  // 読めなかったら、次の 10 分を待たずに読み直す（30 秒・1 分・2 分…と間を空ける。2027-01-02）
  let やり直し = null;
  let 続けて失敗 = 0;
  const 読み直す = async () => {
    if ((紙 && 紙.hidden) || Date.now() - 読めた時刻 < 読み直す間隔) return;
    clearTimeout(やり直し);
    if (await 読む()) {
      続けて失敗 = 0;
      return;
    }
    if (終えた) return;
    clearTimeout(やり直し);
    やり直し = setTimeout(読み直す, Math.min(読む間隔, やり直しの間 * 2 ** 続けて失敗++));
    if (typeof やり直し.unref === 'function') やり直し.unref();
  };
  let 終えた = false;
  読み直す();
  const 時計 = setInterval(読み直す, 読む間隔);
  // node（検査）では、走り続ける時計があるとまとめて終われない
  if (typeof 時計.unref === 'function') 時計.unref();
  if (紙) 紙.addEventListener('visibilitychange', 読み直す);
  return () => {
    終えた = true;
    clearTimeout(やり直し);
    clearInterval(時計);
    if (紙) 紙.removeEventListener('visibilitychange', 読み直す);
  };
}

function 購読(f) {
  聞き手.add(f);
  return () => 聞き手.delete(f);
}

/**
 * ライブのあいだ、印を 3 分ごとに読み、読めるたびに f を呼ぶ。返す手でやめる。
 * 続いているライブも終わらせる止めは、10 分ごとに読むのでは遅い
 */
function ライブのあいだ見る(f) {
  const やめる = 購読(f);
  const 時計 = setInterval(() => {
    if (typeof document === 'undefined' || !document.hidden) 読む();
  }, ライブ中の間隔);
  if (typeof 時計.unref === 'function') 時計.unref();
  return () => {
    やめる();
    clearInterval(時計);
  };
}

/** ライブの入口を開いたとき。ライブの始まりは、この端末のほかに止める所が無いので、古い印のまま始めさせない */
async function 古ければ読む() {
  if (Date.now() - 読めた時刻 >= 入口の間隔) await 読む();
}

/** 印が読めるのを、長さ（ミリ秒）まで待つ。読めたら（もう読めていても）true */
const 印を待つ = (長さ) =>
  new Promise((解く) => {
    if (印) return 解く(true);
    const やめる = 購読(() => 終える(true));
    const 時計 = setTimeout(() => 終える(false), 長さ);
    const 終える = (読めた) => {
      やめる();
      clearTimeout(時計);
      解く(読めた);
    };
  });

/** 配信なしのお知らせ（新しい順とは限らない）。まだ読めていなければ null */
const お知らせたち = () => 印 && 印.お知らせ;

/** 端末に置いたお知らせの写し（お知らせたち を JSON にしたもの）を読む。無い・壊れているなら空 */
function 写しを読む(字) {
  try {
    return 印を整える({ 今: 0, お知らせ: JSON.parse(字) }, 0).お知らせ;
  } catch {
    return [];
  }
}

/** 画面で使う印（読み直すと描き直す）。まだ読めていなければ null */
const use印 = () =>
  require('react').useSyncExternalStore(
    購読,
    () => 印,
    () => 印
  );

/** 画面に出す「いま止めています」。止めていなければ null。止めているあいだは、終わりを過ぎたら消えるように見直す */
function use止めの案内(何) {
  const { useEffect, useReducer } = require('react');
  use印();
  const [, 見直す] = useReducer((n) => n + 1, 0);
  const 案内 = 止めの案内(何);
  const 止めている = !!案内;
  useEffect(() => {
    if (!止めている) return undefined;
    const 時計 = setInterval(見直す, 30000);
    return () => clearInterval(時計);
  }, [止めている]);
  return 案内;
}

/**
 * 次に画面に出す帯。帯が出る・消える・替わると画面が縦にずれるので、指が 5 秒止まってから替える
 * （○× を続けて押している最中にずれると、隣のマスを押す）。はじめて開いたときは、まだ触れていないのですぐ出る。
 * 使い方の案内は手順ごとに 1 回しか位置を測らないので、そのあいだは出さない（src/UpdateBar.js と同じ）
 * @param {{ 出ている: any, 今の帯: any, 閉じた: string[], 案内中: boolean, 触れていない時間: number }} 物
 *   閉じた … ✕ で閉じた帯の id
 */
function 次の帯({ 出ている, 今の帯: 候補, 閉じた, 案内中, 触れていない時間 }) {
  if (案内中 || (出ている && 閉じた.includes(出ている.id))) return null;
  const 出すもの = 候補 && !閉じた.includes(候補.id) ? 候補 : null;
  if ((出ている && 出ている.id) === (出すもの && 出すもの.id)) return 出ている;
  return 触れていない時間 >= 指が止まる長さ ? 出すもの : 出ている;
}

module.exports = {
  印を整える,
  今の帯,
  団体だけの帯,
  止めているか,
  続くライブも切るか,
  止めの文,
  止めの案内,
  ライブの止めの案内,
  ライブが終わった案内,
  止めの誤りか,
  止めを確かめる,
  断りの案内,
  印が読めているか: () => !!印,
  読む,
  見張りを始める,
  ライブのあいだ見る,
  古ければ読む,
  購読,
  印を待つ,
  お知らせたち,
  写しを読む,
  use印,
  use止めの案内,
  次の帯,
};
