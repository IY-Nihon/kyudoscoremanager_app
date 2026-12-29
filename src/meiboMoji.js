/**
 * 名簿のファイル（Excel の .xlsx・CSV・文字のファイル）を、端末の中で文字にする（2026-12-29 本人）。
 *
 * 名前がどの列かは決めない。部ごとに形が違い、端末の決まりだけでは気づけない間違いが残った
 * （notes の meibo-yomitori-1229。崩れた形 24 種類で 3 つしか合わなかった）。読み分けは AI がする（src/meiboYomitori.js）。
 * ここは「表を行と列の文字に直す」ことと「電話番号・住所・メールなどを外す」ことだけ。
 * 画面にも雲にも触れない（test/meibo.test.js）。
 */
'use strict';

/** 読むファイルの大きさの上限（名簿なら数十 KB） */
const ファイルの上限 = 5 * 1024 * 1024;
/** 中の 1 ファイルを開いた大きさの上限（小さく縮めた大きな中身で端末が固まらないように） */
const 中身の上限 = 20 * 1024 * 1024;

/** 見出しがこの言葉の列は、AI に送らない */
const 外す見出し = /電話|携帯|TEL|住所|郵便|メール|mail|生年月日|誕生日|保護者|緊急|連絡先|LINE ?ID/i;
/** 表の題（「部員連絡先」「緊急連絡先一覧」）。見出しと取り違えると、その下の名前の列ごと消える */
const 題の字 = /名簿|一覧|部員|弓道|年度/;

const 数 = '[\\d０-９]';
const 線 = '[-‐‑–−－ー]';
const 間 = '[-‐‑–−－ー 　()（）]{0,2}';
const 前 = `(^|[^\\d０-９])`;
const 後 = `(?!${数})`;
/**
 * 見出しが無くても、字の形で外すもの。1 つ目の ( ) は前の字で、残す。
 * 電話は桁の並びを決めて見る。「0 で始まる数の並び」だけで見ると、空白で区切った名簿の「04 4 2304」
 * （番号・学年・学籍番号）を電話と取り違え、学年まで消した（2026-12-29）。
 * 住所は、都道府県から番地まで続けて書いたものだけ。〇〇市1-2 は残る。市・村・町は名字にも多く（中村・町田）、
 * クラス（2-1）が続くと人ごと消してしまうため。だから画面の文でも、住所を外すとは言わない。
 * 後読みの正規表現は使わない。iOS 16.3 までの Safari が読めず、束ごと動かなくなる
 */
const 外す字 = [
  '()[\\w.+-]+[@＠][\\w-]+(?:\\.[\\w-]+)+',
  // 国の番号から（+81 90-…）
  `()[+＋][8８][1１]${間}(?:${数}${線}?){8,9}${数}${後}`,
  // 携帯・050、市外局番 2〜4 桁、0120
  `${前}[(（]?[0０](?:${数}[0０]${間}${数}{4}${間}${数}{4}|${数}${間}${数}{4}${間}${数}{4}|${数}{2}${間}${数}{3}${間}${数}{4}|${数}{3}${間}${数}{2}${間}${数}{4}|${数}{3}${間}${数}{3}${間}${数}{3})${後}`,
  // 市外局番 5 桁は、線のあるものだけ（「01234 2 2304」の学年を消さない）
  `${前}[0０]${数}{4}${線}${数}${線}${数}{4}${後}`,
  // Excel が頭の 0 を落とした携帯
  `${前}[789７８９][0０]${数}{8}${後}`,
  // 郵便番号
  `(^|[^\\d０-９〒])〒?\\s?${数}{3}${線}${数}{4}${後}`,
  `()(?:北海道|東京都|(?:京都|大阪)府|(?:神奈川|和歌山|鹿児島|[一-龠]{2})県(?!立))[^\\s\\d０-９]*[市区町村郡][^\\s\\d０-９]*${数}+(?:${線}|丁|番)[\\d０-９\\-‐‑–−－ー丁目番地号]*`,
].map((形) => new RegExp(形, 'gm'));

const 記号を戻す = (字) =>
  字
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, 十六, 数) => String.fromCodePoint(parseInt(数, 十六 ? 16 : 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** 「B3」→ [2, 1]（行・列。0 から） */
function 番地(字) {
  const 分 = /^([A-Z]+)(\d+)$/.exec(字);
  if (!分) return null;
  return [Number(分[2]) - 1, [...分[1]].reduce((計, 一字) => 計 * 26 + 一字.charCodeAt(0) - 64, 0) - 1];
}

/** <t> の字をつなぐ。漢字に付いた読み（rPh）は名前に混ざるので落とす */
const 字をつなぐ = (片) =>
  記号を戻す(
    [...片.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
      .map((一つ) => 一つ[1])
      .join('')
  );

const 属性 = (札, 名) => {
  const 分 = new RegExp(`(?:^|\\s)${名}="([^"]*)"`).exec(札);
  return 分 ? 分[1] : '';
};

/**
 * xlsx を開く。隠したシートは読まない。結合したマスは、左上の字を全部のマスに入れる（学年を縦に結合した名簿が多い）
 * @param {Uint8Array} 中身
 * @returns {{題: string, 表: string[][]}[]}
 */
function xlsxを開く(中身) {
  const { unzipSync, strFromU8 } = require('fflate');
  const 袋 = unzipSync(中身, {
    filter: (一つ) =>
      /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
        一つ.name
      ) && 一つ.originalSize <= 中身の上限,
  });
  const 読む = (道) => (袋[道] ? strFromU8(袋[道]) : '');
  const 共有の字 = [...読む('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(
    (一つ) => 字をつなぐ(一つ[1])
  );
  const 行き先 = new Map(
    [...読む('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s([^>]*)>/g)].map((一つ) => [
      属性(一つ[1], 'Id'),
      属性(一つ[1], 'Target').replace(/^\/?xl\//, ''),
    ])
  );
  const シートたち = [];
  for (const [, 札] of 読む('xl/workbook.xml').matchAll(/<sheet\s([^>]*)>/g)) {
    if (/hidden/i.test(属性(札, 'state'))) continue;
    const 字 = 読む('xl/' + (行き先.get(属性(札, 'r:id')) || ''));
    if (!字) continue;
    const 表 = [];
    for (const [, 頭, 中 = ''] of 字.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const 所 = 番地(属性(頭, 'r'));
      if (!所 || 所[0] > 5000 || 所[1] > 300) continue;
      const 値 = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(中);
      const 型 = 属性(頭, 't');
      const 出 =
        型 === 's' && 値
          ? 共有の字[Number(値[1])]
          : 型 === 'inlineStr'
            ? 字をつなぐ(中)
            : 値
              ? 記号を戻す(値[1])
              : '';
      (表[所[0]] = 表[所[0]] || [])[所[1]] = 出 || '';
    }
    for (const [, 始め, 終わり] of 字.matchAll(/<mergeCell\s[^>]*ref="([A-Z]+\d+):([A-Z]+\d+)"/g)) {
      const 甲 = 番地(始め);
      const 乙 = 番地(終わり);
      if (!甲 || !乙 || !表[甲[0]] || !表[甲[0]][甲[1]]) continue;
      for (let 行 = 甲[0]; 行 <= Math.min(乙[0], 表.length - 1); 行++)
        for (let 列 = 甲[1]; 列 <= Math.min(乙[1], 300); 列++) if (表[行]) 表[行][列] = 表[甲[0]][甲[1]];
    }
    シートたち.push({
      題: 記号を戻す(属性(札, 'name')),
      表: Array.from(表, (行) =>
        Array.from(行 || [], (一つ) =>
          String(一つ || '')
            .replace(/\s+/g, ' ')
            .trim()
        )
      ),
    });
  }
  return シートたち;
}

/** 見出しから、送らない列を外す（見出しは先の 5 行のどこか） */
function 列を外す(表) {
  const 外 = new Set();
  let 見出しの後 = false;
  for (const 行 of 表.slice(0, 5)) {
    // 1 種類の字しか無い行は、見出しではなく表の題（結合した題は、全部の列に同じ字が入る）
    if (new Set(行.filter(Boolean)).size < 2) continue;
    // 「氏名」のある行より下は中身。備考の「連絡先変更」や役職の「連絡先係」で列を外さない（二段の見出しは、続くあいだ見る）
    const 名のある行 = 行.some((字) => /^(氏名|名前|部員名|姓)$/.test(字.replace(/\s/g, '')));
    if (見出しの後 && !名のある行) break;
    見出しの後 = 名のある行;
    行.forEach((字, 列) => {
      // 長い字は見出しではなく文（「連絡先は LINE で…」など）
      if (字 && 字.length <= 12 && 外す見出し.test(字) && !題の字.test(字)) 外.add(列);
    });
  }
  return 外.size ? 表.map((行) => 行.filter((_, 列) => !外.has(列))) : 表;
}

/** 表をタブ区切りの字に。空の行は落とす */
const 表を字に = (表) =>
  列を外す(表)
    .map((行) => 行.join('\t').replace(/\t+$/, ''))
    .filter((行) => 行.trim())
    .join('\n');

/** CSV を表に（" で囲んだ中の , と改行も読む） */
function CSVを表に(字) {
  const 表 = [['']];
  let 囲み = false;
  for (let 番 = 0; 番 < 字.length; 番++) {
    const 一字 = 字[番];
    const 行 = 表[表.length - 1];
    if (囲み) {
      if (一字 !== '"') 行[行.length - 1] += 一字;
      else if (字[番 + 1] === '"') {
        行[行.length - 1] += '"';
        番++;
      } else 囲み = false;
    } else if (一字 === '"') 囲み = true;
    else if (一字 === ',') 行.push('');
    else if (一字 === '\n') 表.push(['']);
    else if (一字 !== '\r') 行[行.length - 1] += 一字;
  }
  return 表.map((行) => 行.map((一つ) => 一つ.replace(/\s+/g, ' ').trim()));
}

/** 文字のファイル。UTF-8 で読めなければ Shift_JIS（日本語の Excel が書く CSV） */
function 字に読む(中身) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(中身);
  } catch {
    return new TextDecoder('shift_jis').decode(中身);
  }
}

/**
 * ファイルを文字にする。読めないときは、画面にそのまま出せる文で投げる
 * @param {string} 名 ファイルの名
 * @param {Uint8Array} 中身
 */
function ファイルを字にする(名, 中身) {
  if (中身.length > ファイルの上限)
    throw new Error('ファイルが大きすぎます。名簿の部分をコピーして貼り付けてください。');
  const 袋か = 中身[0] === 0x50 && 中身[1] === 0x4b;
  // 古い Excel（.xls）・合言葉を付けた Excel の頭
  if (/\.xls$/i.test(名) || (中身[0] === 0xd0 && 中身[1] === 0xcf))
    throw new Error('このExcelは読めません。.xlsxで保存し直すか、名簿の部分をコピーして貼り付けてください。');
  if (!袋か && !/\.(csv|tsv|txt)$/i.test(名))
    throw new Error('読めるのは、Excel（.xlsx）とCSVのファイルです。');
  let 字;
  if (袋か) {
    let シートたち;
    try {
      シートたち = xlsxを開く(中身);
    } catch {
      シートたち = [];
    }
    const 出 = シートたち.map(({ 題, 表 }) => ({ 題, 字: 表を字に(表) })).filter((一つ) => 一つ.字);
    字 = 出.map((一つ) => (出.length > 1 ? `■ ${一つ.題}\n` : '') + 一つ.字).join('\n\n');
  } else {
    const 元 = 字に読む(中身).replace(/^\uFEFF/, '');
    字 = /\.csv$/i.test(名) ? 表を字に(CSVを表に(元)) : 元.trim();
  }
  if (!字) throw new Error('ファイルから文字を読めませんでした。名簿の部分をコピーして貼り付けてください。');
  return 字;
}

/** AI に送る前に、貼った字から電話・住所・メールなどを外す（表なら列ごと。どちらも字の形でもう一度見る） */
function 送る字にする(字) {
  const 行たち = String(字 || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  // 表のまとまり（タブのある行の続き）ごとに見出しを見る。シートが 2 枚あると、見出しも 2 つある
  const 出 = [];
  let 組 = [];
  const 組を出す = () => {
    if (組.length) 出.push(...列を外す(組).map((行) => 行.join('\t')));
    組 = [];
  };
  for (const 行 of 行たち) {
    if (行.includes('\t')) 組.push(行.split('\t').map((一つ) => 一つ.trim()));
    else {
      組を出す();
      出.push(行);
    }
  }
  組を出す();
  return 外す字.reduce((今, 形) => 今.replace(形, '$1'), 出.join('\n')).trim();
}

module.exports = { ファイルを字にする, 送る字にする, xlsxを開く, CSVを表に };
