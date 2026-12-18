/**
 * 「その1射は誰のものか」の決まり。成績の集計はすべてここを通す。
 *
 * 以前は分析画面の順位・的中率推移のグラフ・矢所の傾向・チャットボットで
 * 判定が4通りに分かれていた。同じ人について順位とグラフと点の数が食い違い、
 * ひとつの射が2人に数えられることもあった。
 *
 * 決まりは「部員IDだけで判定する」。氏名では拾わない。
 * 名簿から選んで立てた射手には必ず部員IDが付くので、通常の記録は
 * すべてこれで数えられる。氏名でしか特定できない射（ゲスト、名簿に無い
 * 名前で入れたもの）は、誰の成績にも入らない。
 *
 * 氏名で拾わない理由は、同姓同名や異体字（渡邊／渡辺）で別人を同一視する
 * 危険があるため。2026-08-28 に本番を数えたところ、○×の入った 49,527 射のうち
 * 部員IDが無いのは 6.01% で、その 99.2% は名簿に居ないゲストだった。
 * 氏名で拾えるのは 24 射（2人ぶん）だけで、外しても的中率は 0.1 ポイントしか
 * 動かない（scripts/audit-name-matching.mjs で数え直せる）。
 *
 * 画面にも Firebase にも触れない純粋な関数なので、そのまま検査できる
 * （test/statsRules.test.js）。
 */
'use strict';

/**
 * 途中交代を踏まえて、その1射を引いた人の部員IDを返す。
 *
 * 交代は archer.substitutionIds に「射の添字（0始まり） → 部員ID」で入る。
 * その射以下でいちばん後ろの交代が効く。交代相手がゲストのときは
 * 部員IDが無いので undefined を返す。
 *
 * @param {object} 射手 その立ちの1人ぶん（archers の要素）
 * @param {number} 射目 0始まりの射の添字
 * @returns {string|undefined}
 */
/** 中身のある入れ物か（交代が 1 つでも入っているか。配列を作らずに見る） */
function 中身があるか(物) {
  if (!物 || typeof 物 !== 'object') return false;
  for (const _ in 物) return true;
  return false;
}

function その射の部員id(射手, 射目) {
  if (!射手) return undefined;
  let id = 射手.memberId;
  const 交代 = 射手.substitutions;
  const 交代のid = 射手.substitutionIds;
  // 交代の無い射手は、そのまま返す（2026-12-04。前は交代の無い人でも 1 射ごとに位置の Set と並べ替えを作り、
  // 分析の期間を「すべて」にすると 1 秒ほど固まっていた。結果は下の道と同じ）
  if (!中身があるか(交代) && !中身があるか(交代のid)) return id == null || id === '' ? undefined : id;
  // 交代の位置は substitutions 側にだけ入っていることがある（相手がゲストのとき）。
  // 位置を取りこぼすと、交代後の射を交代前の人に付けてしまう
  const 位置たち = new Set();
  for (const 元 of [交代, 交代のid]) {
    if (元 && typeof 元 === 'object') for (const 鍵 of Object.keys(元)) 位置たち.add(Number(鍵));
  }
  const 順 = [...位置たち].filter((数) => Number.isFinite(数)).sort((甲, 乙) => 甲 - 乙);
  for (const 位置 of 順) {
    if (位置 > 射目) break;
    id = (交代のid && 交代のid[位置]) || undefined;
  }
  return id == null || id === '' ? undefined : id;
}

/**
 * 途中交代を踏まえて、その1射を引いた人の「表示上の名前」を返す。
 *
 * 部員に結び付けるための判定には使わないこと（同姓同名や異体字で別人を
 * 同一視するため）。射位ごとの成績のように、記録に書かれている名前で
 * 束ねて見せるときだけ使う。
 *
 * @param {object} 射手 archers の要素
 * @param {number} 射目 0始まりの射の添字
 * @returns {string}
 */
function その射の名前(射手, 射目) {
  if (!射手) return '';
  let 名前 = 射手.name || '';
  const 交代 = 射手.substitutions;
  if (交代 && typeof 交代 === 'object') {
    const 順 = Object.keys(交代)
      .map(Number)
      .filter((数) => Number.isFinite(数))
      .sort((甲, 乙) => 甲 - 乙);
    for (const 位置 of 順) {
      if (位置 > 射目) break;
      名前 = 交代[位置] || '';
    }
  }
  return 名前;
}

/**
 * その1射が、その部員のものか。
 *
 * @param {object} 射手 archers の要素
 * @param {number} 射目 0始まりの射の添字
 * @param {string|number} 部員id 調べたい部員の id
 * @returns {boolean}
 */
function その人の射か(射手, 射目, 部員id) {
  if (部員id == null || 部員id === '') return false;
  const id = その射の部員id(射手, 射目);
  return id !== undefined && String(id) === String(部員id);
}

/** ○ か × が入っているか。空欄と、それ以外の文字は数えない */
function 引いた射か(印) {
  return 印 === '○' || 印 === '×';
}

/**
 * その記録を集計に入れるか。
 *
 * includeInStats が入っていない古い記録は「含める」とみなす。
 * 未設定を外すと、この項目が無かった頃の記録が黙って分析から消え、
 * Excel の書き出し（未設定を含める扱い）とも食い違う。
 */
function 集計に入れるか(記録) {
  return !!記録 && 記録.includeInStats !== false;
}

// 立ちは4射で数える。画面の「立ち順別の的中率 (1-4射目)」「立ちの結果分布 (4射単位)」と同じ
const 立ちの射数 = 4;

/**
 * 矢の呼び名。位置の並び順そのままで、1立の4射に対応する。
 *
 * 四つ矢は一手（甲矢・乙矢）が2回なので、正しくは
 * 1本目=甲矢、2本目=乙矢、3本目=甲矢、4本目=乙矢。
 * **甲矢と乙矢は2回ずつ現れるため、4つの位置を区別できない。**
 * 同じ理由で、AIのQ&A（AIChatBot.js）も「初矢（1本目）」
 * 「4本目」と番号で補っている。
 *
 * そこで名前のある両端だけ弓道の言い方にして、中は番号にする
 * （2026-08-31 に本人と決めた）。一度「二の矢・三の矢」と書いたが、
 * これは造語だった。**弓道の用語は類推で埋めないこと。**
 * 表記は AI の用語集に合わせて「留矢」（「留め矢」ではない）。
 */
const 矢の名前 = ['初矢', '2本目', '3本目', '留矢'];

// 一手（2射）の中の呼び名。1本目が甲矢、2本目が乙矢（上の説明のとおり、
// 一手の中でなら区別できる）
const 一手の矢の名前 = ['甲矢', '乙矢'];

/**
 * 中り数から、立ちの結果の呼び名を返す。
 * 結果分布（patterns）の並びと同じ言葉を使う。
 * @param {number} 中り
 * @returns {string}
 */
function 立ちの呼び名(中り) {
  if (中り === 4) return '皆中';
  if (中り === 3) return '三中';
  if (中り === 2) return '羽分';
  if (中り === 1) return '一中';
  return '残念';
}

/**
 * 中り数から、一手（2射）の結果の呼び名を返す。
 * @param {number} 中り
 * @returns {string}
 */
function 一手の呼び名(中り) {
  if (中り === 2) return '皆中';
  if (中り === 1) return '一中';
  return '残念';
}

/**
 * 一手の型（'○×' のような2文字）を、画面が並べやすい形にほどく。
 *
 * 4通りしか無いので、多い順ではなく決まった順（皆中 → 甲矢を抜いた →
 * 乙矢を抜いた → 残念）に並べる。並びが固定だと、見比べるときに目が迷わない。
 * 割合はすべての手の中での割合（4射の型と違い、同じ中り数の中で分ける意味が薄い）。
 * 一度も無い型は出さない。
 *
 * @param {Record<string, number>} 一手の型 成績を数える が返す 一手.型
 * @returns {Array<{型:string, 中り:number, 呼び名:string, 回数:number, 割合:number, 要点:string|null}>}
 */
function 一手の型を並べる(一手の型) {
  const 総数 = Object.values(一手の型 || {}).reduce((計, 一つ) => 計 + (一つ || 0), 0);
  return ['○○', '×○', '○×', '××']
    .filter((鍵) => (一手の型 || {})[鍵] > 0)
    .map((鍵) => {
      const 印たち = 鍵.split('');
      const 中り = 印たち.filter((一つ) => 一つ === '○').length;
      const 抜いた矢 = 印たち.map((印, 番) => (印 === '×' ? 一手の矢の名前[番] : null)).filter(Boolean);
      return {
        型: 鍵,
        中り,
        呼び名: 一手の呼び名(中り),
        回数: 一手の型[鍵],
        割合: 総数 > 0 ? (一手の型[鍵] / 総数) * 100 : 0,
        要点: 中り === 1 ? `${抜いた矢[0]}を抜いた` : null,
      };
    });
}

/**
 * 型（'○○○×' のような4文字）を、画面が並べやすい形にほどく。
 *
 * 多い順に並べる。同数のときは型の文字で並べて、数え直すたびに
 * 順番が入れ替わらないようにする（入れ替わると「増えた」と誤読される）。
 *
 * @param {Record<string, number>} 型 成績を数える が返す 型
 * 要点は「短いほうの側」を選ぶ。三中で「2本目・3本目・留矢が中った」と
 * 言われても読み解けないが、「留矢を抜いた」なら一目で分かる。逆に一中は
 * 「初矢だけ中った」のほうが短い。皆中と残念は型が1通りしかないので要点を出さない。
 *
 * @returns {Array<{型:string, 中り:number, 呼び名:string, 回数:number, 割合:number, 抜いた矢:string[], 中った矢:string[], 要点:string|null}>}
 */
function 型を並べる(型) {
  const 一覧 = Object.keys(型 || {}).map((鍵) => {
    const 印たち = String(鍵).split('');
    const 中り = 印たち.filter((一つ) => 一つ === '○').length;
    const 抜いた矢 = 印たち.map((印, 番) => (印 === '×' ? 矢の名前[番] : null)).filter(Boolean);
    const 中った矢 = 印たち.map((印, 番) => (印 === '○' ? 矢の名前[番] : null)).filter(Boolean);
    return {
      型: 鍵,
      中り,
      呼び名: 立ちの呼び名(中り),
      回数: 型[鍵],
      割合: 0,
      抜いた矢,
      中った矢,
      // 「留矢を抜いた」「初矢だけ中った」。助詞まで含めてここで決める。
      // 画面ごとに組み立てると、同じことを違う言い方で書いてしまう
      要点:
        中り === 4 || 中り === 0
          ? null
          : 中り >= 2
            ? `${抜いた矢.join('・')}を抜いた`
            : `${中った矢.join('・')}だけ中った`,
    };
  });
  // 割合は「同じ中り数の中で」出す。皆中と三中を混ぜて割っても、
  // 「三中のうちどこで抜いたか」という問いの答えにならない
  const 中り数ごとの合計 = {};
  for (const 一つ of 一覧) 中り数ごとの合計[一つ.中り] = (中り数ごとの合計[一つ.中り] || 0) + 一つ.回数;
  for (const 一つ of 一覧) {
    const 母数 = 中り数ごとの合計[一つ.中り] || 0;
    一つ.割合 = 母数 > 0 ? (一つ.回数 / 母数) * 100 : 0;
  }
  return 一覧.sort((甲, 乙) => 乙.中り - 甲.中り || 乙.回数 - 甲.回数 || (甲.型 < 乙.型 ? -1 : 1));
}

/**
 * その行（射手）に、その部員の射が 1 つでも入り得るか。その射の部員id が返し得る id は、
 * memberId か substitutionIds の値だけ（名前だけの交代は id を作らない）なので、どれにも当たらなければ入り得ない
 */
function その人が入り得る行か(射手, 部員id) {
  if (部員id == null || 部員id === '') return false;
  const 字 = String(部員id);
  if (射手.memberId != null && 射手.memberId !== '' && String(射手.memberId) === 字) return true;
  const 交代のid = 射手.substitutionIds;
  if (交代のid && typeof 交代のid === 'object') {
    for (const 鍵 in 交代のid) {
      const 値 = 交代のid[鍵];
      if (値 != null && 値 !== '' && String(値) === 字) return true;
    }
  }
  return false;
}

/**
 * ある部員の成績を、記録の一覧から数える。
 *
 * 分析画面の順位も、詳細の比較相手も、ここを通す。
 * 以前は比較相手だけ「絞り込み後の一覧」から引いていたため、学年や性別で
 * 絞っている最中に相手を選ぶと、立ち順別が全部 0% になっていた。
 * 相手は全員から選べるのに、値は絞り込みの外にある人のぶんが無かった。
 *
 * 返す形は画面がそのまま使えるようにしてある。
 *
 * @param {Array} 記録たち すでに期間・タグで絞ったあとの記録
 * @param {string|number} 部員id
 * @returns {{shots:number, hits:number, rate:number, perShotStats:Array<{shots:number,hits:number}>, patterns:object, 型:Record<string,number>, 一射:{shots:number,hits:number}, 一手:{shots:number,hits:number,型:Record<string,number>}, 端数の射:number}}
 */
function 成績を数える(記録たち, 部員id) {
  let shots = 0;
  let hits = 0;
  const perShotStats = Array.from({ length: 立ちの射数 }, () => ({ shots: 0, hits: 0 }));
  const patterns = { kaichu: 0, sanchu: 0, hake: 0, icchu: 0, zannen: 0 };
  // 中り数だけでなく「どの位置で抜いたか」も数える。'○○○×' のような4文字を鍵にする。
  // patterns と同じ立ちだけを数えるので、足し合わせれば patterns に一致する
  /** @type {Record<string, number>} */
  const 型 = {};
  // 一射・一手のとき。「その立は1本しか引いていない」「一手（2本）だけ引いた」立を、
  // 4射の立ちとは別に数える（一射・一手の試合や、1本・2本だけの立ち）。
  // 立（4 マス）の中で引いた印が 1 つなら一射、2 つなら一手。列（射数）の設定は 4 刻みで
  // 1・2 にできないので、「引いた本数」で見分ける。3 本の立は端数のまま。
  // 一手の型は '○×' のような2文字（1本目が甲矢、2本目が乙矢）
  const 一射 = { shots: 0, hits: 0 };
  /** @type {{shots:number, hits:number, 型:Record<string, number>}} */
  const 一手 = { shots: 0, hits: 0, 型: {} };
  // 4射そろわず、結果分布に数えられなかった射。画面で断り書きを出すのに使う
  let 端数の射 = 0;

  for (const 記録 of Array.isArray(記録たち) ? 記録たち : []) {
    if (!記録 || !Array.isArray(記録.archers)) continue;
    for (const 射手 of 記録.archers) {
      if (!射手 || !Array.isArray(射手.marks)) continue;
      // その人が 1 射も入り得ない行（列の持ち主でも、交代で入った人でもない）は、射ごとに調べずに飛ばす（2026-12-04。
      // 全員ぶん数えると、1 人ごとに全員の全射を調べていた。どの数にも足されない行なので結果は同じ）
      if (!その人が入り得る行か(射手, 部員id)) continue;

      射手.marks.forEach((印, 射目) => {
        if (!引いた射か(印)) return;
        if (!その人の射か(射手, 射目, 部員id)) return;
        shots++;
        if (印 === '○') hits++;
        const 位置 = 射目 % 立ちの射数;
        perShotStats[位置].shots++;
        if (印 === '○') perShotStats[位置].hits++;
      });

      // 立ちの結果分布。4射そろっていて、かつ4射とも同じ人のときだけ数える。
      // 立ちの途中で交代していたら、どちらの皆中・残念にも数えない
      const 立ち数 = Math.floor(射手.marks.length / 立ちの射数);
      for (let 立ち = 0; 立ち < 立ち数; 立ち++) {
        let そろった = true;
        let 中り = 0;
        for (let 番 = 0; 番 < 立ちの射数; 番++) {
          const 射目 = 立ち * 立ちの射数 + 番;
          const 印 = 射手.marks[射目];
          if (!引いた射か(印) || !その人の射か(射手, 射目, 部員id)) {
            そろった = false;
            break;
          }
          if (印 === '○') 中り++;
        }
        if (!そろった) {
          // そろわなかった立ち（途中までしか入れていない・途中で交代した）の、この人の射は
          // 結果分布に入らないので端数として断る。数えないと、型の合計が射数より少ないのに
          // 断り書きが出なかった（8 射の記録で 2 立目を 2 射だけ入れたとき）
          for (let 番 = 0; 番 < 立ちの射数; 番++) {
            const 射目 = 立ち * 立ちの射数 + 番;
            if (引いた射か(射手.marks[射目]) && その人の射か(射手, 射目, 部員id)) 端数の射++;
          }
          continue;
        }
        {
          // そろった立ちだけ、印をそのまま並べて鍵にする
          let 鍵 = '';
          for (let 番 = 0; 番 < 立ちの射数; 番++) 鍵 += 射手.marks[立ち * 立ちの射数 + 番];
          型[鍵] = (型[鍵] || 0) + 1;
        }
        if (中り === 4) patterns.kaichu++;
        else if (中り === 3) patterns.sanchu++;
        else if (中り === 2) patterns.hake++;
        else if (中り === 1) patterns.icchu++;
        else patterns.zannen++;
      }

      // 4射に満たない末尾。分類できないので結果分布には数えないが、
      // 「合わない」と思われないよう画面で断れるように数えておく
      for (let 射目 = 立ち数 * 立ちの射数; 射目 < 射手.marks.length; 射目++) {
        if (!引いた射か(射手.marks[射目])) continue;
        if (!その人の射か(射手, 射目, 部員id)) continue;
        端数の射++;
      }

      // 一射・一手のとき。立（4 マスの区切り）ごとに、その立で引いた本数が 1 か 2 のときだけ（2026-12-19。前は行全体の
      // 本数で見ていて、20 射の記録で立ごとに 2 本だけ引いた人が一手に出なかった）。
      // 交代で入った人の分は、その人の射だけを数える（型は2本とも同じ人のときだけ）
      for (let 始め = 0; 始め < 射手.marks.length; 始め += 立ちの射数) {
        const 引いた射目 = [];
        for (let 射目 = 始め; 射目 < Math.min(始め + 立ちの射数, 射手.marks.length); 射目++) {
          if (引いた射か(射手.marks[射目])) 引いた射目.push(射目);
        }
        if (引いた射目.length !== 1 && 引いた射目.length !== 2) continue;
        const 束 = 引いた射目.length === 1 ? 一射 : 一手;
        const 自分の = 引いた射目.filter((射目) => その人の射か(射手, 射目, 部員id));
        for (const 射目 of 自分の) {
          束.shots++;
          if (射手.marks[射目] === '○') 束.hits++;
        }
        if (引いた射目.length === 2 && 自分の.length === 2) {
          const 鍵 = 射手.marks[引いた射目[0]] + 射手.marks[引いた射目[1]];
          一手.型[鍵] = (一手.型[鍵] || 0) + 1;
        }
      }
    }
  }

  return {
    shots,
    hits,
    rate: shots > 0 ? (hits / shots) * 100 : 0,
    perShotStats,
    patterns,
    型,
    一射,
    一手,
    端数の射,
  };
}

/**
 * 1人ぶんの列を、途中交代で区切って「誰が何射引いたか」に分ける。
 *
 * 明細の書き出しのように、1行が1人でなければ意味を成さない場面で使う。
 * 分けないと、交代後の射も交代前の人の行に入ってしまう。
 * ○ か × が1つも入っていない区間は返さない。
 *
 * @param {object} 射手 archers の要素
 * @returns {Array<{部員id:string|undefined, 名前:string, 的中:number, 射数:number, 開始:number}>}
 */
function 射手を区間に分ける(射手) {
  if (!射手 || !Array.isArray(射手.marks)) return [];
  const 出来 = [];
  let いま = null;
  射手.marks.forEach((印, 射目) => {
    if (!引いた射か(印)) return;
    const id = その射の部員id(射手, 射目);
    const 名前 = その射の名前(射手, 射目);
    // 同じ人が続いているあいだは1つにまとめる
    if (!いま || いま.部員id !== id || いま.名前 !== 名前) {
      いま = { 部員id: id, 名前, 的中: 0, 射数: 0, 開始: 射目 };
      出来.push(いま);
    }
    いま.射数++;
    if (印 === '○') いま.的中++;
  });
  return 出来;
}

module.exports = {
  その射の部員id,
  その射の名前,
  その人の射か,
  引いた射か,
  集計に入れるか,
  成績を数える,
  射手を区間に分ける,
  矢の名前,
  立ちの呼び名,
  型を並べる,
  一手の矢の名前,
  一手の呼び名,
  一手の型を並べる,
};
