'use strict';
/**
 * 端末ごとに電波が切れる、偽の Firestore。2 台の端末で同じ団体を使う検査（test/futariDoki.test.js）の台。
 * storeHarness の偽の Firestore は、端末が 1 台で、電波も送り待ちも無い。
 *   サーバー … 書類の本体。commit は順に当て、無い文書の update は一括ごと断る（not-found）
 *   端末 … つながっている間はサーバーの中身＋自分の送り待ち、切れている間は切れたときの控え＋送り待ちを見せる。
 *           書き込みは送り待ちの列に入り、つながっている間に 1 つずつ届く。開き直しても列は残る（返事を待つ人はいなくなる）
 */
const { 偽の日時, 点の道を入れる } = require('../../src/nisenoKumo');

const 比べる値 = (x) => (x instanceof 偽の日時 ? x.toMillis() : x);
const 型 = (x) => (x instanceof 偽の日時 ? '日時' : typeof x);
const 誤り = (code, 文) => Object.assign(new Error(文 || code), { code });

function サーバーを作る() {
  const 保管庫 = new Map();
  const 端末たち = new Set();
  let 最後の時刻 = 0;
  const 表 = (道) => {
    if (!保管庫.has(道)) 保管庫.set(道, new Map());
    return 保管庫.get(道);
  };
  return {
    表,
    保管庫,
    端末たち,
    届く(操作) {
      for (const o of 操作)
        if (o.種類 === 'update' && !表(o.道).has(o.id)) throw 誤り('not-found', 'No document to update');
      // 書き込みの時刻は必ず進む（同じ文書への 2 つの書き込みが同じ時刻になることは、本物では無い）
      最後の時刻 = Math.max(Date.now(), 最後の時刻 + 1);
      当てる(表, 操作, () => new 偽の日時(最後の時刻));
      for (const 端末 of 端末たち) 端末.知らせる();
    },
  };
}

/** 便りの中身を見比べる文字（id・中身・送り待ちか・控えからか） */
const 便りの印 = (答え) => {
  const 一つ = (d) => [
    d.id,
    d.exists ? d.exists() : true,
    d.data(),
    d.metadata && d.metadata.hasPendingWrites,
  ];
  const 文書たち = [];
  if (typeof 答え.forEach === 'function') 答え.forEach((d) => 文書たち.push(一つ(d)));
  else 文書たち.push(一つ(答え));
  return JSON.stringify([文書たち, 答え.metadata], (鍵, 値) =>
    値 && typeof 値.toMillis === 'function' ? { __時: 値.toMillis() } : 値
  );
};

const 解く = (値, 時刻) => {
  if (Array.isArray(値)) return 値.map((v) => 解く(v, 時刻));
  if (値 instanceof Date) return new 偽の日時(値.getTime());
  if (値 instanceof 偽の日時) return 値;
  if (値 && typeof 値 === 'object') {
    if (値.__サーバー日時) return 時刻();
    const 出 = {};
    for (const k in 値) 出[k] = 解く(値[k], 時刻);
    return 出;
  }
  return 値;
};
const 同じ = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const 重ねる = (今, 値) => {
  const 出 = {};
  for (const k in 値) {
    const v = 値[k];
    const 元 = 今 && Array.isArray(今[k]) ? 今[k] : [];
    if (v && v.__配列に足す)
      出[k] = v.__配列に足す.reduce((並, x) => (並.some((y) => 同じ(x, y)) ? 並 : [...並, x]), 元);
    else if (v && v.__配列から外す) 出[k] = 元.filter((y) => !v.__配列から外す.some((x) => 同じ(x, y)));
    else 出[k] = v;
  }
  return 出;
};
function 当てる(表, 操作, 時刻) {
  for (const o of 操作) {
    const t = 表(o.道);
    if (o.種類 === 'delete') {
      t.delete(o.id);
      continue;
    }
    const 前 = t.get(o.id);
    if (o.種類 === 'update' && !前) continue; // 手元の見え方だけ。サーバーは先に断る
    const 次 =
      o.種類 === 'set' && !o.重ねる
        ? 重ねる({}, o.値)
        : Object.assign({}, 前 || {}, 重ねる(前, o.種類 === 'update' ? 点の道を入れる(前, o.値) : o.値));
    const 形 = 解く(次, 時刻);
    for (const k of Object.keys(形)) if (形[k] && 形[k].__欄を消す) delete 形[k];
    t.set(o.id, 形);
  }
}
const undefinedを探す = (値, 名) => {
  if (値 === undefined) throw new Error(`Unsupported field value: undefined (${名})`);
  if (Array.isArray(値)) 値.forEach((v, i) => undefinedを探す(v, `${名}.${i}`));
  else if (値 && typeof 値 === 'object' && Object.getPrototypeOf(値) === Object.prototype)
    for (const [k, v] of Object.entries(値)) undefinedを探す(v, `${名}.${k}`);
};

/** 端末 1 台の口。開き直しは 閉じる() のあと、同じ口を新しい店に渡す */
function 端末を作る(サーバー, 乱) {
  const 自 = { 電波: true, 列: [], 見張り: new Set(), 控え: null, 流している: false, 断られた: [], 代: 0 };
  const 往復 = () => 5 + Math.floor(乱() * 60);
  const 待つ = (ms) => new Promise((r) => setTimeout(r, ms));
  /** 今この端末に見える中身。送り待ちを重ねる（送り待ちのサーバー日時は null＝本物の data() と同じ） */
  const 見える表 = (道) => {
    const 元 = 自.電波 ? サーバー.表(道) : 自.控え.get(道) || new Map();
    const 出 = new Map(元);
    const 未 = new Set();
    for (const 束 of 自.列) {
      const 絞 = 束.操作.filter((o) => o.道 === 道);
      if (!絞.length) continue;
      当てる(
        () => 出,
        絞,
        () => null
      );
      絞.forEach((o) => 未.add(o.id));
    }
    return { 出, 未 };
  };
  const 当たる = (v, { 欄, 比べ, 値 }, id, 未か) => {
    let 元 = 欄 && 欄.__文書のid ? id : v ? v[欄] : undefined;
    if (元 === null && 未か) 元 = new 偽の日時(Date.now()); // 送り待ちのサーバー日時は、見積もりで比べる
    if (比べ === 'in') return 値.some((x) => 型(元) === 型(x) && 比べる値(元) === 比べる値(x));
    if (型(元) !== 型(値)) return false;
    const [x, y] = [比べる値(元), 比べる値(値)];
    return { '>': x > y, '>=': x >= y, '<': x < y, '<=': x <= y, '==': x === y }[比べ];
  };
  const 一覧 = (対象) => {
    const { 出, 未 } = 見える表(対象.道);
    let 並 = [...出.entries()];
    for (const c of 対象.絞り || []) 並 = 並.filter(([id, v]) => 当たる(v, c, id, 未.has(id)));
    for (const 組 of 対象.または || [])
      並 = 並.filter(([id, v]) => 組.some((c) => 当たる(v, c, id, 未.has(id))));
    if (対象.上限) 並 = 並.slice(0, 対象.上限);
    const docs = 並.map(([id, v]) => ({
      id,
      data: () => v,
      exists: () => true,
      ref: { 道: 対象.道, id, path: `${対象.道}/${id}` },
      metadata: { hasPendingWrites: 未.has(id), fromCache: !自.電波 },
    }));
    return {
      docs,
      forEach: (f) => docs.forEach(f),
      empty: !docs.length,
      size: docs.length,
      metadata: { fromCache: !自.電波, hasPendingWrites: docs.some((d) => d.metadata.hasPendingWrites) },
    };
  };
  const 一枚 = (参照) => {
    const { 出, 未 } = 見える表(参照.道);
    const v = 出.get(参照.id);
    return {
      id: 参照.id,
      exists: () => v !== undefined,
      data: () => v,
      metadata: { hasPendingWrites: 未.has(参照.id), fromCache: !自.電波 },
    };
  };
  // 置き場ごとの、見張りの便りの遅れ（ミリ秒）。本物は、同じ取引で書いた「履歴」と「ゴミ箱」の便りが、見張りごとに
  // 300〜400 ミリ秒離れて届く（2027-01-01 に検証環境で測った）
  自.便りの遅れ = {};
  自.知らせる = () => {
    for (const v of 自.見張り) v.予約する();
  };
  const 流す = async () => {
    if (自.流している) return;
    自.流している = true;
    while (自.列.length && 自.電波) {
      await 待つ(往復());
      if (!自.電波) break;
      const 束 = 自.列[0];
      try {
        サーバー.届く(束.操作);
        自.列.shift();
        束.済んだ && 束.済んだ();
        (束.待つ人 || []).forEach((済んだ) => 済んだ());
      } catch (e) {
        自.列.shift();
        自.断られた.push(e.code);
        束.だめ && 束.だめ(e);
        (束.待つ人 || []).forEach((済んだ) => 済んだ());
      }
      自.知らせる();
    }
    自.流している = false;
    if (自.列.length && 自.電波) 流す();
  };
  const 送る = (操作) => {
    for (const o of 操作) if (o.値) undefinedを探す(o.値, o.道 + '/' + o.id);
    const 約束 = new Promise((済んだ, だめ) => 自.列.push({ 操作, 済んだ, だめ }));
    約束.catch(() => {});
    自.知らせる();
    流す();
    return 約束;
  };
  const 参照を作る = (db, 道, ...続き) => {
    const 全部 = [道, ...続き.map(String)].join('/').split('/');
    const id = 全部.pop();
    return { 道: 全部.join('/'), id, path: [...全部, id].join('/') };
  };
  const op = {
    set: (r, 値, 選) => ({ 種類: 'set', 道: r.道, id: r.id, 値, 重ねる: !!(選 && 選.merge) }),
    update: (r, 値) => ({ 種類: 'update', 道: r.道, id: r.id, 値 }),
    delete: (r) => ({ 種類: 'delete', 道: r.道, id: r.id }),
  };
  const 読む = async (形) => {
    if (自.電波) await 待つ(往復());
    return 形();
  };
  const サーバーから = async (形) => {
    if (!自.電波) throw 誤り('unavailable');
    await 待つ(往復());
    if (!自.電波) throw 誤り('unavailable');
    return 形();
  };
  自.api = {
    collection: (db, 道) => ({ 道 }),
    doc: 参照を作る,
    query: (集まり, ...条件) => ({
      道: 集まり.道,
      絞り: 条件.filter((c) => c && c.絞り).map((c) => c.絞り),
      または: 条件.filter((c) => c && c.または).map((c) => c.または),
      上限: (条件.find((c) => c && c.上限) || {}).上限,
    }),
    where: (欄, 比べ, 値) => ({ 絞り: { 欄, 比べ, 値 } }),
    documentId: () => ({ __文書のid: true }),
    or: (...c) => ({ または: c.map((x) => x.絞り) }),
    orderBy: () => ({}),
    limit: (n) => ({ 上限: n }),
    serverTimestamp: () => ({ __サーバー日時: true }),
    deleteField: () => ({ __欄を消す: true }),
    arrayUnion: (...x) => ({ __配列に足す: x }),
    arrayRemove: (...x) => ({ __配列から外す: x }),
    Timestamp: 偽の日時,
    getDoc: (r) => 読む(() => 一枚(r)),
    getDocs: (q) => 読む(() => 一覧(q)),
    getDocFromServer: (r) => サーバーから(() => 一枚(r)),
    getDocsFromServer: (q) => サーバーから(() => 一覧(q)),
    setDoc: (r, v, 選) => 送る([op.set(r, v, 選)]),
    updateDoc: (r, v) => 送る([op.update(r, v)]),
    deleteDoc: (r) => 送る([op.delete(r)]),
    writeBatch: () => {
      const 操作 = [];
      return {
        set: (...a) => 操作.push(op.set(...a)),
        update: (...a) => 操作.push(op.update(...a)),
        delete: (...a) => 操作.push(op.delete(...a)),
        commit: () => (操作.length ? 送る(操作) : Promise.resolve()),
      };
    },
    // 溜まっている自分の書き込みが全部届くまで（断られた分も届いたうち）。圏外なら、つながるまで返らない
    waitForPendingWrites: async () => {
      const 終わり = 自.列[自.列.length - 1];
      if (終わり) await new Promise((済んだ) => (終わり.待つ人 = [...(終わり.待つ人 || []), 済んだ]));
    },
    // 本物と同じく、読んでから書くまでにほかの端末が書いていたら、読み直してやり直す（5 回まで）
    runTransaction: async (db, 手) => {
      const 代 = 自.代;
      // 途中で閉じたら、続きは走らない（本物はアプリごと消える）
      const 閉じたら止まる = () => (自.代 === 代 ? null : new Promise(() => {}));
      for (let 回 = 0; 回 < 5; 回++) {
        if (!自.電波) throw 誤り('unavailable');
        await 待つ(往復());
        await 閉じたら止まる();
        if (!自.電波) throw 誤り('unavailable');
        const 操作 = [];
        const 読んだ = [];
        const 返り = await 手({
          get: async (r) => {
            const v = サーバー.表(r.道).get(r.id);
            読んだ.push([r, v]);
            return { id: r.id, exists: () => v !== undefined, data: () => v };
          },
          set: (...a) => 操作.push(op.set(...a)),
          update: (...a) => 操作.push(op.update(...a)),
          delete: (...a) => 操作.push(op.delete(...a)),
        });
        if (!読んだ.length && !操作.length) return 返り;
        await 待つ(往復());
        await 閉じたら止まる();
        if (!自.電波) throw 誤り('unavailable');
        // 書かずに読んだだけの文書も、送る瞬間に変わっていないかを確かめる（本物の VerifyMutation と同じ）
        if (読んだ.some(([r, v]) => サーバー.表(r.道).get(r.id) !== v)) continue;
        if (操作.length) サーバー.届く(操作);
        return 返り;
      }
      throw 誤り('aborted');
    },
    onSnapshot: (対象, ...手) => {
      const 受ける = typeof 手[0] === 'function' ? 手[0] : 手[1];
      const v = { 生きて: true, 待ち: false };
      const 渡す = (答え) => {
        if (!v.生きて) return;
        // 本物と同じく、答えが前の便りと変わらなければ便りを出さない（最初の 1 回は必ず出す）。前は、雲のどこかが
        // 変わるたびに全部の見張りが動いたので、次の便りが来ないと治らない食い違いが隠れていた（2027-01-01）
        const 印 = 便りの印(答え);
        if (印 === v.前の印) return;
        v.前の印 = 印;
        受ける(答え);
      };
      const いまの答え = () => (対象.id != null ? 一枚(対象) : 一覧(対象));
      v.予約する = () => {
        // 便りを遅らせる置き場は、変わるたびに、そのときの中身を遅れて順に渡す
        const 遅れ = 自.便りの遅れ[対象.道.split('/').pop()];
        if (遅れ) {
          const 答え = いまの答え();
          setTimeout(() => 渡す(答え), 遅れ);
          return;
        }
        if (v.待ち) return;
        v.待ち = true;
        setTimeout(
          () => {
            v.待ち = false;
            if (v.生きて) 渡す(いまの答え());
          },
          1 + Math.floor(乱() * 20)
        );
      };
      自.見張り.add(v);
      v.予約する();
      return () => {
        v.生きて = false;
        自.見張り.delete(v);
      };
    },
  };
  自.電波を切る = () => {
    if (!自.電波) return;
    自.控え = new Map([...サーバー.保管庫].map(([道, t]) => [道, new Map(t)]));
    自.電波 = false;
    自.知らせる();
  };
  自.電波を戻す = () => {
    if (自.電波) return;
    自.電波 = true;
    自.知らせる();
    流す();
  };
  /** アプリを閉じる。見張りと、返事を待つ人がいなくなる（送り待ちの列は端末に残る） */
  自.閉じる = () => {
    for (const v of 自.見張り) v.生きて = false;
    自.見張り.clear();
    for (const 束 of 自.列) 束.済んだ = 束.だめ = 束.待つ人 = null;
    自.代++;
    // 閉じたアプリの続き（時間切れのあとの送り直しなど）は、もう何も書けない。次に開く店には新しい口を渡す
    const 古い = 自.api;
    自.api = Object.assign({}, 古い);
    for (const 名 of ['setDoc', 'updateDoc', 'deleteDoc', 'runTransaction', 'waitForPendingWrites'])
      古い[名] = () => new Promise(() => {});
    古い.writeBatch = () => ({ set() {}, update() {}, delete() {}, commit: () => new Promise(() => {}) });
  };
  自.状態 = {};
  サーバー.端末たち.add(自);
  return 自;
}

module.exports = { サーバーを作る, 端末を作る };
