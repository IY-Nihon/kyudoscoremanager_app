'use strict';

/**
 * お試しモード（アカウントなしで架空の部を触る。端末の中だけで動き、雲には書かない）の切り替え。
 * notes 詳しく/otameshi-tsukurikata-1206.md・決めたこと 12/6 深夜。
 *
 * ■ 切り替えはページを読み込むときに 1 回だけ決める
 * 「お試しを始める」で sessionStorage に印（部の種類）を置いて読み込み直す。読み込みの最初にこの部品が印を見て、
 * 雲の入口（src/kumo.js）が端末の中の偽物を返す。本物の Firebase は一度も作らないので、雲への通信は 0 回。
 * 終えるときは印とお試しの控えを消して読み込み直す。sessionStorage なので、タブ（アプリ）を閉じても消える。
 *
 * ■ 端末の控えを本物と分ける
 * お試しの間は、localStorage への読み書きを sessionStorage の「お試し:」付きの鍵へ回す。ログインしている本物の
 * 控え（記録・名簿・設定）を、お試しで上書きしない。localStorage は WebKit では直に差し替えられないので、
 * Storage.prototype の手を付け替える（notes 詳しく/webkit-localstorage-not-patchable）。
 *
 * App.js の一番上で読み込む（ほかの部品が localStorage を読む前に付け替えるため）。
 */

const 印の鍵 = 'kyudo-otameshi';
const 前置き = 'お試し:';
/** 雲が要る機能を押したときの知らせ（12/6 深夜 本人が決めた文） */
const 使えない文 = 'お試しでは使えません。団体を作ると使えます';
/** 選べる部の種類（ログイン画面の「どんな部で試しますか」） */
const 部の種類たち = Object.freeze(['高校', '大学', '一般']);

const 窓がある = typeof window !== 'undefined' && typeof sessionStorage !== 'undefined';

/** 終えたあとは、お試しの控えへもう書かない。店は頁を離れるとき（pagehide・beforeunload）に控えを書き出すので、
 *  消した直後に書き戻され、終えたのに「お試し:archery-score-storage」が残っていた（12/7 の e2e で見つけた） */
let 終えた = false;

function 印を読む() {
  if (!窓がある) return null;
  try {
    const 値 = sessionStorage.getItem(印の鍵);
    return 部の種類たち.includes(値) ? 値 : null;
  } catch {
    return null;
  }
}

/** お試し中なら部の種類（'高校'・'大学'・'一般'）、そうでなければ null。読み込んだときに決まり、途中で変わらない */
const いまの種類 = 印を読む();

/** localStorage への呼び出しを、sessionStorage の「お試し:」付きの鍵へ回す */
function 控えを付け替える() {
  if (!窓がある || typeof Storage === 'undefined') return;
  const 元 = {
    getItem: Storage.prototype.getItem,
    setItem: Storage.prototype.setItem,
    removeItem: Storage.prototype.removeItem,
    key: Storage.prototype.key,
    clear: Storage.prototype.clear,
  };
  const 元の長さ = Object.getOwnPropertyDescriptor(Storage.prototype, 'length');
  const 本物 = window.localStorage;
  const 仮 = window.sessionStorage;
  const お試しの鍵たち = () => {
    const 出 = [];
    const 数 = 元の長さ.get.call(仮);
    for (let i = 0; i < 数; i++) {
      const 鍵 = 元.key.call(仮, i);
      if (鍵 && 鍵.startsWith(前置き)) 出.push(鍵.slice(前置き.length));
    }
    return 出;
  };
  Storage.prototype.getItem = function (鍵) {
    return this === 本物 ? 元.getItem.call(仮, 前置き + 鍵) : 元.getItem.call(this, 鍵);
  };
  Storage.prototype.setItem = function (鍵, 値) {
    if (this !== 本物) return 元.setItem.call(this, 鍵, 値);
    return 終えた ? undefined : 元.setItem.call(仮, 前置き + 鍵, 値);
  };
  Storage.prototype.removeItem = function (鍵) {
    return this === 本物 ? 元.removeItem.call(仮, 前置き + 鍵) : 元.removeItem.call(this, 鍵);
  };
  Storage.prototype.key = function (番) {
    return this === 本物 ? (お試しの鍵たち()[番] ?? null) : 元.key.call(this, 番);
  };
  Storage.prototype.clear = function () {
    if (this !== 本物) return 元.clear.call(this);
    for (const 鍵 of お試しの鍵たち()) 元.removeItem.call(仮, 前置き + 鍵);
    return undefined;
  };
  Object.defineProperty(Storage.prototype, 'length', {
    configurable: true,
    get() {
      return this === 本物 ? お試しの鍵たち().length : 元の長さ.get.call(this);
    },
  });
}

if (いまの種類) 控えを付け替える();

/** お試しを始める（ログイン画面の「お試しを始める」）。印を置いて読み込み直す */
function お試しを始める(種類) {
  if (!窓がある || !部の種類たち.includes(種類)) return;
  sessionStorage.setItem(印の鍵, 種類);
  require('./backToClose').窓の履歴を外してから(() => window.location.reload());
}

/** お試しを終える（帯の「お試しを終える」）。お試しの控えと印を消して読み込み直す（ログイン画面に戻る） */
function お試しを終える() {
  if (!窓がある) return;
  終えた = true;
  const 消す = () => {
    const 鍵たち = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const 鍵 = sessionStorage.key(i);
      // 分析・履歴の絞り込みの控え（src/yominaoshiHikae.js）は sessionStorage に直に書くので、お試しのぶんもここで消す
      if (鍵 && (鍵 === 印の鍵 || 鍵.startsWith(前置き) || 鍵.startsWith('読み込み直しの控え:')))
        鍵たち.push(鍵);
    }
    鍵たち.forEach((鍵) => sessionStorage.removeItem(鍵));
  };
  消す();
  require('./backToClose').窓の履歴を外してから(() => {
    消す(); // 窓の履歴を外しているあいだに書かれた分
    window.location.reload();
  });
}

/**
 * 雲が無いと動かない機能（ライブ・招待リンク・個人ID・お問い合わせ・団体のパスワード・アカウントの削除など）の入口で呼ぶ。
 * お試し中なら「お試しでは使えません」と出して true を返す（呼んだ側はそこで止める）。ボタンは隠さない（12/6 深夜 本人）
 */
function お試しでは断る() {
  if (!いまの種類) return false;
  // ボタンの無い短い知らせなので、窓ではなく帯で出る（src/AppDialog.js）
  require('./AppDialog').出す('', 使えない文);
  return true;
}

module.exports = {
  お試し中: () => !!いまの種類,
  お試しでは断る,
  使えない文,
  お試しの種類: () => いまの種類,
  部の種類たち,
  お試しを始める,
  お試しを終える,
};
