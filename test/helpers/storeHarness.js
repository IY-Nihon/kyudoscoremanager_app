/**
 * ストアを手元だけで動かすための土台。
 *
 * useScoreStore.js は Firebase と React Native の部品を読み込むため、
 * そのままでは node で動かない。ここで偽物に差し替えてから読み込む。
 *
 * 偽の Firestore は「何を書こうとしたか」を覚えるだけで、実際の通信はしない。
 * 通信できない状態も作れる（送信の約束が返らないまま止まる＝実物と同じ振る舞い）。
 * これで、これまで検証環境のブラウザで手作業に近い形で確かめていたことを、
 * 通信なしで一瞬で回せるようになる。
 */
'use strict';

// ストアは作業ログを console.log で出す（日本語で始まる行もある）。node:test の子プロセスでは、
// 標準出力の文字が結果の枠と同じ読み取りに入ると、親が読み違えてテストファイルごと落ちる
// （Node v24.15.0 の不具合）。枠以外の出力を標準エラーへ回す（理由は quietStdout.cjs）
require('./quietStdout.cjs');

const path = require('path');
const Module = require('module');

const SRC = path.resolve(__dirname, '../../src');

/** いつまでも決着しない約束。通信できないときの setDoc / commit と同じ */
const 決着しない = () => new Promise(() => {});

/**
 * 偽の日時（Firestore の Timestamp の代わり）。
 *
 * 本物は serverTimestamp() も Date も、日時型（Timestamp）にして返す。偽物が数で返していた
 * ころは、「数で絞る問い合わせは日時型の文書に当たらない」ことが検査で見えなかった
 * （差分の同期が 8/3 から空振りしていた。2026-09-24 に見つけた）。
 * valueOf も本物に合わせて文字にする。数のつもりで引き算すると検査でも崩れる
 */
class 偽の日時 {
  constructor(ミリ秒) {
    this.ミリ秒 = Number(ミリ秒);
    this.seconds = Math.floor(this.ミリ秒 / 1000);
    this.nanoseconds = (this.ミリ秒 - this.seconds * 1000) * 1e6;
  }
  toMillis() {
    return this.ミリ秒;
  }
  toDate() {
    return new Date(this.ミリ秒);
  }
  valueOf() {
    // 本物の Timestamp.valueOf と同じ形（秒を 12 桁に埋めた文字）
    return String(this.seconds + 1e12).slice(1) + '.' + String(this.nanoseconds + 1e9).slice(1);
  }
  isEqual(他) {
    return 他 instanceof 偽の日時 && 他.ミリ秒 === this.ミリ秒;
  }
  static fromMillis(ミリ秒) {
    return new 偽の日時(ミリ秒);
  }
  static fromDate(日) {
    return new 偽の日時(日.getTime());
  }
  static now() {
    return new 偽の日時(Date.now());
  }
}

/**
 * 問い合わせの比べ方。本物は、範囲（> >= < <=）で比べると**同じ型の値だけ**に当たる
 * （数で絞ると日時型の文書は返らない。本番で確かめた）。偽物も同じにする
 */
const 値の型 = (x) => (x instanceof 偽の日時 ? '日時' : typeof x);
const 比べる値 = (x) => (x instanceof 偽の日時 ? x.toMillis() : x);

/**
 * 偽の Firestore。
 * 保管庫は { 'groups/100001/sessions': Map<id, データ> } の形で持つ。
 */
function 偽Firestore() {
  const 保管庫 = new Map();
  const 記録 = []; // 何をしたかの履歴
  const 見張り = []; // onSnapshot の登録
  /** where 1 つに当たるか。欄が documentId() なら文書の id で比べる */
  const 当たる = (v, { 欄, 比べ, 値 }, id) => {
    const 元 = 欄 && 欄.__文書のid ? id : v ? v[欄] : undefined;
    // in は並べた値のどれかと等しいか（本物と同じく、型の違う値には当たらない。30 件まで）
    if (比べ === 'in') {
      if (!Array.isArray(値) || 値.length > 30) throw new Error('in は 30 件までの並び（本物と同じ）');
      return 値.some((一つ) => 値の型(元) === 値の型(一つ) && 比べる値(元) === 比べる値(一つ));
    }
    if (値の型(元) !== 値の型(値)) return false;
    const x = 比べる値(元);
    const y = 比べる値(値);
    if (比べ === '>') return x > y;
    if (比べ === '>=') return x >= y;
    if (比べ === '<') return x < y;
    if (比べ === '<=') return x <= y;
    if (比べ === '==') return x === y;
    return true;
  };
  /** query の where / or / limit を当てる（[id, 値] の並びに） */
  const 絞る = (並び, 対象) => {
    let 出 = 並び;
    for (const 絞り of (対象 && 対象.絞り) || []) 出 = 出.filter(([id, v]) => 当たる(v, 絞り, id));
    // or(...) はどれか 1 つに当たればよい
    for (const 組 of (対象 && 対象.または) || [])
      出 = 出.filter(([id, v]) => 組.some((絞り) => 当たる(v, 絞り, id)));
    if (対象 && 対象.上限) 出 = 出.slice(0, 対象.上限);
    return 出;
  };
  // 遅延: 送信が決着するまでの時間(ms)。0 ならすぐ決着する。
  // 「送信中にもう一度編集する」場面を作るために要る。
  // 控えから答える: getDocs が雲ではなく端末の控え（IndexedDB）から答えた形にする
  //（本物は電波が無いとエラーにせず控えから返し、metadata.fromCache が真になる）
  const 状態 = { オフライン: false, 失敗させる: false, 遅延: 0, 控えから答える: false };

  const 取り出す = (道) => {
    if (!保管庫.has(道)) 保管庫.set(道, new Map());
    return 保管庫.get(道);
  };

  // 本物は undefined を書こうとすると、送る前にその場で投げる（ignoreUndefinedProperties を入れていない）。
  // 偽物が黙って受け取っていたので、期（termKi）に undefined を入れて送れない穴が検査で見えなかった（10/25）
  const undefinedを探す = (値, 名) => {
    if (値 === undefined) throw new Error(`Unsupported field value: undefined (found in field ${名})`);
    if (Array.isArray(値)) 値.forEach((中, 番) => undefinedを探す(中, `${名}.${番}`));
    else if (値 && typeof 値 === 'object' && Object.getPrototypeOf(値) === Object.prototype)
      for (const [鍵, 中] of Object.entries(値)) undefinedを探す(中, 名 ? `${名}.${鍵}` : 鍵);
  };
  const 送る = (やること) => {
    for (const 一つ of やること.操作 || [])
      if (一つ.種類 === 'set' || 一つ.種類 === 'update') undefinedを探す(一つ.値, '');
    記録.push(やること);
    if (状態.オフライン) {
      // 手元には先に反映する（Firestore のオフライン永続化と同じ）
      適用(やること);
      通知();
      return 決着しない();
    }
    // 決まりに断られた形（permission-denied）。断る(やること) が真の書き込みだけ（4 段目の送れない記録の検査）
    if (状態.断る && 状態.断る(やること))
      return Promise.reject(
        Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
      );
    if (状態.失敗させる) return Promise.reject(new Error('偽の失敗'));
    if (状態.遅延 > 0) {
      // 送信中の状態を作る。決着したときに初めてクラウドへ反映する
      return new Promise((r) =>
        setTimeout(() => {
          (適用(やること), 通知(), r());
        }, 状態.遅延)
      );
    }
    適用(やること);
    通知();
    return Promise.resolve();
  };

  /**
   * serverTimestamp() の目印を、届いた時点の実際の時刻に置き換える。
   * 本物の Firestore はサーバー側でこれを行う。置き換えないと日時が読めず、
   * 突き合わせの比較が常に成立しなくなる（検査が意味を持たなくなる）。
   */
  const 解決 = (値) => {
    if (Array.isArray(値)) return 値.map(解決);
    // Date も日時型で返す（本物と同じ）
    if (値 instanceof Date) return new 偽の日時(値.getTime());
    if (値 instanceof 偽の日時) return 値;
    if (値 && typeof 値 === 'object') {
      if (値.__サーバー日時) return new 偽の日時(Date.now());
      const out = {};
      for (const k in 値) out[k] = 解決(値[k]);
      return out;
    }
    return 値;
  };

  const 適用 = (やること) => {
    for (const o of やること.操作) {
      const 表 = 取り出す(o.道);
      if (o.種類 === 'delete') 表.delete(o.id);
      else if (o.種類 === 'set')
        // merge を渡されたときは、本物と同じく、渡した鍵だけを重ねる。
        // 差を付けないと「消えないはずの中身が消える」検査が書けない
        表.set(o.id, 解決(o.重ねる ? Object.assign({}, 表.get(o.id) || {}, o.値) : Object.assign({}, o.値)));
      else if (o.種類 === 'update') 表.set(o.id, 解決(Object.assign({}, 表.get(o.id) || {}, o.値)));
      // deleteField() の欄は消す（本物と同じ）
      if (o.種類 !== 'delete' && 表.has(o.id)) {
        const 中身 = 表.get(o.id);
        for (const k of Object.keys(中身 || {})) if (中身[k] && 中身[k].__欄を消す) delete 中身[k];
      }
    }
  };

  const 通知 = () => {
    for (const v of 見張り) v.発火();
  };

  const api = {
    collection: (db, 道) => ({ 道 }),
    // doc(db, 'group_accounts', '100001') も
    // doc(db, 'group_accounts', '100001', 'private', 'consent') も受ける。
    // 下の階層を潰して親と同じ場所にすると、分けたつもりの検査が
    // 何も確かめていないことになる（実際それで見落とした）
    doc: (db, 道, ...続き) => {
      if (!続き.length) return { 道: 道, id: null };
      const 全部 = [道, ...続き.map(String)];
      const id = 全部.pop();
      // path は本物の参照と同じ「groups/…/sessions/id」（店の書き込みの包みが、記録の置き場かを見る。src/storeShared.js）
      return { 道: 全部.join('/'), id, path: [...全部, id].join('/') };
    },
    // 絞り込みは where（>, >=, <, <=, ==）と limit だけ写す。記録の見張りが
    // 「直近30日・最大100件」なのを再現するため（無いと、窓の外の記録が
    // 落とされる不具合を検査で作れない）
    query: (集まり, ...条件) => ({
      道: 集まり.道,
      絞り: 条件.filter((c) => c && c.絞り).map((c) => c.絞り),
      または: 条件.filter((c) => c && c.または).map((c) => c.または),
      上限: (条件.find((c) => c && c.上限) || {}).上限,
    }),
    where: (欄, 比べ, 値) => ({ 絞り: { 欄, 比べ, 値 } }),
    documentId: () => ({ __文書のid: true }),
    or: (...条件) => ({ または: 条件.map((c) => c.絞り) }),
    orderBy: () => ({}),
    limit: (n) => ({ 上限: n }),
    serverTimestamp: () => ({ __サーバー日時: true }),
    deleteField: () => ({ __欄を消す: true }),
    Timestamp: 偽の日時,
    getDoc: (参照) => {
      const 値 = 取り出す(参照.道).get(参照.id);
      return { exists: () => 値 !== undefined, data: () => 値, id: 参照.id };
    },
    // Firestore の runTransaction。読んで、書く。実物は競合すると読み直してやり直すが、偽物は 1 回で通す
    // （競合の検査はここではしない）。書き込みは一括と同じ道（送る）を通るので、オフラインなら決着しない
    runTransaction: async (db, 決める) => {
      const 操作 = [];
      const 取引 = {
        get: (参照) => api.getDoc(参照),
        update: (参照, 値) => 操作.push({ 種類: 'update', 道: 参照.道, id: 参照.id, 値 }),
        set: (参照, 値, 選び) =>
          操作.push({ 種類: 'set', 道: 参照.道, id: 参照.id, 値, 重ねる: !!(選び && 選び.merge) }),
        delete: (参照) => 操作.push({ 種類: 'delete', 道: 参照.道, id: 参照.id }),
      };
      const 結果 = await 決める(取引);
      if (操作.length) await 送る({ 種別: 'transaction', 操作 });
      return 結果;
    },
    getDocs: async (集まり) => {
      const 表 = 取り出す(集まり.道);
      const 一覧 = 絞る([...表.entries()], 集まり).map(([id, 値]) => ({
        id,
        data: () => 値,
        // 逆引き表の整理は d.ref を使って消すので、参照も返す
        ref: { 道: 集まり.道, id },
        metadata: { hasPendingWrites: false },
      }));
      return {
        forEach: (f) => 一覧.forEach(f),
        docs: 一覧,
        empty: 一覧.length === 0,
        size: 一覧.length,
        metadata: { fromCache: !!状態.控えから答える, hasPendingWrites: false },
      };
    },
    setDoc: (参照, 値, 選び) =>
      送る({
        種別: 'setDoc',
        操作: [{ 種類: 'set', 道: 参照.道, id: 参照.id, 値, 重ねる: !!(選び && 選び.merge) }],
      }),
    updateDoc: (参照, 値) =>
      送る({ 種別: 'updateDoc', 操作: [{ 種類: 'update', 道: 参照.道, id: 参照.id, 値 }] }),
    deleteDoc: (参照) => 送る({ 種別: 'deleteDoc', 操作: [{ 種類: 'delete', 道: 参照.道, id: 参照.id }] }),
    writeBatch: () => {
      const 操作 = [];
      return {
        set: (参照, 値, 選び) =>
          操作.push({ 種類: 'set', 道: 参照.道, id: 参照.id, 値, 重ねる: !!(選び && 選び.merge) }),
        update: (参照, 値) => 操作.push({ 種類: 'update', 道: 参照.道, id: 参照.id, 値 }),
        delete: (参照) => 操作.push({ 種類: 'delete', 道: 参照.道, id: 参照.id }),
        commit: () => 送る({ 種別: 'batch', 操作 }),
      };
    },
    onSnapshot: (対象, 受け取る, 誤りを受ける) => {
      // 決まりに断られた見張り（見張りを断る(道) が真）。本物と同じく誤りを 1 回渡して止まる（何も届かない）
      if (状態.見張りを断る && 状態.見張りを断る(対象 && 対象.道)) {
        const 誤り = Object.assign(new Error('Missing or insufficient permissions.'), {
          code: 'permission-denied',
        });
        Promise.resolve().then(() => 誤りを受ける && 誤りを受ける(誤り));
        return () => {};
      }
      const v = {
        発火: () => {
          const 表 = 取り出す(対象.道);
          // 書類1件の購読と、集まりの購読で形が違う（本物と同じ）
          if (対象 && 対象.id != null) {
            const 値 = 表.get(対象.id);
            return void 受け取る({
              id: 対象.id,
              exists: () => 値 !== undefined,
              data: () => 値,
              metadata: { hasPendingWrites: 状態.オフライン },
            });
          }
          const 一覧 = 絞る([...表.entries()], 対象).map(([id, 値]) => ({
            id,
            data: () => 値,
            metadata: { hasPendingWrites: 状態.オフライン },
          }));
          受け取る({ forEach: (f) => 一覧.forEach(f), docs: 一覧, size: 一覧.length });
        },
      };
      見張り.push(v);
      v.発火();
      return () => {
        const i = 見張り.indexOf(v);
        if (i >= 0) 見張り.splice(i, 1);
      };
    },
  };

  return {
    api,
    状態,
    記録,
    通知,
    /** クラウドの中身を覗く */
    // 逆引き表（member_lookup）は、アプリが行を消す代わりに「消した」印に書き換える（src/kojinId.js の 消した行）。
    // 読む側と同じく、消した印の行は無いものとして見せる。印そのものを確かめるときは 生の値
    中身: (道) =>
      [...取り出す(道).entries()]
        .filter(([, 値]) => !(/member_lookup$/.test(道) && 値 && 値.消した === true))
        .map(([id]) => id)
        .sort(),
    値: (道, id) => {
      const 値 = 取り出す(道).get(id);
      return /member_lookup$/.test(道) && 値 && 値.消した === true ? undefined : 値;
    },
    生の値: (道, id) => 取り出す(道).get(id),
    置く: (道, id, 値) => 取り出す(道).set(id, 値),
    消す: (道, id) => 取り出す(道).delete(id),
  };
}

/**
 * 偽の Realtime Database。ライブ記録が使う。
 *
 * 木構造を素のオブジェクトで持ち、道（'live_sessions/100001/朝練/state'）で読み書きする。
 * 本物と同じく「配列の中の null は落として添字のオブジェクトにする」までまねる。
 * ここをまねないと矢所の往復が本番と違う形になり、検査の意味が薄れる。
 */
function 偽RTDB() {
  let 木 = {};
  const 見張り = []; // { 道, 受け取る, 端末 }
  const 記録 = [];
  // 遅延: 書き込みが届くまでの時間(ms)。「送ったあとに相手が消した」順序を作るために要る
  const 状態 = { オフライン: false, 失敗させる: false, 遅延: 0 };
  /**
   * まだサーバーへ届いていない書き込み（端末ごと）。{ 端末, 書き込み: [[部分, 値]] }
   *
   * 本物の Realtime Database は、書いた端末の手元にはすぐ当てる。その端末へ届く値は
   * 「サーバーの値＋自分のまだ届いていない書き込み」になる。ライブの盤面は届いた値を
   * 正にするので、ここをまねないと、遅延を入れた検査で自分の書き込みが一度消えてから
   * 戻るという、本物に無い動きになる
   */
  const 保留 = [];

  const 分解 = (道) => String(道).split('/').filter(Boolean);
  const 写し = (値) => (値 === undefined ? null : JSON.parse(JSON.stringify(値)));
  const 木に書く = (根, 部分, 値) => {
    if (部分.length === 0) return 値 == null ? {} : 値;
    let 今 = 根;
    for (let i = 0; i < 部分.length - 1; i++) {
      if (今[部分[i]] == null || typeof 今[部分[i]] !== 'object') 今[部分[i]] = {};
      今 = 今[部分[i]];
    }
    const 末 = 部分[部分.length - 1];
    if (値 === undefined) delete 今[末];
    else 今[末] = 値;
    return 根;
  };
  const 書く = (部分, 値) => void (木 = 木に書く(木, 部分, 値));
  /** その端末から見える木（サーバーの木＋その端末のまだ届いていない書き込み） */
  const 見える木 = (端末) => {
    const 自分の = 保留.filter((控え) => 控え.端末 === 端末);
    if (!自分の.length) return 木;
    let 根 = JSON.parse(JSON.stringify(木));
    for (const 控え of 自分の)
      for (const [部分, 値] of 控え.書き込み)
        根 = 木に書く(根, 部分, 値 === undefined ? undefined : 写し(値));
    return 根;
  };
  const 読む = (部分, 端末) =>
    部分.reduce((o, k) => (o == null ? undefined : o[k]), 端末 === undefined ? 木 : 見える木(端末));

  /**
   * 本物に合わせる。Realtime Database は null の要素を保存しないので、
   * 配列の末尾の null は落ち、途中の null は穴として残る。
   * 全部 null なら値ごと消える。
   * （scripts/verify-live.mjs で実際のサーバー相手に確かめた振る舞い）
   */
  const 雲の形へ = (値) => {
    if (Array.isArray(値)) {
      if (値.some((v) => v == null)) {
        let 最後 = -1;
        値.forEach((v, i) => {
          if (v != null) 最後 = i;
        });
        if (最後 < 0) return undefined; // 全部 null は丸ごと消える
        const out = [];
        for (let i = 0; i <= 最後; i++) out.push(値[i] == null ? null : 雲の形へ(値[i]));
        return out;
      }
      return 値.map(雲の形へ);
    }
    if (値 && typeof 値 === 'object') {
      if (値.__サーバー日時) return Date.now();
      const out = {};
      for (const k in 値) if (値[k] !== undefined) out[k] = 雲の形へ(値[k]);
      return out;
    }
    return 値;
  };

  /**
   * 見張りへ配る。
   *
   * 本物の onValue は「その道の値が変わったとき」だけ呼ぶ。ここも同じにする。
   * どの書き込みでも全部の見張りを叩いていたころは、`.info/connected` を見て
   * 書き直す作り（ライブの在席）が、自分の書き込みでまた呼ばれて止まらなく
   * なった。偽物が本物より多く呼ぶと、そこにしか無い不具合が生まれる。
   *
   * 初回だけは、値が無くても必ず配る（本物と同じ）。
   */
  const 配る = (v, 初回) => {
    const 値 = 読む(分解(v.道), v.端末);
    const 印 = JSON.stringify(値 === undefined ? null : 値);
    if (!初回 && 印 === v.前の値) return;
    v.前の値 = 印;
    v.受け取る({ val: () => 写し(値), exists: () => 値 !== undefined });
  };
  const 通知 = () => {
    for (const v of [...見張り]) 配る(v);
  };

  const 送る = (やること, 端末) => {
    記録.push(やること);
    if (状態.失敗させる) return Promise.reject(new Error('偽の失敗'));
    const 当てる = () => {
      for (const [部分, 値] of やること.書き込み) 書く(部分, 値);
    };
    if (状態.オフライン || 状態.遅延 > 0) {
      // 書いた端末の手元にはすぐ見える（本物と同じ）
      const 控え = { 端末, 書き込み: やること.書き込み };
      保留.push(控え);
      通知();
      if (状態.オフライン) return 決着しない();
      return new Promise((r) =>
        setTimeout(() => {
          const 番 = 保留.indexOf(控え);
          if (番 >= 0) 保留.splice(番, 1);
          (当てる(), 通知(), r());
        }, 状態.遅延)
      );
    }
    当てる();
    通知();
    return Promise.resolve();
  };

  // 回線が切れたときの約束（onDisconnect）。道 → やること
  let 約束 = {};

  /**
   * 共有リンクの期限だけは、決まり（database.rules.json）と同じように
   * ここでも止める。
   *
   * 偽のRTDBは決まりを持たないので、そのままだと「期限切れなのに読める」
   * 状態になり、期限まわりの検査が本番と違う道を通ってしまう。
   * 実際、期限切れの見分け方を「弾かれたときだけ調べる」形に直したとき、
   * 決まりを持たない偽物では検査が素通りした。
   *
   * ここで写しているのは live_limits の一点だけで、決まりの全部ではない。
   * 決まりそのものは検証環境に当てて確かめること（npm run ops:expiry-rules）。
   */
  const 期限で止まるか = (道) => {
    const 節 = 分解(道);
    if (節.length < 2) return !1;
    const 根 = 節[0];
    if (!['live_sessions', 'live_view', 'live_history', 'live_presence'].includes(根)) return !1;
    const 期限 = 読む(['live_limits', 節[1]]);
    return 'number' === typeof 期限 && Date.now() >= 期限;
  };
  const 弾く = () => {
    const e = new Error('Permission denied');
    // @ts-ignore Firebase の誤りに合わせる
    e.code = 'PERMISSION_DENIED';
    return e;
  };

  // 端末ごとに分かれる操作。書いた端末と見張りの端末を結ぶ
  const 端末ごと = {
    runTransaction: (端末, 参照, 決める) => api.runTransaction(参照, 決める, 端末),
    set: (端末, 参照, 値) =>
      送る(
        { 種別: 'set', 道: 参照.道, 書き込み: [[分解(参照.道), 値 == null ? undefined : 雲の形へ(値)]] },
        端末
      ),
    remove: (端末, 参照) =>
      送る({ 種別: 'remove', 道: 参照.道, 書き込み: [[分解(参照.道), undefined]] }, 端末),
    update: (端末, 参照, 値) =>
      送る(
        {
          種別: 'update',
          道: 参照.道,
          値,
          // 鍵に '/' を含められる（marks_by_id/xxx/0 のような形）
          書き込み: Object.keys(値)
            .filter((k) => 値[k] !== undefined)
            // null は消す（本物と同じ）
            .map((k) => [[...分解(参照.道), ...分解(k)], 値[k] === null ? undefined : 雲の形へ(値[k])]),
        },
        端末
      ),
    onValue: (端末, 参照, 受け取る, 弾かれたら) => {
      // 期限の切れた枝は、決まりが見張りごと止める。本物と同じく
      // 受け取る側ではなく、受けの側へ知らせる
      if (期限で止まるか(参照.道)) {
        if (弾かれたら) 弾かれたら(弾く());
        return () => {};
      }
      const v = { 道: 参照.道, 受け取る, 端末 };
      見張り.push(v);
      配る(v, !0); // 初回は必ず配る
      return () => {
        const i = 見張り.indexOf(v);
        if (i >= 0) 見張り.splice(i, 1);
      };
    },
  };

  const api = {
    getDatabase: () => ({ __偽: true }),
    ref: (db, 道) => ({ 道: 道 === undefined ? '' : String(道) }),
    serverTimestamp: () => ({ __サーバー日時: true }),
    get: (参照) => {
      if (期限で止まるか(参照.道)) throw 弾く();
      const 値 = 読む(分解(参照.道));
      return { exists: () => 値 !== undefined, val: () => 写し(値) };
    },
    set: (参照, 値) => 端末ごと.set(undefined, 参照, 値),
    remove: (参照) => 端末ごと.remove(undefined, 参照),
    /**
     * 読んで書くまでを一息でやる。共有履歴の場所取りに使う。
     * 本物と同じく、いまの値を渡して、返った値を書き込む。
     * 2台が続けて呼んでも、後の呼び出しは先の結果を読む
     */
    runTransaction: (参照, 決める, 端末) => {
      // 本物と同じく、はじめはその端末の手元の値（まだ届いていない自分の書き込みを含む）で決める
      const いま = 読む(分解(参照.道), 端末);
      const 新しい = 決める(いま === undefined ? null : 写し(いま));
      if (新しい === undefined) {
        return Promise.resolve({
          committed: false,
          snapshot: { exists: () => いま !== undefined, val: () => 写し(いま) },
        });
      }
      記録.push({ 種別: 'transaction', 道: 参照.道 });
      const 結果 = {
        committed: true,
        snapshot: { exists: () => 新しい !== undefined, val: () => 写し(新しい) },
      };
      if (状態.失敗させる) return Promise.reject(new Error('偽の失敗'));
      if (状態.オフライン) {
        // 決着はしないが、書いた端末の手元には見える（本物と同じ）
        保留.push({ 端末, 書き込み: [[分解(参照.道), 新しい == null ? undefined : 雲の形へ(新しい)]] });
        通知();
        return 決着しない();
      }
      // 本物は場所取りを先に確定させる（手元に当て、ぶつかればサーバーが
      // 読み直させる）。遅延があっても、次の呼び出しは確定後の値を読む。
      // ここを遅らせると、2台が同じ番号を取れてしまい実物と食い違う
      書く(分解(参照.道), 新しい == null ? undefined : 雲の形へ(新しい));
      通知();
      if (状態.遅延 > 0) return new Promise((r) => setTimeout(() => r(結果), 状態.遅延));
      return Promise.resolve(結果);
    },
    update: (参照, 値) => 端末ごと.update(undefined, 参照, 値),
    onValue: (参照, 受け取る, 弾かれたら) => 端末ごと.onValue(undefined, 参照, 受け取る, 弾かれたら),
    /** 本物と同じく、その道に付いた見張りを全部外す */
    off: (参照) => {
      for (let i = 見張り.length - 1; i >= 0; i--) if (見張り[i].道 === 参照.道) 見張り.splice(i, 1);
    },
    /**
     * 回線が切れたときに、サーバー側でやってもらう約束。
     * ライブの在席（src/livePresence.js）が使う。
     *
     * 本物は一度きりで、つなぎ直したら掛け直しになる。ここでもその形にして
     * あり、切断を起こすと約束は消える。掛け直していない作りは
     * 「一度切れたら二度と消えない在席」になるので、検査で見分けたい
     */
    onDisconnect: (参照) => ({
      remove: () => {
        約束[参照.道] = () => 書く(分解(参照.道), undefined);
        return Promise.resolve();
      },
      cancel: () => {
        delete 約束[参照.道];
        return Promise.resolve();
      },
    }),
  };

  let 端末の数 = 0;
  return {
    api,
    /**
     * 1 台ぶんの口を作る。書き込みと見張りがその端末のものになり、その端末には
     * まだ届いていない自分の書き込みが見える。ほかの呼び出しは api へそのまま渡す
     * （検査が api.get を差し替えても効くように、呼ぶときに引く）
     */
    口を作る: () => {
      const 端末 = ++端末の数;
      const 口 = {};
      for (const 名 of Object.keys(api))
        口[名] = (...引数) => (端末ごと[名] ? 端末ごと[名](端末, ...引数) : api[名](...引数));
      return 口;
    },
    状態,
    記録,
    見張りの数: () => 見張り.length,
    /** 見張っている道の一覧。どこの見張りが残っているかを確かめるのに使う */
    見張りの道: () => 見張り.map((v) => v.道),
    値: (道) => 写し(読む(分解(道))),
    置く: (道, 値) => (書く(分解(道), 雲の形へ(値)), 通知()),
    消す: (道) => (書く(分解(道), undefined), 通知()),
    /** 約束の数。掛け直しができているかを見るのに使う */
    約束の数: () => Object.keys(約束).length,
    /**
     * 回線が切れたことにする。約束を実行して、本物と同じく約束は消す。
     * `.info/connected` も false にするので、掛け直す作りなら気づける
     */
    切る: () => {
      (Object.keys(約束).forEach((道) => 約束[道]()), (約束 = {}));
      (書く(分解('.info/connected'), false), 通知());
    },
    /** 回線が戻ったことにする */
    つなぐ: () => (書く(分解('.info/connected'), true), 通知()),
  };
}

/** require.cache に偽物を差し込む */
function 差し替え(名前, 中身) {
  const 場所 = path.join(SRC, 名前 + '.js');
  const m = new Module(場所, null);
  ((m.filename = 場所), (m.loaded = true), (m.exports = 中身));
  require.cache[場所] = m;
}

/**
 * node_modules の中身を偽物に差し替える。react-native は node では読めない
 * （ESM として解釈されて構文で落ちる）ので、使う分だけ用意する。
 */
function 外部を差し替え(名前, 中身) {
  const 場所 = path.join(path.resolve(__dirname, '../..'), 'node_modules', 名前, '__偽物__.js');
  const m = new Module(場所, null);
  ((m.filename = 場所), (m.loaded = true), (m.exports = 中身));
  require.cache[場所] = m;
  return 場所;
}

/** require の解決を横取りして、指定した名前だけ偽物へ向ける */
const 横取り = new Map();
// _resolveFilename は Node の内側の仕組みで、型の定義には載っていない。
// ここは意図してその仕組みに手を入れている
// @ts-ignore
const 元の解決 = Module._resolveFilename;
// @ts-ignore
Module._resolveFilename = function (要求, ...残り) {
  if (横取り.has(要求)) return 横取り.get(要求);
  return 元の解決.call(this, 要求, ...残り);
};

/**
 * ストアを新しく読み込む。呼ぶたびにまっさらな状態になる。
 */
function ストアを用意する(既存の雲, 既存のライブ) {
  // 同じクラウドを渡すと、2台目の端末として使える（食い違いの検査用）
  const 雲 = 既存の雲 || 偽Firestore();
  const ライブ = 既存のライブ || 偽RTDB();
  // つながっている端末では、サーバーとの時差が取れる。既定はその形にしておく。
  // 「時差が取れない」場面を作りたいときは ライブ.消す(時差の道) で外す
  ライブ.置く('.info/serverTimeOffset', 0);
  // 既定はつながっている状態。ライブの在席（src/livePresence.js）が見る。
  // 「切れている」場面は ライブ.切る() で作る
  ライブ.置く('.info/connected', true);
  const 保存領域 = new Map();
  const 知らせ = []; // 画面に出した文言（saveSession の上書き防止など）

  // IS_WEB が真なので window.alert が呼ばれる。node には無いので用意する
  // 画面のふりをするだけの入れ物。本物の Window ではない
  // @ts-ignore
  if (typeof global.window === 'undefined') global.window = {};
  global.window.alert = (文) => 知らせ.push(String(文));

  // react-native は node では読めないので、使う分だけ用意する
  横取り.set(
    'react-native',
    外部を差し替え('react-native', {
      Platform: { OS: 'web', select: (o) => o.web || o.default },
      Alert: { alert: () => {} },
      Dimensions: { get: () => ({ width: 800, height: 600 }) },
      AppState: { addEventListener: () => ({ remove: () => {} }), currentState: 'active' },
      StyleSheet: { create: (o) => o, flatten: (o) => o },
      NativeModules: {},
    })
  );

  // firebase は本物を読ませない。番号の中継を消したので、名前で横取りする
  横取り.set('firebase/firestore', 外部を差し替え('firebase/firestore', 雲.api));
  横取り.set(
    'firebase/auth',
    外部を差し替え('firebase/auth', {
      getAuth: () => ({ currentUser: { uid: 'test-uid' } }),
      signInWithEmailAndPassword: (auth, email, pw) => {
        if (雲.状態.合言葉 != null && pw !== 雲.状態.合言葉) {
          throw Object.assign(new Error('wrong password'), { code: 'auth/invalid-credential' });
        }
        return { user: {} };
      },
      sendPasswordResetEmail: () => {},
      // 口座を消す。消したことを 状態.消した口座 に残す（アカウントの削除の検査）
      deleteUser: async (user) => {
        雲.状態.消した口座 = user;
      },
    })
  );
  // 端末ごとに口を分ける（自分のまだ届いていない書き込みは自分にだけ見える）
  横取り.set('firebase/database', 外部を差し替え('firebase/database', ライブ.口を作る()));
  差し替え('db', {
    db: { __偽: true },
    auth: { currentUser: { uid: 'test-uid' } },
    // 偽物でも真の値にしておかないと、ライブ記録の処理が入口で全部帰ってしまう
    rtdb: { __偽: true },
    dbReady: Promise.resolve({ __偽: true }),
    persistence: { state: 'ok', code: null },
  });
  // e(require(...)) の相互変換を通すので __esModule を立てる
  横取り.set(
    '@react-native-async-storage/async-storage',
    外部を差し替え('@react-native-async-storage/async-storage', {
      __esModule: true,
      default: {
        getItem: async (k) => (保存領域.has(k) ? 保存領域.get(k) : null),
        setItem: async (k, v) => void 保存領域.set(k, v),
        removeItem: (k) => void 保存領域.delete(k),
      },
    })
  );
  横取り.set(
    '@react-native-community/netinfo',
    外部を差し替え('@react-native-community/netinfo', {
      __esModule: true,
      default: { addEventListener: () => () => {} },
    })
  ); // NetInfo
  差し替え('alertBridge', {
    __esModule: true,
    default: { alert: (見出し, 文) => 知らせ.push(String(文 || 見出し)) },
  }); // Alert

  // ストア本体は毎回読み直す。店は 2026-10-05 に幾つかのファイル（storeShared.js・storeBoard.js など）に
  // 分けたので、それらも読み直す。残すと、前の検査の偽物（雲・ライブ）と書き換える値の入れ物を使い続ける
  const 場所 = path.join(SRC, 'useScoreStore.js');
  delete require.cache[場所];
  // 雲の入口（src/kumo.js）も読み直す。残すと、前の検査の偽の雲を握ったままになる
  delete require.cache[path.join(SRC, 'kumo.js')];
  for (const 名 of require('fs').readdirSync(SRC)) {
    if (/^store.*\.js$/.test(名)) delete require.cache[path.join(SRC, 名)];
  }
  const { useScoreStore, 控えの待ちを変える } = require(場所);
  // 端末への控えは本番では少しまとめて書くが、検査は書いた直後を読むので待たない
  控えの待ちを変える(0);

  return { store: useScoreStore, 雲, ライブ, 保存領域, 知らせ };
}

/** 少し待つ。送信の約束が片付くのを待つために使う */
const 待つ = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/**
 * 検査で使うライブの合言葉。
 *
 * ライブは団体IDではなくこの合言葉の枝に置く（src/liveSecret.js）。
 * database.rules.json が短い枝を拒むので、実物と同じ長さにしておく。
 * 検査でこれを入れ忘れると、送信が入口で全部帰って何も起きない
 */
const 検査の合言葉 = 'test-live-secret-0123456789';

module.exports = { ストアを用意する, 待つ, 決着しない, 検査の合言葉, 偽の日時 };
