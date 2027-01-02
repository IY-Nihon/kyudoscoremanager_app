/**
 * 同期まわりの純粋な関数をまとめたもの。
 *
 * ここに置くものは「入れたものだけで答えが決まる」関数に限る。Firebase にも
 * 画面にも触れないので、node --test で手元だけで確かめられる（test/syncRules.test.js）。
 *
 * 元は useScoreStore.js の中に縮めた形（y / h など 1 文字の名前）で埋まっていて、
 * 同期の勝ち負けを決める中心の判断が読めなかったため、名前を付けて外へ出した。
 */
'use strict';

const 学 = require('./gakunen');

/** クラウドが新しいと見なす最小の差（ミリ秒）。時計のずれを吸収する */
const CLOUD_NEWER_MARGIN_MS = 1000;

/** サーバーの日時に置き換えてよいと見なす差（ミリ秒） */
const SERVER_STAMP_WINDOW_MS = 5 * 60 * 1000;

const SYNCED = '同期済み';
const UNSYNCED = '未同期';

/**
 * Firestore の日時（Timestamp / {seconds} / 数値 / 文字列）をミリ秒に直す。
 * 読めないものは 0 を返す。
 */
function toMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value === 'object' && value.seconds != null) return Number(value.seconds) * 1000;
  const 数 = Number(value);
  return isNaN(数) ? Date.parse(value) || 0 : 数;
}

/**
 * 差分の同期の境目（雲の境目）。
 *
 * 差分の同期は「lastModified が境目より後の文書」だけを取りにいく。境目は、**その集まりを
 * 漏れなく読んだ結果**（全件取得か、差分の問い合わせそのもの）に出てきた lastModified の最大。
 * lastModified は書くたびに serverTimestamp（サーバーが確定した時刻）で付けるので、
 * 境目より前に確定した書き込みは、境目を決めた読み取りに必ず入っている。
 *
 * 決めてはいけないもの（2026-09-24 に直した取りこぼし）:
 *   ・端末の時計（Date.now()）。進んでいる端末では、その間の書き込みを取りこぼす
 *   ・記録の見張り（直近 30 日・100 件）の結果。窓の外の記録の直しが入っていないので、
 *     それで境目を進めると、30 日より前の記録の直しを取りこぼす
 * 前は lastSyncTime（見張りが届くたびに Date.now() で上書き）を境目にしていた。
 *
 * 数える lastModified は日時型（サーバーの時刻）だけ。数（端末の時計。8/3 より前の文書や、
 * 端末の時計で書いていた「クラウドへ同期」）は数えない。差分の問い合わせは日時型にしか
 * 当たらないので数えても取れるものは増えず、時計の進んだ端末が書いた数を拾うと、境目が
 * サーバーの時刻より先へ飛んで、その間にほかの端末が書いた直しを取りこぼす。
 * だから文書は**数に直す前**（雲から読んだまま）で渡す。
 *
 * @param {number} 今の境目 ミリ秒
 * @param {Array<object>} 文書たち 雲から読んだままの文書
 * @returns {number}
 */
function 境目を進める(今の境目, 文書たち) {
  let 最大 = Number(今の境目) || 0;
  for (const 文書 of 文書たち || []) {
    const 値 = 文書 && 文書.lastModified;
    if (!値 || typeof 値.toMillis !== 'function') continue; // 日時型だけ
    const 時刻 = 値.toMillis();
    if (時刻 > 最大) 最大 = 時刻;
  }
  return 最大;
}

/**
 * 雲でゴミ箱から戻された記録の id。
 *
 * 同じ記録が、雲から届いた記録と手元のゴミ箱の両方にあるとき、更新が新しいほうが今の姿。
 * 戻すと記録を書き直し（lastModified が進む）、ゴミ箱の文書を消す。消えた文書は差分に
 * 出てこないので、差分で起動すると手元のゴミ箱に古い写しが残り、戻された記録を
 * 履歴から外してしまう（見張りの窓の外の古い記録は、7 日後の全件取得まで出てこない）。
 * 逆に捨てたときはゴミ箱の文書のほうが新しいので、ここには入らない。
 * この端末で捨てて、まだ雲へ送れていないもの（pendingDelete）も入れない。雲の記録が新しいのは、ほかの端末が
 * そのあいだに直したから（消すほうが勝つ。直した中身のままゴミ箱へ移す。src/storeUtsushi.js）
 *
 * @param {Array<object>} 雲の記録 今回雲から届いた記録（lastModified はミリ秒か日時型）
 * @param {Array<object>} ごみ箱 手元のゴミ箱（雲から届いたぶんを合流したもの）
 * @returns {Set<string>}
 */
function 雲で戻された記録(雲の記録, ごみ箱) {
  const 捨てた時刻 = new Map(
    (ごみ箱 || [])
      .filter((項目) => 項目 && 項目.id && !(項目.pendingDelete && 項目.syncStatus === UNSYNCED))
      .map((項目) => [項目.id, Math.max(toMillis(項目.lastModified), toMillis(項目.deletedAt))])
  );
  const 出 = new Set();
  for (const 記録 of 雲の記録 || []) {
    if (!記録 || !捨てた時刻.has(記録.id)) continue;
    if (toMillis(記録.lastModified) > 捨てた時刻.get(記録.id)) 出.add(記録.id);
  }
  return 出;
}

/**
 * もう片方の置き場に、もっと新しい写しがある記録の id（見張りの便りを受け取るときに使う）。
 *
 * 記録を捨てる・戻すと、片方に書いてもう片方から消す。同じ取引でも、便りは見張りごとに 300〜400 ミリ秒離れて
 * 届く（2027-01-01 に検証環境で測った）。その間に、先に書かれた別の記録の便りが来ると、移したばかりの記録が前の
 * 置き場にも在るように見える。前は、続けて戻した記録がほかの端末の履歴にもゴミ箱にも出なくなり（次の同期まで。
 * 5 分ごと）、続けて捨てた記録は履歴に戻った。比べるのは雲の時刻（lastModified）だけ。捨てた日時は、圏外で
 * 捨てたときは端末の時計なので使わない
 * @param {Array<any>} 届いた 片方の置き場の、今回届いた記録
 * @param {Array<any>} もう片方 手元の、もう片方の置き場の記録（まだ送れていないものは数えない）
 * @returns {Set<string>}
 */
function もう移ったid(届いた, もう片方) {
  const 新しい時刻 = new Map(
    (もう片方 || [])
      .filter((記録) => 記録 && 記録.id && 記録.syncStatus !== UNSYNCED)
      .map((記録) => [記録.id, toMillis(記録.lastModified)])
  );
  return new Set(
    (届いた || [])
      .filter((記録) => 記録 && 新しい時刻.get(記録.id) > toMillis(記録.lastModified))
      .map((記録) => 記録.id)
  );
}

/**
 * いま完全に消してよい、ゴミ箱の記録。確かめの窓を開いているあいだに、ほかの端末が戻したものは除く。戻したことは
 * 「履歴に戻った」と「ゴミ箱から消えた」の便りが別々に届くので、その間は両方に在る（2027-01-01。除かないと、戻した記録を
 * 「完全に消した」と控えて履歴から隠し、7 日ごとの全件のそろえ直しで雲からも消していた）
 * @param {Array<any>} ごみ箱 手元のゴミ箱
 * @param {Array<any>} 記録たち 手元の履歴
 * @param {Array<string>} [ids] 選んだ記録。省くと全部
 * @returns {Array<any>}
 */
function まだゴミ箱に在る(ごみ箱, 記録たち, ids) {
  const 選んだ = ids && new Set(ids);
  const 戻された = 雲で戻された記録(
    (記録たち || []).filter((記録) => 記録 && 記録.syncStatus !== UNSYNCED),
    ごみ箱
  );
  return (ごみ箱 || []).filter(
    (記録) => 記録 && 記録.id && (!選んだ || 選んだ.has(記録.id)) && !戻された.has(記録.id)
  );
}

/**
 * この端末で「完全に消した」と控えている記録のうち、捨てたあとに雲で書かれたもの（ほかの端末がゴミ箱から戻した・
 * 直し続けている）の id。これらは控えから外し、隠さず、消し直さない。前は、ほかの端末が戻した記録がこの端末にだけ
 * 出ず、7 日ごとの全件の取り直しで雲からも消していた（2026-12-31）
 * @param {Array<object>} 雲の記録 今回雲から届いた記録（lastModified はミリ秒か日時型）
 * @param {Record<string, number>} 控え 店の permanentlyDeleted（id → 完全に消した時刻）
 * @param {Record<string, number>} 捨てた時刻 店の 完全に消した物を捨てた時刻（無い id は、完全に消した時刻で比べる）
 * @returns {string[]}
 */
function 消したあと雲で書かれた記録(雲の記録, 控え, 捨てた時刻) {
  const 表 = 控え || {};
  return (雲の記録 || [])
    .filter((記録) => 記録 && 表[記録.id])
    .filter((記録) => toMillis(記録.lastModified) > ((捨てた時刻 || {})[記録.id] || 表[記録.id]))
    .map((記録) => 記録.id);
}

/** 差分だけで起動してよい間隔。これより前に全件をそろえたきりなら、全件を取り直す */
const 全部そろえ直す間隔 = 7 * 86400000;

/**
 * 起動のとき、全件を取り直すか、差分だけにするか。
 *
 * 差分だけでは消えた文書が分からない（消えた文書は「後から変わった文書」に出てこない）。
 * メンバー・卒業生・ゴミ箱は見張りが集まりを丸ごと見ているので消えたことが届き、記録は
 * 消すときにゴミ箱へ移す（ゴミ箱に入ったものは履歴から外す）ので届く。それでも拾えない
 * 食い違いに備えて、全件は 7 日に一度はそろえ直す。
 *
 * 端末の控えに入りきらず古い記録を控えから外したとき（src/localTrim.js）は、外した記録の id を
 * 控えに残し、差分と一緒に id で取り直す（useScoreStore の 起動時に取り込む）。外した記録は雲では
 * 変わっていないので差分に出てこず、そのままだと履歴から消えて見える。前はここで全件にしていたが、
 * 控えに入りきらない大きい団体ほど毎回全件になり、読み取りが減らなかった（2026-09-24）。
 *
 * @param {{団体: string, 境目: object|null, 全部そろえた時刻: number, 記録の数: number, 部員の数: number, 今?: number}} 様子
 * @returns {'全部'|'差分'}
 */
function 起動のしかた(様子) {
  const { 団体, 境目, 全部そろえた時刻, 記録の数, 部員の数 } = 様子 || {};
  const 今 = (様子 && 様子.今) || Date.now();
  if (!団体 || !境目 || 境目.団体 !== 団体) return '全部'; // 別の団体の境目・境目が無い
  if (!全部そろえた時刻 || 今 < 全部そろえた時刻 || 今 - 全部そろえた時刻 > 全部そろえ直す間隔) return '全部';
  if (!記録の数 && !部員の数) return '全部'; // 端末に何も残っていない（控えを消した・入れ替えた）
  return '差分';
}

/**
 * ゴミ箱の並べ替えに使う日時。捨てた日時 → 更新日時 → 練習日 の順に見る。
 */
function trashedAtMillis(item) {
  return toMillis(item && (item.deletedAt || item.lastModified || item.date));
}

/**
 * 手元とクラウドの一覧を id で突き合わせる。
 *
 * まだ送っていないもの（未同期）は、クラウドが新しくても採用しない。
 * 送信が済んでいるときだけ、次のいずれかでクラウドを採用する。
 *   1. force が true
 *   2. クラウドのほうが 1 秒以上新しい
 *   3. 日時の差が 5 分未満（サーバーが打った正式な日時への置き換え）
 *
 * 以前は 2 が単独でクラウド採用を決めており、未同期でも上書きされた。
 * 手元の日時は端末の時計、クラウドの日時はサーバー時刻なので、端末の時計が
 * 1〜2秒でも遅れていると「クラウドのほうが新しい」と判定される。その状態で
 * 定期同期（5分ごと）や電波復帰が編集の直後に割り込むと、直したばかりの
 * ○×が黙って元に戻り、しかも送信タイマーが戻された内容を送るため永久に
 * 失われた。記録のリスナーは未同期を守っていたので、そちらとも食い違っていた。
 *
 * 守りは一時的で、送信が届けば「同期済み」になり普通の突き合わせに戻る。
 * そのため端末どうしで食い違ったままにはならない（最後には全端末が揃う）。
 *
 * purge が true のとき、クラウドに無くなったものを手元からも消す。ただし
 * 「未同期」のものは送信前なので残す。
 *
 * 日時は toMillis で読む。Timestamp・数値・{seconds} の入れ物・文字列の
 * いずれでも比較できる。
 *
 * 元の実装は Timestamp と数値しか読まず、入れ物や文字列だと比較が NaN に
 * なって 2 も 3 も成立しなかった。つまりクラウド側が永久に勝てず、その記録
 * だけ他の端末の編集が反映されない状態になる。本番では入れ物の形の25件を
 * 数値に直して解消済みだが、また生まれても静かに壊れないようにしておく。
 * 手元側は Date.now() の数値しか入らないので、そのままでよい。
 *
 * 始めの手元 … 雲を読み始めたときの手元の一覧（読むのに時間のかかる全件の取り込みが渡す）。読んでいる間に手元へ届いた物は、
 * 雲の答えのほうが古い。答えに無くても外さず、答えのほうが古ければ手元を残す（2026-12-30。開いてすぐの取り込みと
 * 同期が重なり、ほかの端末が保存したばかりの記録を「雲で消えた」と見て外していた）。読んでいる間に手元から無くなった物も
 * 入れ直さない（2026-12-31。ほかの端末がゴミ箱から戻した記録を、古い答えでゴミ箱に入れ直し、履歴から消していた）
 *
 * 雲から … 端末の控えではなく、雲から読んだ答え。送信済みの手元は、日時を比べずに雲に合わせる（2026-12-31）。
 * 手元の日時は端末の時計なので、時計が 5 分より進んだ端末で名簿を直すと、そのあとほかの端末が直した名前・学年・
 * 在籍が「古い」と見なされ、その端末にいつまでも出なかった（時計が追いついたあとも、次に誰かが直すまで）
 */
function mergeById(localList, cloudList, force = false, purge = false, 始めの手元 = null, 雲から = purge) {
  const 始め = 始めの手元 && new Map(始めの手元.filter(Boolean).map((item) => [item.id, item]));
  const byId = new Map();
  (localList || []).forEach((item) => {
    if (item && item.id) byId.set(item.id, item);
  });

  const cloudIds = new Set();
  (cloudList || []).forEach((cloudItem) => {
    if (!cloudItem || !cloudItem.id) return;
    cloudIds.add(cloudItem.id);

    const localItem = byId.get(cloudItem.id);
    if (!localItem) {
      // 読み始めには手元に在り、読んでいる間に無くなった（消した・戻した・卒業にした）。古い答えで入れ直さない
      if (始め && 始め.has(cloudItem.id)) return;
      byId.set(cloudItem.id, cloudItem);
      return;
    }

    const cloudAt = toMillis(cloudItem.lastModified);
    const localAt = localItem.lastModified || 0;
    const クラウドが新しい = cloudAt > localAt + CLOUD_NEWER_MARGIN_MS;
    const 手元は送信済み = localItem.syncStatus === SYNCED || !localItem.syncStatus;
    const 日時が近い = Math.abs(cloudAt - localAt) < SERVER_STAMP_WINDOW_MS;

    const 読む間に替わった = !!始め && 始め.get(cloudItem.id) !== localItem && cloudAt < localAt;

    if (force || ((雲から || クラウドが新しい || 日時が近い) && 手元は送信済み && !読む間に替わった)) {
      byId.set(cloudItem.id, cloudItem);
    }
  });

  if (purge) {
    for (const [id, item] of byId.entries()) {
      const 送信済み = item.syncStatus !== UNSYNCED;
      const クラウドに無い = !cloudIds.has(id);
      // 読み始めに送り待ちだった物は、読んでいる間に届いた。答えに無くて当たり前なので外さない（2027-01-01）
      const 始めの物 = 始め && 始め.get(id);
      const 前から雲に在った = !始め || (!!始めの物 && 始めの物.syncStatus !== UNSYNCED);
      if (送信済み && クラウドに無い && 前から雲に在った) {
        console.log(`[Store] Purging local item deleted in cloud: ${id} (${item.name || 'unknown'})`);
        byId.delete(id);
      }
    }
  }

  // Timestamp のまま持ち回ると比較できないので、数値に直して返す
  return Array.from(byId.values()).map((item) =>
    item.lastModified && typeof item.lastModified.toMillis === 'function'
      ? Object.assign({}, item, { lastModified: item.lastModified.toMillis() })
      : item
  );
}

/**
 * Firestore は undefined を受け付けないので、書き込む前に取り除く。
 * 日時が入れ物の形にならないよう、JSON を経由しないで写す。
 */
function dropUndefinedDeep(value) {
  if (Array.isArray(value)) return value.map(dropUndefinedDeep);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out = {};
    for (const key in value) {
      if (value[key] !== undefined) out[key] = dropUndefinedDeep(value[key]);
    }
    return out;
  }
  return value;
}

/**
 * タグを「先頭に # がひとつ」の形に揃える。全角の ＃ は半角に直す。
 * 文字列でないもの、中身が空になるものは '' を返す（呼び出し側で落とす）。
 */
function normalizeTag(tag) {
  if (typeof tag !== 'string') return '';
  let body = tag.trim().replace(/^[#＃\s]+/, '');
  body = body.replace(/＃/g, '#');
  return body ? `#${body}` : '';
}

/**
 * 画面に出すときのタグの字。しまう形は「#合宿」だが、画面では # を付けない。
 * 履歴の一覧と絞り込みは前から外していたのに、保存の窓・記録の編集・設定の定型文には
 * 「#合宿」のまま出ていて、使う人に「シャープが付いてしまう」と言われた（2026-09-17）
 */
function タグの見た目(tag) {
  return typeof tag === 'string' ? tag.replace(/^[#＃]+/, '') : String(tag == null ? '' : tag);
}

/** タグの配列を揃えて重複を除く。配列でなければそのまま返す */
function cleanUpTagsArray(tags) {
  if (!Array.isArray(tags)) return tags;
  return Array.from(new Set(tags.map(normalizeTag).filter(Boolean)));
}

/** 射番や立の番号を鍵にした入れ物の項目（無いときは {} で持つ） */
const 入れ物の項目 = ['lockedBlocks', 'substitutions', 'substitutionIds'];
/**
 * 番号を鍵にした入れ物の形にそろえる。Realtime Database は、番号の鍵が詰まっていると配列で返す（{ 1: '二' } は
 * [ <穴>, '二' ]）。そのまま持つと、保存で穴が null になり、分析が「1 射目から知らない人に交代した」と読んで、
 * 交代する前の射がだれのものでもなくなった（2026-12-31。本番には 0 件）
 */
function 番号の入れ物にそろえる(値) {
  if (!値 || typeof 値 !== 'object') return {};
  if (!Array.isArray(値)) return 値;
  const 出 = {};
  値.forEach((中, 番) => {
    if (中 != null) 出[番] = 中;
  });
  return 出;
}

/**
 * 記録の射手を、読む側が回せる形にして返す。
 *
 * 射手の入っていない記録が在ることがある（古い版の書き込み、書きかけ、
 * 手で作った下ごしらえ）。読む側は archers を配列と思って回すので、
 * 無いまま渡すと画面ごと落ちる。2026-09-08、団体100002 の `id: 'x'`
 * という記録で分析画面が落ちた。
 *
 * ○×の無い射手も同じ。marks を回している所が幾つもある。
 * 鍵と交代が配列で入っている記録は、番号の入れ物に直す（ライブを受け取った端末が保存した記録。番号の入れ物にそろえる）。
 * 揃っているものは作り直さずそのまま返す（同じものだと分かるように）。
 */
function 記録の射手を整える(session) {
  if (!session || !Array.isArray(session.archers)) return [];
  return session.archers.map((射手) => {
    const 直し = 射手 && Array.isArray(射手.marks) ? {} : { marks: [] };
    for (const 項目 of 入れ物の項目)
      if (射手 && Array.isArray(射手[項目])) 直し[項目] = 番号の入れ物にそろえる(射手[項目]);
    return Object.keys(直し).length ? Object.assign({}, 射手, 直し) : 射手;
  });
}

/**
 * 記録（練習の記録・ゴミ箱の記録）の日時を、手元で使う形（ミリ秒の数）にそろえる。
 *
 * 雲では日時型（Timestamp）で持つことにした。管理画面（Firebase コンソール）で
 * 「2026年9月24日 …」と読めるように（2026-09-24。scripts/convert-dates-to-timestamp.mjs）。
 * 手元は数で持つ。並べ替え・期間の絞り込み・端末への控え（JSON）が数を前提にしている。
 * 日時型のまま手元に入れると、引き算は秒の差になり（Timestamp の valueOf は文字）、
 * 控えに通すと {seconds, nanoseconds} の入れ物になる（それを送り返して、ゴミ箱の
 * deletedAt が入れ物で 2 件入っていた）。
 *
 * 見るのは date・lastModified・deletedAt と、射手ごとの lastModified。数や無いものは
 * そのまま。直すところが無ければ同じものを返す（作り直さない）。
 *
 * @param {object} 記録
 * @returns {object}
 */
function 記録の日時を数に(記録) {
  if (!記録 || typeof 記録 !== 'object') return 記録;
  const 日時か = (値) =>
    値 !== null && typeof 値 === 'object' && (typeof 値.toMillis === 'function' || 値.seconds != null);
  const 直し = {};
  for (const 鍵 of ['date', 'lastModified', 'deletedAt']) if (日時か(記録[鍵])) 直し[鍵] = toMillis(記録[鍵]);
  if (Array.isArray(記録.archers) && 記録.archers.some((射手) => 射手 && 日時か(射手.lastModified))) {
    直し.archers = 記録.archers.map((射手) =>
      射手 && 日時か(射手.lastModified)
        ? Object.assign({}, 射手, { lastModified: toMillis(射手.lastModified) })
        : 射手
    );
  }
  return Object.keys(直し).length ? Object.assign({}, 記録, 直し) : 記録;
}

/**
 * 記録（練習の記録・ゴミ箱の記録）を雲へ書く形にする。日付（date）と、射手ごとの更新日時（archers の
 * lastModified）を日時型にする。記録の日時を数に の逆向き。
 *
 * 2026-10-10、日時型へそろえる 2 段目の後半。2026-09-24 に「日時型の date も読めるアプリ」を配り、行き渡ってから
 * 書く側も日時型にした（雲の古い記録は scripts/convert-dates-to-timestamp.mjs の「記録の日付も」で直す）。
 * 手元は数で持つ（並べ替え・期間の絞り込み・端末への控えが数を前提にしている）。
 *
 * 直すのは数だけ（文字や日時型や無いものはそのまま）。lastModified と deletedAt は、呼ぶ側が serverTimestamp や
 * 日時型を入れているので触らない。渡された記録は書き換えず、直すところが無ければ同じものを返す。
 *
 * @param {object} 記録 JSON で写したあとの記録（日時型の印が JSON で壊れないように、写したあとに通す）
 * @param {(ミリ秒:number) => any} 日時にする Firestore.Timestamp.fromMillis
 */
function 記録を雲の形に(記録, 日時にする) {
  if (!記録 || typeof 記録 !== 'object') return 記録;
  const 数か = (値) => typeof 値 === 'number' && Number.isFinite(値);
  const 直し = {};
  if (数か(記録.date)) 直し.date = 日時にする(記録.date);
  if (Array.isArray(記録.archers) && 記録.archers.some((射手) => 射手 && 数か(射手.lastModified))) {
    直し.archers = 記録.archers.map((射手) =>
      射手 && 数か(射手.lastModified)
        ? Object.assign({}, 射手, { lastModified: 日時にする(射手.lastModified) })
        : 射手
    );
  }
  return Object.keys(直し).length ? Object.assign({}, 記録, 直し) : 記録;
}

/** 記録の一覧のタグをまとめて揃え、射手の形と日時も整える */
function cleanUpSessions(sessions) {
  if (!Array.isArray(sessions)) return sessions;
  return sessions.map((元の記録) => {
    if (!元の記録) return 元の記録;
    // 雲から日時型のまま入ってきたもの・控えで入れ物になったものも、ここで数に戻す
    const session = 記録の日時を数に(元の記録);
    const 直し = {};
    // タグも、直すところが在るときだけ（いつも作り直すと、変わっていない記録まで別の物になり、控えの大きさの覚え
    // src/localTrim.js が毎回はずれた。2027-01-02）
    if (Array.isArray(session.tags)) {
      const タグ = cleanUpTagsArray(session.tags);
      if (タグ.length !== session.tags.length || タグ.some((一つ, 番) => 一つ !== session.tags[番])) 直し.tags = タグ;
    }
    // 端末に控えた記録にも、壊れたものが混ざっている。雲の取り込み口だけを
    // 直しても、次の同期で上書きされるまでの間は落ちたままになる。
    //
    // ここは記録を書き込むたびに通る（ストアの set が包んでいる）ので、
    // 直すところが在るときだけ作り直す。整った記録で並びを作り直すと、
    // 記録の数だけ捨てる並びが生まれる
    const 傷んでいる =
      !Array.isArray(session.archers) || session.archers.some((射手) => !射手 || !Array.isArray(射手.marks));
    if (傷んでいる) 直し.archers = 記録の射手を整える(session);
    return Object.keys(直し).length ? Object.assign({}, session, 直し) : session;
  });
}

/**
 * 名簿と卒業生のどちらとも重ならない個人IDを作る（大文字と数字の 6 字。src/kojinId.js。2026-11-03）。
 */
function generateUniquePersonalId(members, alumni, 乱数源) {
  const 使用中 = [
    ...members.map((部員) => 部員.personalId),
    ...alumni.map((卒業生) => 卒業生.personalId),
  ].filter(Boolean);
  return require('./kojinId').個人IDを作る(使用中, 乱数源);
}

/**
 * 矢所（arrowLocations）を配列に揃える。
 *
 * 送るときは空欄を '' にする（○× と同じ）。null のままだと Realtime Database が
 * 配列から落として `{1:…}` の形に変えてしまい、受け取り側で位置がずれるため。
 * ここではその逆をして、'' を null に戻し、添字のオブジェクトも配列に直す。
 *
 * 入っていないときは undefined を返す。「情報が無い」と「全部空」を区別するため。
 * 古い版のアプリは矢所を送らないので、この区別が無いと配信の途中で
 * 手元の矢所を消してしまう。
 */
function normalizeArrowLocations(value, length) {
  if (value == null) return undefined;
  const 長さ = typeof length === 'number' && length > 0 ? length : 0;
  const 空へ = (値) => (値 === '' || 値 == null ? null : 値);

  if (Array.isArray(value)) {
    const out = value.map(空へ);
    while (out.length < 長さ) out.push(null);
    return out;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 0) return Array(長さ).fill(null);
    if (!keys.every((鍵) => !isNaN(Number(鍵)))) return undefined;
    const 最大 = Math.max(...keys.map(Number));
    const out = Array(Math.max(長さ, 最大 + 1)).fill(null);
    keys.forEach((鍵) => {
      out[Number(鍵)] = 空へ(value[鍵]);
    });
    return out;
  }
  return undefined;
}

/** 描き直しが要るかの判定に使う。射手1人分が同じ中身かを見る */
const 射手の単純な項目 = [
  'id',
  'name',
  'gender',
  'grade',
  'isSeparator',
  'isTotalCalculator',
  'isGuest',
  'memberId',
  'bowWeight',
  // 区切りのチーム名と、計の数える範囲（総計か）。無いと、ライブ中の取り消しで字だけが戻り、
  // 中のチーム名と範囲が残った（12/31）
  'teamName',
  'またぐ合計',
  'lastModified',
];
/**
 * 見比べるときの値。無いものは null。チーム名と総計の印は、列によって「無い」「空」「偽」が混ざる
 * （ライブから届いた列にはどれにも偽が付く）ので、どれも null と見る
 */
const 項目の値 = (射手, 項目) =>
  項目 === 'teamName' || 項目 === 'またぐ合計'
    ? 射手[項目] || null
    : 射手[項目] === undefined
      ? null
      : 射手[項目];
function 射手が同じ(甲, 乙) {
  if (!甲 || !乙) return 甲 === 乙;
  for (const 項目 of 射手の単純な項目) if (項目の値(甲, 項目) !== 項目の値(乙, 項目)) return false;
  const 同じ入れ物 = (甲, 乙) => JSON.stringify(甲 || null) === JSON.stringify(乙 || null);
  return (
    同じ入れ物(甲.marks, 乙.marks) &&
    同じ入れ物(甲.lockedBlocks, 乙.lockedBlocks) &&
    同じ入れ物(甲.substitutions, 乙.substitutions) &&
    同じ入れ物(甲.substitutionIds, 乙.substitutionIds) &&
    同じ入れ物(甲.arrowLocations, 乙.arrowLocations)
  );
}

/**
 * 前後の盤面を見比べて、○×だけの違いなら「変えたますの一覧」を返す。
 * 盤面の形が変わっていれば null（差分では表せない）。
 *
 * なぜ要るか：
 *   共有履歴が「盤面まるごと」を前として持つと、2台が同時に入れたとき、
 *   後に積まれた手の「前」には相手の入力がまだ入っていない。取り消すと
 *   その盤面が丸ごと戻り、相手の○×まで消える。変えたますだけを持てば、
 *   自分が変えたところしか戻らない。
 *
 * 射手の増減・並び替え・射数の変更・鍵・名前・矢所は差分で表せないので、
 * そのときは null を返し、呼ぶ側は従来どおり盤面まるごとに任せる。
 */
function 印だけの差分(前, 後) {
  const 前の一覧 = Array.isArray(前) ? 前 : null;
  const 後の一覧 = Array.isArray(後) ? 後 : null;
  if (!前の一覧 || !後の一覧 || 前の一覧.length !== 後の一覧.length) return null;
  const 出 = [];
  for (let 番 = 0; 番 < 前の一覧.length; 番++) {
    const 前の射手 = 前の一覧[番];
    const 後の射手 = 後の一覧[番];
    if (!前の射手 || !後の射手 || !前の射手.id || 前の射手.id !== 後の射手.id) return null;
    if (!印以外が同じ(前の射手, 後の射手)) return null;
    const 前の印 = Array.isArray(前の射手.marks) ? 前の射手.marks : [];
    const 後の印 = Array.isArray(後の射手.marks) ? 後の射手.marks : [];
    if (前の印.length !== 後の印.length) return null;
    for (let 射番 = 0; 射番 < 後の印.length; 射番++) {
      const 元 = 前の印[射番] == null ? '' : 前の印[射番];
      const 先 = 後の印[射番] == null ? '' : 後の印[射番];
      if (元 !== 先) 出.push({ 射手: 後の射手.id, 射番, 前: 元, 後: 先 });
    }
  }
  return 出.length ? 出 : null;
}

/** 矢所の中身。空欄は null にし、後ろの空欄は落とす（射数だけが違う 2 つを同じと見る） */
function 矢所の中身(一覧) {
  const 出 = [...(normalizeArrowLocations(一覧) || [])];
  while (出.length && 出[出.length - 1] === null) 出.pop();
  return 出;
}

/**
 * ○×と更新日時をのぞいて、射手の中身が同じか。矢所の列の長さの違い（空欄だけ）は見ない。
 * 見ると、射数を減らした手が「射数だけの変更」にならず、取り消しが盤面まるごとになって、
 * そのあいだに相手が入れた○×が消えた（12/31）
 */
function 印以外が同じ(甲, 乙) {
  for (const 項目 of 射手の単純な項目) {
    if (項目 !== 'lastModified' && 項目の値(甲, 項目) !== 項目の値(乙, 項目)) return false;
  }
  const 同じ入れ物 = (甲, 乙) => JSON.stringify(甲 || null) === JSON.stringify(乙 || null);
  return (
    同じ入れ物(甲.lockedBlocks, 乙.lockedBlocks) &&
    同じ入れ物(甲.substitutions, 乙.substitutions) &&
    同じ入れ物(甲.substitutionIds, 乙.substitutionIds) &&
    同じ入れ物(矢所の中身(甲.arrowLocations), 矢所の中身(乙.arrowLocations))
  );
}

/**
 * 「変えたますの一覧」を、いまの盤面に当てる。
 * 向きが -1 なら前の値へ、+1 なら後の値へ戻す。
 * 盤面まるごとを置き換えないので、他の人が入れた○×には触れない。
 * 手元に居ない射手は飛ばす。
 */
function 差分を当てる(いまの一覧, 差分, 向き) {
  const 束 = new Map();
  (Array.isArray(差分) ? 差分 : []).forEach((一つ) => {
    if (!一つ || !一つ.射手 || typeof 一つ.射番 !== 'number') return;
    if (!束.has(一つ.射手)) 束.set(一つ.射手, []);
    束.get(一つ.射手).push(一つ);
  });
  let 変わった = false;
  const archers = (Array.isArray(いまの一覧) ? いまの一覧 : []).map((射手) => {
    if (!射手 || !射手.id || !束.has(射手.id)) return 射手;
    const marks = Array.isArray(射手.marks) ? [...射手.marks] : [];
    let この射手が変わった = false;
    束.get(射手.id).forEach((一つ) => {
      // いまの盤面に無いますは触らない。射数を減らしたあとに古い控えを
      // 当てると、配列が伸びて存在しないますに○が入り、的中数まで狂う
      if (!(一つ.射番 >= 0) || 一つ.射番 >= marks.length) return;
      const 値 = 向き < 0 ? 一つ.前 : 一つ.後;
      const 入れる = 値 == null ? '' : 値;
      const いま = marks[一つ.射番] == null ? '' : marks[一つ.射番];
      if (いま !== 入れる) {
        marks[一つ.射番] = 入れる;
        この射手が変わった = true;
      }
    });
    if (!この射手が変わった) return 射手;
    変わった = true;
    return Object.assign({}, 射手, { marks });
  });
  return { archers, changed: 変わった };
}

/** 射手の中身を作っている項目。差分はこの単位で持つ */
const 射手の項目 = [
  ...射手の単純な項目.filter((項目) => 項目 !== 'lastModified'),
  'marks',
  'lockedBlocks',
  'substitutions',
  'substitutionIds',
  'arrowLocations',
];

const 同じ値 = (甲, 乙) =>
  typeof 甲 === 'object' || typeof 乙 === 'object'
    ? JSON.stringify(甲 === undefined ? null : 甲) === JSON.stringify(乙 === undefined ? null : 乙)
    : (甲 === undefined ? null : 甲) === (乙 === undefined ? null : 乙);

/**
 * 前後の盤面を見比べて、射手ごとに「変わった項目」だけを返す。
 * 人数・並び・id が同じときにしか作れない（違えば null）。
 *
 * なぜ要るか：
 *   鍵・名前・矢所・射数のように盤面の形が変わる操作は、ますごとの差分に
 *   できない。かといって盤面まるごとを戻すと、同時に入れた相手の○×まで
 *   消える。項目ごとに戻せば、鍵は鍵だけが外れ、相手の○×は残る。
 *
 * 射手の増減と並び替えは対象外。位置がずれると当てる先を誤るので、
 * そこは従来どおり盤面まるごとに任せる。
 */
function 項目の差分(前, 後) {
  const 前の一覧 = Array.isArray(前) ? 前 : null;
  const 後の一覧 = Array.isArray(後) ? 後 : null;
  if (!前の一覧 || !後の一覧 || 前の一覧.length !== 後の一覧.length) return null;
  const 出 = [];
  for (let 番 = 0; 番 < 前の一覧.length; 番++) {
    const 前の射手 = 前の一覧[番];
    const 後の射手 = 後の一覧[番];
    if (!前の射手 || !後の射手 || !前の射手.id || 前の射手.id !== 後の射手.id) return null;
    // 射数が変わると盤面全体の値（shotsPerRound）も動く。ここでは戻せない
    const 印の数 = (印) => (Array.isArray(印) ? 印.length : -1);
    if (印の数(前の射手.marks) !== 印の数(後の射手.marks)) return null;
    const 項目 = {};
    let あり = false;
    for (const 鍵 of 射手の項目) {
      const 前の値 = 項目の値(前の射手, 鍵);
      const 後の値 = 項目の値(後の射手, 鍵);
      if (同じ値(前の値, 後の値)) continue;
      項目[鍵] = { 前: 前の値, 後: 後の値 };
      あり = true;
    }
    if (あり) 出.push({ 射手: 後の射手.id, 項目 });
  }
  return 出.length ? 出 : null;
}

/**
 * ○×と矢所は1射につき1つ並ぶ。控えを作ったときと射数が変わっていることが
 * あるので、いまの射数に合わせて詰める（伸ばす）。
 *
 * 射数の変更は取り消しの控えに積まれない。そのため 8射のときに積んだ控えを
 * 4射に減らしたあとで戻す、ということが起きる。そのまま当てると配列が伸び、
 * 画面に出ないますができる。的中数は配列を丸ごと数えるので、見えないますの
 * ○が数に入ってしまう。
 */
const 射数に合わせる = (値, 長さ, 埋め) => {
  if (!Array.isArray(値) || typeof 長さ !== 'number') return 値;
  if (値.length === 長さ) return 値;
  return 値.length > 長さ ? 値.slice(0, 長さ) : [...値, ...Array(長さ - 値.length).fill(埋め)];
};

/**
 * その射手は自分か。個人ログインの絞り込みで使う。
 *
 * 氏名だけで割り当てた射手（メンバーを選ばずに名前を入れた場合）と、
 * 交代で入った場合も自分として数える。
 * substitutions は氏名、substitutionIds は id で持っている。
 *
 * 元は履歴画面の中に2回書かれていて、片方は交代の判定で射手ではなく記録の
 * ほうを見ており、交代で入った人を拾えていなかった。ここへ出して1つにする。
 */
function 自分の射手か(射手, 自分id, 自分名) {
  if (!射手) return false;
  if (自分id && 射手.memberId === 自分id) return true;
  // 部員 ID の付いた列・交代は ID だけで決める。名前で拾うのは ID の無いもの（名前だけで入れた射手）だけ。
  // 前は名前が同じなら ID が違っても自分に数え、同姓同名の別人の記録が自分の履歴と AI に出た
  //（2026-11-12 本人「今いないなら ID でやってもいい」。本番に同姓同名・登録し直しの記録は 0 件だった）
  if ((!自分id || !射手.memberId) && 自分名 && 射手.name === 自分名) return true;
  const 交代のid =
    射手.substitutionIds && typeof 射手.substitutionIds === 'object' ? 射手.substitutionIds : {};
  if (自分id && Object.values(交代のid).includes(自分id)) return true;
  if (自分名 && 射手.substitutions && typeof 射手.substitutions === 'object') {
    for (const [位置, 相手] of Object.entries(射手.substitutions)) {
      if ((!自分id || !交代のid[位置]) && 相手 === 自分名) return true;
    }
  }
  return false;
}

/** その記録に自分が写っているか */
function 自分の記録か(記録, 自分id, 自分名) {
  return !!(
    記録 &&
    Array.isArray(記録.archers) &&
    記録.archers.some((射手) => 自分の射手か(射手, 自分id, 自分名))
  );
}

/**
 * その人に見える記録の数。団体と、役に「全員を見る」のある個人なら全部、ほかの個人なら自分が写っているものだけ
 * （2026-11-19 の見直し：役で決める。src/yaku.js の 自分の分だけか）。
 *
 * 案内の見本を出すかどうかの判断に使う。端末には団体ぜんぶの記録が入って
 * いるので、素の件数で決めると、個人ログインでは「記録はあるのに自分のは
 * 1件も無い」ときに見本が出ず、空の画面だけが残る。
 */
function 見える記録数(状態) {
  const 一覧 = Array.isArray(状態 && 状態.sessions) ? 状態.sessions : [];
  if (!状態 || !require('./yaku').自分の分だけか(状態) || !状態.myMemberId) return 一覧.length;
  return 一覧.filter((記録) => 自分の記録か(記録, 状態.myMemberId, 状態.myMemberName)).length;
}

/**
 * 前後の盤面が「射数だけ変わった」ものかを見る。違えば null。
 *
 * 射数の変更は○×の数が変わるので、ますごとの差分にも項目ごとの差分にも
 * できない。かといって盤面まるごとで戻すと、射数を変えたあとに相手が入れた
 * ○×まで消える。ここで拾えば、長さの伸び縮みだけを戻せる。
 *
 * 条件は「同じ射手が同じ順に並び、○×以外は同じで、○×は頭から共通、
 * 長さだけが全員そろって違う」。切り落とされた後ろの部分は射手ごとに控える。
 */
function 射数の差分(前, 後) {
  const 前の一覧 = Array.isArray(前) ? 前 : null;
  const 後の一覧 = Array.isArray(後) ? 後 : null;
  if (!前の一覧 || !後の一覧 || 前の一覧.length !== 後の一覧.length) return null;
  let 前の数 = null;
  let 後の数 = null;
  const 切った = {};
  for (let 番 = 0; 番 < 前の一覧.length; 番++) {
    const 前の射手 = 前の一覧[番];
    const 後の射手 = 後の一覧[番];
    if (!前の射手 || !後の射手 || !前の射手.id || 前の射手.id !== 後の射手.id) return null;
    if (!印以外が同じ(前の射手, 後の射手)) return null;
    if (前の射手.isSeparator) continue;
    const 前の印 = Array.isArray(前の射手.marks) ? 前の射手.marks : null;
    const 後の印 = Array.isArray(後の射手.marks) ? 後の射手.marks : null;
    if (!前の印 || !後の印 || 前の印.length === 後の印.length) return null;
    const 短いほう = Math.min(前の印.length, 後の印.length);
    for (let 射番 = 0; 射番 < 短いほう; 射番++) {
      if ((前の印[射番] == null ? '' : 前の印[射番]) !== (後の印[射番] == null ? '' : 後の印[射番]))
        return null;
    }
    if (前の数 === null) {
      前の数 = 前の印.length;
      後の数 = 後の印.length;
    } else if (前の数 !== 前の印.length || 後の数 !== 後の印.length) return null;
    切った[後の射手.id] =
      前の印.length > 後の印.length ? 前の印.slice(後の印.length).map((印) => (印 == null ? '' : 印)) : [];
  }
  if (前の数 === null) return null;
  return { 前: 前の数, 後: 後の数, 切った };
}

/**
 * 「射数だけ変わった」控えを、いまの盤面に当てる。
 * 向きが -1 なら前の射数へ、+1 なら後の射数へ。
 * 頭のますには触らないので、相手が入れた○×は残る。
 * 返り値の本数を、そのまま shotsPerRound にする。
 */
function 射数差を当てる(いまの一覧, 差, 向き) {
  const 目標 = 向き < 0 ? 差 && 差.前 : 差 && 差.後;
  if (typeof 目標 !== 'number') return { archers: いまの一覧, 本数: null };
  const 控え = (差 && 差.切った) || {};
  const archers = (Array.isArray(いまの一覧) ? いまの一覧 : []).map((射手) => {
    if (!射手 || 射手.isSeparator || !Array.isArray(射手.marks)) return 射手;
    if (射手.marks.length === 目標) return 射手;
    let marks;
    if (射手.marks.length > 目標) marks = 射手.marks.slice(0, 目標);
    else {
      const 尻尾 = 控え[射手.id] || [];
      marks = [...射手.marks];
      for (let 射番 = 射手.marks.length; 射番 < 目標; 射番++) {
        const 印 = 尻尾[射番 - 射手.marks.length];
        marks.push(印 == null ? '' : 印);
      }
    }
    // 減らすときは、無くなる射の矢所も落とす（setShotsPerRound と同じ。残すと分析に混ざる）
    const 矢所 =
      Array.isArray(射手.arrowLocations) && 射手.arrowLocations.length > 目標
        ? { arrowLocations: 射手.arrowLocations.slice(0, 目標) }
        : null;
    return Object.assign({}, 射手, { marks }, 矢所);
  });
  return { archers, 本数: 目標 };
}

/**
 * 盤面まるごとを、いまの射数にそろえる。取り消し・やり直しで使う。
 *
 * 射数の変更は履歴に積まれないので、「8射で入れる → 4射に減らす →
 * 取り消す」をすると、○×の配列だけが8のまま戻る。はみ出したますは画面に
 * 出ないのに、的中数は配列を丸ごと数えるので数には入ってしまう。
 *
 * 触る範囲は setShotsPerRound と同じにしてある（区切りの列は持たない）。
 */
function 盤面を射数にそろえる(一覧, 射数) {
  if (!Array.isArray(一覧) || typeof 射数 !== 'number') return 一覧;
  return 一覧.map((射手) => {
    if (!射手 || 射手.isSeparator || !Array.isArray(射手.marks)) return 射手;
    const marks = 射数に合わせる(射手.marks, 射数, '');
    return marks === 射手.marks ? 射手 : Object.assign({}, 射手, { marks });
  });
}

/**
 * 「変わった項目」を、いまの盤面に当てる。
 * 向きが -1 なら前の値へ、+1 なら後の値へ。
 * 触るのは控えに載っている項目だけなので、それ以外は手元のまま残る。
 */
function 項目差分を当てる(いまの一覧, 差分, 向き) {
  const 束 = new Map();
  (Array.isArray(差分) ? 差分 : []).forEach((一つ) => {
    if (一つ && 一つ.射手 && 一つ.項目) 束.set(一つ.射手, 一つ.項目);
  });
  let 変わった = false;
  const archers = (Array.isArray(いまの一覧) ? いまの一覧 : []).map((射手) => {
    if (!射手 || !射手.id || !束.has(射手.id)) return 射手;
    const 項目 = 束.get(射手.id);
    const 直す = {};
    let この射手が変わった = false;
    for (const 鍵 of Object.keys(項目)) {
      if (射手の項目.indexOf(鍵) < 0) continue;
      const 生 = 向き < 0 ? 項目[鍵].前 : 項目[鍵].後;
      const 射数 = Array.isArray(射手.marks) ? 射手.marks.length : null;
      const 値 =
        鍵 === 'marks'
          ? 射数に合わせる(生, 射数, '')
          : 鍵 === 'arrowLocations'
            ? // 送るときに空欄を '' にしてあるので、手元の形（null）へ戻す
              射数に合わせる(normalizeArrowLocations(生), 射数, null)
            : // 空の {} は雲が落とすので無いで届き、番号の鍵は配列で届くことがある。手元の形へ戻す
              入れ物の項目.includes(鍵)
              ? 番号の入れ物にそろえる(生)
              : 生;
      if (同じ値(射手[鍵], 値)) continue;
      直す[鍵] = 値 === null ? undefined : 値;
      この射手が変わった = true;
    }
    if (!この射手が変わった) return 射手;
    変わった = true;
    const 出 = Object.assign({}, 射手, 直す);
    Object.keys(直す).forEach((鍵) => {
      if (直す[鍵] === undefined) delete 出[鍵];
    });
    return 出;
  });
  return { archers, changed: 変わった };
}

/**
 * 記録画面で直した保存済みの記録を書き戻す射手。開いているあいだにほかの端末が直した分を残す（12/13 の点検）。
 *
 * 記録画面では、開いたときの記録の射手の写しを盤面で直し、保存で記録へ書き戻す。前は盤面を丸ごと書き戻し、
 * 開いているあいだにほかの端末が同じ記録へ入れた直し（見張りで手元の記録には届いている）を消した。
 * 開いたとき → 盤面で変わった射手の項目だけを、今の記録の射手に当てる。○×と矢所は 1 射ずつ当てるので、
 * 同じ射手の別の射の直しも残る。同じ射を両方が直したときは盤面（後から保存したほう）が勝つ（前と同じ）。
 * 人の出入り・並べ替えは、ライブと同じ重ね方（射手の一覧を重ねる）で当てる。直した射手がほかの端末で消されて
 * いたら、直したほうを残す（前はどちらも重ねずに盤面のまま書き戻し、ほかの端末の ○× が消えた。12/31）。
 * 射数を変えたとき・変えられていたときは、当てる先がずれるので重ねず、盤面のまま書き戻す。
 *
 * @param {Array} 開いた 開いたときの記録の射手
 * @param {Array} 盤面 保存するときの盤面の射手
 * @param {Array} 今 保存するときの手元の記録の射手
 * @returns {Array} 書き戻す射手。重ねないときは 盤面 そのもの、盤面で何も直していなければ 今 そのもの
 */
function 直しを今の記録に重ねる(開いた, 盤面, 今) {
  if (!Array.isArray(開いた) || !Array.isArray(盤面) || !Array.isArray(今)) return 盤面;
  const 鍵たち = (甲, 乙) =>
    [...new Set([...Object.keys(甲 || {}), ...Object.keys(乙 || {})])].filter((鍵) => 鍵 !== 'lastModified');
  const 射手が同じ = (甲, 乙) =>
    !甲 || !乙 ? 甲 === 乙 : 鍵たち(甲, 乙).every((鍵) => 同じ値(甲[鍵], 乙[鍵]));
  const 一覧が同じ = (甲, 乙) => 甲.length === 乙.length && 甲.every((射手, 番) => 射手が同じ(射手, 乙[番]));
  // 開いているあいだに今の記録が変わっていなければ、盤面のまま（前と同じ）
  if (一覧が同じ(開いた, 今)) return 盤面;
  // 盤面で何も直していなければ、今の記録のまま（ほかの端末の直しを残す）
  if (一覧が同じ(開いた, 盤面)) return 今;
  const 印の数 = (射手) => (射手 && Array.isArray(射手.marks) ? 射手.marks.length : -1);
  // id の無い射手・重なった id があると、どれがどれか分からないので重ねない
  const 引ける = (一覧) =>
    一覧.every((射手) => 射手 && 射手.id) && new Set(一覧.map((射手) => 射手.id)).size === 一覧.length;
  if (![開いた, 盤面, 今].every(引ける)) return 盤面;
  const [盤面の射手, 今の射手] = [盤面, 今].map((一覧) => new Map(一覧.map((射手) => [射手.id, 射手])));
  const 直し = new Map();
  for (const 前 of 開いた) {
    const [後, 相手] = [盤面の射手.get(前.id), 今の射手.get(前.id)];
    if ([後, 相手].some((射手) => 射手 && 印の数(射手) !== 印の数(前))) return 盤面;
    if (後 && !射手が同じ(前, 後)) 直し.set(前.id, { 前, 後 });
  }
  const 重ねた = 今.map((射手) => {
    if (!射手 || !直し.has(射手.id)) return 射手;
    const { 前, 後 } = 直し.get(射手.id);
    const 出 = Object.assign({}, 射手);
    for (const 鍵 of 鍵たち(前, 後)) {
      if (同じ値(前[鍵], 後[鍵])) continue;
      if (鍵 === 'marks' || 鍵 === 'arrowLocations') {
        const 前の並び = Array.isArray(前[鍵]) ? 前[鍵] : [];
        const 後の並び = Array.isArray(後[鍵]) ? 後[鍵] : [];
        const 今の並び = Array.isArray(射手[鍵]) ? 射手[鍵] : [];
        出[鍵] = Array.from({ length: Math.max(後の並び.length, 今の並び.length) }, (_, 射番) => {
          const 値 = 同じ値(前の並び[射番], 後の並び[射番]) ? 今の並び[射番] : 後の並び[射番];
          return 値 === undefined ? (鍵 === 'marks' ? '' : null) : 値;
        });
      } else if (後[鍵] === undefined) delete 出[鍵];
      else 出[鍵] = 後[鍵];
    }
    if ((Number(後.lastModified) || 0) > (Number(射手.lastModified) || 0)) 出.lastModified = 後.lastModified;
    return 出;
  });
  // 人の出入りと並び。中身は上で重ねたので、ここでは比べない（形の印を id だけにする）。直した射手が今の記録に
  // いなければ、盤面で足した射手と同じに扱って戻す
  const 基 = 開いた.filter((射手) => 今の射手.has(射手.id) || !直し.has(射手.id));
  return 射手の一覧を重ねる(基, 盤面, 重ねた, (射手) => 射手.id);
}

/**
 * 見比べるための文字にする。鍵の順と、Realtime Database が落とす空の値
 * （null・''・空の {}・添字の配列とオブジェクトの違い）を無くしてから並べる。
 *
 * 雲から読んだ射手と手元の射手は、同じ中身でも形が違う（雲は null を落とし、
 * 添字だけのオブジェクトを配列で返す）。そのまま JSON で比べると、毎回
 * 「変わった」と見なして描き直しや送り直しが起きる
 */
function 見比べる文字(値) {
  const 整える = (v) => {
    if (v == null || v === '') return null;
    if (Array.isArray(v)) {
      const 出 = {};
      v.forEach((x, 番) => {
        const y = 整える(x);
        if (y !== null) 出[番] = y;
      });
      return Object.keys(出).length ? 出 : null;
    }
    if (typeof v === 'object') {
      const 出 = {};
      Object.keys(v)
        .sort()
        .forEach((鍵) => {
          const y = 整える(v[鍵]);
          if (y !== null) 出[鍵] = y;
        });
      return Object.keys(出).length ? 出 : null;
    }
    return v;
  };
  return JSON.stringify(整える(値));
}

/** Realtime Database から読んだ射手の一覧を配列にする（添字のオブジェクトで来ることがある） */
function 一覧の配列(値) {
  if (Array.isArray(値)) return 値.filter((形) => 形 && 形.id);
  if (値 && typeof 値 === 'object')
    return Object.keys(値)
      .filter((鍵) => !isNaN(Number(鍵)))
      .sort((甲, 乙) => Number(甲) - Number(乙))
      .map((鍵) => 値[鍵])
      .filter((形) => 形 && 形.id);
  return [];
}

/**
 * ライブへ送る射手の形。○× は入れない（marks_by_id で別に送る）。
 * （useScoreStore.js から移した。受け取りの突き合わせと同じ形で見比べるため）
 */
const ライブへ送る形の射手 = (一覧, 本数) =>
  JSON.parse(
    JSON.stringify(
      一覧.map((射手) => ({
        id: 射手.id,
        name: 射手.name || '',
        gender: 射手.gender || '未設定',
        grade: 射手.grade || 0,
        isSeparator: 射手.isSeparator || false,
        isTotalCalculator: 射手.isTotalCalculator || false,
        // 手前の計もまとめる合計かどうか。ライブでも相手に同じ数が出るようにする
        またぐ合計: 射手.またぐ合計 || false,
        isGuest: 射手.isGuest || false,
        // 区切りのチーム名。ライブでも相手に伝わるようにする
        teamName: 射手.teamName || null,
        memberId: 射手.memberId || null,
        lockedBlocks: 射手.lockedBlocks || {},
        substitutions: 射手.substitutions || {},
        lastModified: 射手.lastModified || 0,
        substitutionIds: 射手.substitutionIds || {},
        bowWeight: 射手.bowWeight || null,
        // 空欄は '' で送る（○× と同じ）。null のままだと Realtime Database が
        // 配列から落として添字のオブジェクトに変えてしまい、位置がずれる。
        // 持っていないときは null にして、受け取り側が手元の値を残せるようにする
        arrowLocations: Array.isArray(射手.arrowLocations)
          ? 射手.arrowLocations.map((矢所) => (矢所 == null ? '' : 矢所))
          : null,
      }))
    )
  );
/** 射手の中身を見比べる文字（送る形から作る。日時は入れない。矢所は 矢所も が真のときだけ） */
const 射手の見比べ形 = (形, 矢所も = true) => {
  if (!形) return 'null';
  const { lastModified: _時刻, arrowLocations, ...残り } = 形;
  return 見比べる文字(矢所も ? Object.assign(残り, { arrowLocations }) : 残り);
};
/** ライブへ送る項目の名前（○× は別に送る） */
const 送る項目 = Object.keys(ライブへ送る形の射手([{}])[0]);
/**
 * ○× 以外（名前・部員・鍵・区切り・矢所など）も、届いた盤面を正にする。
 *
 * 前は射手ごとに lastModified の新しいほうを選んでいた（mergeLiveArchers）。雲の上では
 * あとから着いた書き込みが残るのに、端末の時計で新しいほうを選ぶと、雲と違う内容を
 * 持ち続ける端末が出る（2026-09-26）。本物の Realtime Database が届ける値は
 * 「雲の最新＋まだ届いていない自分の書き込み」なので、正にしても自分の手は消えない。
 * 送らない項目（手元にしかないもの）と、相手が持っていない矢所は手元のまま残す。
 * 並びと顔ぶれも届いた盤面に合わせる。○× は 印を盤面に合わせる で合わせる。
 *
 * @returns {{archers: Array, changed: boolean}}
 */
const 届いた射手に合わせる = (手元の一覧, 受信, 手元の射数, 本数) => {
  const 手元 = Array.isArray(手元の一覧) ? 手元の一覧 : [];
  const 来た = Array.isArray(受信) ? 受信 : [];
  const 索引 = new Map();
  手元.forEach((射手) => 射手 && 射手.id && 索引.set(射手.id, 射手));
  let 変わった = 来た.length !== 手元.length || 手元の射数 !== 本数;
  const archers = 来た.map((相手, 番) => {
    const 手 = 相手 && 相手.id ? 索引.get(相手.id) : undefined;
    if (手元[番] !== 手) 変わった = true;
    if (!手) return 相手;
    const 矢所も = Array.isArray(相手.arrowLocations);
    const 相手の形 = ライブへ送る形の射手([相手])[0];
    if (射手の見比べ形(ライブへ送る形の射手([手])[0], 矢所も) === 射手の見比べ形(相手の形, 矢所も)) return 手;
    変わった = true;
    // 送る項目は届いたほうに（届いた射手に無い項目は、雲が null を落としたもの）。
    // 送らない項目（手元にしかないもの）と ○× は手元のまま
    const 出 = Object.assign({}, 手, {
      lastModified: Math.max(手.lastModified || 0, 相手.lastModified || 0),
    });
    for (const 鍵 of 送る項目) {
      if (鍵 === 'lastModified' || (鍵 === 'arrowLocations' && !矢所も)) continue;
      if (相手[鍵] === undefined) delete 出[鍵];
      else 出[鍵] = 相手[鍵];
    }
    return 出;
  });
  return { archers, changed: 変わった };
};
/**
 * ライブの射手の一覧（archers）に、この端末がした変更だけを重ねる。
 * runTransaction の中で、雲のいまの一覧（いま）に対して呼ぶ。
 *
 * 前は盤面をまとめて送る操作（人の選択・人の追加・射数など）のたびに、一覧を
 * まるごと書いていた。2 台がほぼ同時に送ると、あとから着いたほうが、まだ
 * 受け取っていない相手の変更を古い一覧で消す（2026-09-26 に 2 台の e2e で再現）。
 * 変わった射手の添字だけを書く形も考えたが、相手が同時に人を足したり消したり
 * すると添字がずれ、別の人を上書きする。そこで「最後に雲から受け取った一覧（基）」
 * と「手元（手元）」の差を、雲のいまの一覧に当てる。雲が変わっていれば
 * runTransaction が読み直してやり直すので、相手の変更は消えない。
 *
 * - 手元で消した射手（基にあって手元に無い）は除く
 * - 中身を変えた射手（基と手元で違う）は手元の形にする。変えていない射手は雲のまま
 * - 手元で並びを変えたら、手元にいる射手の席を手元の順で埋め直す（相手が足した射手の席は動かさない）
 * - 手元で足した射手は、手元での左隣の後ろに入れる
 *
 * 基が分からないとき（入った直後・片付けた直後）は、前と同じく手元で置き換える。
 *
 * @param {Array|null} 基 最後に雲から受け取った一覧（送る形）
 * @param {Array} 手元 手元の一覧（送る形）
 * @param {*} いま 雲のいまの archers（配列・添字のオブジェクト・null）
 * @param {(形: object) => string} 形の印 中身を見比べる文字（日時は含めない）
 * @returns {Array}
 */
function 射手の一覧を重ねる(基, 手元, いま, 形の印) {
  const 手 = 一覧の配列(手元);
  if (!Array.isArray(基)) return 手;
  const 元 = 一覧の配列(基);
  const 基の索引 = new Map(元.map((形) => [形.id, 形]));
  const 手元の索引 = new Map(手.map((形) => [形.id, 形]));
  const 両方にいる = (id) => 基の索引.has(id) && 手元の索引.has(id);

  // 手元で消した射手を除く
  let 出 = 一覧の配列(いま).filter((形) => !(基の索引.has(形.id) && !手元の索引.has(形.id)));
  // 重なった id は 1 つにする（壊れた一覧を広げない）
  const 見た = new Set();
  出 = 出.filter((形) => {
    if (見た.has(形.id)) return false;
    見た.add(形.id);
    return true;
  });

  // 中身を変えた射手は手元の形に
  出 = 出.map((形) => {
    const 手元の形 = 手元の索引.get(形.id);
    if (!手元の形) return 形;
    const 基の形 = 基の索引.get(形.id);
    if (!基の形) return 形の印(手元の形) === 形の印(形) ? 形 : 手元の形;
    return 形の印(手元の形) !== 形の印(基の形) ? 手元の形 : 形;
  });

  // 並びを変えた
  const 基の順 = 元.map((形) => 形.id).filter((id) => 手元の索引.has(id));
  const 手元の順 = 手.map((形) => 形.id).filter((id) => 基の索引.has(id));
  if (基の順.join('') !== 手元の順.join('')) {
    const 席 = [];
    出.forEach((形, 番) => 両方にいる(形.id) && 席.push(番));
    const いまの形 = new Map(出.map((形) => [形.id, 形]));
    const 並べる = 手元の順.filter((id) => いまの形.has(id));
    席.forEach((番, i) => {
      出[番] = いまの形.get(並べる[i]);
    });
  }

  // 手元で足した射手を、手元での左隣の後ろに入れる
  手.forEach((形, 番) => {
    if (基の索引.has(形.id) || 出.some((x) => x.id === 形.id)) return;
    let 入れる所 = 0;
    for (let i = 番 - 1; i >= 0; i--) {
      const 左 = 出.findIndex((x) => x.id === 手[i].id);
      if (左 >= 0) {
        入れる所 = 左 + 1;
        break;
      }
    }
    出.splice(入れる所, 0, 形);
  });
  return 出;
}

/**
 * 取り消し・やり直しで戻す一覧に、新しい日時を打ち直す。
 *
 * 取り消しは「前の状態」をそのまま戻すので、射手の更新日時も古い値に戻る。
 * ライブ記録の突き合わせは日時で勝ち負けを決めるため、そのままだと相手の
 * 側では自分の値のほうが新しく見え、取り消しが無視される。主催者の画面
 * だけ戻って参加者の画面は戻らない、という食い違いになる。
 *
 * 中身が変わった射手にだけ打ち直す。変わっていないものまで触ると、
 * 相手が加えた新しい入力を古い内容で上書きしてしまう。
 */
function restampChangedArchers(戻す一覧, いまの一覧, 日時) {
  const 戻す = Array.isArray(戻す一覧) ? 戻す一覧 : [];
  const 索引 = new Map();
  (Array.isArray(いまの一覧) ? いまの一覧 : []).forEach((射手) => {
    if (射手 && 射手.id) 索引.set(射手.id, 射手);
  });
  return 戻す.map((射手) => {
    if (!射手 || !射手.id) return 射手;
    const いま = 索引.get(射手.id);
    if (いま && 射手が同じ(射手, いま)) return 射手;
    return Object.assign({}, 射手, { lastModified: 日時 });
  });
}

/**
 * ライブ名に使えない字が入っていれば、それを並べて返す（無ければ null）。
 *
 * Realtime Database の枝の名前には . $ # [ ] / と制御文字が使えない。
 * . $ # [ ] は書き込みが例外になるので開始そのものが失敗するが、
 * 「/」だけは例外にならず階層の区切りとして通ってしまう。そのため
 * 「5/8」のような日付を名前にすると live_sessions/{枝}/5/8 が作られ、
 * 名前の直下に state が無いので参加一覧にも出ず、参加も削除もできない
 * ライブが残る（本番に1件あった）。
 */
function ライブ名に使えない字(名前) {
  const 文 = typeof 名前 === 'string' ? 名前 : '';
  const 見つかった = [];
  for (const 字 of ['/', '.', '$', '#', '[', ']']) {
    if (文.includes(字)) 見つかった.push(字);
  }
  // 制御文字はまとめて1つの案内にする
  // eslint-disable-next-line no-control-regex -- 制御文字をわざと探す
  if (/[\u0000-\u001F\u007F]/.test(文)) 見つかった.push('改行などの制御文字');
  return 見つかった.length ? 見つかった.join(' ') : null;
}

/**
 * 参加一覧から外す目安。最終更新からこれを過ぎたライブは、もう使われて
 * いないものとして扱う。ライブは主催者・参加者のどちらが抜けても残る作りで、
 * 終わらせるのは「終了・保存」か一覧から消したときだけなので、放っておくと
 * 使われなくなったライブが溜まり続ける。
 */
const LIVE_STALE_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * ライブの最終更新として使う日時を取り出す。
 *
 * updated_at はサーバーが打った時刻（serverTimestamp）。端末の時計が狂って
 * いても正しい。timestamp のほうは書いた端末の時計で、「自分の送信の返りを
 * 無視する」判定に使うため端末の値のままにしてある。
 * updated_at を持たないのは、この仕組みより前に作られたライブだけ。
 */
function ライブの最終更新(state) {
  if (!state) return null;
  if (typeof state.updated_at === 'number') return state.updated_at;
  if (typeof state.timestamp === 'number') return state.timestamp;
  return null;
}

/**
 * 終わったライブか。finished … 保存されて終わった（src/storeSessions.js の saveSession が残す）・
 * stopped … 運営者がライブ記録を止めて終わった（src/storeLive.js の 続くライブを終える）
 */
const 終わったライブか = (state) => !!state && (state.status === 'finished' || state.status === 'stopped');

/**
 * ライブ節点の一覧を、参加一覧に出す形へ整える。
 *
 *   { 出す: ['朝練', ...], 古い: ['先月の練習', ...] }
 *
 * 「出す」は最終更新が新しい順。「古い」は一覧から外して消してよいもの。
 * 最終更新が分からないものは、古いとは見なさない。判断できないものを
 * 消すほうが危ないので、一覧には出したうえで残す。
 *
 * 「いま」にはサーバー時刻を渡すこと（端末の時計そのままだと、時計が
 * 大きく狂った端末が、使用中のライブを古いと見なして消しかねない）。
 *
 * 共有リンクの期限が切れたものも「古い」に入れる。期限が切れると、その
 * ライブの中身は決まりの側で読めなくなる（database.rules.json）。
 * 一覧に出したままだと、部員が押しても何も出ない「空のライブ」に入る。
 * 「古い」に入れておけば、一覧から消えたうえで片付けまで進む。
 */
function 参加できるライブ(節点, いま = Date.now()) {
  const 生きている = [];
  const 古い = [];
  Object.keys(節点 || {}).forEach((名) => {
    const 中身 = 節点[名];
    // state が無いものは、そもそも一覧に出さない（従来どおり）
    if (!中身 || !中身.state) return;
    // 終わったものは出さない。古くなったら片付ける
    if (終わったライブか(中身.state)) {
      const 終えた = ライブの最終更新(中身.state);
      if (終えた !== null && いま - 終えた > LIVE_STALE_MS) 古い.push(名);
      return;
    }
    // 期限は道しるべに載っている。載っていないもの（期限なし、または
    // 期限を足す前に配ったもの）は、これまでどおり日時だけで見る
    const 期限 = 中身.state.期限;
    if (typeof 期限 === 'number' && 期限 > 0 && いま >= 期限) {
      古い.push(名);
      return;
    }
    const 日時 = ライブの最終更新(中身.state);
    if (日時 !== null && いま - 日時 > LIVE_STALE_MS) {
      古い.push(名);
      return;
    }
    生きている.push({ 名, 日時: 日時 === null ? 0 : 日時 });
  });
  生きている.sort((甲, 乙) => 乙.日時 - 甲.日時);
  return { 出す: 生きている.map((一つ) => 一つ.名), 古い };
}

/**
 * 1立の射数。弓道では4射で1立。
 *
 * 記録表の描き方（ArcherColumnView.js / LabelColumn.js）では、
 * いまも 4 が直接書いてある。ここを変えてもそちらは追随しないので注意
 *（ストアの 立を閉じる は立の番号を受け取るだけなので、4 は持っていない）。
 * 途中交代の単位（ManualSubstitutionModal.js）だけがこれを見ている。
 */
const 一立の射数 = 4;

/** 射数から立の数を出す。半端が出ても、その端数で1立と数える（8射→2立、6射→2立） */
function 立の数(射数) {
  const 数 = Number(射数);
  if (!Number.isFinite(数) || 数 <= 0) return 1;
  return Math.max(1, Math.ceil(数 / 一立の射数));
}

/**
 * 立の番号（1始まり）から、その立の1本目が何射目かを返す（0始まりの位置）。
 * 2立目なら 4（＝5射目）。範囲の外は端に寄せる。
 */
function 立の頭の射(立番号, 射数) {
  const 数 = Number(立番号);
  if (!Number.isFinite(数)) return 0;
  const 上限 = 立の数(射数);
  const 収めた = Math.min(Math.max(Math.round(数), 1), 上限);
  return (収めた - 1) * 一立の射数;
}

/** 何射目（0始まり）が何立目かを返す（1始まり） */
function 射の立番号(位置) {
  const 数 = Number(位置);
  if (!Number.isFinite(数) || 数 < 0) return 1;
  return Math.floor(数 / 一立の射数) + 1;
}

/**
 * 人を学年でまとめる。記録表の人の選択と同じ分け方にそろえる。
 *
 * ・卒業生（進級で 4年生は grade:5 になる。卒業生の印を持つ人も）はひとまとめ。
 * ・学年の無い人は「その他/ゲスト」。卒業生か・その他かは src/gakunen.js で決める。
 * ・退部した人は「退部」でひとまとめ（現役の学年に混ぜない）。
 * ・並びは 1年生→…→その他/ゲスト→卒業生→退部。
 *
 * 返す印は文字（'1' '2' … '0' '卒' '退'）。開け閉めの覚えに使うため、
 * 数と文字が混ざらないようにしてある。
 */
function 学年でまとめる(人たち) {
  const 束 = {};
  (Array.isArray(人たち) ? 人たち : []).forEach((人) => {
    if (!人) return;
    // 退部した人は現役の学年に混ぜず、卒業生の後ろ（いちばん最後）に「退部」でまとめる
    const 印 = 学.退部した人か(人)
      ? '退'
      : 学.卒業生か(人)
        ? '卒'
        : 学.その他か(人)
          ? '0'
          : String(学.学年の値(人));
    (束[印] || (束[印] = [])).push(人);
  });
  const 順 = (印) => (印 === '退' ? Infinity : 学.学年の順(束[印][0]));
  return Object.keys(束)
    .sort((甲, 乙) => 順(甲) - 順(乙))
    .map((印) => ({
      学年: 印,
      // 退部の呼び方は団体の種類による（学年の無い団体は「退会」）
      題:
        印 === '退'
          ? 学.在籍の名前(学.在籍.退部)
          : 学.学年の名前(束[印][0], null, { 生: true, その他: 'その他/ゲスト' }),
      人たち: 束[印],
    }));
}

/**
 * 見張り（onSnapshot）が届けた一覧が、手元の一覧と同じか。
 *
 * 見張りは届くたびに全部の項目を作り直すので、中身が同じでも配列も項目も別物になる。
 * そのまま書くと、画面ぜんぶが描き直され、端末への控え（大きい団体で 2MB）も
 * 書き直される。変更は必ず lastModified を上げる決まりなので、id・lastModified・
 * syncStatus・tags が並びごと同じなら「同じ」とみなす。
 * @param {Array} 旧
 * @param {Array} 新
 * @returns {boolean}
 */
function 一覧が同じか(旧, 新) {
  if (!Array.isArray(旧) || !Array.isArray(新) || 旧.length !== 新.length) return false;
  const ミリ秒 = (値) => (値 && typeof 値.toMillis === 'function' ? 値.toMillis() : 値 || 0);
  const タグ = (x) => (Array.isArray(x.tags) ? x.tags.join('\u0001') : '');
  for (let i = 0; i < 旧.length; i++) {
    const a = 旧[i];
    const b = 新[i];
    if (!a || !b) return a === b;
    if (a.id !== b.id) return false;
    if (ミリ秒(a.lastModified) !== ミリ秒(b.lastModified)) return false;
    if (a.syncStatus !== b.syncStatus) return false;
    if (タグ(a) !== タグ(b)) return false;
  }
  return true;
}

/**
 * 送れていないもの（記録・メンバー・卒業生・ゴミ箱）が残っているか。記録画面の雲の印が、届くまで青のままに
 * するのに使う（同期が終わっただけで緑にしない。書き込みは待たずに投げるので、終わった時点ではまだ届いていない）。
 * 店が変わるたびに呼ばれるので、4 つの一覧のどれかが入れ替わったときだけ数え直す（○×を押すたびに全部を見ない）
 * @param {{sessions?: Array, members?: Array, alumni?: Array, trash?: Array}} 状態
 * @returns {boolean}
 */
function 送れていないものがあるか(状態) {
  const 元 = [状態.sessions, 状態.members, 状態.alumni, 状態.trash];
  const 前 = 送れていないかの控え;
  if (前.元 && 元.every((一覧, i) => 一覧 === 前.元[i])) return 前.答え;
  前.元 = 元;
  前.答え = 元.some(
    (一覧) => Array.isArray(一覧) && 一覧.some((一つ) => 一つ && 一つ.syncStatus === '未同期')
  );
  return 前.答え;
}
const 送れていないかの控え = { 元: null, 答え: false };

module.exports = {
  送れていないものがあるか,
  一覧が同じか,
  学年でまとめる,
  一立の射数,
  立の数,
  立の頭の射,
  射の立番号,
  toMillis,
  trashedAtMillis,
  境目を進める,
  起動のしかた,
  雲で戻された記録,
  もう移ったid,
  まだゴミ箱に在る,
  消したあと雲で書かれた記録,
  全部そろえ直す間隔,
  記録の日時を数に,
  記録を雲の形に,
  番号の入れ物にそろえる,
  mergeById,
  ライブへ送る形の射手,
  射手の見比べ形,
  届いた射手に合わせる,
  見比べる文字,
  一覧の配列,
  射手の一覧を重ねる,
  印だけの差分,
  差分を当てる,
  項目の差分,
  項目差分を当てる,
  直しを今の記録に重ねる,
  射数の差分,
  射数差を当てる,
  自分の射手か,
  自分の記録か,
  見える記録数,
  盤面を射数にそろえる,
  終わったライブか,
  参加できるライブ,
  ライブの最終更新,
  ライブ名に使えない字,
  LIVE_STALE_MS,
  normalizeArrowLocations,
  restampChangedArchers,
  dropUndefinedDeep,
  normalizeTag,
  タグの見た目,
  cleanUpTagsArray,
  cleanUpSessions,
  記録の射手を整える,
  generateUniquePersonalId,
  SYNCED,
  UNSYNCED,
  CLOUD_NEWER_MARGIN_MS,
  SERVER_STAMP_WINDOW_MS,
};
