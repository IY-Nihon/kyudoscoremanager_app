/**
 * Gemini が返した記録の読み取り（teams）の「マスの中身」を、端末での読み取りに差し替える。
 *
 * ■ なぜ
 * Gemini は名前と並びは読めるが、○に引かれた線の向き（○＼ と ○／）を読めない
 *（実測で25%）。端末の読み取りは本物の板で 97〜98%、紙で 100%。名前は Gemini、マスは端末。
 *
 * ■ 板（1マス2射）と紙（1マス1射）
 *   cellStyle が全部 '2射' なら板、全部 '1射' なら紙として読む。混ざっていたら Gemini のまま。
 *   紙は 1立4射のかたまりが縦に積まれた表（立数 = 射数÷4）。
 *
 * ■ 写真が2枚以上のとき
 *   Gemini は写真をまとめて1つの teams にする。どの板がどの写真かは返らないので、
 *   写真の順に teams を前から割り当てる（指示文で「1枚目の続きが2枚目」と決めている）。
 *   写真ごとに、板を1枚・2枚…と増やしながら読んでみて、列の数が合った割り当てを取る。
 *   最後の写真は残りの板を全部受け持つ。合う割り当てが無ければ Gemini のまま。
 *
 * ■ 差し替えない場合（Gemini のまま）
 *   ・板ごとの列の数が、Gemini の行の数と合わない
 *   ・格子が立たない、表が見つからない、その他の失敗
 * どれも黙って Gemini のまま進む。返り値の 読み取り元 で分かる。
 * 列の数が合わなかったときは 列の見当たち（板ごとに端末が数えた射手の列の数）も返す。
 * 呼ぶ側はそれを添えて Gemini にもう一度だけ読ませられる（OCRRecordModal）。
 *
 * ■ 板の数を Gemini が違えたとき（行を組み直す）
 *   写真1枚に板2枚なのに、右の板を「2人・1人・1人」の3つに割って 4 teams で返すことがある
 *  （2026-09-13 の板 B で本番に出た。区切りと計が余計に入り、○×も Gemini のまま＝2射違った）。
 *   行の総数が端末の見当（板ごとの人数）の合計と同じなら、行を前から見当の人数ずつ板に
 *   組み直して、もう一度だけ端末で読む。読めたら組み直した teams を返す（読み取り元 '端末'）。
 *   Gemini は板ごとに前から順に行を返すので、組み直しで並びは崩れない。
 *
 * ■ 板の順を Gemini が逆に返したとき（中身で突き合わせる）
 *   指示文では teams を「写真の左の板から」並べさせているが、守らないことがある（2026-10-09、
 *   団体A の板 1 枚＝4 人ずつ 2 つの区画で、右の区画を先に返した。端末は左から読むので、右の 4 人の
 *   名前に左の 4 人の ○× が付き、8 人とも別人の記録になった。○×は 160 射すべて正しく読めていた）。
 *   写真 1 枚に板が 2 つ以上なら、Gemini 自身が読んだ cells と端末の読みを、そのままの順と逆の順で
 *   突き合わせ、はっきり合うほうを取る（板の並びを確かめる）。Gemini の線の向きは当てにならないので、
 *   マスごとの的中数（◎=2・丸に線=1・×=0）で比べる。teams の順（記録表の順）は変えない。
 */
import {
  板の印を読む,
  紙の印を読む,
  紙の表たちの印を読む,
  大前から並べる,
  ノートの印を読む,
  ノートの向き,
  ノートらしいか,
} from './yomu.js';

/**
 * @param {object[]} teams Gemini の返した teams（rows[].cells を持つ）
 * @param {{base64:string}[]} images
 * @param {{向き:string, 道具:{画を読む:Function, 回す:Function}, 重み:object, 紙の重み?:object, 薄い重み?:Uint8Array, 箱たち?:number[][]}} 設定
 *   重み … 板の網（omomi-tatami.json）、紙の重み … 紙の網（kami-tatami.json）、
 *   薄い重み … 写真で学習済みの網（omomi-mobilenet.bin の中身。無ければ畳み込みの網だけ）
 *   箱たち … 板ごとの○×の範囲（Gemini の box_2d）。写真1枚のときだけ。あれば格子は箱の等分で立てる
 *   行数 … 1列のマスの数の指定。無ければ Gemini の cells の数から決める（箱で読むときは
 *          Gemini が段を数え違えるので、帯の数×帯の中の印の数を渡す）
 *   行数（板）と立数（紙）は Gemini の cells の数から決める。設定の射数には縛らない
 *  （射数は写真に合わせる決まり。8射の設定で20射の板を撮ることがある）
 * @returns {Promise<{teams:object[], 読み取り元:'端末'|'AI', 訳?:string}>}
 */
export async function マスを端末で差し替える(teams, images, 設定) {
  const そのまま = (訳) => ({ teams, 読み取り元: 'AI', 訳 });
  if (!Array.isArray(teams) || !teams.length) return そのまま('板が無い');
  if (!Array.isArray(images) || !images.length) return そのまま('写真が無い');
  // 手書きのノートは「1射」で返り、斜線で塗った ○ を ◎ と書くことがある（10/11）。板として読めなかったときに
  // ノートとして読み直すため、直す前の teams を取っておく
  const 一射の答え = teams.every((t) => t && t.cellStyle === '1射') ? teams : null;
  // 板（1マス2射）にしか無い印（◎・丸に線）が cells にあるのに「1射」（紙）と言ってきた板は、板として読む。
  // 10/4 の乙校の白板で、Gemini が 1射 と答え、紙の読み方で読めずに Gemini の○×のまま（160 射中 26 射）になった
  // 写真 1 枚なら、どれかの組に板の印があれば全部の組を板にする（片方の組にだけ ◎ があり「板と紙が混ざっている」で
  // 端末が読まなかった。10/11 の白板 2 枚の写真）
  // ○× を書かせない「形」の答え（cells が空）では印が無いので、帯の中の印が 2（1 マスに 2 射の板）と答えたことを
  // 板の手がかりにする。紙は 1、ノートは 4 と答える（10/15：10/4 の乙校の白板を「1射」と答え、紙として読んで崩れた）
  const 印が無い = (t) => (t.rows || []).every((r) => (r.cells || []).every((c) => !String(c || '').trim()));
  const 板の印 = (t) =>
    t &&
    ((t.rows || []).some((r) => (r.cells || []).some((c) => /◎|[○◯〇].*[\\/／＼]/.test(String(c || '')))) ||
      (印が無い(t) && Number(t.marks_per_band) === 2));
  const どれかが板 = images.length === 1 && teams.some(板の印);
  // 1 射ずつ並べた答え（2 射の印が 2 割未満で、マスが 12 以上の偶数）は、2 つずつ 1 マスにまとめて板の答えにする
  //（9/27 の乙校の板：20 マスの ○× の中に「/」が混ざり、そのまま板にすると 20 段で読んで崩れた）
  const 一射ずつ = (t) => {
    const マス = (t.rows || []).flatMap((r) => r.cells || []).filter((c) => String(c || '').trim());
    const 二射 = マス.filter((c) => /◎|[○◯〇].*[\\/／＼]/.test(String(c))).length;
    const 数 = マスの数(t.rows || []);
    return 数 >= 12 && 数 % 2 === 0 && マス.length > 0 && 二射 < マス.length * 0.2;
  };
  teams = teams.map((t) => {
    if (!(t && t.cellStyle === '1射' && (板の印(t) || どれかが板))) return t;
    if (一射ずつ(t)) {
      const 直した = 一射を板の答えに([t]);
      if (直した) return 直した[0];
    }
    return { ...t, cellStyle: '2射' };
  });
  // 同じ板に同じ名前の行が 2 つあれば、後のほうは Gemini の読み違え（10/11 の白板 2 枚の写真で「今井」を 2 回返し、
  // 右の板が 9 人になって列がずれた）。写真 1 枚の板だけ。紙・ノートは同じ人が 2 回書かれることがあるので触らない
  if (images.length === 1 && teams.every((t) => t && t.cellStyle !== '1射')) {
    teams = teams.map((t) => {
      if (!t || !Array.isArray(t.rows)) return t;
      const 見た = new Set();
      const rows = t.rows.filter((r) => {
        const 名 = String((r && r.name) || '').trim();
        if (!名) return true;
        if (見た.has(名)) return false;
        見た.add(名);
        return true;
      });
      return rows.length === t.rows.length ? t : { ...t, rows };
    });
    // 名前の無い行を足して 1 人多く返すこともある（同じ写真で「9 人と 8 人」の 9 人目が無名）。ほかの板がみな同じ人数で、
    // 無名の行を外すとその人数になる板だけ外す
    if (teams.length >= 2) {
      const 無名 = (r) => !String((r && r.name) || '').trim();
      teams = teams.map((t, i) => {
        if (!t || !Array.isArray(t.rows)) return t;
        const ほか = teams
          .filter((_, ii) => ii !== i)
          .map((u) => (u && Array.isArray(u.rows) ? u.rows.length : 0));
        const 名あり = t.rows.filter((r) => !無名(r));
        const そろう = ほか.every((n) => n === ほか[0]) && 名あり.length === ほか[0];
        return そろう && 名あり.length < t.rows.length ? { ...t, rows: 名あり } : t;
      });
    }
  }
  const 人数たち = teams.map((t) => (Array.isArray(t && t.rows) ? t.rows.length : 0));
  if (人数たち.some((n) => n < 1)) return そのまま('行が無い板がある');
  const 紙 = teams.every((t) => t && t.cellStyle === '1射');
  const 板 = teams.every((t) => !t || t.cellStyle !== '1射');
  if (!紙 && !板) return そのまま('板と紙が混ざっている');
  // ◎ で板に回したもののうち、帯の中の印が 1〜2 個と答えたもの（白板）はノートとして読まない（ノートは 4 か 0 と返る）。
  // AI が板（2射）と答えたノートもある（114943071）。そのときは端末の読みがはっきりノートらしいときだけ採る（厳しく）
  const 一射でノート =
    !!一射の答え && (紙 || 一射の答え.every((t) => ![1, 2].includes(Number(t.marks_per_band))));
  // 紙の記録用紙は、表ごとに右の列が大前（scripts/ocr-cells/kami.mjs の決まり）。「左右から」（板 2 枚が外向き）は
  // 紙には無いので「右から」で読む。男子の用紙は 後立・前立 の 2 つの表が 1 枚にあり、左右からだと左の表が逆さになる
  if (紙 && 設定.向き === '左右から') 設定 = { ...設定, 向き: '右から' };

  // 板の数を Gemini が違えたとき（右の板を 2人・1人・1人 に割るなど）は、行を板に組み直して読む。
  // 「板が2つ」と選んでいるのに 2 より多ければ、Gemini の板のまま読む前に 2 枚として試す。
  // 割られた板のまま読んでも、端末の格子は「頼まれた板の数」に写真を割るので列は合ってしまい、
  // 余計な区切りと計が入った記録表になる（2026-09-13 の板 B で本番に出た）
  const 組み直せる = 板 && images.length === 1;
  const 板の数 = 設定.向き === '左右から' ? 2 : null;
  const 組み直して読む = async (見当たち) => {
    for (const 見当 of 見当たち) {
      const 組み直し = 行を組み直す(teams, 見当);
      if (!組み直し) continue;
      let 二度目;
      try {
        二度目 = await 板を読む(組み直し, images, 設定);
      } catch {
        二度目 = null;
      }
      if (Array.isArray(二度目)) {
        // 組み直した板も、Gemini の順が写真の左からかを確かめる（右の板を先に返した回で、組み直したあと左右が入れ替わった）
        const 並び = 組み直し.length >= 2 ? 板の並びを確かめる(組み直し, 二度目, 設定) : null;
        return {
          teams: 差し替えた(組み直し, 二度目, 設定, 紙, 並び && 並び.板の番),
          読み取り元: '端末',
          組み直した: 見当,
        };
      }
    }
    return null;
  };
  if (組み直せる && 板の数 && teams.length !== 板の数) {
    const 先に = await 組み直して読む(組み直しの候補(teams, 板の数, null));
    if (先に) return 先に;
  }

  // 帯の答え（帯の数×帯の中のマスの数）から出した段の数。帯の中のマスの数（marks_per_band）は Gemini が言い違えることがある
  //（12/11 の速い AI：9/27 の乙校の右の板で、10 段・帯 5 なのに帯の中を 1 と答えた）。cells の数 c が帯の数で割り切れて、
  // 1 つの帯が 1〜2 マスになるなら、言い違いとみて c を返す。割り切れない板（9/6：cells 8・帯 5×2）は掛け算のまま
  const 帯の段の答え = (t, c) => {
    const 帯の数 = Number(t && t.bands);
    const 段 = 帯の数 * Number(t && t.marks_per_band) || 0;
    if (段 === c || !(帯の数 >= 1) || c % 帯の数 !== 0) return 段;
    return [1, 2].includes(c / 帯の数) ? c : 段;
  };
  // Gemini の段の数の答え 2 つ（cells の数と 帯の答え）がそろっているのに、端末が別の段で読んだときは、
  // 人の割り振りが違うのかもしれない。Gemini の段のまま組み直して読めれば、そちらを採る（9/27 の乙校の右の板：
  // 4 人ずつの板 2 枚を 8 人 1 組で返し、1 枚として読むと高さのずれた 2 枚に 10 段が当たらず、11・12 段が通ってしまった）
  // 緩く … 帯の答えが無いときは cells の数だけで決める（「1射」と答えた白板の読み直しで使う）
  const 答えの段の = (組, 緩く) => {
    const 行たち = 組.flatMap((t) => (t && Array.isArray(t.rows) ? t.rows : []));
    const c = マスの数(行たち);
    const 帯 = 組.map((t) => 帯の段の答え(t, c));
    if (c < 2) return 0;
    if (帯.every((n) => n === c)) return c;
    return 緩く && 帯.every((n) => n === 0) ? c : 0;
  };
  const 元の組 = teams;
  const 段を確かめる = async (読み, teams = 元の組, 緩く = false) => {
    const 答えの段 = 答えの段の(teams, 緩く);
    if (images.length !== 1 || !答えの段 || 設定.行数 || !Array.isArray(読み) || !読み.length) return null;
    const 段 = 読み[0] && Array.isArray(読み[0].列たち) && 読み[0].列たち[0] ? 読み[0].列たち[0].length : 0;
    if (!段 || 段 === 答えの段) return null;
    // 3 つ以上に割って返したときは、端末に段を探させても試す（Gemini の段の答えごと違っていることがある）
    const 段たち = teams.length > 2 ? [答えの段, undefined] : [答えの段];
    for (const 試す段 of 段たち)
      for (const 見当 of 組み直しの候補(teams, 板の数, null)) {
        const 組み直し = 行を組み直す(teams, 見当);
        if (!組み直し) continue;
        let 二度目;
        try {
          二度目 = await 板を読む(組み直し, images, { ...設定, 行数: 試す段 });
        } catch {
          二度目 = null;
        }
        if (Array.isArray(二度目)) {
          const 並び = 組み直し.length >= 2 ? 板の並びを確かめる(組み直し, 二度目, 設定) : null;
          return {
            teams: 差し替えた(組み直し, 二度目, 設定, false, 並び && 並び.板の番),
            読み取り元: '端末',
            組み直した: 見当,
          };
        }
      }
    return null;
  };

  // 段も人の割り振りも違う答え（12/17。9/13 の板：4 人ずつの 2 組を 8 人 1 組・段は 10 なのに 5 と答え、5 段で読めて半分落ちた）。
  // 帯の 2 倍の段で組み直して読み、格子に乗った丸が 1 割より多ければそちらを採る
  const 帯の二倍で組み直す = async (読み) => {
    const 二倍 = 帯の二倍(teams);
    if (images.length !== 1 || 設定.行数 || !Array.isArray(読み) || !読み[0]?.列たち?.[0]) return null;
    if (二倍 <= 読み[0].列たち[0].length) return null;
    for (const 見当 of 組み直しの候補(teams, 板の数, null)) {
      const 組み直し = 行を組み直す(teams, 見当);
      if (!組み直し) continue;
      let 別;
      try {
        別 = await 板を読む(組み直し, images, { ...設定, 行数: 二倍 });
      } catch {
        別 = null;
      }
      if (Array.isArray(別) && 乗った丸(別) > 乗った丸(読み) * 1.1) {
        const 並び = 組み直し.length >= 2 ? 板の並びを確かめる(組み直し, 別, 設定) : null;
        return { teams: 差し替えた(組み直し, 別, 設定, false, 並び && 並び.板の番), 読み取り元: '端末', 組み直した: 見当 };
      }
    }
    return null;
  };

  // 「1射」と答えた写真は、先にノートとして厳しく読む（端末の読みがはっきりノートらしいときだけ採る）。
  // ノートを最後に回すと、板として読む重い処理（段の数を探して MobileNet で何度も読む）をやり終えてからノートに
  // たどり着き、Pixel 8a で数分かかった（2026-10-13 の本番：PC でも 54 秒のうち 50 秒が板の読み）。
  // 厳しく読むので、「1射」と答えた白板（9/27 の乙校・10/4 の途中の板）はここで採らず、今までどおり板として読む
  // 斜線の ○ を ◎ と書かれて板に回した答え（紙 でなくなる）も、帯の中の印が 4 ならここで試す（10/13 夜の本番のノート）
  if (一射でノート && 設定.ノートの重み && images.length === 1) {
    let 先のノート = null;
    try {
      先のノート = await ノートで読む(一射の答え, images, 設定, true);
    } catch {
      // ノートとして読めなければ、下の板・紙の順に回す
    }
    if (先のノート && 先のノート.teams) return { teams: 先のノート.teams, 読み取り元: '端末', ノート: true };
    if (Array.isArray(先のノート))
      return { teams: 差し替えた(一射の答え, 先のノート, 設定, true), 読み取り元: '端末', ノート: true };
  }

  let 読んだ;
  try {
    読んだ = 紙 ? await 紙を読む(teams, images, 設定) : await 板を読む(teams, images, 設定);
  } catch (e) {
    読んだ = '読めなかった: ' + String((e && e.message) || e);
  }
  // 読めなかったときは、板として読み直す・組み直す・ノートとして読む の順に試す。ノートを先に試すと、板の写真を
  // ノートとして読んで崩れた（9/27 の乙校の板・10/4 の途中の板。Gemini が「1射」と答えた回）
  const 読めなかった = typeof 読んだ === 'string' || !!(読んだ && 読んだ.訳);
  if (読めなかった) {
    // 白板を「1射」（紙）と答えることもある（10/12：10 マス・帯の中の印 10 と答えた）。紙として読めなければ板として読む
    if (紙 && images.length === 1) {
      // 「1射」の答えは 1 マス 1 射で数えているので、板（1 マス 2 射）の段は半分（9/27 の乙校の板：cells 20・帯 2×10 と
      // 答え、20 段で読んで崩れた）。半分にした答えで先に読み、読めなければ元の答えのまま
      // 「1射」の cells が、射の数のこともマスの数のこともある（同じ板で 20 と 10）。両方を板として読み、段が答えと
      // 合ったほうを採る。合わなければ答えの段のまま組み直し、それでも合わなければ最初に読めたもの
      const 半分 = 一射を板の答えに(teams);
      let 予備 = null;
      for (const 組 of 半分 ? [半分, teams] : [teams]) {
        let 板で;
        try {
          板で = await 板を読む(組, images, 設定);
        } catch {
          板で = null;
        }
        const 答え = 答えの段の(組, true);
        const 段 = Array.isArray(板で) && 板で[0] && 板で[0].列たち[0] ? 板で[0].列たち[0].length : 0;
        // 板が 2 枚なら、ほかの道と同じく左右の並びを確かめる。確かめないと、Gemini が右の板を先に
        // 答えたとき、左右の板の○×が丸ごと入れ替わる（2026-10-15、Gemini の見直し）
        const 並び = 段 && 組.length >= 2 ? 板の並びを確かめる(組, 板で, 設定) : null;
        const 板の番 = 並び && 並び.板の番;
        if (段 && 段 === 答え)
          return { teams: 差し替えた(組, 板で, 設定, false, 板の番), 読み取り元: '端末' };
        const 組み直して = await 段を確かめる(Array.isArray(板で) ? 板で : [{ 列たち: [[0]] }], 組, true);
        if (組み直して) return 組み直して;
        if (段 && !予備) 予備 = { teams: 差し替えた(組, 板で, 設定, false, 板の番), 読み取り元: '端末' };
      }
      if (予備) return 予備;
    }
    // 板として読めなかったとき。端末の見当（板ごとの人数）が行の総数と合えば、それで組み直して読み直す
    if (!紙 && 読んだ && 読んだ.訳 && 組み直せる) {
      const 後で = await 組み直して読む(組み直しの候補(teams, 板の数, 読んだ.列の見当たち));
      if (後で) return 後で;
      // 1 つの板だけ端末の列が 1 本少ない（端末の見当が無ければ、1 つの板だけほかの板より 1 人多い）ときは、その板の
      // 落の端の行（Gemini は大前から並べるので最後の行）が、計の列を人と読んだもの（10/11：8 人の板に「久保」を
      // 9 人目として返した）。外して読めれば採る
      const 見当 = 読んだ.列の見当たち;
      const 人数 = teams.map((t) => t.rows.length);
      const ほかより多い = (i) => 人数.every((n, k) => k === i || n === 人数[i] - 1);
      const 違う板 =
        Array.isArray(見当) && 見当.length === teams.length
          ? 見当.map((n, i) => n - 人数[i])
          : teams.length >= 2 && 人数.filter((_, i) => ほかより多い(i)).length === 1
            ? 人数.map((_, i) => (ほかより多い(i) ? -1 : 0))
            : null;
      if (違う板 && 違う板.filter((d) => d === -1).length === 1 && 違う板.every((d) => d === 0 || d === -1)) {
        const i = 違う板.indexOf(-1);
        const 外した = teams.map((t, k) => (k === i ? { ...t, rows: t.rows.slice(0, -1) } : t));
        let 三度目;
        try {
          三度目 = await 板を読む(外した, images, 設定);
        } catch {
          三度目 = null;
        }
        if (Array.isArray(三度目)) {
          const 並び = 外した.length >= 2 ? 板の並びを確かめる(外した, 三度目, 設定) : null;
          return { teams: 差し替えた(外した, 三度目, 設定, 紙, 並び && 並び.板の番), 読み取り元: '端末' };
        }
      }
      // 名札の無い列を Gemini が落としたとき（9/13 の板：8 人を 7 人で返した）。行の横の位置（x）で、人の間の 2 倍ほど
      // 空いたところが 1 つだけなら、そこに名前の無い行を足して読む（名前は記録表で足してもらう）
      const 足した = 抜けた人を足す(teams);
      if (足した) {
        // 段が Gemini の cells の数と合った読みを先に採る（合わなければ最初に読めたもの）
        const 答え = マスの数(足した.flatMap((t) => t.rows));
        let 予備 = null;
        for (const 見当 of [null, ...組み直しの候補(足した, 板の数, null)]) {
          const 組 = 見当 ? 行を組み直す(足した, 見当) : 足した;
          if (!組) continue;
          let 四度目;
          try {
            四度目 = await 板を読む(組, images, 設定);
          } catch {
            四度目 = null;
          }
          if (Array.isArray(四度目)) {
            const 並び = 組.length >= 2 ? 板の並びを確かめる(組, 四度目, 設定) : null;
            const 出 = {
              teams: 差し替えた(組, 四度目, 設定, 紙, 並び && 並び.板の番),
              読み取り元: '端末',
              足した人: 1,
            };
            const 段 = 四度目[0] && 四度目[0].列たち[0] ? 四度目[0].列たち[0].length : 0;
            if (段 === 答え) return 出;
            if (!予備) 予備 = 出;
          }
        }
        if (予備) return 予備;
      }
    }
    // 紙の記録用紙（◎ で板に回したものは板）としても板としても読めなければ、手書きのノート（1 人 1 列・4 射ずつの
    // かたまり）として読んでみる（2026-10-11）
    let ノートの訳 = '';
    let ノートの見当 = null;
    if (設定.ノートの重み && images.length === 1) {
      let ノート;
      try {
        ノート = await ノートで読む(一射でノート ? 一射の答え : teams, images, 設定, !一射でノート);
      } catch (e) {
        ノート = { 訳: 'ノートとして読めなかった: ' + String((e && e.message) || e) };
      }
      if (ノート && ノート.teams) return { teams: ノート.teams, 読み取り元: '端末', ノート: true };
      if (Array.isArray(ノート))
        return {
          teams: 差し替えた(一射でノート ? 一射の答え : teams, ノート, 設定, true),
          読み取り元: '端末',
          ノート: true,
        };
      ノートの訳 = (ノート && ノート.訳) || '';
      ノートの見当 = (ノート && ノート.列の見当たち) || null;
    }
    if (typeof 読んだ === 'string')
      return {
        teams,
        読み取り元: 'AI',
        訳: 読んだ + (ノートの訳 ? '。' + ノートの訳 : ''),
        列の見当たち: ノートの見当,
      };
    return { teams, 読み取り元: 'AI', 訳: 読んだ.訳, 列の見当たち: 読んだ.列の見当たち };
  }
  if (!紙) {
    const 組み直して = (await 段を確かめる(読んだ)) || (await 帯の二倍で組み直す(読んだ));
    if (組み直して) return 組み直して;
  }
  // 写真 1 枚に板（紙なら表）が 2 つ以上なら、Gemini の板の順が写真の左からになっているかを中身で確かめる。
  // 男子の記録用紙は、Gemini が前立（右の表）を先に返した（10/1 の写真）
  const 並び = images.length === 1 && teams.length >= 2 ? 板の並びを確かめる(teams, 読んだ, 設定) : null;
  const 逆にした = !!(並び && 並び.板の番.some((b, i) => b !== i));
  return {
    teams: 差し替えた(teams, 読んだ, 設定, 紙, 並び && 並び.板の番),
    読み取り元: '端末',
    ...(逆にした ? { 板の順を直した: true } : {}),
  };
}

/** 大前がどちらの端か。板ごとに Gemini が読んだ札（omae）を優先し、無ければ使う人の選んだ向き */
function 板の向き(t, 設定) {
  // 使う人の選んだ向きと板の札が食い違うと（相手校の板に「大前」の字があるのに「板が2つ（外側が大前）」を
  // 選んだ）、Gemini は札のとおり大前から並べ、端末は選んだ向きで並べて、○×が逆さに付いた
  return t && (t.omae === '右' || t.omae === '左') ? (t.omae === '右' ? '右から' : '左から') : 設定.向き;
}

/**
 * Gemini が名札の無い列を落としたとき、行の横の位置（x：0〜1000）で抜けたところを探し、名前の無い行を 1 つ足す。
 * 人の間（隣どうしの x の差の真ん中）の 1.45〜2.5 倍の隙間（同じ板で 1.55 倍と 1.78 倍）が、全部の組でちょうど 1 つのときだけ。無ければ null
 */
function 抜けた人を足す(teams) {
  const 隙間たち = [];
  for (let i = 0; i < teams.length; i++) {
    const rows = (teams[i] && teams[i].rows) || [];
    const xs = rows.map((r) => Number(r && r.x));
    if (rows.length < 3 || !xs.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000)) return null;
    const 間 = xs.slice(1).map((x, k) => Math.abs(x - xs[k]));
    const ふつう = 間.slice().sort((a, z) => a - z)[Math.floor(間.length / 2)];
    if (!(ふつう > 0)) return null;
    間.forEach((d, k) => {
      if (d >= ふつう * 1.45 && d <= ふつう * 2.5) 隙間たち.push({ i, k, x: (xs[k] + xs[k + 1]) / 2 });
    });
  }
  if (隙間たち.length !== 1) return null;
  const { i, k, x } = 隙間たち[0];
  return teams.map((t, n) => {
    if (n !== i) return t;
    const rows = t.rows.slice();
    const 長さ = Array.isArray(rows[k].cells) ? rows[k].cells.length : 0;
    rows.splice(k + 1, 0, { name: '', x: Math.round(x), cells: Array.from({ length: 長さ }, () => '') });
    return { ...t, rows };
  });
}

/**
 * 「1射」（1 マス 1 射）と答えた組を、板（1 マス 2 射）の答えに直す。cells は 2 つずつ 1 マスに（的中の数だけ合わせる：
 * ○○=◎・○ 1 つ=○＼・××=×）、帯の中の印は半分。cells が奇数か 4 より少ない組があれば null
 */
function 一射を板の答えに(teams) {
  const 直せる = teams.every(
    (t) =>
      t &&
      Array.isArray(t.rows) &&
      t.rows.every((r) => Array.isArray(r.cells) && r.cells.length >= 4 && r.cells.length % 2 === 0)
  );
  if (!直せる) return null;
  const 当たり = (c) => /[○◯〇]/.test(String(c || '')) && !/[\\/／＼]/.test(String(c || ''));
  return teams.map((t) => ({
    ...t,
    cellStyle: '2射',
    marks_per_band: Number(t.marks_per_band) >= 2 ? Number(t.marks_per_band) / 2 : t.marks_per_band,
    rows: t.rows.map((r) => {
      const cells = [];
      for (let i = 0; i < r.cells.length; i += 2) {
        const 数 = (当たり(r.cells[i]) ? 1 : 0) + (当たり(r.cells[i + 1]) ? 1 : 0);
        const 空 = !String(r.cells[i] || '').trim() && !String(r.cells[i + 1] || '').trim();
        cells.push(空 ? '' : 数 === 2 ? '◎' : 数 === 1 ? '○\\' : '×');
      }
      return { ...r, cells };
    }),
  }));
}

/** マスの記号 → 的中の数（◎=2・丸に線=1・×=0）。Gemini の線の向きは当てにならないので数だけで比べる */
function マスの的中(記号) {
  const s = String(記号 == null ? '' : 記号).trim();
  if (!s) return null;
  if (s === '◎') return 2;
  if (/^[×XxＸ✕✖]$/.test(s)) return 0;
  if (/^[○◯〇]$/.test(s)) return 1;
  // 線だけ（／・＼）は、端末では「1 本目を外し、2 本目はまだ」、Gemini は丸を落とした「丸に線」のことがあり、
  // 意味がそろわないので比べない
  if (/^[\\/／＼]$/.test(s)) return null;
  // 丸に線（○＼・○／）は 1 本の当たり
  if (/[\\/／＼]/.test(s)) return 1;
  return null;
}

/**
 * 板の並びを確かめる。teams の i 番目に、端末の何番目の板（左から）を当てるか（板の番）を返す。
 * そのままの順（i→i）と逆の順（i→n-1-i）で、Gemini の cells と端末の読みのマスごとの的中数の一致を数え、
 * 逆の順が「比べたマスの 2 割以上」多く合うときだけ逆にする。人数の並びが違う板どうしは入れ替えない
 * （入れ替えるなら読み直しが要る。呼ぶ側が読み直してから渡す）。
 * @param {object[]} teams Gemini の teams
 * @param {{列たち:string[][]}[]} 読んだ 端末が左の板から読んだもの
 * @returns {{板の番:number[], 合ったマス:number[], 比べたマス:number}}
 */
export function 板の並びを確かめる(teams, 読んだ, 設定) {
  const n = teams.length;
  const そのまま = teams.map((_, i) => i);
  const 逆 = teams.map((_, i) => n - 1 - i);
  const 数える = (板の番) => {
    let 合 = 0;
    let 比べた = 0;
    teams.forEach((t, i) => {
      const 板 = 読んだ[板の番[i]];
      if (!板 || !Array.isArray(板.列たち) || 板.列たち.length !== (t.rows || []).length) return;
      const 列たち = 大前から並べる(板.列たち, 板の向き(t, 設定), 板の番[i], n);
      t.rows.forEach((r, j) => {
        const 端末の列 = 列たち[j] || [];
        (Array.isArray(r.cells) ? r.cells : []).forEach((記号, k) => {
          const g = マスの的中(記号);
          const d = マスの的中(端末の列[k]);
          if (g == null && d == null) return;
          比べた++;
          if (g === d) 合++;
        });
      });
    });
    return { 合, 比べた };
  };
  const 今 = 数える(そのまま);
  if (n < 2) return { 板の番: そのまま, 合ったマス: [今.合], 比べたマス: 今.比べた };
  const 人数が合う = teams.every((t, i) => (t.rows || []).length === (teams[n - 1 - i].rows || []).length);
  if (!人数が合う) return { 板の番: そのまま, 合ったマス: [今.合], 比べたマス: 今.比べた };
  // 行に横の位置（x：左端 0〜右端 1000）があれば、それで決める。組の x の範囲が重ならず、右から左へ並んでいれば逆。
  // 中身（AI の○×）で比べると、白板の ◎・丸に線を AI が読み違えて差がはっきりせず、右の板を先に返した回で
  // 板と組が入れ替わった（10/12 の白板 2 枚の写真）
  const 範囲たち = teams.map((t) => (t.rows || []).map((r) => Number(r && r.x)));
  if (範囲たち.every((xs) => xs.length && xs.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000))) {
    const 右から左 = 範囲たち.every((xs, i) => i === 0 || Math.max(...xs) < Math.min(...範囲たち[i - 1]));
    if (右から左) return { 板の番: 逆, 合ったマス: [今.合], 比べたマス: 今.比べた };
    const 左から右 = 範囲たち.every((xs, i) => i === 0 || Math.min(...xs) > Math.max(...範囲たち[i - 1]));
    if (左から右) return { 板の番: そのまま, 合ったマス: [今.合], 比べたマス: 今.比べた };
  }
  const 返し = 数える(逆);
  const はっきり = 返し.合 - 今.合 >= Math.max(4, 0.2 * Math.max(今.比べた, 返し.比べた));
  return {
    板の番: はっきり ? 逆 : そのまま,
    合ったマス: [今.合, 返し.合],
    比べたマス: Math.max(今.比べた, 返し.比べた),
  };
}

/** 端末で読んだ列を teams の rows へ入れる。板の番 … teams の i 番目に当てる端末の板（無ければ i） */
function 差し替えた(teams, 読んだ, 設定, 紙, 板の番) {
  return teams.map((t, i) => {
    const b = Array.isArray(板の番) ? 板の番[i] : i;
    const 向き = 板の向き(t, 設定);
    const 列たち = 大前から並べる(読んだ[b].列たち, 向き, b, teams.length);
    const 確たち = 大前から並べる(読んだ[b].確からしさ, 向き, b, teams.length);
    return {
      ...t,
      cellStyle: 紙 ? '1射' : '2射',
      // 確からしさ は cells と同じ並び。確認画面で迷ったマスに色を付けるのに使う
      rows: t.rows.map((r, j) => {
        const 列 = 列たち[j].slice();
        const 確 = Array.isArray(確たち[j]) ? 確たち[j].slice() : [];
        // 板は下から書くので、書いていない段は上に固まる。書いた段より下に空のマスがあれば、途中終了ではなく
        // 照り返しなどで端末が印を拾えなかったマス（10/11 の白板で 11 マス）。Gemini の読みがあれば入れ、どちらでも
        // 迷いの色を付けて確かめてもらう
        // いちばん上の段でも、同じ板のほかの人の半分以上が書いてある段の空は、迷いにする（途中でやめた人かもしれないので
        // 中身は入れない。途中終了は空のまま）
        if (!紙) {
          const 空 = (c) => !String(c == null ? '' : c).trim();
          const 最初 = 列.findIndex((c) => !空(c));
          const AIのマス = Array.isArray(r.cells) && r.cells.length === 列.length ? r.cells : null;
          const ほかの列 = 列たち.filter((_, jj) => jj !== j);
          for (let k = 0; k < 列.length; k++) {
            if (!空(列[k])) continue;
            const 書いた人 = ほかの列.filter((c) => c && !空(c[k])).length;
            const 埋まった段 = ほかの列.length > 0 && 書いた人 >= ほかの列.length * 0.5;
            const 間の空 = 最初 >= 0 && k > 最初;
            if (!間の空 && !埋まった段) continue;
            if (間の空 && AIのマス && !空(AIのマス[k])) 列[k] = String(AIのマス[k]).trim();
            確[k] = 0.3;
          }
        }
        return { ...r, cells: 列, 確からしさ: 確, marks: undefined };
      }),
    };
  });
}

/**
 * 行を板に組み直す割り方の候補（板ごとの人数）。合いそうな順。
 *   ・端末の見当（列の見当たち）が行の総数と合えば、まずそれ
 *   ・板の数が決まっている（「板が2つ」）なら、Gemini の板の境目で2つに分ける割り方を、
 *     半々に近い順に。Gemini は板の中を割ることはあっても、板をまたいで束ねることは少ない
 * 板の数が Gemini と同じ割り方は含めない（それは読めなかったばかり）
 */
export function 組み直しの候補(teams, 板の数, 見当) {
  const 人数たち = teams.map((t) => t.rows.length);
  const 総 = 人数たち.reduce((a, b) => a + b, 0);
  const 出 = [];
  const 足す = (割り方) => {
    if (割り方.length === teams.length && 割り方.every((n, i) => n === 人数たち[i])) return;
    if (割り方.some((n) => !(Number.isInteger(n) && n >= 1))) return;
    if (割り方.reduce((a, b) => a + b, 0) !== 総) return;
    if (出.some((x) => x.length === 割り方.length && x.every((n, i) => n === 割り方[i]))) return;
    出.push(割り方);
  };
  if (Array.isArray(見当)) 足す(見当);
  // 板 2 枚を 1 つの teams にまとめて返してきたとき（Gemini はときどきそうする）は、半々に分ける。
  // 指示文の並び（左の板を左から、右の板を右から）で 1 つに並べてあれば、半々で板ごとの順になる
  // 板の数を選んでいなくても、読めなかったときは半々も試す（10/4 の途中の板：左右 4 人ずつの板を Gemini が 8 人 1 枚で返し、
  // 端末は 7 列しか見つけられなかった）。1 枚の板を 2 つに割っても、列の並びは同じなので ○× は変わらない
  if ((板の数 === 2 || 板の数 == null) && teams.length === 1 && 総 >= 4 && (板の数 === 2 || 総 % 2 === 0))
    足す([Math.ceil(総 / 2), Math.floor(総 / 2)]);
  if (板の数 === 2 && teams.length > 2) {
    const 境目 = [];
    let 積 = 0;
    for (let i = 0; i < 人数たち.length - 1; i++) {
      積 += 人数たち[i];
      境目.push(積);
    }
    境目.sort((a, b) => Math.abs(a - 総 / 2) - Math.abs(b - 総 / 2));
    for (const b of 境目) 足す([b, 総 - b]);
  }
  // 板の数は合っていて、人の割り振りだけ違えることもある（10/11 の白板 2 枚の写真：8 人と 8 人を 4 人と 12 人で返した）。
  // 割れれば等分も試す（読めて見張りを通ったときだけ採られる）
  if (teams.length >= 2 && 総 % teams.length === 0) 足す(teams.map(() => 総 / teams.length));
  // 3 つ以上に割って返したとき（10/11：8 人ずつの板 2 枚を 4・4・8 で返した）は、半々も試す
  if (板の数 == null && teams.length > 2 && 総 % 2 === 0 && 総 >= 4) 足す([総 / 2, 総 / 2]);
  return 出;
}

/**
 * Gemini の teams の行を、端末の見当（板ごとの人数）で板に組み直す。
 * 板の数が違い、行の総数が見当の合計と同じときだけ。それ以外は null。
 *
 * 立の人数（tachiPeople）は、いちばん行の多い元の板のものを使う（割られた小さな板は
 * 「2人」「1人」と言ってくることがある）。それが無ければ見当の人数
 */
export function 行を組み直す(teams, 見当) {
  if (!Array.isArray(見当) || !見当.length) return null;
  if (見当.length === teams.length && 見当.every((n, i) => n === (teams[i].rows || []).length)) return null;
  if (!見当.every((n) => Number.isInteger(n) && n >= 1)) return null;
  const 行たち = teams.flatMap((t) => (Array.isArray(t && t.rows) ? t.rows : []));
  if (見当.reduce((a, b) => a + b, 0) !== 行たち.length) return null;
  const 大きい = teams.reduce((a, t) => (t.rows.length > a.rows.length ? t : a), teams[0]);
  const 立 = Number(大きい.tachiPeople) > 0 ? Number(大きい.tachiPeople) : 0;
  let i = 0;
  return 見当.map((n) => {
    const rows = 行たち.slice(i, i + n);
    i += n;
    // 名前・向きなどは、この板の最初の行が入っていた元の板から
    const 元 = teams.find((t) => t.rows.includes(rows[0])) || 大きい;
    return { ...元, rows, tachiPeople: 立 > 0 && 立 <= n ? 立 : n };
  });
}

/** rows の cells の数で、いちばん多いもの（Gemini が行ごとに数を違えても、多数に合わせる） */
function マスの数(rows) {
  const 数え = new Map();
  for (const r of rows) {
    const n = Array.isArray(r && r.cells) ? r.cells.length : 0;
    数え.set(n, (数え.get(n) || 0) + 1);
  }
  let 最多 = 0;
  let 票 = -1;
  for (const [n, c] of 数え)
    if (c > 票 || (c === 票 && n > 最多)) {
      最多 = n;
      票 = c;
    }
  return 最多;
}

/** 帯（立）の数の 2 倍の段。板ごとに帯の数が違う・分からないときは 0 */
function 帯の二倍(teams) {
  const 帯たち = teams.map((t) => Number(t && t.bands) || 0);
  return 帯たち.every((b) => b === 帯たち[0]) && 帯たち[0] * 2 <= 24 ? 帯たち[0] * 2 : 0;
}

/** 読みの格子にちゃんと乗った丸の数（行の間に落ちた印・乗らない印を引く）。段の数の違う読みを比べるのに使う */
function 乗った丸(読み) {
  return 読み.reduce((計, b) => {
    const g = b.格子 || {};
    return 計 + (g.範囲の丸 || 0) - (g.間の印 || 0) - (g.乗らない印 || 0);
  }, 0);
}

/** 板。写真ごとに板を割り当てて読む。合わなければ訳の文字列を返す */
async function 板を読む(teams, images, 設定) {
  const 人数たち = teams.map((t) => t.rows.length);
  // 行数（1列のマスの数）は Gemini の cells の数から。板ごとに違えば多いほうに合わせる
  //（同じ写真の板は同じ段数のはずで、違うのは読み違え。少ないほうに合わせると
  // 下の段が落ちる）
  const 行数 = Number(設定.行数) >= 2 ? Number(設定.行数) : Math.max(...teams.map((t) => マスの数(t.rows)));
  if (!(行数 >= 2)) return `1列のマスの数が少なすぎる（${行数}）`;
  // 段の数は、端末が数えた「段の見当」（射手の列ごとの印の数の真ん中）に近い順に試し、見張りを通った最初のものを採る。
  // Gemini の段の数は同じ写真でも揺れる（10/12 の 10 段の白板で 8・10・5・20 と答えた）。少なく頼むと上の帯が落ち、
  // 倍にすると印が 2 マスに割れて数が倍の記録になった。写真 1 枚・箱なしのときだけ（箱の道は帯の線で段を決める）
  if (!(Number(設定.行数) >= 2) && images.length === 1 && !設定.箱たち) {
    let 見当 = null;
    try {
      const 元 = await 設定.道具.画を読む(images[0].base64);
      const 下見 = await 板の印を読む(元, {
        板の人数たち: 人数たち,
        行数,
        回す: 設定.道具.回す,
        重み: 設定.重み,
        薄い重み: 設定.薄い重み,
      });
      const 見当たち = 下見.map((b) => b.格子 && b.格子.段の見当).filter((v) => Number.isFinite(v));
      if (見当たち.length) 見当 = Math.max(...見当たち);
    } catch {
      見当 = null;
    }
    if (見当 != null && 見当 >= 2) {
      const 帯の段 = Math.max(
        0,
        ...teams.map((t) => Number(t && t.bands) * Number(t && t.marks_per_band) || 0)
      );
      // 板は 1 立（4 射）が 2 マスなので、段はふつう帯の数の 2 倍。Gemini が「5」と少なく答えると、5 段や 7 段の格子でも
      // 見張りを通ることがあり、印を半分落としたり、色の付かないまま 82 射外れたりした（12/17。9/13 の板をブラウザーで読んだとき）。
      // 帯の 2 倍の段でも読み、格子にちゃんと乗った丸（行の間に落ちた印・乗らない印を引いた数）が 1 割より多ければそちらを採る
      const 帯の二倍で見直す = async (読み, n) => {
        const 二倍 = 帯の二倍(teams);
        if (二倍 <= n) return 読み;
        try {
          const 別 = await 板を読む(teams, images, { ...設定, 行数: 二倍 });
          return Array.isArray(別) && 乗った丸(別) > 乗った丸(読み) * 1.1 ? 別 : 読み;
        } catch {
          return 読み;
        }
      };
      // Gemini の段の答え 2 つ（cells の数と 帯×帯の中の印）がそろい、その段で見張りを通れば、そのまま採る。
      // 段を増やすほど板の上の数字や下の名前を拾って丸が増え、多い段を採ってしまうことがある（9/27 の乙校の板：
      // cells 20・帯 2×10 を半分にした 10 段が正しいのに、16 段を採った）
      if (行数 === 帯の段) {
        let そろった;
        try {
          そろった = await 板を読む(teams, images, { ...設定, 行数 });
        } catch {
          そろった = null;
        }
        if (Array.isArray(そろった)) return 帯の二倍で見直す(そろった, 行数);
      }
      const 候補 = [];
      for (const n of [行数, 帯の段, Math.floor(見当), Math.ceil(見当), 10, 8, 12, 6, 5, 4, 16, 20]) {
        if (
          Number.isInteger(n) &&
          n >= 2 &&
          n <= 24 &&
          !候補.includes(n) &&
          (Math.abs(n - 見当) <= 2.5 || n === 行数 || n === 帯の段)
        )
          候補.push(n);
      }
      // 見当は縮め方や計の数字で ±2 ほどぶれる（ブラウザでは 10 段の白板が 12 段の見当になった。10/4 の両方の板は 14.5）。
      // Gemini の答え（cells の数・帯×帯の中の印）は見当から離れていても候補に入れる。候補を全部読み、
      // 見張りを通ったうちで、範囲の中の丸い印（範囲の丸）が段を増やしても伸びなくなったところの段を採る。
      // 少ない段は上の帯を外に残して範囲の印が減り（10 段の白板で 8 段は 78、10 段は 94）、多い段は余った上の行が
      // 計の数字を足すだけで、ほとんど増えない（12 段で 98）。9/6 の板（印が小さく、外の印の行が出ない）も同じ形
      候補.sort((a, b) => a - b);
      const 読めた = [];
      for (const n of 候補) {
        let r;
        try {
          r = await 板を読む(teams, images, { ...設定, 行数: n });
        } catch {
          r = null;
        }
        if (Array.isArray(r)) 読めた.push({ n, r });
      }
      if (読めた.length) {
        const 範囲 = (x, i) => Number((x.r[i] && x.r[i].格子 && x.r[i].格子.範囲の丸) || 0);
        // 少ない段から、1 段増やして増えた丸が 1 段あたりの丸の 4 分の 3 以上ある間だけ進む（ブラウザの左の白板は
        // 10 段 85・11 段 88・12 段 95。余った 11 段目は 3 しか足さない。10/4 の乙校の板は 10 段 81・12 段 92 で、半分では 12 段を採った）
        const 合計 = (x) => x.r.reduce((s, _, i) => s + 範囲(x, i), 0);
        let 採る = 読めた[0];
        for (const 次 of 読めた.slice(1)) {
          const 増え = 合計(次) - 合計(採る);
          if (増え < (合計(採る) / 採る.n) * (次.n - 採る.n) * 0.75) break;
          採る = 次;
        }
        // 丸の数がほぼ同じ（3% 以内）なら、Gemini の答えた段を採る（9/20 の SNS の白板：8 段も 10 段も 72 で、
        // 少ないほうの 8 段を採って崩れた）
        const 答えの読み = 読めた.find((x) => x.n === 行数);
        if (答えの読み && Math.abs(合計(答えの読み) - 合計(採る)) <= 合計(採る) * 0.03) 採る = 答えの読み;
        // Gemini の答えた段が多く、1 段あたりの丸の 3 分の 1 以上ずつ増えるなら、そちらを採る。1 段ずつ進むと止まる板がある
        //（9/13 朝の板：片方の組だけ上の帯が空で、4 段 34・6 段 41 と半分しか増えず 4 段を採った。ほかの部の黒板：
        // 8 段 75・9 段 77・10 段 85 で、半端な 9 段で止まり 8 段を採った。どちらも答えの段が正しい。12/11）。
        // 余った段が計の数字を拾うだけのとき（10 段 94・12 段 98）は、増えが小さいので採らない
        else if (
          答えの読み &&
          答えの読み.n > 採る.n &&
          合計(答えの読み) - 合計(採る) >= ((合計(採る) / 採る.n) * (答えの読み.n - 採る.n)) / 3
        )
          採る = 答えの読み;
        return 帯の二倍で見直す(採る.r, 採る.n);
      }
    }
  }
  // Gemini は cells を並べるとき段を数え違えることがある（9/6 の板は 10 段なのに 8 マスで返し、端末も 8 段の格子を
  // 当てて見張りを通り、上の 2 段を読まずに 16 射の記録になった。3 回とも同じ）。帯の数 × 帯の中のマスの数は
  // 相手校の板の箱の問い合わせで 5 回とも正しかったので、cells の数と食い違えば、まずそちらの段数で読む。
  // 見張りを通らなければ、今までどおり cells の数で読む
  if (!(Number(設定.行数) >= 2)) {
    const 帯の段たち = teams.map((t) =>
      Number(t && t.bands) > 0 && Number(t && t.marks_per_band) > 0
        ? Number(t.bands) * Number(t.marks_per_band)
        : 0
    );
    const 帯の段 = 帯の段たち.every((n) => n >= 2) ? Math.max(...帯の段たち) : 0;
    // 途中の板（書いた段が板によって違う）は、Gemini が空の段を cells に入れたり入れなかったりで、
    // cells の数も帯の数も当てにならない（10/4 の団体A の途中の板：左 4 段・右 6 段なのに、cells は 7 と 8・帯 2 と
    // 答えた回と、cells は 7 と 8・帯 5 と答えた回があった）。中身の入ったマスがいちばん多い人の数（書いた段の数）が、
    // cells の数と帯の段のどちらよりも少ないなら途中の板とみて、先にその段数で読む。書いていない上の段は、
    // 端末が空として読む（板ごとの格子の 名札の行を外して上へ）。書き終えた板は、どこかの人のマスが全部埋まって
    // いるので、書いた段は cells の数と同じになり、ここは通らない
    const 書いた段 = Math.max(
      ...teams.flatMap((t) =>
        t.rows.map((r) => (Array.isArray(r.cells) ? r.cells.filter((c) => String(c || '').trim()).length : 0))
      )
    );
    const 途中の板 = 書いた段 >= 2 && 書いた段 < 行数 && (!帯の段 || 書いた段 < 帯の段);
    if (途中の板) {
      const 書いた段で = await 板を読む(teams, images, { ...設定, 行数: 書いた段 });
      if (Array.isArray(書いた段で)) return 書いた段で;
    }
    if (帯の段 && 帯の段 !== 行数) {
      const 帯で = await 板を読む(teams, images, { ...設定, 行数: 帯の段 });
      if (Array.isArray(帯で)) return 帯で;
    }
    if (!途中の板 && 書いた段 >= 2 && 書いた段 !== 行数 && 書いた段 !== 帯の段) {
      const 書いた段で = await 板を読む(teams, images, { ...設定, 行数: 書いた段 });
      if (Array.isArray(書いた段で)) return 書いた段で;
    }
  }
  if (images.length > teams.length) return `写真（${images.length}枚）が板（${teams.length}枚）より多い`;

  const 出 = [];
  let 次の板 = 0;
  for (let k = 0; k < images.length; k++) {
    const 残り = teams.length - 次の板;
    const 残りの写真 = images.length - k - 1;
    const 元 = await 設定.道具.画を読む(images[k].base64);
    // この写真に何枚の板があるか。最後の写真は残り全部。それ以外は 1 枚から増やす
    //（残りの写真に 1 枚ずつは残す）。列の数が合った最初の割り当てを取る
    const 試す = 残りの写真 === 0 ? [残り] : [];
    for (let n = 1; 残りの写真 > 0 && n <= 残り - 残りの写真; n++) 試す.push(n);
    let 取れた = null;
    let 訳 = '';
    let 列の見当たち = null;
    for (const n of 試す) {
      const この写真の人数 = 人数たち.slice(次の板, 次の板 + n);
      try {
        const 板たち = await 板の印を読む(元, {
          板の人数たち: この写真の人数,
          行数,
          回す: 設定.道具.回す,
          重み: 設定.重み,
          薄い重み: 設定.薄い重み,
          // 箱は写真1枚・板の数が合うときだけ渡す（板ごとの格子 が数を見て使う）。
          // teams は写真の左の板から順（指示文で決めている）なので、箱も左から順にそろえる
          箱たち:
            images.length === 1 && Array.isArray(設定.箱たち) && 設定.箱たち.length === n
              ? 設定.箱たち.slice().sort((a, b) => a[1] - b[1])
              : undefined,
          // 帯（太い横線で区切られた立）の数。箱の中の行を、帯の線で決めるのに使う
          帯の数: Number(設定.帯の数) >= 1 ? Number(設定.帯の数) : undefined,
        });
        // 格子は頼まれた人数ぶんの列を必ず返すので、列の数そのものは合ってしまう。
        // 人数を当てにしない「列の見当」で、Gemini の行の数が板と違っていないかを見る
        //（違うのに人数ぶん取ると、小計の列まで射手にして印が黙ってずれる）。
        // 見当が人数より少ない＝明らかな外れの列を射手にしている。
        // 外した強い列がある＝射手の列らしいのに取っていない（人数が少なすぎる）。
        // 小計の列と薄い印の列は見分けられないので、人数より1つ多い程度の読み違えは通る
        // 行の欠け（埋まった行より下に空の行）が2つ以上＝行数が板と違う。板は下から書くので、
        // まだ書いていない行は上に固まる。1つは薄い印の行の見落としとして許す
        // 上の字の行（埋まった行より上に、字や数字の行が乗っている）が1つでも＝行が板の外に
        // はみ出している（10段の板に14段。余りは上に置かれ、的中数の数字の行を読んでいた）
        // 二段のマス（1マスの切り抜きに印が縦に2つ）が板のマスの 25% 以上＝段の数が少なすぎる。
        // 印が 10 段並ぶ板を Gemini が 5 段と数えると、1行が2段ぶんになる（本物で 35〜70%。
        // 段が合っていれば 10% 以下）。行の欠けでは見つからない（どの行にも印が乗る）
        const 段が少ない = (b) =>
          b.格子 && b.格子.二段のマス != null && b.格子.二段のマス >= b.列たち.length * 行数 * 0.25;
        // 行の欠けは、読んだマスでも確かめる。印がマスいっぱいで太い罫線に触れる板（9/20 の SNS の白板）では、
        // 格子が印を半分ほどの行でしか数えられず「空の行が 4 つ」と出るのに、マスを読むとどの段にも印があり
        // 正しく読めていた（96/96）。行の欠けを信じて箱の道へ回し、そちらで崩れていた。
        // 読んだ結果でも、埋まった段より下に、列の 8 割以上が空の段が 2 つ以上あるときだけ行の欠けとみなす
        const 読みの欠け = (b) => {
          const 段の数 = b.列たち.length ? b.列たち[0].length : 0;
          let 始まった = false;
          let 欠け = 0;
          for (let r = 0; r < 段の数; r++) {
            const 空 = b.列たち.filter((列) => !列[r]).length >= b.列たち.length * 0.8;
            if (!空) 始まった = true;
            else if (始まった) 欠け++;
          }
          return 欠け;
        };
        // 書いた段の中に空の段が 3 割以上ある＝段の数が多すぎて、印の段と空の段が交互になっている（10 段の板を 20 段で。
        // 9/27 の乙校の板で Gemini が 1 射ずつの 20 マスで答え、格子の見張りはどれも通った）
        const 段が多い = (b) => {
          const 段の数 = b.列たち.length ? b.列たち[0].length : 0;
          return 段の数 >= 6 && 読みの欠け(b) >= Math.max(3, 段の数 * 0.3);
        };
        // 行と行の間に印が 2 割以上ある＝段の数が少なすぎて行の間隔が倍になっている（6 段の板を 4 段で）
        const 間に印 = (b) =>
          b.格子 && b.格子.間の印 != null && b.格子.間の印 >= Math.max(3, (b.格子.範囲の印 || 0) * 0.2);
        const 行が違う = (b) =>
          b.格子 &&
          ((b.格子.行の欠け != null && b.格子.行の欠け >= 2 && 読みの欠け(b) >= 2) ||
            b.格子.上の字の行 >= 1 ||
            b.格子.外の印の行 >= 1 ||
            段が少ない(b) ||
            間に印(b) ||
            段が多い(b));
        const 合わない = (b, n) =>
          b.列たち.length !== n ||
          (b.格子 && b.格子.列の見当 != null && b.格子.列の見当 < n) ||
          (b.格子 && b.格子.外した強い列 > 0) ||
          行が違う(b);
        const 外れ = 板たち.findIndex((b, i) => 合わない(b, この写真の人数[i]));
        if (板たち.length === n && 外れ < 0) {
          取れた = 板たち;
          break;
        }
        // 列の数が合わないときの、端末の見当（板ごと）。全部の板に見当があるときだけ返す
        if (
          外れ >= 0 &&
          !行が違う(板たち[外れ]) &&
          板たち.every((b) => b.格子 && b.格子.並びの人数 != null)
        ) {
          列の見当たち = 板たち.map((b) => b.格子.並びの人数);
        }
        訳 =
          外れ >= 0
            ? 行が違う(板たち[外れ])
              ? 段が少ない(板たち[外れ])
                ? `段の数が少なすぎる（AI${行数}段で当てはめると、印が縦に2つ入るマスが${板たち[外れ].格子.二段のマス}/${板たち[外れ].列たち.length * 行数}）`
                : `行の数が合わない（AI${行数}段で当てはめると、埋まった行より下に空の行が${板たち[外れ].格子.行の欠け}つ、上に字の行が${板たち[外れ].格子.上の字の行 || 0}つ）`
              : `列の数が合わない（端末${板たち[外れ].格子 ? 板たち[外れ].格子.列の見当 : 板たち[外れ].列たち.length}、AI${この写真の人数[外れ]}）`
            : '板の数が合わない';
      } catch (e) {
        訳 = String((e && e.message) || e);
      }
    }
    if (!取れた) {
      return {
        訳: `${k + 1}枚目の写真: ${訳}`,
        列の見当たち:
          列の見当たち && 列の見当たち.some((n, i) => n !== 人数たち[次の板 + i]) ? 列の見当たち : null,
      };
    }
    出.push(...取れた);
    次の板 += 取れた.length;
  }
  return 出;
}

/**
 * 紙。写真1枚に表1つ。teams が1つなら1枚目、写真と teams が同数なら順に。
 * 写真が 1 枚で表が 2 つ以上なら、1 枚の用紙に表が並ぶ（男子の記録用紙は 後立・前立）。左の表から返す
 */
async function 紙を読む(teams, images, 設定) {
  if (!設定.紙の重み) return '紙の網が無い';
  const 立のマス = 4;
  if (images.length === 1 && teams.length > 1) {
    const 立数たち = teams.map((t) => マスの数(t.rows) / 立のマス);
    const 立数 = 立数たち[0];
    if (!立数たち.every((n) => n === 立数) || !Number.isInteger(立数) || 立数 < 1)
      return `表ごとのマスの数（${teams.map((t) => マスの数(t.rows)).join('・')}）がそろわない`;
    const 元 = await 設定.道具.画を読む(images[0].base64);
    return 紙の表たちの印を読む(元, {
      人数たち: teams.map((t) => t.rows.length),
      立数,
      立のマス,
      重み: 設定.紙の重み,
    });
  }
  if (images.length !== teams.length)
    return `写真（${images.length}枚）と表（${teams.length}つ）の数が合わない`;
  const 出 = [];
  for (let k = 0; k < images.length; k++) {
    const 人数 = teams[k].rows.length;
    // 立数は Gemini の cells の数（1マス1射）から。4で割れなければ表の形が違う
    // 4 で割れなければ、Gemini の帯の数（立の数）で読む（9/6 の紙：20 射の用紙を cells 10・帯 5 と答えた）
    const マス数 = マスの数(teams[k].rows);
    const 帯 = Number(teams[k].bands);
    const 立数 =
      Number.isInteger(マス数 / 立のマス) && マス数 >= 立のマス
        ? マス数 / 立のマス
        : Number.isInteger(帯) && 帯 >= 1 && 帯 <= 10
          ? 帯
          : 0;
    if (!立数) return `マスの数（${マス数}）が4で割れない`;
    const 元 = await 設定.道具.画を読む(images[k].base64);
    出.push(await 紙の印を読む(元, { 人数, 立数, 立のマス, 重み: 設定.紙の重み }));
  }
  return 出;
}

/**
 * 手書きのノート。写真 1 枚。端末が見つけた射手の筋（写真の左から）を、teams（左の組から）へ順に、行の数ずつ割り当てる。
 * 写真が逆さのこともある（10/10 の 103 枚中 39 枚）。端末の見当の向きで先に読み、筋の数が AI の行の総数と合い、
 * AI の cells とも 8 割以上合えば採る。そうでなければ逆の向きでも読み、合うほうを採る
 * @returns {Promise<{列たち:string[][], 確からしさ:number[][]}[] | {訳:string, 列の見当たち?:number[]}>}
 */
async function ノートで読む(teams, images, 設定, 厳しく = false) {
  const 総 = teams.reduce((a, t) => a + t.rows.length, 0);
  // Gemini を待つあいだに読んでおいたもの（ノートの先読み）があれば使う。写真が同じときだけ（逆さを起こして読み直したら別）
  const 先読み =
    設定.ノートの先読み && 設定.ノートの先読み.base64 === images[0].base64 ? 設定.ノートの先読み : null;
  const 元 = 先読み ? null : await 設定.道具.画を読む(images[0].base64);
  const 正しい向き = 先読み ? await 先読み.向き() : await ノートの向き(元, 設定.ノートの向きの重み);
  const 逆さたち = 正しい向き === false ? [true, false] : [false, true];
  // AI が行ごとに列の横の位置（x：左端 0〜右端 1000）を返していれば、位置で筋と行を合わせる。
  // 人数の食い違い（端末が字の列を拾った・AI が名前の無い列を落とした）にも、AI の行の順の間違いにも崩れない
  const 行たち = [];
  teams.forEach((t, i) => t.rows.forEach((r, j) => 行たち.push({ i, j, x: Number(r && r.x) })));
  const 位置あり = 行たち.length > 0 && 行たち.every((r) => Number.isFinite(r.x) && r.x >= 0 && r.x <= 1000);
  const 数たち = [];
  let 最良 = null;
  for (const 逆さ of 逆さたち) {
    const 読み = 先読み
      ? await 先読み.読み(逆さ)
      : await ノートの印を読む(元, { 重み: 設定.ノートの重み, 逆さ });
    数たち.push(読み.列たち.length);
    if (厳しく && !ノートらしいか(読み)) continue;
    if (位置あり) {
      const 合わせ = 位置で合わせる(行たち, 読み, 逆さ);
      if (!最良 || 合わせ.良さ > 最良.合わせ.良さ) 最良 = { 読み, 合わせ };
      // 向きの網の向きで、8 割以上の行が近い位置の筋と合えば、逆の向きは読まない
      if (合わせ.合った数 >= 行たち.length * 0.8 && 合わせ.平均の差 <= 0.35) break;
      continue;
    }
    if (読み.列たち.length !== 総) continue;
    const 読んだ = ノートを割り当てる(teams, 読み.列たち);
    // Gemini は omae を「右」と答えながら、行を左の人から並べることがある（逆さの写真で起きた）。
    // 組ごとに列の並びを逆にしたものが、AI の cells とはっきりよく合う（1 割以上）ときだけ逆にする。
    // Gemini の ○× はこのノートでは当てにならない（正しい並びでも 6 割ほどしか合わない）ので、差が小さければそのまま
    const 逆に = 読んだ.map((b) => ({
      列たち: b.列たち.slice().reverse(),
      確からしさ: b.確からしさ.slice().reverse(),
    }));
    const 率 = ノートの合い具合(teams, 読んだ, 設定);
    const 逆の率 = ノートの合い具合(teams, 逆に, 設定);
    return 逆の率 - 率 >= 0.1 ? 逆に : 読んだ;
  }
  if (最良 && 最良.合わせ.合った数 >= 行たち.length * 0.6)
    return { teams: 位置で差し替えた(teams, 行たち, 最良.読み, 最良.合わせ) };
  return {
    訳: 位置あり
      ? `ノートの射手の列と、AI の名前の位置が合わない（端末${数たち.join('・')}列、AI${総}人）`
      : `ノートの射手の列の数が合わない（端末${数たち.join('・')}、AI${総}）`,
    列の見当たち: teams.length === 1 && 数たち.length ? [数たち[0]] : null,
  };
}

/**
 * AI の行（x：写真の左端 0〜右端 1000）と端末の筋（写真を整えた幅での x。逆さなら回したあと）を、左右の順を保って合わせる。
 * AI の x は目分量で、列 1〜2 本ぶんずれ、間隔も等しく並べてくる（115538301 は 30 ずつ）。そこで AI の x を
 * 伸び縮み（0.85〜1.15 倍）と横のずれ（±150）で写してから合わせ、いちばん良く合う写しを採る
 * @returns {{組:Map<number,object>, 合った数:number, 平均の差:number, 良さ:number}} 組 … 行の番号 → 筋
 */
function 位置で合わせる(行たち, 読み, 逆さ) {
  const W = 読み.幅 || 1600;
  const 間 = ((読み.間 || 48) / W) * 1000;
  const 筋たち = 読み.列たち
    .map((c) => ({ c, x: ((逆さ ? W - c.x : c.x) / W) * 1000 }))
    .sort((a, b) => a.x - b.x);
  const 行の並び = 行たち.map((r, k) => ({ k, x: r.x })).sort((a, b) => a.x - b.x);
  if (!行の並び.length || !筋たち.length)
    return { 組: new Map(), 合った数: 0, 平均の差: Infinity, 良さ: -Infinity };
  // 伸び縮みは行の真ん中を軸にする（端が大きく動かないように）
  const 軸 = (行の並び[0].x + 行の並び[行の並び.length - 1].x) / 2;
  let 最良 = null;
  for (let 倍 = 0.85; 倍 <= 1.151; 倍 += 0.025) {
    for (let ずれ = -150; ずれ <= 150; ずれ += 間 / 4) {
      const 写し = 行の並び.map((r) => ({ k: r.k, x: 軸 + (r.x - 軸) * 倍 + ずれ }));
      const 合わせ = 並びで合わせる(写し, 筋たち, 間);
      // 同じ良さなら、写しの小さいほう
      合わせ.良さ -= (Math.abs(倍 - 1) + Math.abs(ずれ) / 1000) * 0.01;
      if (!最良 || 合わせ.良さ > 最良.良さ) 最良 = 合わせ;
    }
  }
  // 筋の数と行の数が同じなら、左からの順で合わせる（AI の x が一部の組だけ詰まっていると、近さで合わせて
  // 1 人ずつずれた：10/13 の本番のノート、左の組の 6 人の x を 1 列ぶん詰めて返し、4 人の名前と ○× がずれた）。
  // 順で合わせても、写したあとの差が平均半列以内のときだけ（向きが逆なら差が大きく、こちらは採らない）
  // 近さで合わせて外れたのが 1 行だけのとき（本番のノート 17 人中 1 人。18 人中 3 人外れた 115538301 は近さのほうが正しかった）
  if (行の並び.length === 筋たち.length && 最良.合った数 === 行の並び.length - 1) {
    let 順の差 = Infinity;
    for (let 倍 = 0.85; 倍 <= 1.151; 倍 += 0.025)
      for (let ずれ = -150; ずれ <= 150; ずれ += 間 / 4) {
        let 和 = 0;
        行の並び.forEach((r, i) => (和 += Math.abs(軸 + (r.x - 軸) * 倍 + ずれ - 筋たち[i].x) / 間));
        順の差 = Math.min(順の差, 和);
      }
    const n = 行の並び.length;
    if (順の差 / n <= 0.5) {
      const 組 = new Map(行の並び.map((r, i) => [r.k, 筋たち[i].c]));
      return { 組, 合った数: n, 平均の差: 順の差 / n, 良さ: n - 順の差 };
    }
  }
  return 最良;
}

/** 位置で合わせる の中身：写した行と筋を、左右の順を保って合わせる。差は列の間隔で測り、1.5 列まで。合わない行・筋はそれぞれ 0.8 の損 */
function 並びで合わせる(行の並び, 筋たち, 間) {
  const n = 行の並び.length,
    m = 筋たち.length,
    外す = 0.8;
  const 費 = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const 元 = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  for (let a = 1; a <= n; a++) {
    費[a][0] = a * 外す;
    元[a][0] = 1;
  }
  for (let b = 1; b <= m; b++) {
    費[0][b] = b * 外す;
    元[0][b] = 2;
  }
  for (let a = 1; a <= n; a++)
    for (let b = 1; b <= m; b++) {
      const d = Math.abs(行の並び[a - 1].x - 筋たち[b - 1].x) / 間;
      const 合 = d <= 1.5 ? 費[a - 1][b - 1] + d : Infinity;
      const 上 = 費[a - 1][b] + 外す,
        左 = 費[a][b - 1] + 外す;
      if (合 <= 上 && 合 <= 左) {
        費[a][b] = 合;
        元[a][b] = 0;
      } else if (上 <= 左) {
        費[a][b] = 上;
        元[a][b] = 1;
      } else {
        費[a][b] = 左;
        元[a][b] = 2;
      }
    }
  const 組 = new Map();
  let 差の和 = 0;
  for (let a = n, b = m; a > 0 || b > 0;) {
    if (a > 0 && b > 0 && 元[a][b] === 0) {
      組.set(行の並び[a - 1].k, 筋たち[b - 1].c);
      差の和 += Math.abs(行の並び[a - 1].x - 筋たち[b - 1].x) / 間;
      a--;
      b--;
    } else if (a > 0 && (b === 0 || 元[a][b] === 1)) a--;
    else b--;
  }
  const 合った数 = 組.size;
  const 平均の差 = 合った数 ? 差の和 / 合った数 : Infinity;
  return { 組, 合った数, 平均の差, 良さ: 合った数 - 差の和 };
}

/**
 * 位置で合わせた筋で、teams の cells を差し替える（マスの見た目＝上から下）。長さは組ごとに 4 射ずつ、書いた分まで。
 * 合わなかった行は AI の cells のまま、印のあるマスを迷ったマス（0.5）にする
 */
function 位置で差し替えた(teams, 行たち, 読み, 合わせ) {
  let 番 = 0;
  const 行の番 = teams.map((t) => t.rows.map(() => 番++));
  return teams.map((t, i) => {
    const 筋たち = 行の番[i].map((k) => 合わせ.組.get(k)).filter(Boolean);
    let 書いた = 0;
    for (const c of 筋たち)
      c.射.forEach((印, k) => {
        if (印) 書いた = Math.max(書いた, k + 1);
      });
    const 長さ = Math.max(4, Math.ceil(書いた / 4) * 4);
    const 見た目 = (並び, 空) =>
      Array.from({ length: 長さ }, (_, k) => (k < 並び.length ? 並び[k] : 空)).reverse();
    return {
      ...t,
      cellStyle: '1射',
      layout: '縦',
      rows: t.rows.map((r, j) => {
        const c = 合わせ.組.get(行の番[i][j]);
        if (c) return { ...r, cells: 見た目(c.射, ''), 確からしさ: 見た目(c.確, 1), marks: undefined };
        // 斜線で塗った ○ を AI は ◎・丸に線と書くことがある。ノートでは ○（1射のマスに ◎ は無く、空に倒れる）
        const cells = (Array.isArray(r.cells) ? r.cells : []).map((v) =>
          /◎|[○◯〇].*[\\/／＼]/.test(String(v || '')) ? '○' : v
        );
        return {
          ...r,
          cells,
          確からしさ: cells.map((v) => (String(v || '').trim() ? 0.5 : 1)),
          marks: undefined,
        };
      }),
    };
  });
}

/** 筋（射は 1 射目から上へ）を teams へ順に割り当て、マスの見た目（上から下）にする。長さは 4 射ずつ、書いた分まで */
function ノートを割り当てる(teams, 筋たち) {
  let i = 0;
  return teams.map((t) => {
    const 筋 = 筋たち.slice(i, i + t.rows.length);
    i += t.rows.length;
    let 書いた = 0;
    for (const c of 筋)
      c.射.forEach((印, k) => {
        if (印) 書いた = Math.max(書いた, k + 1);
      });
    const 長さ = Math.max(4, Math.ceil(書いた / 4) * 4);
    const 見た目 = (並び, 空) =>
      Array.from({ length: 長さ }, (_, k) => (k < 並び.length ? 並び[k] : 空)).reverse();
    return { 列たち: 筋.map((c) => 見た目(c.射, '')), 確からしさ: 筋.map((c) => 見た目(c.確, 1)) };
  });
}

/** 端末の読みと AI の cells の、1 射目からそろえたマスごとの的中の一致の割合（比べられたマスが無ければ 0） */
function ノートの合い具合(teams, 読んだ, 設定) {
  let 合 = 0;
  let 比べた = 0;
  teams.forEach((t, i) => {
    const 列たち = 大前から並べる(読んだ[i].列たち, 板の向き(t, 設定), i, teams.length);
    t.rows.forEach((r, j) => {
      const g = Array.isArray(r.cells) ? r.cells : [];
      const d = 列たち[j] || [];
      for (let k = 0; k < Math.min(g.length, d.length); k++) {
        const a = マスの的中(g[g.length - 1 - k]);
        const b = マスの的中(d[d.length - 1 - k]);
        if (a == null || b == null) continue;
        比べた++;
        if (a === b) 合++;
      }
    });
  });
  return 比べた ? 合 / 比べた : 0;
}

/**
 * ノートの先読み。Gemini を待つあいだに、写真の向きとノートの印（罫の列・マスの ○×）を読んでおく。
 * どれも Gemini の答えを使わないので先に読める（10/13：端末の 4 秒のほとんどがこれ。Pixel 8a では 15 秒ほど）。
 * 読みは向きごとに 1 回だけ。ノートで読む が 設定.ノートの先読み に渡されたら使う
 * @param {string} base64
 * @param {{道具:{画を読む:Function}, ノートの重み:object, ノートの向きの重み?:object}} 設定
 */
export function ノートの先読みを作る(base64, 設定) {
  let 元の約束 = null;
  const 元 = () => (元の約束 = 元の約束 || 設定.道具.画を読む(base64));
  let 向きの約束 = null;
  const 読みたち = new Map();
  const 先読み = {
    base64,
    向き: () => (向きの約束 = 向きの約束 || 元().then((画) => ノートの向き(画, 設定.ノートの向きの重み))),
    読み: (逆さ) => {
      if (!読みたち.has(逆さ))
        読みたち.set(
          逆さ,
          元().then((画) => ノートの印を読む(画, { 重み: 設定.ノートの重み, 逆さ }))
        );
      return 読みたち.get(逆さ);
    },
  };
  // 失敗は、使うときに投げる（先読みの段階では黙る）
  const 黙る = (約束) => 約束.catch(() => {});
  先読み.始める = () => 黙る(先読み.向き().then((正しい) => 先読み.読み(正しい === false)));
  return 先読み;
}
