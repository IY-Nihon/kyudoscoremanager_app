/**
 * 出欠を記録から自動で判定するときの決まり。
 * 画面から切り離してあるので、そのまま検査できる（test/attendanceRules.test.js）。
 */
'use strict';

const 学 = require('./gakunen');
const 集 = require('./statsRules');

/**
 * その立ちに、その部員が出ていたか。
 *
 * 射手そのものとして立っている場合だけでなく、途中交代で入った場合も
 * 「出ていた」と数える。交代で入った人は archer.memberId には現れず、
 * archer.substitutionIds（立目や射目ごとの部員ID）にだけ現れるため、
 * memberId だけを見ると、実際に引いた人を欠席にしてしまう。
 *
 * ゲストとして入った人は部員IDを持たないので、ここでは数えない。
 *
 * @param {object} 射手 その立ちの1人ぶん（archers の要素）
 * @param {string|number} 部員ID 調べたい部員の id
 * @returns {boolean}
 */
function 射に出ているか(射手, 部員ID) {
  if (!射手 || 部員ID == null || 部員ID === '') return false;
  const 求める = String(部員ID);
  if (射手.memberId != null && String(射手.memberId) === 求める) return true;

  const 交代 = 射手.substitutionIds;
  if (!交代 || typeof 交代 !== 'object') return false;
  for (const 鍵 of Object.keys(交代)) {
    const id = 交代[鍵];
    if (id != null && id !== '' && String(id) === 求める) return true;
  }
  return false;
}

/**
 * その立ちに出ていた部員の id をすべて返す。
 * 交代で入った人も含む。同じ人が複数回出てきても1つにまとめる。
 *
 * @param {Array<object>} 射手たち archers
 * @returns {Array<string>}
 */
function 出ていた部員たち(射手たち) {
  const 出来 = [];
  const 済み = Object.create(null);
  for (const 射手 of Array.isArray(射手たち) ? 射手たち : []) {
    if (!射手) continue;
    const 候補 = [射手.memberId];
    const 交代 = 射手.substitutionIds;
    if (交代 && typeof 交代 === 'object') {
      for (const 鍵 of Object.keys(交代)) 候補.push(交代[鍵]);
    }
    for (const id of 候補) {
      if (id == null || id === '') continue;
      const 文 = String(id);
      if (済み[文]) continue;
      済み[文] = true;
      出来.push(文);
    }
  }
  return 出来;
}

/**
 * 記録を保存するときの「出欠の最終確認」の、初めの印。立っていた人（途中交代も）は出席、ほかは欠席。
 * 入れるのは現役と、立っていた人だけ。前は名簿に残る卒業・退部した人も全員並び、「欠席」の印が付いた（12/31。
 * 履歴の「記録の情報を変える」の出席管理と同じ決まり）
 * @param {Array<any>} 部員たち 名簿
 * @param {Array<any>} 射手たち 盤面
 * @returns {Object<string, string>} 部員の id → 印
 */
function 最終確認の初めの印(部員たち, 射手たち) {
  /** @type {Record<string, string>} */
  const 印 = {};
  for (const 部員 of Array.isArray(部員たち) ? 部員たち : [])
    if (部員 && 部員.id && 学.現役か(部員)) 印[部員.id] = 'absent';
  for (const id of 出ていた部員たち(射手たち)) 印[id] = 'present';
  return 印;
}

/**
 * 日付を YYYY-MM-DD（端末の時刻）にする。Firestore の Timestamp・{seconds}・数・文字列を受ける。
 * 読めなければ null
 * @param {any} 日付の元
 * @returns {string|null}
 */
function 日付の文字(日付の元) {
  if (!日付の元) return null;
  let 日付;
  if (typeof 日付の元.toDate === 'function') 日付 = 日付の元.toDate();
  else if (日付の元.seconds !== undefined) 日付 = new Date(日付の元.seconds * 1000);
  else 日付 = new Date(日付の元);
  if (isNaN(日付.getTime())) return null;
  const 月 = String(日付.getMonth() + 1).padStart(2, '0');
  const 日 = String(日付.getDate()).padStart(2, '0');
  return `${日付.getFullYear()}-${月}-${日}`;
}

/**
 * その記録で、その部員が 1 本でも引いたか（途中交代の分も）
 * @param {any} 記録
 * @param {string|number} 部員ID
 */
const 記録で引いたか = (記録, 部員ID) =>
  Array.isArray(記録 && 記録.archers) &&
  記録.archers.some(
    (射手) =>
      射手 &&
      Array.isArray(射手.marks) &&
      射手.marks.some((印, 射目) => 集.引いた射か(印) && 集.その人の射か(射手, 射目, 部員ID))
  );

/**
 * 記録を日付（YYYY-MM-DD）ごとに分ける。人 × 練習日のたびに全部の記録の日付を見比べると、年度の表で
 * 1 回の描き直しに 0.5 秒かかった（50 人・300 記録・200 日。PC で。12/31）
 * @param {Array<object>} 記録たち
 * @returns {Map<string, Array<object>>}
 */
function 日ごとに分ける(記録たち) {
  const 出 = new Map();
  for (const 記録 of Array.isArray(記録たち) ? 記録たち : []) {
    const 日 = 日付の文字(記録 && 記録.date);
    if (!日) continue;
    const その日の = 出.get(日);
    if (その日の) その日の.push(記録);
    else 出.set(日, [記録]);
  }
  return 出;
}

/**
 * 出欠に数える練習日。今日より前の日と、記録が入った今日
 * @param {Array<string>} 日たち YYYY-MM-DD
 * @param {Map<string, any>} 日ごと 日ごとに分ける の返り
 * @param {string} 今日 YYYY-MM-DD
 */
const 数える練習日 = (日たち, 日ごと, 今日) =>
  日たち.filter((日) => 日 < 今日 || (日 === 今日 && 日ごと.has(日)));

/**
 * その日の、その部員の出欠。出欠画面（AttendanceScreen）の決まりそのもの。
 *
 *   ・その日の記録に射手（途中交代も）として出ていれば「出席」。ただし遅刻・早退の印が付いていればそのまま
 *     遅刻・早退（来た回数に入るので出席率は変わらない。2026-12-03 本人）。欠席の印は付け間違いとみて出席
 *   ・出ていなくても、記録の出欠に印（遅刻・早退・欠席・出席）が付いていればそれ
 *   ・記録が無い（または印が無い）正規練習日は、現役（src/gakunen.js の 現役か）なら「欠席」。未来の日は数えない。
 *     今日の分は、その日の記録が入るまで数えない（前は練習の始まる前から全員が欠席だった。2026-12-31 本人）
 *   ・正規練習日でもなく記録も無い日は「無し」
 *
 * @param {Array<object>} 記録たち sessions
 * @param {Object<string, any>} 練習日 正規練習日 { 'YYYY-MM-DD': … }
 * @param {object} 部員 { id, grade }
 * @param {string} 日付 YYYY-MM-DD
 * @param {string} 今日 YYYY-MM-DD
 * @returns {'present'|'late'|'early'|'absent'|'none'}
 */
/**
 * 現役か … 記録があるのに出欠の印が無い日を欠席にするかの見方。出席率の分母と同じ見方を渡す（A11。
 * 前は今の在籍で決めていて、前の年度を見ると卒業した人の欠席が少なく出た）。省くと今の在籍（src/gakunen.js の 現役か）。
 * (部員, 日付) で呼ぶ。日付ごとに見たいとき（年度をまたぐ期間。AI の出欠の道具）は 2 つ目を使う
 */
/** @param {(人: object, 日付?: string) => boolean} [現役か] */
function その日の出欠(記録たち, 練習日, 部員, 日付, 今日, 現役か = (人) => 学.現役か(人 || {})) {
  const その日の記録 = (Array.isArray(記録たち) ? 記録たち : []).filter(
    (記録) => 日付の文字(記録 && 記録.date) === 日付
  );
  const 部員ID = 部員 && 部員.id;
  if (その日の記録.length === 0) {
    if (練習日 && 練習日[日付]) return 日付 >= 今日 ? 'none' : 'absent';
    return 'none';
  }
  /** @type {'present'|'late'|'early'|'absent'|'none'} */
  let 状態 = 'none';
  let 射った = false;
  // 1 本でも引いたか。行に名前があっても 1 本も引かず、欠席の印が付いていれば欠席にする（2026-12-19。本番で欠席の印の
  // 人が、立ち順に名前が残っていたため出欠画面で出席になっていた（2 件））
  let 引いた = false;
  let 出席の印 = false;
  let 遅刻の印 = false;
  let 早退の印 = false;
  for (const 記録 of その日の記録) {
    if (Array.isArray(記録.archers) && 記録.archers.some((射手) => 射に出ているか(射手, 部員ID)))
      射った = true;
    if (記録で引いたか(記録, 部員ID)) 引いた = true;
    const 印 = 記録.attendance && 記録.attendance[部員ID];
    if (印 === 'present') 出席の印 = true;
    if (印 === 'late') 遅刻の印 = true;
    if (印 === 'early') 早退の印 = true;
    if (印 && 印 !== 'none') {
      if (印 !== 'present' || 状態 === 'none') 状態 = 印;
    }
  }
  // 同じ日のどれかの記録で出席の印なら出席のまま（2026-12-19 本人）
  if (射った && !引いた && 状態 === 'absent' && !出席の印) return 'absent';
  if (射った) return 遅刻の印 ? 'late' : 早退の印 ? 'early' : 'present';
  if (状態 === 'none' && 練習日 && 練習日[日付]) {
    // 現役生のみ、記録がない場合に「欠席」とする（現役かは出席率の分母と同じ見方）
    return 現役か(部員 || {}, 日付) ? 'absent' : 'none';
  }
  return 状態;
}

/** その日のどれかの記録で、その部員が 1 本でも引いたか（引いた人は欠席にできない） */
const その日に引いたか = (記録たち, 部員ID, 日付) =>
  (Array.isArray(記録たち) ? 記録たち : []).some(
    (記録) => 日付の文字(記録 && 記録.date) === 日付 && 記録で引いたか(記録, 部員ID)
  );

/**
 * 出欠の画面から、その人のその日の出欠を直すとき、どの記録に何を書くか（2027-01-01 本人）。
 *
 * 出欠は記録ごとに入っていて、同じ日に記録がいくつもあることがある。その人の印のある記録は全部そろえ、どこにも
 * 無ければ 1 つの記録に足す（その人が出ている記録。無ければ出欠のある記録）。書いたあとに その日の出欠 で読み直すと
 * 新しい になる（test/shukketsuNaoshi.test.js が総当たりで見る）。
 * 出欠の無かった記録に足すときは、引いた人を出席にしておく。1 人だけ印を付けると、履歴の「記録の情報を変える」で
 * ほかの引いた人が全員「欠席」に見える
 *
 * @param {Array<any>} 記録たち
 * @param {string} 部員ID
 * @param {string} 日付 YYYY-MM-DD
 * @param {'present'|'late'|'early'|'absent'} 新しい
 * @returns {Array<{id: string, attendance: Object<string, string>}>|null} 書く記録（変わらなければ空）。その日の記録が
 *   無いとき・引いた人を欠席にしようとしたときは null
 */
function その日の出欠を直す(記録たち, 部員ID, 日付, 新しい) {
  const その日の = (Array.isArray(記録たち) ? 記録たち : []).filter(
    (記録) => 日付の文字(記録 && 記録.date) === 日付
  );
  if (!その日の.length) return null;
  if (新しい === 'absent' && その日に引いたか(その日の, 部員ID, 日付)) return null;
  const 出欠の = (記録) => 記録.attendance || {};
  const 印のある = その日の.filter((記録) => {
    const 印 = 出欠の(記録)[部員ID];
    return 印 && 印 !== 'none';
  });
  if (印のある.length)
    return 印のある
      .filter((記録) => 出欠の(記録)[部員ID] !== 新しい)
      .map((記録) => ({ id: 記録.id, attendance: { ...出欠の(記録), [部員ID]: 新しい } }));
  const 出ている = その日の.find(
    (記録) => Array.isArray(記録.archers) && 記録.archers.some((射手) => 射に出ているか(射手, 部員ID))
  );
  // 出ている人は、印が無くても出席
  if (出ている && 新しい === 'present') return [];
  const 足す先 = 出ている || その日の.find((記録) => Object.keys(出欠の(記録)).length) || その日の[0];
  /** @type {Record<string, string>} */
  const 元 = { ...出欠の(足す先) };
  if (!Object.keys(元).length) for (const id of 出ていた部員たち(足す先.archers)) 元[id] = 'present';
  return [{ id: 足す先.id, attendance: { ...元, [部員ID]: 新しい } }];
}

/**
 * 期間の正規練習日について、部員ごとに出欠を数える。出欠画面の「出席率」と同じ数え方。
 *
 * 数えるのは正規練習日だけ（練習日でない日の記録は数えない）。
 * 出席率の分母は、現役なら「期間の練習日のうち今日までの日数」（今日は記録が入ってから。数える練習日）、
 * そうでなければ「来た＋欠席」。
 *
 * @param {Array<object>} 部員たち
 * @param {Array<object>} 記録たち
 * @param {Object<string, any>} 練習日
 * @param {{始め?: string, 終わり?: string, 今日?: string, 現役か?: (部員: object, 日付?: string) => boolean}} [注文]
 *   始め・終わり … YYYY-MM-DD（含む）。省くと全部。今日 … 省くと端末の今日。
 *   現役か … 分母の決め方。省くと src/gakunen.js の 現役か。分母を決めるときは日付なしで、欠席かを見るときは
 *   その日の日付を添えて呼ぶ
 * @returns {Array<{部員: object, 出席: number, 遅刻: number, 早退: number, 欠席: number, 来た回数: number, 練習日数: number, 出席率: number}>}
 */
function 練習日で数える(部員たち, 記録たち, 練習日, 注文) {
  const 設定 = 注文 || {};
  const 今日 = 設定.今日 || 日付の文字(new Date());
  const 現役か = 設定.現役か || ((部員) => 学.現役か(部員 || {}));
  const 日たち = Object.keys(練習日 || {})
    .filter((日) => (!設定.始め || 日 >= 設定.始め) && (!設定.終わり || 日 <= 設定.終わり))
    .sort();
  const 日ごと = 日ごとに分ける(記録たち);
  const 今日までの日数 = 数える練習日(日たち, 日ごと, 今日).length;
  return (Array.isArray(部員たち) ? 部員たち : []).map((部員) => {
    const 数 = { 出席: 0, 遅刻: 0, 早退: 0, 欠席: 0 };
    for (const 日 of 日たち) {
      const 状態 = その日の出欠(日ごと.get(日) || [], 練習日, 部員, 日, 今日, 現役か);
      if (状態 === 'present') 数.出席++;
      else if (状態 === 'late') 数.遅刻++;
      else if (状態 === 'early') 数.早退++;
      else if (状態 === 'absent') 数.欠席++;
    }
    const 来た回数 = 数.出席 + 数.遅刻 + 数.早退;
    const 練習日数 = 現役か(部員) ? 今日までの日数 : 来た回数 + 数.欠席;
    return {
      部員,
      出席: 数.出席,
      遅刻: 数.遅刻,
      早退: 数.早退,
      欠席: 数.欠席,
      来た回数,
      練習日数,
      出席率: 練習日数 > 0 ? (来た回数 / 練習日数) * 100 : 0,
    };
  });
}

/**
 * その年度に現役だったか（出欠の画面と AI の出欠の道具で同じ見方。A11）。
 * 今も現役なら真。卒業・退部した人は、最後に現役だった年度（leftYear・前の形の graduationYear）までなら真。
 * 年度の記録が無い卒業生は、期から卒業した年度を推し量る（今日の年度と今の 1 年生の期から。src/gakunen.js）
 * @param {object} 部員
 * @param {number} 年度の年 見ている年度（2026 年度なら 2026）
 * @param {number|string} [今の一年生の期] 店の currentFreshmanTerm
 * @param {Date} [今日]
 */
function その年度に現役だったか(部員, 年度の年, 今の一年生の期, 今日 = new Date()) {
  if (!部員) return false;
  if (学.現役か(部員)) return true;
  const 最後の年度 = 部員.leftYear || 部員.graduationYear;
  if (最後の年度) return 年度の年 <= 最後の年度;
  if (学.卒業生か(部員) && 部員.termKi) {
    return 年度の年 <= 学.卒業の年度(部員.termKi, 今の一年生の期, 学.年度(今日));
  }
  return false;
}

/**
 * まだいなかった人たち に渡す、部の設定の手がかり。4 月に進級を済ませるまでは、学年も期も去年のまま
 * @param {{lastPromotionYear?: any, promotionCheck?: any, currentFreshmanTerm?: any, useTerm?: any}} 状態 店の値
 * @param {Date} [今日]
 */
function 入部の手がかり(状態, 今日 = new Date()) {
  const { lastPromotionYear: 前に進級した年, promotionCheck, currentFreshmanTerm, useTerm } = 状態;
  return {
    学年の年度: 学.進級待ちの年(今日, 前に進級した年, promotionCheck) ? 前に進級した年 : 学.年度(今日),
    今の一年生の期: currentFreshmanTerm,
    期を使う: !!useTerm,
  };
}

/**
 * その年度には、まだ入っていなかった人（前の年度の出欠に出さない。2026-12-31 本人）。前は、今の 1 年生が去年の出欠に
 * 「0%・全部欠席」で並んだ。
 *
 * 入った年度は期か学年からの逆算なので、留年した人を新入生と取り違えることがある。その年度の終わりまでの記録に
 * 1 回でも出ていれば（途中交代・出席や遅刻の印も）いたとみなす。欠席の印だけでは決めない（昔の記録をあとから
 * 入れると、そのときの名簿の全員に欠席の印が付く）
 * @param {Array<any>} 部員たち
 * @param {Array<any>} 記録たち
 * @param {number} 年度の年 見ている年度
 * @param {ReturnType<typeof 入部の手がかり>} 手がかり
 * @returns {Set<string>} 部員の id
 */
function まだいなかった人たち(部員たち, 記録たち, 年度の年, 手がかり) {
  const 出さない = new Set();
  if (年度の年 >= 手がかり.学年の年度) return 出さない;
  for (const 部員 of Array.isArray(部員たち) ? 部員たち : []) {
    if (!学.現役か(部員)) continue;
    const 入った = 学.入った年度(部員, 手がかり);
    if (入った !== null && 年度の年 < 入った) 出さない.add(String(部員.id));
  }
  if (!出さない.size) return 出さない;
  const 次の年度 = 学.年度の範囲(年度の年 + 1).始め;
  for (const 記録 of Array.isArray(記録たち) ? 記録たち : []) {
    const 日 = 日付の文字(記録 && 記録.date);
    if (!日 || 日 >= 日付の文字(次の年度)) continue;
    for (const id of 出ていた部員たち(記録.archers)) 出さない.delete(id);
    for (const [id, 印] of Object.entries(記録.attendance || {}))
      if (印 === 'present' || 印 === 'late' || 印 === 'early') 出さない.delete(id);
  }
  return 出さない;
}

/**
 * 見ている期間の練習日（新しい順）
 * @param {Record<string, any>} 練習日たち 'YYYY-MM-DD' → 中身
 * @param {{種類: string, 年?: number, 月?: number, 年度?: number}} 期間 種類は 'month'・'year'（年度）・ほかは全部
 */
function 期間の練習日(練習日たち, { 種類, 年, 月, 年度 }) {
  return Object.keys(練習日たち || {})
    .filter((字) => {
      // 「年-月-日」は端末の暦の日として読む（new Date('2026-11-01') は世界標準時の 0 時になり、日本より西の国では
      // 前の月に数えられた。A42）
      const [その年, その月, その日] = String(字).split('-').map(Number);
      const 日付 = new Date(その年, (その月 || 1) - 1, その日 || 1);
      if (種類 === 'month') return 日付.getFullYear() === 年 && 日付.getMonth() + 1 === 月;
      return 種類 !== 'year' || 学.年度(日付) === 年度;
    })
    .sort((甲, 乙) => 乙.localeCompare(甲));
}

module.exports = {
  期間の練習日,
  日ごとに分ける,
  数える練習日,
  射に出ているか,
  出ていた部員たち,
  最終確認の初めの印,
  日付の文字,
  その日の出欠,
  その日に引いたか,
  その日の出欠を直す,
  練習日で数える,
  その年度に現役だったか,
  入部の手がかり,
  まだいなかった人たち,
};
