/**
 * 写真から読んだ氏名を、名簿の誰かに寄せる（名寄せ）。
 *
 * ■ 2つの照合
 *   ・Gemini の照合（roster）… 指示文で名簿を渡し、「字の形を見て確信できるときだけ
 *     名簿の表記を返す、無ければ null」と頼んだもの。手書きの字形と名簿の照合は
 *     文字比較よりこちらが強い
 *   ・文字比較（matchArcherName）… 完全一致 → 姓 → 編集距離。もともとはこれだけだった
 *
 * ■ なぜ Gemini の照合を主にしたか（2026-09-12、本物の板・部員39人で測った）
 *   文字比較だけだと 16人中 8人しか合わなかった。相手校の8人（名簿に無い）が、
 *   2文字の姓の編集距離2で部員に化ける（山本→山田、宇佐美→宇田、上野→上野原）か、
 *   「もしかして」になる（柴田→窪田/沼田、菊原→柏原/萩原/榊原）。
 *   Gemini に roster を返させると、相手校の8人はほぼ null になり、部員の8人は
 *   名簿の表記で返る。roster が null のときは緩い照合をしない（ゲストのまま）。
 *
 * ■ 同じ人が2回出たら
 *   1枚の写真に同じ人は1回しか出ない。読み違えで同じ名簿の人に寄った2行目以降は
 *   「もしかして」に落とす（実測で、相手校の「山本」が「山田」と読まれ、部員の山田と重なった）。
 */
'use strict';

// ─────────────────────────────────────────
// 氏名の正規化・分割（姓／名）
// ─────────────────────────────────────────
function splitName(fullName) {
  if (!fullName) return { sei: '', mei: '' };
  const parts = fullName.trim().split(/[\s\u3000]+/);
  return { sei: parts[0] || '', mei: parts.length > 1 ? parts.slice(1).join('') : '' };
}

// 異体字正規化は行わず、空白の除去のみ行う（表記そのものの完全一致を判定するためのヘルパー）
function stripSpace(文) {
  if (!文) return '';
  return 文.replace(/[\s\u3000]+/g, '');
}

// 代表的な異体字・旧字体を新字体・常用漢字にそろえて照らす（変換なしで一致する人を先に選ぶのは下の各所）。
// 2026-11-02 に 15 字から広げた（本人が表を見て決めた）。齋→斎（前は 齋→斉 で、写真の「齋木」が部員の
// 「斎木」に結び付かなかった）・齊→斉。斎と斉、龍と竜、晄と晃は別の字なのでまとめない。
// \uFA10 などは互換の字（塚・神・祥・福と見た目が同じ別の符号）
const 異体字の表 = {
  '澁': '渋',
  '眞': '真',
  '邉': '辺',
  '邊': '辺',
  '齋': '斎',
  '齊': '斉',
  '廣': '広',
  '澤': '沢',
  '嶋': '島',
  '嶌': '島',
  '栁': '柳',
  '國': '国',
  '櫻': '桜',
  '髙': '高',
  '\uFA11': '崎',
  '嵜': '崎',
  '𠮷': '吉',
  '渕': '淵',
  '渊': '淵',
  '峯': '峰',
  '榮': '栄',
  '壽': '寿',
  '惠': '恵',
  '瀨': '瀬',
  '濱': '浜',
  '濵': '浜',
  '關': '関',
  '瀧': '滝',
  '藪': '薮',
  '籔': '薮',
  '桒': '桑',
  '冨': '富',
  '𣘺': '橋',
  '槗': '橋',
  '德': '徳',
  '黑': '黒',
  '兒': '児',
  '\uFA10': '塚',
  '增': '増',
  '寬': '寛',
  '\uFA19': '神',
  '\uFA1A': '祥',
  '\uFA1B': '福',
  '禮': '礼',
  '稻': '稲',
  '穗': '穂',
  '枩': '松',
  '柗': '松',
  '杦': '杉',
  '劍': '剣',
  '剱': '剣',
  '鐵': '鉄',
  '遙': '遥',
  '凜': '凛',
};
const 異体字の正規表現 = new RegExp('[' + Object.keys(異体字の表).join('') + ']', 'gu');

function normalize(文) {
  if (!文) return '';
  const nStr = 文.replace(/[\s\u3000]+/g, '');
  return nStr.replace(異体字の正規表現, (字) => 異体字の表[字] || 字);
}

// ─────────────────────────────────────────
// 編集距離（Levenshtein Distance）の計算
// ─────────────────────────────────────────
function getLevenshteinDistance(甲, 乙) {
  const tmp = [];
  for (let 甲の位置 = 0; 甲の位置 <= 甲.length; 甲の位置++) {
    tmp[甲の位置] = [甲の位置];
  }
  for (let 乙の位置 = 0; 乙の位置 <= 乙.length; 乙の位置++) {
    tmp[0][乙の位置] = 乙の位置;
  }
  for (let 甲の位置 = 1; 甲の位置 <= 甲.length; 甲の位置++) {
    for (let 乙の位置 = 1; 乙の位置 <= 乙.length; 乙の位置++) {
      tmp[甲の位置][乙の位置] = Math.min(
        tmp[甲の位置 - 1][乙の位置] + 1,
        tmp[甲の位置][乙の位置 - 1] + 1,
        tmp[甲の位置 - 1][乙の位置 - 1] + (甲[甲の位置 - 1] === 乙[乙の位置 - 1] ? 0 : 1)
      );
    }
  }
  return tmp[甲.length][乙.length];
}

// ─────────────────────────────────────────
// 名前マッチング（要件定義 3.3 名寄せロジック）
// candidates: [{id, name, gender, grade, isAlumni}]
// 戻り値: { status: 'matched'|'ambiguous'|'guest', match, options }
// ─────────────────────────────────────────
function matchArcherName(rawText, candidates) {
  const text = normalize(rawText);
  if (!text) return { status: 'empty' };

  // 括弧付き識別子: "桐原(光)" 形式を分離
  const parenMatch = rawText.match(/^([^\s\u3000(（]+)[(（]([^)）]+)[)）]$/);
  const searchSei = parenMatch ? parenMatch[1] : null;
  const searchDisambig = parenMatch ? parenMatch[2] : null;

  // 1. 完全一致（現役優先）
  const exact = candidates.filter((候補) => normalize(候補.name) === text);
  if (exact.length === 1) return { status: 'matched', match: exact[0] };
  if (exact.length > 1) {
    // 異体字正規化により複数候補が同居した場合、まずは「変換なしの表記そのもの」が
    // 完全一致する候補を優先する（例：渡辺/渡邉/渡邊が同居する場合、書かれた文字通りの「渡辺」を優先）
    const rawExact = exact.filter((候補) => stripSpace(候補.name) === stripSpace(rawText));
    if (rawExact.length === 1) return { status: 'matched', match: rawExact[0] };

    const active = exact.filter((候補) => !候補.isAlumni);
    if (active.length === 1) return { status: 'matched', match: active[0] };
    return { status: 'ambiguous', options: exact };
  }

  // 2. 姓+識別子（括弧書き）一致。姓も識別子も異体字をそろえて照らす（2026-12-04。前は書かれた字のまま比べ、
  //    「齋藤(健)」が姓で当たらずに下の救済へ落ち、別の人〈斎藤 光太郎〉に決まっていた）
  if (searchSei && searchDisambig) {
    const normSei = normalize(searchSei);
    const normDisambig = normalize(searchDisambig);
    const bySei = candidates.filter((候補) => normalize(splitName(候補.name).sei) === normSei);
    const withDisambig = bySei.filter((候補) => normalize(splitName(候補.name).mei).startsWith(normDisambig));
    if (withDisambig.length === 1) return { status: 'matched', match: withDisambig[0] };
    if (bySei.length > 0) return { status: 'ambiguous', options: bySei };
  }

  // 3. 姓のみ一致（現役生を優先、前方一致やスペース無しも強力にマッチ）
  const bySeiOnly = candidates.filter((候補) => {
    const sName = splitName(候補.name);
    if (normalize(sName.sei) === text) return true;
    const 候補の名 = normalize(候補.name);
    // 部員名が「澤村健吾」（正規化で「沢村健吾」）で、読み取ったテキストが「沢村」などの場合（前方一致で長さ2以上）
    if (text.length >= 2 && 候補の名.startsWith(text) && 候補の名.length > text.length) return true;
    return false;
  });
  if (bySeiOnly.length === 1) return { status: 'matched', match: bySeiOnly[0] };
  if (bySeiOnly.length > 1) {
    // 異体字正規化により複数候補が同居した場合、まずは「変換なしの表記そのもの」の姓が
    // 完全一致する候補を優先する（例：渡辺/渡邉/渡邊のうち、書かれた文字通りの「渡辺」姓を優先）
    const rawSeiExact = bySeiOnly.filter(
      (候補) => stripSpace(splitName(候補.name).sei) === stripSpace(rawText)
    );
    if (rawSeiExact.length === 1) return { status: 'matched', match: rawSeiExact[0] };

    const activeOnly = bySeiOnly.filter((候補) => !候補.isAlumni);
    if (activeOnly.length === 1) return { status: 'matched', match: activeOnly[0] };
    return { status: 'ambiguous', options: bySeiOnly };
  }

  // 3.5. 姓のみの編集距離救済（OCRが名前部分を読み落とし／姓自体を誤読した場合）
  // 例：候補「沢村健吾」に対し、OCRが名前部分を読み落として姓のみ「沢村」と読み取った上に
  //     さらに1文字を誤読して「沢木」となったケース。姓（2〜3文字程度）同士の編集距離で救済する。
  if (text.length >= 2 && text.length <= 4) {
    let minSeiDistance = 2; // 姓は短いので許容距離は最大1まで
    let seiFuzzyMatches = [];
    candidates.forEach((候補) => {
      const sei = normalize(splitName(候補.name).sei);
      if (!sei || sei.length > 4) return; // 姓が極端に長い（＝姓名を分割できていない）データは対象外
      const dist = getLevenshteinDistance(text, sei);
      if (dist < minSeiDistance) {
        minSeiDistance = dist;
        seiFuzzyMatches = [候補];
      } else if (dist === minSeiDistance) {
        seiFuzzyMatches.push(候補);
      }
    });
    // 2 字の名字で 1 字だけ違うときは決めない（「もしかして」に出す）。名簿にいない「高木」が「大木」に決まって
    // そのまま記録された（12/22 本人「高木が大木に寄せられたのを直して」）。半分の字が違えば別の名字のことが多い
    if (minSeiDistance === 1 && text.length === 2 && seiFuzzyMatches.length >= 1) {
      return { status: 'ambiguous', options: seiFuzzyMatches, fuzzy: true };
    }
    if (seiFuzzyMatches.length === 1 && minSeiDistance <= 1) {
      return { status: 'matched', match: seiFuzzyMatches[0], fuzzy: true };
    } else if (seiFuzzyMatches.length > 1 && minSeiDistance <= 1) {
      const activeSeiFuzzy = seiFuzzyMatches.filter((候補) => !候補.isAlumni);
      if (activeSeiFuzzy.length === 1) return { status: 'matched', match: activeSeiFuzzy[0], fuzzy: true };
      return { status: 'ambiguous', options: seiFuzzyMatches };
    }
  }

  // 4. 部分一致（手書き誤字・略字の緩やかな救済）
  const partial = candidates.filter((候補) => {
    const 候補の名 = normalize(候補.name);
    return (
      候補の名.includes(text) ||
      (text.includes(候補の名.slice(0, 1)) &&
        候補の名.startsWith(text.slice(0, 1)) &&
        Math.abs(候補の名.length - text.length) <= 1)
    );
  });
  if (partial.length === 1) {
    // 1 字だけの一致では決めない（「山」→山田 のように、字の一部で別の人に決まりうる。2026-12-04）
    if (text.length < 2) return { status: 'ambiguous', options: partial, fuzzy: true };
    return { status: 'matched', match: partial[0], fuzzy: true };
  }

  // 5. 編集距離（Levenshtein Distance）による漢字書き間違い救済
  let bestFuzzyMatches = [];
  let minDistance = 3; // 最大許容距離は2まで
  candidates.forEach((候補) => {
    const 候補の名 = normalize(候補.name);
    const dist = getLevenshteinDistance(text, 候補の名);
    if (dist < minDistance) {
      minDistance = dist;
      bestFuzzyMatches = [候補];
    } else if (dist === minDistance) {
      bestFuzzyMatches.push(候補);
    }
  });

  if (bestFuzzyMatches.length === 1 && minDistance <= 2) {
    return { status: 'matched', match: bestFuzzyMatches[0], fuzzy: true };
  } else if (bestFuzzyMatches.length > 1 && minDistance <= 2) {
    return { status: 'ambiguous', options: bestFuzzyMatches };
  }

  // 6. 一致なし → ゲスト扱い
  return { status: 'guest', rawText: rawText.trim() };
}

/** 記号や空白を落として、字だけにする（名簿の「†山田 太郎†」と読めた「山田」を比べるため） */
function 文字だけ(文) {
  return String(文 || '').replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Gemini の照合（roster）を主にした名寄せ。
 *
 * @param {string} rawText 読めた文字
 * @param {string|null|undefined} roster Gemini が返した名簿の表記。undefined は「照合していない」（古い返事）
 * @param {object[]} candidates
 */
function 名簿で名寄せ(rawText, roster, candidates) {
  // 照合していない返事なら、これまでどおり文字比較だけ
  if (roster === undefined) return matchArcherName(rawText, candidates);
  const text = normalize(rawText);
  if (!text && !roster) return { status: 'empty' };
  if (roster) {
    const 名簿の名 = normalize(roster);
    // 名簿の表記は「姓」か「姓(名の頭)」（formatMemberName）で渡している。どちらでも受ける
    const 同じ = candidates.filter((候補) => {
      const 候補の名 = normalize(候補.name);
      const sei = normalize(splitName(候補.name).sei);
      const 頭 = normalize(splitName(候補.name).mei).slice(0, 1);
      return (
        候補の名 === 名簿の名 ||
        sei === 名簿の名 ||
        (頭 && `${sei}(${頭})` === 名簿の名.replace(/（/g, '(').replace(/）/g, ')'))
      );
    });
    const 一人 =
      同じ.length === 1
        ? 同じ[0]
        : 同じ.filter((候補) => !候補.isAlumni).length === 1
          ? 同じ.find((c) => !c.isAlumni)
          : null;
    if (一人) {
      // 読めた文字が名簿の姓（か氏名）と同じなら決まり。違うのに Gemini が寄せたなら
      //（「田」→田中、「宇」→宇田、「菊原」→柏原 のように、字の一部や似た字で寄せる）
      // 「もしかして」で止めて、人に決めてもらう
      const 素 = (値) => 文字だけ(normalize(値));
      // 読めた字が「姓(名の頭)」で、照合の人の姓と名の頭に合うときも決まり（2026-12-04。前は「もしかして」で止めていた）
      const 括弧付き一致 = (() => {
        const m = String(rawText || '')
          .trim()
          .match(/^([^\s(（]+)[(（]([^)）]+)[)）]$/);
        if (!m) return false;
        const p = splitName(一人.name);
        const 識別 = 素(m[2]);
        return Boolean(識別) && 素(p.sei) === 素(m[1]) && 素(p.mei).startsWith(識別);
      })();
      const 同じ字 =
        Boolean(素(rawText)) &&
        ([一人.name, splitName(一人.name).sei].some((名) => 素(名) === 素(rawText)) || 括弧付き一致);
      return 同じ字
        ? { status: 'matched', match: 一人, 照合: 'AI' }
        : { status: 'ambiguous', options: [一人], 照合: 'AI' };
    }
    if (同じ.length > 1) return { status: 'ambiguous', options: 同じ };
    // 名簿に無い表記を返してきた（作った）。読めた文字で厳しく照合する
  }
  if (!text) return { status: 'empty' };
  // roster が null … 名簿に無いと Gemini が言っている。完全一致か姓の一致だけ認め、
  // 編集距離の救済はしない（ここで緩めると相手校の選手が部員に化ける）
  const exact = candidates.filter(
    (候補) => normalize(候補.name) === text || normalize(splitName(候補.name).sei) === text
  );
  if (exact.length === 1) return { status: 'matched', match: exact[0] };
  if (exact.length > 1) {
    const 現役 = exact.filter((候補) => !候補.isAlumni);
    if (現役.length === 1) return { status: 'matched', match: 現役[0] };
    return { status: 'ambiguous', options: exact };
  }
  return { status: 'guest', rawText: rawText.trim() };
}

/**
 * 同じ名簿の人に寄った行が2つ以上あれば、2つ目からを「もしかして」に落とす。
 * 読めた文字が名簿の表記と完全に同じ行を残す（無ければ先の行）。
 *
 * @param {{status:string, match?:any, rawText?:string, options?:any[], 重なり?:boolean}[]} rows 名寄せの結果（順に）
 * @returns 同じ長さの配列
 */
function 重なりを外す(rows) {
  const 鍵 = (候補) => (候補 && 候補.id != null ? `${候補.isAlumni ? 'a' : 'm'}:${候補.id}` : null);
  const 群 = new Map();
  rows.forEach((行, 番) => {
    if (行.status !== 'matched' || !鍵(行.match)) return;
    const 行の鍵 = 鍵(行.match);
    if (!群.has(行の鍵)) 群.set(行の鍵, []);
    群.get(行の鍵).push(番);
  });
  const 出 = rows.slice();
  for (const 番たち of 群.values()) {
    if (番たち.length < 2) continue;
    const 素の一致 = 番たち.filter((番) => {
      const 当たり = rows[番].match;
      const 読んだ字 = normalize(rows[番].rawText || '');
      return (
        読んだ字 &&
        (読んだ字 === normalize(当たり.name) || 読んだ字 === normalize(splitName(当たり.name).sei))
      );
    });
    const 残す = 素の一致.length ? 素の一致[0] : 番たち[0];
    for (const 番 of 番たち) {
      if (番 === 残す) continue;
      出[番] = { status: 'ambiguous', options: [rows[番].match], rawText: rows[番].rawText, 重なり: true };
    }
  }
  return 出;
}

/**
 * 名寄せの結果（{ status, match }）から、当たった人の名前を取る。当たっていなければ ''。
 * 名前は match の側にある。改善のための記録（読み取りの 最初）は 11/20 まで 結果.name を見ていて、名前がいつも空だった
 */
function 当たった名前(結果) {
  return (結果 && 結果.match && typeof 結果.match.name === 'string' && 結果.match.name) || '';
}

module.exports = {
  異体字の表,
  splitName,
  stripSpace,
  normalize,
  getLevenshteinDistance,
  matchArcherName,
  名簿で名寄せ,
  重なりを外す,
  当たった名前,
  文字だけ,
};
