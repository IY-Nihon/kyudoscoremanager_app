/**
 * 個人ID（部員が団体ID と一緒に打つ合言葉）の形（2026-11-03 本人）。
 *
 * 前は数字 4 桁（1 万通り）で、団体ID を知った人がプログラムで順に試すと数分で誰かとして入れた。
 * 見間違えやすい字（I・L・O と 0・1）を除いた大文字と数字の 6 字（31 の 6 乗＝約 9 億通り）にする。
 * 打った字は大文字にそろえる（src/totonoeru.js の IDを整える）ので、大文字と小文字は分けない。
 *
 * 4 桁は 2026-12-02 まで使えた（配信から 1 か月）。12/3 からは、ログインにも、4 桁で入った端末の証にも使えない
 *（決まり・中継も同じ）。日付で分けていた道は、終わったあとの 12/4 に外した（本人）。本番に残っていた 4 桁の人は 12/6 に
 * 運営の台本（scripts/reissue-four-digit-ids.mjs）で 6 字に替え、設定の「全員の個人IDを新しくする」と 4 桁の帯は外した。
 * 替え直すのはメンバーの編集の「新しくする」で 1 人ずつ（storeMembers の 一人の個人IDを新しくする）。
 * 画面から切り離してあり、そのまま検査できる（test/kojinId.test.js）。
 */
'use strict';

/** 使う字（31 種）。I・L・O・0・1 を除く */
const 使う字 = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const 長さ = 6;
const 新しい形 = new RegExp(`^[${使う字}]{${長さ}}$`);
const 古い形 = /^\d{4}$/;

/** 今使ってよい形か（6 字だけ。4 桁は 12/3 で終わった） */
const 使える個人IDか = (id) => typeof id === 'string' && 新しい形.test(id);

/** 逆引き表に載っている形か（4 桁の行は、持ち主が替えるまで残っている） */
const 個人IDの形か = (id) => typeof id === 'string' && (新しい形.test(id) || 古い形.test(id));

/**
 * 新しい個人ID を作る。使っている ID とは重ねない。推測できない乱数を使う（Math.random は使わない）
 * @param {string[]} 使っている
 * @param {{getRandomValues: Function}} [乱数源]
 */
function 個人IDを作る(使っている = [], 乱数源) {
  const 乱数 = 乱数源 || (typeof globalThis !== 'undefined' ? globalThis.crypto : undefined);
  if (!乱数 || typeof 乱数.getRandomValues !== 'function')
    throw new Error('この端末では個人IDを作れません（乱数を用意できません）');
  const 使用中 = new Set(使っている);
  for (let 回 = 0; 回 < 100; 回++) {
    const 桶 = new Uint8Array(長さ);
    乱数.getRandomValues(桶);
    // 248 以上は捨てて偏りを無くす（256 は 31 で割り切れない。248 = 31 × 8）
    if ([...桶].some((x) => x >= 248)) continue;
    const 候補 = [...桶].map((x) => 使う字[x % 使う字.length]).join('');
    if (!使用中.has(候補)) return 候補;
  }
  throw new Error('個人IDを作れませんでした');
}

/**
 * 逆引き表（groups/{団体}/member_lookup/{鍵}）の行の形（2026-11-07。レビューの指摘 1）。
 * 新しい版は行に 形: 2 を付け、行を消さずに「消した」印に書き換える。決まり（firestore.rules）は 形 の無い書き込みと
 * 端末からの削除を断る。前の版の端末（開いたままのタブ）は、名簿に個人ID が無いのを見ると逆引き表の行を全部消して
 * 作り直したので、その書き込みを一括ごと断って壊させない
 */
const 逆引きの形 = 2;
/** 消した行（読む側は無いものとして扱う） */
const 消した行 = () => ({ memberId: '', 消した: true, 形: 逆引きの形, updatedAt: new Date() });
/** 使える行か（消した印・memberId の無い行は無いものとして扱う） */
const 生きている行か = (中身) => !!(中身 && 中身.消した !== true && 中身.memberId);

module.exports = {
  逆引きの形,
  消した行,
  生きている行か,
  使う字,
  長さ,
  新しい形,
  古い形,
  使える個人IDか,
  個人IDの形か,
  個人IDを作る,
};
