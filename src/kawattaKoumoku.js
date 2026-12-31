'use strict';
/**
 * 窓で直した中身から、開いたときの値と同じ項目を外す（変えた項目だけを雲へ送る。2026-12-12 の見直し）。
 *
 * 記録の情報の窓（src/EditSessionModal.js）は、日付・題・メモ・集計・射数・タグ・出欠をいつも全部渡していた。
 * 全部を送ると、窓を開いている間にほかの端末が直した項目（日付など）を、開いたときの古い値で戻した。
 * 射手（archers）は射数を変えたときだけ入るので、比べずに残す。
 *
 * @param {object} 変更 窓の今の値（項目の名前 → 値）
 * @param {object} 開いたとき 窓を開いたときの値（同じ形）
 * @returns {object} 変えた項目だけ
 */
function 変えた項目だけ(変更, 開いたとき) {
  const 前 = 開いたとき || {};
  const 出 = {};
  for (const 鍵 of Object.keys(変更 || {})) {
    if (鍵 === 'archers' || JSON.stringify(変更[鍵]) !== JSON.stringify(前[鍵])) 出[鍵] = 変更[鍵];
  }
  return 出;
}

/**
 * 出欠とタグは 1 つの項目にまとめて入っているので、変えた項目だけを送っても、窓を開いている間にほかの端末が付けた
 * 遅刻・早退やタグを、開いたときの一覧で消した。自分が変えた分だけを、記録の今の値に重ねる（2026-12-31）
 *
 * @param {Object<string, string>} 見せた 開いたときに見せた出欠（人の id → 印）
 * @param {Object<string, string>} 下書き 窓の今の出欠
 * @param {Object<string, string>|undefined} 今 記録の今の出欠。まだ無ければ下書きのまま
 */
function 出欠を重ねる(見せた, 下書き, 今) {
  if (!今 || !Object.keys(今).length) return 下書き;
  const 前 = 見せた || {};
  const 出 = Object.assign({}, 今);
  for (const id of Object.keys(下書き || {})) if (下書き[id] !== 前[id]) 出[id] = 下書き[id];
  return 出;
}

/**
 * 記録の出欠で、変わった人の分だけ（部員の id → 印）。出欠は記録 1 件に全員ぶんがまとめて入っているので、丸ごと送ると、
 * 2 台がほぼ同時に別の人を直したとき、あとから届いたほうの写しで先の直しが消えた（2027-01-01）。
 * 印を消した人がいる・id が欄の道に使えない形のときは null（丸ごと送る）
 * @param {Object<string, string>|undefined} 前
 * @param {Object<string, string>} 後
 * @returns {Object<string, string>|null}
 */
function 出欠の変わった分(前, 後) {
  const 元 = 前 || {};
  if (Object.keys(元).some((id) => !(id in 後))) return null;
  const 分 = Object.fromEntries(Object.entries(後).filter(([id, 印]) => 元[id] !== 印));
  return Object.keys(分).every((id) => /^[0-9A-Za-z_-]+$/.test(id)) ? 分 : null;
}

/**
 * @param {string[]} 前 開いたときのタグ
 * @param {string[]} 下書き 窓の今のタグ
 * @param {string[]} 今 記録の今のタグ
 */
function タグを重ねる(前, 下書き, 今) {
  const 残す = 今.filter((タグ) => 下書き.includes(タグ) || !前.includes(タグ));
  return [...残す, ...下書き.filter((タグ) => !前.includes(タグ) && !残す.includes(タグ))];
}

/**
 * メンバーの編集の窓で変えた項目だけ。前は名前だけ直しても、開いたときの学年・期・区分を一緒に送り、窓を開いて
 * いる間にほかの端末が進級させた人の学年が戻った（2026-12-31）。
 * 学年を変えたときは、変えていない期も送る（送らないと、店が学年から期を決め直し、手で入れた期が消える）。
 * 期を空にしたときは学年を送る（店が学年から期を決め直す。前と同じ）
 *
 * @param {object} 変更 窓の今の値。期（termKi）は、空のとき・期を使わない団体では undefined
 * @param {object} 開いたとき 窓を開いたときのメンバー
 * @param {boolean} 期を使う 期を使う団体か
 */
function メンバーの変えた項目(変更, 開いたとき, 期を使う) {
  const { termKi: 期, ...ほか } = 変更;
  const 前の期 = (開いたとき || {}).termKi ?? undefined;
  const 出 = 変えた項目だけ(ほか, 開いたとき);
  if (期 === undefined) {
    if (期を使う && 前の期 !== undefined) 出.grade = 変更.grade;
  } else if (期 !== 前の期 || 'grade' in 出) 出.termKi = 期;
  return 出;
}

module.exports = { 変えた項目だけ, 出欠を重ねる, 出欠の変わった分, タグを重ねる, メンバーの変えた項目 };
