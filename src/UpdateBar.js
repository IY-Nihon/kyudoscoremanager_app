'use strict';

import iroの組 from './iro.js';
const { 色 } = iroの組;
/**
 * 新しい版が出たことを、画面の上に細く知らせる帯。web だけ。
 *
 * 何を見て気づくかは src/updateNotice.js にある（純粋な関数なので検査できる）。
 * ここは出し方と、押されたときの読み込み直しだけ。
 *
 * ■ 自動で最新版にする（2026-11-08 本人「配信が届いたら自動で最新版に」。前は 3 分離れて戻ったときだけ）
 * 新しい版に気づいたら、次のどれかのときに帯を出さずに読み込み直す。ライブ中・案内中・入力中・窓が開いているときは待つ：
 *   ・画面が裏にある（別のアプリ・画面を消している）… 見ていないので気づかれない
 *   ・3 分以上離れて戻ってきた
 *   ・画面を見ているが 20 秒触れていない … 押した瞬間に入れ替わって操作が消えるのを避ける
 * 待っているあいだは帯を出し（押せばすぐ更新）、5 秒おきに見直す。条件は src/updateNotice.js の 自動で更新してよいか。
 *
 * ■ ライブ記録中と案内中は出さない
 * この帯は画面の流れの中に置いてあるので、出ると下が押し下がる。
 *   ・○×を入れている最中に降りてくると、押す先がずれる
 *   ・案内（チュートリアル）は手順ごとに1回しか位置を測らないので、
 *     測ったあとに出ると、指す穴が本来の場所からずれる
 * どちらも終われば出る。見落としても、次に開いたときに出る。
 *
 * 流れの中に置いているのは、覆い隠さないため。オフラインの知らせ
 *（OfflineIndicator.js）は絶えず出たり消えたりするので浮かせて
 * あるが、こちらは出たら押されるまで居座るので、覆うと邪魔になる。
 *
 * ■ 手元の記録は消えない
 * 盤面も名簿も端末に残してあるので（ストアの 端末の置き場）、
 * 読み込み直しても戻ってくる。帯にもそう書いてある。
 */

import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from './rn';
import { IS_WEB } from './IS_WEB';
import {
  束の名前,
  新しい版が出たか,
  束がもう無いか,
  名前だけにする,
  見に行く間隔,
  自動更新の最短の離席,
  自動で更新してよいか,
  触れずに待つ長さ,
} from './updateNotice';
import { useScoreStore } from './useScoreStore';
import { use案内中 } from './TutorialGuide';
import { 窓が開いているか, 入り直しの窓だけか } from './backToClose';

/** いま動いている束の名前。読めなければ null（そのときは何も知らせない） */
function いまの束() {
  if (typeof document === 'undefined') return null;
  const 札 = [...document.querySelectorAll('script[src]')]
    .map((札) => 札.getAttribute('src'))
    .filter((住所) => 住所 && /AppEntry-|\.js$/.test(住所));
  return 札.length ? 札[0] : null;
}

/**
 * 今動いている束のファイルが、サーバーにもう無いか。HEAD で聞く。
 *
 * 取り直した index.html は sw.js を通るので、通信できないと控えの古いものが返ることがある
 * （src/updateNotice.js の説明）。HEAD は sw.js を通らず、控えの古い答えが返らない。
 * 通信できなかった・読めなかったときは「分からない」なので false（帯は出さない）。
 */
async function 束がサーバーにもう無いか(束) {
  try {
    const 住所 = new URL(束, location.href);
    if (住所.origin !== location.origin) return false;
    const 返り = await fetch(住所.href, { method: 'HEAD', cache: 'no-store' });
    return 束がもう無いか({ 状態: 返り.status, 種類: 返り.headers.get('content-type') });
  } catch {
    return false;
  }
}

/** 自動で読み込み直した版の名前を控える鍵（タブごと。読み込み直しても版が変わらないとき、繰り返さない） */
const 自動更新の控え = 'kyudo-auto-update-target';

/** 字を入力している最中か（入力欄に印がある）。そのときは勝手に読み込み直さない */
function 入力中か() {
  if (typeof document === 'undefined') return false;
  const 今 = document.activeElement;
  return !!(今 && (/^(INPUT|TEXTAREA|SELECT)$/.test(今.tagName) || 今.isContentEditable));
}

/**
 * 焦点のある欄に、もう字が打ってあるか。入り直しの窓は開くとパスワード・個人ID の欄に焦点を当てるので、
 * 焦点だけでは「打っている最中」と見分けられない（入り直しの窓だけのときに使う。src/updateNotice.js）
 */
function 打ちかけがあるか() {
  if (!入力中か()) return false;
  const 今 = document.activeElement;
  const 値 = 今 && typeof 今.value === 'string' ? 今.value : 今 && 今.isContentEditable ? 今.textContent : '';
  return String(値 || '').length > 0;
}

/** Service Worker も新しくして、読み込み直す。押されたときと、自動で更新するときが共通で使う */
async function 読み込み直す() {
  try {
    // Service Worker も新しいものに入れ替える。入れ替えないと、
    // 通信できないときの後ろ盾が古いままになる
    if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
      const 登録 = await navigator.serviceWorker.getRegistration();
      if (登録) await 登録.update();
    }
  } catch {
    /* 入れ替えられなくても、読み込み直せば新しい束にはなる */
  }
  // 遅らせて書いている端末の控えを、読み込み直す前に書き切る（src/storeShared.js の 控えの書き出し）
  try {
    if (typeof globalThis.__弓道の控えを書く === 'function') globalThis.__弓道の控えを書く();
  } catch {
    /* 控えが書けなくても読み込み直す */
  }
  if (typeof location !== 'undefined') location.reload();
}

export function UpdateBar() {
  const [出すか, 出すかを置く] = useState(false);
  const [閉じたか, 閉じたかを置く] = useState(false);
  // 記録中と案内中は出さない（上の説明を参照）。見に行くのは続ける
  const ライブ中 = useScoreStore((状態) => 状態.isLiveActive);
  const 案内中 = use案内中();
  // 見に行く処理は一度だけ作るので、いまの状態は参照から読む
  const いまの状況 = useRef({ ライブ中, 案内中 });
  いまの状況.current = { ライブ中, 案内中 };
  const 離れた時刻 = useRef(0);

  useEffect(() => {
    if (!IS_WEB) return;
    const 束 = いまの束();
    if (!束) return; // 何を比べればよいか分からない。黙る
    let 生きている = true;

    // 最後に画面に触れた時刻。画面を見ているときは、20 秒触れていなければ自動で更新する（2026-11-08 本人）
    let 触れた時刻 = Date.now();
    const 触れた = () => {
      触れた時刻 = Date.now();
    };
    const 触れる合図 = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];
    if (typeof window !== 'undefined')
      for (const 合図 of 触れる合図) window.addEventListener(合図, 触れた, { capture: true, passive: true });

    // 見つけた新しい束（まだ切り替えていない）。見つけたあとは、切り替えてよくなるまで 5 秒おきに見直す
    let 待っている束 = null;
    let 見直し = null;

    /** 今切り替えてよければ切り替える。よくなければ false（帯を出す） */
    const 切り替えてみる = async (離れていた時間 = 0) => {
      if (!待っている束 || !生きている) return false;
      let 前に試した束 = null;
      try {
        前に試した束 = sessionStorage.getItem(自動更新の控え);
      } catch {
        /* 読めなければ、前に試していないとして扱う */
      }
      const 最短 = Number.isFinite(globalThis.__自動更新の離席ミリ秒)
        ? globalThis.__自動更新の離席ミリ秒
        : 自動更新の最短の離席;
      const 待つ = Number.isFinite(globalThis.__自動更新の触れずに待つミリ秒)
        ? globalThis.__自動更新の触れずに待つミリ秒
        : 触れずに待つ長さ;
      const 良い = 自動で更新してよいか({
        離れていた時間,
        隠れている: typeof document !== 'undefined' && !!document.hidden,
        触れていない時間: Date.now() - 触れた時刻,
        触れずに待つ: 待つ,
        ライブ中: いまの状況.current.ライブ中,
        案内中: いまの状況.current.案内中,
        入力中: 入力中か(),
        窓が開いている: 窓が開いているか(),
        入り直しの窓だけ: 入り直しの窓だけか(),
        打ちかけがある: 打ちかけがあるか(),
        読み取りを預けている: require('./ocrMatsu').預けた読み取りがあるか(),
        // タブは住所に出る（src/MainNavigator.js の リンクの決まり：分析 → /analysis・履歴 → /history）
        分析か履歴を見ている:
          typeof location !== 'undefined' && /\/(analysis|history)\/?$/.test(String(location.pathname || '')),
        新しい束: 待っている束,
        前に試した束,
        最短,
      });
      if (!良い) return false;
      try {
        sessionStorage.setItem(自動更新の控え, 待っている束);
      } catch {
        /* 控えられなくても、読み込み直しは 1 回だけなので続ける */
      }
      if (見直し) clearInterval(見直し);
      await 読み込み直す();
      return true;
    };

    // 離れていた時間（ミリ秒）。しばらく離れて戻ってきたときは、触れていなくてもすぐ切り替える
    const 見に行く = async (離れていた時間 = 0) => {
      if (!生きている || typeof fetch !== 'function') return;
      try {
        if (!待っている束) {
          // 取り置きは使わない。使うと、まさに古いものを見て「変わっていない」と答える
          const 返り = await fetch('/index.html', { cache: 'no-store' });
          if (!返り || !返り.ok) return;
          const 文 = await 返り.text();
          if (!生きている || !新しい版が出たか(束, 文)) return;
          // 取り直した index.html は、通信できないとき控えの古いものかもしれない。
          // 今の束がサーバーにもう無いと確かめられたときだけ、新しい版が出たとする
          if (!((await 束がサーバーにもう無いか(束)) && 生きている)) return;
          待っている束 = 名前だけにする(束の名前(文));
        }
        if (await 切り替えてみる(離れていた時間)) return;
        // 今は切り替えられない（何かをしている途中）。帯を出し、切り替えてよくなるまで 5 秒おきに見直す
        出すかを置く(true);
        if (!見直し) {
          見直し = setInterval(() => {
            切り替えてみる(0).catch(() => {});
          }, 5000);
          if (見直し && typeof 見直し.unref === 'function') 見直し.unref();
        }
      } catch {
        /* 通信できないだけ。次の機会に見る */
      }
    };

    // 画面が裏に回ったとき・戻ってきたときに見る。裏に回ったときは、見ていないのでその場で切り替えてよい
    const 戻ってきたら = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        離れた時刻.current = Date.now();
        見に行く(0);
        return;
      }
      const 離れていた時間 = 離れた時刻.current ? Date.now() - 離れた時刻.current : 0;
      離れた時刻.current = 0;
      見に行く(離れていた時間);
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', 戻ってきたら);
    const 時計 = setInterval(() => 見に行く(0), 見に行く間隔);
    // node（検査）では、走り続ける時計があるとまとめて終われない
    if (時計 && typeof 時計.unref === 'function') 時計.unref();

    return () => {
      生きている = false;
      clearInterval(時計);
      if (見直し) clearInterval(見直し);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', 戻ってきたら);
      if (typeof window !== 'undefined')
        for (const 合図 of 触れる合図) window.removeEventListener(合図, 触れた, { capture: true });
    };
  }, []);

  if (!IS_WEB || !出すか || 閉じたか || ライブ中 || 案内中) return null;

  return (
    <View style={S.帯} accessibilityRole="alert">
      <Text style={S.字} numberOfLines={2}>
        新しいバージョンが出ています。読み込み直すと最新になります（お手元の記録は残ります）。
      </Text>
      <Text
        style={S.押す}
        onPress={読み込み直す}
        accessibilityRole="button"
        accessibilityLabel="読み込み直して最新にする"
        aria-label="読み込み直して最新にする"
      >
        更新
      </Text>
      <Text
        style={S.閉じる}
        onPress={() => 閉じたかを置く(true)}
        accessibilityRole="button"
        accessibilityLabel="この知らせを閉じる"
        aria-label="この知らせを閉じる"
      >
        ✕
      </Text>
    </View>
  );
}

const S = StyleSheet.create({
  帯: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.青_暗所,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  字: { flex: 1, color: 色.白, fontSize: 12, lineHeight: 17 },
  押す: {
    color: 色.青_暗所,
    backgroundColor: 色.白,
    fontSize: 13,
    fontWeight: 'bold',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 6,
    marginLeft: 10,
    overflow: 'hidden',
  },
  閉じる: { color: 色.白, fontSize: 16, paddingHorizontal: 10, paddingVertical: 4 },
});
