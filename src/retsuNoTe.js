/**
 * 記録表の列（射手）を直す計算。記録画面の店（storeBoard・storeSessions）と、履歴の詳細・記録の情報を変える窓の両方で使う。
 *
 * 前は画面ごとに写しを持っていて、食い違っていた：履歴で人を当て直すと、弓力がいつも空になった
 *（名簿に無い項目を読んでいた。2027-01-02 に 1 つにまとめて直した）。
 * どれも元の列を書き換えず、新しい列を返す。画面にも雲にも触れない（test/retsuNoTe.test.js）
 */
'use strict';

/** その人の弓具の履歴で、弓力の入ったいちばん新しいもの。無ければ undefined */
const 今の弓力 = (部員) =>
  [...((部員 && 部員.equipments) || [])]
    .filter((弓具) => 弓具 && 弓具.weight)
    .sort((甲, 乙) => 乙.date - 甲.date)[0]?.weight;

/** 一覧のうち、その id の列だけを 手 で直す */
const その列だけ = (一覧, 射手ID, 手) =>
  (一覧 || []).map((射手) => (射手 && 射手.id === 射手ID ? 手(射手) : 射手));

/** ○ → × → 空 → ○ と回す */
const 次の印 = (印) => (印 === '○' ? '×' : 印 === '×' ? '' : '○');

/** その射の印を 1 つ進めた列 */
function 印を進めた列(射手, 番) {
  const 印 = [...(射手.marks || [])];
  // 空は '' だけでなく、未設定・null のこともある
  印[番] = 次の印(印[番] || '');
  return Object.assign({}, 射手, { marks: 印 });
}

/** 人を当てた列 */
const 部員を当てた列 = (射手, 部員) =>
  Object.assign({}, 射手, {
    name: 部員.name,
    memberId: 部員.id,
    gender: 部員.gender,
    grade: 部員.grade,
    // 前にいた人の弓力を残さない（弓力ごとに見るとき、別の人の弓が混ざる）
    bowWeight: 今の弓力(部員) || '',
    isGuest: false,
  });

/** 名簿に無い人の名前にした列（名前が空なら、だれもいない列） */
const 名前だけの列 = (射手, 名前) =>
  Object.assign({}, 射手, {
    name: 名前 || '',
    isGuest: !!名前,
    gender: '未設定',
    grade: 0,
    memberId: undefined,
    bowWeight: '',
  });

/** 途中交代を入れた（名前が空なら外した）列。部員ID が無ければ名前だけの交代 */
function 交代を書いた列(射手, 番, 名前, 部員ID) {
  const 入れる = 名前 !== '';
  const 交代 = Object.assign({}, 射手.substitutions || {});
  const 交代の部員 = Object.assign({}, 射手.substitutionIds || {});
  if (入れる) 交代[番] = 名前;
  else delete 交代[番];
  if (入れる && 部員ID) 交代の部員[番] = 部員ID;
  else delete 交代の部員[番];
  return Object.assign(
    {},
    射手,
    { substitutions: 交代 },
    // 外すときに部員の控えがもともと無ければ、空の控えを足さない
    入れる || 射手.substitutionIds ? { substitutionIds: 交代の部員 } : null
  );
}

/** 本数 より後ろの射の交代を落とした表。落とすものが無ければ null（元のまま） */
function 範囲の交代(表, 本数) {
  if (!表 || typeof 表 !== 'object') return null;
  const 残す = Object.keys(表).filter((番) => Number(番) < 本数);
  if (残す.length === Object.keys(表).length) return null;
  return Object.fromEntries(残す.map((番) => [番, 表[番]]));
}

/**
 * 射数を変えた列。増やした分は空、減らした分は切り捨てる。切り捨てた射の途中交代（射番 → 氏名・id）と矢所も落とす。
 * 残すと、無い射の交代が出欠や分析に数えられ、射数を戻したときに覚えのない交代が出てくる
 */
function 射数を合わせた列(射手, 本数) {
  const 前の印 = Array.isArray(射手.marks) ? 射手.marks : [];
  const 印 = Array.from({ length: 本数 }, (_, 番) => (番 < 前の印.length ? 前の印[番] : ''));
  const 交代 = 範囲の交代(射手.substitutions, 本数);
  const 交代のid = 範囲の交代(射手.substitutionIds, 本数);
  return Object.assign(
    {},
    射手,
    { marks: 印 },
    Array.isArray(射手.arrowLocations) && 射手.arrowLocations.length > 本数
      ? { arrowLocations: 射手.arrowLocations.slice(0, 本数) }
      : null,
    交代 ? { substitutions: 交代 } : null,
    交代のid ? { substitutionIds: 交代のid } : null
  );
}

/** 射数を 本数 にすると、入っている○×が切り捨てられるか */
const 射数で消えるか = (一覧, 本数) =>
  (一覧 || []).some((射手) => ((射手 && 射手.marks) || []).slice(本数).some(Boolean));

module.exports = {
  今の弓力,
  その列だけ,
  次の印,
  印を進めた列,
  部員を当てた列,
  名前だけの列,
  交代を書いた列,
  射数を合わせた列,
  射数で消えるか,
};
