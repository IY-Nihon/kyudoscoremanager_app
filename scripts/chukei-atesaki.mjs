/**
 * 書き出した束（AppEntry）に入った AI の中継の宛先（EXPO_PUBLIC_GEMINI_CHUKEI_URL）が、接続先の雲と合っているかを確かめる。
 *
 * 宛先が無い・違う束を配ると、AI チャット・写真の読み取りだけでなく、部員のログイン（/kojin）・管理者の合言葉（/kanri）・
 * 部員（自分）の記録（/jibun）・ライブの期限の延長（/enchou）も使えない（前は古い中継のための逃げ道に入ったが、12/11 に外した）。
 *   ・10/17：宛先を書いていない別の写しの .env から配って、AI が止まった（notes の aistudio-deploy-incident-1017）
 *   ・11/28：検証用の中継の宛先が入ったまま本番へ配ると、本番の証を検証用の中継が断る
 *
 * 配る直前の scripts/verify-hosting-bundle.mjs（11/28 から）と、書き出しの台本（build-prod・build-stg。12/11 から。
 * 配る前に気づけるように）が同じ決まりで見る。
 */

/** 雲（Firebase のプロジェクト）ごとの中継の宛先 */
const 中継の宛先 = {
  kyudoscoremanager: 'kyudo-gemini-chukei.kyudo-chukei.workers.dev',
  'kyudoscoremanager-stg': 'kyudo-gemini-chukei-stg.kyudo-chukei.workers.dev',
};
/** 手元のエミュレーター向けの束（npm run build:emu）の中継の代わり（scripts/emu-chukei.mjs） */
const 手元の中継 = '127.0.0.1:8788';

/**
 * 束に入っている中継の宛先（重ならない一覧）
 * @param {string} 中身 AppEntry の中身
 * @returns {string[]}
 */
export function 束の中継たち(中身) {
  const 本物 = String(中身 || '').match(/kyudo-gemini-chukei[a-z0-9-]*\.kyudo-chukei\.workers\.dev/g) || [];
  const 手元 = String(中身 || '').includes(`"http://${手元の中継}"`) ? [手元の中継] : [];
  return [...new Set([...本物, ...手元])];
}

/**
 * 来るべき中継の宛先
 * @param {string} 雲 Firebase のプロジェクト
 * @param {{手元?: boolean}} [選び] 手元 … エミュレーター向けの束
 */
export function 来るべき中継(雲, 選び = {}) {
  return 選び.手元 ? 手元の中継 : 中継の宛先[雲] || '';
}

/**
 * 束の中継の宛先が来るべきものと違えば、止める理由を返す。よければ null
 * @param {string} 中身 AppEntry の中身
 * @param {string} 雲 Firebase のプロジェクト
 * @param {{手元?: boolean}} [選び]
 * @returns {string|null}
 */
export function 中継の宛先の誤り(中身, 雲, 選び = {}) {
  const 束の中継 = 束の中継たち(中身);
  const 来るべき = 来るべき中継(雲, 選び);
  if (束の中継.length === 1 && 束の中継[0] === 来るべき) return null;
  return `束の中継 ${束の中継.join('・') || '見つからない'}／来るべき ${来るべき || '不明'}（接続先 ${雲}）`;
}
