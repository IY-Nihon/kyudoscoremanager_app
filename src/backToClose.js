/**
 * 戻るボタン（ブラウザの戻る・Android の戻る）で、開いている窓を閉じる。web だけ。
 *
 * タブの移動はブラウザの履歴に積まれる（MainNavigator の linking）。窓は履歴に何も
 * 積まないので、窓を開いたまま戻るを押すと前のタブへ移り、窓は開いたまま残った
 * （メンバーの詳細を開いて戻ると、分析の上にメンバーの詳細が出ていた。2026-09-26 に
 * 使う人から）。
 *
 * 窓が開いたら同じ住所の履歴を 1 つ積み、戻るでそれが外れたら、いちばん上の窓だけを
 * 閉じる。×や保存など戻る以外で閉じたときは、積んだ 1 つを自分で戻して消す。
 * どちらの戻りでも住所は変わらないので、タブの移動（react-navigation）は起きない。
 *
 * 窓の部品（src/rn.js の Modal）が onRequestClose を持っていれば、それを閉じる手に使う。
 * 閉じる手が断ったら（削除の途中など）、積み直して、窓が開いたままでも前のタブへ移らないようにする。
 */
'use strict';

const React = require('react');

const 使える =
  typeof window !== 'undefined' && !!window.history && typeof window.addEventListener === 'function';

/** 開いている窓（開いた順）。{ 印, 閉じる: ref, 片付いた } */
const 開いている窓 = [];
/** 開いている窓の数。戻るで閉じる手を渡していない窓も数える（窓が開いているか のため） */
let 数えた窓 = 0;
/** そのうちの、入り直しの窓（src/ReloginModal.js）の数。入り直しの窓だけなら自動で新しい版にしてよい（入り直しの窓だけか） */
let 入り直しの窓 = 0;
let 自分で戻した = 0;
/** react-navigation が history.go で動かした数（その popstate は使う人の戻るではないので、窓を閉じない） */
let ナビが動かした = 0;
/** 来るはずの popstate を待っている go の印（来なければ 1.5 秒で数を戻す） */
const 待っているgo = new Set();
let go_の番 = 0;
let 見張っている = false;
let 次の印 = 1;

/**
 * 窓の履歴の深さ（印 → react-navigation の履歴の上に、窓の履歴がいくつ積まれているか）。
 * react-navigation は窓の履歴を知らず、自分の数えで history.go(-1) を呼ぶ（タブを前の履歴へ戻すとき）。
 * そのままだと窓の履歴に着いてしまい、住所も画面の控えも食い違う（履歴の「記録画面で編集」で記録タブへ移っても
 * 住所が /history のまま残り、記録画面の窓を戻るで閉じると履歴タブへ飛んだ。12/8）。戻る数に、上に積んだ窓の履歴の数を足す
 */
const 深さ = new Map();
const 今の深さ = () => (いまの窓 === undefined ? 0 : 深さ.get(いまの窓) || 0);

/** 窓の印を付けた履歴を積む。住所は今のまま、react-navigation の控え（state.id など）も写す */
function 積む(窓) {
  try {
    深さ.set(窓.印, 今の深さ() + 1);
    window.history.pushState(Object.assign({}, window.history.state, { __窓: 窓.印 }), '');
  } catch {
    /* 積めなくても窓は使える（戻るで閉じないだけ） */
  }
}

/**
 * いまいる履歴に付いている窓の印（無ければ undefined）。
 *
 * react-navigation も画面を戻すときに history.go(-1) を呼ぶ（履歴の「やめる」で記録詳細へ
 * 戻るなど）。popstate だけを見ていると、それを使う人の戻るだと取り違えて、開いている
 * 記録詳細を閉じていた（2026-09-26 に e2e で踏んだ）。戻るの直前に「窓の履歴にいた」ときだけ
 * 窓を閉じる。そのために pushState と replaceState も見張って、いまいる履歴を控える
 */
let いまの窓 = undefined;
const 印を読む = (状態) => (状態 && typeof 状態 === 'object' ? 状態.__窓 : undefined);

function 見張る() {
  if (見張っている || !使える) return;
  見張っている = true;
  いまの窓 = 印を読む(window.history.state);
  for (const 名 of ['pushState', 'replaceState']) {
    const 元 = window.history[名].bind(window.history);
    window.history[名] = (状態, ...残り) => {
      const 返り = 元(状態, ...残り);
      いまの窓 = 印を読む(状態);
      return 返り;
    };
  }
  // react-navigation の戻り（history.go の負の数）に、いまいる窓の履歴の深さを足す。窓の仕組みは go を使わない
  const 元のgo = window.history.go.bind(window.history);
  window.history.go = (数, ...残り) => {
    // 窓が自分の履歴を戻している途中（自分で戻した）なら、そのぶんは先に減るので足さない
    const 足す = typeof 数 === 'number' && 数 < 0 ? Math.max(0, 今の深さ() - 自分で戻した) : 0;
    if (typeof 数 === 'number' && 数 !== 0) {
      ナビが動かした++;
      // 戻れる履歴が無いと popstate は来ない（react-navigation も 1 秒で待つのをやめる）。来ないまま数が残ると、
      // 次の使う人の戻るを react-navigation のものと取り違え、窓を閉じずに画面ごと戻ってしまう。1.5 秒で数を戻す
      const 印 = ++go_の番;
      待っているgo.add(印);
      setTimeout(() => {
        if (待っているgo.delete(印) && ナビが動かした > 0) ナビが動かした--;
      }, 1500);
    }
    return 元のgo(typeof 数 === 'number' ? 数 - 足す : 数, ...残り);
  };
  // react-navigation より先に受ける。あちらは popstate の中で replaceState を呼ぶので、後に受けると
  // 「戻る直前にいた履歴」の控えが書き換わったあとになり、窓の戻るを見分けられない。
  // 捕まえる段階（capture）で受け、しかも読み込んだ時点で付ける（あちらが付けるのは画面を描いてから）
  window.addEventListener(
    'popstate',
    (出来事) => {
      const 前の窓 = いまの窓;
      いまの窓 = 印を読む(window.history.state);
      if (自分で戻した > 0) {
        自分で戻した--;
        // 自分で積んだ履歴を自分で消しただけ。react-navigation には渡さない。渡すと、戻った先の履歴の控えで
        // 画面を据え直す。窓の履歴の下がタブの移動の前の履歴だったとき（履歴の「記録画面で編集」で記録タブへ移ったあと、
        // react-navigation が history.go で戻る数を窓の履歴のぶん数え違える）、記録画面で窓（計を総計にするなど）を
        // 閉じたとたんに履歴タブへ引き戻された（12/8 本人）
        if (出来事 && typeof 出来事.stopImmediatePropagation === 'function') 出来事.stopImmediatePropagation();
        return;
      }
      if (ナビが動かした > 0) {
        // react-navigation が自分で戻った。あちらが待っているので渡す（止めない）。窓は閉じない
        ナビが動かした--;
        const 古い = 待っているgo.values().next();
        if (!古い.done) 待っているgo.delete(古い.value);
        return;
      }
      const 上 = 開いている窓[開いている窓.length - 1];
      if (!上) return;
      // 上の窓の履歴から離れたときだけ閉じる。窓の履歴にいなかったなら、画面の移動（react-navigation）
      if (前の窓 !== 上.印 || いまの窓 === 上.印) return;
      // 戻るで、上の窓の履歴が外れた。その窓だけ閉じる
      開いている窓.pop();
      上.戻るで外れた = true;
      try {
        if (上.閉じる.current) 上.閉じる.current();
      } catch {
        /* 閉じる手の失敗は、次の確かめで積み直す */
      }
      // 閉じる手が断ったとき（削除の途中など）は窓が残る。積み直して、次の戻るも窓で受ける
      setTimeout(() => {
        if (上.片付いた) return;
        上.戻るで外れた = false;
        開いている窓.push(上);
        積む(上);
      }, 300);
    },
    true
  );
}
見張る();

/**
 * 開いているあいだ、戻るで 閉じる を呼ぶ。
 * @param {boolean} 開いている
 * @param {(() => void)|undefined} 閉じる 無ければ何もしない（戻るは今までどおりタブを移る）
 */
function 戻るで閉じる(開いている, 閉じる) {
  const 閉じる手 = React.useRef(閉じる);
  閉じる手.current = 閉じる;
  const 手がある = typeof 閉じる === 'function';
  // 閉じる手の有無によらず、開いている窓を数える（自動で読み込み直してよいかの判断に使う）
  React.useEffect(() => {
    if (!開いている) return undefined;
    数えた窓++;
    return () => {
      数えた窓--;
    };
  }, [開いている]);
  React.useEffect(() => {
    if (!使える || !開いている || !手がある) return undefined;
    見張る();
    const 窓 = { 印: 次の印++, 閉じる: 閉じる手, 片付いた: false, 戻るで外れた: false };
    開いている窓.push(窓);
    積む(窓);
    return () => {
      窓.片付いた = true;
      const 番 = 開いている窓.indexOf(窓);
      if (番 >= 0) 開いている窓.splice(番, 1);
      if (窓.戻るで外れた) return;
      // 戻る以外で閉じた。積んだ履歴がいちばん上に残っていれば、自分で戻して消す。
      // すぐには戻さない。窓を閉じると同時にタブを移る操作（履歴の「記録画面で直す」など）では、
      // その場で戻すと、あとから来るタブの移動の履歴を戻してしまい、元のタブへ引き返した
      // （2026-09-26 に e2e で踏んだ）。一息おいて、まだ自分の履歴がいちばん上のときだけ戻す。
      // 上に別の履歴が積まれていたら触らない（戻すとそちらを消してしまう。戻るを 1 回余計に押すだけ）
      const 履歴を消す = () => {
        try {
          // タブの戻り（react-navigation の history.go）は少し遅れて動く。動き終わるまでは、まだ窓の履歴にいるように
          // 見えるので、ここで戻すと 1 つ余分に戻り、アプリを開く前の頁へ出る（設定の「使い方」→「画面でやってみる」で、
          // パソコンの 72 回に 6 回、真っ白になった。12/24）。済むのを待って、もう一度見る
          if (待っているgo.size > 0) {
            setTimeout(履歴を消す, 50);
            return;
          }
          if (window.history.state && window.history.state.__窓 === 窓.印) {
            自分で戻した++;
            window.history.back();
          }
        } catch {
          /* 消せなくても、戻るを 1 回余計に押すだけ */
        }
      };
      setTimeout(履歴を消す, 50);
    };
  }, [開いている, 手がある]);
}

/**
 * 窓が 1 つでも開いているか。自動で読み込み直してよいかの判断に使う（src/UpdateBar.js）。
 * 窓の中には、保存前の内容（写真の読み取りの確認画面、編集中の欄）があるかもしれない。
 */
function 窓が開いているか() {
  return 開いている窓.length > 0 || 数えた窓 > 0;
}

/**
 * 入り直しの窓（src/ReloginModal.js）が開いているあいだ数える。窓そのものの数え（戻るで閉じる）とは別に呼ぶ
 * @param {boolean} 開いている
 */
function 入り直しの窓を数える(開いている) {
  React.useEffect(() => {
    if (!開いている) return undefined;
    入り直しの窓++;
    return () => {
      入り直しの窓--;
    };
  }, [開いている]);
}

/**
 * 開いている窓が、入り直しの窓だけか（2026-12-11 本人「入り直しの窓だけなら入れ替える」「20 秒待つ必要ある？」→ 待たない）。
 * 入り直しの窓の後ろは押せず、消えて困る操作が無い。古い版のまま開きっぱなしの画面が、新しい決まりや App Check に断られて
 * この窓を出したまま、誰も触らずに古い版で断られ続けていた（本番の便り：12/2〜12/6 の Windows・1〜2 か月前の版の iPad と iPhone）
 */
function 入り直しの窓だけか() {
  return 入り直しの窓 > 0 && 数えた窓 === 入り直しの窓;
}

module.exports = { 戻るで閉じる, 窓が開いているか, 入り直しの窓を数える, 入り直しの窓だけか };
